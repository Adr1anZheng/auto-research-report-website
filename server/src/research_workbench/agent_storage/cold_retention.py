"""Report retention, permanent private deletion facts, and bounded cold sessions.

Filesystem publication precedes the SQLite pointer commit. Unreferenced files are
invisible; a rewrite interrupted before its hash commit fails closed on read.
Restore operators MUST replay the independent journal before enabling readers.
"""

import fcntl
import gzip
import hashlib
import json
import os
import re
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import uuid4

from .note_sync import MAX_NOTE_VERSION
from .user_kb_store import (
    MAX_RETAINED_SUMMARY_CHARS,
    SourceDeletedError,
    _derived_sources,
    _json,
    _linked_node_ids,
    _private_child,
    _readable_sql,
    _rebuild_fts,
    _regular_file,
    _report_unreadable,
    _source_ancestors,
    _summary_chars,
    _valid_cutoff,
    build_search_text,
    private_user_directory,
    validate_strict_user_id,
)

_COLD_KEY = re.compile(
    r"cold/sessions/[0-9]{4}-(?:0[1-9]|1[0-2])/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl\.gz"
)
_ARCHIVE_TABLES = ("agent_turns", "agent_messages", "agent_turn_events", "agent_tool_calls")
_MAX_JOURNAL_LINE = 16384


class ColdArchiveError(ValueError):
    pass


class PrivateJournalError(ValueError):
    pass


def _references(value, source_id):
    if isinstance(source_id, set):
        return any(_references(value, source) for source in source_id)
    if isinstance(value, str):
        return source_id in value
    if isinstance(value, dict):
        return any(_references(k, source_id) or _references(v, source_id) for k, v in value.items())
    if isinstance(value, (list, tuple)):
        return any(_references(v, source_id) for v in value)
    return False


def _linked_nodes(db, report_id):
    return _linked_node_ids(db, report_id)


def _tainted_sessions(db, report_id, refs):
    sessions = {target for kind, target in refs if kind in {"session", "notepad"}}
    turns = {r["turn_id"]: r["session_id"] for r in db.execute("SELECT * FROM agent_turns")}
    for table, kind, identity in (
        ("agent_sessions", "session", "session_id"),
        ("agent_messages", "message", "message_id"),
        ("agent_memories", "memory", "memory_id"),
        ("kb_nodes", "node", "node_id"),
        ("agent_turns", "turn", "turn_id"),
        ("agent_tool_calls", "tool", "call_id"),
        ("agent_turn_events", "event", "turn_id"),
    ):
        for row in db.execute(f"SELECT * FROM {table}"):
            row = dict(row)
            target = f"{row['turn_id']}:{row['seq']}" if kind == "event" else row[identity]
            if (kind, target) in refs or _references(row, report_id):
                session = row.get("session_id") or turns.get(row.get("turn_id"))
                if session:
                    sessions.add(session)
    return sessions


def _scrub_hot(kb_store, db, report_id, now, *, deleted):
    # Provenance is authoritative; embedded IDs are an additional conservative guard.
    sources = _derived_sources(db, report_id)
    refs = {
        (r[1], r[2])
        for r in db.execute("SELECT source_id,target_type,target_id FROM agent_source_refs")
        if r[0] in sources
    }
    identities = sources | {
        r[1] for r in db.execute("SELECT source_key,source_id FROM kb_sources") if r[0] in sources
    }
    sessions = _tainted_sessions(db, identities, refs)
    turns = {
        r[0] for r in db.execute("SELECT turn_id,session_id FROM agent_turns") if r[1] in sessions
    }
    # Keep a content-free lineage edge even after the detailed provenance is purged.
    for session in sessions:
        db.execute(
            "INSERT OR IGNORE INTO agent_source_refs VALUES(?,'session',?)", (report_id, session)
        )
        if deleted:
            db.execute(
                "UPDATE agent_sessions SET title='',summary='',notepad_json='{}' WHERE session_id=?",
                (session,),
            )
            db.execute("UPDATE kb_sources SET title='' WHERE source_key=?", ("session:" + session,))
    for row in db.execute("SELECT * FROM agent_memories").fetchall():
        if ("memory", row["memory_id"]) in refs or _references(row["source_refs_json"], identities):
            kb_store._undo_memory(db, row["memory_id"], now)
    for row in db.execute("SELECT session_id,notepad_json FROM agent_sessions").fetchall():
        if ("notepad", row["session_id"]) in refs or _references(row["notepad_json"], identities):
            db.execute(
                "UPDATE agent_sessions SET notepad_json='{}' WHERE session_id=?",
                (row["session_id"],),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='notepad' AND target_id=?",
                (row["session_id"],),
            )
    for row in db.execute("SELECT * FROM agent_messages").fetchall():
        if (
            row["session_id"] in sessions
            or ("message", row["message_id"]) in refs
            or _references(dict(row), identities)
        ):
            db.execute(
                "UPDATE agent_messages SET body='',source_refs_json='[]' WHERE message_id=?",
                (row["message_id"],),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='message' AND target_id=?",
                (row["message_id"],),
            )
    for row in db.execute("SELECT * FROM agent_turn_events").fetchall():
        target = f"{row['turn_id']}:{row['seq']}"
        if (
            row["turn_id"] in turns
            or ("event", target) in refs
            or _references(dict(row), identities)
        ):
            db.execute(
                "UPDATE agent_turn_events SET payload_json='{}',source_refs_json='[]' WHERE turn_id=? AND seq=?",
                (row["turn_id"], row["seq"]),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='event' AND target_id=?", (target,)
            )
    for row in db.execute("SELECT * FROM agent_tool_calls").fetchall():
        if (
            row["turn_id"] in turns
            or ("tool", row["call_id"]) in refs
            or _references(dict(row), identities)
        ):
            db.execute(
                "UPDATE agent_tool_calls SET input_json='{}',output_json='{}',source_refs_json='[]' WHERE call_id=?",
                (row["call_id"],),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='tool' AND target_id=?",
                (row["call_id"],),
            )
    notes = [
        row
        for row in db.execute("SELECT * FROM highlight_notes")
        if row["source_id"] in sources
        or row["report_id"] in sources
        or ("note", row["note_id"]) in refs
    ]
    for note in notes:
        if deleted:
            kb_store.delete_highlight_note(
                db.execute("SELECT owner_user_id FROM agent_kb_meta").fetchone()[0],
                note["note_id"],
                version=min(note["version"] + int(note["deleted_at"] is None), MAX_NOTE_VERSION),
                retention_delete=True,
                now=now,
            )
        else:
            kb_store._redact_note_metadata(db, note["note_id"], now)
            db.execute(
                "UPDATE highlight_notes SET highlight_text='',source_archived=1,updated_at=? WHERE note_id=?",
                (now, note["note_id"]),
            )
    db.executemany(
        "UPDATE kb_ingest_outbox SET state='cancelled',error_code=? WHERE source_id=? AND (? OR operation='upsert') AND state IN ('pending','running')",
        [
            ("source_deleted" if deleted else "source_archived", identity, int(deleted))
            for identity in identities
        ],
    )
    if deleted:
        for session in sessions:
            kb_store._delete_nodes(
                db,
                [
                    r[0]
                    for r in db.execute(
                        "SELECT node_id FROM kb_nodes WHERE session_id=? AND memory_id IS NULL AND note_id IS NULL",
                        (session,),
                    )
                ],
            )


def apply_report_cold_archive(kb_store, owner_user_id, report_id, *, now=None):
    now = kb_store._now(now)
    with kb_store.transaction(owner_user_id) as db:
        source = db.execute(
            "SELECT * FROM kb_sources WHERE (source_key=? OR source_id=?) AND source_type='report'",
            (report_id, report_id),
        ).fetchone()
        if source is None:
            return False
        report_id = source["source_key"]
        if (
            source["state"] == "deleted"
            or db.execute(
                "SELECT 1 FROM kb_tombstones WHERE source_id=? AND permanently_blocked=1",
                (report_id,),
            ).fetchone()
        ):
            return False
        if not _report_unreadable(source, now):
            return False
        if source["state"] == "blocked":
            return False  # retention must never turn a denied source into a readable one
        db.execute(
            "UPDATE kb_sources SET state='summary_only',title=?,updated_at=?,readable_until=? WHERE source_key=?",
            (
                report_id,
                now,
                source["readable_until"] if _valid_cutoff(source["readable_until"]) else None,
                report_id,
            ),
        )
        remaining = MAX_RETAINED_SUMMARY_CHARS
        for node_id in _linked_nodes(db, report_id):
            node = db.execute("SELECT * FROM kb_nodes WHERE node_id=?", (node_id,)).fetchone()
            if node is None:
                continue  # A preceding parent deletion cascaded to this node.
            if node["retention_class"] == "source_excerpt":
                kb_store._delete_nodes(db, [node_id])
                continue
            body = node["body"]
            title = report_id if node["retention_class"] == "metadata" else node["title"][:256]
            if node["retention_class"] == "user_summary":
                title = title[:remaining]
                remaining -= len(title)
                body = body[:remaining]
                remaining -= len(body)
            elif node["retention_class"] == "metadata":
                body = ""
            # Never reuse the old search_text; its producer may have included excerpts.
            db.execute(
                "UPDATE kb_nodes SET title=?,body=?,search_text=?,updated_at=? WHERE node_id=?",
                (
                    title,
                    body,
                    ""
                    if node["kind"] == "notes_wire_metadata"
                    else build_search_text(title + " " + body),
                    now,
                    node_id,
                ),
            )
        _scrub_hot(kb_store, db, report_id, now, deleted=False)
        _rebuild_fts(db)
        kb_store._bump(db, generation=True)
    _rewrite_cold_sessions(kb_store, owner_user_id, report_id, now=now)
    return True


def sweep_expired_reports(kb_store, owner_user_id, *, now=None):
    now = kb_store._now(now)
    with kb_store.connection(owner_user_id) as db:
        reports = [
            r[0]
            for r in db.execute(
                f"SELECT source_key FROM kb_sources s WHERE source_type='report' AND state NOT IN ('deleted','blocked') AND (state='summary_only' OR NOT {_readable_sql('s')})",
                (now,),
            )
        ]
    return sum(
        apply_report_cold_archive(kb_store, owner_user_id, report, now=now) for report in reports
    )


@contextmanager
def _journal(kb_store, owner_user_id, *, create):
    with private_user_directory(kb_store.data_dir, owner_user_id, create=create) as directory:
        fd = _regular_file(
            directory,
            "private-deletions.jsonl",
            os.O_RDWR | os.O_APPEND | (os.O_CREAT if create else 0),
        )
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield fd
            if create:
                os.fsync(directory)
        finally:
            os.close(fd)


def _journal_fact(owner, report_id, now):
    if not isinstance(report_id, str) or not 1 <= len(report_id) <= 200:
        raise ValueError("bounded source identifier required")
    return dict(
        ownerUserId=validate_strict_user_id(owner), kind="report", objectId=report_id, at=now
    )


def _append_private_journal(kb_store, owner, report_id, now):
    fact = _journal_fact(owner, report_id, now)
    payload = _json(fact).encode()
    frame = (
        _json(
            dict(
                privateJournalVersion=1,
                bytes=len(payload),
                sha256=hashlib.sha256(payload).hexdigest(),
                fact=fact,
            )
        )
        + "\n"
    ).encode()
    with _journal(kb_store, owner, create=True) as fd:
        # A damaged tail must not be hidden by appending another valid frame.
        if os.fstat(fd).st_size and os.pread(fd, 1, os.fstat(fd).st_size - 1) != b"\n":
            raise PrivateJournalError("truncated private deletion journal")
        pending = memoryview(frame)
        while pending:
            pending = pending[os.write(fd, pending) :]
        os.fsync(fd)


def purge_deleted_report(
    kb_store, owner_user_id, report_id, *, now=None, write_private_journal=True
):
    now = kb_store._now(now)
    # Open and verify ownership before touching the independent journal.
    with kb_store.connection(owner_user_id) as db:
        source = db.execute(
            "SELECT source_key,source_id FROM kb_sources WHERE source_type='report' AND (source_key=? OR source_id=?)",
            (report_id, report_id),
        ).fetchone()
    raw_id = source[1] if source else report_id
    report_id = source[0] if source else report_id
    if write_private_journal:
        _append_private_journal(kb_store, owner_user_id, raw_id, now)
    # Commit denial separately: partial cleanup can never expose stale search results.
    with kb_store.transaction(owner_user_id) as db:
        db.execute(
            "INSERT INTO kb_tombstones VALUES('report',?,1,1,?) ON CONFLICT(source_type,source_id) DO UPDATE SET permanently_blocked=1",
            (raw_id, now),
        )
        db.execute(
            "INSERT INTO kb_sources VALUES(?,?,'report','1',NULL,'','deleted',NULL,?,?) ON CONFLICT(source_key) DO UPDATE SET state='deleted',title='',readable_until=NULL,updated_at=excluded.updated_at",
            (report_id, raw_id, now, now),
        )
        for key in _derived_sources(db, report_id):
            row = db.execute(
                "SELECT source_type,source_id FROM kb_sources WHERE source_key=?", (key,)
            ).fetchone()
            db.execute(
                "INSERT INTO kb_tombstones VALUES(?,?,1,1,?) ON CONFLICT(source_type,source_id) DO UPDATE SET permanently_blocked=1",
                (*row, now),
            )
            db.execute(
                "UPDATE kb_sources SET state='deleted',title='',readable_until=NULL,updated_at=? WHERE source_key=?",
                (now, key),
            )
        kb_store._bump(db, generation=True)
    with kb_store.transaction(owner_user_id) as db:
        _scrub_hot(kb_store, db, report_id, now, deleted=True)
        kb_store._delete_nodes(db, _linked_nodes(db, report_id))
        db.execute(
            "DELETE FROM agent_source_refs WHERE source_id=? AND target_type NOT IN ('session','source')",
            (report_id,),
        )
        _rebuild_fts(db)
        kb_store._bump(db, generation=True)
    _rewrite_cold_sessions(kb_store, owner_user_id, report_id, now=now)
    return True


def replay_private_deletion_journal(kb_store, owner_user_id):
    validate_strict_user_id(owner_user_id)
    with kb_store.connection(owner_user_id), _cold_operations_lock(kb_store, owner_user_id):
        _reconcile_rewrites(kb_store, owner_user_id)
    facts = []
    try:
        with _journal(kb_store, owner_user_id, create=False) as fd:
            with os.fdopen(os.dup(fd), "rb") as stream:
                stream.seek(0)
                while line := stream.readline(_MAX_JOURNAL_LINE + 1):
                    try:
                        if len(line) > _MAX_JOURNAL_LINE or not line.endswith(b"\n"):
                            raise ValueError
                        frame = json.loads(line)
                        if (
                            set(frame) != {"privateJournalVersion", "bytes", "sha256", "fact"}
                            or type(frame["privateJournalVersion"]) is not int
                            or frame["privateJournalVersion"] != 1
                        ):
                            raise ValueError
                        fact = frame["fact"]
                        payload = _json(fact).encode()
                        if (
                            type(frame["bytes"]) is not int
                            or len(payload) != frame["bytes"]
                            or hashlib.sha256(payload).hexdigest() != frame["sha256"]
                        ):
                            raise ValueError
                        if (
                            set(fact) != {"ownerUserId", "kind", "objectId", "at"}
                            or fact["kind"] != "report"
                            or fact["ownerUserId"] != owner_user_id
                            or type(fact["at"]) not in (int, float)
                        ):
                            raise ValueError
                        _journal_fact(owner_user_id, fact["objectId"], fact["at"])
                        facts.append(fact)
                    except (ValueError, KeyError, TypeError, UnicodeError) as exc:
                        raise PrivateJournalError("invalid private deletion journal frame") from exc
    except FileNotFoundError:
        return 0
    # Validate the entire journal before applying any record. Never silently skip a tail.
    for fact in facts:
        purge_deleted_report(
            kb_store, owner_user_id, fact["objectId"], now=fact["at"], write_private_journal=False
        )
    return len(facts)


@contextmanager
def _cold_directory(kb_store, owner, key, *, create=False):
    if not isinstance(key, str) or not _COLD_KEY.fullmatch(key):
        raise ColdArchiveError("invalid cold storage key")
    with private_user_directory(kb_store.data_dir, owner, create=create) as user_dir:
        fd = os.dup(user_dir)
        try:
            for component in key.split("/")[:-1]:
                child = _private_child(fd, component, create=create)
                os.close(fd)
                fd = child
            yield fd, key.rsplit("/", 1)[1]
        finally:
            os.close(fd)


@contextmanager
def _cold_operations_lock(kb_store, owner):
    """Serialize archive publication and purge across independent pools/processes."""
    with private_user_directory(kb_store.data_dir, owner) as directory:
        fd = _regular_file(directory, ".cold-operations.lock", os.O_RDWR | os.O_CREAT)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            os.close(fd)


def _remove_unreferenced_archives(kb_store, owner, db):
    """Discard crash-left staging and uncommitted snapshots under the publication lock."""
    referenced = {
        r[0]
        for r in db.execute(
            "SELECT cold_storage_key FROM agent_sessions WHERE cold_storage_key IS NOT NULL"
        )
    }
    with private_user_directory(kb_store.data_dir, owner) as directory:
        try:
            cold = _private_child(directory, "cold")
        except FileNotFoundError:
            return
        try:
            try:
                sessions = _private_child(cold, "sessions")
            except FileNotFoundError:
                return
            try:
                for month in os.listdir(sessions):
                    if not re.fullmatch(r"[0-9]{4}-(?:0[1-9]|1[0-2])", month):
                        continue
                    month_fd = _private_child(sessions, month)
                    try:
                        for name in os.listdir(month_fd):
                            key = f"cold/sessions/{month}/{name}"
                            staged = re.fullmatch(r"(.+\.jsonl\.gz)\.[0-9a-f]{32}\.tmp", name)
                            if staged:
                                valid = _COLD_KEY.fullmatch(f"cold/sessions/{month}/{staged[1]}")
                            else:
                                valid = _COLD_KEY.fullmatch(key) and key not in referenced
                            if valid:
                                fd = _regular_file(month_fd, name, os.O_RDONLY)
                                os.close(fd)
                                os.unlink(name, dir_fd=month_fd)
                        os.fsync(month_fd)
                    finally:
                        os.close(month_fd)
            finally:
                os.close(sessions)
        finally:
            os.close(cold)


def _stage_archive(kb_store, owner, key, records):
    with _cold_directory(kb_store, owner, key, create=True) as (directory, filename):
        temporary = filename + "." + uuid4().hex + ".tmp"
        try:
            fd = _regular_file(directory, temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
            with os.fdopen(fd, "wb") as stream:
                with gzip.GzipFile(filename="", mode="wb", fileobj=stream, mtime=0) as compressed:
                    total = 0
                    for record in records:
                        line = (_json(record) + "\n").encode()
                        total += len(line)
                        if len(line) > 256 * 1024 or total > 64 * 1024 * 1024:
                            raise ColdArchiveError("cold session exceeds archive limits")
                        compressed.write(line)
                stream.flush()
                os.fsync(stream.fileno())
            sha = hashlib.sha256()
            fd = _regular_file(directory, temporary, os.O_RDONLY)
            with os.fdopen(fd, "rb") as stream:
                if os.fstat(stream.fileno()).st_size > 16 * 1024 * 1024:
                    raise ColdArchiveError("cold session exceeds compressed limit")
                while block := stream.read(65536):
                    sha.update(block)
            os.fsync(directory)
            return temporary, sha.hexdigest()
        except BaseException:
            try:
                os.unlink(temporary, dir_fd=directory)
            except FileNotFoundError:
                pass
            raise


def _write_archive(kb_store, owner, key, records):
    temporary, sha = _stage_archive(kb_store, owner, key, records)
    with _cold_directory(kb_store, owner, key) as (directory, filename):
        os.replace(temporary, filename, src_dir_fd=directory, dst_dir_fd=directory)
        os.fsync(directory)
    return sha


@contextmanager
def _intent_directory(kb_store, owner, *, create=False):
    with private_user_directory(kb_store.data_dir, owner) as user_dir:
        cold = _private_child(user_dir, "cold", create=create)
        try:
            intents = _private_child(cold, ".rewrite-intents", create=create)
            try:
                yield intents
            finally:
                os.close(intents)
        finally:
            os.close(cold)


def _write_intent(kb_store, owner, intent):
    with _intent_directory(kb_store, owner, create=True) as directory:
        temporary = uuid4().hex + ".tmp"
        fd = _regular_file(directory, temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL)
        try:
            with os.fdopen(fd, "wb") as stream:
                stream.write((_json(intent) + "\n").encode())
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(
                temporary,
                intent["session_id"] + ".json",
                src_dir_fd=directory,
                dst_dir_fd=directory,
            )
            os.fsync(directory)
        finally:
            try:
                os.unlink(temporary, dir_fd=directory)
            except FileNotFoundError:
                pass


def _archive_hash(directory, name):
    fd = _regular_file(directory, name, os.O_RDONLY)
    with os.fdopen(fd, "rb") as stream:
        if os.fstat(stream.fileno()).st_size > 16 * 1024 * 1024:
            raise ColdArchiveError("compressed byte limit exceeded")
        sha = hashlib.sha256()
        while block := stream.read(65536):
            sha.update(block)
        return sha.hexdigest()


def _finish_rewrite(kb_store, owner, intent):
    key = intent["cold_storage_key"]
    with kb_store.transaction(owner) as writer:
        row = writer.execute(
            "SELECT cold_storage_key,cold_sha256 FROM agent_sessions WHERE session_id=?",
            (intent["session_id"],),
        ).fetchone()
        if (
            row is None
            or row[0] != key
            or row[1] not in {intent["old_sha256"], intent["new_sha256"]}
        ):
            raise ColdArchiveError("rewrite intent conflicts with database")
        with _cold_directory(kb_store, owner, key) as (directory, filename):
            actual = _archive_hash(directory, filename)
            if actual == intent["old_sha256"] and actual != intent["new_sha256"]:
                if _archive_hash(directory, intent["staged_name"]) != intent["new_sha256"]:
                    raise ColdArchiveError("rewrite staging SHA-256 mismatch")
                os.replace(
                    intent["staged_name"], filename, src_dir_fd=directory, dst_dir_fd=directory
                )
            elif actual != intent["new_sha256"]:
                raise ColdArchiveError("cold archive SHA-256 mismatch during rewrite recovery")
            # Recovery may see the renamed file before the original directory fsync.
            # Make the target durable even when it already has new_sha256.
            os.fsync(directory)
        writer.execute(
            "UPDATE agent_sessions SET cold_sha256=? WHERE session_id=? AND cold_sha256=?",
            (intent["new_sha256"], intent["session_id"], intent["old_sha256"]),
        )
        kb_store._bump(writer)
    # Only remove the durable recovery fact after the SQLite pointer commit.
    with _cold_directory(kb_store, owner, key) as (directory, _):
        try:
            os.unlink(intent["staged_name"], dir_fd=directory)
            os.fsync(directory)
        except FileNotFoundError:
            pass
    with _intent_directory(kb_store, owner) as directory:
        os.unlink(intent["session_id"] + ".json", dir_fd=directory)
        os.fsync(directory)


def _reconcile_rewrites(kb_store, owner):
    # Caller holds the cross-process cold-operations lock. Do this before orphan
    # cleanup, otherwise a recoverable staging file could be discarded.
    try:
        with _intent_directory(kb_store, owner) as directory:
            intents = []
            for name in sorted(os.listdir(directory)):
                if not name.endswith(".json"):
                    continue
                try:
                    validate_strict_user_id(name[:-5])
                    fd = _regular_file(directory, name, os.O_RDONLY)
                    with os.fdopen(fd, "rb") as stream:
                        encoded = stream.read(16385)
                    if len(encoded) > 16384:
                        raise ValueError("oversized rewrite intent")
                    intent = json.loads(encoded)
                    if set(intent) != {
                        "session_id",
                        "cold_storage_key",
                        "old_sha256",
                        "new_sha256",
                        "staged_name",
                    }:
                        raise ValueError("invalid rewrite intent fields")
                    if intent["session_id"] != name[:-5] or not _COLD_KEY.fullmatch(
                        intent["cold_storage_key"]
                    ):
                        raise ValueError("invalid rewrite identity")
                    filename = intent["cold_storage_key"].rsplit("/", 1)[1]
                    if filename != name[:-5] + ".jsonl.gz" or not re.fullmatch(
                        re.escape(filename) + r"\.[0-9a-f]{32}\.tmp", intent["staged_name"]
                    ):
                        raise ValueError("invalid rewrite staging name")
                    if any(
                        not re.fullmatch(r"[0-9a-f]{64}", intent[k])
                        for k in ("old_sha256", "new_sha256")
                    ):
                        raise ValueError("invalid rewrite digest")
                    intents.append(intent)
                except (ValueError, TypeError, KeyError, OSError) as exc:
                    raise ColdArchiveError("invalid cold rewrite intent") from exc
    except FileNotFoundError:
        return
    for intent in intents:
        try:
            _finish_rewrite(kb_store, owner, intent)
        except OSError as exc:
            raise ColdArchiveError("cold rewrite recovery file unavailable") from exc


def _read_archive(
    kb_store,
    owner,
    key,
    expected_sha,
    *,
    max_compressed_bytes,
    max_decompressed_bytes,
    max_line_bytes,
):
    for value in (max_compressed_bytes, max_decompressed_bytes, max_line_bytes):
        if type(value) is not int or value < 1:
            raise ValueError("positive archive limits required")
    with _cold_directory(kb_store, owner, key) as (directory, filename):
        fd = _regular_file(directory, filename, os.O_RDONLY)
        with os.fdopen(fd, "rb") as stream:
            if os.fstat(stream.fileno()).st_size > max_compressed_bytes:
                raise ColdArchiveError("compressed byte limit exceeded")
            sha, consumed = hashlib.sha256(), 0
            while block := stream.read(min(65536, max_compressed_bytes - consumed + 1)):
                consumed += len(block)
                if consumed > max_compressed_bytes:
                    raise ColdArchiveError("compressed byte limit exceeded")
                sha.update(block)
            if sha.hexdigest() != expected_sha:
                raise ColdArchiveError("cold archive SHA-256 mismatch")
            stream.seek(0)
            records, total = [], 0
            try:
                with gzip.GzipFile(fileobj=stream, mode="rb") as compressed:
                    while line := compressed.readline(
                        min(max_line_bytes, max_decompressed_bytes - total) + 1
                    ):
                        total += len(line)
                        if total > max_decompressed_bytes:
                            raise ColdArchiveError("decompressed byte limit exceeded")
                        if len(line) > max_line_bytes or not line.endswith(b"\n"):
                            raise ColdArchiveError("archive line byte limit exceeded")
                        record = json.loads(line)
                        if (
                            not isinstance(record, dict)
                            or set(record) != {"table", "row"}
                            or record["table"] not in {"agent_sessions", *_ARCHIVE_TABLES}
                            or not isinstance(record["row"], dict)
                        ):
                            raise ColdArchiveError("invalid cold session record")
                        records.append(record)
            except (OSError, EOFError, UnicodeError, json.JSONDecodeError, RecursionError) as exc:
                raise ColdArchiveError("invalid gzip JSONL archive") from exc
            return records


def _payload_records(db, session):
    session_row = dict(session)
    session_row["source_refs_json"] = _json(
        [
            r[0]
            for r in db.execute(
                "SELECT DISTINCT source_id FROM agent_source_refs WHERE target_type IN ('notepad','session') AND target_id=? ORDER BY source_id",
                (session["session_id"],),
            )
        ]
    )
    yield dict(table="agent_sessions", row=session_row)
    session_id = session["session_id"]
    for table in _ARCHIVE_TABLES:
        if table in {"agent_turn_events", "agent_tool_calls"}:
            rows = db.execute(
                f"SELECT * FROM {table} WHERE turn_id IN (SELECT turn_id FROM agent_turns WHERE session_id=?) ORDER BY rowid",
                (session_id,),
            )
        else:
            rows = db.execute(
                f"SELECT * FROM {table} WHERE session_id=? ORDER BY rowid", (session_id,)
            )
        for row in rows:
            yield dict(table=table, row=dict(row))


def archive_inactive_sessions(kb_store, owner_user_id, *, now=None, inactive_seconds=180 * 86400):
    with kb_store.connection(owner_user_id) as db, _cold_operations_lock(kb_store, owner_user_id):
        _reconcile_rewrites(kb_store, owner_user_id)
        _remove_unreferenced_archives(kb_store, owner_user_id, db)
        try:
            return _archive_inactive_sessions(
                kb_store, owner_user_id, now=now, inactive_seconds=inactive_seconds
            )
        finally:
            _remove_unreferenced_archives(kb_store, owner_user_id, db)


def _archive_inactive_sessions(kb_store, owner_user_id, *, now, inactive_seconds):
    now = kb_store._now(now)
    if type(inactive_seconds) not in (int, float) or inactive_seconds < 0:
        raise ValueError("invalid inactivity period")
    count = 0
    with kb_store.connection(owner_user_id) as db:
        candidates = [
            r[0]
            for r in db.execute(
                "SELECT session_id FROM agent_sessions WHERE deleted_at IS NULL AND archived_at IS NULL AND last_active_at<=? AND NOT EXISTS(SELECT 1 FROM agent_turns t WHERE t.session_id=agent_sessions.session_id AND t.state IN ('prepared','running')) ORDER BY session_id",
                (now - inactive_seconds,),
            )
        ]
        for session_id in candidates:
            validate_strict_user_id(session_id)
            key = f"cold/sessions/{datetime.fromtimestamp(now, timezone.utc):%Y-%m}/{session_id}.jsonl.gz"
            # Snapshot under a read transaction; no write lock during compression/fsync.
            db.execute("BEGIN")
            try:
                session = db.execute(
                    "SELECT * FROM agent_sessions WHERE session_id=?", (session_id,)
                ).fetchone()
                generation = db.execute("SELECT change_seq FROM agent_kb_meta").fetchone()[0]
                sha = _write_archive(
                    kb_store,
                    owner_user_id,
                    key,
                    _redact_records(db, list(_payload_records(db, session)), now),
                )
            finally:
                db.rollback()
            with kb_store.transaction(owner_user_id) as writer:
                current = writer.execute(
                    "SELECT * FROM agent_sessions WHERE session_id=?", (session_id,)
                ).fetchone()
                if (
                    current is None
                    or current["deleted_at"] is not None
                    or current["archived_at"] is not None
                    or now - current["last_active_at"] < inactive_seconds
                    or writer.execute("SELECT change_seq FROM agent_kb_meta").fetchone()[0]
                    != generation
                    or writer.execute(
                        "SELECT 1 FROM agent_turns WHERE session_id=? AND state IN ('prepared','running')",
                        (session_id,),
                    ).fetchone()
                ):
                    continue  # Unreferenced archive is never visible through the loader.
                writer.execute(
                    "UPDATE agent_sessions SET cold_storage_key=?,cold_sha256=?,archived_at=? WHERE session_id=?",
                    (key, sha, now, session_id),
                )
                source_id = "session:" + session_id
                session_sources = [
                    r[0]
                    for r in writer.execute(
                        "SELECT source_id FROM agent_source_refs WHERE target_type='session' AND target_id=?",
                        (session_id,),
                    )
                ]
                session_sources = _source_ancestors(writer, session_sources)
                denied = False
                for ref in session_sources:
                    try:
                        kb_store._source(writer, ref, now)
                    except SourceDeletedError:
                        denied = True
                writer.execute(
                    "INSERT OR IGNORE INTO kb_sources VALUES(?,?,'session','1',?,?,'ready',NULL,?,?)",
                    (
                        source_id,
                        session_id,
                        current["study_id"],
                        "" if denied else current["title"][:256],
                        now,
                        now,
                    ),
                )
                if not denied:
                    node_id = source_id + ":summary"
                    kb_store._refs(writer, session_sources, "source", source_id, now)
                    remaining = MAX_RETAINED_SUMMARY_CHARS
                    for ref in _source_ancestors(writer, {source_id, *session_sources}):
                        ancestor, _ = kb_store._source(writer, ref, now)
                        if ancestor["source_type"] == "report":
                            remaining = min(
                                remaining,
                                max(
                                    0,
                                    MAX_RETAINED_SUMMARY_CHARS
                                    - _summary_chars(writer, ref, exclude_node=node_id),
                                ),
                            )
                    title = current["title"][: min(256, remaining)]
                    body = (current["summary"] or "Archived session")[: remaining - len(title)]
                    kb_store._node(
                        writer,
                        node_id,
                        source_id,
                        level=1,
                        kind="session_summary",
                        retention_class="user_summary" if remaining else "metadata",
                        title=title if remaining else source_id,
                        body=body if remaining else "",
                        session_id=session_id,
                        source_refs=session_sources,
                        now=now,
                    )
                detail_nodes = [
                    r[0]
                    for r in writer.execute(
                        "SELECT node_id FROM kb_nodes WHERE session_id=? AND level>=2 AND memory_id IS NULL AND note_id IS NULL",
                        (session_id,),
                    )
                ]
                kb_store._delete_nodes(writer, detail_nodes)
                # Keep provenance refs: they are needed to scrub cold records after deletion.
                writer.execute("DELETE FROM agent_messages WHERE session_id=?", (session_id,))
                writer.execute("DELETE FROM agent_turns WHERE session_id=?", (session_id,))
                kb_store._bump(writer)
                count += 1
    return count


def _redact_records(db, records, now, *, force_source=None):
    blocked = {
        r[0] for r in db.execute("SELECT source_id FROM kb_tombstones WHERE permanently_blocked=1")
    }
    sources = [dict(row) for row in db.execute("SELECT * FROM kb_sources")]
    blocked_keys = {
        row["source_key"]
        for row in sources
        if row["state"] in {"deleted", "blocked"}
        or _report_unreadable(row, now)
        or row["source_id"] in blocked
        or row["source_key"] in blocked
    }
    if force_source:
        blocked_keys.add(force_source)
    for key in list(blocked_keys):
        blocked_keys.update(_derived_sources(db, key))
    blocked.update(blocked_keys)
    blocked.update(row["source_id"] for row in sources if row["source_key"] in blocked_keys)
    refs = {}
    for source, kind, target in db.execute(
        "SELECT source_id,target_type,target_id FROM agent_source_refs"
    ):
        if source in blocked:
            refs[(kind, target)] = True
    result = []
    session_blocked = any(
        record["table"] == "agent_sessions"
        and (
            ("session", record["row"].get("session_id")) in refs
            or any(_references(record["row"], source) for source in blocked)
        )
        for record in records
    )
    for record in records:
        row, table = dict(record["row"]), record["table"]
        if table == "agent_messages":
            target = ("message", row.get("message_id"))
        elif table == "agent_turn_events":
            target = ("event", f"{row.get('turn_id')}:{row.get('seq')}")
        elif table == "agent_tool_calls":
            target = ("tool", row.get("call_id"))
        else:
            target = ("notepad", row.get("session_id"))
        if session_blocked or target in refs or any(_references(row, source) for source in blocked):
            if table == "agent_messages":
                row.update(body="", source_refs_json="[]")
            elif table == "agent_turn_events":
                row.update(payload_json="{}", source_refs_json="[]")
            elif table == "agent_tool_calls":
                row.update(input_json="{}", output_json="{}", source_refs_json="[]")
            elif table == "agent_sessions":
                row.update(notepad_json="{}", summary="", title="", source_refs_json="[]")
            row["source_redacted"] = True
        result.append(dict(table=table, row=row))
    return result


def load_cold_session(
    kb_store,
    owner_user_id,
    session_id,
    *,
    now=None,
    max_compressed_bytes=16 * 1024 * 1024,
    max_decompressed_bytes=64 * 1024 * 1024,
    max_line_bytes=256 * 1024,
):
    validate_strict_user_id(owner_user_id)
    validate_strict_user_id(session_id)
    with kb_store.connection(owner_user_id) as db, _cold_operations_lock(kb_store, owner_user_id):
        _reconcile_rewrites(kb_store, owner_user_id)
        session = kb_store._session(db, session_id, writable=False)
        if (
            session["archived_at"] is None
            or not session["cold_storage_key"]
            or session["cold_storage_key"].rsplit("/", 1)[-1] != session_id + ".jsonl.gz"
        ):
            raise ColdArchiveError("cold session unavailable")
        records = _read_archive(
            kb_store,
            owner_user_id,
            session["cold_storage_key"],
            session["cold_sha256"],
            max_compressed_bytes=max_compressed_bytes,
            max_decompressed_bytes=max_decompressed_bytes,
            max_line_bytes=max_line_bytes,
        )
        # Re-read after I/O; readers never trust authorization/retention from the archive.
        current = kb_store._session(db, session_id, writable=False)
        if current["cold_sha256"] != session["cold_sha256"]:
            raise ColdArchiveError("cold session changed during load")
        if (
            not records
            or records[0]["table"] != "agent_sessions"
            or records[0]["row"].get("session_id") != session_id
        ):
            raise ColdArchiveError("cold session identity mismatch")
        return _redact_records(db, records, kb_store._now(now))


def _rewrite_cold_sessions(kb_store, owner, report_id, *, now):
    with kb_store.connection(owner) as db, _cold_operations_lock(kb_store, owner):
        _reconcile_rewrites(kb_store, owner)
        _remove_unreferenced_archives(kb_store, owner, db)
        _rewrite_referenced_cold_sessions(kb_store, owner, report_id, now=now)


def _rewrite_referenced_cold_sessions(kb_store, owner, report_id, *, now):
    with kb_store.connection(owner) as db:
        sessions = db.execute(
            "SELECT * FROM agent_sessions WHERE cold_storage_key IS NOT NULL"
        ).fetchall()
        for session in sessions:
            records = _read_archive(
                kb_store,
                owner,
                session["cold_storage_key"],
                session["cold_sha256"],
                max_compressed_bytes=16 * 1024 * 1024,
                max_decompressed_bytes=64 * 1024 * 1024,
                max_line_bytes=256 * 1024,
            )
            cleaned = _redact_records(db, records, now, force_source=report_id)
            if cleaned == records:
                continue
            staged, sha = _stage_archive(kb_store, owner, session["cold_storage_key"], cleaned)
            intent = dict(
                session_id=session["session_id"],
                cold_storage_key=session["cold_storage_key"],
                old_sha256=session["cold_sha256"],
                new_sha256=sha,
                staged_name=staged,
            )
            _write_intent(kb_store, owner, intent)
            _finish_rewrite(kb_store, owner, intent)
