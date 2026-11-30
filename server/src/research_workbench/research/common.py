"""Small shared DTO/time helpers, no storage or execution dependencies."""

import json
from datetime import datetime, timedelta, timezone
from hashlib import sha256

BEIJING = timezone(timedelta(hours=8))


def _json(value):
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    )


def _hash(value):
    return sha256(_json(value).encode()).hexdigest()


def _iso(value):
    return (
        None
        if value is None
        else datetime.fromtimestamp(value, timezone.utc).isoformat().replace("+00:00", "Z")
    )


def _day(now):
    return datetime.fromtimestamp(now, BEIJING).date().isoformat()


def _reset(now):
    dt = datetime.fromtimestamp(now, BEIJING)
    return (dt.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).timestamp()


def _field(member, key, default=None):
    return member.get(key, default) if isinstance(member, dict) else getattr(member, key, default)
