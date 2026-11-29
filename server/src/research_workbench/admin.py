"""Safe admin display/audit projection; authorized content routes belong to research."""

import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime, timezone


@contextmanager
def _reader(database):
    # Read-only mode must not recreate a lost database.
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("BEGIN")
        yield conn


def _member_logins(conn, user_ids):
    identities = list(dict.fromkeys(value for value in user_ids if value is not None))
    names = {}
    # Stay below SQLite's parameter limit even for an existing unpaged usage response.
    for start in range(0, len(identities), 400):
        batch = identities[start : start + 400]
        placeholders = ",".join("?" for _ in batch)
        for row in conn.execute(
            f"SELECT user_id,github_login FROM wb_auth_members WHERE user_id IN ({placeholders})",
            batch,
        ):
            names[row["user_id"]] = row["github_login"] or None
    return names


def with_member_logins(database, payload, row_key):
    """Append names by stable ID to an already-authorized queue/usage projection."""
    items = payload[row_key]
    with _reader(database) as conn:
        names = _member_logins(conn, (item.get("userId") for item in items))
    return {
        **payload,
        row_key: [{**item, "githubLogin": names.get(item.get("userId"))} for item in items],
    }


def audit_page(
    database,
    *,
    limit,
    offset,
    action=None,
    actor=None,
    target=None,
    result=None,
    from_at=None,
    until_at=None,
):
    """Filter recorded facts before counting/paging; never inspect private content."""
    if result not in {None, "success", "failed", "denied", "unchanged", "unknown"}:
        raise ValueError("invalid audit result filter")
    if from_at is not None and until_at is not None and from_at >= until_at:
        raise ValueError("invalid audit date range")
    with _reader(database) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(wb_research_audit)")}
        actor_kind = "actor_kind" if "actor_kind" in columns else "NULL"
        target_column = "target_user_id" if "target_user_id" in columns else "NULL"
        artifact_format = "artifact_format" if "artifact_format" in columns else "NULL"
        source = f"""
            WITH recorded AS (
                SELECT 'auth' AS source,event_id AS id,actor_user_id AS userId,action,
                       target_user_id AS targetUserId,NULL AS studyId,NULL AS jobId,
                       created_at AS at,result,NULL AS actorKind,NULL AS artifactFormat
                FROM wb_auth_audit
                UNION ALL
                SELECT 'research','research:' || sequence,actor_user_id,action,
                       {target_column},study_id,job_id,at,result,{actor_kind},{artifact_format}
                FROM wb_research_audit
            ), classified AS (
                SELECT *,CASE WHEN actorKind='system' OR (
                    actorKind IS NULL AND (
                        (source='auth' AND action='administrator.bootstrap') OR
                        (source='research' AND action IN ('job.complete','job.fail'))
                    )) THEN 1 ELSE 0 END AS is_system,
                    CASE WHEN action='job.fail' OR result IN
                        ('failed','oauth_failed','github_unavailable') THEN 'failed'
                    WHEN result IN ('denied','member_not_allowed','member_disabled') THEN 'denied'
                    WHEN result='unchanged' THEN 'unchanged'
                    WHEN result IN ('ok','accepted','success','saved','complete') THEN 'success'
                    ELSE 'unknown' END AS result_group
                FROM recorded
            ), facts AS (
                SELECT *,CASE WHEN is_system=1 THEN NULL ELSE userId END AS actor_id,
                    COALESCE(targetUserId,CASE WHEN is_system=1 AND source='research'
                        THEN userId ELSE NULL END) AS target_id
                FROM classified
            )
        """
        joins = """FROM facts
            LEFT JOIN wb_auth_members actor ON actor.user_id=facts.actor_id
            LEFT JOIN wb_auth_members target ON target.user_id=facts.target_id"""
        conditions, values = [], []
        if action == "member":
            conditions.append("facts.action LIKE 'member.%'")
        elif action:
            conditions.append("facts.action=?")
            values.append(action)
        if actor:
            identity = actor.strip().removeprefix("@")
            if identity == "系统":
                conditions.append("facts.is_system=1")
            else:
                conditions.append("(facts.actor_id=? OR actor.github_login=? COLLATE NOCASE)")
                values.extend((identity, identity))
        if target:
            identity = target.strip().removeprefix("@")
            conditions.append("(facts.target_id=? OR target.github_login=? COLLATE NOCASE)")
            values.extend((identity, identity))
        if result:
            conditions.append("facts.result_group=?")
            values.append(result)
        if from_at is not None:
            conditions.append("facts.at>=?")
            values.append(from_at)
        if until_at is not None:
            conditions.append("facts.at<?")
            values.append(until_at)
        where = " WHERE " + " AND ".join(conditions) if conditions else ""
        total = conn.execute(source + "SELECT COUNT(*) " + joins + where, values).fetchone()[0]
        rows = conn.execute(
            source
            + """SELECT facts.*,actor.github_login AS actor_login,
                target.github_login AS target_login """
            + joins
            + where
            + " ORDER BY facts.at DESC,facts.id LIMIT ? OFFSET ?",
            (*values, limit, offset),
        ).fetchall()
        events = []
        for row in rows:
            events.append(
                {
                    **{
                        key: row[key]
                        for key in ("id", "userId", "action", "studyId", "jobId", "result")
                    },
                    "createdAt": datetime.fromtimestamp(row["at"], timezone.utc)
                    .isoformat()
                    .replace("+00:00", "Z"),
                    "actorType": "system"
                    if row["is_system"]
                    else "member"
                    if row["actor_id"]
                    else "unknown",
                    "actorUserId": row["actor_id"],
                    "targetUserId": row["target_id"],
                    "actorGithubLogin": row["actor_login"] or None,
                    "targetGithubLogin": row["target_login"] or None,
                    "format": row["artifactFormat"],
                }
            )
    return {
        "events": events,
        "total": total,
        "next_offset": offset + limit if offset + limit < total else None,
    }
