"""Phase 2A real-schema, concurrency, isolation, retention and recovery regressions."""

import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import stat
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from test_auth_v3_dual_migration import production_database
from test_local_auth_and_migration import snapshot

from research_workbench.agent_storage import (
    ALL_RBAC_ROLES,
    CONTROL_PLANE_V4_TABLES,
    EXPECTED_WEBSITE_V4_TABLES,
    MAX_RETAINED_SUMMARY_CHARS,
    ColdArchiveError,
    ConnectionPoolExhaustedError,
    ControlPlaneStore,
    ControlSchemaError,
    ControlStoreError,
    IdempotencyConflictError,
    InvalidUserIdError,
    OwnerMismatchError,
    PrivateJournalError,
    ReplayDetectedError,
    SourceArchivedError,
    SourceDeletedError,
    UserKBConnectionPool,
    UserKBStore,
    VersionConflictError,
    apply_report_cold_archive,
    archive_inactive_sessions,
    build_safe_fts_query,
    build_search_text,
    load_cold_session,
    migrate_control_plane_to_v4,
    nusd_to_usd_str,
    purge_deleted_report,
    replay_private_deletion_journal,
    sweep_expired_reports,
    usd_to_nusd,
    utc_day_for_timestamp,
    validate_strict_user_id,
    verify_control_plane_v4,
)
from research_workbench.archive_contract import ARCHIVE_SCHEMA_VERSION, EXPECTED_WEBSITE_TABLES
from research_workbench.auth import AuthStore

NOW = 1_800_000_000.0
OWNER = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
ADMIN = "33333333-3333-4333-8333-333333333333"
REPORT = "44444444-4444-4444-8444-444444444444"


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def baseline(path, version=3):
    production_database(path, min(version, 2))
    if version == 3:
        AuthStore(path).initialize()


@pytest.fixture
def control(tmp_path):
    path = tmp_path / "workbench.sqlite3"
    baseline(path)
    migrate_control_plane_to_v4(path)
    clock = [NOW]
    store = ControlPlaneStore(path, clock=lambda: clock[0])
    with store.transaction() as db:
        for user, github, role in (
            (OWNER, 7001, "researcher"),
            (OTHER, 7002, "researcher"),
            (ADMIN, 7003, "admin"),
        ):
            db.execute(
                "INSERT INTO wb_auth_members(user_id,github_id,github_login,is_admin,status,daily_generation_limit,active_job_limit,created_at,role) VALUES(?,?,?,?,'active',10,2,?,?)",
                (user, github, "member", int(role == "admin"), NOW, role),
            )
    configure(store)
    return store, clock


def configure(store, **overrides):
    store.configure_agent_meta(
        OWNER,
        **(
            dict(
                daily_turn_limit=10,
                daily_token_limit=1000,
                daily_cost_nusd_limit=10000,
                execution_limit=2,
                stream_limit=1,
                burst_60s_limit=5,
            )
            | overrides
        ),
    )


def reserve(store, key="one", **overrides):
    return store.reserve_agent_turn(
        OWNER,
        "session",
        **(
            dict(
                idempotency_digest=sha(key),
                request_digest=sha("request"),
                authz_version=store.get_member_authz(OWNER)["authz_version"],
                reserved_tokens=100,
                reserved_cost_nusd=1000,
                price_version="list-2026-12",
            )
            | overrides
        ),
    )


@pytest.fixture
def kb(tmp_path):
    store = UserKBStore(tmp_path, clock=lambda: NOW)
    yield store
    store.pool.close_all()


def source(store, source_id=REPORT, **kwargs):
    return store.upsert_kb_source(
        OWNER, source_id, **(dict(title="Research", readable_until=NOW + 30 * 86400) | kwargs)
    )


def note(store, version=1, **kwargs):
    return store.upsert_highlight_note(
        OWNER,
        **(
            dict(
                source_app="reader",
                external_note_id="external-1",
                source_id=REPORT,
                version=version,
                highlight_text="报告原文excerptsecret",
                note_markdown="用户笔记notesecret",
            )
            | kwargs
        ),
    )


def fts_count(store, query):
    with store.connection(OWNER) as db:
        return db.execute(
            "SELECT count(*) FROM kb_nodes_fts WHERE kb_nodes_fts MATCH ?",
            (build_safe_fts_query(query),),
        ).fetchone()[0]


@pytest.mark.parametrize("version", [1, 2, 3])
def test_lossless_real_baselines_and_byte_identical_reentry(tmp_path, version):
    path = tmp_path / "workbench.sqlite3"
    baseline(path, version)
    before = snapshot(path)
    assert len(before) == (19 if version == 1 else 20)
    result = migrate_control_plane_to_v4(path)
    assert result.upgraded and result.status.tables == EXPECTED_WEBSITE_V4_TABLES
    assert len(CONTROL_PLANE_V4_TABLES) == 12 and len(EXPECTED_WEBSITE_V4_TABLES) == 32
    assert ARCHIVE_SCHEMA_VERSION == 3 and len(EXPECTED_WEBSITE_TABLES) == 20
    after = snapshot(path)
    for table, rows in before.items():
        if table not in {
            "wb_auth_schema",
            "wb_auth_members",
            "wb_auth_sessions",
            "wb_auth_local_credentials",
            "wb_runtime_meta",
        }:
            assert rows == after[table], table
    assert after["wb_research_meta"] == [(3,)]
    assert after["wb_auth_schema"] == [(3,)]
    assert set(before["wb_runtime_meta"]) <= set(after["wb_runtime_meta"])
    assert after["wb_auth_sessions"] == [(*row, 0) for row in before["wb_auth_sessions"]]
    if version == 2:
        assert after["wb_auth_local_credentials"] == [
            (*row, 0, None) for row in before["wb_auth_local_credentials"]
        ]
    elif version == 3:
        assert after["wb_auth_local_credentials"] == before["wb_auth_local_credentials"]
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA user_version").fetchone() == (42,)
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.row_factory = sqlite3.Row
        for old in before["wb_auth_members"]:
            row = db.execute("SELECT * FROM wb_auth_members WHERE user_id=?", (old[0],)).fetchone()
            old_admin = old[3] if version < 3 else old[6]
            assert row["role"] == ("admin" if old_admin else "researcher")
            assert row["authz_version"] == 1
            if version < 3:
                assert (
                    row["is_admin"],
                    row["status"],
                    row["daily_generation_limit"],
                    row["active_job_limit"],
                    row["created_at"],
                    row["last_login_at"],
                ) == old[3:9]
                provider = "github" if version == 1 else old[9]
                assert row["auth_provider"] == provider
                assert row["github_id"] == old[1]
                name = next(
                    (c[1] for c in before.get("wb_auth_local_credentials", []) if c[0] == old[0]),
                    old[2],
                )
                assert row["username"] == name and row["display_name"] == name
            else:
                assert tuple(row)[:-2] == old
        users = [r[0] for r in db.execute("SELECT user_id FROM wb_auth_members LIMIT 2")]
        db.execute(
            "UPDATE wb_auth_members SET role='viewer',is_admin=0,authz_version=7 WHERE user_id=?",
            (users[0],),
        )
        db.execute(
            "UPDATE wb_auth_members SET role='maintainer',is_admin=0,authz_version=11 WHERE user_id=?",
            (users[1],),
        )
        db.commit()
    contents, state = path.read_bytes(), snapshot(path)
    assert verify_control_plane_v4(path).workbench_schema_version == 4
    assert not migrate_control_plane_to_v4(path).upgraded
    assert snapshot(path) == state and path.read_bytes() == contents
    store = ControlPlaneStore(path, clock=lambda: NOW)
    with store.connection() as db:
        token_hash = db.execute("SELECT token_hash FROM wb_auth_sessions LIMIT 1").fetchone()[0]
        with pytest.raises(ControlStoreError):
            store._session(db, token_hash)


@pytest.mark.parametrize(
    "damage", ["missing_meta", "archive_version", "extra_table", "foreign_key", "auth_version"]
)
def test_migration_fails_closed_without_persistent_changes(tmp_path, damage):
    path = tmp_path / "workbench.sqlite3"
    baseline(path, 2)
    with closing(sqlite3.connect(path)) as db:
        db.execute(
            {
                "missing_meta": "DROP TABLE wb_research_meta",
                "archive_version": "UPDATE wb_research_meta SET version=2",
                "extra_table": "CREATE TABLE unexpected(secret TEXT)",
                "foreign_key": "UPDATE wb_auth_sessions SET user_id='missing'",
                "auth_version": "UPDATE wb_auth_schema SET version=99",
            }[damage]
        )
        db.commit()
    contents, before = path.read_bytes(), snapshot(path)
    with pytest.raises(ControlSchemaError):
        migrate_control_plane_to_v4(path)
    assert before == snapshot(path) and contents == path.read_bytes()


def test_control_readonly_verifier_and_symlink_rejection(tmp_path):
    path = tmp_path / "workbench.sqlite3"
    baseline(path)
    with pytest.raises(ControlSchemaError):
        verify_control_plane_v4(path)
    migrate_control_plane_to_v4(path)
    link = tmp_path / "alias"
    link.symlink_to(path)
    for fn in (migrate_control_plane_to_v4, verify_control_plane_v4):
        with pytest.raises(ControlSchemaError):
            fn(link)
    before = path.read_bytes()
    path.chmod(0o400)
    assert verify_control_plane_v4(path).archive_schema_version == 3
    assert path.read_bytes() == before


def test_concurrent_migrators_and_authz_changes(tmp_path, control):
    path = tmp_path / "legacy.sqlite3"
    baseline(path, 1)
    with ThreadPoolExecutor(max_workers=4) as workers:
        results = list(workers.map(lambda _: migrate_control_plane_to_v4(path), range(4)))
    assert sum(result.upgraded for result in results) == 1
    store, _ = control
    with ThreadPoolExecutor(max_workers=8) as workers:
        epochs = list(
            workers.map(
                lambda i: store.set_member_role(OWNER, "maintainer" if i % 2 else "researcher"),
                range(20),
            )
        )
    assert sorted(epochs) == list(range(2, 22))
    assert store.get_member_authz(OWNER)["authz_version"] == 21


@pytest.mark.parametrize("role", ["viewer", "researcher", "maintainer", "admin"])
def test_rbac_sessions_pat_immediate_epoch_invalidation(control, role):
    store, clock = control
    token = store.create_v4_session(OWNER)
    pat = store.issue_notes_pat(OWNER, {"notes:read"}, expires_at=NOW + 100)
    assert store.verify_session_authz(token)["authz_version"] == 1
    epoch = store.set_member_role(OWNER, role, actor_user_id=ADMIN)
    assert epoch == 2
    for fn, credential in ((store.verify_session_authz, token), (store.verify_notes_pat, pat)):
        with pytest.raises(ControlStoreError, match="authz_stale"):
            fn(credential)
    with store.connection() as db:
        assert db.execute(
            "SELECT is_admin FROM wb_auth_members WHERE user_id=?", (OWNER,)
        ).fetchone()[0] == int(role == "admin")
    token = store.create_v4_session(OWNER, 10)
    store.set_member_status(OWNER, "disabled", actor_user_id=ADMIN)
    with pytest.raises(ControlStoreError):
        store.verify_session_authz(token)
    assert store.set_member_status(OWNER, "active") == 4
    token = store.create_v4_session(OWNER, 10)
    clock[0] += 10
    with pytest.raises(ControlStoreError, match="unauthenticated"):
        store.verify_session_authz(token)
    assert store.reconcile_authz_version_floor(OWNER, 50) == 50
    assert store.reconcile_authz_version_floor(OWNER, 3) == 50
    assert store.bump_authz_version(OWNER) == 51
    assert ALL_RBAC_ROLES == {"anonymous", "viewer", "researcher", "maintainer", "admin"}
    with pytest.raises(ValueError):
        store.set_member_role(OWNER, "anonymous")


def test_nonadmin_cannot_govern_and_revoked_session_denied(control):
    store, _ = control
    with pytest.raises(ControlStoreError):
        store.set_member_role(OWNER, "admin", actor_user_id=OWNER)
    assert store.get_member_authz(OWNER)["role"] == "researcher"
    token = store.create_v4_session(OWNER)
    with store.transaction() as db:
        db.execute("UPDATE wb_auth_sessions SET revoked_at=? WHERE token_hash=?", (NOW, sha(token)))
    with pytest.raises(ControlStoreError):
        store.verify_session_authz(token)


@pytest.mark.parametrize(
    "amount,expected", [(0, 0), ("0.000000001", 1), (Decimal("1.25"), 1250000000), (3, 3000000000)]
)
def test_exact_nano_usd(amount, expected):
    assert usd_to_nusd(amount) == expected
    assert usd_to_nusd(nusd_to_usd_str(expected)) == expected


@pytest.mark.parametrize(
    "amount",
    [1.0, True, False, "-1", "0.0000000001", "NaN", "Infinity", "100000000000000000000", "bogus"],
)
def test_nano_usd_rejects_unsafe_values(amount):
    with pytest.raises(ValueError):
        usd_to_nusd(amount)


def test_utc_boundary_and_independent_execution_limit(control):
    store, clock = control
    midnight = datetime(2026, 12, 2, tzinfo=timezone.utc).timestamp()
    clock[0] = midnight - 0.01
    configure(store, daily_turn_limit=1)
    first = reserve(store)
    assert first["utc_day"] == "2026-12-01"
    with pytest.raises(ControlStoreError, match="quota_exceeded"):
        reserve(store, "two")
    clock[0] = midnight
    assert utc_day_for_timestamp(clock[0]) == "2026-12-02"
    second = reserve(store, "two")
    assert second["utc_day"] == "2026-12-02"
    assert store.get_daily_usage_summary(OWNER)["turns"] == 1
    assert store.get_daily_usage_summary(OWNER, utc_day="2026-12-01")["turns"] == 1


@pytest.mark.parametrize(
    "limit", ["daily_turn_limit", "daily_token_limit", "daily_cost_nusd_limit", "execution_limit"]
)
def test_concurrent_reservation_caps(control, limit):
    store, _ = control
    configure(
        store,
        **(
            dict(
                daily_turn_limit=100,
                daily_token_limit=10000,
                daily_cost_nusd_limit=100000,
                execution_limit=100,
            )
            | {
                limit: {
                    "daily_turn_limit": 3,
                    "daily_token_limit": 300,
                    "daily_cost_nusd_limit": 3000,
                    "execution_limit": 3,
                }[limit]
            }
        ),
    )

    def attempt(i):
        try:
            return reserve(store, str(i))
        except ControlStoreError as exc:
            assert exc.code == "quota_exceeded"
            return None

    with ThreadPoolExecutor(max_workers=8) as workers:
        accepted = [r for r in workers.map(attempt, range(20)) if r]
    assert len(accepted) == 3
    assert store.get_daily_usage_summary(OWNER) == dict(turns=3, tokens=300, cost_nusd=3000)


def test_reservation_idempotency_settlement_dedup_and_unknown_send(control):
    store, _ = control
    turn = reserve(store)
    assert reserve(store)["turn_id"] == turn["turn_id"]
    with pytest.raises(IdempotencyConflictError) as conflict:
        reserve(store, request_digest=sha("different"))
    assert conflict.value.status_code == 409
    call = dict(
        call_id="call",
        provider="opencode",
        model_id="jev-1.14",
        canonical_id="typesafe/jev-1.14.0",
        usage_identity="provider-1",
        state="sent_unknown",
    )
    store.record_agent_call(turn["turn_id"], **call)
    with pytest.raises(ControlStoreError, match="already_started"):
        store.release_unstarted_turn(turn["turn_id"])
    with pytest.raises(ControlStoreError, match="unreconciled"):
        store.settle_agent_turn(turn["turn_id"], actual_tokens=0, actual_cost_nusd=0)
    complete = call | dict(
        state="completed", input_tokens=10, output_tokens=20, cached_tokens=3, cost_nusd=77
    )
    first = store.record_agent_call(turn["turn_id"], **complete)
    assert store.record_agent_call(turn["turn_id"], **(complete | {"call_id": "retry"})) == first
    with pytest.raises(IdempotencyConflictError):
        store.record_agent_call(turn["turn_id"], **(complete | {"cost_nusd": 78}))
    with pytest.raises(ControlStoreError):
        store.settle_agent_turn(turn["turn_id"], actual_tokens=10, actual_cost_nusd=1)
    settled = store.settle_agent_turn(turn["turn_id"], actual_tokens=30, actual_cost_nusd=77)
    assert (
        store.settle_agent_turn(turn["turn_id"], actual_tokens=30, actual_cost_nusd=77) == settled
    )
    with pytest.raises(IdempotencyConflictError):
        store.settle_agent_turn(turn["turn_id"], actual_tokens=30, actual_cost_nusd=78)
    assert store.get_daily_usage_summary(OWNER) == dict(turns=1, tokens=30, cost_nusd=77)
    metrics = store.get_admin_agent_metrics()
    assert all(type(value) is int for value in metrics.values())
    assert metrics["actual_cost_nusd"] == 77 and metrics["turn_count"] == 1
    assert not {"owner_user_id", "session_id", "prompt", "response", "body"} & metrics.keys()


def test_release_float_denial_disabled_and_viewer_quota(control):
    store, _ = control
    with pytest.raises(ValueError):
        reserve(store, reserved_cost_nusd=1.1)
    with pytest.raises(TypeError):
        store.configure_agent_meta(OWNER)
    turn = reserve(store)
    assert store.release_unstarted_turn(turn["turn_id"])
    assert not store.release_unstarted_turn(turn["turn_id"])
    assert store.get_daily_usage_summary(OWNER) == dict(turns=0, tokens=0, cost_nusd=0)
    turn = reserve(store, "running")
    store.mark_turn_running(turn["turn_id"])
    with pytest.raises(ControlStoreError):
        store.release_unstarted_turn(turn["turn_id"])
    with pytest.raises(ValueError):
        store.settle_agent_turn(turn["turn_id"], actual_tokens=1, actual_cost_nusd=True)
    store.set_member_role(OWNER, "viewer")
    with pytest.raises(ControlStoreError, match="forbidden"):
        reserve(store, "viewer")
    store.set_member_status(OWNER, "disabled")
    with pytest.raises(ControlStoreError):
        reserve(store, "disabled")


def test_outbox_atomic_publication_lease_fencing_and_project_owner(control):
    store, clock = control
    args = dict(
        event_key="report:ready:1",
        kind="report_ready",
        source_type="report",
        source_id=REPORT,
        source_version=1,
        kb_generation=1,
    )
    with pytest.raises(RuntimeError):
        with store.transaction() as db:
            store.enqueue_agent_outbox(OWNER, **args, connection=db)
            raise RuntimeError("publication rolled back")
    assert store.claim_agent_outbox() is None
    event = store.enqueue_agent_outbox(OWNER, **args)
    assert store.enqueue_agent_outbox(OWNER, **args) == event
    with pytest.raises(IdempotencyConflictError):
        store.enqueue_agent_outbox(OTHER, **args)
    first = store.claim_agent_outbox(lease_seconds=2)
    assert store.claim_agent_outbox() is None
    clock[0] += 2
    second = store.claim_agent_outbox()
    assert second["attempts"] == 2
    assert not store.ack_agent_outbox(event, first["lease_token"])
    assert store.ack_agent_outbox(event, second["lease_token"])
    assert store.claim_agent_outbox() is None
    with store.transaction() as db:
        study = db.execute("SELECT id,owner_user_id FROM wb_research_studies LIMIT 1").fetchone()
        # The independently frozen archive fixture uses an unadmitted owner ID.
        db.execute("UPDATE wb_research_studies SET owner_user_id=? WHERE id=?", (OTHER, study[0]))
    store.upsert_project_settings(OTHER, study[0], use_global_memory=True)
    assert store.get_project_settings(OTHER, study[0])["use_global_memory"] == 1
    with pytest.raises(ControlStoreError):
        store.upsert_project_settings(OWNER, study[0])
    assert store.get_project_settings(OWNER, study[0]) is None


def test_stream_connection_cap_takeover_burst_and_epoch(control):
    store, clock = control
    token = store.create_v4_session(OWNER)
    first, second = reserve(store), reserve(store, "two")
    args = dict(auth_session_hash=sha(token), authz_version=1, connection_id="a")
    lease = store.acquire_stream_lease(OWNER, first["turn_id"], **args)
    replacement = store.acquire_stream_lease(
        OWNER, first["turn_id"], **(args | {"connection_id": "b"})
    )
    assert replacement["fence"] == lease["fence"] + 1
    with pytest.raises(ControlStoreError, match="stream_conflict"):
        store.acquire_stream_lease(OWNER, second["turn_id"], **(args | {"connection_id": "c"}))
    clock[0] += 31
    store.acquire_stream_lease(OWNER, second["turn_id"], **(args | {"connection_id": "c"}))
    store.record_stream_attempt(OWNER, authz_version=1)
    with pytest.raises(ControlStoreError, match="rate_limited"):
        store.record_stream_attempt(OWNER, authz_version=1)
    clock[0] += 61
    store.record_stream_attempt(OWNER, authz_version=1)
    store.bump_authz_version(OWNER)
    with pytest.raises(ControlStoreError, match="authz_stale"):
        store.acquire_stream_lease(OWNER, first["turn_id"], **args)


def test_integration_binding_nonce_receipts_and_pat_lifecycle(control):
    store, clock = control
    store.register_external_integration("reader", "reader-app", "secret-ref://reader")
    binding = store.bind_integration_user("reader", OWNER, "stable-external-1", verified_at=NOW)
    assert (
        store.bind_integration_user("reader", OWNER, "stable-external-1", verified_at=NOW)
        == binding
    )
    assert store.resolve_integration_binding("reader", "stable-external-1") == OWNER
    with pytest.raises(IdempotencyConflictError):
        store.bind_integration_user("reader", OTHER, "stable-external-1", verified_at=NOW)
    with pytest.raises(IdempotencyConflictError):
        store.bind_integration_user("reader", OWNER, "mutable-login", verified_at=NOW)
    with pytest.raises(ValueError):
        store.bind_integration_user("reader", OWNER, "x", verified_at=None)
    store.consume_integration_nonce("reader", sha("nonce"), expires_at=NOW + 300)
    with pytest.raises(ReplayDetectedError):
        store.consume_integration_nonce("reader", sha("nonce"), expires_at=NOW + 300)
    received = store.record_integration_receipt("reader", sha("key"), sha("body"), OWNER)
    assert received["state"] == "received"
    applied = store.record_integration_receipt(
        "reader",
        sha("key"),
        sha("body"),
        OWNER,
        state="applied",
        result_codes=["created", "ignored_stale"],
    )
    assert store.record_integration_receipt("reader", sha("key"), sha("body"), OWNER) == applied
    with pytest.raises(IdempotencyConflictError):
        store.record_integration_receipt("reader", sha("key"), sha("other"), OWNER)
    with pytest.raises(ValueError):
        store.record_integration_receipt(
            "reader", sha("x"), sha("body"), OWNER, result_codes=["private note body"]
        )
    pat = store.issue_notes_pat(OWNER, {"notes:read", "notes:write"}, expires_at=NOW + 60)
    member = store.verify_notes_pat(pat, required_scope="notes:write")
    with store.connection() as db:
        row = db.execute(
            "SELECT * FROM wb_notes_tokens WHERE token_id=?", (member["token_id"],)
        ).fetchone()
        assert pat not in str(tuple(row))
        assert row["secret_hash"] == sha(pat.split("_", 3)[3])
    with pytest.raises(ControlStoreError):
        store.verify_notes_pat(pat[:-1] + ("a" if pat[-1] != "a" else "b"))
    assert store.revoke_notes_pat(OWNER, member["token_id"])
    with pytest.raises(ControlStoreError):
        store.verify_notes_pat(pat)
    readonly = store.issue_notes_pat(OWNER, {"notes:read"}, expires_at=NOW + 60)
    with pytest.raises(ControlStoreError):
        store.verify_notes_pat(readonly, required_scope="notes:write")
    clock[0] += 60
    with pytest.raises(ControlStoreError):
        store.verify_notes_pat(readonly)
    store.set_member_role(OWNER, "viewer")
    with pytest.raises(ControlStoreError):
        store.issue_notes_pat(OWNER, {"notes:write"}, expires_at=NOW + 100)
    clock[0] = NOW + 301
    store.consume_integration_nonce("reader", sha("nonce"), expires_at=clock[0] + 300)
    store.register_external_integration(
        "reader", "reader-app", "secret-ref://reader", enabled=False
    )
    with pytest.raises(ControlStoreError):
        store.resolve_integration_binding("reader", "stable-external-1")


@pytest.mark.parametrize(
    "bad",
    [
        "../other",
        "/etc/passwd",
        "a/b",
        "a\\b",
        "",
        " " + OWNER,
        OWNER + " ",
        OWNER + "\x00",
        "ABCDEF12-1111-4111-8111-111111111111",
        "11111111111141118111111111111111",
        None,
        123,
    ],
)
def test_strict_owner_ids(bad):
    with pytest.raises(InvalidUserIdError):
        validate_strict_user_id(bad)


def test_private_paths_modes_owner_content_isolation(kb):
    assert validate_strict_user_id(OWNER) == OWNER
    source(kb)
    kb.upsert_kb_node(OWNER, "secret-node", REPORT, body="ownerprivatesentinel")
    for user in (OTHER, ADMIN):
        assert kb.search_kb_nodes(user, "ownerprivatesentinel") == []
    directory = kb.data_dir / "private-agents" / OWNER
    assert stat.S_IMODE(directory.stat().st_mode) == 0o700
    assert stat.S_IMODE(directory.parent.stat().st_mode) == 0o700
    for path in directory.iterdir():
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert not hasattr(kb, "admin_search") and not hasattr(kb, "list_users")
    with kb.connection(OWNER) as db:
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("SELECT owner_user_id FROM agent_kb_meta").fetchone()[0] == OWNER


@pytest.mark.parametrize(
    "unsafe",
    [
        "base_symlink",
        "private_symlink",
        "owner_symlink",
        "db_symlink",
        "hardlink",
        "loose_dir",
        "loose_db",
        "wal_symlink",
        "fifo",
    ],
)
def test_private_filesystem_rejects_unsafe_paths(tmp_path, unsafe):
    data = tmp_path / "data"
    data.mkdir(mode=0o700)
    other = tmp_path / "outside"
    other.mkdir(mode=0o700)
    store = UserKBStore(data)
    with store.connection(OWNER):
        pass
    store.pool.close_all()
    root, owner = data / "private-agents", data / "private-agents" / OWNER
    path = owner / "agent_kb.sqlite3"
    if unsafe == "base_symlink":
        link = tmp_path / "link"
        link.symlink_to(data, target_is_directory=True)
        data = link
    elif unsafe == "private_symlink":
        root.rename(data / "original")
        root.symlink_to(data / "original", target_is_directory=True)
    elif unsafe == "owner_symlink":
        owner.rename(root / "original")
        owner.symlink_to(root / "original", target_is_directory=True)
    elif unsafe in {"db_symlink", "hardlink", "fifo"}:
        target = other / "db"
        path.rename(target)
        if unsafe == "db_symlink":
            path.symlink_to(target)
        elif unsafe == "hardlink":
            os.link(target, path)
        else:
            os.mkfifo(path, 0o600)
    elif unsafe == "loose_dir":
        owner.chmod(0o750)
    elif unsafe == "loose_db":
        path.chmod(0o640)
    else:
        (owner / "agent_kb.sqlite3-wal").symlink_to(other / "wal")
    pool = UserKBConnectionPool(data)
    try:
        with pytest.raises((ValueError, OSError)):
            with pool.acquire(OWNER):
                pass
    finally:
        pool.close_all()


def test_cross_user_database_swap_and_checkout_owner_recheck(tmp_path):
    store = UserKBStore(tmp_path)
    for owner in (OWNER, OTHER):
        with store.connection(owner):
            pass
    store.pool.close_all()
    first = tmp_path / "private-agents" / OWNER / "agent_kb.sqlite3"
    second = tmp_path / "private-agents" / OTHER / "agent_kb.sqlite3"
    shutil.copyfile(second, first)
    pool = UserKBConnectionPool(tmp_path)
    with pytest.raises(OwnerMismatchError):
        with pool.acquire(OWNER):
            pass
    pool.close_all()
    store = UserKBStore(tmp_path)
    with store.connection(OTHER) as db:
        db.execute("UPDATE agent_kb_meta SET owner_user_id=?", (ADMIN,))
    with pytest.raises(OwnerMismatchError):
        with store.connection(OTHER):
            pass
    store.pool.close_all()


def test_pool_40_users_lru_cap_and_reentrant_pinning(tmp_path):
    pool = UserKBConnectionPool(tmp_path)
    users = [str(uuid4()) for _ in range(40)]
    try:
        with pool.acquire(users[0]) as pinned:
            pinned.execute("BEGIN IMMEDIATE")
            with pool.acquire(users[0]) as same:
                assert same is pinned and pinned.in_transaction
            for user in users[1:]:
                with pool.acquire(user):
                    assert pool.stats()["open_count"] <= 32
            assert pinned.in_transaction
            assert not pool.evict(users[0])
            pinned.rollback()
        assert pool.stats() == dict(
            open_count=32, in_use_count=0, eviction_count=8, max_connections=32
        )
        assert users[0] in pool._entries and users[1] not in pool._entries
        assert pool.evict(users[0])
    finally:
        pool.close_all()
    assert pool.stats()["open_count"] == 0


def test_pool_timeout_exclusive_threads_and_graceful_shutdown(tmp_path):
    pool = UserKBConnectionPool(tmp_path, max_connections=1, acquire_timeout=0.05)
    with pool.acquire(OWNER):
        with pytest.raises(ConnectionPoolExhaustedError):
            with pool.acquire(OTHER):
                pass
    pool.acquire_timeout = 5
    store = UserKBStore(tmp_path, pool=pool)

    def increment(_):
        with store.transaction(OWNER) as db:
            db.execute("UPDATE agent_kb_meta SET change_seq=change_seq+1")

    with ThreadPoolExecutor(max_workers=4) as workers:
        list(workers.map(increment, range(30)))
    with store.connection(OWNER) as db:
        assert db.execute("SELECT change_seq FROM agent_kb_meta").fetchone()[0] == 30
    entered, release, closed = threading.Event(), threading.Event(), threading.Event()

    def active():
        with pool.acquire(OWNER):
            entered.set()
            assert release.wait(5)

    def close():
        pool.close_all()
        closed.set()

    with ThreadPoolExecutor(max_workers=2) as workers:
        holding = workers.submit(active)
        assert entered.wait(5)
        shutdown = workers.submit(close)
        assert not closed.wait(0.05)
        release.set()
        holding.result()
        shutdown.result()
    assert closed.is_set() and pool.stats()["open_count"] == 0


def test_bilingual_fts_insert_update_delete_integrity_and_safe_query(kb):
    source(kb)
    text = "中文向量检索优化 vLLM KV-Offload 2610.35868"
    search_text = build_search_text(text)
    assert all(t in search_text for t in ("中", "中文", "向量", "vLLM", "KV-Offload", "2610.35868"))
    kb.upsert_kb_node(OWNER, "n", REPORT, body=text)
    for query in ("中文", "向量检索", "中", "vLLM", "KV-Offload", "2610.35868"):
        assert [r["node_id"] for r in kb.search_kb_nodes(OWNER, query)] == ["n"]
    for query in ('" OR *', "NOT NEAR(foo) ^ : column", "vLLM OR private", "***", "()"):
        assert kb.search_kb_nodes(OWNER, query) == []
    assert '"OR"' in build_safe_fts_query('OR "')
    assert kb.verify_fts_integrity(OWNER)
    kb.upsert_kb_node(OWNER, "n", REPORT, body="更新后的数据 replacement")
    assert not kb.search_kb_nodes(OWNER, "vLLM")
    assert kb.search_kb_nodes(OWNER, "更新")
    kb.delete_kb_node(OWNER, "n")
    assert fts_count(kb, "replacement") == 0
    assert kb.verify_fts_integrity(OWNER)


def test_sessions_events_terminal_size_and_source_provenance(kb):
    source(kb)
    session = kb.create_session(OWNER)
    turn = kb.create_turn(OWNER, session)
    kb.append_message(OWNER, session, "sensitive", turn_id=turn, source_ids=[REPORT])
    assert (
        kb.append_turn_event(OWNER, turn, "message.delta", {"text": "delta"}, source_ids=[REPORT])
        == 1
    )
    with pytest.raises(ValueError, match="60000"):
        kb.append_turn_event(OWNER, turn, "message.delta", {"text": "中" * 21000})
    assert kb.append_turn_event(OWNER, turn, "turn.completed", {"status": "completed"}) == 2
    with pytest.raises(ValueError, match="after turn.completed"):
        kb.append_turn_event(OWNER, turn, "memory.updated", {})
    other_session = kb.create_session(OWNER)
    with pytest.raises(ValueError):
        kb.append_message(OWNER, other_session, "bad", turn_id=turn)
    with kb.connection(OWNER) as db:
        assert (
            db.execute("SELECT state FROM agent_turns WHERE turn_id=?", (turn,)).fetchone()[0]
            == "completed"
        )
        assert (
            db.execute(
                "SELECT count(*) FROM agent_source_refs WHERE source_id=?", (REPORT,)
            ).fetchone()[0]
            == 3
        )


def test_memory_default_confirmation_optin_and_atomic_undo(kb):
    session = kb.create_session(OWNER)
    memory = kb.propose_memory(OWNER, session, "memorysentinel 记忆内容")
    assert not kb.search_kb_nodes(OWNER, "memorysentinel")
    with pytest.raises(ValueError):
        kb.auto_commit_memory(OWNER, session, "not consented")
    with pytest.raises(ValueError):
        kb.set_session_memory_mode(OWNER, session, "auto_commit_with_undo", consent_version=" ")
    kb.confirm_memory(OWNER, memory)
    assert kb.search_kb_nodes(OWNER, "记忆内容")
    with kb.connection(OWNER) as db:
        previous = tuple(
            db.execute("SELECT kb_generation,change_seq FROM agent_kb_meta").fetchone()
        )
    kb.undo_memory(OWNER, memory)
    with kb.connection(OWNER) as db:
        row = db.execute("SELECT * FROM agent_memories WHERE memory_id=?", (memory,)).fetchone()
        assert (
            row["body"] == ""
            and row["state"] == "retracted"
            and row["version"] == 2
            and row["deleted_at"] == NOW
        )
        assert not db.execute(
            "SELECT 1 FROM agent_source_refs WHERE target_id=?", (memory,)
        ).fetchone()
        assert tuple(
            db.execute("SELECT kb_generation,change_seq FROM agent_kb_meta").fetchone()
        ) == (previous[0] + 1, previous[1] + 1)
    assert fts_count(kb, "memorysentinel") == 0
    kb.set_session_memory_mode(
        OWNER, session, "auto_commit_with_undo", consent_version="consent-2026-12"
    )
    automatic = kb.auto_commit_memory(OWNER, session, "autocommitcontent")
    with kb.connection(OWNER) as db:
        assert (
            db.execute(
                "SELECT consent_version FROM agent_memories WHERE memory_id=?", (automatic,)
            ).fetchone()[0]
            == "consent-2026-12"
        )
    assert kb.search_kb_nodes(OWNER, "autocommitcontent")
    kb.undo_memory(OWNER, automatic)
    assert fts_count(kb, "autocommitcontent") == 0
    kb.set_session_memory_mode(OWNER, session, "confirm_first")
    with pytest.raises(ValueError):
        kb.auto_commit_memory(OWNER, session, "again")


def test_memory_source_tombstones_and_multisource_query_denial(kb):
    source(kb)
    source(kb, "second", readable_until=NOW + 1)
    session = kb.create_session(OWNER)
    proposal = kb.propose_memory(
        OWNER, session, "reportmemorysecret", source_ids=[REPORT, "second"]
    )
    kb.confirm_memory(OWNER, proposal)
    assert kb.search_kb_nodes(OWNER, "reportmemorysecret", now=NOW)
    assert not kb.search_kb_nodes(OWNER, "reportmemorysecret", now=NOW + 1)
    purge_deleted_report(kb, OWNER, REPORT)
    assert fts_count(kb, "reportmemorysecret") == 0
    with pytest.raises(SourceDeletedError):
        kb.propose_memory(OWNER, session, "late memory", source_ids=[REPORT])


def test_note_optimistic_concurrency_receipts_and_deletion(kb):
    source(kb)
    first = note(kb, idempotency_key="receipt1")
    assert first["result_code"] == "created"
    assert note(kb, idempotency_key="receipt1") == first
    assert note(kb)["result_code"] == "duplicate"
    with pytest.raises(VersionConflictError):
        note(kb, note_markdown="changed")
    with pytest.raises(VersionConflictError):
        note(kb, 2, idempotency_key="receipt1")
    assert note(kb, 3, note_markdown="new user note")["result_code"] == "updated"
    assert note(kb, 2)["result_code"] == "ignored_stale"
    with pytest.raises(VersionConflictError):
        kb.delete_highlight_note(OWNER, first["note_id"], version=3)
    assert (
        kb.delete_highlight_note(OWNER, first["note_id"], version=2)["result_code"]
        == "ignored_stale"
    )
    result = kb.delete_highlight_note(OWNER, first["note_id"], version=4, idempotency_key="delete")
    assert result["result_code"] == "deleted"
    assert (
        kb.delete_highlight_note(OWNER, first["note_id"], version=4)["result_code"] == "duplicate"
    )
    assert (
        kb.delete_highlight_note(OWNER, first["note_id"], version=4, idempotency_key="delete")
        == result
    )
    assert fts_count(kb, "excerptsecret") == 0 and fts_count(kb, "new user note") == 0
    with kb.connection(OWNER) as db:
        row = db.execute("SELECT * FROM highlight_notes").fetchone()
        assert row["highlight_text"] == row["note_markdown"] == "" and row["deleted_at"] is not None
        assert db.execute("SELECT count(*) FROM agent_source_refs").fetchone()[0] == 0
    with pytest.raises(SourceDeletedError):
        note(kb, 5)
    assert note(kb, 1)["result_code"] == "ignored_stale"


def test_unknown_note_tombstones_identity_and_visibility(kb):
    source(kb)
    result = kb.delete_highlight_note(
        OWNER, source_app="reader", external_note_id="external-1", version=5
    )
    assert result["result_code"] == "deleted"
    assert note(kb, 4)["result_code"] == "ignored_stale"
    with pytest.raises(SourceDeletedError):
        note(kb, 6)
    with pytest.raises(ValueError):
        note(kb, visibility="public", external_note_id="other")
    with pytest.raises(ValueError):
        note(kb, highlight_text="", note_markdown="", external_note_id="other")
    with pytest.raises(ValueError):
        note(kb, version=0, external_note_id="other")
    first = note(kb, external_note_id="other")
    with pytest.raises(VersionConflictError):
        note(kb, external_note_id="third", note_id=first["note_id"])
    unknown_id = str(uuid4())
    kb.delete_highlight_note(OWNER, unknown_id, version=1)
    with pytest.raises(SourceDeletedError):
        note(kb, external_note_id="fourth", note_id=unknown_id)


def test_cutoff_query_and_cleaner_keep_only_bounded_summaries_notes_identifiers(kb):
    source(kb, readable_until=NOW + 1)
    kb.upsert_kb_node(OWNER, "excerpt", REPORT, body="originalexcerptsecret")
    kb.upsert_kb_node(
        OWNER,
        "summary",
        REPORT,
        retention_class="user_summary",
        body="concisesummary " + "字" * 2000,
    )
    kb.upsert_kb_node(
        OWNER, "metadata", REPORT, retention_class="metadata", body="mustnotbeindexed"
    )
    note(kb)
    assert kb.search_kb_nodes(OWNER, "originalexcerptsecret", now=NOW)
    assert not kb.search_kb_nodes(OWNER, "originalexcerptsecret", now=NOW + 1)
    assert kb.search_kb_nodes(OWNER, "concisesummary", now=NOW + 1)[0]["source_archived"]
    assert not apply_report_cold_archive(kb, OWNER, REPORT, now=NOW)
    assert sweep_expired_reports(kb, OWNER, now=NOW + 1) == 1
    with kb.connection(OWNER) as db:
        assert (
            db.execute("SELECT state FROM kb_sources WHERE source_id=?", (REPORT,)).fetchone()[0]
            == "summary_only"
        )
        assert not db.execute(
            "SELECT 1 FROM kb_nodes WHERE retention_class='source_excerpt'"
        ).fetchone()
        summary = db.execute("SELECT body FROM kb_nodes WHERE node_id='summary'").fetchone()[0]
        assert len(summary) == MAX_RETAINED_SUMMARY_CHARS
        highlight = db.execute(
            "SELECT highlight_text,note_markdown,source_archived FROM highlight_notes"
        ).fetchone()
        assert tuple(highlight) == ("", "用户笔记notesecret", 1)
    for query in ("originalexcerptsecret", "excerptsecret", "mustnotbeindexed"):
        assert fts_count(kb, query) == 0
    assert kb.search_kb_nodes(OWNER, "notesecret", now=NOW + 1)[0]["source_archived"]
    assert kb.search_kb_nodes(OWNER, REPORT, now=NOW + 1)
    with pytest.raises(SourceArchivedError):
        note(kb, 2, now=NOW + 1)
    assert note(kb, 2, highlight_text="", now=NOW + 1)["result_code"] == "updated"
    source(kb, source_version=2, readable_until=NOW + 10000)
    with pytest.raises(SourceArchivedError):
        kb.upsert_kb_node(OWNER, "late", REPORT, body="lateexcerpt")
    assert kb.verify_fts_integrity(OWNER)


def prepare_archive(store, *, report=True, at=NOW - 181 * 86400):
    if report:
        source(store, readable_until=NOW + 100, now=at)
    session = store.create_session(OWNER, summary="archived session summary", now=at)
    turn = store.create_turn(OWNER, session, state="completed", now=at)
    store.append_message(
        OWNER,
        session,
        "coldexcerptsecret",
        turn_id=turn,
        source_ids=[REPORT] if report else [],
        now=at,
    )
    store.append_turn_event(
        OWNER,
        turn,
        "message.delta",
        {"text": "coldeventsecret"},
        source_ids=[REPORT] if report else [],
        now=at,
    )
    store.append_turn_event(OWNER, turn, "turn.completed", {"status": "completed"}, now=at)
    store.update_session_notepad(
        OWNER, session, {"text": "coldnotepadsecret"}, source_ids=[REPORT] if report else [], now=at
    )
    if report:
        store.upsert_kb_node(
            OWNER, "detail", REPORT, session_id=session, body="sessiondetailsecret", now=at
        )
    return session


def cold_path(store, session):
    with store.connection(OWNER) as db:
        key = db.execute(
            "SELECT cold_storage_key FROM agent_sessions WHERE session_id=?", (session,)
        ).fetchone()[0]
    return store.data_dir / "private-agents" / OWNER / key


def test_180day_archive_l1_summary_lazy_load_and_cutoff(kb):
    session = prepare_archive(kb)
    assert archive_inactive_sessions(kb, OWNER) == 1
    path = cold_path(kb, session)
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert stat.S_IMODE(path.parent.stat().st_mode) == 0o700
    assert archive_inactive_sessions(kb, OWNER) == 0
    with kb.connection(OWNER) as db:
        assert all(
            db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0
            for table in ("agent_turns", "agent_messages", "agent_turn_events", "agent_tool_calls")
        )
        assert (
            db.execute("SELECT level FROM kb_nodes WHERE kind='session_summary'").fetchone()[0] == 1
        )
    assert fts_count(kb, "sessiondetailsecret") == 0
    before = load_cold_session(kb, OWNER, session, now=NOW)
    assert "coldexcerptsecret" in json.dumps(before)
    expired = load_cold_session(kb, OWNER, session, now=NOW + 100)
    assert all(
        secret not in json.dumps(expired)
        for secret in ("coldexcerptsecret", "coldeventsecret", "coldnotepadsecret")
    )
    with pytest.raises(ValueError):
        load_cold_session(kb, OTHER, session)
    with pytest.raises(ValueError):
        kb.append_message(OWNER, session, "new activity")


def test_archive_skips_active_deleted_and_exact_boundary(kb):
    threshold = NOW - 180 * 86400
    eligible = kb.create_session(OWNER, now=threshold)
    recent = kb.create_session(OWNER, now=threshold + 0.1)
    running = kb.create_session(OWNER, now=threshold)
    kb.create_turn(OWNER, running, state="running", now=threshold)
    prepared = kb.create_session(OWNER, now=threshold)
    kb.create_turn(OWNER, prepared, state="prepared", now=threshold)
    deleted = kb.create_session(OWNER, now=threshold)
    with kb.transaction(OWNER) as db:
        db.execute("UPDATE agent_sessions SET deleted_at=? WHERE session_id=?", (NOW, deleted))
    assert archive_inactive_sessions(kb, OWNER) == 1
    with kb.connection(OWNER) as db:
        archived = {
            r[0]
            for r in db.execute(
                "SELECT session_id FROM agent_sessions WHERE archived_at IS NOT NULL"
            )
        }
    assert archived == {eligible} and recent not in archived


@pytest.mark.parametrize(
    "damage",
    [
        "hash",
        "traversal",
        "symlink",
        "hardlink",
        "loose",
        "compressed_limit",
        "line_limit",
        "gzip_bomb",
    ],
)
def test_cold_loader_tamper_and_resource_limits(kb, tmp_path, damage):
    session = prepare_archive(kb, report=False)
    archive_inactive_sessions(kb, OWNER)
    path = cold_path(kb, session)
    kwargs = {}
    if damage == "hash":
        path.write_bytes(path.read_bytes() + b"tampered")
    elif damage == "traversal":
        with kb.transaction(OWNER) as db:
            db.execute(
                "UPDATE agent_sessions SET cold_storage_key='../outside' WHERE session_id=?",
                (session,),
            )
    elif damage in {"symlink", "hardlink"}:
        target = tmp_path / "copy.gz"
        path.rename(target)
        if damage == "symlink":
            path.symlink_to(target)
        else:
            os.link(target, path)
    elif damage == "loose":
        path.chmod(0o644)
    elif damage == "compressed_limit":
        kwargs["max_compressed_bytes"] = 10
    elif damage == "line_limit":
        kwargs["max_line_bytes"] = 20
    else:
        bomb = gzip.compress(b"x" * (1024 * 1024), mtime=0)
        path.write_bytes(bomb)
        with kb.transaction(OWNER) as db:
            db.execute(
                "UPDATE agent_sessions SET cold_sha256=? WHERE session_id=?",
                (hashlib.sha256(bomb).hexdigest(), session),
            )
        kwargs |= dict(max_line_bytes=100000, max_decompressed_bytes=1000)
    with pytest.raises((ColdArchiveError, ValueError, OSError)):
        load_cold_session(kb, OWNER, session, **kwargs)


def test_report_deletion_cascade_cold_rewrite_and_backup_journal_replay(kb, tmp_path):
    session = prepare_archive(kb)
    archive_inactive_sessions(kb, OWNER)
    live = kb.create_session(OWNER)
    turn = kb.create_turn(OWNER, live)
    kb.append_message(OWNER, live, "hotexcerptsecret", turn_id=turn, source_ids=[REPORT])
    kb.append_turn_event(
        OWNER, turn, "message.delta", {"text": "hoteventsecret"}, source_ids=[REPORT]
    )
    kb.update_session_notepad(
        OWNER, live, {"report_id": REPORT, "body": "notepadsecret"}, source_ids=[REPORT]
    )
    memory = kb.propose_memory(OWNER, live, "memoryreportsecret", source_ids=[REPORT])
    kb.confirm_memory(OWNER, memory)
    note(kb)
    kb.upsert_kb_node(
        OWNER, "summary", REPORT, retention_class="user_summary", body="retainedsummarysecret"
    )
    kb.upsert_kb_node(OWNER, "metadata", REPORT, retention_class="metadata")
    with kb.transaction(OWNER) as db:
        db.execute(
            "INSERT INTO agent_tool_calls VALUES('tool',?,'read','{}',?, ?,?)",
            (turn, json.dumps({"body": "toolsecret"}), json.dumps([REPORT]), NOW),
        )
        db.execute(
            "INSERT INTO kb_ingest_outbox VALUES('late',?,1,1,'upsert','pending',?,NULL)",
            (REPORT, NOW),
        )
    backup = tmp_path / "backup.sqlite3"
    with kb.connection(OWNER) as db, closing(sqlite3.connect(backup)) as target:
        db.backup(target)
    archive_copy = cold_path(kb, session).read_bytes()
    purge_deleted_report(kb, OWNER, REPORT)
    for query in (
        "excerptsecret",
        "retainedsummarysecret",
        "notesecret",
        "memoryreportsecret",
        REPORT,
    ):
        assert fts_count(kb, query) == 0
    with kb.connection(OWNER) as db:
        assert (
            db.execute("SELECT body FROM agent_memories WHERE memory_id=?", (memory,)).fetchone()[0]
            == ""
        )
        assert (
            db.execute("SELECT state FROM kb_sources WHERE source_id=?", (REPORT,)).fetchone()[0]
            == "deleted"
        )
        assert (
            db.execute(
                "SELECT permanently_blocked FROM kb_tombstones WHERE source_type='report'"
            ).fetchone()[0]
            == 1
        )
        assert not db.execute(
            "SELECT 1 FROM agent_source_refs WHERE source_id=?", (REPORT,)
        ).fetchone()
        assert db.execute("SELECT state FROM kb_ingest_outbox").fetchone()[0] == "cancelled"
        assert db.execute("SELECT body FROM agent_messages").fetchone()[0] == ""
        assert (
            db.execute(
                "SELECT payload_json FROM agent_turn_events WHERE turn_id=?", (turn,)
            ).fetchone()[0]
            == "{}"
        )
        assert db.execute("SELECT output_json FROM agent_tool_calls").fetchone()[0] == "{}"
        assert (
            db.execute(
                "SELECT notepad_json FROM agent_sessions WHERE session_id=?", (live,)
            ).fetchone()[0]
            == "{}"
        )
    raw = gzip.decompress(cold_path(kb, session).read_bytes()).decode()
    assert all(
        secret not in raw
        for secret in ("coldexcerptsecret", "coldeventsecret", "coldnotepadsecret")
    )
    assert "coldexcerptsecret" not in json.dumps(load_cold_session(kb, OWNER, session))
    assert not apply_report_cold_archive(kb, OWNER, REPORT, now=NOW + 1000)
    with pytest.raises(SourceDeletedError):
        source(kb, source_version=99)
    with pytest.raises(SourceDeletedError):
        note(kb, 99)
    journal = tmp_path / "private-agents" / OWNER / "private-deletions.jsonl"
    assert stat.S_IMODE(journal.stat().st_mode) == 0o600
    assert not (journal.parent / "research-deletions.jsonl").exists()
    frame = json.loads(journal.read_text())
    assert frame["privateJournalVersion"] == 1 and frame["fact"]["objectId"] == REPORT
    assert kb.verify_fts_integrity(OWNER)
    # Restore both old DB and old compressed payload; retain latest independent journal.
    path = cold_path(kb, session)
    kb.pool.evict(OWNER)
    shutil.copyfile(backup, journal.parent / "agent_kb.sqlite3")
    path.write_bytes(archive_copy)
    assert replay_private_deletion_journal(kb, OWNER) == 1
    assert fts_count(kb, "retainedsummarysecret") == 0
    assert fts_count(kb, "memoryreportsecret") == 0
    assert "coldexcerptsecret" not in gzip.decompress(path.read_bytes()).decode()
    with pytest.raises(SourceDeletedError):
        source(kb)
    assert replay_private_deletion_journal(kb, OWNER) == 1


@pytest.mark.parametrize("damage", ["checksum", "truncated", "owner", "symlink"])
def test_private_journal_corruption_is_fail_closed(kb, tmp_path, damage):
    source(kb)
    purge_deleted_report(kb, OWNER, REPORT)
    path = tmp_path / "private-agents" / OWNER / "private-deletions.jsonl"
    if damage == "checksum":
        frame = json.loads(path.read_text())
        frame["sha256"] = "0" * 64
        path.write_text(json.dumps(frame) + "\n")
    elif damage == "truncated":
        path.write_bytes(path.read_bytes()[:-1])
    elif damage == "owner":
        frame = json.loads(path.read_text())
        frame["fact"]["ownerUserId"] = OTHER
        path.write_text(json.dumps(frame) + "\n")
    else:
        copy = tmp_path / "journal"
        path.rename(copy)
        path.symlink_to(copy)
    with pytest.raises((PrivateJournalError, OSError)):
        replay_private_deletion_journal(kb, OWNER)


def test_actual_current_research_schema_migrates_without_rebuilding_content(tmp_path):
    from research_workbench.research import ResearchStore

    path = tmp_path / "current.sqlite3"
    auth = AuthStore(path)
    auth.initialize()
    ResearchStore(path, member_resolver=auth.require_active_member, clock=lambda: NOW)
    with closing(sqlite3.connect(path)) as db:
        db.execute("CREATE TABLE wb_runtime_meta(key TEXT PRIMARY KEY,value TEXT)")
        db.execute("PRAGMA user_version=73")
        db.commit()
    before = snapshot(path)
    assert len(before) == 20
    migrate_control_plane_to_v4(path)
    after = snapshot(path)
    assert all(
        after[t] == rows
        for t, rows in before.items()
        if t.startswith("wb_research_") or t == "wb_artifact_operations"
    )
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 73
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []


@pytest.mark.parametrize("limit", [0, 33, True, 1.5])
def test_connection_pool_limit_is_strict(tmp_path, limit):
    with pytest.raises(ValueError):
        UserKBConnectionPool(tmp_path, max_connections=limit)


def test_memory_atomicity_on_indexing_failure(kb, monkeypatch):
    session = kb.create_session(OWNER)
    memory = kb.propose_memory(OWNER, session, "uncommittedmemory")
    original = kb._node

    def fail(*args, **kwargs):
        original(*args, **kwargs)
        raise RuntimeError("controlled failure after FTS insert")

    monkeypatch.setattr(kb, "_node", fail)
    with pytest.raises(RuntimeError):
        kb.confirm_memory(OWNER, memory)
    with kb.connection(OWNER) as db:
        assert (
            db.execute("SELECT state FROM agent_memories WHERE memory_id=?", (memory,)).fetchone()[
                0
            ]
            == "proposed"
        )
    assert fts_count(kb, "uncommittedmemory") == 0
    kb.set_session_memory_mode(OWNER, session, "auto_commit_with_undo", consent_version="v1")
    with pytest.raises(RuntimeError):
        kb.auto_commit_memory(OWNER, session, "autofailure", memory_id="auto-failure")
    with kb.connection(OWNER) as db:
        assert not db.execute(
            "SELECT 1 FROM agent_memories WHERE memory_id='auto-failure'"
        ).fetchone()
    assert fts_count(kb, "autofailure") == 0


def test_notes_concurrent_version_writers_and_source_state_query_filter(kb):
    source(kb)
    note(kb)

    def write(i):
        try:
            return note(kb, 2, note_markdown=f"concurrent note {i}")["result_code"]
        except VersionConflictError:
            return "version_conflict"

    with ThreadPoolExecutor(max_workers=4) as workers:
        results = list(workers.map(write, range(4)))
    assert sorted(results) == [
        "updated",
        "version_conflict",
        "version_conflict",
        "version_conflict",
    ]
    source(kb, source_version=2, state="blocked")
    assert not kb.search_kb_nodes(OWNER, "concurrent")
    with pytest.raises(SourceDeletedError):
        note(kb, 3)


def test_summary_provenance_cold_cutoff_and_delete_also_purge_orphan_archives(kb):
    session = prepare_archive(kb)
    archive_inactive_sessions(kb, OWNER)
    path = cold_path(kb, session)
    orphan = path.with_name(str(uuid4()) + ".jsonl.gz")
    stage = path.with_name(path.name + "." + uuid4().hex + ".tmp")
    for copy in (orphan, stage):
        copy.write_bytes(path.read_bytes())
        copy.chmod(0o600)
    hits = kb.search_kb_nodes(OWNER, "archived session summary", now=NOW + 100)
    assert hits and hits[0]["source_archived"]
    purge_deleted_report(kb, OWNER, REPORT)
    assert not orphan.exists() and not stage.exists()
    assert fts_count(kb, "archived session summary") == 0
    with kb.connection(OWNER) as db:
        assert (
            db.execute(
                "SELECT summary FROM agent_sessions WHERE session_id=?", (session,)
            ).fetchone()[0]
            == ""
        )


def test_cold_archive_rechecks_activity_after_snapshot(kb, monkeypatch):
    from research_workbench.agent_storage import cold_retention

    session = prepare_archive(kb, report=False)
    original = cold_retention._write_archive
    other = UserKBStore(kb.data_dir, clock=lambda: NOW)

    def race(*args, **kwargs):
        result = original(*args, **kwargs)
        other.append_message(OWNER, session, "new concurrent activity", now=NOW)
        return result

    monkeypatch.setattr(cold_retention, "_write_archive", race)
    try:
        assert archive_inactive_sessions(kb, OWNER) == 0
        with kb.connection(OWNER) as db:
            row = db.execute(
                "SELECT archived_at,last_active_at FROM agent_sessions WHERE session_id=?",
                (session,),
            ).fetchone()
            assert tuple(row) == (None, NOW)
            assert db.execute("SELECT count(*) FROM agent_messages").fetchone()[0] == 2
        cold_root = kb.data_dir / "private-agents" / OWNER / "cold"
        assert not list(cold_root.rglob("*.jsonl.gz"))
    finally:
        other.pool.close_all()


def test_fts_cleanup_rebuilds_only_retained_text_and_wipes_expired_hot_payloads(kb):
    source(kb, readable_until=NOW + 1)
    kb.upsert_kb_node(
        OWNER, "summary", REPORT, retention_class="user_summary", body="concise retainedsummary"
    )
    session = kb.create_session(OWNER)
    turn = kb.create_turn(OWNER, session)
    kb.append_message(OWNER, session, "secretquotetext", turn_id=turn, source_ids=[REPORT])
    kb.append_turn_event(
        OWNER, turn, "message.delta", {"text": "secretquotetext"}, source_ids=[REPORT]
    )
    kb.update_session_notepad(OWNER, session, {"text": "secretquotetext"}, source_ids=[REPORT])
    memory = kb.propose_memory(OWNER, session, "secretquotetext", source_ids=[REPORT])
    kb.confirm_memory(OWNER, memory)
    with kb.transaction(OWNER) as db:
        db.execute(
            "UPDATE kb_nodes SET search_text=search_text || ' secretquotetext' WHERE node_id='summary'"
        )
        db.execute(
            "INSERT INTO kb_ingest_outbox VALUES('upsert',?,1,1,'upsert','running',?,NULL)",
            (REPORT, NOW),
        )
    assert fts_count(kb, "secretquotetext") == 2
    apply_report_cold_archive(kb, OWNER, REPORT, now=NOW + 1)
    assert fts_count(kb, "secretquotetext") == 0
    assert kb.search_kb_nodes(OWNER, "retainedsummary", now=NOW + 1)
    with kb.connection(OWNER) as db:
        assert db.execute("SELECT state FROM kb_ingest_outbox").fetchone()[0] == "cancelled"
        assert db.execute("SELECT body FROM agent_messages").fetchone()[0] == ""
        assert db.execute("SELECT payload_json FROM agent_turn_events").fetchone()[0] == "{}"
        assert db.execute("SELECT body FROM agent_memories").fetchone()[0] == ""
        assert db.execute("SELECT notepad_json FROM agent_sessions").fetchone()[0] == "{}"
    assert kb.verify_fts_integrity(OWNER)


def test_viewer_pat_write_denied_even_if_stored_epoch_matches(control):
    store, _ = control
    pat = store.issue_notes_pat(OWNER, {"notes:write", "notes:read"}, expires_at=NOW + 100)
    epoch = store.set_member_role(OWNER, "viewer")
    with store.transaction() as db:
        db.execute(
            "UPDATE wb_notes_tokens SET authz_version=? WHERE owner_user_id=?", (epoch, OWNER)
        )
    assert store.verify_notes_pat(pat)["role"] == "viewer"
    with pytest.raises(ControlStoreError, match="forbidden"):
        store.verify_notes_pat(pat, required_scope="notes:write")


def test_epoch_floor_after_restoring_older_backup(control, tmp_path):
    store, _ = control
    token = store.create_v4_session(OWNER)
    backup = tmp_path / "control-backup.sqlite3"
    with store.connection() as db, closing(sqlite3.connect(backup)) as destination:
        db.backup(destination)
    floor = store.bump_authz_version(OWNER)
    restored = ControlPlaneStore(backup, clock=lambda: NOW)
    restored.reconcile_authz_version_floor(OWNER, floor)
    with pytest.raises(ControlStoreError, match="authz_stale"):
        restored.verify_session_authz(token)
