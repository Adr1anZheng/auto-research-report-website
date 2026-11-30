# Research catalog/files v3 module

Implements the fixed [shared archive contract](ARCHIVE_STORAGE_V3.md) on common
website base 5c9f735048be72e601b144aed6aabacc68b1a6df, including the
coverage projection amendment 627a42b9ee49ba8caaea57100f5f643387d2e1af. This module PR targets
feat/v4-integration for inclusion in full website PR88. It does not migrate live data.

## Composition (T04)

- Keep the existing ResearchStore/ResearchService/RemoteDispatcher composition.
- Import EngineClient from research_workbench.research.artifact_client. This
  subclass preserves the v1 metadata/authentication protocol; artifacts(snapshot)
  returns a lazy selected-format source consumed by archive_result. The old
  engine_client.EngineClient remains a bounded compatibility helper, but eagerly
  materializes all formats and should not be the production file receiver.
- Pass the same private artifact_root to ResearchConfig. Default is the database
  parent's report-artifacts directory. It must not be inside any served web root.
- Use require_archive_schema before auth/bootstrap/WAL writes and reject the
  archive-migration-pending.json marker in normal application startup.
- After prune(), call process_artifact_operations(limit=20) at startup/maintenance.
  Purge is bounded and recoverable. Pending publishes are returned to the existing
  fixed-ID dispatcher; maintenance never invokes a research query.
- Workbench/public deployment configuration, instance startup, full migration,
  backup and restore orchestration remain T04-owned. This PR does not edit them.

## Schema and data

Research version3 adds wb_research_reports, wb_research_artifacts and
wb_artifact_operations. No account or second usage ledger is introduced. The
full composed website has 19 tables; the separate website-owned execution service in ../engine still has 2.
Jobs retain nullable legacy report_json/html/pdf only for explicit migration,
all NULL after finalization and for every new report. All production job list,
status, count and scan queries select small columns explicitly.

The additional small job study_name_snapshot is captured on enqueue so a later
rename cannot change the report's generation context. Report ownership remains
stable after natural parent-history removal; there is no catalog cascade from
studies/jobs. The original job number, input, execution digest and personal
accounting are not deduplicated across owners or retries.

Each successful report has its original HTML/JSON and optional PDF in one private
immutable file per format:

    objects/<canonical-report-UUID>/<sha256(report-version-UTF8)>/report.<format>

No compression, external URLs, arbitrary paths, redirects, symlink/hardlink reads
or raw engine version path components. Report roots/directories are 0700, files
0600. This secure implementation requires POSIX directory-relative operations
and fails closed on platforms without them. Production target is Ubuntu/WSL.

## Publication and recovery

1. Persist one publish intent keyed by report ID, with at most three bounded
   manifest entries and hashes, no question/body/credential.
2. Stream each format to private staging; verify allowed type/version/length/SHA,
   UTF8 HTML, required JSON object/version and bounded quality metadata. Flush and
   fsync files/directories. No SQLite writer is held during network/file streaming.
3. Persist the verified report version, then acquire the shared
   artifact_operation_lock before final rename and a short catalog transaction.
   Recheck current owner/parent/member, fixed execution/revision and deletion facts.
4. Commit report/artifact directory, original job completion, the existing unique
   ledger outcome and delivery finalization. Only then does the dispatcher ACK.

Partial files stay private and resume under the same operation/execution. A
catalog-commit failure leaves durable files and no engine ACK; a retry verifies
those files locally without refetching or regenerating. Lost ACKs retry the same
identity. Unknown transport outcomes do not refund. Confirmed pre-start failure
refunds once; user retry is a new attempt. Disabling membership during receive
cancels publication, purges temporary content, and keeps the retained failed
question available to an active administrator.

Complete operations scrub manifests to{} while retaining necessary identity/hash
facts. Purge removes both all-version objects and all staging for the report,
then private catalog/query/quality/model snapshots. It keeps the existing minimal
journal, tombstones, confirmation hashes, execution mapping and accounting.

## Authorization and lifecycle

Cutoff is the verified engine finishedAt + exactly 30*86400 seconds, UTC. At the
exact cutoff an owner's GET/HEAD/preview/download returns 410 report_archived;
maintenance lag never extends it. Late delivery uses the original completion
and may enter the catalog already archived. Undeleted archives stay indefinitely.

Owner study/job routes retain current membership, owner and parent checks.
The separate owner archive directory returns only deletion metadata and never
questions, quality, content, file/engine URLs or paths. It still works after
natural study/job history cleanup. Owner DELETE is valid online or archived:
202 pending after durable denial, repeated 200 complete after purge. All roles'
new reads deny immediately. Study deletion covers online and archived descendants.

Explicit admin record/report routes are exactly those in ARCHIVE_STORAGE_V3.md.
Records include retained queued/running/failed/complete questions without inventing
answers. Report routes read online/cold files even when the target is disabled;
the acting admin must remain active. No admin content write routes exist; an
administrator does not bypass owner checks on ordinary member routes.

Keyset lists use validated filter-bound (time,UUID) cursors, default 20/max 100;
from is inclusive and until exclusive. No-store, nosniff, no-referrer and the
existing HTML sandbox apply to single-format streaming and HEAD responses.
Coverage stores only the original valid startDate/endDate, at most 512 UTF8 bytes;
metadata pages never fetch a report to display those dates. The independent
owner archive deletion directory omits coverage.
HEAD opens/fstats the chosen format but reads no payload. GET hashes the selected
immutable file before sending it; this intentionally reads that format twice
(validation then delivery), with bounded streaming memory.

Audit adds actor_kind/target_user_id/artifact_format to the existing research
audit table. report.admin_read covers directory and artifact reads; job.admin_read
covers retained question metadata. File reads specify the format; metadata reads
leave it NULL. System archive/purge/fail/complete events use explicit system actor
and stable content owner, never a question/name/body/secret.

## Explicit candidate migration API

research.catalog_migration exports stage_legacy_catalog,
verify_legacy_catalog and finalize_legacy_catalog with the shared signatures.
They require an offline isolated candidate; the artifact root is directly under
its database directory and the latest copied private journal stays inside it.
They acquire the candidate instance lock and refuse in-flight work, unsafe paths,
unknown versions, ownership conflicts, corrupted files or changed current facts.
T04 must first hold the stopped/quiescent source's lock and copy a fresh
consistent source into that new candidate. These low-level helpers do not stop
services or authorize a live migration.

Stage exports only surviving complete old bytes, preserves original IDs/owner,
records old finished+30d, keeps source-cleared/deleted content absent, and leaves
candidate old payload columns for comparison. Verify checks the unaffected
account/session/ledger/confirmation/execution records, stable job metadata and
every original format length/hash. Legitimate last_seen updates and appended
read-audit rows are allowed during offline permission verification. If T04 holds the target InstanceLock
across orchestration, pass its actual live handle as candidate_lock=held to
verify/finalize; the helper validates the directory and lock inode and leaves
that caller lock held. Omitting it acquires an exclusive lock and rejects a
currently used directory. The shared pending marker is preserved; module
inventory is nested under researchCatalog. Finalize
reverifies before clearing only candidate payload columns. The pending marker
is left for T04's final auth/integrity checks. No source or live schema is opened
by any test, and normal startup refuses v1/v2 rather than upgrading them.

During stage, the candidate intentionally still has old SQLite payload columns.
Even an explicit small-column projection can make SQLite traverse overflow pages
when later columns occur after legacy payloads. Finalized v3 rows have no payload;
performance claims apply to that final layout, not the intermediate candidate.

## Module validation

Run from server using an independent website Python environment:

    python -m pytest tests/test_research.py tests/test_research_archives.py tests/test_research_catalog_migration.py tests/test_research_archive_performance.py tests/test_archive_common_contract.py tests/test_common_contract.py

Tests use actual TCP/HTTP with an explicit controlled v1 engine peer and two
SQLite stores, never a model/GitHub OAuth/real member mutation. They cover existing
quota/concurrency/parent/revision/start/refund semantics, exact 30d roles/formats,
admin read-only access, deletion/backup/publish races, partial receive, SQLite
commit faults, purge interruption/restart, old schema1/schema2 bytes and facts,
keyset filtering and large-report query plans/logical IO/peak Python memory.
Full composed app, original auth sessions, public configuration, backup inventories
and deployment receipts are separately validated by T04. PR remains Draft until
those integrations are complete. No main merge, production/Pages deployment,
DNS, live 8767/8768 changes or paid generation is authorized by this module.

Refs https://github.com/intellistream/auto-research-report/issues/83
