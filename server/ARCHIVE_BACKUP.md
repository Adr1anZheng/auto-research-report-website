# Complete archive backup and recovery

Use `python -m research_workbench.operations backup-archive --data-dir <private website> --output-dir <separate private backup root> --source-commit <reviewed full SHA>`. Default is dry-run; `--execute` creates a new private directory, SQLite snapshot, all referenced immutable formats, their lengths/hashes and the latest deletion journal. Optional `--artifact-root` and `--deletion-journal` match the website's explicit private configuration. The old SQLite-only backup command rejects schema3.

Backup holds the common artifact-operation lock while fixing/copying references. Deletion authorization can still commit immediately; physical purge waits for the lock. Latest deletion facts scrub the new backup copy before its success receipt. An incomplete copy keeps backup-pending.json and has no valid receipt. Never describe a DB-only or pending directory as a complete backup.

Restore uses `restore-archive --receipt <backup>/archive-backup.json --current-db <latest verified SQLite> --deletion-journal <latest independent facts> --target-dir <new private candidate>`. Optional artifact-root is the current site's root. Default is dry-run. It never writes over the current directory or starts a service.

This conservative recovery preserves the latest verified metadata, memberships, jobs, ledger, confirmation keys, execution IDs/revisions and deletion facts. It uses a backup only to repair matching immutable file bytes; newer current files are retained. A newer missing file absent from that backup causes refusal. It never rolls all metadata back to an old snapshot, recreates a deleted report or starts another engine execution. Original source remains untouched.

Disaster recovery revokes restored sessions and clears transient OAuth/notice/invitation rows. Normal program migration preserves sessions instead. Latest deletion facts are replayed before selecting recoverable content. A recovery generation-block marker remains until reviewed engine reconciliation; history/archives may start read-only. Do not manually remove it to skip checks.

An intact authoritative latest metadata database is mandatory for this workflow. If it has been lost/corrupted and the latest independent membership/ledger/execution facts cannot be verified, recovery safely refuses automatic promotion. Reconstruct those facts in isolation under an explicit recovery plan first; an old backup alone cannot prove that later deletes, revoked access or accepted paid work did not occur. This limitation is explicit and is not an excuse to overwrite newer data.

Undeleted archives remain backed up indefinitely. Deleted content is excluded from subsequent complete backups, and older independent copies follow the deletion inventory and retention cleanup; restoring any older copy always requires the current independent facts. Never keep deleted payloads as permanent cold archives. Private backup roots, manifests and journals must not enter Git, public builds or access logs.

The controlled common-layer tests exercise real SQLite, files, lock exclusion, hash/tamper/copy failures and preserving newer data. Research-owned purge is explicitly stubbed there until full module integration; only the later cross-module evidence proves actual catalog purge and lifecycle behavior.

Refs https://github.com/intellistream/auto-research-report/issues/83
