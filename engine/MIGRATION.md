# PR87 execution ownership migration

## Provenance and fixed versions

- Source: intellistream/auto-research-report PR87, exact
  16a8b5392eeb56e6de9755d2a72e7e3065be454c.
- Author: xmdhb <zcao1662@gmail.com>. Original commits/discussion remain there.
  [provenance.json](provenance.json) records original file hashes.
- Destination: website PR88, engine/src/research_execution, dedicated tests and docs.
- Producer: unchanged daily main baseline
  0fdf0d94b6e70a2d672dd883ca0b0ee8c83a5936, the merge base of PR87.
  All topics/ files and pyproject.toml at this baseline are identical to PR87.
  The new package verifies installed producer modules/resources against its lock.
  It neither installs PR87 nor patches a daily checkout.

All six service modules and both dedicated test/acceptance scripts are preserved.
Namespace/import/packaging changes make them website-owned. app verifies the
producer before loading its Worker; logging includes the new namespace.
Execution storage, protocol and DB schema are unchanged. The website HTTP client,
account/quota/refund, explicit admin read-only access, exact 30-day owner access,
undeleted cold archives and UI behavior remain unchanged. Account and generation
environments stay independent.

The old daily internal API already had Idempotency-Key, durable request_keys,
background tasks, progress and downloads. PR87 did not first introduce duplicate
protection. This transfer preserves its reviewed execution reliability wrapper;
it does not switch to the old anonymous API or remove per-account authority.

## Later operation; no automatic production switch

This PR changes code, tests, CI, packaging and documentation. Existing listeners,
processes, state paths, sessions, OAuth/model/proxy settings and reports remain.
Never use the test providers at the real entry.

For a separately approved transition, build frontend, website and engine release
artifacts from the same clean website SHA. Verify all three receipts. Install the
website and engine wheels in separate environments; install the locked unchanged
daily program only into the engine environment. Preserve existing private config.

Keep ENGINE_DATA_DIR, server token and generation identity. The engine schema is
unchanged and needs no conversion. Stop the old engine, release exclusive ownership
and preserve a fresh consistent DB backup; never start two writers. Drain or resolve
in-flight work as appropriate. Interrupted running work keeps started=true and is
not replayed. Preserve queued work and permanent cancellation/cleanup facts.
Check startup/readiness and reconcile original IDs without new paid submissions,
then use the same internal HTTP origin. An empty DB or old snapshot cannot replace
known execution facts. Rollback must retain latest website deletion/usage facts.

No real service transition, main merge, DNS or Pages publication is performed by
this code migration. Public/private entry changes need their own reviewed operation.

## Validation boundary

Controlled suites cover authentication, immutable requests, deduplication, real
Worker compatibility, optional/missing PDF, actual rendered PDF, stage/started/finish
facts, interruption/restart, lost responses, offline history, cancellation and late
delivery, tampering, archive-before-ACK and permanent cleanup facts. Website
regressions retain current auth/CSRF/admin/retention/deletion/accounting coverage.
Installed source/wheel checks are separate from in-tree tests.

CI still needs existing DAILY_REPORT_ARTIFACT_TOKEN Contents read access to the
fixed daily program. No token is created or expanded. A missing credential fails
the required integration job before tests. Ordinary backend/frontend checks stay
independent. Local controlled passes do not establish CI or live model success.
See the PR for actual current results and outstanding external conditions.
