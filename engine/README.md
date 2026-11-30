# Website-owned internal research execution service v1

This separate Python process belongs to the website repository. It contains the
HTTP adapter, execution SQLite, protocol, runner and safe logging migrated from
daily PR87 at 16a8b5392eeb56e6de9755d2a72e7e3065be454c.
[Migration provenance and operating boundary](MIGRATION.md) records the exact source.

ResearchWorker, run_query, html_report and render_pdf remain in the unchanged daily
program at 0fdf0d94b6e70a2d672dd883ca0b0ee8c83a5936. No daily PR87 service package,
website account package or copied generation algorithm is required. The packaged
producer-lock.json checks all 253 producer code/resource files before opening an
execution database or listener. Modified producers, including an old internal_engine
package, are refused. The website in ../server installs without this package,
the daily program or SAGE. Browser requests still go only to the website.

## Separate installation and startup

Use Python 3.11+ in an engine-only virtual environment. From the website checkout,
install the producer extra with existing read access to the daily repository:

~~~sh
python3 -m venv /absolute/new/engine-venv
/absolute/new/engine-venv/bin/python -m pip install './engine[producer]'
~~~

Or use a clean daily checkout at the fixed baseline:

~~~sh
git -C /absolute/daily-program rev-parse HEAD
git -C /absolute/daily-program status --porcelain
# HEAD must be 0fdf0d94b6e70a2d672dd883ca0b0ee8c83a5936; status must be empty.
/absolute/new/engine-venv/bin/python -m pip install '/absolute/daily-program[api]' ./engine
/absolute/new/engine-venv/bin/python -m pip check
/absolute/new/engine-venv/bin/python -I -c 'from research_execution.producer import verify_producer; print(verify_producer())'
/absolute/new/engine-venv/bin/research-execution --config /absolute/private/engine.json --check
/absolute/new/engine-venv/bin/research-execution --config /absolute/private/engine.json --port 8768
~~~

The runner binds 127.0.0.1 only, one process, without an access log. --check imports
the real query dependencies without opening state, listening or making a model
request. It does not test model access/quality or optional PDF font health.
Set TOPIC_PDF_FONT to an available CJK TrueType font for production.
From clean source, create an engine wheel and immutable source/producer receipt:

~~~sh
python3 engine/scripts/build-engine.py --output /absolute/new/engine-release
~~~

The private mode 0600 JSON retains ENGINE_DATA_DIR, ENGINE_SERVER_TOKEN (32+ ASCII
characters), ENGINE_GENERATION_CONFIG, RESEARCH_MODEL_BACKEND and its existing
model credential. ENGINE_MAX_ACTIVE and ENGINE_MINIMUM_FREE_BYTES keep their
meaning. Model backends/algorithms stay in the fixed daily program. OAuth, session
and membership settings are refused. Explicit HTTP_PROXY, HTTPS_PROXY, ALL_PROXY,
NO_PROXY, lowercase variants and TLS settings are supported; ambient settings are
discarded. Never put these settings in VITE, public files, logs or Git. Change the
immutable configuration identity when the generation preset changes.

## Protocol and persistence

The [unchanged internal v1 contract](../server/INTERNAL_EXECUTION_V1.md) requires
one server Authorization credential and rejects Origin/Cookie even with the token.
No CORS, anonymous fallback or browser login routes. Existing website
WORKBENCH_ENGINE_ORIGIN/TOKEN/GENERATION_CONFIG remain valid; its HTTP client and UI
need no change for this ownership migration.

PUT of the same UUID/digest returns its original execution; changed input conflicts.
A lost response stays UNKNOWN until the website reconciles the same ID. started,
stages, original finish time and monotonic revisions persist. Restart keeps queued
work and marks old running work interrupted without replay. Cancellation reserves
unknown IDs and discards late output. Started attempts cannot become unstarted refunds.

HTML/JSON and an actually produced optional PDF have immutable size/type/hash
metadata. The website validates and durably archives all formats before ACK.
ACK clears terminal payload/bytes while retaining identity/digest/started/finish
facts. Cancelled/cleared IDs cannot regenerate or resurrect deleted reports.
The two-table executions.sqlite3, private directory, instance lock and initialized
marker are unchanged. Website account data remains separate.

Back up execution facts consistently and preserve tombstones. Do not restore an old
engine DB to replay newer website mappings. [MIGRATION.md](MIGRATION.md) describes
a later offline transition; this code change does not switch existing services.

## Controlled verification

Install ./engine[dev] and fixed producer[api] in the engine environment; install
./server[dev] in a separate website environment:

~~~sh
/absolute/engine-venv/bin/python -m pytest -c engine/pyproject.toml engine/tests
RESEARCH_ENGINE_PYTHON=/absolute/engine-venv/bin/python /absolute/site-venv/bin/python -m pytest -c server/pyproject.toml server/tests/test_site_engine_integration.py
~~~

Tests run both services over actual loopback TCP with isolated synthetic identities
and state. Fault tests use the original Worker with controlled query/PDF providers.
An additional installed-runner path executes unchanged run_query, retrieval parsing,
synthesis/review, HTML and ReportLab PDF while controlling only external HTTP responses.
Its synthetic model approval is a fixture result, not model-quality evidence.
The bundled test font produces a real PDF but does not validate CJK layout.
No real OAuth, paid research, production state or external model access is tested.
The acceptance scripts are test-only and must never serve a real entry.
