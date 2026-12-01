"""Shared v3 archive boundary. Research alone owns schema and report file operations."""

import os
import sqlite3
import stat
from contextlib import closing, contextmanager
from pathlib import Path

ARCHIVE_SCHEMA_VERSION = 3
ONLINE_REPORT_DAYS = 30
ONLINE_REPORT_SECONDS = ONLINE_REPORT_DAYS * 86400
ARCHIVE_POLICY_VERSION = "report-online-30d-v1"
ARTIFACT_DIRECTORY = "report-artifacts"
ARTIFACT_LOCK = ".artifact-operations.lock"
ARCHIVE_MIGRATION_PENDING = "archive-migration-pending.json"
RECOVERY_GENERATION_BLOCK = "recovery-block-generations.json"
CATALOG_TABLES = frozenset(
    {"wb_research_reports", "wb_research_artifacts", "wb_artifact_operations"}
)
EXPECTED_WEBSITE_TABLES = CATALOG_TABLES | frozenset(
    {
        "wb_runtime_meta",
        "wb_auth_schema",
        "wb_auth_members",
        "wb_auth_sessions",
        "wb_auth_oauth",
        "wb_auth_invitations",
        "wb_auth_notices",
        "wb_auth_audit",
        "wb_auth_local_credentials",
        "wb_research_meta",
        "wb_research_studies",
        "wb_research_jobs",
        "wb_research_keys",
        "wb_research_usage",
        "wb_research_tombstones",
        "wb_research_audit",
        "wb_research_deliveries",
    }
)
OPTIONAL_PRE_LOCAL_AUTH_TABLES = frozenset({"wb_auth_local_credentials"})
OWNER_ARCHIVES = "/api/research/archives"
ADMIN_RECORDS = "/api/admin/research/records"
ADMIN_REPORTS = "/api/admin/research/reports"
MAX_QUALITY_BYTES = 16 * 1024
MAX_QUALITY_ISSUES = 8
MAX_QUALITY_ISSUE_CHARS = 512


class ArchiveMigrationRequired(ValueError):
    """An existing database cannot be silently upgraded by a service."""


def _absolute_without_symlinks(value):
    path = Path(value)
    if not path.is_absolute() or path == Path(path.anchor) or ".." in path.parts:
        raise ValueError("an explicit dedicated absolute path is required")
    for item in (path, *path.parents):
        if item.is_symlink():
            raise ValueError("private archive paths must not contain symbolic links")
    return path


def require_archive_schema(database, *, website=False):
    """Read-only gate, before auth/bootstrap/WAL writes; no adoption or migration."""
    path = _absolute_without_symlinks(database)
    if not path.exists():
        return None
    if not path.is_file():
        raise ArchiveMigrationRequired("the website database must be a regular file")
    verify_v4 = False
    try:
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as connection:
            tables = {
                row[0]
                for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            workbench_versions = []
            if website and "wb_runtime_meta" in tables:
                columns = {
                    row[1] for row in connection.execute("PRAGMA table_info(wb_runtime_meta)")
                }
                # Older table-only archive probes have no runtime key column.
                if "key" in columns:
                    workbench_versions = connection.execute(
                        "SELECT value FROM wb_runtime_meta WHERE key='workbench_schema_version'"
                    ).fetchall()
                if workbench_versions not in ([], [("4",)]):
                    raise ArchiveMigrationRequired("unsupported workbench schema version")
            if "wb_research_meta" not in tables:
                if workbench_versions or any(name.startswith("wb_research_") for name in tables):
                    raise ArchiveMigrationRequired("research schema identity is missing")
                return None
            versions = [
                row[0] for row in connection.execute("SELECT version FROM wb_research_meta")
            ]
            if versions != [ARCHIVE_SCHEMA_VERSION] or not CATALOG_TABLES <= tables:
                raise ArchiveMigrationRequired("explicit offline archive migration is required")
            if website:
                actual = {name for name in tables if not name.startswith("sqlite_")}
                if workbench_versions == [("4",)]:
                    # control_schema imports the v3 constants above.
                    from .agent_storage.control_schema import EXPECTED_WEBSITE_V4_TABLES

                    if actual != EXPECTED_WEBSITE_V4_TABLES:
                        raise ArchiveMigrationRequired("unexpected v4 website table set")
                    verify_v4 = True
                elif actual not in (
                    EXPECTED_WEBSITE_TABLES,
                    EXPECTED_WEBSITE_TABLES - OPTIONAL_PRE_LOCAL_AUTH_TABLES,
                ):
                    raise ArchiveMigrationRequired("explicit offline archive migration is required")
        if verify_v4:
            from .agent_storage.control_schema import verify_control_plane_v4

            verify_control_plane_v4(path)
    except (sqlite3.Error, ValueError) as error:
        if isinstance(error, ArchiveMigrationRequired):
            raise
        raise ArchiveMigrationRequired("explicit offline archive migration is required") from error
    return ARCHIVE_SCHEMA_VERSION


def private_artifact_root(value, *, create=False):
    path = _absolute_without_symlinks(value)
    if create:
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
    _absolute_without_symlinks(path)
    if not path.is_dir() or stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise ValueError("the artifact root must be a private directory")
    return path


@contextmanager
def artifact_operation_lock(root, *, blocking=True):
    """Serialize publication/purge and backup references, never authorization facts.

    Order: acquire this file lock before any short catalog write transaction.
    A deletion commits its denial first and releases SQLite before waiting here.
    Backup holds the lock while snapshotting and copying immutable references.
    Do not nest this lock or call a purge helper while already holding it.
    """
    import fcntl

    directory = private_artifact_root(root)
    descriptor = os.open(
        directory / ARTIFACT_LOCK,
        os.O_RDWR | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_CLOEXEC", 0),
        0o600,
    )
    try:
        metadata = os.fstat(descriptor)
        if (
            not stat.S_ISREG(metadata.st_mode)
            or metadata.st_nlink != 1
            or stat.S_IMODE(metadata.st_mode) & 0o077
        ):
            raise ValueError("the artifact operations lock must be private and regular")
        mode = fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB)
        fcntl.flock(descriptor, mode)
        try:
            yield directory
        finally:
            fcntl.flock(descriptor, fcntl.LOCK_UN)
    finally:
        os.close(descriptor)
