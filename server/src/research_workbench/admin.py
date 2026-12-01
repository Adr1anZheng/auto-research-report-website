"""Safe admin display/audit projection; authorized content routes belong to research."""

import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime, timezone


@contextmanager
def _reader(database):
    # Read-only mode must not recreate a lost database.
    with closing(
        sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=10)
    ) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout=10000")
        conn.execute("BEGIN")
        yield conn


def _member_logins(conn, user_ids, *, username=False):
    identities = list(dict.fromkeys(value for value in user_ids if value is not None))
    names = {}
    columns = {row[1] for row in conn.execute("PRAGMA table_info(wb_auth_members)")}
    field = "username" if username and "username" in columns else "github_login"
    projection = field
    if not username and "auth_provider" in columns:
        projection = "CASE WHEN auth_provider='local' THEN NULL ELSE github_login END"
    # Stay below SQLite's parameter limit even for an existing unpaged usage response.
    for start in range(0, len(identities), 400):
        batch = identities[start : start + 400]
        placeholders = ",".join("?" for _ in batch)
        for row in conn.execute(
            f"SELECT user_id,{projection} AS name FROM wb_auth_members WHERE user_id IN ({placeholders})",
            batch,
        ):
            names[row["user_id"]] = row["name"] or None
    return names


def with_member_logins(database, payload, row_key):
    """Append names by stable ID to an already-authorized queue/usage projection."""
    items = payload[row_key]
    with _reader(database) as conn:
        names = _member_logins(conn, (item.get("userId") for item in items))
        usernames = _member_logins(conn, (item.get("userId") for item in items), username=True)
    return {
        **payload,
        row_key: [
            {
                **item,
                "githubLogin": names.get(item.get("userId")),
                "username": usernames.get(item.get("userId")),
            }
            for item in items
        ],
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
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError("invalid audit limit")
    if type(offset) is not int or not 0 <= offset <= 1_000_000:
        raise ValueError("invalid audit offset")
    if result not in {None, "success", "failed", "denied", "unchanged", "unknown"}:
        raise ValueError("invalid audit result filter")
    if from_at is not None and until_at is not None and from_at >= until_at:
        raise ValueError("invalid audit date range")
    with _reader(database) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(wb_research_audit)")}
        actor_kind = "actor_kind" if "actor_kind" in columns else "NULL"
        target_column = "target_user_id" if "target_user_id" in columns else "NULL"
        artifact_format = "artifact_format" if "artifact_format" in columns else "NULL"

        def leg_filter(time_column):
            conditions, values = [], []
            if action == "member":
                conditions.append("(action >= 'member.' AND action < 'member/')")
            elif action:
                conditions.append("action=?")
                values.append(action)
            if from_at is not None:
                conditions.append(f"{time_column}>=?")
                values.append(from_at)
            if until_at is not None:
                conditions.append(f"{time_column}<?")
                values.append(until_at)
            return (" WHERE " + " AND ".join(conditions) if conditions else ""), values

        auth_where, auth_values = leg_filter("created_at")
        research_where, research_values = leg_filter("at")
        source = f"""
            WITH recorded AS (
                SELECT 'auth' AS source,event_id AS id,actor_user_id AS userId,action,
                       target_user_id AS targetUserId,NULL AS studyId,NULL AS jobId,
                       created_at AS at,result,NULL AS actorKind,NULL AS artifactFormat
                FROM wb_auth_audit {auth_where}
                UNION ALL
                SELECT 'research','research:' || sequence,actor_user_id,action,
                       {target_column},study_id,job_id,at,result,{actor_kind},{artifact_format}
                FROM wb_research_audit {research_where}
            ), classified AS (
                SELECT *,CASE WHEN actorKind='system' OR (
                    actorKind IS NULL AND (
                        (source='auth' AND userId IS NULL AND action IN (
                            'administrator.bootstrap','local_admin.provision','local_admin.bootstrap',
                            'local_admin.rotate_password','local_admin.disable')) OR
                        (source='research' AND action IN ('job.complete','job.fail'))
                    )) THEN 1 ELSE 0 END AS is_system,
                    CASE WHEN action='job.fail' OR result IN
                        ('failed','oauth_failed','github_unavailable') THEN 'failed'
                    WHEN result IN ('denied','member_not_allowed','member_disabled',
                        'invalid_credentials','account_locked','rate_limited','local_disabled','admin_required') THEN 'denied'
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
        conditions, values = [], [*auth_values, *research_values]

        member_columns = {row[1] for row in conn.execute("PRAGMA table_info(wb_auth_members)")}

        def identity_filter(column, identity):
            predicate = "github_login=? COLLATE NOCASE"
            parameters = [identity]
            if "username" in member_columns:
                predicate += " OR username=? COLLATE NOCASE"
                parameters.append(identity)
            # Resolve once in this snapshot; COUNT does not need per-event member joins.
            ids = list(
                dict.fromkeys(
                    [
                        identity,
                        *(
                            row[0]
                            for row in conn.execute(
                                "SELECT user_id FROM wb_auth_members WHERE " + predicate,
                                parameters,
                            )
                        ),
                    ]
                )
            )
            conditions.append(f"{column} IN ({','.join('?' for _ in ids)})")
            values.extend(ids)

        if actor:
            identity = actor.strip().removeprefix("@")
            if identity == "系统":
                conditions.append("facts.is_system=1")
            else:
                identity_filter("facts.actor_id", identity)
        if target:
            identity_filter("facts.target_id", target.strip().removeprefix("@"))
        if result:
            conditions.append("facts.result_group=?")
            values.append(result)
        where = " WHERE " + " AND ".join(conditions) if conditions else ""
        total = conn.execute(source + "SELECT COUNT(*) FROM facts" + where, values).fetchone()[0]
        rows = conn.execute(
            source
            + "SELECT facts.* FROM facts"
            + where
            + " ORDER BY facts.at DESC,facts.id LIMIT ? OFFSET ?",
            (*values, limit, offset),
        ).fetchall()
        names = _member_logins(
            conn, (row[column] for row in rows for column in ("actor_id", "target_id"))
        )
        usernames = _member_logins(
            conn,
            (row[column] for row in rows for column in ("actor_id", "target_id")),
            username=True,
        )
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
                    "actorGithubLogin": names.get(row["actor_id"]),
                    "targetGithubLogin": names.get(row["target_id"]),
                    "actorUsername": usernames.get(row["actor_id"]),
                    "targetUsername": usernames.get(row["target_id"]),
                    "format": row["artifactFormat"],
                }
            )
    return {
        "events": events,
        "total": total,
        "next_offset": offset + limit if offset + limit < total else None,
    }
