"""Restartable website reconciler. A network timeout never becomes a new execution."""

import logging
import sqlite3
from threading import Event, Thread
from time import time

from .engine_client import TERMINAL, EngineError, EngineRejected

LOG = logging.getLogger(__name__)


class RemoteDispatcher:
    def __init__(self, store, client, *, clock=time):
        self.store, self.client, self.clock = store, client, clock
        config = client.config
        store.configure_execution(
            config.generation_config if config else None,
            config.request_ttl_seconds if config else None,
        )
        self.stopping, self.wake = Event(), Event()
        self.thread = Thread(target=self._run, name="website-research-dispatch", daemon=True)

    def start(self):
        self.thread.start()

    def notify(self):
        self.wake.set()

    def ready(self):
        return self.client.configured and self.thread.is_alive() and not self.stopping.is_set()

    def stop(self):
        self.stopping.set()
        self.wake.set()
        if self.thread.ident is not None:
            self.thread.join()

    def _run(self):
        while not self.stopping.is_set():
            self.wake.clear()
            try:
                worked = self.run_once()
            except Exception as exc:
                # Includes storage failures; never log response/request/exception text.
                LOG.error("Website research reconciliation unavailable (%s)", type(exc).__name__)
                worked = False
            if not worked:
                self.wake.wait(self.store.config.reconcile_interval_seconds)

    def run_once(self):
        if not self.client.configured:
            return False
        delivery = self.store.claim_delivery()
        if delivery is None:
            return False
        job_id, token, error = delivery["job_id"], delivery["lease_token"], None
        try:
            prepared = self.store.prepare_delivery(job_id, token)
            if prepared is None:
                return True
            row, payload, action = prepared
            execution_id, digest, config = (
                row["execution_id"],
                row["request_digest"],
                row["generation_config"],
            )
            if action == "ack":
                snapshot = self.client.ack(execution_id, digest, config)
            elif action == "cancel":
                snapshot = self.client.cancel(execution_id, digest, config)
            else:
                snapshot = self.client.get(execution_id, digest, config)
                if snapshot is None:
                    # Recheck membership after GET, before any possible PUT.
                    prepared = self.store.prepare_delivery(job_id, token)
                    if prepared is None:
                        return True
                    row, payload, action = prepared
                    snapshot = (
                        self.client.cancel(execution_id, digest, config)
                        if action == "cancel"
                        else self.client.ack(execution_id, digest, config)
                        if action == "ack"
                        else self.client.submit(execution_id, payload)
                    )
            needs_archive = self.store.record_snapshot(job_id, token, snapshot)
            if needs_archive:
                artifacts = self.client.artifacts(snapshot)
                self.store.archive_result(job_id, token, snapshot, artifacts)
            final = self.store.prepare_delivery(job_id, token)
            if final is not None and final[0]["finalized"] and snapshot["status"] in TERMINAL:
                # ACK is strictly after the archive/failure/revocation transaction.
                if snapshot["status"] != "cleared":
                    snapshot = self.client.ack(execution_id, digest, config)
                    self.store.record_snapshot(job_id, token, snapshot)
                self.store.mark_cleaned(job_id, token, snapshot)
        except EngineRejected as exc:
            self.store.record_rejection(job_id, token, exc)
        except EngineError as exc:
            error = exc.code
        except sqlite3.Error:
            error = "storage_unavailable"
        finally:
            self.store.release_delivery(job_id, token, error=error)
        return True
