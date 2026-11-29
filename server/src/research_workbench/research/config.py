"""Configurable pilot retention and global capacity; personal limits belong to auth."""

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class ResearchConfig:
    report_retention_seconds: int = 30 * 86400
    study_retention_seconds: int = 180 * 86400
    max_active_jobs: int = 10
    maintenance_interval_seconds: int = 300
    audit_retention_seconds: int = 90 * 86400
    artifact_root: Path | str | None = None
    deletion_journal: Path | str | None = None
    delivery_lease_seconds: int = 300
    reconcile_interval_seconds: int = 2
    max_clock_skew_seconds: int = 300

    def __post_init__(self):
        if self.report_retention_seconds != 30 * 86400:
            raise ValueError("Archive v3 report policy is exactly 30 days")
        for value in (
            self.report_retention_seconds,
            self.study_retention_seconds,
            self.max_active_jobs,
            self.maintenance_interval_seconds,
            self.audit_retention_seconds,
            self.delivery_lease_seconds,
            self.reconcile_interval_seconds,
            self.max_clock_skew_seconds,
        ):
            if type(value) is not int or value < 1:
                raise ValueError("Invalid research policy")
