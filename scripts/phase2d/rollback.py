"""Nine-step offline rollback with durable latest-fact preservation and replay."""

import hashlib
import json
import math
import os
import time
from pathlib import Path

if __package__:
    from . import _common as c
else:
    import _common as c

STEPS = (
    "quiesce_writes",
    "preserve_latest_facts",
    "validate_backup_manifest",
    "restore_release_and_config",
    "restore_multidb_and_purge_sidecars",
    "replay_irreversible_facts",
    "repair_permissions",
    "verify_and_release",
    "emit_receipt",
)


def journal_records(file):
    """Validate entire framed or legacy journal before any destructive restore."""
    result = []
    with file.open("rb") as stream:
        while raw := stream.readline(1048577):
            c.require(len(raw) <= 1048576 and raw.endswith(b"\n"), "journal_truncated")
            if not raw.strip():
                continue
            value = json.loads(raw)
            c.require(isinstance(value, dict), "journal_invalid")
            if "fact" in value:
                version = (
                    "privateJournalVersion"
                    if "privateJournalVersion" in value
                    else "journalVersion"
                )
                c.require(
                    set(value) == {version, "bytes", "sha256", "fact"}
                    and type(value[version]) is int
                    and value[version] == 1,
                    "journal_frame",
                )
                payload = json.dumps(
                    value["fact"],
                    ensure_ascii=False,
                    sort_keys=True,
                    separators=(",", ":"),
                ).encode()
                c.require(
                    len(payload) == value["bytes"]
                    and hashlib.sha256(payload).hexdigest() == value["sha256"],
                    "journal_checksum",
                )
                fact = value["fact"]
            else:
                fact = value
            c.require(
                isinstance(fact, dict)
                and {"kind", "objectId", "ownerUserId", "at"} <= fact.keys(),
                "journal_fact",
            )
            c.require(
                fact["kind"]
                in {
                    "report",
                    "study",
                    "job",
                    "conversation",
                    "note",
                    "memory",
                    "session",
                    "kb_node",
                    "pat",
                    "role_epoch",
                    "member",
                },
                "journal_kind",
            )
            c.require(
                all(
                    isinstance(fact[k], str) and 0 < len(fact[k]) <= 200
                    for k in ("objectId", "ownerUserId")
                )
                and type(fact["at"]) in {int, float}
                and math.isfinite(fact["at"])
                and fact["at"] >= 0,
                "journal_fact",
            )
            result.append((raw, fact))
    return result


def journals(root):
    # Chained v4 logs are verified/merged by Track 1, never legacy-parsed or rewritten.
    return [
        p
        for p in c.tree(root)
        if p.is_file() and p.suffix == ".jsonl" and p.name != "revocations.jsonl"
    ]


def merge_journals(source, target):
    count = 0
    for file in journals(source):
        dest = target / file.relative_to(source)
        old = journal_records(dest) if dest.exists() else []
        records = journal_records(file)
        seen = {json.dumps(fact, sort_keys=True) for _, fact in old}
        raw = dest.read_bytes() if dest.exists() else b""
        for line, fact in records:
            key = json.dumps(fact, sort_keys=True)
            if key not in seen:
                raw += line
                seen.add(key)
                count += 1
        c.atomic(dest, raw)
    return count


def rows(conn, table):
    return (
        [dict(row) for row in conn.execute(f"SELECT * FROM {c.ident(table)}")]
        if table in c.tables(conn)
        else []
    )


def merge_table(conn, source, table):
    """Latest accounting snapshots replace matching identities, never REPLACE/FK-delete."""
    records = rows(source, table)
    if not records:
        return 0
    c.require(table in c.tables(conn), "rollback_schema_incompatible")
    cols = c.columns(conn, table)
    c.require(set(records[0]) <= cols, "rollback_columns_incompatible")
    primary = [
        r[1]
        for r in sorted(
            conn.execute(f"PRAGMA table_info({c.ident(table)})"), key=lambda r: r[5]
        )
        if r[5]
    ]
    c.require(primary, "replay_identity_missing")
    keys = list(records[0])
    names = ",".join(map(c.ident, keys))
    update = ",".join(
        f"{c.ident(k)}=excluded.{c.ident(k)}" for k in keys if k not in primary
    )
    sql = (
        f"INSERT INTO {c.ident(table)}({names}) VALUES({','.join('?' for _ in keys)}) ON CONFLICT({','.join(map(c.ident, primary))}) DO "
        + ("UPDATE SET " + update if update else "NOTHING")
    )
    conn.executemany(sql, [tuple(row[k] for k in keys) for row in records])
    return len(records)


def replay_auth(conn, latest):
    members = {r["user_id"]: r for r in rows(latest, "wb_auth_members")}
    changed = 0
    for old in rows(conn, "wb_auth_members"):
        new = members.get(old["user_id"])
        if not new:
            conn.execute(
                "UPDATE wb_auth_members SET status='disabled' WHERE user_id=?",
                (old["user_id"],),
            )
            changed += 1
            continue
        values = {
            "status": "disabled"
            if "disabled" in {old["status"], new["status"]}
            else new["status"]
        }
        for key in ("authz_version", "role_epoch"):
            if key in new:
                c.require(key in old, "auth_epoch_schema_incompatible")
                values[key] = max(old[key], new[key])
        for key in ("role", "is_admin"):
            if key in new and key in old:
                values[key] = new[key]
        conn.execute(
            "UPDATE wb_auth_members SET "
            + ",".join(f"{c.ident(k)}=?" for k in values)
            + " WHERE user_id=?",
            (*values.values(), old["user_id"]),
        )
        changed += 1
    for table, key in (
        ("wb_auth_sessions", "token_hash"),
        ("wb_notes_tokens", "token_id"),
    ):
        new_rows = {row[key]: row for row in rows(latest, table)}
        for old in rows(conn, table):
            new = new_rows.get(old[key])
            if not new or new.get("revoked_at") is not None:
                conn.execute(
                    f"UPDATE {table} SET revoked_at=COALESCE(revoked_at,?) WHERE {key}=?",
                    ((new or {}).get("revoked_at") or time.time(), old[key]),
                )
                changed += 1
    # Never resurrect a password rotated or disabled after the backup.
    credentials = {r["user_id"]: r for r in rows(latest, "wb_auth_local_credentials")}
    for old in rows(conn, "wb_auth_local_credentials"):
        new = credentials.get(old["user_id"])
        if not new:
            conn.execute(
                "UPDATE wb_auth_local_credentials SET disabled_at=COALESCE(disabled_at,?) WHERE user_id=?",
                (time.time(), old["user_id"]),
            )
    merge_table(conn, latest, "wb_auth_local_credentials")
    # Pending OAuth exchanges/invitations cannot safely cross rollback.
    for table in ("wb_auth_oauth", "wb_auth_invitations", "wb_auth_notices"):
        if table in c.tables(conn):
            conn.execute(f"DELETE FROM {table}")
    return changed


def private_delete(conn, kind, object_id, at):
    target = {
        "note": ("highlight_notes", "note_id"),
        "memory": ("agent_memories", "memory_id"),
        "session": ("agent_sessions", "session_id"),
        "kb_node": ("kb_nodes", "node_id"),
    }
    table, key = target[kind]
    if kind == "kb_node":
        conn.execute("DELETE FROM kb_nodes WHERE node_id=?", (object_id,))
    else:
        values = {"deleted_at": at}
        if kind == "note":
            values.update(highlight_text="", note_markdown="")
        if kind == "memory":
            values.update(body="", source_refs_json="[]", state="retracted")
        if kind == "session":
            values.update(
                title="",
                summary="",
                notepad_json="{}",
                cold_storage_key=None,
                cold_sha256=None,
            )
            turns = [
                r[0]
                for r in conn.execute(
                    "SELECT turn_id FROM agent_turns WHERE session_id=?", (object_id,)
                )
            ]
            for turn in turns:
                conn.execute("DELETE FROM agent_turn_events WHERE turn_id=?", (turn,))
                conn.execute("DELETE FROM agent_tool_calls WHERE turn_id=?", (turn,))
            conn.execute(
                "UPDATE agent_messages SET body='',source_refs_json='[]' WHERE session_id=?",
                (object_id,),
            )
            conn.execute(
                "UPDATE agent_memories SET body='',state='retracted',deleted_at=COALESCE(deleted_at,?),source_refs_json='[]' WHERE session_id=?",
                (at, object_id),
            )
        conn.execute(
            f"UPDATE {table} SET "
            + ",".join(f"{k}=?" for k in values)
            + f" WHERE {key}=?",
            (*values.values(), object_id),
        )
        conn.execute(f"DELETE FROM kb_nodes WHERE {key}=?", (object_id,))
    conn.execute(
        "INSERT INTO kb_tombstones VALUES(?,?,1,1,?) ON CONFLICT(source_type,source_id) DO UPDATE SET permanently_blocked=1",
        (kind, object_id, at),
    )
    conn.execute(
        "UPDATE kb_sources SET state='deleted',title='' WHERE source_type=? AND source_id=?",
        (kind, object_id),
    )


def replay_private(data, preserved, facts):
    from research_workbench.agent_storage import UserKBStore, purge_deleted_report

    count = 0
    root = data / "private-agents"
    if not root.exists():
        return count
    store = UserKBStore(data)
    try:
        for owner in sorted(root.iterdir()):
            if not owner.is_dir() or not (owner / "agent_kb.sqlite3").exists():
                continue
            current = preserved / "private-agents" / owner.name / "agent_kb.sqlite3"
            c.require(current.exists(), "latest_owner_snapshot_missing")
            pending = {
                (f["kind"], f["objectId"]): f["at"]
                for f in facts
                if f["ownerUserId"] == owner.name
                and f["kind"] in {"report", "note", "memory", "session", "kb_node"}
            }
            with c.db(current) as latest, store.transaction(owner.name) as conn:
                for table, key, kind in (
                    ("highlight_notes", "note_id", "note"),
                    ("agent_memories", "memory_id", "memory"),
                    ("agent_sessions", "session_id", "session"),
                    ("kb_nodes", "node_id", "kb_node"),
                ):
                    new = {r[key]: r for r in rows(latest, table)}
                    for old in rows(conn, table):
                        row = new.get(old[key])
                        if (
                            not row
                            or row.get("deleted_at") is not None
                            or row.get("state") == "retracted"
                        ):
                            pending[kind, old[key]] = (row or {}).get(
                                "deleted_at"
                            ) or time.time()
                for row in rows(latest, "kb_tombstones"):
                    if row["permanently_blocked"]:
                        c.require(
                            row["source_type"]
                            in {
                                "report",
                                "note",
                                "memory",
                                "session",
                                "kb_node",
                                "node",
                            },
                            "tombstone_kind_unknown",
                        )
                        kind = (
                            "kb_node"
                            if row["source_type"] == "node"
                            else row["source_type"]
                        )
                        pending[kind, row["source_id"]] = row["deleted_at"]
                for (kind, identity), at in pending.items():
                    if kind != "report":
                        private_delete(conn, kind, identity, at)
                        count += 1
                generation = latest.execute(
                    "SELECT kb_generation FROM agent_kb_meta"
                ).fetchone()[0]
                conn.execute(
                    "UPDATE agent_kb_meta SET kb_generation=MAX(kb_generation,?)+1,change_seq=change_seq+1",
                    (generation,),
                )
                # Cold content follows the latest snapshot, never an older compressed payload.
                latest_sessions = {
                    r["session_id"]: r for r in rows(latest, "agent_sessions")
                }
                for old in rows(conn, "agent_sessions"):
                    new = latest_sessions.get(old["session_id"])
                    if new and old["deleted_at"] is None:
                        conn.execute(
                            "UPDATE agent_sessions SET cold_storage_key=?,cold_sha256=?,archived_at=? WHERE session_id=?",
                            (
                                new["cold_storage_key"],
                                new["cold_sha256"],
                                new["archived_at"],
                                old["session_id"],
                            ),
                        )
            for archive in owner.rglob("*.jsonl.gz"):
                archive.unlink()
            latest_owner = current.parent
            for archive in latest_owner.rglob("*.jsonl.gz"):
                c.atomic(
                    owner / archive.relative_to(latest_owner), archive.read_bytes()
                )
            for (kind, identity), at in pending.items():
                if kind == "report":
                    purge_deleted_report(
                        store, owner.name, identity, now=at, write_private_journal=False
                    )
                    count += 1
            with store.transaction(owner.name) as conn:
                # Rebuild FTS after deletion so shadow tables cannot expose removed text.
                conn.execute("INSERT INTO kb_nodes_fts(kb_nodes_fts) VALUES('rebuild')")
    finally:
        store.pool.close_all()
    return count


def native_replay(data, revocations, backup, artifacts=None, args=None):
    return c.native_recovery(
        data, revocations, artifacts, replay=True, backup_dir=backup, args=args
    )


def replay(data, preserved, facts):
    database = data / "workbench.sqlite3"
    with c.db(preserved / "workbench.sqlite3") as latest:
        if "wb_agent_meta" in c.tables(latest):
            with c.db(database) as old:
                needs_migration = "wb_agent_meta" not in c.tables(old)
            if needs_migration:
                from research_workbench.agent_storage.control_schema import (
                    migrate_control_plane_to_v4,
                )

                migrate_control_plane_to_v4(database)
        with c.db(database, readonly=False) as conn, conn:
            auth_count = replay_auth(conn, latest)
            accounting = 0
            # Parent rows precede children. Latest job/usage/delivery state prevents reruns/refunds.
            for table in (
                "wb_research_studies",
                "wb_research_jobs",
                "wb_research_usage",
                "wb_research_deliveries",
                "wb_agent_meta",
                "wb_agent_usage_ledger",
                "wb_agent_calls",
                "wb_research_tombstones",
            ):
                accounting += merge_table(conn, latest, table)
            for fact in facts:
                kind, identity, at = fact["kind"], fact["objectId"], fact["at"]
                if kind in {"role_epoch", "member"}:
                    if kind == "member":
                        conn.execute(
                            "UPDATE wb_auth_members SET status='disabled' WHERE user_id=?",
                            (identity,),
                        )
                    else:
                        floor = fact.get("authz_version", fact.get("role_epoch"))
                        c.require(
                            type(floor) is int and floor >= 1, "epoch_fact_invalid"
                        )
                        conn.execute(
                            "UPDATE wb_auth_members SET authz_version=MAX(authz_version,?) WHERE user_id=?",
                            (floor, identity),
                        )
                elif kind == "pat":
                    conn.execute(
                        "UPDATE wb_notes_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE token_id=?",
                        (at, identity),
                    )
                elif kind in {"report", "job", "study", "conversation"}:
                    if kind in {"report", "job"}:
                        ids = [identity]
                    elif kind == "study":
                        ids = [
                            r[0]
                            for r in conn.execute(
                                "SELECT id FROM wb_research_jobs WHERE study_id=?",
                                (identity,),
                            )
                        ]
                    else:
                        ids = [
                            r[0]
                            for r in conn.execute(
                                "SELECT job_id FROM wb_research_conversation_jobs WHERE conversation_id=?",
                                (identity,),
                            )
                        ]
                    for report in ids:
                        conn.execute(
                            "UPDATE wb_research_reports SET delete_requested_at=COALESCE(delete_requested_at,?),content_state='deleting' WHERE report_id=?",
                            (at, report),
                        )
                        conn.execute(
                            "UPDATE wb_research_artifacts SET state='deleting' WHERE report_id=?",
                            (report,),
                        )
                        conn.execute(
                            "DELETE FROM wb_research_keys WHERE target_id=?", (report,)
                        )
                        conn.execute(
                            "UPDATE wb_research_jobs SET report_json=NULL,html=NULL,pdf=NULL WHERE id=?",
                            (report,),
                        )
                        facts.append(
                            {**fact, "kind": "report", "objectId": report}
                        ) if kind in {"study", "conversation"} else None
                    conn.execute(
                        "INSERT OR IGNORE INTO wb_research_tombstones(kind,object_id,owner_user_id,study_id,deleted_at,reason) VALUES(?,?,?,?,?,'deleted')",
                        (
                            kind,
                            identity,
                            fact["ownerUserId"],
                            fact.get("studyId", identity),
                            at,
                        ),
                    )
            latest_reports = {
                r["report_id"] for r in rows(latest, "wb_research_reports")
            }
            for row in rows(conn, "wb_research_reports"):
                if row["report_id"] not in latest_reports:
                    at = time.time()
                    conn.execute(
                        "UPDATE wb_research_reports SET delete_requested_at=COALESCE(delete_requested_at,?),content_state='deleting' WHERE report_id=?",
                        (at, row["report_id"]),
                    )
                    facts.append(
                        {
                            "kind": "report",
                            "objectId": row["report_id"],
                            "ownerUserId": row["owner_user_id"],
                            "at": at,
                        }
                    )
            # A report revoked in latest DB is a fact even if a journal is absent.
            for row in rows(latest, "wb_research_reports"):
                if row["delete_requested_at"] is not None:
                    conn.execute(
                        "UPDATE wb_research_reports SET delete_requested_at=?,content_state='deleting' WHERE report_id=?",
                        (row["delete_requested_at"], row["report_id"]),
                    )
                    facts.append(
                        {
                            "kind": "report",
                            "objectId": row["report_id"],
                            "ownerUserId": row["owner_user_id"],
                            "at": row["delete_requested_at"],
                        }
                    )
            for row in rows(latest, "wb_research_tombstones"):
                if row["kind"] in {"report", "job"}:
                    conn.execute(
                        "UPDATE wb_research_reports SET delete_requested_at=?,content_state='deleting' WHERE report_id=?",
                        (row["deleted_at"], row["object_id"]),
                    )
                    facts.append(
                        {
                            "kind": "report",
                            "objectId": row["object_id"],
                            "ownerUserId": row["owner_user_id"],
                            "at": row["deleted_at"],
                        }
                    )
            c.integrity(conn)
    private_count = replay_private(data, preserved, facts)
    return {
        "auth_facts_replayed": auth_count,
        "accounting_rows_replayed": accounting,
        "private_revocations_replayed": private_count,
        "journal_facts_replayed": len(facts),
    }


def restore_files(source, target):
    for item in c.tree(source):
        dest = target / item.relative_to(source)
        if item.is_dir():
            c.private_dir(dest)
        elif item.name != c.BLOCK:
            if item.suffix == ".sqlite3":
                for suffix in ("-wal", "-shm", "-journal"):
                    c.path(Path(str(dest) + suffix)).unlink(missing_ok=True)
            c.atomic(dest, item.read_bytes())


def checkpoint(data):
    for file in data.rglob("*.sqlite3"):
        with c.db(file, readonly=False) as conn:
            result = conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
            c.require(result[0] == 0, "sqlite_still_busy")
            conn.execute("PRAGMA journal_mode=DELETE")
            c.integrity(conn)
        for suffix in ("-wal", "-shm", "-journal"):
            c.require(not Path(str(file) + suffix).exists(), "leftover_sidecar")


def verify_replay(data, preserved):
    with (
        c.db(data / "workbench.sqlite3") as conn,
        c.db(preserved / "workbench.sqlite3") as latest,
    ):
        c.integrity(conn)
        old = {r["user_id"]: r for r in rows(conn, "wb_auth_members")}
        for row in rows(latest, "wb_auth_members"):
            if row["user_id"] in old:
                restored = old[row["user_id"]]
                for key in ("authz_version", "role_epoch"):
                    if key in row:
                        c.require(restored[key] >= row[key], "epoch_regressed")
                c.require(
                    row["status"] != "disabled" or restored["status"] == "disabled",
                    "member_resurrected",
                )
        for table, key in (
            ("wb_notes_tokens", "token_id"),
            ("wb_auth_sessions", "token_hash"),
        ):
            restored = {r[key]: r for r in rows(conn, table)}
            for row in rows(latest, table):
                c.require(
                    row.get("revoked_at") is None
                    or row[key] not in restored
                    or restored[row[key]]["revoked_at"] is not None,
                    "credential_resurrected",
                )


def verify_private_replay(data, preserved):
    for restored in (data / "private-agents").glob("*/agent_kb.sqlite3"):
        source = preserved / restored.relative_to(data)
        c.require(source.exists(), "latest_owner_snapshot_missing")
        with c.db(restored) as conn, c.db(source) as latest:
            c.integrity(conn)
            for table, key in (
                ("agent_sessions", "session_id"),
                ("agent_memories", "memory_id"),
                ("highlight_notes", "note_id"),
                ("kb_nodes", "node_id"),
            ):
                current = {r[key]: r for r in rows(latest, table)}
                for row in rows(conn, table):
                    new = current.get(row[key])
                    deleted = (
                        not new
                        or new.get("deleted_at") is not None
                        or new.get("state") == "retracted"
                    )
                    if deleted:
                        c.require(
                            table != "kb_nodes" and row.get("deleted_at") is not None,
                            "private_entity_resurrected",
                        )
                        for content in (
                            "body",
                            "title",
                            "summary",
                            "highlight_text",
                            "note_markdown",
                        ):
                            c.require(
                                not row.get(content), "private_content_resurrected"
                            )
            for row in rows(latest, "kb_tombstones"):
                if row["permanently_blocked"]:
                    match = conn.execute(
                        "SELECT permanently_blocked FROM kb_tombstones WHERE source_id=? AND source_type IN (?,?)",
                        (
                            row["source_id"],
                            row["source_type"],
                            "kb_node"
                            if row["source_type"] == "node"
                            else row["source_type"],
                        ),
                    ).fetchone()
                    c.require(match is not None and match[0] == 1, "tombstone_lost")


def run(args):
    receipt = {
        "operation": "rollback",
        "ok": False,
        "dry_run": args.dry_run,
        "steps": [],
        "errors": [],
    }
    data = None
    quiesced = False
    operations = c.Operations(args)
    try:
        data, config, backup = (
            c.path(args.data_dir, exists=True),
            c.path(args.config, exists=True),
            c.path(args.backup_dir, exists=True),
        )
        revocations = (
            c.path(args.revocation_dir, exists=True) if args.revocation_dir else None
        )
        artifacts = c.artifact_path(args, config)
        preservation_roots = [
            c.path(p, exists=True) for p in args.preserve_revocations_from
        ]
        c.separate(
            data,
            config,
            backup,
            revocations,
            artifacts,
            args.receipt,
            *preservation_roots,
        )
        c.require(
            bool(args.previous_release) == bool(args.current_link),
            "release_pair_required",
        )
        if args.previous_release:
            previous = c.path(args.previous_release, exists=True)
            c.require(previous.is_dir(), "release_directory_required")
            c.require(
                args.current_link.is_absolute() and ".." not in args.current_link.parts,
                "release_link_invalid",
            )
            c.path(args.current_link.parent, exists=True)
            c.require(
                not os.path.lexists(args.current_link)
                or args.current_link.is_symlink(),
                "release_link_invalid",
            )
            c.separate(previous, data, config, backup, revocations, args.receipt)
            c.separate(
                args.current_link, data, config, backup, revocations, args.receipt
            )
        c.tree(data)
        if revocations:
            c.tree(revocations)
        if artifacts:
            c.tree(artifacts)
        for root in preservation_roots:
            c.tree(root)
        if args.dry_run:
            stage, data, config, revocations = c.isolated(data, config, revocations)
            if artifacts:
                c.copy_tree(artifacts, stage / "artifacts", physical=True)
                artifacts = stage / "artifacts"
            receipt["staging_directory"] = str(stage)
        with c.step(receipt, STEPS[0]) as details:
            data.chmod(0o700)
            c.write_json(
                data / c.BLOCK,
                {"requiresEngineReconciliation": True, "status": "rollback"},
            )
            quiesced = True
            details.update(c.service(args, "stop"))
            details.update(native_replay(data, revocations, backup, artifacts, args))
        with c.step(receipt, STEPS[1]) as details:
            import tempfile

            preserved = Path(
                tempfile.mkdtemp(prefix="phase2d-preserved-", dir=data.parent)
            )
            c.copy_tree(data, preserved / "data")
            if revocations:
                c.copy_tree(revocations, preserved / "revocations")
            if artifacts:
                c.copy_tree(artifacts, preserved / "artifacts")
            facts = []
            for file in journals(preserved):
                facts.extend(fact for _, fact in journal_records(file))
            details.update(
                journal_facts_preserved=len(facts),
                database_sha256=c.digest(preserved / "data/workbench.sqlite3"),
            )
            receipt["preservation_directory"] = str(preserved)
        with c.step(receipt, STEPS[2]) as details:
            manifest = c.validate_backup(backup)
            native_payload = c.native_backup_payload(backup, manifest)
            # Validate backup journals too, before replacing anything.
            for file in journals(backup):
                journal_records(file)
            details.update(
                file_count=len(manifest["files"]),
                manifest_sha256=c.digest(backup / "manifest.json"),
            )
        with c.step(receipt, STEPS[3]) as details:
            c.require(
                bool(args.previous_release) == bool(args.current_link),
                "release_pair_required",
            )
            if args.previous_release:
                previous = c.path(args.previous_release, exists=True)
                link = args.current_link
                c.path(link.parent, exists=True)
                c.require(
                    previous.is_dir() and (not link.exists() or link.is_symlink()),
                    "release_link_invalid",
                )
                if args.dry_run:
                    link = data.parent / "current"
                temporary = link.with_name(link.name + ".phase2d-new")
                c.require(not os.path.lexists(temporary), "release_temp_exists")
                temporary.symlink_to(previous)
                os.replace(temporary, link)
                c.sync_dir(link.parent)
                details["release_status"] = "restored"
            c.atomic(config, (backup / "config/site.json").read_bytes())
            details["config_sha256"] = c.digest(config)
        with c.step(receipt, STEPS[4]) as details:
            # Harden destination directories before private temporary files are
            # staged; Step 7 checks the complete final tree, including files.
            for root in (
                [data]
                + ([revocations] if revocations else [])
                + ([artifacts] if artifacts else [])
            ):
                for item in [root, *c.tree(root)]:
                    if item.is_dir():
                        item.chmod(0o700)
            if native_payload is not None:
                if not operations.supports("restore-v4"):
                    raise c.Refused("native_restore_unavailable", 2)
                native, sha256 = native_payload
                restored = preserved / "restored"
                command = [
                    "--backup-dir",
                    str(native),
                    "--target-dir",
                    str(restored),
                    "--manifest-sha256",
                    sha256,
                    *c.root_arguments(revocations),
                    "--current-data-dir",
                    str(preserved / "data"),
                ]
                roots = [*preservation_roots]
                if revocations:
                    roots.insert(0, preserved / "revocations")
                for root in roots:
                    command += ["--preserve-revocations-from", str(root)]
                operations.run("restore-v4", command, require_ready=True)
                c.tree(restored)
                restore_files(restored, data)
                details["native_restore"] = "completed"
            else:
                restore_files(backup / "data", data)
                if artifacts and (backup / "artifacts").exists():
                    restore_files(backup / "artifacts", artifacts)
            if revocations and (backup / "revocations").exists():
                # Never replace the latest journals; append the older backup facts.
                merge_journals(backup / "revocations", revocations)
            details["restored_database_sha256"] = c.digest(data / "workbench.sqlite3")
        with c.step(receipt, STEPS[5]) as details:
            count = merge_journals(preserved / "data", data)
            if revocations:
                count += merge_journals(preserved / "revocations", revocations)
                for root in preservation_roots:
                    count += merge_journals(root, revocations)
            facts = []
            for root in [data] + ([revocations] if revocations else []):
                for file in journals(root):
                    facts.extend(fact for _, fact in journal_records(file))
            details.update(native_replay(data, revocations, backup, artifacts, args))
            details.update(replay(data, preserved / "data", facts))
            details["journal_records_appended"] = count
        with c.step(receipt, STEPS[6]) as details:
            for root in (
                [data]
                + ([revocations] if revocations else [])
                + ([artifacts] if artifacts else [])
            ):
                for item in [root, *c.tree(root)]:
                    item.chmod(0o700 if item.is_dir() else 0o600)
            config.chmod(0o600)
            details.update(directory_mode="0700", file_mode="0600")
        with c.step(receipt, STEPS[7]) as details:
            if operations.supports("verify-v4"):
                operations.run(
                    "verify-v4",
                    [
                        "--data-dir",
                        str(data),
                        *c.root_arguments(revocations, artifacts),
                        "--replay",
                    ],
                    require_ready=True,
                )
            details.update(c.native_recovery(data, revocations, artifacts, args=args))
            checkpoint(data)
            verify_replay(data, preserved / "data")
            verify_private_replay(data, preserved / "data")
            details.update(
                database_sha256=c.digest(data / "workbench.sqlite3"), integrity="ok"
            )
            # /readyz deliberately returns 503 under the generation block.
            # Local integrity/replay verification has passed; ingress must still
            # be operator-fenced while starting and probing. Re-block on failure.
            (data / c.BLOCK).unlink()
            c.sync_dir(data)
            details.update(c.service(args, "start"))
            if args.check_http_url and not args.dry_run:
                details.update(c.probe(args.check_http_url))
        receipt["ok"] = True
    except Exception as exc:
        c.failed(receipt, exc)
        if quiesced:
            c.write_json(
                data / c.BLOCK,
                {"requiresEngineReconciliation": True, "status": "rollback_failed"},
            )
            try:
                c.service(args, "stop")
            except Exception:
                receipt["errors"].append("service_stop_failed")
    for name in STEPS[:8]:
        if name not in {r["name"] for r in receipt["steps"]}:
            receipt["steps"].append(
                {"name": name, "status": "skipped", "elapsed_ms": 0, "details": {}}
            )
    with c.step(receipt, STEPS[8]) as details:
        details["file_mode"] = "0600"
        details["write_once"] = True
    # Receipt publication is part of the fail-closed boundary. Preserve all nine
    # records in stdout even when a receipt destination cannot be written.
    try:
        if args.receipt:
            c.write_json(args.receipt, receipt, exclusive=True)
    except Exception:
        receipt["ok"] = False
        receipt["steps"][-1]["status"] = "failed"
        receipt["errors"].append("receipt_publication_failed")
        if quiesced:
            c.write_json(
                data / c.BLOCK,
                {"requiresEngineReconciliation": True, "status": "receipt_failed"},
            )
            try:
                c.service(args, "stop")
            except Exception:
                receipt["errors"].append("service_stop_failed")
    return receipt


def main(argv=None):
    os.umask(0o077)
    try:
        parser = c.Parser(description=__doc__)
        for key in ("data-dir", "config", "backup-dir"):
            parser.add_argument("--" + key, required=True, type=Path)
        for key in (
            "revocation-dir",
            "artifact-root",
            "previous-release",
            "current-link",
            "release-dir",
            "receipt",
        ):
            parser.add_argument("--" + key, type=Path)
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--python")
        parser.add_argument(
            "--preserve-revocations-from", action="append", default=[], type=Path
        )
        parser.add_argument("--skip-service-control", action="store_true")
        parser.add_argument("--service-cmd")
        parser.add_argument("--check-http-url")
        args = parser.parse_args(argv)
        if args.receipt:
            c.path(args.receipt)
            c.separate(
                args.receipt,
                args.data_dir,
                args.config,
                args.backup_dir,
                args.revocation_dir,
                args.artifact_root,
                *args.preserve_revocations_from,
            )
            c.require(not args.receipt.exists(), "receipt_already_exists")
        return c.emit(run(args))
    except Exception as exc:
        receipt = {
            "ok": False,
            "steps": [
                {
                    "name": name,
                    "status": "failed" if i == 0 else "skipped",
                    "elapsed_ms": 0,
                    "details": {},
                }
                for i, name in enumerate(STEPS)
            ],
            "errors": [],
        }
        c.failed(receipt, exc)
        return c.emit(receipt)


if __name__ == "__main__":
    raise SystemExit(main())
