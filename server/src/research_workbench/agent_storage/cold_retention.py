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

from .user_kb_store import (
    MAX_RETAINED_SUMMARY_CHARS,
    _json,
    _private_child,
    _regular_file,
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
    if isinstance(value, str):
        return source_id in value
    if isinstance(value, dict):
        return any(_references(k, source_id) or _references(v, source_id) for k, v in value.items())
    if isinstance(value, (list, tuple)):
        return any(_references(v, source_id) for v in value)
    return False


def _linked_nodes(db, report_id):
    return [
        r[0]
        for r in db.execute(
            "SELECT node_id FROM kb_nodes WHERE source_id=? OR node_id IN (SELECT target_id FROM agent_source_refs WHERE source_id=? AND target_type='node')",
            (report_id, report_id),
        )
    ]


def _scrub_hot(kb_store, db, report_id, now, *, deleted):
    # Provenance is authoritative; embedded IDs are an additional conservative guard.
    refs = {
        (r[0], r[1])
        for r in db.execute(
            "SELECT target_type,target_id FROM agent_source_refs WHERE source_id=?", (report_id,)
        )
    }
    for row in db.execute("SELECT * FROM agent_memories").fetchall():
        if ("memory", row["memory_id"]) in refs or _references(row["source_refs_json"], report_id):
            kb_store._undo_memory(db, row["memory_id"], now)
    for row in db.execute("SELECT session_id,notepad_json FROM agent_sessions").fetchall():
        if deleted and ("session", row["session_id"]) in refs:
            db.execute(
                "UPDATE agent_sessions SET summary='' WHERE session_id=?", (row["session_id"],)
            )
        if ("notepad", row["session_id"]) in refs or _references(row["notepad_json"], report_id):
            db.execute(
                "UPDATE agent_sessions SET notepad_json='{}' WHERE session_id=?",
                (row["session_id"],),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='notepad' AND target_id=?",
                (row["session_id"],),
            )
    for row in db.execute("SELECT * FROM agent_messages").fetchall():
        if ("message", row["message_id"]) in refs or _references(dict(row), report_id):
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
        if ("event", target) in refs or _references(dict(row), report_id):
            db.execute(
                "UPDATE agent_turn_events SET payload_json='{}',source_refs_json='[]' WHERE turn_id=? AND seq=?",
                (row["turn_id"], row["seq"]),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='event' AND target_id=?", (target,)
            )
    for row in db.execute("SELECT * FROM agent_tool_calls").fetchall():
        if ("tool", row["call_id"]) in refs or _references(dict(row), report_id):
            db.execute(
                "UPDATE agent_tool_calls SET input_json='{}',output_json='{}',source_refs_json='[]' WHERE call_id=?",
                (row["call_id"],),
            )
            db.execute(
                "DELETE FROM agent_source_refs WHERE target_type='tool' AND target_id=?",
                (row["call_id"],),
            )
    notes = db.execute(
        "SELECT * FROM highlight_notes WHERE report_id=? OR source_id=? OR note_id IN (SELECT target_id FROM agent_source_refs WHERE source_id=? AND target_type='note')",
        (report_id, report_id, report_id),
    ).fetchall()
    for note in notes:
        if deleted:
            kb_store.delete_highlight_note(
                db.execute("SELECT owner_user_id FROM agent_kb_meta").fetchone()[0],
                note["note_id"],
                version=note["version"] + int(note["deleted_at"] is None),
                now=now,
            )
        else:
            db.execute(
                "UPDATE highlight_notes SET highlight_text='',source_archived=1,updated_at=? WHERE note_id=?",
                (now, note["note_id"]),
            )
    db.execute(
        "UPDATE kb_ingest_outbox SET state='cancelled',error_code=? WHERE source_id=? AND (? OR operation='upsert') AND state IN ('pending','running')",
        ("source_deleted" if deleted else "source_archived", report_id, int(deleted)),
    )


def apply_report_cold_archive(kb_store, owner_user_id, report_id, *, now=None):
    now = kb_store._now(now)
    with kb_store.transaction(owner_user_id) as db:
        source = db.execute(
            "SELECT * FROM kb_sources WHERE source_id=? AND source_type='report'", (report_id,)
        ).fetchone()
        if source is None:
            return False
        if (
            source["state"] == "deleted"
            or db.execute(
                "SELECT 1 FROM kb_tombstones WHERE source_id=? AND permanently_blocked=1",
                (report_id,),
            ).fetchone()
        ):
            return False
        if source["readable_until"] is None or now < source["readable_until"]:
            return False
        if source["state"] == "blocked":
            return False  # retention must never turn a denied source into a readable one
        db.execute(
            "UPDATE kb_sources SET state='summary_only',title=?,updated_at=? WHERE source_id=?",
            (report_id, now, report_id),
        )
        for node_id in _linked_nodes(db, report_id):
            node = db.execute("SELECT * FROM kb_nodes WHERE node_id=?", (node_id,)).fetchone()
            if node["retention_class"] == "source_excerpt":
                kb_store._delete_nodes(db, [node_id])
                continue
            body = node["body"]
            if node["retention_class"] == "user_summary":
                body = body[:MAX_RETAINED_SUMMARY_CHARS]
            elif node["retention_class"] == "metadata":
                body = ""
            # Never reuse the old search_text; its producer may have included excerpts.
            title = report_id if node["retention_class"] == "metadata" else node["title"][:256]
            db.execute(
                "UPDATE kb_nodes SET title=?,body=?,search_text=?,updated_at=? WHERE node_id=?",
                (title, body, build_search_text(title + " " + body), now, node_id),
            )
        _scrub_hot(kb_store, db, report_id, now, deleted=False)
        kb_store._bump(db, generation=True)
    _rewrite_cold_sessions(kb_store, owner_user_id, report_id, now=now)
    return True


def sweep_expired_reports(kb_store, owner_user_id, *, now=None):
    now = kb_store._now(now)
    with kb_store.connection(owner_user_id) as db:
        reports = [
            r[0]
            for r in db.execute(
                "SELECT source_id FROM kb_sources WHERE source_type='report' AND state NOT IN ('deleted','blocked') AND readable_until<=?",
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
    with kb_store.connection(owner_user_id):
        pass
    if write_private_journal:
        _append_private_journal(kb_store, owner_user_id, report_id, now)
    # Commit denial separately: partial cleanup can never expose stale search results.
    with kb_store.transaction(owner_user_id) as db:
        db.execute(
            "INSERT INTO kb_tombstones VALUES('report',?,1,1,?) ON CONFLICT(source_type,source_id) DO UPDATE SET permanently_blocked=1",
            (report_id, now),
        )
        db.execute(
            "INSERT INTO kb_sources VALUES(?,'report',1,NULL,'','deleted',NULL,?,?) ON CONFLICT(source_id) DO UPDATE SET state='deleted',title='',updated_at=excluded.updated_at",
            (report_id, now, now),
        )
        kb_store._bump(db, generation=True)
    with kb_store.transaction(owner_user_id) as db:
        kb_store._delete_nodes(db, _linked_nodes(db, report_id))
        _scrub_hot(kb_store, db, report_id, now, deleted=True)
        db.execute("DELETE FROM agent_source_refs WHERE source_id=?", (report_id,))
        kb_store._bump(db, generation=True)
    _rewrite_cold_sessions(kb_store, owner_user_id, report_id, now=now)
    return True


def replay_private_deletion_journal(kb_store, owner_user_id):
    validate_strict_user_id(owner_user_id)
    with kb_store.connection(owner_user_id):
        pass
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


def _write_archive(kb_store, owner, key, records):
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
            os.replace(temporary, filename, src_dir_fd=directory, dst_dir_fd=directory)
            os.fsync(directory)
            return sha.hexdigest()
        finally:
            try:
                os.unlink(temporary, dir_fd=directory)
            except FileNotFoundError:
                pass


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
                sha = _write_archive(kb_store, owner_user_id, key, _payload_records(db, session))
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
                writer.execute(
                    "INSERT OR IGNORE INTO kb_sources VALUES(?,'session',1,?,?,'ready',NULL,?,?)",
                    (source_id, current["study_id"], current["title"][:256], now, now),
                )
                kb_store._node(
                    writer,
                    source_id + ":summary",
                    source_id,
                    level=1,
                    kind="session_summary",
                    retention_class="user_summary",
                    title=current["title"],
                    body=current["summary"] or "Archived session",
                    session_id=session_id,
                    now=now,
                )
                kb_store._refs(writer, session_sources, "node", source_id + ":summary", now)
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
    blocked.update(
        r[0]
        for r in db.execute(
            "SELECT source_id FROM kb_sources WHERE state IN ('deleted','blocked','summary_only') OR readable_until<=?",
            (now,),
        )
    )
    if force_source:
        blocked.add(force_source)
    refs = {}
    for source, kind, target in db.execute(
        "SELECT source_id,target_type,target_id FROM agent_source_refs"
    ):
        if source in blocked:
            refs[(kind, target)] = True
    result = []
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
        if target in refs or any(_references(row, source) for source in blocked):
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
    with kb_store.connection(owner_user_id) as db:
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
            # Owner checkout serializes our file writers; BEGIN IMMEDIATE serializes
            # the checksum pointer against independent SQLite writers.
            with kb_store.transaction(owner) as writer:
                sha = _write_archive(kb_store, owner, session["cold_storage_key"], cleaned)
                writer.execute(
                    "UPDATE agent_sessions SET cold_sha256=? WHERE session_id=?",
                    (sha, session["session_id"]),
                )
                kb_store._bump(writer)
