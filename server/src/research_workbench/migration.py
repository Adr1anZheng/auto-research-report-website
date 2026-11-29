"""Reviewable, default-dry-run program transition; never stops or replaces a service."""

import argparse
import hashlib
import json
import os
import re
import sqlite3
import stat
from contextlib import closing

from .operations import (
    explicit_path,
    file_sha256,
    private_directory,
    read_only_database,
    schema_role,
)
from .restore import _validate_current_journal
from .runtime import InstanceLock


def _quote(name):
    return '"' + name.replace('"', '""') + '"'


def table_fingerprints(connection):
    tables = [
        row[0]
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
        )
        if not row[0].startswith("sqlite_")
    ]
    result = {}
    for name in tables:
        cursor = connection.execute("SELECT * FROM " + _quote(name))
        columns = [item[0] for item in cursor.description]
        fingerprints = []
        for row in cursor:
            values = [
                {"blobBytes": len(v), "blobSha256": hashlib.sha256(v).hexdigest()}
                if isinstance(v, bytes)
                else v
                for v in row
            ]
            fingerprints.append(
                hashlib.sha256(
                    json.dumps(
                        values,
                        ensure_ascii=False,
                        sort_keys=True,
                        separators=(",", ":"),
                        allow_nan=False,
                    ).encode()
                ).hexdigest()
            )
        result[name] = {
            "rows": len(fingerprints),
            "columns": columns,
            "sha256": hashlib.sha256("\n".join(sorted(fingerprints)).encode()).hexdigest(),
        }
    return result


def inspect(data_dir):
    directory = explicit_path(data_dir, exists=True)
    database = explicit_path(directory / "workbench.sqlite3", exists=True)
    with read_only_database(database) as connection:
        connection.execute("BEGIN")
        if (
            schema_role(connection) != "workbench"
            or connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
        ):
            raise ValueError("only intact account-owned workbench data can migrate")
        active = connection.execute(
            "SELECT count(*) FROM wb_research_jobs WHERE status IN ('queued','running')"
        ).fetchone()[0]
        origin = connection.execute(
            "SELECT value FROM wb_runtime_meta WHERE key='origin'"
        ).fetchone()
        if origin is None:
            raise ValueError("original fixed origin is required")
        tables = table_fingerprints(connection)
    return {
        "format": "website-transition-v1",
        "operation": "inspect",
        "dryRun": True,
        "sourceChanged": False,
        "dataDirectory": str(directory),
        "origin": origin[0],
        "activeJobs": active,
        "requiresDrain": active != 0,
        "requiresExclusiveLock": True,
        "tables": tables,
        "preserveOriginalOriginCookieAndIds": True,
        "noAnonymousAdoption": True,
    }


def stage(data_dir, target_dir, deletion_journal, *, source_commit, execute=False):
    source = explicit_path(data_dir, exists=True)
    target = explicit_path(target_dir)
    journal = explicit_path(deletion_journal, exists=True)
    if target.exists() or target.is_relative_to(source) or source.is_relative_to(target):
        raise ValueError("new separate staging directory required")
    if (
        not journal.is_file()
        or stat.S_IMODE(journal.stat().st_mode) & 0o077
        or not isinstance(source_commit, str)
        or not re.fullmatch("[0-9a-f]{40}", source_commit)
    ):
        raise ValueError("latest deletion journal and exact source commit required")
    plan = inspect(source)
    if "wb_research_reports" in plan["tables"]:
        raise ValueError("file-backed catalogs require archive transition and complete file backup")
    if plan["requiresDrain"]:
        raise ValueError("in-flight work must drain or be explicitly reconciled first")
    plan = {
        **plan,
        "operation": "stage",
        "dryRun": not execute,
        "targetDirectory": str(target),
        "sourceCommit": source_commit,
        "promotedToLive": False,
        "sessionsIntentionallyPreserved": True,
    }
    if not execute:
        return plan
    os.umask(0o077)
    with InstanceLock(source):
        if inspect(source)["requiresDrain"]:
            raise ValueError("in-flight work appeared; transition refused")
        with read_only_database(source / "workbench.sqlite3") as current:
            _validate_current_journal(current, journal)
        private_directory(target)
        database = target / "workbench.sqlite3"
        fd = os.open(database, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.close(fd)
        with (
            read_only_database(source / "workbench.sqlite3") as original,
            closing(sqlite3.connect(database)) as staged,
        ):
            original.backup(staged)
            if staged.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("staged SQLite integrity failed")
        private_directory(target / "revocations")
        destination = target / "revocations/research-deletions.jsonl"
        with destination.open("xb") as stream:
            stream.write(journal.read_bytes())
            stream.flush()
            os.fsync(stream.fileno())
        (target / ".workbench-initialized").touch(mode=0o600, exist_ok=False)
        staged_plan = inspect(target)
        if staged_plan["tables"] != plan["tables"]:
            raise ValueError("staged rows changed unexpectedly")
        result = {
            **plan,
            "databaseSha256": file_sha256(database),
            "journalSha256": file_sha256(destination),
            "allExistingTableRowsPreserved": True,
            "readyForIsolatedVerification": True,
        }
        with (target / "transition-receipt.json").open("x") as stream:
            json.dump(result, stream, indent=2)
            stream.write("\n")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "operation",
        choices=[
            "inspect",
            "stage",
            "archive-inspect",
            "archive-stage",
            "archive-verify",
            "archive-finalize",
        ],
    )
    parser.add_argument("--data-dir", required=True, type=str)
    parser.add_argument("--target-dir")
    parser.add_argument("--deletion-journal")
    parser.add_argument("--source-commit")
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--mode", choices=["rehearsal", "exclusive"], default="rehearsal")
    parser.add_argument("--quiescence-receipt")
    parser.add_argument("--backup-dir")
    parser.add_argument("--validation-receipt")
    args = parser.parse_args()
    try:
        if args.operation == "inspect":
            result = inspect(args.data_dir)
        elif args.operation == "archive-inspect":
            from .archive_transition import _quiet_state

            result = _quiet_state(
                explicit_path(args.data_dir, exists=True),
                explicit_path(args.deletion_journal, exists=True),
            )
        elif args.operation == "archive-stage":
            from .archive_transition import stage_archive

            result = stage_archive(
                args.data_dir,
                args.target_dir,
                args.deletion_journal,
                source_commit=args.source_commit,
                mode=args.mode,
                quiescence_receipt=args.quiescence_receipt,
                backup_dir=args.backup_dir,
                execute=args.execute,
            )
        elif args.operation == "archive-verify":
            from .archive_validation import verify_archive

            if not args.execute:
                raise ValueError("offline permission proof requires explicit --execute")
            result = verify_archive(args.data_dir, output=args.validation_receipt)
        elif args.operation == "archive-finalize":
            from .archive_transition import finalize_archive

            result = finalize_archive(args.data_dir, args.validation_receipt, execute=args.execute)
        else:
            result = stage(
                args.data_dir,
                args.target_dir,
                args.deletion_journal,
                source_commit=args.source_commit,
                execute=args.execute,
            )
    except (ValueError, TypeError, OSError, RuntimeError, sqlite3.Error, ImportError):
        parser.exit(
            2, "Transition refused; verify explicit paths, lock, drained work and current facts.\n"
        )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
