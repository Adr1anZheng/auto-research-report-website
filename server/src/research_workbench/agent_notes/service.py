"""Owner-only Notes service over the v4 control and v1 private store primitives.

No schema migration is performed here. Reserved ``@notes-v1:`` entries in the
private store's opaque sync-cursor table hold content-free checkpoints/receipts.
Wire metadata lives in note-owned KB nodes, so the existing deletion and FTS
erasure machinery owns its lifetime too. Neither table is an authorization source.
"""

import base64
import fcntl
import hashlib
import hmac
import inspect
import json
import math
import os
import re
import secrets
import stat
from time import time
from uuid import uuid4

from starlette.concurrency import run_in_threadpool

from ..agent_storage.control_schema import _verify_pat_secret
from ..agent_storage.user_kb_store import (
    SourceArchivedError,
    SourceDeletedError,
    VersionConflictError,
    _source_ancestors,
)
from ..auth.security import check_csrf, check_local_origin, cookie
from .hmac_auth import normalize_clock
from .validation import (
    MAX_SAFE_INTEGER,
    NotesError,
    datetime_parts,
    datetime_seconds,
    fields,
    integer,
    iso_time,
    json_bytes,
    require,
    uuid_value,
    validate_note_event,
)

PREFIX = "@notes-v1:"
WRITING_ROLES = frozenset({"researcher", "maintainer", "admin"})


def _hash(value):
    return hashlib.sha256(value if isinstance(value, bytes) else value.encode("utf-8")).hexdigest()


def _mac(key, value):
    return hmac.new(key, value, hashlib.sha256).hexdigest()


def _b64(value):
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _get(db, name):
    row = db.execute(
        "SELECT cursor FROM note_sync_cursors WHERE source_app=?", (PREFIX + name,)
    ).fetchone()
    return json.loads(row[0]) if row else None


def _put(db, name, value, at):
    db.execute(
        "INSERT INTO note_sync_cursors VALUES(?,?,?) ON CONFLICT(source_app) DO UPDATE SET cursor=excluded.cursor,updated_at=excluded.updated_at",
        (PREFIX + name, json_bytes(value).decode("utf-8"), at),
    )


def _key(db):
    value = _get(db, "key")
    if value is None:
        value = secrets.token_hex(32)
        _put(db, "key", value, 0)
    return bytes.fromhex(value)


def _item_key(source, external):
    return "item:" + _hash(json_bytes([source, external]))


def _table(db, name):
    return (
        db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone()
        is not None
    )


def _receipt_mac_key(kb_store, auth_config):
    domain = b"wb-notes-receipt-digest-v1"
    secret = getattr(auth_config, "session_secret", None) or getattr(
        auth_config, "github_client_secret", None
    )
    if secret:
        return hmac.digest(secret.encode("utf-8"), domain, "sha256")
    # Standalone routers have no server credential. Serialize first creation so
    # simultaneous startups cannot observe a partially written key.
    kb_store.data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    descriptor = os.open(
        kb_store.data_dir / ".notes-receipt-mac.key",
        os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_CLOEXEC,
        0o600,
    )
    with os.fdopen(descriptor, "r+b") as stream:
        fcntl.flock(stream.fileno(), fcntl.LOCK_EX)
        metadata = os.fstat(stream.fileno())
        if (
            not stat.S_ISREG(metadata.st_mode)
            or stat.S_IMODE(metadata.st_mode) != 0o600
            or metadata.st_nlink != 1
            or metadata.st_uid != os.geteuid()
        ):
            raise ValueError("receipt MAC key must be private and regular")
        secret = stream.read(33)
        if not secret:
            secret = secrets.token_bytes(32)
            stream.write(secret)
            stream.flush()
            os.fsync(stream.fileno())
        if len(secret) != 32:
            raise ValueError("invalid receipt MAC key file")
    return hmac.digest(secret, domain, "sha256")


class NotesService:
    def __init__(
        self,
        *,
        member_dependency,
        control_store,
        kb_store,
        research_store=None,
        auth_config=None,
        clock=time,
    ):
        self.member_dependency = member_dependency
        self.control = control_store
        self.kb = kb_store
        self.research = research_store
        self.auth_config = auth_config
        self.clock = normalize_clock(clock)
        self._receipt_mac_key = _receipt_mac_key(kb_store, auth_config)

    def current_member(self, member, *, writing=False):
        owner = (
            member.get("user_id") if isinstance(member, dict) else getattr(member, "user_id", None)
        )
        epoch = (
            member.get("authz_version")
            if isinstance(member, dict)
            else getattr(member, "authz_version", None)
        )
        current = self.control.get_member_authz(owner)
        if (
            current is None
            or current["status"] != "active"
            or type(epoch) is not int
            or epoch < 1
            or current["authz_version"] != epoch
        ):
            raise NotesError(401, "authz_stale")
        if current["role"] not in WRITING_ROLES | {"viewer"} or (
            writing and current["role"] not in WRITING_ROLES
        ):
            raise NotesError(403, "forbidden")
        uuid_value(current["user_id"])
        return current

    async def authenticate_user(self, request, *, session_only=False):
        config = self.auth_config or getattr(
            getattr(request.app.state, "workbench_auth", None), "config", None
        )
        names = {"__Host-workbench_session", "workbench_session"}
        if config is not None:
            names.add(config.cookie_prefix + "session")
        sessions = []
        for header in request.headers.getlist("cookie"):
            for part in header.split(";"):
                name, separator, _ = part.strip().partition("=")
                if separator and (name in names or name.lower().endswith("_session")):
                    sessions.append(part)
        authorization = request.headers.get("authorization")
        if len(sessions) > 1 or (
            authorization is not None and any(request.headers.getlist("cookie"))
        ):
            raise NotesError(400, "invalid_request")
        if authorization is not None:
            if session_only:
                raise NotesError(403, "forbidden")
            if not re.fullmatch(r"Bearer wb_pat_[0-9a-f]{12}_[A-Za-z0-9_-]{43}", authorization):
                raise NotesError(401, "unauthenticated")
            member = await run_in_threadpool(self._pat, authorization[7:], request.method)
        else:
            if not sessions:
                raise NotesError(401, "unauthenticated")
            member = await run_in_threadpool(self.member_dependency, request)
            if inspect.isawaitable(member):
                member = await member
            if config is not None and request.method not in {"GET", "HEAD", "OPTIONS"}:
                # authenticate_request alone does not check CSRF. require_member
                # already does, but this also protects injected AuthService adapters.
                check_local_origin(request, config)
                token = cookie(request, config.cookie_prefix + "session")
                if token is None:
                    raise NotesError(401, "unauthenticated")
                check_csrf(request, config, token)
        return await run_in_threadpool(self.current_member, member, writing=request.method == "PUT")

    def _pat(self, token, method):
        scope = "notes:write" if method in {"PUT", "DELETE"} else "notes:read"
        match = re.fullmatch(r"wb_pat_([0-9a-f]{12})_([A-Za-z0-9_-]{43})", token)
        if match is None:
            raise NotesError(401, "unauthenticated")
        with self.control.connection() as db:
            # One read snapshot, using the store's constant-time verifier even
            # for unknown prefixes. Never reveal owner state before verification.
            db.execute("BEGIN")
            row = db.execute("SELECT * FROM wb_notes_tokens WHERE prefix=?", (match[1],)).fetchone()
            valid = _verify_pat_secret(match[2], row["secret_hash"] if row else "")
            if (
                not valid
                or row is None
                or row["revoked_at"] is not None
                or row["expires_at"] <= self.clock()
            ):
                raise NotesError(401, "unauthenticated")
            member = db.execute(
                "SELECT user_id,role,status,authz_version FROM wb_auth_members WHERE user_id=?",
                (row["owner_user_id"],),
            ).fetchone()
            if (
                member is None
                or member["status"] != "active"
                or row["authz_version"] < 1
                or row["authz_version"] != member["authz_version"]
            ):
                raise NotesError(401, "authz_stale")
            scopes = json.loads(row["scopes"])
            if scope not in scopes:
                raise NotesError(403, "scope_denied")
            if method == "PUT" and member["role"] not in WRITING_ROLES:
                raise NotesError(403, "forbidden")
            return dict(member) | {"token_id": row["token_id"], "scopes": scopes}

    def resolve_identity(self, integration, identity):
        kind = identity["kind"]
        with self.control.connection() as db:
            if kind == "github_id":
                row = db.execute(
                    "SELECT user_id FROM wb_auth_members WHERE github_id=?", (identity["value"],)
                ).fetchone()
                owner = row[0] if row else None
            elif kind == "workbench_user_id":
                owner = identity["value"]
            else:
                if identity["provider"] != integration.source_app:
                    raise NotesError(400, "identity_unbound")
                row = db.execute(
                    "SELECT owner_user_id FROM wb_integration_bindings WHERE integration_id=? AND external_user_id=? AND enabled=1",
                    (integration.integration_id, identity["external_user_id"]),
                ).fetchone()
                owner = row[0] if row else None
            bound = (
                owner
                and db.execute(
                    "SELECT 1 FROM wb_integration_bindings WHERE integration_id=? AND owner_user_id=? AND enabled=1",
                    (integration.integration_id, owner),
                ).fetchone()
            )
        member = self.control.get_member_authz(owner) if owner else None
        if not bound or member is None:
            raise NotesError(400, "identity_unbound")
        if member["status"] != "active":
            raise NotesError(403, "forbidden")
        if kind == "external_binding":
            resolved = self.control.resolve_integration_binding(
                integration.integration_id, identity["external_user_id"]
            )
            if resolved != owner:
                raise NotesError(400, "identity_unbound")
        return self.current_member(member)

    def _research_connection(self):
        if self.research is not None:
            connection = getattr(self.research, "connection", None) or getattr(
                self.research, "_connection", None
            )
            if connection is not None:
                return connection()
        return self.control.connection()

    def check_project(self, owner, project_id):
        if project_id is None:
            return
        with self._research_connection() as db:
            if (
                not _table(db, "wb_research_studies")
                or not db.execute(
                    "SELECT 1 FROM wb_research_studies WHERE id=? AND owner_user_id=?",
                    (project_id, owner),
                ).fetchone()
            ):
                raise NotesError(404, "not_found")

    def report_state(self, owner, report_id, private_db):
        """Select only authoritative lifecycle/owner metadata, never report bodies."""
        private_tomb = private_db.execute(
            "SELECT 1 FROM kb_tombstones WHERE source_type='report' AND source_id=? AND permanently_blocked=1",
            (report_id,),
        ).fetchone()
        with self._research_connection() as db:
            row = None
            if _table(db, "wb_research_reports"):
                row = db.execute(
                    "SELECT report_id,owner_user_id,study_id,report_version,user_readable_until,archive_state,content_state,delete_requested_at FROM wb_research_reports WHERE report_id=?",
                    (report_id,),
                ).fetchone()
            tomb = None
            if _table(db, "wb_research_tombstones"):
                tomb = db.execute(
                    "SELECT owner_user_id FROM wb_research_tombstones WHERE (kind IN ('job','report') AND object_id=?) OR (kind='study' AND object_id=?) LIMIT 1",
                    (report_id, row["study_id"] if row else None),
                ).fetchone()
            if (row is not None and row["owner_user_id"] != owner) or (
                tomb is not None and tomb[0] != owner
            ):
                raise NotesError(404, "not_found")
            if (
                tomb
                or private_tomb
                or (
                    row is not None
                    and (
                        row["delete_requested_at"] is not None or row["content_state"] == "deleting"
                    )
                )
            ):
                return {"deleted": True, "archived": False, "report_id": report_id}
            if row is None:
                # An owner-isolated indexed source cannot override a missing
                # authoritative catalog row. A known deleted report stays denied.
                raise NotesError(404, "not_found")
            row = dict(row)
        cutoff = row["user_readable_until"]
        valid = type(cutoff) in (float, int) and math.isfinite(cutoff) and cutoff > 0
        row.update(
            deleted=False,
            archived=row["archive_state"] == "archived" or not valid or cutoff <= self.clock(),
        )
        return row

    def _record(self, db, source, external):
        record = _get(db, _item_key(source, external))
        row = db.execute(
            "SELECT * FROM highlight_notes WHERE source_app=? AND external_note_id=?",
            (source, external),
        ).fetchone()
        if record is None and row is not None:
            record = {
                "externalNoteId": external,
                "sourceApp": source,
                "version": row["version"],
                "operation": "delete" if row["deleted_at"] is not None else "upsert",
                "visibility": "private",
                "createdAt": iso_time(row["created_at"]),
                "updatedAt": iso_time(row["updated_at"]),
                "noteId": row["note_id"],
                "sourceKey": row["source_id"],
                "reportId": row["report_id"],
                "sequence": 0,
                "digest": "",
                "indexState": "deleted" if row["deleted_at"] is not None else "indexed",
            }
        if record and row is not None and row["deleted_at"] is not None:
            changed = record["operation"] != "delete" or record["version"] < row["version"]
            record.update(
                operation="delete",
                version=max(record["version"], row["version"]),
                indexState="deleted",
            )
            record.setdefault(
                "deletedAt",
                max(
                    (iso_time(row["deleted_at"]), record["createdAt"], record["updatedAt"]),
                    key=datetime_parts,
                ),
            )
            record["updatedAt"] = max(
                (record["updatedAt"], record["deletedAt"]), key=datetime_parts
            )
            if changed:
                # Report cleanup can delete through UserKBStore independently
                # of HTTP. Publish its minimal tombstone at a fresh checkpoint.
                self.kb._bump(db)
                self._save_record(db, record)
        return record

    def _reports(self, db, event, current):
        identities = {event.get("target", {}).get("reportId")}
        if current:
            identities.add(current.get("reportId"))
            if current.get("sourceKey"):
                for key in _source_ancestors(db, [current["sourceKey"]]):
                    row = db.execute(
                        "SELECT source_type,source_id FROM kb_sources WHERE source_key=?", (key,)
                    ).fetchone()
                    if row and row["source_type"] == "report":
                        identities.add(row["source_id"])
        return identities - {None}

    def _preflight(self, db, owner, event):
        self.check_project(owner, event.get("projectId"))
        current = self._record(db, event["sourceApp"], event["externalNoteId"])
        for report in self._reports(db, event, current):
            self.report_state(owner, report, db)

    @staticmethod
    def _outcome(event, current, status):
        response = {key: event[key] for key in ("externalNoteId", "sourceApp", "version")}
        response.update(
            status=status,
            noteId=current["noteId"] if current else None,
            indexState=current["indexState"] if current else "not_indexed",
        )
        if current:
            response["currentVersion"] = current["version"]
        if status in {"version_conflict", "source_deleted", "report_archived"}:
            response["errorCode"] = status
        return response

    def _save_record(self, db, record):
        record["sequence"] = db.execute(
            "SELECT change_seq FROM agent_kb_meta WHERE singleton=1"
        ).fetchone()[0]
        _put(
            db, _item_key(record["sourceApp"], record["externalNoteId"]), record, record["sequence"]
        )

    def _barrier(self, db, event):
        identity = self.kb._note_tombstone_id(event["sourceApp"], event["externalNoteId"])
        db.execute(
            "INSERT INTO kb_tombstones VALUES('note',?,?,1,?) ON CONFLICT(source_type,source_id) DO UPDATE SET permanently_blocked=1",
            (identity, event["version"], self.clock()),
        )

    def _commit(self, db, member, event, *, direct_delete=False):
        owner = member["user_id"]
        self.current_member(member, writing=event["operation"] == "upsert")
        current = self._record(db, event["sourceApp"], event["externalNoteId"])
        semantic = dict(event)
        if semantic["operation"] == "upsert":
            semantic.pop("deletedAt", None)
        digest = _mac(_key(db), json_bytes(semantic))
        if current and event["version"] < current["version"]:
            return self._outcome(event, current, "ignored_stale")
        if current and event["version"] == current["version"]:
            same = current.get("digest") == digest and current["operation"] == event["operation"]
            same |= direct_delete and current["operation"] == "delete"
            return self._outcome(event, current, "duplicate" if same else "version_conflict")
        report_states = [
            self.report_state(owner, rid, db) for rid in self._reports(db, event, current)
        ]
        if any(report["deleted"] for report in report_states):
            if event["operation"] == "upsert":
                self._barrier(db, event)
                return self._outcome(event, current, "source_deleted")
        if event["operation"] == "upsert":
            tomb = db.execute(
                "SELECT 1 FROM kb_tombstones WHERE source_type='note' AND source_id=? AND permanently_blocked=1",
                (self.kb._note_tombstone_id(event["sourceApp"], event["externalNoteId"]),),
            ).fetchone()
            if tomb or (current and current["operation"] == "delete"):
                return self._outcome(event, current, "source_deleted")
            if event["highlightText"] and any(report["archived"] for report in report_states):
                return self._outcome(event, current, "report_archived")
        note_id = current["noteId"] if current else str(uuid4())
        source_key = current.get("sourceKey") if current else "note:" + note_id
        savepoint = "notes_" + uuid4().hex
        db.execute(f"SAVEPOINT {savepoint}")
        try:
            if event["operation"] == "delete":
                result = self.kb.delete_highlight_note(
                    owner,
                    note_id,
                    source_app=event["sourceApp"],
                    external_note_id=event["externalNoteId"],
                    version=event["version"],
                )
            else:
                refs = []
                for report in report_states:
                    rid = report["report_id"]
                    source = db.execute(
                        "SELECT source_key FROM kb_sources WHERE source_type='report' AND source_id=?",
                        (rid,),
                    ).fetchone()
                    report_key = source[0] if source else rid
                    # NULL/invalid authoritative cutoffs fail closed. Store a
                    # bounded past cutoff, never infer a new thirty-day window.
                    cutoff = report["user_readable_until"]
                    if type(cutoff) not in (int, float) or not math.isfinite(cutoff) or cutoff <= 0:
                        cutoff = 1
                    existing = db.execute(
                        "SELECT source_version FROM kb_sources WHERE source_key=?", (report_key,)
                    ).fetchone()
                    self.kb.upsert_kb_source(
                        owner,
                        rid,
                        source_key=report_key,
                        source_type="report",
                        source_version=report["report_version"],
                        expected_source_version=existing[0] if existing else None,
                        study_id=report["study_id"],
                        readable_until=cutoff,
                        state="summary_only" if report["archived"] else "ready",
                    )
                    refs.append(report_key)
                existing_source = db.execute(
                    "SELECT source_version,source_type FROM kb_sources WHERE source_key=?",
                    (source_key,),
                ).fetchone()
                if existing_source is None or existing_source["source_type"] == "note":
                    self.kb.upsert_kb_source(
                        owner,
                        note_id,
                        source_key=source_key,
                        source_type="note",
                        source_version=event["version"],
                        study_id=event.get("projectId"),
                        source_refs=refs,
                    )
                result = self.kb.upsert_highlight_note(
                    owner,
                    source_app=event["sourceApp"],
                    external_note_id=event["externalNoteId"],
                    source_id=source_key,
                    version=event["version"],
                    highlight_text=event["highlightText"],
                    note_markdown=event["noteMarkdown"],
                    visibility=event["visibility"],
                    note_id=note_id,
                )
                wire = {
                    key: value
                    for key, value in event.items()
                    if key not in {"highlightText", "noteMarkdown"}
                }
                # Node ownership ensures standard delete/expiry/source cascades
                # erase this metadata as well. It is deliberately not searchable.
                self.kb._node(
                    db,
                    "note:" + note_id + ":wire",
                    source_key,
                    level=3,
                    kind="notes_wire_metadata",
                    retention_class="user_note",
                    title="",
                    body=json_bytes(wire).decode("utf-8"),
                    note_id=note_id,
                    now=self.clock(),
                )
                db.execute(
                    "UPDATE kb_nodes SET search_text='' WHERE node_id=?",
                    ("note:" + note_id + ":wire",),
                )
        except (SourceDeletedError, SourceArchivedError, VersionConflictError) as error:
            db.execute(f"ROLLBACK TO {savepoint}")
            db.execute(f"RELEASE {savepoint}")
            status = "version_conflict"
            if isinstance(error, SourceDeletedError):
                self._barrier(db, event)
                status = "source_deleted"
            elif isinstance(error, SourceArchivedError):
                status = "report_archived"
            return self._outcome(event, current, status)
        status = {"created": "applied", "updated": "applied"}.get(
            result["result_code"], result["result_code"]
        )
        if status not in {"applied", "deleted"}:
            db.execute(f"ROLLBACK TO {savepoint}")
            db.execute(f"RELEASE {savepoint}")
            return self._outcome(event, current, status)
        db.execute(f"RELEASE {savepoint}")
        record = {
            key: event[key]
            for key in (
                "externalNoteId",
                "sourceApp",
                "version",
                "operation",
                "visibility",
                "createdAt",
                "updatedAt",
            )
        }
        if event["operation"] == "delete":
            record["deletedAt"] = event["deletedAt"]
        record.update(
            noteId=note_id,
            sourceKey=source_key,
            digest=digest,
            reportId=event.get("target", {}).get(
                "reportId", current.get("reportId") if current else None
            ),
            projectId=event.get("projectId", current.get("projectId") if current else None),
            indexState="deleted" if status == "deleted" else "pending",
        )
        self._save_record(db, record)
        return self._outcome(event, record, status)

    def _receipt(self, db, scope, key, digest):
        name = "receipt:" + _hash(json_bytes([scope, key]))
        old = _get(db, name)
        if old and old["expiresAt"] is not None and old["expiresAt"] < self.clock():
            db.execute("DELETE FROM note_sync_cursors WHERE source_app=?", (PREFIX + name,))
            old = None
        if old and not hmac.compare_digest(old["digest"], digest):
            raise NotesError(409, "idempotency_conflict")
        return name, old["response"] if old else None

    def _remember(self, db, name, digest, response, *, persistent=False):
        _put(
            db,
            name,
            {
                "digest": digest,
                "response": response,
                "expiresAt": None if persistent else self.clock() + 86400,
            },
            self.clock(),
        )
        db.execute(
            "DELETE FROM note_sync_cursors WHERE source_app LIKE '@notes-v1:receipt:%' AND json_extract(cursor,'$.expiresAt') IS NOT NULL AND updated_at<?",
            (self.clock() - 86400,),
        )

    def ingest_batch(self, integration, payload, raw_body):
        member = self.resolve_identity(integration, payload["identity"])
        owner, events = member["user_id"], payload["events"]
        for event in events:
            if event["sourceApp"] != integration.source_app:
                raise NotesError(403, "forbidden")
            self.current_member(member, writing=event["operation"] == "upsert")
        # Bind only request semantics. Authentication key rotation and fresh
        # nonce/timestamp/signature fields must not change a durable receipt.
        digest = _mac(
            self._receipt_mac_key,
            json_bytes([integration.method, integration.path_and_query, integration.integration_id])
            + b"\n"
            + raw_body,
        )
        idem_digest = _hash(integration.idempotency_key)
        # Reserve the integration-wide key first. A received intent is retried;
        # only an applied receipt denotes completion. Never store private text.
        with self.kb.transaction(owner) as db:
            _, saved = self._receipt(
                db, "integration:" + integration.integration_id, integration.idempotency_key, digest
            )
            for event in events:
                self.check_project(owner, event.get("projectId"))
                if saved is None:
                    self._preflight(db, owner, event)
        receipt = self.control.record_integration_receipt(
            integration.integration_id, idem_digest, digest, owner
        )
        with self.kb.transaction(owner) as db:
            self.current_member(member)
            name, saved = self._receipt(
                db, "integration:" + integration.integration_id, integration.idempotency_key, digest
            )
            if saved is None:
                if receipt["state"] == "applied":
                    # A restored private DB must not replay a completed mutation
                    # when its corresponding durable response is unavailable.
                    raise NotesError(503, "storage_unavailable")
                for event in events:
                    self._preflight(db, owner, event)
                saved = {
                    "requestId": str(uuid4()),
                    "results": [self._commit(db, member, event) for event in events],
                }
                self.current_member(member)
                self._remember(db, name, digest, saved, persistent=True)
        self.control.record_integration_receipt(
            integration.integration_id,
            idem_digest,
            digest,
            owner,
            state="applied",
            result_codes=[
                "source_archived" if r["status"] == "report_archived" else r["status"]
                for r in saved["results"]
            ],
        )
        return saved

    def write_item(
        self, member, source, external, key, raw_body, path, *, event=None, version=None
    ):
        owner = member["user_id"]
        with self.kb.transaction(owner) as db:
            self.current_member(member, writing=event is not None)
            method = "PUT" if event is not None else "DELETE"
            digest = _mac(_key(db), json_bytes([method, path, version]) + b"\n" + raw_body)
            name, saved = self._receipt(db, "user:" + owner, key, digest)
            if saved is not None:
                return saved
            current = self._record(db, source, external)
            if member["role"] == "viewer" and current is None:
                raise NotesError(404, "not_found")
            deleting = event is None
            if deleting:
                stamp = max(
                    [
                        iso_time(self.clock()),
                        *([current["createdAt"], current["updatedAt"]] if current else []),
                    ],
                    key=datetime_parts,
                )
                event = {
                    "externalNoteId": external,
                    "sourceApp": source,
                    "version": version,
                    "operation": "delete",
                    "visibility": "private",
                    "createdAt": current["createdAt"] if current else stamp,
                    "updatedAt": stamp,
                    "deletedAt": stamp,
                }
            self._preflight(db, owner, event)
            outcome = self._commit(db, member, event, direct_delete=deleting)
            response = {"requestId": str(uuid4()), **outcome}
            # Commit a source deletion latch even when the HTTP result is 410.
            if "errorCode" not in outcome:
                self._remember(db, name, digest, response)
            self.current_member(member)
        if "errorCode" in outcome:
            raise NotesError(
                409 if outcome["status"] == "version_conflict" else 410, outcome["errorCode"]
            )
        return response

    def _reconcile_cold_archived_notes(self, db, owner):
        """Publish each archival transition once, under the owner's writer lock."""
        for row in db.execute("SELECT * FROM highlight_notes WHERE deleted_at IS NULL").fetchall():
            record = self._record(db, row["source_app"], row["external_note_id"])
            if record is None or record.get("archivalRedactionSynced"):
                continue
            reports = self._reports(db, {}, record)
            if row["report_id"]:
                reports.add(row["report_id"])
            if not reports:
                continue
            archived = bool(row["source_archived"])
            for rid in reports:
                state = self.report_state(owner, rid, db)
                archived |= state["archived"]
            try:
                _, source_archived = self.kb._source(db, row["source_id"], self.clock())
                archived |= source_archived
            except SourceDeletedError:
                continue
            if not archived:
                continue
            stamp = max(
                (iso_time(self.clock()), record["createdAt"], record["updatedAt"]),
                key=datetime_parts,
            )
            version = max(record["version"], row["version"]) + 1
            if (
                not (row["note_markdown"] or "")
                .strip()
                .strip(
                    "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
                )
            ):
                self.kb.delete_highlight_note(
                    owner, row["note_id"], version=version, now=self.clock()
                )
                record.update(operation="delete", deletedAt=stamp, indexState="deleted")
            else:
                db.execute(
                    "UPDATE highlight_notes SET highlight_text='',source_archived=1,version=?,updated_at=? WHERE note_id=?",
                    (version, self.clock(), row["note_id"]),
                )
                self.kb._delete_nodes(
                    db,
                    [
                        node[0]
                        for node in db.execute(
                            "SELECT node_id FROM kb_nodes WHERE note_id=? AND retention_class='source_excerpt'",
                            (row["note_id"],),
                        )
                    ],
                )
                self.kb._bump(db)
            record.update(version=version, updatedAt=stamp, archivalRedactionSynced=True, digest="")
            self._save_record(db, record)

    def _view(self, db, owner, record):
        if record["operation"] == "delete":
            return {
                k: record[k]
                for k in (
                    "externalNoteId",
                    "sourceApp",
                    "version",
                    "operation",
                    "visibility",
                    "createdAt",
                    "updatedAt",
                    "deletedAt",
                    "noteId",
                    "indexState",
                )
            }
        row = db.execute(
            "SELECT * FROM highlight_notes WHERE note_id=? AND deleted_at IS NULL",
            (record["noteId"],),
        ).fetchone()
        if row is None:
            return None
        archived = False
        for rid in self._reports(db, {}, record):
            state = self.report_state(owner, rid, db)
            if state["deleted"]:
                return None
            archived |= state["archived"]
        try:
            _, source_archived = self.kb._source(db, row["source_id"], self.clock())
            archived |= source_archived
        except SourceDeletedError:
            return None
        metadata = db.execute(
            "SELECT body FROM kb_nodes WHERE node_id=? AND note_id=?",
            ("note:" + record["noteId"] + ":wire", record["noteId"]),
        ).fetchone()
        if metadata is None:
            # Older storage-only notes have no selectors/tags wire projection.
            # Do not invent a target or expose a partial, invalid contract object.
            return None
        event = json.loads(metadata[0])
        event.update(
            version=record["version"],
            updatedAt=record["updatedAt"],
            highlightText="" if archived else row["highlight_text"],
            noteMarkdown=row["note_markdown"],
            noteId=record["noteId"],
            indexState=record["indexState"],
        )
        return event

    def get_item(self, member, source, external):
        self.current_member(member)
        with self.kb.transaction(member["user_id"]) as db:
            self._reconcile_cold_archived_notes(db, member["user_id"])
            record = self._record(db, source, external)
            result = (
                self._view(db, member["user_id"], record)
                if record and record["operation"] != "delete"
                else None
            )
            self.current_member(member)
        if result is None:
            raise NotesError(404, "not_found")
        return result

    def _cursor(self, db, context, offset):
        payload = json_bytes(
            {
                "v": 1,
                "context": context,
                "offset": offset,
                "issuedAt": self.clock(),
                "expiresAt": self.clock() + 86400,
            }
        )
        return _b64(payload) + "." + _b64(hmac.new(_key(db), payload, hashlib.sha256).digest())

    def _read_cursor(self, db, token, context, maximum, *, pull=False):
        if token is None:
            return 0
        try:
            if (
                len(token) > 4096
                or re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}", token) is None
            ):
                raise ValueError
            encoded, mac = token.split(".")
            raw = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
            signature = base64.urlsafe_b64decode(mac + "=")
            if (
                _b64(raw) != encoded
                or _b64(signature) != mac
                or not hmac.compare_digest(
                    signature, hmac.new(_key(db), raw, hashlib.sha256).digest()
                )
            ):
                raise ValueError
            value = json.loads(raw)
            if (
                value["v"] != 1
                or value["context"] != context
                or type(value["offset"]) is not int
                or not 0 <= value["offset"] <= maximum
                or not value["issuedAt"] <= self.clock() <= value["expiresAt"]
            ):
                raise ValueError
            return value["offset"]
        except (ValueError, TypeError, KeyError, UnicodeError):
            raise NotesError(
                410 if pull else 400, "cursor_expired" if pull else "invalid_request"
            ) from None

    def list_items(
        self,
        member,
        *,
        source=None,
        project=None,
        report=None,
        tombstones=False,
        limit=50,
        cursor=None,
        integration=None,
    ):
        owner = member["user_id"]
        self.current_member(member)
        self.check_project(owner, project)
        with self.kb.transaction(owner) as db:
            self._reconcile_cold_archived_notes(db, owner)
            if report:
                self.report_state(owner, report, db)
            for deleted in db.execute(
                "SELECT source_app,external_note_id FROM highlight_notes WHERE deleted_at IS NOT NULL"
            ).fetchall():
                self._record(db, deleted["source_app"], deleted["external_note_id"])
            maximum = db.execute(
                "SELECT change_seq FROM agent_kb_meta WHERE singleton=1"
            ).fetchone()[0]
            context = [owner, source, project, report, tombstones, integration]
            after = self._read_cursor(db, cursor, context, maximum, pull=integration is not None)
            records = db.execute(
                "SELECT cursor FROM note_sync_cursors WHERE source_app LIKE '@notes-v1:item:%' AND updated_at>? ORDER BY updated_at,source_app",
                (after,),
            )
            page = []
            for entry in records:
                record = json.loads(entry[0])
                if source is not None and record["sourceApp"] != source:
                    continue
                if project is not None and record.get("projectId") != project:
                    continue
                if report is not None and record.get("reportId") != report:
                    continue
                record = self._record(db, record["sourceApp"], record["externalNoteId"])
                if not tombstones and record["operation"] == "delete":
                    continue
                item = self._view(db, owner, record)
                if item is not None:
                    page.append((record["sequence"], item))
                if len(page) > limit:
                    break
            has_more = len(page) > limit
            page = page[:limit]
            offset = page[-1][0] if has_more else maximum
            checkpoint = (
                self._cursor(db, context, offset) if has_more or integration is not None else None
            )
            self.current_member(member)
            if integration is not None:
                return {
                    "identity": {"kind": "workbench_user_id", "value": owner},
                    "events": [
                        validate_note_event(
                            {k: v for k, v in item.items() if k not in {"noteId", "indexState"}}
                        )
                        for _, item in page
                    ],
                    "nextCursor": checkpoint,
                    "hasMore": has_more,
                }
            return {
                "items": [item for _, item in page],
                "nextCursor": checkpoint,
                "hasMore": has_more,
            }

    @staticmethod
    def _token_metadata(row):
        return {
            "tokenId": row["token_id"],
            "prefix": row["prefix"],
            "scopes": json.loads(row["scopes"]),
            "createdAt": iso_time(row["created_at"]),
            "expiresAt": iso_time(row["expires_at"]),
            "revokedAt": iso_time(row["revoked_at"]) if row["revoked_at"] is not None else None,
        }

    def list_tokens(self, member):
        self.current_member(member)
        with self.control.connection() as db:
            rows = db.execute(
                "SELECT token_id,prefix,scopes,created_at,expires_at,revoked_at FROM wb_notes_tokens WHERE owner_user_id=? ORDER BY created_at,token_id",
                (member["user_id"],),
            ).fetchall()
        return {"tokens": [self._token_metadata(row) for row in rows]}

    def issue_token(self, member, body):
        fields(body, ("scopes", "expiresInDays", "expiresAt"), ("scopes",))
        scopes = body["scopes"]
        require(
            isinstance(scopes, list)
            and 1 <= len(scopes) <= 2
            and all(isinstance(s, str) and s in {"notes:read", "notes:write"} for s in scopes)
        )
        require(len(set(scopes)) == len(scopes))
        self.current_member(member, writing="notes:write" in scopes)
        require(not ("expiresInDays" in body and "expiresAt" in body))
        # The frozen Notes OpenAPI does not define token-management lifetimes.
        # Use an explicit bounded local policy: 30 days by default, at most 365.
        if "expiresAt" in body:
            expires = datetime_seconds(body["expiresAt"])
            require(self.clock() < expires <= self.clock() + 365 * 86400)
        else:
            expires = self.clock() + integer(body.get("expiresInDays", 30), 1, 365) * 86400
        token = self.control.issue_notes_pat(member["user_id"], scopes, expires_at=expires)
        prefix = token.split("_", 3)[2]
        with self.control.connection() as db:
            row = db.execute(
                "SELECT token_id,prefix,scopes,created_at,expires_at,revoked_at FROM wb_notes_tokens WHERE owner_user_id=? AND prefix=?",
                (member["user_id"], prefix),
            ).fetchone()
        self.current_member(member)
        return {"token": token, **self._token_metadata(row)}

    def revoke_token(self, member, token_id):
        self.current_member(member)
        if not self.control.revoke_notes_pat(member["user_id"], token_id):
            raise NotesError(404, "not_found")


def query_parameters(request, allowed):
    values = {}
    for key, value in request.query_params.multi_items():
        if key not in allowed or key in values:
            raise NotesError(400, "invalid_request")
        values[key] = value
    return values


def query_integer(value, default, *, minimum=1, maximum=100):
    if value is None:
        return default
    require(isinstance(value, str) and re.fullmatch(r"[0-9]+", value) is not None)
    significant = value.lstrip("0") or "0"
    require(len(significant) <= len(str(maximum)))
    return integer(int(significant), minimum, maximum)


def note_version(request):
    return query_integer(request.headers.get("x-note-version"), None, maximum=MAX_SAFE_INTEGER)
