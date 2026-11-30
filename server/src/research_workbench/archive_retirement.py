"""Explicit, resumable rotation of an old private backup after a verified replacement."""

import os
import re
import shutil

from .archive_backup import BACKUP_RECEIPT, _manifest, _verified_backup
from .archive_contract import artifact_operation_lock, require_archive_schema
from .archive_transition import _private_json, _read_private_json
from .archive_validation import catalog_file
from .operations import explicit_path, file_sha256, private_directory, read_only_database
from .restore import _validate_current_journal
from .runtime import InstanceLock


def _save(path, value):
    temporary = path.with_name(path.name + ".writing")
    temporary.unlink(missing_ok=True)
    _private_json(temporary, value)
    os.replace(temporary, path)


def retire_archive_backup(
    receipt_file, replacement_receipt, current_db, deletion_journal, *, execute=False
):
    """Never discards the only copy of an undeleted archive; never edits the website.

    Both backups must be direct children of the same explicit private inventory.
    A durable external operation record survives interrupted directory removal.
    A stale replacement or unknown missing report refuses before retirement.
    """
    old_receipt = explicit_path(receipt_file)
    old = old_receipt.parent
    replacement_path, replacement, _, replacement_root = _verified_backup(replacement_receipt)
    current = explicit_path(current_db, exists=True)
    journal = explicit_path(deletion_journal, exists=True)
    source = current.parent
    inventory = old.parent
    private_directory(inventory)
    if (
        old_receipt.name != BACKUP_RECEIPT
        or not re.fullmatch(r"archive-[0-9a-f]{32}", old.name)
        or replacement_path.parent.parent != inventory
        or old == replacement_path.parent
        or source.is_relative_to(inventory)
        or inventory.is_relative_to(source)
    ):
        raise ValueError("separate current website and two private inventoried backups required")
    record_path = inventory / (old.name + ".retirement.json")
    require_archive_schema(current, website=True)
    with InstanceLock(source), artifact_operation_lock(replacement_root):
        with read_only_database(current) as conn:
            _validate_current_journal(conn, journal)
            if conn.execute("SELECT value FROM wb_runtime_meta WHERE key='origin'").fetchone() != (
                replacement["origin"],
            ):
                raise ValueError("replacement belongs to another website")
            current_entries = _manifest(conn)
            if current_entries != replacement["artifacts"]:
                raise ValueError("replacement must cover every current undeleted format")
            if record_path.exists():
                record = _read_private_json(record_path)
                if record.get("format") != "workbench-backup-retirement-v1" or record.get(
                    "oldDirectory"
                ) != str(old):
                    raise ValueError("retirement record belongs to another directory")
                identities = record.get("reports", [])
                formats = record.get("artifacts")
                if record.get("state") != "complete" and formats is None:
                    raise ValueError(
                        "retirement record lacks per-format coverage; revalidate the old backup"
                    )
            else:
                _, previous, old_database, _ = _verified_backup(old_receipt)
                if previous["origin"] != replacement["origin"]:
                    raise ValueError("old backup belongs to another website")
                with read_only_database(old_database) as original:
                    identities = [
                        dict(reportId=row[0], owner=row[1], study=row[2])
                        for row in original.execute(
                            "SELECT report_id,owner_user_id,study_id FROM wb_research_reports WHERE delete_requested_at IS NULL"
                        )
                    ]
                record = dict(
                    format="workbench-backup-retirement-v1",
                    oldDirectory=str(old),
                    reports=identities,
                    artifacts=previous["artifacts"],
                )
                formats = previous["artifacts"]
            covered = {(e["reportId"], e["format"], e["sha256"]) for e in replacement["artifacts"]}
            deleted = set()
            for identity in identities:
                if (
                    conn.execute(
                        "SELECT 1 FROM wb_research_tombstones WHERE owner_user_id=? AND "
                        "reason='deleted' AND ((kind='study' AND object_id=?) OR (kind IN ('job','report') AND object_id=?)) LIMIT 1",
                        (identity["owner"], identity["study"], identity["reportId"]),
                    ).fetchone()
                    is not None
                ):
                    deleted.add(identity["reportId"])
            for entry in formats or []:
                if (
                    entry["reportId"] not in deleted
                    and (entry["reportId"], entry["format"], entry["sha256"]) not in covered
                ):
                    raise ValueError(
                        "replacement lacks exact (reportId, format, sha256) coverage for "
                        f"{entry['reportId']} {entry['format']}; old format is not authoritatively deleted"
                    )
        for entry in replacement["artifacts"]:
            path = catalog_file(replacement_root, entry["key"])
            if path.stat().st_size != entry["bytes"] or file_sha256(path) != entry["sha256"]:
                raise ValueError("replacement format is missing or corrupt")
        plan = dict(
            operation="retire-archive-backup",
            dryRun=not execute,
            oldDirectory=str(old),
            replacementReceipt=str(replacement_path),
            latestDeletionJournalSha256=file_sha256(journal),
            sourceChanged=False,
        )
        if not execute:
            return plan
        record.update(
            replacementReceipt=str(replacement_path),
            replacementReceiptSha256=file_sha256(replacement_path),
            latestDeletionJournalSha256=plan["latestDeletionJournalSha256"],
            state="pending",
        )
        _save(record_path, record)
        if old.exists():
            # Refuse links/special files before removing this exact inventoried directory.
            for path in (old, *old.rglob("*")):
                if (
                    path.is_symlink()
                    or not (path.is_dir() or path.is_file())
                    or path.is_file()
                    and path.stat().st_nlink != 1
                ):
                    raise ValueError("backup retirement refuses links and special files")
            _save(old / "backup-pending.json", {"retiring": True})
            shutil.rmtree(old)
        record["state"] = "complete"
        # Retain only minimal inventory facts after physical cleanup.
        record.pop("reports", None)
        record.pop("artifacts", None)
        _save(record_path, record)
        return {**plan, "dryRun": False, "state": "complete", "retirementReceipt": str(record_path)}
