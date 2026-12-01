"""Phase 2A storage primitives; explicit offline migration, no automatic service wiring.

Report ingestion requires an authoritative finite cutoff. Background source/node
writes require matching source versions and can fence KB generation; opaque source
changes require compare-and-swap. Transitive provenance governs search, summary
budgets, and deletion. Retracted identities remain permanently blocked. Cold readers
fsync recovered archives before committing pointers and removing rewrite intents.
"""

from .cold_retention import (
    ColdArchiveError,
    PrivateJournalError,
    apply_report_cold_archive,
    archive_inactive_sessions,
    load_cold_session,
    purge_deleted_report,
    replay_private_deletion_journal,
    sweep_expired_reports,
)
from .control_schema import (
    ALL_RBAC_ROLES,
    CONTROL_PLANE_V4_TABLES,
    EXPECTED_WEBSITE_V4_TABLES,
    NUSD_PER_USD,
    VALID_MEMBER_ROLES,
    WORKBENCH_SCHEMA_VERSION,
    ControlPlaneMigrationResult,
    ControlPlaneStore,
    ControlPlaneV4Status,
    ControlSchemaError,
    ControlStoreError,
    IdempotencyConflictError,
    ReplayDetectedError,
    migrate_control_plane_to_v4,
    nusd_to_usd_str,
    usd_to_nusd,
    utc_day_for_timestamp,
    verify_control_plane_v4,
)
from .user_kb_store import (
    MAX_RETAINED_SUMMARY_CHARS,
    ConnectionPoolExhaustedError,
    InvalidUserIdError,
    OwnerMismatchError,
    SourceArchivedError,
    SourceDeletedError,
    UserKBConnectionPool,
    UserKBStore,
    VersionConflictError,
    build_safe_fts_query,
    build_search_text,
    validate_strict_user_id,
)

__all__ = [
    "ALL_RBAC_ROLES",
    "CONTROL_PLANE_V4_TABLES",
    "EXPECTED_WEBSITE_V4_TABLES",
    "NUSD_PER_USD",
    "VALID_MEMBER_ROLES",
    "WORKBENCH_SCHEMA_VERSION",
    "MAX_RETAINED_SUMMARY_CHARS",
    "ColdArchiveError",
    "PrivateJournalError",
    "ControlPlaneMigrationResult",
    "ControlPlaneStore",
    "ControlPlaneV4Status",
    "ControlSchemaError",
    "ControlStoreError",
    "IdempotencyConflictError",
    "ReplayDetectedError",
    "ConnectionPoolExhaustedError",
    "InvalidUserIdError",
    "OwnerMismatchError",
    "SourceArchivedError",
    "SourceDeletedError",
    "UserKBConnectionPool",
    "UserKBStore",
    "VersionConflictError",
    "apply_report_cold_archive",
    "archive_inactive_sessions",
    "load_cold_session",
    "purge_deleted_report",
    "replay_private_deletion_journal",
    "sweep_expired_reports",
    "migrate_control_plane_to_v4",
    "verify_control_plane_v4",
    "usd_to_nusd",
    "nusd_to_usd_str",
    "utc_day_for_timestamp",
    "build_safe_fts_query",
    "build_search_text",
    "validate_strict_user_id",
]
