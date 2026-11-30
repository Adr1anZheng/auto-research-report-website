"""Offline candidate-only catalog export. Normal service startup never invokes this."""

import fcntl
import hashlib
import json
import math
import os
import re
import sqlite3
import stat
from contextlib import closing, contextmanager, nullcontext
from pathlib import Path
from time import time
from uuid import uuid4

from ..archive_contract import ARCHIVE_MIGRATION_PENDING, ARCHIVE_SCHEMA_VERSION
from ..runtime import InstanceLock
from .common import _json
from .config import ResearchConfig
from .files import ReportFiles, content_metadata
from .publication import install_catalog
from .schema import CATALOG_SCHEMA, DELIVERY_SCHEMA, JOB_FIELDS, SCHEMA
from .storage import ResearchStore

LEGACY_PAYLOADS = {"json": "report_json", "html": "html", "pdf": "pdf"}
MIMES = {"json": "application/json", "html": "text/html; charset=utf-8", "pdf": "application/pdf"}
MUTABLE_JOB_FIELDS = {
    "report_id",
    "report_expires_at",
    "report_version",
    "synthesis_status",
    "review_status",
}


def _validate_legacy_payloads(conn, exported=None):
    """Every surviving nonempty legacy payload must have a complete export path."""
    for row in conn.execute(
        "SELECT id,status,report_json IS NOT NULL,html IS NOT NULL,study_id FROM wb_research_jobs "
        "WHERE length(report_json)>0 OR length(html)>0 OR length(pdf)>0"
    ):
        if exported is not None:
            if row[0] not in exported:
                raise ValueError("unexported legacy blobs remain; refusing to clear payloads")
        elif not conn.execute(
            "SELECT 1 FROM wb_research_tombstones WHERE (kind='study' AND object_id=?) "
            "OR (kind IN ('job','report') AND object_id=?)",
            (row[4], row[0]),
        ).fetchone() and (row[1] != "complete" or not row[2] or not row[3]):
            raise ValueError(
                "unexported legacy blobs have no complete report; explicit recovery required"
            )


def _path(value):
    path = Path(value)
    if not path.is_absolute() or path == Path(path.anchor) or ".." in path.parts:
        raise ValueError("explicit private candidate paths required")
    if any(item.is_symlink() for item in (path, *path.parents)):
        raise ValueError("candidate paths cannot contain links")
    return path


@contextmanager
def _candidate(database_path, artifact_root, deletion_journal, candidate_lock=None):
    database, root, journal = map(_path, (database_path, artifact_root, deletion_journal))
    if root.parent != database.parent or not journal.is_relative_to(database.parent):
        raise ValueError("candidate files and copied journal must stay in the isolated candidate")
    for item in (database, journal):
        info = item.stat()
        if (
            not stat.S_ISREG(info.st_mode)
            or info.st_nlink != 1
            or stat.S_IMODE(info.st_mode) & 0o077
        ):
            raise ValueError("candidate database and journal must be private regular files")
    if stat.S_IMODE(database.parent.stat().st_mode) & 0o077:
        raise ValueError("candidate directory must be private")
    lock_path = database.parent / ".instance.lock"
    if lock_path.is_symlink():
        raise ValueError("candidate lock must not be a symbolic link")
    if lock_path.exists():
        info = lock_path.stat()
        if (
            not stat.S_ISREG(info.st_mode)
            or info.st_nlink != 1
            or stat.S_IMODE(info.st_mode) & 0o077
        ):
            raise ValueError("candidate lock must be private and regular")
    if candidate_lock is not None:
        if (
            not isinstance(candidate_lock, InstanceLock)
            or candidate_lock.directory != database.parent
            or candidate_lock.stream is None
            or candidate_lock.stream.closed
        ):
            raise ValueError("an actual held candidate InstanceLock is required")
        held = os.fstat(candidate_lock.stream.fileno())
        current = lock_path.stat()
        if (held.st_dev, held.st_ino) != (current.st_dev, current.st_ino):
            raise ValueError("candidate lock handle does not match the directory")
        fcntl.flock(candidate_lock.stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        manager = nullcontext(candidate_lock)
    else:
        manager = InstanceLock(database.parent)
    with manager:
        with closing(sqlite3.connect(database)) as conn:
            conn.row_factory = sqlite3.Row
            versions = [r[0] for r in conn.execute("SELECT version FROM wb_research_meta")]
            if (
                versions not in ([1], [2], [3])
                or conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
            ):
                raise ValueError("unsupported candidate database")
            if conn.execute(
                "SELECT 1 FROM wb_research_jobs WHERE status IN ('queued','running') LIMIT 1"
            ).fetchone():
                raise ValueError("candidate has in-flight work; explicit handoff required")
            if conn.execute(
                "SELECT 1 FROM wb_research_jobs j LEFT JOIN wb_research_studies s ON s.id=j.study_id WHERE s.id IS NULL OR j.owner_user_id!=s.owner_user_id LIMIT 1"
            ).fetchone():
                raise ValueError("candidate ownership mismatch")
            _validate_legacy_payloads(conn)
        yield database, root, journal


def _save(path, value):
    # Marker contains only safe inventory hashes/counts/IDs, never private questions or bytes.
    temporary = path.with_name(path.name + "." + uuid4().hex + ".tmp")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(descriptor, "w") as stream:
            stream.write(_json(value))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if temporary.exists():
            temporary.unlink()


def _load_pending(marker, database, *, adopt=False):
    if (
        marker.is_symlink()
        or marker.stat().st_nlink != 1
        or stat.S_IMODE(marker.stat().st_mode) & 0o077
    ):
        raise ValueError("pending marker must be private and regular")
    outer = json.loads(marker.read_text())
    if not isinstance(outer, dict):
        raise ValueError("invalid pending marker")
    receipt = outer.get("researchCatalog", outer)
    if (
        isinstance(receipt, dict)
        and receipt.get("format") == "archive-candidate-v3"
        and receipt.get("database") == database.name
    ):
        return receipt
    if (
        adopt
        and isinstance(outer.get("sourceCommit"), str)
        and re.fullmatch("[0-9a-f]{40}", outer["sourceCommit"])
        and "researchCatalog" not in outer
    ):
        return dict(
            format="archive-candidate-v3", database=database.name, phase="preparing", reports={}
        )
    raise ValueError("conflicting pending candidate")


def _save_pending(marker, receipt):
    if marker.exists():
        outer = json.loads(marker.read_text())
        if isinstance(outer, dict) and outer.get("format") != "archive-candidate-v3":
            _save(marker, {**outer, "researchCatalog": receipt})
            return
    _save(marker, receipt)


def _inventory(conn):
    """Stable safe fingerprints of every unaffected table, including auth/session/ledger."""
    result = {}
    excluded = {
        "wb_research_meta",
        "wb_research_jobs",
        "wb_research_reports",
        "wb_research_artifacts",
        "wb_artifact_operations",
        "wb_research_audit",
        "wb_auth_audit",
    }
    for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
        if name in excluded or name.startswith("sqlite_"):
            continue
        if not name.replace("_", "").isalnum():
            raise ValueError("unexpected candidate table")
        fingerprints = []
        columns = [
            r[1]
            for r in conn.execute('PRAGMA table_info("' + name + '")')
            if not (name == "wb_auth_sessions" and r[1] == "last_seen_at")
        ]
        for row in conn.execute("SELECT " + ",".join(columns) + ' FROM "' + name + '"'):
            values = [
                {"sha256": hashlib.sha256(v).hexdigest(), "bytes": len(v)}
                if isinstance(v, bytes)
                else v
                for v in row
            ]
            fingerprints.append(hashlib.sha256(_json(values).encode()).hexdigest())
        result[name] = dict(
            rows=len(fingerprints),
            sha256=hashlib.sha256("".join(sorted(fingerprints)).encode()).hexdigest(),
        )
    fields = [f for f in JOB_FIELDS if f not in MUTABLE_JOB_FIELDS]
    rows = conn.execute("SELECT " + ",".join(fields) + " FROM wb_research_jobs ORDER BY id")
    hashes = [hashlib.sha256(_json(list(r)).encode()).hexdigest() for r in rows]
    result["jobsStable"] = dict(
        rows=len(hashes), sha256=hashlib.sha256("".join(hashes).encode()).hexdigest()
    )
    return result


def _store(database, root, journal, now):
    return ResearchStore(
        database,
        config=ResearchConfig(artifact_root=root, deletion_journal=journal),
        clock=lambda: now,
    )


def stage_legacy_catalog(
    database_path, artifact_root, *, deletion_journal, now=None, candidate_lock=None
):
    now = time() if now is None else now
    if type(now) not in (int, float) or not math.isfinite(now):
        raise ValueError("invalid candidate clock")
    with _candidate(database_path, artifact_root, deletion_journal, candidate_lock) as (
        database,
        root,
        journal,
    ):
        marker = database.parent / ARCHIVE_MIGRATION_PENDING
        if marker.exists():
            receipt = _load_pending(marker, database, adopt=True)
            if receipt.get("phase") in {"staged", "finalizing", "finalized"}:
                return _verify(database, root, journal, receipt, now)
        else:
            receipt = dict(
                format="archive-candidate-v3", database=database.name, phase="preparing", reports={}
            )
        _save_pending(marker, receipt)
        with closing(sqlite3.connect(database)) as conn:
            conn.execute("PRAGMA foreign_keys=ON")
            columns = {r[1] for r in conn.execute("PRAGMA table_info(wb_research_jobs)")}
            if "report_id" not in columns:
                conn.execute("ALTER TABLE wb_research_jobs ADD COLUMN report_id TEXT")
            if "study_name_snapshot" not in columns:
                conn.execute(
                    "ALTER TABLE wb_research_jobs ADD COLUMN study_name_snapshot TEXT NOT NULL DEFAULT ''"
                )
            audit = {r[1] for r in conn.execute("PRAGMA table_info(wb_research_audit)")}
            for column in ("actor_kind", "target_user_id", "artifact_format"):
                if column not in audit:
                    conn.execute("ALTER TABLE wb_research_audit ADD COLUMN " + column + " TEXT")
            catalog_exists = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='wb_research_reports'"
            ).fetchone()
            if catalog_exists:
                report_columns = {
                    r[1] for r in conn.execute("PRAGMA table_info(wb_research_reports)")
                }
                if "coverage_json" not in report_columns:
                    conn.execute(
                        "ALTER TABLE wb_research_reports ADD COLUMN coverage_json TEXT NOT NULL DEFAULT '{}'"
                    )
            conn.executescript(SCHEMA + DELIVERY_SCHEMA + CATALOG_SCHEMA)
            conn.execute("UPDATE wb_research_meta SET version=?", (ARCHIVE_SCHEMA_VERSION,))
            conn.commit()
        store = _store(
            database, root, journal, now
        )  # Replays the latest copied facts before any content publication.
        with store._connection() as conn:
            receipt["protected"] = _inventory(conn)
            ids = [
                r[0]
                for r in conn.execute(
                    "SELECT id FROM wb_research_jobs WHERE status='complete' AND report_json IS NOT NULL AND html IS NOT NULL ORDER BY id"
                )
            ]
        for identity in ids:
            with store._connection() as conn:
                row = conn.execute(
                    "SELECT * FROM wb_research_jobs WHERE id=?", (identity,)
                ).fetchone()
                if store._revoked(conn, identity, row["study_id"]):
                    continue
                job = dict(row)
                study_name = conn.execute(
                    "SELECT name FROM wb_research_studies WHERE id=? AND owner_user_id=?",
                    (job["study_id"], job["owner_user_id"]),
                ).fetchone()[0]
                delivery = conn.execute(
                    "SELECT generation_config FROM wb_research_deliveries WHERE job_id=?",
                    (identity,),
                ).fetchone()
            if job["finished_at"] is None:
                raise ValueError("legacy report has no actual completion time")
            data = {
                fmt: (
                    job[column].encode("utf-8")
                    if isinstance(job[column], str)
                    else bytes(job[column])
                )
                for fmt, column in LEGACY_PAYLOADS.items()
                if job[column] is not None
            }
            manifest = {
                fmt: dict(
                    bytes=len(raw),
                    sha256=hashlib.sha256(raw).hexdigest(),
                    version=1,
                    contentType=MIMES[fmt],
                )
                for fmt, raw in data.items()
            }
            import io

            metadata = content_metadata(io.BytesIO(data["json"]))
            if (
                job["report_version"] is not None
                and job["report_version"] != metadata["report_version"]
            ):
                raise ValueError("legacy report version mismatch")
            with store._connection(write=True) as conn:
                op = dict(
                    store._operation(
                        conn,
                        "publish",
                        identity,
                        job["owner_user_id"],
                        job["study_id"],
                        manifest=manifest,
                        execution_id=identity if delivery else None,
                    )
                )

            def commit(refs, meta):
                with store._connection(write=True) as conn:
                    if store._revoked(conn, identity, job["study_id"]):
                        raise ValueError("candidate revoked during export")
                    install_catalog(
                        conn,
                        job,
                        study_name=study_name,
                        generation_config=delivery[0] if delivery else "legacy-preserved",
                        finished=job["finished_at"],
                        now=now,
                        metadata=meta,
                        references=refs,
                    )
                    # Stage never clears legacy bytes. The explicit finalizer does that after verification.
                    conn.execute(
                        "UPDATE wb_research_jobs SET updated_at=?,finished_at=?,report_json=?,html=?,pdf=? WHERE id=?",
                        (
                            job["updated_at"],
                            job["finished_at"],
                            job["report_json"],
                            job["html"],
                            job["pdf"],
                            identity,
                        ),
                    )
                    conn.execute(
                        "UPDATE wb_artifact_operations SET state='complete',report_version=?,manifest_json='{}',updated_at=? WHERE operation_id=?",
                        (meta["report_version"], now, op["operation_id"]),
                    )

            store.files.publish(
                identity,
                op["operation_id"],
                manifest,
                lambda fmt: iter((data[fmt],)),
                cancelled=lambda: False,
                verified=lambda version: None,
                commit=commit,
                known_version=metadata["report_version"],
            )
            receipt["reports"][identity] = dict(
                owner=job["owner_user_id"],
                study=job["study_id"],
                number=job["number"],
                finished=job["finished_at"],
                version=metadata["report_version"],
                manifest=manifest,
            )
            _save_pending(marker, receipt)
        receipt["journalSha256"] = hashlib.sha256(journal.read_bytes()).hexdigest()
        receipt["phase"] = "staged"
        _save_pending(marker, receipt)
        return _verify(database, root, journal, receipt, now)


def _verify(database, root, journal, receipt, now):
    if receipt.get("journalSha256") != hashlib.sha256(journal.read_bytes()).hexdigest():
        raise ValueError("latest candidate deletion facts changed; revalidate the candidate")
    files = ReportFiles(root)
    with closing(sqlite3.connect(database)) as conn:
        conn.row_factory = sqlite3.Row
        if (
            conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
            or conn.execute("PRAGMA foreign_key_check").fetchone()
        ):
            raise ValueError("candidate integrity failed")
        if _inventory(conn) != receipt["protected"]:
            raise ValueError("candidate stable records changed")
        _validate_legacy_payloads(conn, receipt["reports"])
        count = 0
        total = 0
        for identity, expected in receipt["reports"].items():
            report = conn.execute(
                "SELECT * FROM wb_research_reports WHERE report_id=?", (identity,)
            ).fetchone()
            if report is None or (
                report["owner_user_id"],
                report["study_id"],
                report["job_number"],
                report["finished_at"],
                report["report_version"],
                report["user_readable_until"],
            ) != (
                expected["owner"],
                expected["study"],
                expected["number"],
                expected["finished"],
                expected["version"],
                expected["finished"] + 30 * 86400,
            ):
                raise ValueError("candidate report mapping changed")
            rows = conn.execute(
                "SELECT * FROM wb_research_artifacts WHERE report_id=?", (identity,)
            ).fetchall()
            if {r["format"] for r in rows} != set(expected["manifest"]):
                raise ValueError("candidate formats changed")
            job = conn.execute(
                "SELECT report_json,html,pdf FROM wb_research_jobs WHERE id=?", (identity,)
            ).fetchone()
            for artifact in rows:
                fmt = artifact["format"]
                meta = expected["manifest"][fmt]
                if (
                    artifact["storage_key"] != files.key(identity, expected["version"], fmt)
                    or artifact["byte_length"] != meta["bytes"]
                    or artifact["sha256"] != meta["sha256"]
                ):
                    raise ValueError("candidate file manifest changed")
                with files.open(
                    artifact["storage_key"], meta, report_id=identity, fmt=fmt, strict=True
                ):
                    pass
                old = job[LEGACY_PAYLOADS[fmt]] if job else None
                if old is None and receipt["phase"] not in {"finalizing", "finalized"}:
                    raise ValueError("legacy bytes cleared before explicit finalization")
                if old is not None:
                    raw = old.encode() if isinstance(old, str) else bytes(old)
                    if (
                        len(raw) != meta["bytes"]
                        or hashlib.sha256(raw).hexdigest() != meta["sha256"]
                    ):
                        raise ValueError("legacy bytes changed")
                count += 1
                total += meta["bytes"]
        if conn.execute(
            "SELECT COUNT(*) FROM wb_research_reports WHERE delete_requested_at IS NULL"
        ).fetchone()[0] != len(receipt["reports"]):
            raise ValueError("unexpected candidate report")
    return dict(
        schemaVersion=3,
        reports=len(receipt["reports"]),
        artifacts=count,
        artifactBytes=total,
        phase=receipt["phase"],
        protectedInventorySha256=hashlib.sha256(_json(receipt["protected"]).encode()).hexdigest(),
        reportInventorySha256=hashlib.sha256(_json(receipt["reports"]).encode()).hexdigest(),
        sourceChanged=False,
    )


def verify_legacy_catalog(
    database_path, artifact_root, *, deletion_journal, now=None, candidate_lock=None
):
    with _candidate(database_path, artifact_root, deletion_journal, candidate_lock) as (
        database,
        root,
        journal,
    ):
        receipt = _load_pending(database.parent / ARCHIVE_MIGRATION_PENDING, database)
        return _verify(database, root, journal, receipt, time() if now is None else now)


def finalize_legacy_catalog(
    database_path, artifact_root, *, deletion_journal, now=None, candidate_lock=None
):
    with _candidate(database_path, artifact_root, deletion_journal, candidate_lock) as (
        database,
        root,
        journal,
    ):
        marker = database.parent / ARCHIVE_MIGRATION_PENDING
        receipt = _load_pending(marker, database)
        when = time() if now is None else now
        _verify(database, root, journal, receipt, when)
        receipt["phase"] = "finalizing"
        _save_pending(marker, receipt)
        with closing(sqlite3.connect(database)) as conn:
            identities = list(receipt["reports"])
            for offset in range(0, len(identities), 500):
                batch = identities[offset : offset + 500]
                conn.execute(
                    "UPDATE wb_research_jobs SET report_json=NULL,html=NULL,pdf=NULL "
                    "WHERE id IN (SELECT job_id FROM wb_research_reports WHERE job_id IN ("
                    + ",".join("?" for _ in batch)
                    + "))",
                    batch,
                )
            conn.commit()
        receipt["phase"] = "finalized"
        _save_pending(marker, receipt)
        return _verify(database, root, journal, receipt, when)
