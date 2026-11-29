# Offline archive migration

The schema2 to schema3 transition creates a new private candidate. It never promotes or restarts a service. The pure global-login release remains 4b7df1f with its independent build receipt. Real migration and real permission changes are not authorized by this implementation task.

1. `archive-stage` checks the reviewed sixteen-table source, drained jobs/deliveries, current deletion journal and OS instance lock. It obtains and verifies a fresh consistent backup before creating the candidate. The research module exports original bytes and v3 metadata, retaining legacy big columns for comparison. A pending marker blocks normal startup.
2. `archive-verify` independently checks stable identities, original sessions, ledger and execution facts, every original format hash and deletion facts. Actual Cookie/CSRF and research routes run only on a disposable private copy with synthetic proof sessions/roles. Source and candidate never receive those sessions. No OAuth or model request occurs. Evidence binds to the candidate database and journal hashes.
3. `archive-finalize` requires matching complete evidence and an unchanged quiescent source/journal. Only then does the research finalizer clear the candidate's old report_json/html/pdf columns. Integrity and cleared-column checks precede removal of the pending marker. No source file, process, config or entry is replaced.

Commands default to dry-run. Verification requires `--execute` because it creates temporary copies and a private receipt. An interrupted or stale candidate stays blocked. Do not remove the marker manually.

## Controlled rehearsal

Use a new isolated schema2 source and private journal, with private `archive-rehearsal-source.json` containing exactly `{"testOnly":true,"purpose":"archive-schema3-rehearsal"}`. Never add that marker to a live directory. Supply dedicated absolute source/target paths and a reviewed full source SHA.

Use `python -m research_workbench.migration archive-inspect` with `--data-dir` and `--deletion-journal`; then `archive-stage --mode rehearsal` with those paths, `--target-dir`, and `--source-commit`. Review the plan before repeating with `--execute`. Run `archive-verify --data-dir <candidate> --execute`, then review `archive-finalize --data-dir <candidate> --validation-receipt <candidate>/archive-validation.json` before repeating finalize with `--execute`.

## Future exclusive transition

Real mode additionally requires all business and maintenance writes stopped, work drained, automatic restart prevented, original instance lock held, no current-user SQLite/WAL/SHM writer, and a latest consistent backup. It does not implement an unverified in-flight transfer.

A private `workbench-quiescence-v1` receipt must be fresh within 15 minutes and bind sourceDirectory, sourceTablesHash, deletionJournalSha256, verifiedAt, businessWritesStopped, maintenanceWritesStopped, autoRestartPrevented and all writerUnits. Units must actually be inactive, MainPID=0 and masked or masked-runtime; the tool queries those facts and process handles. A JSON assertion alone is insufficient. This is an operator review requirement, not authorization for this task to change actual services. The implementation never issues systemd mutations.

Missing conditions refuse before candidate writes. Original writers must remain stopped through verification and a separately authorized cutover. Keep original database, journal, private config and execution state. New work after cutover cannot be overwritten by an old snapshot or processed by an old local worker.

## Operator review before a separately authorized real migration

Implementation and controlled rehearsal do not authorize changing the live entry.
Record actual values for every item before approving a maintenance window:

1. Record the reviewed website/frontend/backend/engine commits and both sealed release receipts. Inventory the current private database, artifact root, independent deletion journal, OAuth callback/origin, every writer service/timer/socket and automatic restart mechanism. Keep secrets out of this record.
2. Stop new business writes and maintenance writes. Drain queued/running work and all unfinalized/uncleaned deliveries; this implementation refuses unverified in-flight handover. Stop and prevent restart of every old writer. Verify service states and no open SQLite/WAL/SHM writer descriptors, then bind the fresh quiescence receipt to the current source table and journal hashes.
3. Run archive-inspect and review archive-stage in exclusive dry-run mode. Execute only after separately authorized, while the original instance lock and stopped-writer conditions can be maintained. Keep the latest consistent source backup, original journal and private configuration; the candidate must be new and outside the source.
4. Run archive-verify on the candidate. Require unchanged IDs, original format hashes, sessions/CSRF, membership/limits, the sole ledger/confirmation/execution facts, deletion facts and actual role/cutoff permissions. Any failure keeps the candidate blocked and the source untouched. Run archive-finalize only with its matching validation receipt and unchanged source/journal.
5. Before cutover, preserve the independent engine execution state and verify every original delivery using the authenticated original ID. Never let an older engine snapshot turn a known paid execution into an unknown executable request. Missing or regressed execution facts keep new generation blocked.
6. Transfer the website instance lock only after all old writers remain stopped. Start the new website with its matching private configuration and sealed frontend, first in a reviewed read-only state. Check schema3/19 tables, owner/admin/disabled/anonymous GET/HEAD, exact cutoff, known format hashes, admin question history and readiness. Open business writes only under the separately approved cutover procedure.

Before cutover, rollback means retaining the unchanged source and its original program/configuration; do not start two writers. After new work or deletion has been accepted, do not restore the pre-migration snapshot or start schema2 code against schema3. Freeze business writes, retain the latest metadata/journal/files and original execution facts, and use the matching v3 recovery workflow. If the latest authoritative metadata is unavailable, automatic recovery refuses; reconstruct and verify current facts in isolation before another approval.

The controlled fixtures, preview accounts and loopback ports in the task evidence are not production configuration. No implementation command in this task stopped, masked, restarted or migrated the real services.

## Backup and restore

Old SQLite-only backup and transition commands explicitly reject a file-backed v3 catalog. V3 backup must contain the catalog snapshot, referenced format files and hashes, latest deletion/revocation facts and execution metadata. Restore applies newer deletion, membership, ledger/confirmation and execution facts first. Disaster restore revokes old sessions; normal migration preserves them. Previously cleared old content is not reconstructed or made readable.

Refs https://github.com/intellistream/auto-research-report/issues/83
