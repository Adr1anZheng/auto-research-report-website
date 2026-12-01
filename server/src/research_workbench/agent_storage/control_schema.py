"""Offline Control-Plane v4 migration and content-free transactional primitives.

This module is deliberately not wired into the v3 application bootstrap. Callers
must authenticate HTTP actors; these primitives never open a private knowledge DB.
"""

import hashlib
import hmac
import json
import math
import re
import secrets
import sqlite3
from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from time import time
from uuid import uuid4

from ..archive_contract import (
    ARCHIVE_SCHEMA_VERSION,
    EXPECTED_WEBSITE_TABLES,
    OPTIONAL_PRE_LOCAL_AUTH_TABLES,
    _absolute_without_symlinks,
)
from ..auth.store import AUTH_SCHEMA_VERSION

WORKBENCH_SCHEMA_VERSION = 4
NUSD_PER_USD = 1_000_000_000
VALID_MEMBER_ROLES = frozenset({"viewer", "researcher", "maintainer", "admin"})
ALL_RBAC_ROLES = frozenset({"anonymous"}) | VALID_MEMBER_ROLES
CONTROL_PLANE_V4_TABLES = frozenset(
    {
        "wb_agent_meta",
        "wb_project_settings",
        "wb_agent_usage_ledger",
        "wb_agent_calls",
        "wb_agent_stream_leases",
        "wb_agent_stream_attempts",
        "wb_agent_outbox",
        "wb_external_integrations",
        "wb_integration_bindings",
        "wb_notes_tokens",
        "wb_integration_nonces",
        "wb_integration_receipts",
    }
)
EXPECTED_WEBSITE_V4_TABLES = EXPECTED_WEBSITE_TABLES | CONTROL_PLANE_V4_TABLES


class ControlSchemaError(ValueError):
    pass


class ControlStoreError(ValueError):
    def __init__(self, code, status_code=400):
        self.code, self.status_code = code, status_code
        super().__init__(code)


class IdempotencyConflictError(ControlStoreError):
    def __init__(self):
        super().__init__("idempotency_conflict", 409)


class ReplayDetectedError(ControlStoreError):
    def __init__(self):
        super().__init__("replay_detected", 409)


@dataclass(frozen=True)
class ControlPlaneV4Status:
    tables: frozenset[str]
    workbench_schema_version: int = WORKBENCH_SCHEMA_VERSION
    archive_schema_version: int = ARCHIVE_SCHEMA_VERSION
    auth_schema_version: int = AUTH_SCHEMA_VERSION


@dataclass(frozen=True)
class ControlPlaneMigrationResult:
    upgraded: bool
    status: ControlPlaneV4Status


CONTROL_DDL = """
CREATE TABLE wb_agent_meta (
 owner_user_id TEXT PRIMARY KEY, kb_generation INTEGER NOT NULL DEFAULT 1 CHECK(kb_generation>=1),
 kb_schema_version INTEGER NOT NULL DEFAULT 1 CHECK(kb_schema_version>=1),
 daily_turn_limit INTEGER NOT NULL CHECK(daily_turn_limit>=0),
 daily_token_limit INTEGER NOT NULL CHECK(daily_token_limit>=0),
 daily_cost_nusd_limit INTEGER NOT NULL CHECK(typeof(daily_cost_nusd_limit)='integer' AND daily_cost_nusd_limit>=0),
 execution_limit INTEGER NOT NULL CHECK(execution_limit>=1), stream_limit INTEGER NOT NULL CHECK(stream_limit>=1),
 burst_60s_limit INTEGER NOT NULL CHECK(burst_60s_limit>=1),
 state TEXT NOT NULL CHECK(state IN ('ready','blocked','deleting')), updated_at REAL NOT NULL
);
CREATE TABLE wb_project_settings (
 study_id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL,
 use_reports INTEGER NOT NULL DEFAULT 1 CHECK(use_reports IN (0,1)),
 use_notes INTEGER NOT NULL DEFAULT 1 CHECK(use_notes IN (0,1)),
 use_global_memory INTEGER NOT NULL DEFAULT 0 CHECK(use_global_memory IN (0,1)),
 use_public_daily INTEGER NOT NULL DEFAULT 1 CHECK(use_public_daily IN (0,1)), updated_at REAL NOT NULL,
 FOREIGN KEY(study_id,owner_user_id) REFERENCES wb_research_studies(id,owner_user_id) ON DELETE CASCADE
);
CREATE TABLE wb_agent_usage_ledger (
 turn_id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, session_id TEXT NOT NULL,
 idempotency_digest TEXT NOT NULL, request_digest TEXT NOT NULL, authz_version INTEGER NOT NULL CHECK(authz_version>=1),
 utc_day TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('reserved','running','settled','released')),
 started INTEGER NOT NULL DEFAULT 0 CHECK(started IN (0,1)), charged_turn INTEGER NOT NULL DEFAULT 1 CHECK(charged_turn IN (0,1)),
 reserved_tokens INTEGER NOT NULL CHECK(reserved_tokens>=0),
 reserved_cost_nusd INTEGER NOT NULL CHECK(typeof(reserved_cost_nusd)='integer' AND reserved_cost_nusd>=0),
 actual_tokens INTEGER NOT NULL DEFAULT 0 CHECK(actual_tokens>=0),
 actual_cost_nusd INTEGER NOT NULL DEFAULT 0 CHECK(typeof(actual_cost_nusd)='integer' AND actual_cost_nusd>=0),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'), price_version TEXT NOT NULL,
 created_at REAL NOT NULL, settled_at REAL, error_code TEXT, UNIQUE(owner_user_id,idempotency_digest)
);
CREATE INDEX wb_agent_usage_day ON wb_agent_usage_ledger(owner_user_id,utc_day,state);
CREATE TABLE wb_agent_calls (
 call_id TEXT PRIMARY KEY, turn_id TEXT NOT NULL REFERENCES wb_agent_usage_ledger(turn_id),
 provider TEXT NOT NULL, model_id TEXT NOT NULL, canonical_id TEXT NOT NULL, usage_identity TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('prepared','sent_unknown','completed','not_started')),
 input_tokens INTEGER NOT NULL CHECK(input_tokens>=0), output_tokens INTEGER NOT NULL CHECK(output_tokens>=0),
 cached_tokens INTEGER NOT NULL CHECK(cached_tokens>=0),
 cost_nusd INTEGER NOT NULL CHECK(typeof(cost_nusd)='integer' AND cost_nusd>=0),
 created_at REAL NOT NULL, updated_at REAL NOT NULL, UNIQUE(provider,usage_identity)
);
CREATE TABLE wb_agent_stream_leases (
 turn_id TEXT PRIMARY KEY REFERENCES wb_agent_usage_ledger(turn_id), owner_user_id TEXT NOT NULL,
 auth_session_hash TEXT NOT NULL, connection_id TEXT NOT NULL UNIQUE, authz_version INTEGER NOT NULL,
 fence INTEGER NOT NULL, lease_until REAL NOT NULL
);
CREATE INDEX wb_agent_stream_owner ON wb_agent_stream_leases(owner_user_id,lease_until);
CREATE TABLE wb_agent_stream_attempts (attempt_id TEXT PRIMARY KEY,owner_user_id TEXT NOT NULL,at REAL NOT NULL);
CREATE INDEX wb_agent_stream_burst ON wb_agent_stream_attempts(owner_user_id,at);
CREATE TABLE wb_agent_outbox (
 event_id TEXT PRIMARY KEY, event_key TEXT NOT NULL UNIQUE, owner_user_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('report_ready','source_deleted','source_expired','account_deleted')),
 source_type TEXT NOT NULL, source_id TEXT NOT NULL, source_version INTEGER NOT NULL, kb_generation INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','running','done')), lease_token TEXT, lease_until REAL,
 attempts INTEGER NOT NULL DEFAULT 0, next_at REAL NOT NULL, created_at REAL NOT NULL, error_code TEXT
);
CREATE INDEX wb_agent_outbox_due ON wb_agent_outbox(state,next_at,lease_until);
CREATE TABLE wb_external_integrations (
 integration_id TEXT PRIMARY KEY,source_app TEXT NOT NULL,secret_ref TEXT NOT NULL,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),created_at REAL NOT NULL
);
CREATE TABLE wb_integration_bindings (
 binding_id TEXT PRIMARY KEY,integration_id TEXT NOT NULL REFERENCES wb_external_integrations(integration_id),
 owner_user_id TEXT NOT NULL,external_user_id TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 verified_at REAL NOT NULL,UNIQUE(integration_id,external_user_id),UNIQUE(integration_id,owner_user_id)
);
CREATE TABLE wb_notes_tokens (
 token_id TEXT PRIMARY KEY,prefix TEXT NOT NULL UNIQUE,secret_hash TEXT NOT NULL,owner_user_id TEXT NOT NULL,
 scopes TEXT NOT NULL,authz_version INTEGER NOT NULL,created_at REAL NOT NULL,expires_at REAL NOT NULL,revoked_at REAL
);
CREATE TABLE wb_integration_nonces (
 integration_id TEXT NOT NULL REFERENCES wb_external_integrations(integration_id),nonce_digest TEXT NOT NULL,
 expires_at REAL NOT NULL,PRIMARY KEY(integration_id,nonce_digest)
);
CREATE TABLE wb_integration_receipts (
 integration_id TEXT NOT NULL REFERENCES wb_external_integrations(integration_id),idempotency_digest TEXT NOT NULL,
 body_digest TEXT NOT NULL,owner_user_id TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('received','applied')),
 result_codes_json TEXT NOT NULL,created_at REAL NOT NULL,PRIMARY KEY(integration_id,idempotency_digest)
);
"""

_AUTH_MEMBERS = """CREATE TABLE wb_auth_members_v4_upgrade (
 user_id TEXT PRIMARY KEY,
 auth_provider TEXT NOT NULL DEFAULT 'github' CHECK(auth_provider IN ('github','local')),
 github_id INTEGER CHECK(github_id IS NULL OR github_id>0),github_login TEXT NOT NULL DEFAULT '',
 username TEXT NOT NULL DEFAULT '',display_name TEXT NOT NULL DEFAULT '',
 is_admin INTEGER NOT NULL CHECK(is_admin IN (0,1)),status TEXT NOT NULL CHECK(status IN ('active','disabled')),
 daily_generation_limit INTEGER NOT NULL CHECK(daily_generation_limit BETWEEN 0 AND 100000),
 active_job_limit INTEGER NOT NULL CHECK(active_job_limit BETWEEN 1 AND 100),created_at REAL NOT NULL,last_login_at REAL,
 CHECK((auth_provider='github' AND github_id IS NOT NULL AND github_id>0) OR (auth_provider='local' AND github_id IS NULL))
)"""
_AUTH_CREDENTIALS = """CREATE TABLE wb_auth_local_credentials (
 user_id TEXT PRIMARY KEY REFERENCES wb_auth_members(user_id) ON DELETE CASCADE,username TEXT NOT NULL,
 username_norm TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at REAL NOT NULL,updated_at REAL NOT NULL,
 password_rotated_at REAL NOT NULL,disabled_at REAL,
 failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK(failed_attempts>=0),locked_until REAL
)"""


def _tables(db):
    return frozenset(
        r[0]
        for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
        if not r[0].startswith("sqlite_")
    )


def _columns(db, table):
    return {r[1] for r in db.execute(f'PRAGMA table_info("{table}")')}


def _path(database_path):
    try:
        path = _absolute_without_symlinks(database_path)
        if not path.is_file():
            raise ValueError("database must be an existing regular file")
        return path
    except (ValueError, OSError) as exc:
        raise ControlSchemaError(str(exc)) from exc


def _verify(db):
    tables = _tables(db)
    if tables != EXPECTED_WEBSITE_V4_TABLES:
        raise ControlSchemaError("unexpected Control-Plane table set")
    if list(db.execute("SELECT version FROM wb_research_meta")) != [(ARCHIVE_SCHEMA_VERSION,)]:
        raise ControlSchemaError("Archive v3 required")
    if list(db.execute("SELECT version FROM wb_auth_schema")) != [(AUTH_SCHEMA_VERSION,)]:
        raise ControlSchemaError("Auth v3 required")
    if db.execute(
        "SELECT value FROM wb_runtime_meta WHERE key='workbench_schema_version'"
    ).fetchone() != ("4",):
        raise ControlSchemaError("Control-Plane v4 marker required")
    if not {"role", "authz_version"} <= _columns(
        db, "wb_auth_members"
    ) or "authz_version" not in _columns(db, "wb_auth_sessions"):
        raise ControlSchemaError("v4 authorization columns required")
    if db.execute(
        "SELECT 1 FROM wb_auth_members WHERE role NOT IN ('viewer','researcher','maintainer','admin') OR role IS NULL OR authz_version<1 OR authz_version IS NULL OR is_admin!=(role='admin')"
    ).fetchone():
        raise ControlSchemaError("invalid member authorization")
    if db.execute("PRAGMA foreign_key_check").fetchall():
        raise ControlSchemaError("foreign key check failed")
    return ControlPlaneV4Status(tables)


def verify_control_plane_v4(database_path):
    path = _path(database_path)
    try:
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
            return _verify(db)
    except sqlite3.Error as exc:
        raise ControlSchemaError("invalid Control-Plane schema") from exc


def migrate_control_plane_to_v4(database_path):
    path = _path(database_path)
    try:
        # No writable connection, PRAGMA journal_mode, or transaction on the no-op path.
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as db:
            if _tables(db) == EXPECTED_WEBSITE_V4_TABLES:
                return ControlPlaneMigrationResult(False, _verify(db))
        with closing(sqlite3.connect(path, timeout=30, isolation_level=None)) as db:
            db.execute("PRAGMA foreign_keys=OFF")
            try:
                db.execute("BEGIN IMMEDIATE")
                tables = _tables(db)
                if tables == EXPECTED_WEBSITE_V4_TABLES:
                    status = _verify(db)
                    db.rollback()
                    return ControlPlaneMigrationResult(False, status)
                if tables not in (
                    EXPECTED_WEBSITE_TABLES,
                    EXPECTED_WEBSITE_TABLES - OPTIONAL_PRE_LOCAL_AUTH_TABLES,
                ):
                    raise ControlSchemaError("unexpected baseline table set")
                if list(db.execute("SELECT version FROM wb_research_meta")) != [
                    (ARCHIVE_SCHEMA_VERSION,)
                ]:
                    raise ControlSchemaError("Archive v3 required")
                versions = list(db.execute("SELECT version FROM wb_auth_schema"))
                if versions not in ([(1,)], [(2,)], [(3,)]):
                    raise ControlSchemaError("unsupported auth version")
                if versions != [(3,)]:
                    db.execute(_AUTH_MEMBERS)
                    if versions == [(1,)]:
                        projection = (
                            "user_id,'github',github_id,github_login,github_login,github_login"
                        )
                    else:
                        name = "CASE WHEN auth_kind='local' THEN COALESCE((SELECT c.username FROM wb_auth_local_credentials c WHERE c.user_id=m.user_id),m.github_login) ELSE github_login END"
                        projection = f"user_id,auth_kind,CASE WHEN auth_kind='local' THEN NULL ELSE github_id END,CASE WHEN auth_kind='local' THEN '' ELSE github_login END,{name},{name}"
                    db.execute(
                        "INSERT INTO wb_auth_members_v4_upgrade SELECT "
                        + projection
                        + ",is_admin,status,daily_generation_limit,active_job_limit,created_at,last_login_at FROM wb_auth_members m"
                    )
                    db.execute("DROP TABLE wb_auth_members")
                    db.execute("ALTER TABLE wb_auth_members_v4_upgrade RENAME TO wb_auth_members")
                if "wb_auth_local_credentials" not in tables:
                    db.execute(_AUTH_CREDENTIALS)
                else:
                    cols = _columns(db, "wb_auth_local_credentials")
                    if "failed_attempts" not in cols:
                        db.execute(
                            "ALTER TABLE wb_auth_local_credentials ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK(failed_attempts>=0)"
                        )
                    if "locked_until" not in cols:
                        db.execute(
                            "ALTER TABLE wb_auth_local_credentials ADD COLUMN locked_until REAL"
                        )
                for ddl in (
                    "CREATE UNIQUE INDEX IF NOT EXISTS wb_auth_members_github_id_unique ON wb_auth_members(github_id) WHERE github_id IS NOT NULL",
                    "CREATE INDEX IF NOT EXISTS wb_auth_members_created_user ON wb_auth_members(created_at,user_id)",
                    "CREATE INDEX IF NOT EXISTS wb_auth_members_login_nocase ON wb_auth_members(github_login COLLATE NOCASE)",
                    "CREATE INDEX IF NOT EXISTS wb_auth_members_username_nocase ON wb_auth_members(username COLLATE NOCASE)",
                ):
                    db.execute(ddl)
                if "role" not in _columns(db, "wb_auth_members"):
                    db.execute(
                        "ALTER TABLE wb_auth_members ADD COLUMN role TEXT NOT NULL DEFAULT 'researcher' CHECK(role IN ('viewer','researcher','maintainer','admin'))"
                    )
                    db.execute(
                        "UPDATE wb_auth_members SET role=CASE WHEN is_admin=1 THEN 'admin' ELSE 'researcher' END"
                    )
                if "authz_version" not in _columns(db, "wb_auth_members"):
                    db.execute(
                        "ALTER TABLE wb_auth_members ADD COLUMN authz_version INTEGER NOT NULL DEFAULT 1 CHECK(authz_version>=1)"
                    )
                if "authz_version" not in _columns(db, "wb_auth_sessions"):
                    db.execute(
                        "ALTER TABLE wb_auth_sessions ADD COLUMN authz_version INTEGER NOT NULL DEFAULT 0 CHECK(authz_version>=0)"
                    )
                # The frozen legacy auth fixture predates the composite parent key.
                # id is already unique; adding this index is lossless and gives SQLite
                # the exact parent key required by the new project-settings FK.
                db.execute(
                    "CREATE UNIQUE INDEX IF NOT EXISTS wb_project_study_owner_identity ON wb_research_studies(id,owner_user_id)"
                )
                for ddl in CONTROL_DDL.split(";"):
                    if ddl.strip():
                        db.execute(ddl)
                db.execute("UPDATE wb_auth_schema SET version=?", (AUTH_SCHEMA_VERSION,))
                db.execute(
                    "INSERT INTO wb_runtime_meta(key,value) VALUES('workbench_schema_version','4') ON CONFLICT(key) DO UPDATE SET value=excluded.value"
                )
                status = _verify(db)
                db.commit()
                return ControlPlaneMigrationResult(True, status)
            except BaseException:
                db.rollback()
                raise
            finally:
                db.execute("PRAGMA foreign_keys=ON")
    except sqlite3.Error as exc:
        raise ControlSchemaError("Control-Plane migration failed; transaction rolled back") from exc


def _integer(value, minimum=0):
    if type(value) is not int or not minimum <= value <= 2**63 - 1:
        raise ValueError("bounded integer required")
    return value


def usd_to_nusd(amount: Decimal | str | int) -> int:
    if isinstance(amount, (float, bool)) or not isinstance(amount, (Decimal, str, int)):
        raise ValueError("USD must be Decimal, str or int")
    try:
        value = Decimal(amount)
        if not value.is_finite() or value < 0 or value > Decimal("9223372036.854775807"):
            raise ValueError("bounded finite USD required")
        if value != 0 and value < Decimal("0.000000001"):
            raise ValueError("USD is not an exact nano-USD amount")
        # as_integer_ratio avoids decimal context rounding large or very precise inputs.
        numerator, denominator = value.as_integer_ratio()
        result, remainder = divmod(numerator * NUSD_PER_USD, denominator)
        if remainder:
            raise ValueError("USD is not an exact nano-USD amount")
        return _integer(result)
    except (InvalidOperation, OverflowError) as exc:
        raise ValueError("finite USD required") from exc


def nusd_to_usd_str(nusd: int) -> str:
    whole, fraction = divmod(_integer(nusd), NUSD_PER_USD)
    return f"{whole}.{fraction:09d}"


def utc_day_for_timestamp(ts: float) -> str:
    if isinstance(ts, bool) or not math.isfinite(ts):
        raise ValueError("finite timestamp required")
    return datetime.fromtimestamp(ts, timezone.utc).date().isoformat()


def _digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


SAFE_RESULT_CODES = frozenset(
    {
        "applied",
        "created",
        "updated",
        "deleted",
        "duplicate",
        "ignored_stale",
        "version_conflict",
        "source_deleted",
        "source_archived",
        "invalid_request",
        "forbidden",
        "not_found",
    }
)
SAFE_ERROR_CODES = frozenset(
    {
        None,
        "cancelled",
        "provider_unavailable",
        "tool_failed",
        "internal_error",
        "authz_stale",
        "source_deleted",
        "source_archived",
        "quota_exceeded",
    }
)


class ControlPlaneStore:
    usd_to_nusd = staticmethod(usd_to_nusd)
    nusd_to_usd_str = staticmethod(nusd_to_usd_str)
    utc_day_for_timestamp = staticmethod(utc_day_for_timestamp)

    def __init__(self, database_path, *, clock=time):
        verify_control_plane_v4(database_path)
        self.database_path, self.clock = _path(database_path), clock

    @contextmanager
    def connection(self):
        with closing(
            sqlite3.connect(_path(self.database_path), timeout=30, isolation_level=None)
        ) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            yield db

    @contextmanager
    def transaction(self):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                yield db
                db.commit()
            except BaseException:
                db.rollback()
                raise

    def _member(self, db, owner, epoch=None, *, write=False):
        row = db.execute(
            "SELECT user_id,role,status,authz_version FROM wb_auth_members WHERE user_id=?",
            (owner,),
        ).fetchone()
        if row is None or row["status"] != "active":
            raise ControlStoreError("forbidden", 403)
        if epoch is not None and (_integer(epoch) == 0 or epoch != row["authz_version"]):
            raise ControlStoreError("authz_stale", 401)
        if write and row["role"] == "viewer":
            raise ControlStoreError("forbidden", 403)
        return dict(row)

    def get_member_authz(self, owner_user_id):
        with self.connection() as db:
            row = db.execute(
                "SELECT user_id,role,status,authz_version FROM wb_auth_members WHERE user_id=?",
                (owner_user_id,),
            ).fetchone()
            return dict(row) if row else None

    def _audit(self, db, owner, action, actor):
        if actor is not None and self._member(db, actor)["role"] != "admin":
            raise ControlStoreError("forbidden", 403)
        db.execute(
            "INSERT INTO wb_auth_audit(event_id,actor_user_id,action,target_user_id,created_at,result) VALUES(?,?,?,?,?,'success')",
            (str(uuid4()), actor, action, owner, self.clock()),
        )

    def _change_authz(self, owner, action, assignments, values, actor):
        with self.transaction() as db:
            cursor = db.execute(
                f"UPDATE wb_auth_members SET {assignments} authz_version=authz_version+1 WHERE user_id=?",
                (*values, owner),
            )
            if not cursor.rowcount:
                raise ControlStoreError("not_found", 404)
            self._audit(db, owner, action, actor)
            return db.execute(
                "SELECT authz_version FROM wb_auth_members WHERE user_id=?", (owner,)
            ).fetchone()[0]

    def set_member_role(self, owner_user_id, role, *, actor_user_id=None):
        if role not in VALID_MEMBER_ROLES:
            raise ValueError("invalid member role")
        # Authorize the actor before changing a possibly identical target.
        with self.transaction() as db:
            self._audit(db, owner_user_id, "member.role", actor_user_id)
            row = db.execute(
                "UPDATE wb_auth_members SET role=?,is_admin=?,authz_version=authz_version+1 WHERE user_id=? RETURNING authz_version",
                (role, int(role == "admin"), owner_user_id),
            ).fetchone()
            if row is None:
                raise ControlStoreError("not_found", 404)
            return row[0]

    def set_member_status(self, owner_user_id, status, *, actor_user_id=None):
        if status not in {"active", "disabled"}:
            raise ValueError("invalid member status")
        with self.transaction() as db:
            self._audit(db, owner_user_id, "member.status", actor_user_id)
            row = db.execute(
                "UPDATE wb_auth_members SET status=?,authz_version=authz_version+1 WHERE user_id=? RETURNING authz_version",
                (status, owner_user_id),
            ).fetchone()
            if row is None:
                raise ControlStoreError("not_found", 404)
            return row[0]

    def bump_authz_version(self, owner_user_id, *, actor_user_id=None):
        return self._change_authz(owner_user_id, "member.revoke_all", "", (), actor_user_id)

    def reconcile_authz_version_floor(self, owner_user_id, floor):
        _integer(floor, 1)
        with self.transaction() as db:
            row = db.execute(
                "UPDATE wb_auth_members SET authz_version=max(authz_version,?) WHERE user_id=? RETURNING authz_version",
                (floor, owner_user_id),
            ).fetchone()
            if row is None:
                raise ControlStoreError("not_found", 404)
            self._audit(db, owner_user_id, "member.epoch_reconcile", None)
            return row[0]

    def create_v4_session(self, owner_user_id, absolute_seconds=86400):
        _integer(absolute_seconds, 1)
        token, now = secrets.token_urlsafe(32), self.clock()
        with self.transaction() as db:
            member = self._member(db, owner_user_id)
            db.execute(
                "INSERT INTO wb_auth_sessions(token_hash,user_id,created_at,last_seen_at,expires_at,authz_version) VALUES(?,?,?,?,?,?)",
                (
                    _digest(token),
                    owner_user_id,
                    now,
                    now,
                    now + absolute_seconds,
                    member["authz_version"],
                ),
            )
        return token

    def _session(self, db, token_hash):
        session = db.execute(
            "SELECT * FROM wb_auth_sessions WHERE token_hash=?", (token_hash,)
        ).fetchone()
        if (
            session is None
            or session["revoked_at"] is not None
            or session["expires_at"] <= self.clock()
        ):
            raise ControlStoreError("unauthenticated", 401)
        return self._member(db, session["user_id"], session["authz_version"])

    def verify_session_authz(self, token):
        with self.connection() as db:
            return self._session(db, _digest(token))

    def configure_agent_meta(
        self,
        owner_user_id,
        *,
        daily_turn_limit,
        daily_token_limit,
        daily_cost_nusd_limit,
        execution_limit,
        stream_limit,
        burst_60s_limit,
        state="ready",
    ):
        values = (
            daily_turn_limit,
            daily_token_limit,
            daily_cost_nusd_limit,
            execution_limit,
            stream_limit,
            burst_60s_limit,
        )
        for i, value in enumerate(values):
            _integer(value, int(i >= 3))
        if state not in {"ready", "blocked", "deleting"}:
            raise ValueError("invalid agent state")
        with self.transaction() as db:
            if not db.execute(
                "SELECT 1 FROM wb_auth_members WHERE user_id=?", (owner_user_id,)
            ).fetchone():
                raise ControlStoreError("not_found", 404)
            db.execute(
                "INSERT INTO wb_agent_meta(owner_user_id,daily_turn_limit,daily_token_limit,daily_cost_nusd_limit,execution_limit,stream_limit,burst_60s_limit,state,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_user_id) DO UPDATE SET daily_turn_limit=excluded.daily_turn_limit,daily_token_limit=excluded.daily_token_limit,daily_cost_nusd_limit=excluded.daily_cost_nusd_limit,execution_limit=excluded.execution_limit,stream_limit=excluded.stream_limit,burst_60s_limit=excluded.burst_60s_limit,state=excluded.state,updated_at=excluded.updated_at",
                (owner_user_id, *values, state, self.clock()),
            )

    def _meta(self, db, owner):
        row = db.execute("SELECT * FROM wb_agent_meta WHERE owner_user_id=?", (owner,)).fetchone()
        if row is None or row["state"] != "ready":
            raise ControlStoreError("agent_unavailable", 403)
        return row

    def _usage(self, db, owner, day):
        row = db.execute(
            "SELECT COALESCE(SUM(charged_turn),0) turns,COALESCE(SUM(CASE WHEN state IN ('reserved','running') THEN reserved_tokens ELSE actual_tokens END),0) tokens,COALESCE(SUM(CASE WHEN state IN ('reserved','running') THEN reserved_cost_nusd ELSE actual_cost_nusd END),0) cost_nusd FROM wb_agent_usage_ledger WHERE owner_user_id=? AND utc_day=? AND state!='released'",
            (owner, day),
        ).fetchone()
        return dict(row)

    def get_daily_usage_summary(self, owner_user_id, *, utc_day=None):
        with self.connection() as db:
            return self._usage(db, owner_user_id, utc_day or utc_day_for_timestamp(self.clock()))

    def reserve_agent_turn(
        self,
        owner_user_id,
        session_id,
        *,
        idempotency_digest,
        request_digest,
        authz_version,
        reserved_tokens,
        reserved_cost_nusd,
        price_version,
        turn_id=None,
    ):
        _integer(reserved_tokens)
        _integer(reserved_cost_nusd)
        if not all((idempotency_digest, request_digest, price_version)):
            raise ValueError("reservation identities required")
        now, turn_id = self.clock(), turn_id or str(uuid4())
        with self.transaction() as db:
            self._member(db, owner_user_id, authz_version, write=True)
            meta = self._meta(db, owner_user_id)
            old = db.execute(
                "SELECT * FROM wb_agent_usage_ledger WHERE owner_user_id=? AND idempotency_digest=?",
                (owner_user_id, idempotency_digest),
            ).fetchone()
            if old:
                if old["request_digest"] != request_digest or old["session_id"] != session_id:
                    raise IdempotencyConflictError()
                return dict(old)
            day = utc_day_for_timestamp(now)
            usage = self._usage(db, owner_user_id, day)
            active = db.execute(
                "SELECT count(*) FROM wb_agent_usage_ledger WHERE owner_user_id=? AND state IN ('reserved','running')",
                (owner_user_id,),
            ).fetchone()[0]
            if (
                usage["turns"] + 1 > meta["daily_turn_limit"]
                or usage["tokens"] + reserved_tokens > meta["daily_token_limit"]
                or usage["cost_nusd"] + reserved_cost_nusd > meta["daily_cost_nusd_limit"]
                or active >= meta["execution_limit"]
            ):
                raise ControlStoreError("quota_exceeded", 429)
            db.execute(
                "INSERT INTO wb_agent_usage_ledger(turn_id,owner_user_id,session_id,idempotency_digest,request_digest,authz_version,utc_day,state,reserved_tokens,reserved_cost_nusd,price_version,created_at) VALUES(?,?,?,?,?,?,?,'reserved',?,?,?,?)",
                (
                    turn_id,
                    owner_user_id,
                    session_id,
                    idempotency_digest,
                    request_digest,
                    authz_version,
                    day,
                    reserved_tokens,
                    reserved_cost_nusd,
                    price_version,
                    now,
                ),
            )
            return dict(
                db.execute(
                    "SELECT * FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
                ).fetchone()
            )

    def mark_turn_running(self, turn_id):
        with self.transaction() as db:
            row = db.execute(
                "SELECT * FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
            ).fetchone()
            if row is None or row["state"] not in {"reserved", "running"}:
                raise ControlStoreError("turn_state_conflict", 409)
            self._member(db, row["owner_user_id"], row["authz_version"], write=True)
            db.execute(
                "UPDATE wb_agent_usage_ledger SET state='running',started=1 WHERE turn_id=?",
                (turn_id,),
            )

    def record_agent_call(
        self,
        turn_id,
        *,
        call_id,
        provider,
        model_id,
        canonical_id,
        usage_identity,
        state,
        input_tokens=0,
        output_tokens=0,
        cached_tokens=0,
        cost_nusd=0,
    ):
        for value in (input_tokens, output_tokens, cached_tokens, cost_nusd):
            _integer(value)
        if state not in {"prepared", "sent_unknown", "completed", "not_started"}:
            raise ValueError("invalid call state")
        if state != "completed" and any((input_tokens, output_tokens, cached_tokens, cost_nusd)):
            raise ValueError("only completed calls carry definitive usage")
        values = (
            turn_id,
            provider,
            model_id,
            canonical_id,
            usage_identity,
            state,
            input_tokens,
            output_tokens,
            cached_tokens,
            cost_nusd,
        )
        with self.transaction() as db:
            old = db.execute(
                "SELECT * FROM wb_agent_calls WHERE provider=? AND usage_identity=?",
                (provider, usage_identity),
            ).fetchone()
            if old:
                fields = (
                    "turn_id",
                    "provider",
                    "model_id",
                    "canonical_id",
                    "usage_identity",
                    "state",
                    "input_tokens",
                    "output_tokens",
                    "cached_tokens",
                    "cost_nusd",
                )
                if tuple(old[f] for f in fields) == values:
                    return dict(old)
                if (
                    tuple(old[f] for f in fields[:5]) != values[:5]
                    or old["state"] in {"completed", "not_started"}
                    or (old["state"] == "sent_unknown" and state != "completed")
                ):
                    raise IdempotencyConflictError()
            turn = db.execute(
                "SELECT * FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
            ).fetchone()
            if turn is None or turn["state"] not in {"reserved", "running"}:
                raise ControlStoreError("turn_state_conflict", 409)
            if state in {"prepared", "sent_unknown"}:
                self._member(db, turn["owner_user_id"], turn["authz_version"], write=True)
            if old:
                db.execute(
                    "UPDATE wb_agent_calls SET state=?,input_tokens=?,output_tokens=?,cached_tokens=?,cost_nusd=?,updated_at=? WHERE call_id=?",
                    (*values[5:], self.clock(), old["call_id"]),
                )
                call_id = old["call_id"]
            else:
                db.execute(
                    "INSERT INTO wb_agent_calls VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (call_id, *values, self.clock(), self.clock()),
                )
            if state in {"sent_unknown", "completed"}:
                db.execute(
                    "UPDATE wb_agent_usage_ledger SET started=1,state='running' WHERE turn_id=?",
                    (turn_id,),
                )
            return dict(
                db.execute("SELECT * FROM wb_agent_calls WHERE call_id=?", (call_id,)).fetchone()
            )

    def settle_agent_turn(self, turn_id, *, actual_tokens, actual_cost_nusd, error_code=None):
        _integer(actual_tokens)
        _integer(actual_cost_nusd)
        if error_code not in SAFE_ERROR_CODES:
            raise ValueError("unsafe error code")
        with self.transaction() as db:
            row = db.execute(
                "SELECT * FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
            ).fetchone()
            if row is None or row["state"] == "released":
                raise ControlStoreError("turn_state_conflict", 409)
            if row["state"] == "settled":
                if (row["actual_tokens"], row["actual_cost_nusd"], row["error_code"]) != (
                    actual_tokens,
                    actual_cost_nusd,
                    error_code,
                ):
                    raise IdempotencyConflictError()
                return dict(row)
            if db.execute(
                "SELECT 1 FROM wb_agent_calls WHERE turn_id=? AND state IN ('prepared','sent_unknown')",
                (turn_id,),
            ).fetchone():
                raise ControlStoreError("usage_unreconciled", 409)
            totals = db.execute(
                "SELECT COALESCE(SUM(input_tokens+output_tokens),0),COALESCE(SUM(cost_nusd),0) FROM wb_agent_calls WHERE turn_id=?",
                (turn_id,),
            ).fetchone()
            if actual_tokens < totals[0] or actual_cost_nusd < totals[1]:
                raise ControlStoreError("usage_unreconciled", 409)
            db.execute(
                "UPDATE wb_agent_usage_ledger SET state='settled',actual_tokens=?,actual_cost_nusd=?,settled_at=?,error_code=? WHERE turn_id=?",
                (actual_tokens, actual_cost_nusd, self.clock(), error_code, turn_id),
            )
            return dict(
                db.execute(
                    "SELECT * FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
                ).fetchone()
            )

    def release_unstarted_turn(self, turn_id):
        with self.transaction() as db:
            row = db.execute(
                "SELECT state,started FROM wb_agent_usage_ledger WHERE turn_id=?", (turn_id,)
            ).fetchone()
            if row and row[0] == "released":
                return False
            if (
                row is None
                or row[0] != "reserved"
                or row[1]
                or db.execute(
                    "SELECT 1 FROM wb_agent_calls WHERE turn_id=? AND state IN ('sent_unknown','completed')",
                    (turn_id,),
                ).fetchone()
            ):
                raise ControlStoreError("turn_already_started", 409)
            db.execute(
                "UPDATE wb_agent_usage_ledger SET state='released',charged_turn=0,settled_at=? WHERE turn_id=?",
                (self.clock(), turn_id),
            )
            return True

    def get_admin_agent_metrics(self):
        with self.connection() as db:
            row = db.execute(
                "SELECT count(*) turn_count,COALESCE(SUM(actual_tokens),0) actual_tokens,COALESCE(SUM(actual_cost_nusd),0) actual_cost_nusd,COALESCE(SUM(state IN ('reserved','running')),0) active_executions,COALESCE(SUM(error_code IS NOT NULL),0) error_count FROM wb_agent_usage_ledger"
            ).fetchone()
            return dict(row) | {
                "active_streams": db.execute(
                    "SELECT count(*) FROM wb_agent_stream_leases WHERE lease_until>?",
                    (self.clock(),),
                ).fetchone()[0]
            }

    def upsert_project_settings(
        self,
        owner_user_id,
        study_id,
        *,
        use_reports=True,
        use_notes=True,
        use_global_memory=False,
        use_public_daily=True,
    ):
        flags = (use_reports, use_notes, use_global_memory, use_public_daily)
        if any(type(v) not in (bool, int) or v not in (0, 1) for v in flags):
            raise ValueError("boolean settings required")
        with self.transaction() as db:
            self._member(db, owner_user_id, write=True)
            if not db.execute(
                "SELECT 1 FROM wb_research_studies WHERE id=? AND owner_user_id=?",
                (study_id, owner_user_id),
            ).fetchone():
                raise ControlStoreError("not_found", 404)
            db.execute(
                "INSERT INTO wb_project_settings VALUES(?,?,?,?,?,?,?) ON CONFLICT(study_id) DO UPDATE SET use_reports=excluded.use_reports,use_notes=excluded.use_notes,use_global_memory=excluded.use_global_memory,use_public_daily=excluded.use_public_daily,updated_at=excluded.updated_at",
                (study_id, owner_user_id, *map(int, flags), self.clock()),
            )

    def get_project_settings(self, owner_user_id, study_id):
        with self.connection() as db:
            row = db.execute(
                "SELECT * FROM wb_project_settings WHERE owner_user_id=? AND study_id=?",
                (owner_user_id, study_id),
            ).fetchone()
            return dict(row) if row else None

    def record_stream_attempt(self, owner_user_id, *, authz_version):
        now = self.clock()
        with self.transaction() as db:
            self._member(db, owner_user_id, authz_version)
            meta = self._meta(db, owner_user_id)
            db.execute("DELETE FROM wb_agent_stream_attempts WHERE at<=?", (now - 60,))
            count = db.execute(
                "SELECT count(*) FROM wb_agent_stream_attempts WHERE owner_user_id=?",
                (owner_user_id,),
            ).fetchone()[0]
            db.execute(
                "INSERT INTO wb_agent_stream_attempts VALUES(?,?,?)",
                (str(uuid4()), owner_user_id, now),
            )
        if count >= meta["burst_60s_limit"]:
            raise ControlStoreError("rate_limited", 429)

    def acquire_stream_lease(
        self,
        owner_user_id,
        turn_id,
        *,
        auth_session_hash,
        connection_id,
        authz_version,
        lease_seconds=30,
    ):
        _integer(lease_seconds, 1)
        self.record_stream_attempt(owner_user_id, authz_version=authz_version)
        with self.transaction() as db:
            member = self._session(db, auth_session_hash)
            if member["user_id"] != owner_user_id or member["authz_version"] != authz_version:
                raise ControlStoreError("authz_stale", 401)
            meta = self._meta(db, owner_user_id)
            if not db.execute(
                "SELECT 1 FROM wb_agent_usage_ledger WHERE turn_id=? AND owner_user_id=? AND authz_version=?",
                (turn_id, owner_user_id, authz_version),
            ).fetchone():
                raise ControlStoreError("not_found", 404)
            count = db.execute(
                "SELECT count(*) FROM wb_agent_stream_leases WHERE owner_user_id=? AND lease_until>? AND turn_id!=?",
                (owner_user_id, self.clock(), turn_id),
            ).fetchone()[0]
            if count >= meta["stream_limit"]:
                raise ControlStoreError("stream_conflict", 409)
            db.execute(
                "INSERT INTO wb_agent_stream_leases VALUES(?,?,?,?,?,1,?) ON CONFLICT(turn_id) DO UPDATE SET auth_session_hash=excluded.auth_session_hash,connection_id=excluded.connection_id,authz_version=excluded.authz_version,fence=wb_agent_stream_leases.fence+1,lease_until=excluded.lease_until",
                (
                    turn_id,
                    owner_user_id,
                    auth_session_hash,
                    connection_id,
                    authz_version,
                    self.clock() + lease_seconds,
                ),
            )
            return dict(
                db.execute(
                    "SELECT * FROM wb_agent_stream_leases WHERE turn_id=?", (turn_id,)
                ).fetchone()
            )

    def enqueue_agent_outbox(
        self,
        owner_user_id,
        *,
        event_key,
        kind,
        source_type,
        source_id,
        source_version,
        kb_generation,
        connection=None,
    ):
        if connection is None:
            with self.transaction() as db:
                return self.enqueue_agent_outbox(
                    owner_user_id,
                    event_key=event_key,
                    kind=kind,
                    source_type=source_type,
                    source_id=source_id,
                    source_version=source_version,
                    kb_generation=kb_generation,
                    connection=db,
                )
        values = (
            owner_user_id,
            kind,
            source_type,
            source_id,
            _integer(source_version, 1),
            _integer(kb_generation, 1),
        )
        old = connection.execute(
            "SELECT * FROM wb_agent_outbox WHERE event_key=?", (event_key,)
        ).fetchone()
        if old:
            if (
                tuple(
                    old[k]
                    for k in (
                        "owner_user_id",
                        "kind",
                        "source_type",
                        "source_id",
                        "source_version",
                        "kb_generation",
                    )
                )
                != values
            ):
                raise IdempotencyConflictError()
            return old["event_id"]
        event_id = str(uuid4())
        connection.execute(
            "INSERT INTO wb_agent_outbox(event_id,event_key,owner_user_id,kind,source_type,source_id,source_version,kb_generation,state,next_at,created_at) VALUES(?,?,?,?,?,?,?,?,'pending',?,?)",
            (event_id, event_key, *values, self.clock(), self.clock()),
        )
        return event_id

    def claim_agent_outbox(self, *, lease_seconds=30):
        _integer(lease_seconds, 1)
        with self.transaction() as db:
            row = db.execute(
                "SELECT event_id FROM wb_agent_outbox WHERE state!='done' AND next_at<=? AND (lease_until IS NULL OR lease_until<=?) ORDER BY next_at,created_at,event_id LIMIT 1",
                (self.clock(), self.clock()),
            ).fetchone()
            if row is None:
                return None
            db.execute(
                "UPDATE wb_agent_outbox SET state='running',lease_token=?,lease_until=?,attempts=attempts+1 WHERE event_id=?",
                (secrets.token_hex(16), self.clock() + lease_seconds, row[0]),
            )
            return dict(
                db.execute("SELECT * FROM wb_agent_outbox WHERE event_id=?", (row[0],)).fetchone()
            )

    def ack_agent_outbox(self, event_id, lease_token):
        with self.transaction() as db:
            return bool(
                db.execute(
                    "UPDATE wb_agent_outbox SET state='done',lease_until=NULL WHERE event_id=? AND lease_token=? AND state='running' AND lease_until>?",
                    (event_id, lease_token, self.clock()),
                ).rowcount
            )

    def register_external_integration(
        self, integration_id, source_app, secret_ref, *, enabled=True
    ):
        if not secret_ref or not source_app or type(enabled) is not bool:
            raise ValueError("integration metadata required")
        with self.transaction() as db:
            db.execute(
                "INSERT INTO wb_external_integrations VALUES(?,?,?,?,?) ON CONFLICT(integration_id) DO UPDATE SET source_app=excluded.source_app,secret_ref=excluded.secret_ref,enabled=excluded.enabled",
                (integration_id, source_app, secret_ref, int(enabled), self.clock()),
            )

    def _integration(self, db, integration_id):
        if not db.execute(
            "SELECT 1 FROM wb_external_integrations WHERE integration_id=? AND enabled=1",
            (integration_id,),
        ).fetchone():
            raise ControlStoreError("forbidden", 403)

    def bind_integration_user(
        self, integration_id, owner_user_id, external_user_id, *, verified_at, enabled=True
    ):
        if (
            not external_user_id
            or verified_at is None
            or not math.isfinite(verified_at)
            or type(enabled) is not bool
        ):
            raise ValueError("verified stable external binding required")
        with self.transaction() as db:
            self._integration(db, integration_id)
            self._member(db, owner_user_id)
            old = db.execute(
                "SELECT * FROM wb_integration_bindings WHERE integration_id=? AND (external_user_id=? OR owner_user_id=?)",
                (integration_id, external_user_id, owner_user_id),
            ).fetchall()
            if old and (
                len(old) != 1
                or old[0]["owner_user_id"] != owner_user_id
                or old[0]["external_user_id"] != external_user_id
            ):
                raise IdempotencyConflictError()
            binding_id = old[0]["binding_id"] if old else str(uuid4())
            db.execute(
                "INSERT INTO wb_integration_bindings VALUES(?,?,?,?,?,?) ON CONFLICT(binding_id) DO UPDATE SET enabled=excluded.enabled,verified_at=excluded.verified_at",
                (
                    binding_id,
                    integration_id,
                    owner_user_id,
                    external_user_id,
                    int(enabled),
                    verified_at,
                ),
            )
            return binding_id

    def resolve_integration_binding(self, integration_id, external_user_id):
        with self.connection() as db:
            self._integration(db, integration_id)
            row = db.execute(
                "SELECT owner_user_id FROM wb_integration_bindings WHERE integration_id=? AND external_user_id=? AND enabled=1",
                (integration_id, external_user_id),
            ).fetchone()
            if row is None:
                raise ControlStoreError("not_found", 404)
            self._member(db, row[0])
            return row[0]

    def consume_integration_nonce(self, integration_id, nonce_digest, *, expires_at):
        if not nonce_digest or not math.isfinite(expires_at) or expires_at <= self.clock():
            raise ValueError("live nonce required")
        with self.transaction() as db:
            self._integration(db, integration_id)
            db.execute("DELETE FROM wb_integration_nonces WHERE expires_at<=?", (self.clock(),))
            try:
                db.execute(
                    "INSERT INTO wb_integration_nonces VALUES(?,?,?)",
                    (integration_id, nonce_digest, expires_at),
                )
            except sqlite3.IntegrityError as exc:
                raise ReplayDetectedError() from exc

    def record_integration_receipt(
        self,
        integration_id,
        idempotency_digest,
        body_digest,
        owner_user_id,
        *,
        state="received",
        result_codes=(),
    ):
        if (
            state not in {"received", "applied"}
            or isinstance(result_codes, str)
            or any(code not in SAFE_RESULT_CODES for code in result_codes)
        ):
            raise ValueError("content-free receipt codes required")
        codes = json.dumps(list(result_codes), separators=(",", ":"))
        with self.transaction() as db:
            self._integration(db, integration_id)
            self._member(db, owner_user_id)
            old = db.execute(
                "SELECT * FROM wb_integration_receipts WHERE integration_id=? AND idempotency_digest=?",
                (integration_id, idempotency_digest),
            ).fetchone()
            if old:
                if (
                    old["body_digest"] != body_digest
                    or old["owner_user_id"] != owner_user_id
                    or (
                        old["state"] == "applied"
                        and state == "applied"
                        and old["result_codes_json"] != codes
                    )
                ):
                    raise IdempotencyConflictError()
                if old["state"] == "applied" or state == "received":
                    return dict(old)
                db.execute(
                    "UPDATE wb_integration_receipts SET state='applied',result_codes_json=? WHERE integration_id=? AND idempotency_digest=?",
                    (codes, integration_id, idempotency_digest),
                )
            else:
                db.execute(
                    "INSERT INTO wb_integration_receipts VALUES(?,?,?,?,?,?,?)",
                    (
                        integration_id,
                        idempotency_digest,
                        body_digest,
                        owner_user_id,
                        state,
                        codes,
                        self.clock(),
                    ),
                )
            return dict(
                db.execute(
                    "SELECT * FROM wb_integration_receipts WHERE integration_id=? AND idempotency_digest=?",
                    (integration_id, idempotency_digest),
                ).fetchone()
            )

    def issue_notes_pat(self, owner_user_id, scopes, *, expires_at):
        scopes = set(scopes)
        if (
            not scopes
            or not scopes <= {"notes:read", "notes:write"}
            or not math.isfinite(expires_at)
            or expires_at <= self.clock()
        ):
            raise ValueError("valid PAT scopes and expiry required")
        prefix, secret = secrets.token_hex(6), secrets.token_urlsafe(32)
        with self.transaction() as db:
            member = self._member(db, owner_user_id, write="notes:write" in scopes)
            db.execute(
                "INSERT INTO wb_notes_tokens VALUES(?,?,?,?,?,?,?,?,NULL)",
                (
                    str(uuid4()),
                    prefix,
                    _digest(secret),
                    owner_user_id,
                    json.dumps(sorted(scopes)),
                    member["authz_version"],
                    self.clock(),
                    expires_at,
                ),
            )
        return f"wb_pat_{prefix}_{secret}"

    def verify_notes_pat(self, token, *, required_scope="notes:read"):
        if required_scope not in {"notes:read", "notes:write"}:
            raise ValueError("invalid required scope")
        match = re.fullmatch(r"wb_pat_([0-9a-f]{12})_([A-Za-z0-9_-]{43})", token)
        if not match:
            raise ControlStoreError("unauthenticated", 401)
        with self.connection() as db:
            row = db.execute("SELECT * FROM wb_notes_tokens WHERE prefix=?", (match[1],)).fetchone()
            valid = hmac.compare_digest(_digest(match[2]), row["secret_hash"] if row else "0" * 64)
            if (
                not valid
                or row is None
                or row["revoked_at"] is not None
                or row["expires_at"] <= self.clock()
            ):
                raise ControlStoreError("unauthenticated", 401)
            member = self._member(
                db,
                row["owner_user_id"],
                row["authz_version"],
                write=required_scope == "notes:write",
            )
            if required_scope not in json.loads(row["scopes"]):
                raise ControlStoreError("forbidden", 403)
            return member | {"token_id": row["token_id"], "scopes": json.loads(row["scopes"])}

    def revoke_notes_pat(self, owner_user_id, token_id):
        with self.transaction() as db:
            return bool(
                db.execute(
                    "UPDATE wb_notes_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE owner_user_id=? AND token_id=?",
                    (self.clock(), owner_user_id, token_id),
                ).rowcount
            )
