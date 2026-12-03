"""Ephemeral, owner-scoped answer history with the same replay gates as session views."""

import json

from ..retrieval.tree_builder import estimate_tokens
from .sse import AgentRuntimeError, fail

TRUNCATED = "\n[History truncated]"
MESSAGE_TOKENS = 4  # Allow for role/message framing as well as estimated body tokens.


def message_sources(service, owner, session_id, db, message):
    """Validate the body, including retained-summary exceptions, without replaying evidence."""
    if db.execute(
        "SELECT 1 FROM kb_tombstones WHERE permanently_blocked=1 "
        "AND ((source_type='turn' AND source_id=?) OR (source_type='message' AND source_id=?))",
        (message["turn_id"], message["message_id"]),
    ).fetchone():
        raise fail("stream_resume_unavailable")
    retained = (
        service.journal.metadata(db, message["turn_id"])
        .get("retainedMessages", {})
        .get(message["message_id"], [])
    )
    source_ids = json.loads(message["source_refs_json"])
    refs, _ = service.journal.verify_sources(
        owner,
        source_ids,
        retained_source_ids=retained,
        session_id=session_id,
        db=db,
    )
    excerpts = service.journal.source_closure(db, set(source_ids) - set(retained))
    return refs, refs - excerpts


def _truncate(text, budget):
    if estimate_tokens(text) <= budget:
        return text
    if estimate_tokens(TRUNCATED) > budget:
        return ""
    lo, hi = 0, len(text)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if estimate_tokens(text[:mid] + TRUNCATED) <= budget:
            lo = mid
        else:
            hi = mid - 1
    return text[:lo] + TRUNCATED


def conversation_history(service, state, *, max_turns, max_tokens):
    """Return recent turns oldest first; register only the history actually sent.

    Call after the final checkpoint under the turn lock. No contents are cached,
    logged, loaded from cold archives, or read from another owner's database.
    """
    if not max_turns or not max_tokens:
        return []
    owner, session_id = state.owner_user_id, state.session_id
    session = service.live_session(owner, session_id)
    if session["archived_at"] is not None:
        raise fail("stream_resume_unavailable")
    selected, used = [], 0
    with service.kb_store.connection(owner) as db:
        try:
            service.kb_store._session(db, session_id)
        except ValueError:
            raise fail("stream_resume_unavailable") from None
        # rowid breaks same-clock ties by insertion order, unlike random turn UUIDs.
        turns = db.execute(
            "SELECT t.* FROM agent_turns t JOIN agent_turns current ON current.turn_id=? "
            "AND current.session_id=t.session_id WHERE t.session_id=? "
            "AND (t.created_at,t.rowid)<(current.created_at,current.rowid) "
            "ORDER BY t.created_at DESC,t.rowid DESC LIMIT ?",
            (state.turn_id, session_id, max_turns),
        ).fetchall()
        for turn in turns:
            entries = []
            for message in db.execute(
                "SELECT * FROM agent_messages WHERE session_id=? AND turn_id=? "
                "AND role IN ('user','assistant') "
                "ORDER BY CASE role WHEN 'user' THEN 0 ELSE 1 END,created_at,rowid",
                (session_id, turn["turn_id"]),
            ):
                if not message["body"] or (
                    message["role"] == "assistant" and turn["state"] != "completed"
                ):
                    continue
                try:
                    refs, retained = message_sources(service, owner, session_id, db, message)
                except AgentRuntimeError:
                    continue
                entries.append(
                    (dict(role=message["role"], content=message["body"]), refs, retained)
                )
            if not entries or entries[0][0]["role"] != "user":
                continue
            cost = sum(MESSAGE_TOKENS + estimate_tokens(msg["content"]) for msg, _, _ in entries)
            if cost > max_tokens and not selected:
                # Keep the newest usable turn even if one message is unusually long.
                allowance = max(0, max_tokens // len(entries) - MESSAGE_TOKENS)
                entries = [
                    (dict(msg, content=body), refs, retained)
                    for msg, refs, retained in entries
                    if (body := _truncate(msg["content"], allowance))
                ]
                if not entries or entries[0][0]["role"] != "user":
                    break
                cost = sum(
                    MESSAGE_TOKENS + estimate_tokens(msg["content"]) for msg, _, _ in entries
                )
            if used + cost > max_tokens:
                break  # Evict whole oldest turns, never isolated questions or answers.
            selected.append(entries)
            used += cost
    history = []
    for entries in reversed(selected):
        for message, refs, retained in entries:
            service.track_sources(state, refs, retained)
            history.append(message)
    return history
