"""Explicit v2-to-v3 transition into a new offline candidate; never promotes a service."""

import hashlib
import importlib
import json
import os
import re
import sqlite3
import stat
import subprocess
from contextlib import closing
from pathlib import Path
from time import time

from .archive_contract import ARCHIVE_MIGRATION_PENDING, ARTIFACT_DIRECTORY, require_archive_schema
from .migration import inspect, table_fingerprints
from .operations import (
    consistent_backup,
    explicit_path,
    file_sha256,
    private_directory,
    read_only_database,
)
from .restore import _validate_current_journal
from .runtime import InstanceLock

REHEARSAL_MARKER = "archive-rehearsal-source.json"
REQUIRED_CHECKS = frozenset(
    {"stableIdsAndLedger", "oldSessionsPreserved", "allOriginalFormatBytes", "readPermissions"}
)


def _digest(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()


def _private_json(path, value):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())


def _read_private_json(path):
    path = explicit_path(path, exists=True)
    if not path.is_file() or stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise ValueError("a private regular evidence file is required")
    return json.loads(path.read_text())


def _quiet_state(source, journal):
    state = inspect(source)
    with read_only_database(source / "workbench.sqlite3") as conn:
        versions = [row[0] for row in conn.execute("SELECT version FROM wb_research_meta")]
        table_names = {
            row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
        }
        extra_auth = int("wb_auth_local_credentials" in table_names)
        if versions != [2] or len(state["tables"]) != 16 + extra_auth:
            raise ValueError("only the reviewed schema2 source can migrate")
        pending = conn.execute(
            "SELECT COUNT(*) FROM wb_research_deliveries "
            "WHERE finalized=0 OR cleaned=0 OR lease_token IS NOT NULL"
        ).fetchone()[0]
        _validate_current_journal(conn, journal)
    if state["activeJobs"] or pending:
        raise ValueError("active or unreconciled execution must drain before migration")
    return {
        **state,
        "sourceTablesHash": _digest(state["tables"]),
        "deletionJournalSha256": file_sha256(journal),
    }


def _writer_pids(source):
    """Detect local SQLite writer handles before exporting any real candidate."""
    watched = {
        str(source / name)
        for name in ("workbench.sqlite3", "workbench.sqlite3-wal", "workbench.sqlite3-shm")
    }
    result = set()
    for process in Path("/proc").iterdir():
        if not process.name.isdigit():
            continue
        try:
            if process.stat().st_uid != os.getuid():
                continue
            for descriptor in (process / "fd").iterdir():
                try:
                    target = os.readlink(descriptor).removesuffix(" (deleted)")
                    if target not in watched:
                        continue
                    details = (process / "fdinfo" / descriptor.name).read_text()
                    flags = re.search(r"^flags:\s*([0-7]+)$", details, re.MULTILINE)
                    if not flags or int(flags[1], 8) & os.O_ACCMODE != os.O_RDONLY:
                        result.add(int(process.name))
                except FileNotFoundError:
                    continue
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            raise ValueError("cannot verify every current-user writer handle") from None
    return sorted(result)


def _preconditions(source, journal, state, mode, evidence, clock):
    if mode == "rehearsal":
        marker = _read_private_json(source / REHEARSAL_MARKER)
        if marker != {"testOnly": True, "purpose": "archive-schema3-rehearsal"}:
            raise ValueError("rehearsal requires a separately prepared controlled source")
        return
    if mode != "exclusive" or evidence is None:
        raise ValueError("real transition requires explicit exclusive evidence")
    receipt = _read_private_json(evidence)
    if (
        receipt.get("format") != "workbench-quiescence-v1"
        or receipt.get("sourceDirectory") != str(source)
        or receipt.get("sourceTablesHash") != state["sourceTablesHash"]
        or receipt.get("deletionJournalSha256") != file_sha256(journal)
        or receipt.get("businessWritesStopped") is not True
        or receipt.get("maintenanceWritesStopped") is not True
        or receipt.get("autoRestartPrevented") is not True
        or type(receipt.get("verifiedAt")) not in {int, float}
        or not 0 <= clock() - receipt["verifiedAt"] <= 900
    ):
        raise ValueError("current exclusive evidence is missing or stale")
    units = receipt.get("writerUnits")
    if not isinstance(units, list) or not units or len(units) > 20:
        raise ValueError("all known writer services and timers must be explicit")
    for unit in units:
        if not isinstance(unit, str) or not re.fullmatch(
            r"[A-Za-z0-9_@.-]+\.(service|timer|socket)", unit
        ):
            raise ValueError("invalid writer unit identity")
        check = subprocess.run(
            ["systemctl", "--user", "show", unit, "--property=ActiveState,MainPID,UnitFileState"],
            text=True,
            capture_output=True,
            check=False,
            timeout=10,
        )
        fields = dict(line.split("=", 1) for line in check.stdout.splitlines() if "=" in line)
        if (
            check.returncode != 0
            or fields.get("ActiveState") != "inactive"
            or fields.get("MainPID") != "0"
            or fields.get("UnitFileState") not in {"masked", "masked-runtime"}
        ):
            raise ValueError("a known writer may run or restart; real transition refused")
    if _writer_pids(source):
        raise ValueError("an existing process still has a SQLite writer open")


def _catalog_functions():
    module = importlib.import_module("research_workbench.research.catalog_migration")
    return module.stage_legacy_catalog, module.verify_legacy_catalog, module.finalize_legacy_catalog


def _copy_database(source, target):
    descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(descriptor)
    with read_only_database(source) as original, closing(sqlite3.connect(target)) as copied:
        original.backup(copied)
        if copied.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("candidate SQLite integrity failed")


def stage_archive(
    data_dir,
    target_dir,
    deletion_journal,
    *,
    source_commit,
    mode="rehearsal",
    quiescence_receipt=None,
    backup_dir=None,
    execute=False,
    clock=time,
):
    source = explicit_path(data_dir, exists=True)
    target = explicit_path(target_dir)
    journal = explicit_path(deletion_journal, exists=True)
    backup = explicit_path(backup_dir or target.with_name(target.name + ".source-backup"))
    if (
        target.exists()
        or backup.exists()
        or source == target
        or source == backup
        or target.is_relative_to(source)
        or source.is_relative_to(target)
        or backup.is_relative_to(source)
        or source.is_relative_to(backup)
        or backup.is_relative_to(target)
        or target.is_relative_to(backup)
        or not journal.is_file()
        or stat.S_IMODE(journal.stat().st_mode) & 0o077
        or not isinstance(source_commit, str)
        or not re.fullmatch("[0-9a-f]{40}", source_commit)
    ):
        raise ValueError("separate new private candidate/backup and reviewed source are required")
    state = _quiet_state(source, journal)
    _preconditions(source, journal, state, mode, quiescence_receipt, clock)
    plan = {
        "format": "workbench-archive-transition-v3",
        "operation": "archive-stage",
        "dryRun": not execute,
        "mode": mode,
        "sourceDirectory": str(source),
        "targetDirectory": str(target),
        "sourceCommit": source_commit,
        "sourceTablesHash": state["sourceTablesHash"],
        "sourceTables": state["tables"],
        "sourceDeletionJournal": str(journal),
        "deletionJournalSha256": state["deletionJournalSha256"],
        "backupDirectory": str(backup),
        "quiescenceReceipt": str(explicit_path(quiescence_receipt)) if quiescence_receipt else None,
        "promotedToLive": False,
        "sourceChanged": False,
        "sessionsIntentionallyPreserved": True,
    }
    if not execute:
        return plan
    stage_catalog, verify_catalog, _ = _catalog_functions()
    with InstanceLock(source):
        fresh = _quiet_state(source, journal)
        if any(fresh[key] != state[key] for key in ("sourceTablesHash", "deletionJournalSha256")):
            raise ValueError("source changed after review")
        _preconditions(source, journal, fresh, mode, quiescence_receipt, clock)
        saved = consistent_backup(
            source / "workbench.sqlite3",
            backup,
            role="workbench",
            source_commit=source_commit,
            execute=True,
        )
        backup_database = Path(saved["database"])
        with read_only_database(backup_database) as conn:
            if _digest(table_fingerprints(conn)) != fresh["sourceTablesHash"]:
                raise ValueError("latest consistent backup does not match the exclusive source")
        # Nothing in the candidate exists until exclusivity and latest backup are verified.
        private_directory(target)
        _private_json(target / ARCHIVE_MIGRATION_PENDING, {"sourceCommit": source_commit})
        database = target / "workbench.sqlite3"
        _copy_database(backup_database, database)
        private_directory(target / "revocations")
        copied_journal = target / "revocations/research-deletions.jsonl"
        with copied_journal.open("xb") as stream:
            stream.write(journal.read_bytes())
            stream.flush()
            os.fsync(stream.fileno())
        copied_journal.chmod(0o600)
        artifact_root = target / ARTIFACT_DIRECTORY
        stage_catalog(database, artifact_root, deletion_journal=copied_journal, now=clock())
        verified = verify_catalog(
            database, artifact_root, deletion_journal=copied_journal, now=clock()
        )
        require_archive_schema(database)
        result = {
            **plan,
            "dryRun": False,
            "backupReceipt": saved["receipt"],
            "stagedDatabaseSha256": file_sha256(database),
            "catalogVerification": verified,
            "pendingPermissionValidation": True,
            "legacyBigColumnsIntentionallyRetained": True,
        }
        _private_json(target / "archive-transition-receipt.json", result)
        if _quiet_state(source, journal)["sourceTablesHash"] != fresh["sourceTablesHash"]:
            raise ValueError("source changed unexpectedly; candidate remains pending")
        return result


def finalize_archive(data_dir, validation_receipt, *, execute=False, clock=time):
    target = explicit_path(data_dir, exists=True)
    _read_private_json(target / ARCHIVE_MIGRATION_PENDING)
    transition = _read_private_json(target / "archive-transition-receipt.json")
    evidence = _read_private_json(validation_receipt)
    database = explicit_path(target / "workbench.sqlite3", exists=True)
    journal = explicit_path(target / "revocations/research-deletions.jsonl", exists=True)
    if (
        transition.get("format") != "workbench-archive-transition-v3"
        or evidence.get("format") != "workbench-archive-validation-v3"
        or evidence.get("candidateDirectory") != str(target)
        or evidence.get("databaseSha256") != file_sha256(database)
        or evidence.get("deletionJournalSha256") != file_sha256(journal)
        or not REQUIRED_CHECKS <= evidence.get("checks", {}).keys()
        or any(evidence["checks"][key] is not True for key in REQUIRED_CHECKS)
    ):
        raise ValueError("candidate validation is incomplete or no longer matches")
    source = explicit_path(transition["sourceDirectory"], exists=True)
    original_journal = explicit_path(transition["sourceDeletionJournal"], exists=True)
    plan = {
        "operation": "archive-finalize",
        "dryRun": not execute,
        "candidateDirectory": str(target),
        "promotedToLive": False,
        "sessionsIntentionallyPreserved": True,
    }
    if not execute:
        return plan
    _, verify_catalog, finalize_catalog = _catalog_functions()
    with InstanceLock(source), InstanceLock(target) as candidate_lock:
        state = _quiet_state(source, original_journal)
        if any(
            state[key] != transition[key] for key in ("sourceTablesHash", "deletionJournalSha256")
        ):
            raise ValueError("source acquired newer facts; rebuild the candidate")
        _preconditions(
            source,
            original_journal,
            state,
            transition["mode"],
            transition.get("quiescenceReceipt"),
            clock,
        )
        if evidence["databaseSha256"] != file_sha256(database):
            raise ValueError("candidate changed after validation")
        require_archive_schema(database)
        verify_catalog(
            database,
            target / ARTIFACT_DIRECTORY,
            deletion_journal=journal,
            now=clock(),
            candidate_lock=candidate_lock,
        )
        final = finalize_catalog(
            database,
            target / ARTIFACT_DIRECTORY,
            deletion_journal=journal,
            now=clock(),
            candidate_lock=candidate_lock,
        )
        with read_only_database(database) as conn:
            if conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("final candidate integrity failed")
            if conn.execute(
                "SELECT COUNT(*) FROM wb_research_jobs WHERE report_json IS NOT NULL "
                "OR html IS NOT NULL OR pdf IS NOT NULL"
            ).fetchone()[0]:
                raise ValueError("legacy content remains; candidate stays blocked")
        result = {
            **plan,
            "dryRun": False,
            "schema": 3,
            "catalogVerification": final,
            "databaseSha256": file_sha256(database),
            "readyForReviewedStartup": True,
        }
        _private_json(target / "archive-transition-complete.json", result)
        (target / ".workbench-initialized").touch(mode=0o600, exist_ok=True)
        (target / ARCHIVE_MIGRATION_PENDING).unlink()
        return result
