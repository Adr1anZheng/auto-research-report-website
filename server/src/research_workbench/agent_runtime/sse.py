"""Private, bounded SSE journal and the per-turn connection coordinator.

Only fixed error messages cross the HTTP boundary. The private runtime record is
stored in agent_tool_calls, not in the control plane; it preserves the sequence
high-water mark even when retention or source deletion removes journal rows.
"""

from __future__ import annotations

import asyncio
import json
import math
import re
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from time import monotonic, time
from typing import NamedTuple
from uuid import uuid4

from fastapi import HTTPException

SAFE_ERROR_MESSAGES = {
    "invalid_request": "The request is invalid.",
    "unauthenticated": "Authentication is required.",
    "authz_stale": "Please authenticate again.",
    "forbidden": "This operation is not permitted.",
    "not_found": "The requested resource was not found.",
    "idempotency_conflict": "The request conflicts with an earlier operation.",
    "stream_conflict": "The stream limit has been reached.",
    "stream_resume_unavailable": "This stream cannot be resumed.",
    "quota_exceeded": "The configured quota has been reached.",
    "rate_limited": "Please wait before trying again.",
    "provider_unavailable": "The model provider is unavailable.",
    "tool_failed": "The tool could not complete the operation.",
    "internal_error": "The operation could not be completed.",
    "cancelled": "The turn was cancelled.",
}
ERROR_STATUS = dict(
    invalid_request=400,
    unauthenticated=401,
    authz_stale=401,
    forbidden=403,
    not_found=404,
    idempotency_conflict=409,
    stream_conflict=409,
    stream_resume_unavailable=409,
    quota_exceeded=429,
    rate_limited=429,
    provider_unavailable=502,
    tool_failed=502,
    internal_error=500,
)
SSE_HEADERS = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Cookie",
}
EVENT_TYPES = frozenset(
    {
        "turn.started",
        "thinking.delta",
        "tool.called",
        "tool.result",
        "message.delta",
        "citation.attached",
        "memory.proposed",
        "memory.updated",
        "usage.recorded",
        "error",
        "turn.completed",
    }
)
CONTENT_EVENTS = frozenset(
    {
        "message.delta",
        "citation.attached",
        "tool.result",
        "memory.proposed",
        "memory.updated",
    }
)
TERMINAL_STATES = frozenset({"completed", "cancelled", "failed"})
PHASES = frozenset(
    {"planning", "searching", "retrieving", "synthesizing", "verifying", "finalizing"}
)
STATUSES = frozenset({"started", "in_progress", "completed"})
MAX_PAYLOAD_BYTES = 60_000
MAX_FRAME_BYTES = 65_536
REPLAY_SECONDS = 600.0
REPLAY_EVENTS = 1000


class AgentRuntimeError(HTTPException):
    def __init__(self, status_code, code):
        if code not in ERROR_STATUS:
            status_code, code = 500, "internal_error"
        self.code, self.message = code, SAFE_ERROR_MESSAGES[code]
        super().__init__(status_code, {"code": code, "message": self.message})


def fail(code):
    return AgentRuntimeError(ERROR_STATUS[code], code)


def safe_error_payload(code):
    if code not in SAFE_ERROR_MESSAGES:
        code = "internal_error"
    return dict(
        code=code,
        message=SAFE_ERROR_MESSAGES[code],
        retryable=code in {"rate_limited", "provider_unavailable", "tool_failed"},
        traceId=str(uuid4()),
    )


def utc_iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat().replace("+00:00", "Z")


def json_line(value):
    # Escaping the two Unicode line separators is necessary even with UTF-8 JSON.
    try:
        result = (
            json.dumps(
                value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")
            )
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        )
        result.encode("utf-8")
        return result
    except (ValueError, TypeError, UnicodeError, RecursionError):
        raise fail("invalid_request") from None


def validate_event(event_type, payload):
    if event_type not in EVENT_TYPES or type(payload) is not dict:
        raise fail("invalid_request")
    if event_type == "thinking.delta" and (
        set(payload) != {"phase", "status"}
        or payload["phase"] not in PHASES
        or payload["status"] not in STATUSES
    ):
        raise fail("invalid_request")
    if event_type == "turn.completed" and (
        set(payload) != {"status", "settlementState"}
        or payload["status"] not in TERMINAL_STATES
        or payload["settlementState"] not in {"pending", "settled"}
    ):
        raise fail("invalid_request")
    if event_type == "error" and (
        payload.get("code") not in SAFE_ERROR_MESSAGES
        or payload.get("message") != SAFE_ERROR_MESSAGES[payload["code"]]
    ):
        raise fail("invalid_request")
    if event_type == "message.delta" and not isinstance(payload.get("text"), str):
        raise fail("invalid_request")


def encode_sse_frame(turn_id, seq, event_type, payload, *, at):
    validate_event(event_type, payload)
    if not re.fullmatch(r"[0-9a-f-]{36}", turn_id) or type(seq) is not int or seq < 1:
        raise fail("invalid_request")
    if len(json_line(payload).encode()) > MAX_PAYLOAD_BYTES:
        raise fail("invalid_request")
    data = json_line(dict(v=1, turnId=turn_id, seq=seq, at=utc_iso(at), payload=payload))
    result = f"id: {turn_id}:{seq}\nevent: {event_type}\ndata: {data}\n\n".encode()
    if len(result) > MAX_FRAME_BYTES:
        raise fail("invalid_request")
    return result


def split_message_delta_chunks(text, *, turn_id, message_id, start_seq=1, at=0.0):
    """Yield payloads, preserving codepoints, including JSON escape overhead."""
    if not isinstance(text, str):
        raise fail("invalid_request")
    offset, seq = 0, start_seq
    while offset < len(text) or (offset == 0 and not text):
        low, high, accepted = 0, min(len(text) - offset, MAX_PAYLOAD_BYTES), 0
        while low <= high:
            mid = (low + high) // 2
            payload = dict(messageId=message_id, text=text[offset : offset + mid])
            try:
                encode_sse_frame(turn_id, seq, "message.delta", payload, at=at)
            except AgentRuntimeError:
                high = mid - 1
            else:
                accepted, low = mid, mid + 1
        if not accepted and text:
            raise fail("invalid_request")
        yield dict(messageId=message_id, text=text[offset : offset + accepted])
        if not text:
            break
        offset, seq = offset + accepted, seq + 1


class EventJournal:
    def __init__(self, kb_store, *, clock=time, page_size=50, control_store=None):
        if type(page_size) is not int or not 1 <= page_size <= 50:
            raise ValueError("page_size must be between 1 and 50")
        self.kb_store, self.clock, self.page_size = kb_store, clock, page_size
        self.control_store = control_store

    @staticmethod
    def metadata(db, turn_id):
        row = db.execute(
            "SELECT output_json FROM agent_tool_calls WHERE call_id=?", (f"{turn_id}:runtime",)
        ).fetchone()
        return json.loads(row[0]) if row else {}

    def update_metadata(self, owner, turn_id, **values):
        with self.kb_store.transaction(owner) as db:
            meta = self.metadata(db, turn_id) | values
            db.execute(
                "INSERT INTO agent_tool_calls(call_id,turn_id,tool_name,output_json,created_at) "
                "VALUES(?,?,'_runtime',?,?) ON CONFLICT(call_id) DO UPDATE SET output_json=excluded.output_json",
                (f"{turn_id}:runtime", turn_id, json_line(meta), self.clock()),
            )
            return meta

    def verify_sources(self, owner, source_ids, *, excerpt=True, db=None):
        source_ids = tuple(source_ids)
        if db is None:
            with self.kb_store.connection(owner) as connection:
                return self.verify_sources(owner, source_ids, excerpt=excerpt, db=connection)
        try:
            for source_id in source_ids:
                if not isinstance(source_id, str):
                    raise ValueError("invalid reference")
                self.kb_store._source(db, source_id, self.clock(), excerpt=excerpt)
                if self.control_store is not None:
                    reports = db.execute(
                        "WITH RECURSIVE refs(id) AS (SELECT ? UNION SELECT r.source_id FROM agent_source_refs r JOIN refs ON r.target_id=refs.id WHERE r.target_type='source') SELECT s.source_id,s.study_id FROM kb_sources s JOIN refs ON refs.id=s.source_key WHERE s.source_type='report'",
                        (source_id,),
                    ).fetchall()
                    with self.control_store.connection() as control:
                        for identity, study in reports:
                            if control.execute(
                                "SELECT 1 FROM wb_research_tombstones WHERE (object_id=? AND kind IN ('report','job')) OR (object_id=? AND kind='study')",
                                (identity, study),
                            ).fetchone():
                                raise ValueError("revoked report")
                            report = control.execute(
                                "SELECT owner_user_id,delete_requested_at,user_readable_until,content_state,archive_state FROM wb_research_reports WHERE report_id=?",
                                (identity,),
                            ).fetchone()
                            if report is None:
                                continue
                            cutoff = report["user_readable_until"]
                            if (
                                report["owner_user_id"] != owner
                                or report["delete_requested_at"] is not None
                                or report["content_state"] != "ready"
                                or excerpt
                                and (
                                    report["archive_state"] != "online"
                                    or type(cutoff) not in (int, float)
                                    or not math.isfinite(cutoff)
                                    or cutoff <= max(0, self.clock())
                                )
                            ):
                                raise ValueError("unreadable report")
        except (ValueError, TypeError):
            raise fail("stream_resume_unavailable") from None

    @staticmethod
    def excerpt_event(event_type, payload):
        return not (event_type == "tool.result" and payload.get("sourceArchived") is True)

    def append(self, owner, turn_id, event_type, payload, *, source_ids=()):
        validate_event(event_type, payload)
        with self.kb_store.transaction(owner) as db:
            row = db.execute(
                "SELECT state,session_id FROM agent_turns WHERE turn_id=?", (turn_id,)
            ).fetchone()
            if row is None:
                raise fail("not_found")
            meta = self.metadata(db, turn_id)
            if row[0] in TERMINAL_STATES and not (
                event_type == "turn.completed"
                and meta.get("completionPending") is True
                and row[0] == payload["status"]
            ):
                raise fail("idempotency_conflict")
            if db.execute(
                "SELECT 1 FROM agent_turn_events WHERE turn_id=? AND event_type='turn.completed'",
                (turn_id,),
            ).fetchone():
                raise fail("idempotency_conflict")
            max_seq = db.execute(
                "SELECT COALESCE(MAX(seq),0) FROM agent_turn_events WHERE turn_id=?", (turn_id,)
            ).fetchone()[0]
            high = max(meta.get("lastSeq", max_seq), max_seq)
            if high != max_seq and event_type not in {"error", "turn.completed"}:
                raise fail("stream_resume_unavailable")
            now, seq = self.clock(), high + 1
            encode_sse_frame(turn_id, seq, event_type, payload, at=now)
            excerpt = self.excerpt_event(event_type, payload)
            self.verify_sources(owner, source_ids, db=db, excerpt=excerpt)
            self.kb_store._session(db, row["session_id"])
            self.kb_store._refs(db, source_ids, "event", f"{turn_id}:{seq}", now, excerpt=excerpt)
            self.kb_store._refs(db, source_ids, "session", row["session_id"], now)
            db.execute(
                "INSERT INTO agent_turn_events VALUES(?,?,?,?,?,?)",
                (
                    turn_id,
                    seq,
                    event_type,
                    json_line(payload),
                    json_line(sorted(set(source_ids))),
                    now,
                ),
            )
            if event_type == "turn.completed":
                db.execute(
                    "UPDATE agent_turns SET state=?,completed_at=? WHERE turn_id=?",
                    (payload["status"], now, turn_id),
                )
            db.execute(
                "UPDATE agent_sessions SET last_active_at=? WHERE session_id=?",
                (now, row["session_id"]),
            )
            self.kb_store._bump(db)
            actual = seq
            expired = db.execute(
                "SELECT COALESCE(MAX(seq),0) FROM agent_turn_events WHERE turn_id=? AND created_at<?",
                (turn_id, now - REPLAY_SECONDS),
            ).fetchone()[0]
            floor = max(meta.get("firstSeq", 1), seq - REPLAY_EVENTS + 1, expired + 1)
            self.update_metadata(
                owner,
                turn_id,
                lastSeq=actual,
                firstSeq=floor,
                **({"completionPending": False} if event_type == "turn.completed" else {}),
            )
            db.execute(
                "DELETE FROM agent_turn_events WHERE turn_id=? AND (created_at<? OR seq<=?)",
                (turn_id, now - REPLAY_SECONDS, seq - REPLAY_EVENTS),
            )
            return actual

    def page(self, owner, turn_id, after):
        with self.kb_store.connection(owner) as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT * FROM agent_turn_events WHERE turn_id=? AND seq>? ORDER BY seq ASC LIMIT ?",
                    (turn_id, after, self.page_size),
                ).fetchall()
            ]

    def validate_replay(self, owner, turn_id, last_event_id=None, *, verify_window=True):
        with self.kb_store.connection(owner) as db:
            bounds = db.execute(
                "SELECT MIN(seq),MAX(seq),COUNT(*) FROM agent_turn_events WHERE turn_id=?",
                (turn_id,),
            ).fetchone()
            minimum, maximum, count = bounds
            maximum = maximum or 0
            meta = self.metadata(db, turn_id)
            if maximum != meta.get("lastSeq", maximum) or (
                count and minimum != meta.get("firstSeq", minimum)
            ):
                raise fail("stream_resume_unavailable")
            after = 0
            if last_event_id is not None:
                if not isinstance(last_event_id, str) or not re.fullmatch(
                    re.escape(turn_id) + r":[1-9][0-9]{0,18}", last_event_id
                ):
                    raise fail("stream_resume_unavailable")
                after = int(last_event_id.rsplit(":", 1)[1])
                # Reject ahead cursors before binding them as SQLite integers.
                if after > maximum or maximum - after > REPLAY_EVENTS:
                    raise fail("stream_resume_unavailable")
                cursor = db.execute(
                    "SELECT created_at FROM agent_turn_events WHERE turn_id=? AND seq=?",
                    (turn_id, after),
                ).fetchone()
                if (
                    after > maximum
                    or maximum - after > REPLAY_EVENTS
                    or cursor is None
                    or cursor[0] < self.clock() - REPLAY_SECONDS
                ):
                    raise fail("stream_resume_unavailable")
            elif minimum is not None and minimum != 1:
                raise fail("stream_resume_unavailable")
            if count and count != maximum - minimum + 1:
                raise fail("stream_resume_unavailable")
        if not verify_window:
            return after
        # Validate the entire retained window, even references before the cursor.
        scanned = (minimum or 1) - 1
        while scanned < maximum:
            page = self.page(owner, turn_id, scanned)
            if not page:
                raise fail("stream_resume_unavailable")
            for event in page:
                if (
                    event["seq"] != scanned + 1
                    or event["created_at"] < self.clock() - REPLAY_SECONDS
                ):
                    raise fail("stream_resume_unavailable")
                try:
                    payload = json.loads(event["payload_json"])
                    encode_sse_frame(
                        turn_id,
                        event["seq"],
                        event["event_type"],
                        payload,
                        at=event["created_at"],
                    )
                    refs = json.loads(event["source_refs_json"])
                    if not payload or type(refs) is not list:
                        raise fail("invalid_request")
                except (AgentRuntimeError, ValueError, TypeError, KeyError, OverflowError):
                    raise fail("stream_resume_unavailable") from None
                self.verify_sources(
                    owner,
                    refs,
                    excerpt=self.excerpt_event(event["event_type"], payload),
                )
                scanned = event["seq"]
        return after

    def frame(self, owner, turn_id, event):
        # Re-read the row: a page fetched before deletion is not authorization.
        with self.kb_store.connection(owner) as db:
            current = db.execute(
                "SELECT * FROM agent_turn_events WHERE turn_id=? AND seq=?", (turn_id, event["seq"])
            ).fetchone()
            if (
                current is None
                or dict(current) != event
                or current["created_at"] < self.clock() - REPLAY_SECONDS
            ):
                raise fail("stream_resume_unavailable")
            self.verify_sources(
                owner,
                json.loads(current["source_refs_json"]),
                db=db,
                excerpt=self.excerpt_event(
                    event["event_type"], json.loads(current["payload_json"])
                ),
            )
            return encode_sse_frame(
                turn_id,
                event["seq"],
                event["event_type"],
                json.loads(event["payload_json"]),
                at=event["created_at"],
            )


@dataclass
class TurnRuntimeState:
    turn_id: str
    owner_user_id: str
    session_id: str
    authz_version: int
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    cancel_event: asyncio.Event = field(default_factory=asyncio.Event)
    thread_cancel_event: threading.Event = field(default_factory=threading.Event)
    changed: asyncio.Event = field(default_factory=asyncio.Event)
    connected: asyncio.Event = field(default_factory=asyncio.Event)
    superseded_event: asyncio.Event = field(default_factory=asyncio.Event)
    revoked_event: asyncio.Event = field(default_factory=asyncio.Event)
    fence: int = 0
    connection_id: str | None = None
    auth_session_hash: str | None = None
    allow_new_side_effects: bool = False
    disconnect_deadline: float | None = None
    disconnect_monotonic_deadline: float | None = None
    terminal: bool = False
    cancelled: bool = False
    task: asyncio.Task | None = None
    watcher: asyncio.Task | None = None
    monitor: asyncio.Task | None = None
    call_index: int = 0
    inflight_calls: set[str] = field(default_factory=set)
    source_ids: set[str] = field(default_factory=set)


class StreamHandle(NamedTuple):
    """Immutable response ownership; mutable turn state is never a cleanup token."""

    iterator: object
    connection_id: str
    fence: int

    def __aiter__(self):
        return self.iterator

    async def __anext__(self):
        return await anext(self.iterator)

    async def aclose(self):
        await self.iterator.aclose()


class StreamCoordinator:
    """One event loop per service; DB leases fence competing service instances."""

    def __init__(self, service, *, heartbeat_seconds=15.0, disconnect_grace_seconds=15.0):
        for value in (heartbeat_seconds, disconnect_grace_seconds):
            if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
                raise ValueError("positive finite timing required")
        self.service = service
        self.heartbeat_seconds = heartbeat_seconds
        self.disconnect_grace_seconds = disconnect_grace_seconds
        self.tick = min(0.05, heartbeat_seconds)
        self.lease_seconds = max(2, math.ceil(heartbeat_seconds * 3))

    async def reconcile_disconnect_deadline(self, turn_id):
        state = self.service.states[turn_id]
        async with state.lock:
            await self._reconcile_locked(state)
        return state

    async def _reconcile_locked(self, state):
        with self.service.kb_store.connection(state.owner_user_id) as db:
            meta = self.service.journal.metadata(db, state.turn_id)
        deadline = meta.get("disconnectDeadline")
        if deadline != state.disconnect_deadline or deadline is None:
            state.disconnect_monotonic_deadline = None
        state.disconnect_deadline = deadline
        if deadline is not None and state.disconnect_monotonic_deadline is None:
            state.disconnect_monotonic_deadline = monotonic() + max(
                0, min(self.disconnect_grace_seconds, deadline - self.service.clock())
            )
        state.cancelled |= bool(meta.get("cancelRequested"))
        if not state.terminal and (
            state.cancelled
            or (
                state.disconnect_deadline is not None
                and (
                    self.service.clock() >= state.disconnect_deadline
                    or monotonic() >= state.disconnect_monotonic_deadline
                )
            )
        ):
            await self.service.cancel_locked(state)

    async def connect(self, state, *, auth_session_hash, last_event_id=None):
        service = self.service
        async with state.lock:
            await self._reconcile_locked(state)
            service.authorize_state(state, auth_session_hash=auth_session_hash, write=True)
            after = service.journal.validate_replay(
                state.owner_user_id, state.turn_id, last_event_id
            )
            connection_id = str(uuid4())
            lease = service.ledger.control_call(
                service.control_store.acquire_stream_lease,
                state.owner_user_id,
                state.turn_id,
                auth_session_hash=auth_session_hash,
                connection_id=connection_id,
                authz_version=state.authz_version,
                lease_seconds=self.lease_seconds,
            )
            # Expired leases are retained as durable fence high-water marks.
            fence = lease["fence"]
            state.superseded_event.set()
            state.superseded_event = asyncio.Event()
            superseded = state.superseded_event
            state.fence, state.connection_id = fence, connection_id
            state.auth_session_hash = auth_session_hash
            state.disconnect_deadline = None
            state.disconnect_monotonic_deadline = None
            state.allow_new_side_effects = not state.terminal and not state.cancelled
            state.connected.set()
            service.journal.update_metadata(
                state.owner_user_id, state.turn_id, fence=fence, disconnectDeadline=None
            )
            if not state.terminal:
                service.start_turn(state)
            return StreamHandle(
                self.stream(state, connection_id, fence, superseded, after), connection_id, fence
            )

    def _lease_current(self, state, connection_id, fence, *, renew=False):
        service = self.service
        with (
            service.control_store.transaction()
            if renew
            else service.control_store.connection() as db
        ):
            if renew:
                return (
                    db.execute(
                        "UPDATE wb_agent_stream_leases SET lease_until=? WHERE turn_id=? AND connection_id=? AND fence=? AND lease_until>?",
                        (
                            service.clock() + self.lease_seconds,
                            state.turn_id,
                            connection_id,
                            fence,
                            service.clock(),
                        ),
                    ).rowcount
                    == 1
                )
            return (
                db.execute(
                    "SELECT 1 FROM wb_agent_stream_leases WHERE turn_id=? AND connection_id=? AND fence=? AND lease_until>?",
                    (state.turn_id, connection_id, fence, service.clock()),
                ).fetchone()
                is not None
            )

    @staticmethod
    def metadata_high(db, turn_id):
        row = db.execute(
            "SELECT COALESCE(MAX(seq),0) FROM agent_turn_events WHERE turn_id=?", (turn_id,)
        ).fetchone()
        return row[0]

    async def stream(self, state, connection_id, fence, superseded, after):
        service = self.service
        last_ping = monotonic()
        try:
            while not superseded.is_set():
                service.authorize_state(state, write=True)
                if state.revoked_event.is_set() or not self._lease_current(
                    state, connection_id, fence, renew=True
                ):
                    return
                # The full window was authorized before headers. Recheck bounds
                # and gaps here; frame() reauthorizes the actual content at yield.
                service.journal.validate_replay(
                    state.owner_user_id,
                    state.turn_id,
                    f"{state.turn_id}:{after}" if after else None,
                    verify_window=False,
                )
                page = service.journal.page(state.owner_user_id, state.turn_id, after)
                for event in page:
                    if superseded.is_set() or state.revoked_event.is_set():
                        return
                    service.authorize_state(state, write=True)
                    if not self._lease_current(state, connection_id, fence):
                        return
                    service.journal.validate_replay(
                        state.owner_user_id,
                        state.turn_id,
                        f"{state.turn_id}:{after}" if after else None,
                        verify_window=False,
                    )
                    if event["seq"] != after + 1:
                        return
                    frame = service.journal.frame(state.owner_user_id, state.turn_id, event)
                    after = event["seq"]
                    yield frame
                    if event["event_type"] == "turn.completed":
                        return
                    if monotonic() - last_ping >= self.heartbeat_seconds:
                        break
                if superseded.is_set() or state.revoked_event.is_set():
                    return
                service.authorize_state(state, write=True)
                if not self._lease_current(state, connection_id, fence):
                    return
                if monotonic() - last_ping >= self.heartbeat_seconds:
                    last_ping = monotonic()
                    yield b": ping\n\n"
                if state.terminal and not page:
                    # A terminal event may have been appended while a heartbeat
                    # yield was suspended. Re-read before deciding to close.
                    with service.kb_store.connection(state.owner_user_id) as db:
                        high = self.metadata_high(db, state.turn_id)
                    if high <= after:
                        return
                    continue
                # A takeover/revocation wakes the old iterator without waiting for
                # the heartbeat. Short ticks also support an externally moved clock.
                waits = [
                    asyncio.create_task(event.wait())
                    for event in (superseded, state.revoked_event, state.changed)
                ]
                try:
                    await asyncio.wait(
                        waits, timeout=self.tick, return_when=asyncio.FIRST_COMPLETED
                    )
                finally:
                    for task in waits:
                        task.cancel()
                    await asyncio.gather(*waits, return_exceptions=True)
                state.changed.clear()
        except AgentRuntimeError as exc:
            if exc.code in {"unauthenticated", "authz_stale", "forbidden"}:
                await service.cancel_turn(state.turn_id)
            # Revocation never gets an explanatory content frame.
        finally:
            await self.disconnect(state, connection_id, fence)

    async def disconnect(self, state, connection_id, fence):
        service = self.service
        async with state.lock:
            with service.control_store.transaction() as db:
                removed = db.execute(
                    "UPDATE wb_agent_stream_leases SET lease_until=0 WHERE turn_id=? AND connection_id=? AND fence=? AND lease_until!=0",
                    (state.turn_id, connection_id, fence),
                ).rowcount
            if state.connection_id != connection_id or state.fence != fence:
                return
            state.connection_id = None
            state.allow_new_side_effects = False
            state.connected.clear()
            if state.terminal:
                service.prune_states()
            if not removed:
                # A competing process owns this turn. Never cancel its execution
                # or overwrite its durable disconnect metadata.
                state.superseded_event.set()
                return
            if not state.terminal and removed:
                state.disconnect_deadline = service.clock() + self.disconnect_grace_seconds
                state.disconnect_monotonic_deadline = monotonic() + self.disconnect_grace_seconds
                service.journal.update_metadata(
                    state.owner_user_id, state.turn_id, disconnectDeadline=state.disconnect_deadline
                )
                if state.watcher is None or state.watcher.done():
                    state.watcher = asyncio.create_task(self._watch(state))

    async def _watch(self, state):
        while not state.terminal and state.disconnect_deadline is not None:
            await self.reconcile_disconnect_deadline(state.turn_id)
            await asyncio.sleep(self.tick)
