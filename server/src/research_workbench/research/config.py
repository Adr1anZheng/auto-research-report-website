"""Configurable pilot retention and global capacity; personal limits belong to auth."""

import os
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
    strict_artifact_verification: bool = False

    @classmethod
    def from_env(cls, env=None, **overrides):
        env = os.environ if env is None else env
        strict = env.get("WORKBENCH_RESEARCH_STRICT_ARTIFACT_VERIFICATION", "0")
        if strict not in {"0", "1"}:
            raise ValueError("WORKBENCH_RESEARCH_STRICT_ARTIFACT_VERIFICATION must be 0 or 1")
        return cls(strict_artifact_verification=strict == "1", **overrides)

    def __post_init__(self):
        if type(self.strict_artifact_verification) is not bool:
            raise ValueError("Invalid artifact verification policy")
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
