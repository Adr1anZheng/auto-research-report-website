"""Framed deletion facts, legacy JSONL reading, and explicit offline tail recovery."""

import fcntl
import hashlib
import json
import math
import os
import stat
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .common import _json

MAX_RECORD_BYTES = 1024 * 1024


class JournalError(ValueError):
    def __init__(self, offset, reason):
        self.offset, self.reason = offset, reason
        super().__init__(
            f"Deletion journal {reason} at byte {offset}; stop writers, run journal-inspect, "
            "then journal-recover with a corrected replacement journal. Original bytes must be preserved."
        )


def validate_fact(fact):
    if (
        not isinstance(fact, dict)
        or not {"kind", "objectId", "ownerUserId", "studyId", "at", "reason"} <= fact.keys()
        or fact.keys()
        - {
            "kind",
            "objectId",
            "ownerUserId",
            "studyId",
            "at",
            "reason",
            "execution",
            "confirmations",
            "accounting",
        }
        or fact["kind"] not in {"study", "job", "report", "conversation"}
        or fact["reason"] not in {"deleted", "expired"}
        or any(
            not isinstance(fact[k], str) or not 1 <= len(fact[k]) <= 200
            for k in ("objectId", "ownerUserId", "studyId")
        )
        or type(fact["at"]) not in (int, float)
        or not math.isfinite(fact["at"])
        or fact["at"] < 0
    ):
        raise ValueError("invalid deletion fact")


def frame(fact):
    validate_fact(fact)
    payload = _json(fact).encode("utf-8")
    result = (
        _json(
            dict(
                journalVersion=1,
                bytes=len(payload),
                sha256=hashlib.sha256(payload).hexdigest(),
                fact=fact,
            )
        )
        + "\n"
    ).encode("utf-8")
    if len(result) > MAX_RECORD_BYTES:
        raise ValueError("deletion fact exceeds journal frame limit")
    return result


def records(stream, offset=0):
    stream.seek(offset)
    while True:
        start = stream.tell()
        line = stream.readline(MAX_RECORD_BYTES + 1)
        if not line:
            return
        if len(line) > MAX_RECORD_BYTES:
            raise JournalError(start, "oversized record")
        if not line.endswith(b"\n"):
            raise JournalError(start, "truncated record")
        if not line.strip():
            continue  # Legacy blank lines remain legal, but still require a boundary.
        try:
            value = json.loads(line)
            if isinstance(value, dict) and "journalVersion" in value:
                if (
                    set(value) != {"journalVersion", "bytes", "sha256", "fact"}
                    or type(value["journalVersion"]) is not int
                    or value["journalVersion"] != 1
                ):
                    raise ValueError
                payload = _json(value["fact"]).encode("utf-8")
                if (
                    type(value["bytes"]) is not int
                    or len(payload) != value["bytes"]
                    or hashlib.sha256(payload).hexdigest() != value["sha256"]
                ):
                    raise ValueError
                value = value["fact"]
            validate_fact(value)
        except (ValueError, TypeError, UnicodeError, RecursionError):
            raise JournalError(start, "corrupt record") from None
        yield stream.tell(), value


def _regular(path, flags):
    fd = os.open(path, flags | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        os.close(fd)
        raise ValueError("journal must be a regular private file")
    os.fchmod(fd, 0o600)
    return fd


@contextmanager
def locked(journal):
    journal = Path(journal)
    journal.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = _regular(journal.with_name(journal.name + ".lock"), os.O_RDWR | os.O_CREAT)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic_write(path, content):
    temporary = path.with_name(path.name + "." + uuid4().hex + ".tmp")
    try:
        with os.fdopen(_regular(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL), "wb") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        sync_directory(path.parent)
    finally:
        temporary.unlink(missing_ok=True)


def inspect_journal(journal):
    count, offset, error = 0, 0, None
    with Path(journal).open("rb") as stream:
        try:
            for offset, _ in records(stream):
                count += 1
            offset = stream.tell()
        except JournalError as exc:
            offset, error = exc.offset, exc.reason
        size = os.fstat(stream.fileno()).st_size
    return dict(valid=error is None, records=count, validBytes=offset, bytes=size, error=error)


def recover_journal(journal, replacement, *, execute=False):
    """Never guesses a lost deletion. Operator supplies the corrected authoritative tail."""
    journal, replacement = Path(journal), Path(replacement)
    with locked(journal):
        old = inspect_journal(journal)
        new = inspect_journal(replacement)
        if not new["valid"]:
            raise ValueError("replacement deletion journal is corrupt or truncated")
        with journal.open("rb") as source, replacement.open("rb") as target:
            left = old["validBytes"]
            while left:
                length = min(left, 65536)
                if source.read(length) != target.read(length):
                    raise ValueError("replacement must preserve every valid original journal byte")
                left -= length
        if old["valid"]:
            raise ValueError("journal is valid; recovery is unnecessary")
        if new["records"] <= old["records"]:
            raise ValueError("replacement must recover the damaged instruction, not drop it")
        result = dict(
            operation="journal-recover", dryRun=not execute, original=old, replacement=new
        )
        if execute:
            quarantine = journal.with_name(journal.name + ".quarantine-" + uuid4().hex)
            atomic_write(quarantine, journal.read_bytes())
            atomic_write(journal, replacement.read_bytes())
            result["quarantine"] = str(quarantine)
        return result
