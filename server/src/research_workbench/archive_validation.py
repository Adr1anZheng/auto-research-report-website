"""Offline candidate proof using original bytes and actual auth/routes on a disposable copy."""

import hashlib
import os
import re
import secrets
import shutil
import sqlite3
import tempfile
from pathlib import Path
from time import time
from uuid import uuid4

from .archive_contract import ARTIFACT_DIRECTORY, require_archive_schema
from .archive_transition import (
    _catalog_functions,
    _copy_database,
    _private_json,
    _quiet_state,
    _read_private_json,
)
from .operations import explicit_path, file_sha256, private_directory, read_only_database
from .runtime import InstanceLock


def catalog_file(root, key):
    if not isinstance(key, str) or not re.fullmatch(
        r"objects/[0-9a-f-]{36}/[0-9a-f]{64}/report\.(html|json|pdf)", key
    ):
        raise ValueError("invalid private catalog key")
    path = explicit_path(root / key, exists=True)
    metadata = path.stat()
    if not path.is_relative_to(root) or not path.is_file() or metadata.st_nlink != 1:
        raise ValueError("private report file escapes its catalog")
    return path


def _small_rows(conn, table, columns):
    return sorted(tuple(row) for row in conn.execute(f"SELECT {','.join(columns)} FROM {table}"))


def _original_state(original, candidate):
    for table in (
        "wb_auth_members",
        "wb_auth_local_credentials",
        "wb_auth_sessions",
        "wb_auth_oauth",
        "wb_auth_invitations",
        "wb_auth_notices",
        "wb_research_usage",
        "wb_research_keys",
        "wb_research_deliveries",
    ):
        columns = [row[1] for row in original.execute(f"PRAGMA table_info({table})")]
        if columns and _small_rows(original, table, columns) != _small_rows(
            candidate, table, columns
        ):
            raise ValueError("stable identity, sessions, ledger or execution facts changed")
    for table, columns in (
        (
            "wb_research_studies",
            (
                "id",
                "owner_user_id",
                "name",
                "description",
                "created_at",
                "updated_at",
                "next_number",
            ),
        ),
        (
            "wb_research_jobs",
            (
                "id",
                "owner_user_id",
                "study_id",
                "number",
                "query",
                "days",
                "fingerprint",
                "status",
                "created_at",
                "updated_at",
                "finished_at",
                "started_at",
                "retry_of",
            ),
        ),
    ):
        if _small_rows(original, table, columns) != _small_rows(candidate, table, columns):
            raise ValueError("original research identities or inputs changed before validation")
    for fact in original.execute(
        "SELECT kind,object_id,owner_user_id,study_id,deleted_at,reason FROM wb_research_tombstones"
    ):
        if (
            candidate.execute(
                "SELECT 1 FROM wb_research_tombstones WHERE kind=? AND object_id=? AND owner_user_id=? AND study_id=? AND deleted_at=? AND reason=?",
                tuple(fact),
            ).fetchone()
            is None
        ):
            raise ValueError("an original deletion fact is missing")


def _original_formats(original, candidate, root):
    original.row_factory = sqlite3.Row
    candidate.row_factory = sqlite3.Row
    count = 0
    for row in original.execute(
        "SELECT id,owner_user_id,study_id,report_json,html,pdf FROM wb_research_jobs "
        "WHERE length(report_json)>0 OR length(html)>0 OR length(pdf)>0"
    ):
        revoked = original.execute(
            "SELECT 1 FROM wb_research_tombstones WHERE (kind='study' AND object_id=?) OR (kind IN ('job','report') AND object_id=?) LIMIT 1",
            (row["study_id"], row["id"]),
        ).fetchone()
        metadata = candidate.execute(
            "SELECT owner_user_id,study_id,delete_requested_at FROM wb_research_reports WHERE report_id=?",
            (row["id"],),
        ).fetchone()
        if revoked:
            if metadata and metadata["delete_requested_at"] is None:
                raise ValueError("old deletion cannot become a readable report")
            continue
        if row["report_json"] is None or row["html"] is None:
            raise ValueError("unexported legacy blobs have incomplete formats")
        if metadata is None or (metadata["owner_user_id"], metadata["study_id"]) != (
            row["owner_user_id"],
            row["study_id"],
        ):
            raise ValueError("original report ownership is missing")
        artifacts = {
            item["format"]: item
            for item in candidate.execute(
                "SELECT format,storage_key,byte_length,sha256 FROM wb_research_artifacts WHERE report_id=?",
                (row["id"],),
            )
        }
        for fmt, column in (("html", "html"), ("json", "report_json"), ("pdf", "pdf")):
            raw = row[column]
            if raw is None:
                if fmt in artifacts:
                    raise ValueError("a missing original format was invented")
                continue
            raw = raw.encode("utf-8") if isinstance(raw, str) else raw
            item = artifacts.get(fmt)
            digest = hashlib.sha256(raw).hexdigest()
            if not item or item["byte_length"] != len(raw) or item["sha256"] != digest:
                raise ValueError("original report bytes changed during catalog export")
            path = catalog_file(root, item["storage_key"])
            if path.stat().st_size != len(raw) or file_sha256(path) != digest:
                raise ValueError("exported report bytes failed integrity")
            count += 1
    return count


def permission_probe(database, artifact_root, journal, origin, *, clock=time):
    """Actual Cookie/CSRF/current membership and research routes, only on a private test copy.

    The candidate and source never receive probe sessions or synthetic identities.
    Existing format bytes are copied temporarily; no model or engine request is made.
    """
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from .auth import (
        AuthConfig,
        AuthService,
        AuthStore,
        GitHubIdentity,
        require_admin,
        require_member,
    )
    from .auth.security import csrf_token
    from .research import ResearchConfig, ResearchService, ResearchStore

    moment = [clock()]
    with tempfile.TemporaryDirectory(
        prefix=".archive-validation-", dir=database.parent.parent
    ) as temp:
        temporary = Path(temp)
        os.chmod(temporary, 0o700)
        copied_db = temporary / "workbench.sqlite3"
        _copy_database(database, copied_db)
        copied_root = temporary / ARTIFACT_DIRECTORY
        private_directory(copied_root)
        copied_journal = temporary / "research-deletions.jsonl"
        shutil.copyfile(journal, copied_journal)
        copied_journal.chmod(0o600)
        with read_only_database(database) as source:
            source.row_factory = sqlite3.Row
            rows = source.execute(
                "SELECT report_id,format,storage_key FROM wb_research_artifacts WHERE state='ready'"
            ).fetchall()
            reports = source.execute(
                "SELECT report_id,job_id,owner_user_id,study_id,user_readable_until FROM wb_research_reports WHERE delete_requested_at IS NULL AND content_state='ready' ORDER BY finished_at DESC,report_id"
            ).fetchall()
        for row in rows:
            path = copied_root / row["storage_key"]
            folder = copied_root
            for component in path.relative_to(copied_root).parts[:-1]:
                folder = explicit_path(folder / component)
                private_directory(folder)
            shutil.copyfile(catalog_file(artifact_root, row["storage_key"]), path)
            path.chmod(0o600)
        auth_store = AuthStore(copied_db, clock=lambda: moment[0])
        auth_store.initialize()
        identities = {}
        with auth_store.transaction() as conn:
            for role, admin in (("administrator", 1), ("other-member", 0)):
                identity = GitHubIdentity(
                    4_000_000_000_000 + secrets.randbelow(1_000_000_000), "archive-proof-" + role
                )
                identifier = str(uuid4())
                conn.execute(
                    "INSERT INTO wb_auth_members(user_id,github_id,github_login,is_admin,status,daily_generation_limit,active_job_limit,created_at,last_login_at) VALUES(?,?,?,?, 'active',5,1,?,NULL)",
                    (identifier, identity.github_id, identity.github_login, admin, moment[0]),
                )
                identities[role] = (identifier, identity)
        cfg = AuthConfig(
            origin,
            "offline-candidate-proof",
            "offline-test-only",
            bootstrap_github_id=identities["administrator"][1].github_id,
            development_http=origin.startswith("http://"),
            session_absolute_seconds=365 * 86400,
            session_idle_seconds=365 * 86400,
        )
        auth = AuthService(cfg, auth_store)
        app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
        auth.install(app)
        store = ResearchStore(
            copied_db,
            member_resolver=auth_store.require_active_member,
            config=ResearchConfig(artifact_root=copied_root, deletion_journal=copied_journal),
            clock=lambda: moment[0],
        )
        app.include_router(
            ResearchService(
                store, member_dependency=require_member, admin_dependency=require_admin
            ).router
        )
        tokens = {
            role: auth_store.create_session(identity, 365 * 86400)
            for role, (_, identity) in identities.items()
        }

        def headers(role):
            if role == "anonymous":
                return {}
            token = tokens[role]
            return {
                "Cookie": cfg.cookie_prefix + "session=" + token,
                "Origin": origin,
                "X-CSRF-Token": csrf_token(token),
            }

        checked = boundary = 0
        with TestClient(app, base_url=origin) as client:
            for endpoint in ("/api/admin/research/records", "/api/admin/research/reports"):
                for role, expected in (
                    ("anonymous", 401),
                    ("other-member", 403),
                    ("administrator", 200),
                ):
                    if client.get(endpoint, headers=headers(role)).status_code != expected:
                        raise ValueError(
                            "candidate administrator directory qualification proof failed"
                        )
            # At most one online and one expired sample; byte verification above covers every report.
            chosen = []
            for expired in (False, True):
                item = next(
                    (r for r in reports if (r["user_readable_until"] <= moment[0]) == expired), None
                )
                if item is not None:
                    chosen.append(item)
            for row in chosen:
                with auth_store.connection() as conn:
                    owner = conn.execute(
                        "SELECT github_id,github_login,status FROM wb_auth_members WHERE user_id=?",
                        (row["owner_user_id"],),
                    ).fetchone()
                if owner is None:
                    raise ValueError("report has no stable member identity")
                # The proof copy may enable a disabled target only to exercise owner-time rules;
                # actual disabled-target reads are tested below and the candidate is untouched.
                with auth_store.transaction() as conn:
                    conn.execute(
                        "UPDATE wb_auth_members SET status='active' WHERE user_id=?",
                        (row["owner_user_id"],),
                    )
                tokens["owner"] = (
                    auth_store.create_session_for_user(row["owner_user_id"], 365 * 86400)
                    if owner[0] is None
                    else auth_store.create_session(GitHubIdentity(owner[0], owner[1]), 365 * 86400)
                )
                path = f"/api/research/studies/{row['study_id']}/jobs/{row['job_id']}/report."
                admin_path = f"/api/admin/research/reports/{row['report_id']}/report."
                available = {r["format"] for r in rows if r["report_id"] == row["report_id"]}
                for fmt in ("html", "json", "pdf"):
                    for method in ("GET", "HEAD"):
                        for role, expected in (
                            ("anonymous", 401),
                            ("other-member", 404),
                            ("administrator", 404),
                            (
                                "owner",
                                410
                                if row["user_readable_until"] <= moment[0]
                                else 200
                                if fmt in available
                                else 404,
                            ),
                        ):
                            response = client.request(method, path + fmt, headers=headers(role))
                            if response.status_code != expected:
                                raise ValueError(
                                    "candidate owner/anonymous/cross-member permission proof failed"
                                )
                        response = client.request(
                            method, admin_path + fmt, headers=headers("administrator")
                        )
                        if response.status_code != (200 if fmt in available else 404):
                            raise ValueError("candidate explicit administrator read proof failed")
                        for role, expected in (("anonymous", 401), ("other-member", 403)):
                            if (
                                client.request(
                                    method, admin_path + fmt, headers=headers(role)
                                ).status_code
                                != expected
                            ):
                                raise ValueError(
                                    "administrator read route accepted an unqualified role"
                                )
                if (
                    client.delete(
                        path.removesuffix("/report."), headers=headers("administrator")
                    ).status_code
                    != 404
                ):
                    raise ValueError("administrator acquired another member's delete permission")
                for method in ("PATCH", "DELETE"):
                    if (
                        client.request(
                            method,
                            f"/api/admin/research/reports/{row['report_id']}",
                            json={},
                            headers=headers("administrator"),
                        ).status_code
                        != 405
                    ):
                        raise ValueError("administrator content mutation must not exist")
                with auth_store.transaction() as conn:
                    conn.execute(
                        "UPDATE wb_auth_members SET status='disabled' WHERE user_id=?",
                        (row["owner_user_id"],),
                    )
                fmt = next(iter(available))
                if client.get(path + fmt, headers=headers("owner")).status_code not in (401, 403):
                    raise ValueError("disabled target retained ordinary access")
                if (
                    client.get(admin_path + fmt, headers=headers("administrator")).status_code
                    != 200
                ):
                    raise ValueError("disabled target incorrectly blocked a current administrator")
                with auth_store.transaction() as conn:
                    conn.execute(
                        "UPDATE wb_auth_members SET status='active' WHERE user_id=?",
                        (row["owner_user_id"],),
                    )
                if row["user_readable_until"] > moment[0]:
                    moment[0] = row["user_readable_until"] - 0.001
                    if client.get(path + fmt, headers=headers("owner")).status_code != 200:
                        raise ValueError("online report denied before its actual cutoff")
                    moment[0] = row["user_readable_until"]
                    if client.get(path + fmt, headers=headers("owner")).status_code != 410:
                        raise ValueError("exact cutoff incorrectly depends on maintenance")
                    if (
                        client.get(admin_path + fmt, headers=headers("administrator")).status_code
                        != 200
                    ):
                        raise ValueError("administrator cannot read effective cold archive")
                    moment[0] = clock()
                    boundary += 1
                checked += 1
        return {
            "sampleReports": checked,
            "exactCutoffWithoutMaintenance": boundary,
            "noReportsToProbe": not bool(reports),
            "actualCookieAndCsrf": True,
            "sourceAndCandidateSessionsUntouched": True,
            "engineOrOAuthCalls": 0,
        }


def verify_archive(data_dir, *, clock=time, output=None):
    target = explicit_path(data_dir, exists=True)
    transition = _read_private_json(target / "archive-transition-receipt.json")
    source = explicit_path(transition["sourceDirectory"], exists=True)
    journal = explicit_path(target / "revocations/research-deletions.jsonl", exists=True)
    original_journal = explicit_path(transition["sourceDeletionJournal"], exists=True)
    database = target / "workbench.sqlite3"
    _, verify_catalog, _ = _catalog_functions()
    with InstanceLock(source), InstanceLock(target) as candidate_lock:
        source_state = _quiet_state(source, original_journal)
        if any(
            source_state[key] != transition[key]
            for key in ("sourceTablesHash", "deletionJournalSha256")
        ):
            raise ValueError("source acquired newer facts before candidate verification")
        require_archive_schema(database, website=True)
        verify_catalog(
            database,
            target / ARTIFACT_DIRECTORY,
            deletion_journal=journal,
            now=clock(),
            candidate_lock=candidate_lock,
        )
        with (
            read_only_database(source / "workbench.sqlite3") as old,
            read_only_database(database) as new,
        ):
            _original_state(old, new)
            formats = _original_formats(old, new, target / ARTIFACT_DIRECTORY)
        before = file_sha256(database)
        proof = permission_probe(
            database,
            target / ARTIFACT_DIRECTORY,
            journal,
            source_state["origin"],
            clock=clock,
        )
        if before != file_sha256(database):
            raise ValueError("permission verification modified the candidate")
        result = {
            "format": "workbench-archive-validation-v3",
            "candidateDirectory": str(target),
            "databaseSha256": before,
            "deletionJournalSha256": file_sha256(journal),
            "checks": {
                "stableIdsAndLedger": True,
                "oldSessionsPreserved": True,
                "allOriginalFormatBytes": True,
                "readPermissions": True,
            },
            "originalFormatsVerified": formats,
            "permissionProof": proof,
        }
        _private_json(explicit_path(output or target / "archive-validation.json"), result)
        return result
