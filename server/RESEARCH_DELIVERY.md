# Website-owned studies and reliable execution delivery (T02)

The website owns study/job/report ownership, the one personal usage ledger,
all browser access checks, retention and deletion. The upstream repository owns
the research-query engine. This package imports only website modules, standard
libraries, FastAPI and httpx. There is no local model, upstream workbench,
ResearchWorker or run_query fallback.

Source: the existing research implementation at upstream
e485fd15571c5d7010518ff00352d37d8346ece4 (original T02 author commit 38e730a);
website common skeleton 3c9ed52059a83e4b4ac7e9012970f632c16cb17a.
The original upstream PR85 remains history. Complete website delivery is PR88;
auth is the website T01 module/PR89. Internal execution follows only
INTERNAL_EXECUTION_V1.md and the common engine_protocol.request_digest.

## Composition and compatibility

Exports: ResearchConfig, ResearchStore, ResearchService, RemoteDispatcher;
research.engine_client.EngineClient. Shared app/config are owned by T04.

~~~python
store = ResearchStore(
    absolute_database_path,
    member_resolver=auth.store.require_active_member,
    config=ResearchConfig(deletion_journal=latest_private_deletion_journal),
)
client = EngineClient(workbench_config.engine)  # None: history-only
dispatcher = RemoteDispatcher(store, client, clock=time)
service = ResearchService(
    store, member_dependency=require_member, admin_dependency=require_admin,
    worker=dispatcher,
)
app.include_router(service.router)
~~~

Initialize auth in the same website database first. The actual member resolver
uses the supplied connection, so membership/limits are re-read inside the same
BEGIN IMMEDIATE transaction as job creation, quota reservation, confirmation
key and outbox insertion. HTTP auth/CSRF is mandatory; the default dependency
denies access. No request accepts an owner. The dispatcher needs start/stop
under T04's process/data-directory lock. Logout does not stop accepted work.

All existing browser paths and DTOs are retained: studies and their jobs,
explicit retry, GET/HEAD report.html/pdf/json with download=1, personal usage,
admin queue and per-Beijing-acceptance-day usage. Admin has no report-reading
override. Report quality, generation status and missing PDF remain separate.
JSON/HTML/PDF are bytes of the same report, not three reports. JSON is served
without reserializing archived engine bytes; old stored report bytes are
unchanged. Public Pages/frontend files are not modified by this module.

## Acceptance, delivery and accounting

A website transaction stores one immutable execution identity (the job UUID),
common request digest, generation configuration, and fixed expiresAt alongside
the job/charge. No network request happens inside that transaction. Duplicate
confirmation and in-flight merging remain within the same owner/study. A
successful report is never implicitly reused; explicit generation/retry is a
new attempt, preserving old reports.

The durable outbox contains IDs, hashes and operational metadata, not a second
copy of the question/report. The question is read from its original owned job.
A persisted lease/token prevents concurrent dispatchers from applying stale
responses. Every uncertain retry GETs the same ID before PUTting the same
immutable request. It never creates another execution ID.

attempted is persisted before any possible sending. Timeout, unavailable
network, malformed response or a lone 404 is not proof of non-execution and
does not refund. Only an authenticated protocol rejection or terminal status
proving no start can refund once. A confirmed failure after start stays charged.
Deleting content preserves charges/confirmations. Creating a study costs no
generation quota; personal concurrency/daily limits aggregate all studies.

Metadata must match ID/digest/config and protocol version. revision and started
cannot regress; terminal states cannot become active again. Identical revision
cannot change its content. Repeated unchanged metadata does not fabricate a
fresh progress timestamp.

EngineClient uses the configured fixed origin only, no redirects or ambient
proxies, no browser Cookie/Origin (including injected server cookies), and
bounded response reads. Artifacts use fixed ID/allowlisted format endpoints;
arbitrary returned paths/URLs are rejected. Version=1, allowed UTF-8 HTML/JSON
or PDF type, Content-Length, ETag/SHA256 and bytes are verified. Each artifact
is bounded by the shared 64MiB limit. Missing PDF is valid; HTML+JSON are
required. The final website transaction rechecks binding, lease, membership,
revocations and expiry before archiving. Only after that commit is ACK sent.

## Restart, cancellation and deletion

Website restart resumes mapped work; recover_interrupted() is a compatibility
guard returning zero, never a policy that fails/re-executes remote tasks.
Engine interruption is applied only from an authenticated terminal snapshot.
Engine ACK clears bytes while preserving an execution tombstone. ACK loss is
safe: the website has already saved its report, then retries cleanup.
A cleared engine result missing from an old website backup is not regenerated.

Member disable blocks website access immediately. Unsent work does not dispatch;
in-flight work is cancelled on the trusted internal interface and reconciled.
Cancellation remains irreversible after re-enabling a member. A running
external call stops only at a safe engine boundary. Current/expired sessions
only affect access; logout does not request execution cancellation.

Deleted/expired records are rechecked before applying late results. The mapping
survives content deletion to finish cancellation/ACK. Parent deletion requires
terminal children. Report expiry uses actual engine finishedAt, not delayed
website download time. Study retention still protects active work/readable
reports. Due maintenance runs without a browser; capacity never evicts promised
reports early. Defaults remain configurable pilot suggestions (90-day report,
180-day study, 90-day audit, global capacity 10).

## Safe migration and recovery

wb_research_meta becomes 2; existing business columns, IDs, ledger, confirmation
keys, audit and file bytes remain. Global PRAGMA user_version is untouched.
The only new table is wb_research_deliveries. Upgrade is repeatable.
A queued/running legacy job lacking an execution mapping blocks migration.
Do not guess that it has not run. Drain the old scheduler or provide a separately
verified handoff before changing the real entry. Never run old/new schedulers
on the same business database.

The fsynced private append-only deletion JSONL still accepts all original v1
facts. New facts may add:

- execution: ID, requestDigest, generationConfig, expiresAt.
- confirmations: operation/key_hash/body_hash/target_id/study_id; no question.
- accounting: original acceptance day/time, IDs, charged/refunded/outcome.

These facts preserve cancellation, confirmation and known accounting even when
restoring a backup older than acceptance. Conflicts fail closed. A study
deletion records child facts first. Replaying a latest journal must not be
replaced by the journal from the old snapshot. Keep it for every restorable
backup. Legacy facts cannot retrospectively reconstruct information never
recorded; T04's source/backup equivalence checks remain required.

Old local-worker software refuses schema2 and is not a safe rollback. After
new acceptance, preserve the mapping/new records; do not restore an old snapshot
or let the old worker consume remote jobs. Session revocation, runtime metadata
and full migration checks belong to T01/T04. This module never opens the real
8767 database/config or changes real members, OAuth/DNS/model settings.

## Evidence and limits

The frozen synthetic v1 SQL fixture was generated by actual e485fd1 code, with
two owners/studies, three reports and deletion/refund facts. Its source commit,
SQL SHA256 and per-table hashes are in tests/fixtures/research_v1.json.
Tests verify unchanged old records/bytes/usage, old confirmation behavior and
legacy-active refusal without importing an upstream package.

Module tests use actual TCP/HTTP, two SQLite databases and a clearly controlled
v1 peer; no model call. Separate isolated acceptance ran the actual T04
internal-engine commit 4653ae11 with its unchanged original worker and explicit
controlled query/PDF providers. It covers lost confirmation, both restarts,
queued preservation, running interruption, disable/cancel boundaries, format
integrity, exactly-once refund/cleanup and offline history. These do not certify
real GitHub OAuth, a public fixed-domain trial or production migration.
The full T01/T02/T03/T04 website and actual-browser acceptance remains a
separate integration responsibility. Keep the module/complete PRs Draft until
those conditions are reviewed.
