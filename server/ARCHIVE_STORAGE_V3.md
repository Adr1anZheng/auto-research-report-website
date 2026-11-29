# Report catalog and archive v3 integration contract

Approved source: database/storage design dated 2026-11-29, SHA256
`9cca9e2cce498a4308ed65a10b96e7fead5cbffc714ac096bf2ef5f4102d49c9`.
Pure global-login release: `4b7df1f0dcc52182d5b41397105dce050419192f`.
This contract is the common starting point, not an executed production migration.
Research alone owns `research/schema.py`, catalog/file/lifecycle and HTTP implementation.
T04 owns common configuration, app/runtime, migration orchestration, backup/restore and integration.
T01 owns auth; T03 owns browser clients/UI. Do not initialize another account or quota database.

## Version and activation

- `wb_research_meta.version = 3`; website has the existing 16 plus exactly three tables = 19.
- Auth schema and `wb_runtime_meta` deployment identity remain compatible. Engine stays v1/two tables.
- `archive_contract.py` supplies shared version/policy/route constants, a read-only schema gate,
  private artifact-root validation and the common artifact mutation/backup lock.
- The gate defaults to the module catalog contract so standalone ResearchStore can run independently.
  The public app/runner and complete backup/recovery pass `website=True` to require all nineteen tables.
- A new empty website initializes v3. Existing v1/v2 databases require the explicit offline migration.
  New service startup must reject old versions before auth/bootstrap/WAL/schema/maintenance writes.
- Pending marker: `<data_dir>/archive-migration-pending.json`. App startup rejects this marker.
  The orchestrator removes it only after candidate validation AND old-content finalization.
- The contract commit does not activate v3 in the previous v2 app. Activate only with the complete
  research module plus T04 wiring. Never send this evolving candidate to the real 8767/8768.
- Production policy is exactly 30*86400 seconds, `policy_version=report-online-30d-v1`.
  Compare the validated original `finished_at`, never receive/read/re-enable time.
  `report_days` remains a compatibility configuration name but the v3 app only accepts 30.
- Owner reads require current active membership, stable owner, correct parent relationship,
  no delete/cancel fact, ready content and now < user_readable_until. At equality return 410
  `report_archived`; missing or mismatched owner/parent remains 404; anonymous remains 401.
- Explicit admin read routes require a current active admin; the target member may be disabled.
  Every deletion fact wins for every role. No admin editing/deleting another person's records.

## Three tables (research-owned SQL)

UTC timestamps use REAL epoch seconds internally; API timestamps are UTC ISO8601 ending Z.
IDs are canonical UUID strings. Report ID equals successful job ID; one job produces at most one report.
Do not cascade the catalog from the naturally expiring jobs/studies tables.

### wb_research_reports

- `report_id TEXT PRIMARY KEY`, `job_id TEXT NOT NULL UNIQUE` (same value in v3).
- `owner_user_id TEXT NOT NULL`, `study_id TEXT NOT NULL`, `job_number INTEGER NOT NULL`.
  Unique `(owner_user_id,study_id,job_number)`; validate existing job/study owner in publication transaction.
- `study_name_snapshot TEXT NOT NULL`, `query_snapshot TEXT NOT NULL`, `days INTEGER NOT NULL`.
  Snapshots obey existing validated input bounds; never put them in logs or operations manifests.
- `generation_config_identity TEXT NOT NULL` (identity only), `report_version TEXT NOT NULL`.
  Actual version is preserved, including legacy values; do not use a raw version as a filename.
- `finished_at REAL NOT NULL`, `user_readable_until REAL NOT NULL`,
  `visibility_days INTEGER NOT NULL CHECK(visibility_days=30)`, `policy_version TEXT NOT NULL`.
- `archive_state TEXT NOT NULL CHECK IN ('online','archived')`, `archived_at REAL NULL`.
  Effective archived state ALWAYS also includes now >= user_readable_until.
- `content_state TEXT NOT NULL CHECK IN ('ready','unavailable','deleting')`,
  `delete_requested_at REAL NULL`.
- `synthesis_status TEXT NULL`, `review_status TEXT NULL`, `quality_summary_json TEXT NOT NULL`,
  `coverage_json TEXT NOT NULL DEFAULT '{}'` (bounded two-date projection, <=512 UTF8 bytes).
- `created_at REAL NOT NULL`, `updated_at REAL NOT NULL`.
- No deletion cascade from accounts/jobs/studies. Explicit purge removes private catalog snapshots
  after recording independent tombstones; retention never removes undeleted reports.

### wb_research_artifacts

- `(report_id TEXT,format TEXT)` composite PK; format only html/json/pdf, no payload column.
- `artifact_version INTEGER NOT NULL` (internal v1 currently equals 1),
  `storage_id TEXT NOT NULL` (`local-private-v1`), `storage_key TEXT NOT NULL UNIQUE`.
- `byte_length INTEGER NOT NULL CHECK(byte_length>=0)`, `sha256 TEXT NOT NULL` (64 lower hex),
  `content_type TEXT NOT NULL` (fixed html/json/pdf allowlist).
- `state TEXT NOT NULL CHECK IN ('ready','unavailable','deleting')`, `created_at REAL NOT NULL`.
- Reference reports with RESTRICT or equivalent explicit validation, never private-history cascade.
- Keys: `objects/<report_id>/<sha256(report_version UTF8)>/report.<format>` under artifact_root.
  Relative generated keys only; reject external URL, absolute path, traversal, symlink and hardlink escape.
  Immutable same report/version with a different manifest is a conflict, not a new report.

### wb_artifact_operations

- `operation_id TEXT PRIMARY KEY`, `kind TEXT NOT NULL CHECK IN ('publish','purge')`,
  `report_id TEXT NOT NULL`, `execution_id TEXT NULL`, `owner_user_id TEXT NOT NULL`, `study_id TEXT NOT NULL`.
- `report_version TEXT NULL`, `manifest_json TEXT NOT NULL`, `manifest_hash TEXT NOT NULL`.
  Manifest has at most three format/key/version/length/hash/contentType entries, no query/body/credential.
- `state TEXT NOT NULL CHECK IN ('pending','running','complete')`, `attempts INTEGER NOT NULL DEFAULT 0`,
  `lease_token TEXT NULL`, `lease_until REAL NULL`, `next_at REAL NOT NULL DEFAULT 0`,
  `error_code TEXT NULL`, `created_at REAL NOT NULL`, `updated_at REAL NOT NULL`.
- Unique `(kind,report_id)`; repeat publish/delete recovers the original operation and never generates again.
  Failed work returns to pending with safe error category/backoff. Completed operations retain only
  minimal identifiers/hashes/times (scrub snapshots/temporary paths when no longer needed).
- No cascade from report/job/study. Purge intent survives missing source rows/files and process restarts.

Existing jobs may retain nullable legacy report_json/html/pdf columns for migration compatibility,
all NULL in the final v3 candidate. Add nullable `report_id`; all list/status/count/scan SQL explicitly
selects small columns, never SELECT * on a legacy row. Bound stage history to 32 entries.
Quality DTO is `{synthesisStatus,reviewStatus,issues,issuesTruncated}`: preserve actual values only,
max 8 reasons, max 512 characters per reason and 16KiB total JSON. No full report JSON for a quality badge.
Small report/job metadata ALSO includes `coverage:{startDate:string|null,endDate:string|null}` from
the original report coverage only (valid YYYY-MM-DD); preserve missing dates as null. Store only these
two original dates in coverage_json. Never recompute from today or fetch full JSON just for the range.
The independent owner archive deletion directory MUST NOT include this report-detail projection.
Existing reportExpiresAt aliases userReadableUntil for compatible old UI during integration.

Indices: owner/study/job number for job lists; status/created_at/id for retained admin jobs;
report owner/study/finished_at/report_id, global finished_at/report_id, owner/readable_until/report_id;
partial archive scan readable_until/report_id WHERE archived_at IS NULL AND delete_requested_at IS NULL;
operations state/next_at/lease_until; usage day/owner. Use actual EXPLAIN for exact queries, not duplicate indexes.

## Persistent publication, deletion and file lock

`WorkbenchConfig.artifact_root` / `WORKBENCH_ARTIFACT_ROOT` default to `<data_dir>/report-artifacts`.
`ResearchConfig.artifact_root` receives the same explicit Path from the app.
Private root is 0700, files 0600, outside every static web directory; staging and objects stay beneath it.

Research uses `artifact_operation_lock(root)` for final publication/rename and physical purge.
T04 backup uses the SAME lock while fixing a SQLite snapshot and copying its immutable file references.
Lock order: file lock before a short catalog transaction. A deletion commits its authorization/tombstone
FIRST and releases its SQLite writer before waiting for the file lock. Backup cannot delay denial.
Do not nest/reacquire this lock in the same operation. Private staging streams do not hold SQLite write locks.

Persist receive intent -> write/verify/fsync selected files and directories -> atomically publish immutable
objects -> short transaction rechecks delete/cancel/member/parent/revision -> commit catalog/job/ledger/delivery
-> only then ACK the existing engine execution. PDF is optional; html/json mandatory. Every byte/hash/version
matches the accepted engine manifest. On uncertain responses query the original execution; never create another.

Natural expiry only archives small metadata. Explicit owner deletion writes existing independent journal +
transactional tombstone/delete_requested_at/purge, then all new reads deny. Purge clears all formats, staging
residue and private query/quality/model/content snapshots, including the remaining terminal job. Clear a
study only when it has no active job, covering all its online/archived catalog rows by stable owner/study ID.
A naturally removed parent must not remove archive ownership or the owner's independent deletion path.
Old v1/v2 `expired` tombstones are NEVER reinterpreted to resurrect cleared bytes from a backup.

Backup copies only the fixed snapshot's live catalog references, rechecks latest deletions before receipt,
records format/hash/source/schema and keeps the independent latest journal. Restore MUST replay newer
facts before publishing any file, apply current membership and ledger/execution safeguards, and revoke
old sessions for disaster restore (not normal migration). Old backup payloads follow deletion inventory and
rotation; do not keep deleted data as a permanent archive. No unchecked filesystem path from a manifest.

## Owner routes and compatible job DTO

Existing study/job routes keep stable paths, owner/parent checks, CSRF, key and quota behavior.
Metadata gets `reportId`, `userReadableUntil`, `reportArchived`, `deleteState`, `quality`, `coverage`.
Keep `reportExpiresAt` alias and existing `report` format-URL mapping ONLY while owner-readable.
Expired history may keep its original short question during its existing job-retention policy;
no preview/download URL or quality details are returned through the independent archive deletion directory.

- `GET /api/research/archives?study_id=<optional>&cursor=<optional>&limit=20`:
  `{reports:[{reportId,studyId,studyName,number,finishedAt,userReadableUntil,archivedAt,deleteState}],next_cursor}`.
  Stable owner only; effective expiry includes marker lag. Include pending deletion state until purged.
  No question, quality, format URLs, raw JSON, file paths or full report. Default20/max100.
- `DELETE /api/research/archives/{report_id}` uses current member+CSRF and stable owner, works even when
  job/study naturally disappeared, and works online or archived. Return 202
  `{reportId,deleteState:'pending',operationId}` after durable denial, or 200 with deleteState:'complete'
  for the same already-finished deletion. Repeats refer to the original operation. Cross-owner remains404.
- Existing job/study DELETE may keep204 after durable deletion confirmation; it does not promise physical
  purge already finished. Their UI wording must accurately describe pending cleanup.

## Explicit admin read routes (research module)

New filters use snake_case; DTO fields use camelCase like current research responses.
`user_id` is a filter, NEVER a browser-supplied authorization principal.
`from` inclusive / `until` exclusive UTC ISO8601, invalid/reversed bounds422.
New lists default20/max100 with opaque validated `(time,id)` cursor; response next_cursor is string|null.
Use stable tie-breaker and filter-bound cursor validation; never include query or credentials in cursor.

- `GET /api/admin/research/records?user_id&study_id&status&from&until&cursor&limit`:
  `{jobs:[{id,userId,githubLogin,studyId,studyName,number,query,days,status,stage,stageHistory,
  createdAt,updatedAt,startedAt,finishedAt,errorCode,retryable,reportId}],next_cursor}`.
  All retained queued/running/failed/complete questions; left join optional report, no invented answer.
  Never return deleted content. Failed records are not silently retained forever.
- `GET /api/admin/research/records/{job_id}`: same small metadata, no report bytes.
- `GET /api/admin/research/reports?user_id&study_id&archive=all|online|archived&from&until&cursor&limit`:
  `{reports:[{id,reportId,jobId,userId,githubLogin,studyId,studyName,number,query,days,finishedAt,
  userReadableUntil,reportArchived,contentState,reportVersion,quality,coverage,formats}],next_cursor}`.
  Default archive=all. Effective cutoff determines online/archived before maintenance. formats maps
  available html/json/pdf to the following authorized admin URL, never a disk or engine path.
- `GET /api/admin/research/reports/{report_id}`: same report metadata.
- `GET|HEAD /api/admin/research/reports/{report_id}/report.{html|json|pdf}`: authorize admin/deletion,
  stream only selected format, verify known immutable metadata/availability; no-store and existing HTML sandbox.
- No POST/PATCH/PUT/DELETE admin content route. Current queue/usage stay body-free; four tables remain.

Audit schema additions (same existing table, no twentieth table): nullable `actor_kind` member/system,
`target_user_id`, `artifact_format` html/json/pdf on wb_research_audit. New events explicitly set actor/target;
old rows NULL stay historical and only previously known system events get the old inference.
Actions: report.read (owner), report.admin_read, report.archive (system), report.purge (system),
owner deletion uses existing report/job/study delete categories. Real actor_user_id remains actual executor;
target_user_id is the report owner, artifact_format identifies the read. No names/questions/bodies in audit.
T04 admin projection exposes actorType/actorUserId/targetUserId/format; frontend labels real event/result,
including failures, and never guesses old generic member.update into a more specific operation.

## Research-owned migration and maintenance interfaces

T02 publishes `research/catalog_migration.py` with:

- `stage_legacy_catalog(database_path, artifact_root, *, deletion_journal, now=None) -> dict`:
  only an OFFLINE CANDIDATE copied by T04; reject live instance lock/unsafe files/unknown schema,
  create v3 structures, export surviving old bytes/manifest and original finished+30d cutoff;
  preserve old big columns for comparison, leave the pending marker. No source mutation, no startup upgrade.
- `verify_legacy_catalog(database_path, artifact_root, *, deletion_journal, now=None) -> dict`:
  verify stable ownership/IDs/tombstones/ledger and every exported old format length/hash;
  missing/previously-cleared formats stay missing; no invented bytes. Safe counts/hash result only.
- Verification/finalization accept optional `candidate_lock=<held InstanceLock>` from the orchestrator.
  The helper validates the actual directory/live descriptor/lock inode; absent a handle it acquires its
  own exclusive lock. This avoids nested locks without permitting a live website to be bypassed.
  Stage preserves the orchestrator's existing `{sourceCommit}` pending marker and nests its own receipt.
- `finalize_legacy_catalog(database_path, artifact_root, *, deletion_journal, now=None) -> dict`:
  reverify then NULL legacy big columns in the CANDIDATE only. Caller first verifies current auth/session,
  owner/admin/anonymous/disabled access with the catalog; never finalize an unvalidated candidate.
  T04 removes pending marker only after final integrity check. Methods may share an implementation but
  do not clear the old columns during initial stage. T04 never edits research schema directly.
- `ResearchStore.process_artifact_operations(limit=20)` resumes bounded pending publish/purge operations;
  T04 calls after prune in maintenance/startup. `prune()` archives small metadata and naturally expires
  eligible history without deleting retained catalogs. Publication remains the dispatcher's responsibility.
- Existing `replay_deletions()` replays latest journal with v3 semantics and schedules/repeats the same purge.
  No legacy ResearchWorker import or engine re-execution in migration/restore.

T04 orchestration validates candidate metadata and auth/permission behavior BEFORE finalization. It uses
raw module/service helpers in a controlled offline candidate; normal app startup rejects the pending marker.
`WorkbenchConfig` remains the only public deployment config. The explicit migration tool, NOT app startup,
owns the transaction from quiescent source + latest backup to a new private candidate.

## Verification and release

Keep the pure UI release and receipt separate. Implement only in isolated WSL copies; source/private OAuth,
models, proxies, real members and existing 8767/8768 untouched. Real migration additionally requires stopped
business/maintenance writers, drained or verified transferred work, auto-restart prevention, OS instance lock
and a fresh consistent backup BEFORE any real schema/file export; missing preconditions reject before writes.

Full matrix is in the approved local implementation arrangement: exact30d/maintenance lag, all GET/HEAD
roles, owner online/archive/study deletion, parent history cleanup, publish/archive/delete races, durable purge,
file/SQLite faults, old-data sessions/bytes/ledger, current deletion/restore facts, cross-service timeouts/restarts,
and actual large-file/list query-plan/bytes/time/peak-memory evidence. No paid model calls.

Refs https://github.com/intellistream/auto-research-report/issues/83
