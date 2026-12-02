"""Owner-isolated LRU of immutable trees and locked, reusable SQLite FTS indexes.

Leases pin entries through asynchronous retrieval. Eviction never closes an index
in use; pinned bytes remain charged until release, including invalidated entries.
"""

import sys
import weakref
from collections import OrderedDict
from collections.abc import Mapping
from contextlib import contextmanager
from dataclasses import dataclass, fields, is_dataclass
from threading import RLock

from .decision_rag import LocalFTS5Index
from .transport_security import bounded_integer

MAX_CACHE_BYTES = 512 * 1024 * 1024


def estimate_tree_entry_bytes(tree, *, include_fts_estimate=True):
    """Deep Python allocation size plus conservative UTF-8/SQLite page allowance.

    Count shared Python objects once, mapping storage separately from proxies,
    and SQLite's independent JSON/text/postings copies (8x text plus per-row and
    connection overhead). Insertion additionally checks actual SQLite page bytes.
    This is an allocation estimate, not a process RSS or allocator guarantee.
    """
    seen = set()

    def size(value):
        if id(value) in seen:
            return 0
        seen.add(id(value))
        result = sys.getsizeof(value)
        if isinstance(value, str):
            return result + len(value.encode("utf-8"))
        if isinstance(value, Mapping):
            return (
                result
                + sys.getsizeof(dict(value))
                + sum(size(k) + size(v) for k, v in value.items())
            )
        if isinstance(value, (tuple, list, set, frozenset)):
            return result + sum(size(v) for v in value)
        if is_dataclass(value):
            return result + sum(size(getattr(value, f.name)) for f in fields(value))
        return result

    result = size(tree) + 1024
    if include_fts_estimate:
        # All node strings, including recursively nested metadata and source IDs,
        # are serialized into SQLite independently of the immutable Python tree.
        result += 512 * 1024 + 8 * result + 2048 * len(tree.nodes)
    return result


@dataclass(eq=False)
class TreeCacheEntry:
    tree: object
    index: LocalFTS5Index
    size_bytes: int
    users: int = 0
    valid: bool = True


def _close_entries(entries):
    for entry in tuple(entries.values()):
        entry.index.close()
    entries.clear()


class KBTreeCache:
    def __init__(self, *, max_bytes=MAX_CACHE_BYTES, max_entries=64):
        self.max_bytes = bounded_integer(max_bytes, 1024, MAX_CACHE_BYTES)
        self.max_entries = bounded_integer(max_entries, 1, 10000)
        self._lock = RLock()
        self._construction_lock = RLock()
        self._epoch = 0
        self._entries = OrderedDict()
        self._closed = False
        self._bytes = 0
        self._hits = self._misses = self._evictions = self._oversized = 0
        # Defensive cleanup for legacy embedding callers that omit service.aclose().
        self._finalizer = weakref.finalize(self, _close_entries, self._entries)

    def _remove(self, key):
        entry = self._entries.pop(key)
        entry.index.close()
        self._bytes -= entry.size_bytes

    @contextmanager
    def acquire(self, owner_user_id, kb_generation, tree_fingerprint, builder):
        if (
            not isinstance(owner_user_id, str)
            or not 1 <= len(owner_user_id) <= 128
            or type(kb_generation) is not int
            or not 1 <= kb_generation < 2**63
            or not isinstance(tree_fingerprint, str)
            or not 1 <= len(tree_fingerprint) <= 128
        ):
            raise ValueError("invalid cache identity")
        key = (owner_user_id, kb_generation, tree_fingerprint)
        entry, transient = self._checkout(key, builder)
        try:
            yield entry
        except BaseException:
            # Preserve the runtime's close-on-retrieval-failure contract; an
            # interrupted/failed consumer cannot leave suspect index state live.
            with self._lock:
                entry.valid = False
            raise
        finally:
            with self._lock:
                entry.users -= 1
                if transient:
                    entry.index.close()
                elif not entry.users and (self._closed or not entry.valid):
                    self._remove(key)

    def _cached(self, key):
        # Caller holds _lock. Pin before releasing it so eviction cannot race.
        if self._closed:
            raise RuntimeError("tree cache closed")
        entry = self._entries.get(key)
        if entry is not None and entry.valid:
            self._hits += 1
            self._entries.move_to_end(key)
            entry.users += 1
            return entry
        return None

    def _checkout(self, key, builder):
        with self._lock:
            entry = self._cached(key)
            if entry is not None:
                return entry, False
        # Serialize allocation, but never hold the cache mutex during owner DB
        # reads. Deletion holds an owner checkout when invalidating its cache.
        with self._construction_lock:
            with self._lock:
                entry = self._cached(key)
                if entry is not None:
                    return entry, False
                self._misses += 1
                epoch = self._epoch
            tree = builder()
            estimated = estimate_tree_entry_bytes(tree)
            index = LocalFTS5Index()
            try:
                index.index_tree(tree)
                with index._lock:
                    pages = index._connection.execute("PRAGMA page_count").fetchone()[0]
                    page_size = index._connection.execute("PRAGMA page_size").fetchone()[0]
                size = max(
                    estimated,
                    estimate_tree_entry_bytes(tree, include_fts_estimate=False)
                    + pages * page_size * 2
                    + 128 * 1024,
                )
                with self._lock:
                    if self._closed:
                        raise RuntimeError("tree cache closed")
                    transient = epoch != self._epoch or key in self._entries
                    entry = TreeCacheEntry(tree, index, size, users=1)
                    if size > self.max_bytes:
                        transient = True
                        self._oversized += 1
                    if not transient:
                        for old_key, old in tuple(self._entries.items()):
                            if (
                                self._bytes + size <= self.max_bytes
                                and len(self._entries) < self.max_entries
                            ):
                                break
                            if old.users == 0:
                                self._remove(old_key)
                                self._evictions += 1
                        if (
                            self._bytes + size > self.max_bytes
                            or len(self._entries) >= self.max_entries
                        ):
                            transient = True
                    if not transient:
                        self._entries[key] = entry
                        self._bytes += size
                    return entry, transient
            except BaseException:
                index.close()
                raise

    def invalidate_owner(self, owner_user_id):
        with self._lock:
            self._epoch += 1
            for key, entry in tuple(self._entries.items()):
                if key[0] == owner_user_id:
                    entry.valid = False
                    if not entry.users:
                        self._remove(key)

    def clear(self):
        with self._lock:
            self._epoch += 1
            for key, entry in tuple(self._entries.items()):
                entry.valid = False
                if not entry.users:
                    self._remove(key)

    def close(self):
        with self._lock:
            self._closed = True
            self.clear()

    def stats(self):
        with self._lock:
            return dict(
                current_bytes=self._bytes,
                max_bytes=self.max_bytes,
                entry_count=len(self._entries),
                max_entries=self.max_entries,
                hits=self._hits,
                misses=self._misses,
                evictions=self._evictions,
                oversized_bypasses=self._oversized,
            )

    health = stats
