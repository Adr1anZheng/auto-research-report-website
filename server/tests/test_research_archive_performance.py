"""Measured controlled large-report reads and indexed small metadata pages."""

import json
import time
import tracemalloc
from uuid import uuid4

import pytest
from test_research import env as source_env

from research_workbench.research.schema import JOB_SELECT


@pytest.fixture
def env(tmp_path):
    yield from source_env.__wrapped__(tmp_path)


def rchar():
    with open("/proc/self/io") as stream:
        return int(next(line.split()[1] for line in stream if line.startswith("rchar:")))


def test_measured_large_report_metadata_pages_and_selected_format_io(env, tmp_path, monkeypatch):
    study = env.study()
    job = env.job(study)
    env.accept(job)
    env.engine.complete(job["id"])
    report = json.loads(env.engine.row(job["id"])["structured"])
    report["controlledLargePayload"] = "x" * (8 * 1024 * 1024)
    raw_json = json.dumps(report).encode()
    html = b"<p>" + b"h" * (8 * 1024 * 1024) + b"</p>"
    pdf = b"%PDF-" + b"p" * (4 * 1024 * 1024)
    with env.engine.conn() as c:
        c.execute(
            "UPDATE executions SET structured=?,html=?,pdf=? WHERE id=?",
            (raw_json, html, pdf, job["id"]),
        )
    env.tick()
    assert env.store.get_job("A", study["id"], job["id"])["status"] == "complete"
    with env.store._connection(write=True) as c:
        # Synthetic retained history with the final v3 small SQLite rows.
        c.executemany(
            """INSERT INTO wb_research_jobs
            (id,study_id,owner_user_id,number,query,days,fingerprint,model_json,status,created_at,updated_at,finished_at,error_code)
            VALUES (?,?,'A',?,'controlled history',30,'controlled','null','failed',?,?,?,'generation_failed')""",
            (
                (str(uuid4()), study["id"], number, env.clock[0], env.clock[0], env.clock[0])
                for number in range(2, 2002)
            ),
        )
    calls = []
    original = env.store.files.open

    def tracked(*args, **kwargs):
        calls.append(kwargs["fmt"])
        return original(*args, **kwargs)

    monkeypatch.setattr(env.store.files, "open", tracked)
    tracemalloc.start()
    start = time.perf_counter()
    io_before = rchar()
    assert env.store.list_jobs("A", study["id"])["total"] == 2001
    env.store.list_studies("A")
    env.store.admin_records("M")
    env.store.admin_reports("M")
    env.store.list_archives("A")
    metadata_seconds = time.perf_counter() - start
    metadata_rchar = rchar() - io_before
    _, metadata_peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    assert calls == [] and metadata_peak < 2 * 1024 * 1024
    with env.store._connection() as c:
        job_plan = [
            tuple(r)
            for r in c.execute(
                "EXPLAIN QUERY PLAN "
                + JOB_SELECT
                + "WHERE j.owner_user_id=? AND j.study_id=? ORDER BY j.number DESC LIMIT ? OFFSET ?",
                ("A", study["id"], 20, 0),
            )
        ]
        archive_plan = [
            tuple(r)
            for r in c.execute(
                "EXPLAIN QUERY PLAN SELECT report_id FROM wb_research_reports WHERE archived_at IS NULL AND delete_requested_at IS NULL AND user_readable_until<=? ORDER BY user_readable_until,report_id LIMIT 100",
                (env.clock[0],),
            )
        ]
    assert any("wb_research_jobs_page" in str(r) for r in job_plan)
    assert any("wb_reports_archive_due" in str(r) for r in archive_plan)
    tracemalloc.start()
    start = time.perf_counter()
    io_before = rchar()
    received = 0
    stream, _ = env.store.open_artifact("A", job["id"], "html", study_id=study["id"])
    with stream:
        for chunk in iter(lambda: stream.read(65536), b""):
            received += len(chunk)
    selected_seconds = time.perf_counter() - start
    selected_rchar = rchar() - io_before
    _, selected_peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    assert calls == ["html"] and received == len(html) and selected_peak < 1024 * 1024
    before = rchar()
    stream, _ = env.store.open_artifact("A", job["id"], "pdf", study_id=study["id"], head=True)
    stream.close()
    head_rchar = rchar() - before
    assert head_rchar < len(pdf)
    metrics = dict(
        controlled=True,
        historicalJobs=2001,
        htmlBytes=len(html),
        jsonBytes=len(raw_json),
        pdfBytes=len(pdf),
        metadata=dict(
            seconds=metadata_seconds,
            logicalReadBytes=metadata_rchar,
            peakPythonBytes=metadata_peak,
            artifactOpens=0,
        ),
        selectedHtml=dict(
            seconds=selected_seconds,
            logicalReadBytes=selected_rchar,
            bytesDelivered=received,
            peakPythonBytes=selected_peak,
        ),
        pdfHeadLogicalReadBytes=head_rchar,
        jobQueryPlan=job_plan,
        archiveQueryPlan=archive_plan,
    )
    (tmp_path / "metrics.json").write_text(json.dumps(metrics, indent=2))
    print(json.dumps(metrics))
