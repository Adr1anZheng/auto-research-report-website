"""Durable publish intent -> immutable files -> short catalog commit -> engine ACK."""

from uuid import uuid4

from ..archive_contract import ARCHIVE_POLICY_VERSION, ONLINE_REPORT_SECONDS
from .common import _json
from .engine_client import EngineError, validate_snapshot
from .files import ArtifactCancelled, ArtifactFileError


def _owner_kb_generation(conn, owner):
    row = conn.execute(
        "SELECT kb_generation FROM wb_agent_meta WHERE owner_user_id=?", (owner,)
    ).fetchone()
    return row[0] if row and type(row[0]) is int and row[0] >= 1 else 1


def _outbox_source_version(version):
    if type(version) is int and 1 <= version <= 2**63 - 1:
        return version
    if isinstance(version, str) and version.isascii() and version.isdecimal():
        try:
            number = int(version)
            if 1 <= number <= 2**63 - 1:
                return number
        except ValueError:
            pass
    return 1


def _enqueue_catalog_outbox(conn, owner, identity, version, now, *, kind, event_key):
    if not conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='wb_agent_outbox'"
    ).fetchone():
        return
    conn.execute(
        """INSERT OR IGNORE INTO wb_agent_outbox
        (event_id,event_key,owner_user_id,kind,source_type,source_id,source_version,
         kb_generation,state,next_at,created_at) VALUES (?,?,?,?,?,?,?,?,'pending',?,?)""",
        (
            str(uuid4()),
            event_key,
            owner,
            kind,
            "report",
            identity,
            _outbox_source_version(version),
            _owner_kb_generation(conn, owner),
            now,
            now,
        ),
    )


def _enqueue_report_ready_outbox(conn, owner, identity, version, now):
    _enqueue_catalog_outbox(
        conn,
        owner,
        identity,
        version,
        now,
        kind="report_ready",
        event_key=f"report_ready:{identity}:{version}",
    )


def install_catalog(
    conn, job, *, study_name, generation_config, finished, now, metadata, references
):
    """Caller holds a short writer and has checked ownership/revocation."""
    identity = job["id"]
    quality = metadata["quality"]
    version = metadata["report_version"]
    cutoff = finished + ONLINE_REPORT_SECONDS
    old = conn.execute(
        "SELECT report_version,delete_requested_at FROM wb_research_reports WHERE report_id=?",
        (identity,),
    ).fetchone()
    if old is not None:
        if old["report_version"] != version or old["delete_requested_at"] is not None:
            raise EngineError("engine_artifact_invalid")
        _enqueue_report_ready_outbox(conn, job["owner_user_id"], identity, version, now)
        return
    conn.execute(
        """INSERT INTO wb_research_reports
        (report_id,job_id,owner_user_id,study_id,job_number,study_name_snapshot,query_snapshot,days,
         generation_config_identity,report_version,finished_at,user_readable_until,visibility_days,policy_version,
         archive_state,archived_at,content_state,synthesis_status,review_status,quality_summary_json,coverage_json,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,30,?,?,?,'ready',?,?,?,?,?,?)""",
        (
            identity,
            identity,
            job["owner_user_id"],
            job["study_id"],
            job["number"],
            study_name,
            job["query"],
            job["days"],
            generation_config,
            version,
            finished,
            cutoff,
            ARCHIVE_POLICY_VERSION,
            "archived" if cutoff <= now else "online",
            now if cutoff <= now else None,
            quality["synthesisStatus"],
            quality["reviewStatus"],
            _json(quality),
            _json(metadata["coverage"]),
            now,
            now,
        ),
    )
    for fmt, item in references.items():
        conn.execute(
            """INSERT INTO wb_research_artifacts
            (report_id,format,artifact_version,storage_id,storage_key,byte_length,sha256,content_type,state,created_at)
            VALUES (?,?,?,?,?,?,?,?,'ready',?)""",
            (
                identity,
                fmt,
                item["version"],
                item["storage_id"],
                item["storage_key"],
                item["bytes"],
                item["sha256"],
                item["contentType"],
                now,
            ),
        )
    conn.execute(
        """UPDATE wb_research_jobs SET status='complete',stage=NULL,updated_at=?,finished_at=?,report_id=?,
        report_expires_at=?,report_json=NULL,html=NULL,pdf=NULL,report_version=?,synthesis_status=?,review_status=?,
        error_code=NULL,retryable=0 WHERE id=?""",
        (
            now,
            finished,
            identity,
            cutoff,
            version,
            quality["synthesisStatus"],
            quality["reviewStatus"],
            identity,
        ),
    )

    _enqueue_report_ready_outbox(conn, job["owner_user_id"], identity, version, now)


def _current(store, conn, job_id, token, snapshot):
    delivery = store._lease(conn, job_id, token)
    if delivery is None:
        return None
    if (
        delivery["finalized"]
        or delivery["cancel_requested"]
        or snapshot["status"] != "complete"
        or snapshot["revision"] != delivery["remote_revision"]
    ):
        return None
    # Preserve exact accepted revision/digest, including after response-loss/restart.
    from .delivery import _fingerprint

    if _fingerprint(snapshot) != delivery["snapshot_hash"]:
        return None
    validate_snapshot(
        snapshot,
        delivery["execution_id"],
        delivery["request_digest"],
        delivery["generation_config"],
    )
    job = store._delivery_job(conn, delivery)
    if (
        job is None
        or store._revoked(conn, job_id, delivery["study_id"])
        or not store._eligible_delivery(conn, delivery)
    ):
        return None
    return delivery, job


def publish_result(store, job_id, token, snapshot, artifacts):
    manifest = snapshot["artifacts"]
    store.files.manifest(manifest)
    with store._connection(write=True) as conn:
        current = _current(store, conn, job_id, token, snapshot)
        if current is None:
            return False
        delivery, job = current
        op = dict(
            store._operation(
                conn,
                "publish",
                job_id,
                delivery["owner_user_id"],
                delivery["study_id"],
                manifest=manifest,
                execution_id=delivery["execution_id"],
            )
        )
        conn.execute(
            "UPDATE wb_artifact_operations SET state='running',attempts=attempts+1,lease_token=?,lease_until=?,updated_at=? WHERE operation_id=?",
            (
                token,
                store.clock() + store.config.delivery_lease_seconds,
                store.clock(),
                op["operation_id"],
            ),
        )
    if callable(artifacts):
        fetch_chunks = artifacts
    else:
        if not isinstance(artifacts, dict) or set(artifacts) != set(manifest):
            raise EngineError("engine_artifact_invalid")

        def fetch_chunks(fmt):
            return iter((artifacts[fmt],))

    def cancelled():
        with store._connection() as conn:
            return _current(store, conn, job_id, token, snapshot) is None

    def verified(version):
        with store._connection(write=True) as conn:
            if _current(store, conn, job_id, token, snapshot) is None:
                raise ArtifactCancelled()
            old = conn.execute(
                "SELECT report_version FROM wb_artifact_operations WHERE operation_id=?",
                (op["operation_id"],),
            ).fetchone()[0]
            if old is not None and old != version:
                raise ArtifactFileError("artifact_integrity_failed")
            conn.execute(
                "UPDATE wb_artifact_operations SET report_version=?,updated_at=? WHERE operation_id=?",
                (version, store.clock(), op["operation_id"]),
            )

    def commit(references, metadata):
        with store._connection(write=True) as conn:
            current = _current(store, conn, job_id, token, snapshot)
            if current is None:
                raise ArtifactCancelled()
            delivery, job = current
            study = conn.execute(
                "SELECT name FROM wb_research_studies WHERE id=? AND owner_user_id=?",
                (job["study_id"], job["owner_user_id"]),
            ).fetchone()
            if study is None:
                raise ArtifactCancelled()
            now = store.clock()
            install_catalog(
                conn,
                job,
                study_name=job["study_name_snapshot"] or study[0],
                generation_config=delivery["generation_config"],
                finished=snapshot["finishedAt"],
                now=now,
                metadata=metadata,
                references=references,
            )
            conn.execute(
                "UPDATE wb_research_usage SET outcome='complete' WHERE job_id=?", (job_id,)
            )
            conn.execute(
                "UPDATE wb_research_studies SET updated_at=? WHERE id=?", (now, job["study_id"])
            )
            conn.execute("UPDATE wb_research_deliveries SET finalized=1 WHERE job_id=?", (job_id,))
            conn.execute(
                "UPDATE wb_artifact_operations SET state='complete',manifest_json='{}',lease_token=NULL,lease_until=NULL,error_code=NULL,updated_at=? WHERE operation_id=?",
                (now, op["operation_id"]),
            )
            store._audit(
                conn,
                "system",
                "job.complete",
                job["study_id"],
                job_id,
                target=job["owner_user_id"],
                system=True,
            )
            return True

    try:
        return store.files.publish(
            job_id,
            op["operation_id"],
            manifest,
            fetch_chunks,
            cancelled=cancelled,
            verified=verified,
            commit=commit,
            known_version=op["report_version"],
        )
    except ArtifactCancelled:
        with store._connection(write=True) as conn:
            delivery = conn.execute(
                "SELECT * FROM wb_research_deliveries WHERE job_id=?", (job_id,)
            ).fetchone()
            if delivery and (
                delivery["cancel_requested"]
                or store._revoked(conn, job_id, delivery["study_id"])
                or not store._eligible_delivery(conn, delivery)
            ):
                job = store._delivery_job(conn, delivery)
                store._finish_failure(
                    conn,
                    job,
                    "member_inactive",
                    started=snapshot["started"],
                    finished_at=snapshot["finishedAt"],
                )
                conn.execute(
                    "UPDATE wb_research_deliveries SET finalized=1,cancel_requested=1 WHERE job_id=?",
                    (job_id,),
                )
                store._operation(
                    conn, "purge", job_id, delivery["owner_user_id"], delivery["study_id"]
                )
                conn.execute(
                    "UPDATE wb_artifact_operations SET state='complete',manifest_json='{}',report_version=NULL,lease_token=NULL,lease_until=NULL WHERE operation_id=?",
                    (op["operation_id"],),
                )
            else:
                conn.execute(
                    "UPDATE wb_artifact_operations SET state='pending',lease_token=NULL,lease_until=NULL,next_at=? WHERE operation_id=? AND lease_token=?",
                    (
                        store.clock() + store.config.reconcile_interval_seconds,
                        op["operation_id"],
                        token,
                    ),
                )
        return False
    except (ArtifactFileError, OSError):
        with store._connection(write=True) as conn:
            conn.execute(
                "UPDATE wb_artifact_operations SET state='pending',lease_token=NULL,lease_until=NULL,error_code='artifact_unavailable',next_at=?,updated_at=? WHERE operation_id=? AND lease_token=?",
                (
                    store.clock() + store.config.reconcile_interval_seconds,
                    store.clock(),
                    op["operation_id"],
                    token,
                ),
            )
        raise EngineError("engine_artifact_invalid") from None
