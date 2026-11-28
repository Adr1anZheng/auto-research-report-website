# Website backend

Independent Python3.11+ research_workbench package, no SAGE or upstream checkout.
Common modules originate from reviewed e485fd1 composition. The complete website
includes reviewed T01 auth and T02 owned-research/durable-delivery modules; the
frontend remains at repository root. No upstream Python package is required.

Install: python -m pip install -e ./server[dev]
Backend tests: cd server && python -m pytest
See INTERNAL_EXECUTION_V1.md for server protocol and parallel module exports.
The website owns accounts, sessions, admission, limits, the single usage ledger,
research/report ownership, access, retention and audit. The separate engine owns
only authenticated execution and its independent execution database.
Model credentials/generation code belong only to the separate engine.
No private backend data/configuration belongs under public.

## Independent operation and configuration

The website is an actual Python process, while public Pages is static only. Keep the
existing private workbench origin for page/API/OAuth callback, cookie host/path semantics,
and business SQLite. The browser never receives an internal service token.

Website:
- install python -m pip install -e ./server[dev] in its own environment (no SAGE/upstream).
- build frontend with Node22: node scripts/build-workbench.mjs --output /absolute/new/web.
- validate python -m research_workbench.runner --config /absolute/private/site.json --check.
- run the same command without --check, with --port for the reviewed loopback listener.

The private mode0600 site JSON includes WORKBENCH_ORIGIN/DATA_DIR/WEB_DIR, the existing
WORKBENCH_GITHUB_CLIENT_ID/SECRET/BOOTSTRAP_GITHUB_ID and other existing website policies.
Add WORKBENCH_ENGINE_ORIGIN/TOKEN/GENERATION_CONFIG for the separate fixed execution service.
EngineConfig absence preserves authenticated history; generation readiness is unavailable.
HTTPS_PROXY/NO_PROXY must be explicitly configured when needed; ambient proxies are
discarded. Preserve the original proxy settings privately. Never include model credentials
in site JSON: the website runner rejects them. Never set engine credentials as VITE values.

Engine installation/startup and real model/network settings belong only to the research
repository docs/internal-research-engine.md. The engine uses a separate private directory
and executions.sqlite3, cannot read the website account database, and serves no browser
login or public report routes. Keep both listeners private; any reverse proxy must protect
internal routes and omit request query/body/Cookie/Authorization from logs.

## Safe program migration and rollback

These are review steps, not permission to stop real services. The existing real-validation
chat owns the original local entry and private configuration. First verify the final website
and engine SHAs/receipts and exercise a synthetic copy. Keep the old code/releases intact.

1. Check old queued/running work. Drain it or prove a specific handoff before changing
   schedulers. Never run the old local worker and new dispatcher against one business DB.
2. Take a consistent business-DB backup with source SHA plus latest independent deletion
   journal, preserving account/session IDs, CSRF semantics, report bytes, usage and audit.
   Back up engine state/tombstones separately; never replace it by an older snapshot.
3. Use python -m research_workbench.migration inspect --data-dir /absolute/current-data.
   stage requires --target-dir /absolute/new-stage --deletion-journal /absolute/latest.jsonl
   --source-commit <full-SHA>. It defaults to dry-run; --execute requires the old instance
   lock to be available and no active work, copies SQLite+journal to a NEW directory and
   records row fingerprints. It does not stop a service, edit private config or promote.
4. Verify the new website against this isolated copy with engine disconnected: original
   sessions/account IDs/CSRF, studies, reports/formats, usage, revocations and deletion facts.
   Then use a NEW controlled-engine DB to exercise new requests/faults without model calls.
5. Split the old private configuration: OAuth/site policies/proxy to website; model/producer
   and engine proxy to engine; shared new internal server token only in private0600 settings.
   Preserve original files and the three original proxy modifications. Do not print secrets.
6. At an approved quiescent transition, recheck current counts/bytes and lock, start the
   exact new pair, verify readiness separately from history and never copy controlled
   providers/state/tokens into the real entry. Run no new paid reports on the user's behalf.

Research schema v2 is intentionally incompatible with the old local-worker program.
A rollback after new remote requests must retain their jobs, usage, execution IDs, attempts,
revisions and cancellations; do not restore an old snapshot or launch an old worker to
consume them. The restore tool refuses changed remote-delivery facts pending reconciliation.
Prefer disabling new submissions while preserving reads and reconciling the NEW program.
If a previous binary cannot understand current schema, retain it as history, not a runnable
rollback. Never reset data, resurrect sessions/deletions, reopen anonymous routes or
physically stop another service automatically. Disaster restore revokes all sessions;
ordinary program migration intentionally preserves compatible valid sessions.

## Reviewed backend release artifact

From clean final source use:
python server/scripts/build-backend.py --output /absolute/new/backend-release

The tool runs uv build --wheel, rejects dirty source and existing output, checks the wheel
contains no execution/database/private files and no upstream/SAGE dependency, and writes
workbench-backend-release.json with exact source SHA, declared dependencies, module hashes
and wheel SHA256. Install the wheel in a new website-only environment and verify the
receipt before a reviewed transition. Build the frontend at the same final website SHA
with the existing workbench builder; preserve both receipts and each separate engine SHA.
This creates artifacts only, never starts/promotes a service or edits private config.

## CI trust boundary

The backend job runs the standalone website suite with no upstream checkout. A
separate engine-integration job pins the reviewed engine SHA and runs the real
HTTP controlled pair. It uses the existing DAILY_REPORT_ARTIFACT_TOKEN for
upstream Contents read; the website-scoped default token cannot read a private
research repository. Missing or insufficient access fails that integration job
explicitly; it is never reported as a passed test. The ordinary frontend checks
still run, while Pages deployment additionally requires engine-integration success.
This change creates no token and expands no existing token permission.
