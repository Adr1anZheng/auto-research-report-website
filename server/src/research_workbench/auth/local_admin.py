"""Explicit offline local administrator management; secrets go only to a private file."""

import os
import secrets
import stat
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from ..archive_contract import (
    ARCHIVE_MIGRATION_PENDING,
    EXPECTED_WEBSITE_TABLES,
    require_archive_schema,
)
from ..operations import explicit_path, read_only_database
from .passwords import (
    generate_local_password,
    hash_password,
    normalize_local_username,
    validate_local_username,
)
from .store import AuthStore


def add_commands(commands):
    local = commands.add_parser("local-admin")
    actions = local.add_subparsers(dest="local_action", required=True)
    for action in ("provision", "rotate-password", "disable"):
        command = actions.add_parser(action)
        source = command.add_mutually_exclusive_group(required=True)
        source.add_argument("--data-dir", type=Path)
        source.add_argument("--config", type=Path)
        command.add_argument("--username", required=True)
        if action != "disable":
            command.add_argument("--password-out", type=Path, required=True)
        if action == "provision":
            command.add_argument("--rotate", action="store_true")
            command.add_argument("--daily-limit", type=int, default=5)
            command.add_argument("--active-limit", type=int, default=1)


def _password_destination(value):
    raw = Path(value)
    if ".." in raw.parts:
        raise ValueError("password output requires an explicit dedicated absolute path")
    path = explicit_path(raw)
    parent = path.parent
    metadata = parent.stat()
    if not stat.S_ISDIR(metadata.st_mode) or (
        os.name == "posix"
        and (stat.S_IMODE(metadata.st_mode) & 0o077 or metadata.st_uid != os.geteuid())
    ):
        raise ValueError("password output parent must be private and owned by the current user")
    if path.exists() and not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError("password output must be a regular file")
    return path


@contextmanager
def _password_file(destination, password):
    """Prepare and sync before DB work; publish by same-directory atomic replacement."""
    path = _password_destination(destination)
    parent_stat = path.parent.stat()
    temporary = path.parent / (".local-admin-" + secrets.token_hex(16) + ".tmp")
    descriptor = None
    created = False
    try:
        descriptor = os.open(
            temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600
        )
        created = True
        metadata = os.fstat(descriptor)
        if not stat.S_ISREG(metadata.st_mode) or (
            os.name == "posix" and stat.S_IMODE(metadata.st_mode) & 0o077
        ):
            raise ValueError("password file must be private and regular")
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
            descriptor = None
            stream.write(password + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        yield
        _password_destination(path)
        current = path.parent.stat()
        if (current.st_dev, current.st_ino) != (parent_stat.st_dev, parent_stat.st_ino):
            raise ValueError("password output parent changed")
        os.replace(temporary, path)
        created = False
        if os.name == "posix":
            directory = os.open(
                path.parent, os.O_RDONLY | os.O_DIRECTORY | getattr(os, "O_NOFOLLOW", 0)
            )
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
    finally:
        if descriptor is not None:
            os.close(descriptor)
        if created:
            temporary.unlink(missing_ok=True)


def _store(data_dir):
    directory = explicit_path(data_dir)
    for name in (ARCHIVE_MIGRATION_PENDING, "restore-pending.json"):
        marker = directory / name
        if marker.exists() or marker.is_symlink():
            raise ValueError("pending offline migration or restore")
    database = explicit_path(directory / "workbench.sqlite3")
    if database.exists():
        require_archive_schema(database, website=True)
        with read_only_database(database) as connection:
            tables = {
                r[0]
                for r in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            if {
                name for name in tables if not name.startswith("sqlite_")
            } - EXPECTED_WEBSITE_TABLES:
                raise ValueError("legacy or unknown database cannot be adopted")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if os.name == "posix" and (
        stat.S_IMODE(directory.stat().st_mode) & 0o077 or directory.stat().st_uid != os.geteuid()
    ):
        raise ValueError("local administrator database directory must be private")
    store = AuthStore(database)
    store.initialize()
    if os.name == "posix":
        database.chmod(0o600)
    return store


def manage_local_admin(
    data_dir,
    username,
    *,
    action="provision",
    password_out=None,
    rotate=False,
    daily_limit=5,
    active_limit=1,
):
    username = validate_local_username(username)
    username_norm = normalize_local_username(username)
    if action not in {"provision", "rotate-password", "disable"}:
        raise ValueError("invalid local administrator operation")
    if type(daily_limit) is not int or not 0 <= daily_limit <= 100000:
        raise ValueError("invalid daily limit")
    if type(active_limit) is not int or not 1 <= active_limit <= 100:
        raise ValueError("invalid active limit")
    destination = _password_destination(password_out) if action != "disable" else None
    directory = explicit_path(data_dir)
    if (
        destination
        and destination.parent == directory
        and destination.name
        in {
            "workbench.sqlite3",
            "workbench.sqlite3-wal",
            "workbench.sqlite3-shm",
            ARCHIVE_MIGRATION_PENDING,
            "restore-pending.json",
            ".workbench-initialized",
        }
    ):
        raise ValueError("password output conflicts with database state")
    store = _store(directory)

    def change(encoded=None):
        with store.transaction() as connection:
            row = store._local_credential(connection, username_norm)
            if row and (row[1] is not None or row[3] != 1 or row[7] != "local"):
                raise ValueError("existing credential is not a local administrator")
            if row is None and action != "provision":
                raise ValueError("local administrator does not exist")
            if row and action == "provision" and not rotate:
                raise ValueError("local administrator already exists")
            now = store.clock()
            user_id = row[0] if row else str(uuid4())
            if action == "disable":
                if (
                    row[4] == "active"
                    and connection.execute(
                        "SELECT count(*) FROM wb_auth_members WHERE is_admin=1 AND status='active'"
                    ).fetchone()[0]
                    <= 1
                ):
                    raise ValueError("cannot disable the last active administrator")
                connection.execute(
                    "UPDATE wb_auth_members SET status='disabled' WHERE user_id=?", (user_id,)
                )
                connection.execute(
                    "UPDATE wb_auth_local_credentials SET disabled_at=?,updated_at=? WHERE user_id=?",
                    (now, now, user_id),
                )
                event, reason = "local_admin.disable", "disabled"
            elif row:
                connection.execute(
                    "UPDATE wb_auth_local_credentials SET password_hash=?,updated_at=?,password_rotated_at=?,disabled_at=NULL WHERE user_id=?",
                    (encoded, now, now, user_id),
                )
                connection.execute(
                    "UPDATE wb_auth_members SET status='active' WHERE user_id=?", (user_id,)
                )
                event, reason = "local_admin.rotate_password", "password_rotated"
            else:
                connection.execute(
                    "INSERT INTO wb_auth_members(user_id,github_id,github_login,is_admin,status,daily_generation_limit,active_job_limit,created_at,last_login_at,auth_kind) "
                    "VALUES(?,NULL,?,1,'active',?,?,?,NULL,'local')",
                    (user_id, username, daily_limit, active_limit, now),
                )
                connection.execute(
                    "INSERT INTO wb_auth_local_credentials VALUES(?,?,?,?,?,?,?,NULL)",
                    (user_id, username, username_norm, encoded, now, now, now),
                )
                event, reason = "local_admin.provision", None
            if reason:
                connection.execute(
                    "UPDATE wb_auth_sessions SET revoked_at=?,revoke_reason=? WHERE user_id=? AND revoked_at IS NULL",
                    (now, reason, user_id),
                )
            store._audit(connection, None, event, user_id)
            return {
                "operation": event.replace("_", "-", 1).replace(
                    "rotate_password", "rotate-password"
                ),
                "username": row[2] if row else username,
                "userId": user_id,
                "authKind": "local",
                "isAdmin": True,
                "status": "disabled" if action == "disable" else "active",
                "rotated": bool(row) and action != "disable",
            }

    if action == "disable":
        return change()
    password = generate_local_password()
    encoded = hash_password(password)
    with _password_file(destination, password):
        receipt = change(encoded)
    return {**receipt, "passwordOut": str(destination), "passwordOutMode": "0600"}


def run_command(args):
    if args.config:
        from ..config import WorkbenchConfig
        from ..runner import load_configuration

        config_path = explicit_path(args.config, exists=True)
        data_dir = WorkbenchConfig.from_env(load_configuration(config_path)).data_dir
        if args.local_action != "disable" and explicit_path(args.password_out) == config_path:
            raise ValueError("password output conflicts with configuration")
    else:
        data_dir = args.data_dir
    return manage_local_admin(
        data_dir,
        args.username,
        action=args.local_action,
        password_out=getattr(args, "password_out", None),
        rotate=getattr(args, "rotate", False),
        daily_limit=getattr(args, "daily_limit", 5),
        active_limit=getattr(args, "active_limit", 1),
    )
