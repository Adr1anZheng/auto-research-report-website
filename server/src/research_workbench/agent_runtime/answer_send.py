"""Synchronous send admission, serialized with durable revocation and DB writers."""

from ..agent_storage.revocation_log import (
    _authority_lock,
    ensure_control_revocations_replayed,
    ensure_owner_revocations_replayed,
    resolve_recovery_layout,
)
from ..agent_storage.writer_metrics import writer_transaction
from .sse import TERMINAL_STATES, fail


def authorize_answer_send(service, state, call_id):
    """Grant this producer permission immediately before HTTP dispatch.

    Revocations committed before the grant deny it. Later revocations concern an
    admitted in-flight request and remain checked at output/save/replay. No lock
    or SQLite transaction crosses an await or the network operation.
    """
    store, owner = service.kb_store, state.owner_user_id
    root = resolve_recovery_layout(store.data_dir, revocation_dir=store.revocation_dir)[
        "revocation_dir"
    ]
    if (
        root
        != resolve_recovery_layout(
            service.control_store.database_path.parent,
            revocation_dir=service.control_store.revocation_dir,
        )["revocation_dir"]
    ):
        raise fail("stream_resume_unavailable")
    # Establish the same inode lock even for an unenrolled, empty authority.
    with _authority_lock(root):
        pass
    with service.control_store.connection() as control, store.connection(owner) as db:
        timeouts = [conn.execute("PRAGMA busy_timeout").fetchone()[0] for conn in (control, db)]
        try:
            # A competing writer might already hold a DB and be waiting to append
            # a revocation. Fail closed instead of waiting while holding authority.
            for conn in (control, db):
                conn.execute("PRAGMA busy_timeout=0")
            with _authority_lock(root, shared=True):
                ensure_control_revocations_replayed(
                    service.control_store.database_path.parent,
                    connection=control,
                    revocation_dir=service.control_store.revocation_dir,
                )
                ensure_owner_revocations_replayed(
                    store.data_dir,
                    owner,
                    connection=db,
                    revocation_dir=store.revocation_dir,
                )
                with writer_transaction(control), writer_transaction(db):
                    service.ledger.authorize(
                        owner,
                        state.authz_version,
                        write=True,
                        auth_session_hash=state.auth_session_hash,
                        db=control,
                    )
                    store._session(db, state.session_id)
                    turn = db.execute(
                        "SELECT state FROM agent_turns WHERE turn_id=? AND session_id=?",
                        (state.turn_id, state.session_id),
                    ).fetchone()
                    meta = service.journal.metadata(db, state.turn_id)
                    if (
                        turn is None
                        or turn[0] in TERMINAL_STATES
                        or meta.get("cancelRequested")
                        or state.terminal
                        or state.cancelled
                        or state.cancel_event.is_set()
                    ):
                        raise fail("cancelled")
                    service.streams._apply_execution_connection(
                        state,
                        control.execute(
                            "SELECT * FROM wb_agent_stream_leases WHERE turn_id=?",
                            (state.turn_id,),
                        ).fetchone(),
                    )
                    if not state.allow_new_side_effects:
                        raise fail("stream_conflict")
                    service.journal.verify_sources(
                        owner,
                        state.source_ids,
                        retained_source_ids=state.retained_source_ids,
                        session_id=state.session_id,
                        db=db,
                        control=control,
                    )
                    service.journal.update_metadata(owner, state.turn_id, answerSendGrant=call_id)
        finally:
            for conn, timeout in zip((control, db), timeouts):
                conn.execute(f"PRAGMA busy_timeout={timeout}")
