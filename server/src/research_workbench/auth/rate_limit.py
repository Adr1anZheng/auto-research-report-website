"""Process-local sliding windows with bounded storage and atomic admission."""

from collections import OrderedDict, deque
from dataclasses import dataclass
from math import ceil
from threading import Lock
from time import time


class BoundedRateLimiter:
    def __init__(self, limit, window_seconds=60, *, max_keys=4096, global_limit=None, clock=time):
        for value in (limit, window_seconds, max_keys):
            if type(value) is not int or value <= 0:
                raise ValueError("rate limits must be positive integers")
        if global_limit is not None and (type(global_limit) is not int or global_limit <= 0):
            raise ValueError("invalid global rate limit")
        self.limit = limit
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self.global_limit = global_limit
        self.clock = clock
        self.buckets: OrderedDict[str, deque[float]] = OrderedDict()
        self._global: deque[float] = deque()
        self._lock = Lock()

    def _expire(self, bucket, now):
        while bucket and bucket[0] <= now - self.window_seconds:
            bucket.popleft()

    def check(self, key):
        with self._lock:
            now = self.clock()
            self._expire(self._global, now)
            bucket = self.buckets.get(key)
            if bucket is not None:
                self._expire(bucket, now)
                self.buckets.move_to_end(key)
            deadlines = []
            if bucket and len(bucket) >= self.limit:
                deadlines.append(bucket[0] + self.window_seconds)
            if self.global_limit is not None and len(self._global) >= self.global_limit:
                deadlines.append(self._global[0] + self.window_seconds)
            if deadlines:
                return False, max(1, ceil(max(deadlines) - now))
            if bucket is None:
                if len(self.buckets) >= self.max_keys:
                    for old_key, old_bucket in list(self.buckets.items()):
                        self._expire(old_bucket, now)
                        if not old_bucket:
                            del self.buckets[old_key]
                    while len(self.buckets) >= self.max_keys:
                        self.buckets.popitem(last=False)
                bucket = self.buckets[key] = deque()
            bucket.append(now)
            if self.global_limit is not None:
                self._global.append(now)
            return True, 0

    def reset(self):
        with self._lock:
            self.buckets.clear()
            self._global.clear()


@dataclass
class _LoginWindow:
    expires: float
    attempts: int = 0
    failures: int = 0
    locked_until: float = 0
    reported: bool = False


class LocalLoginGuard:
    """Reserve work before hashing, with bounded keys and one audit per blocked episode.

    Live keys are never evicted: capacity exhaustion fails closed under a global
    cooldown. Successful authentication clears username failures, never IP attempts.
    Reservations also bound concurrent requests before their password checks finish.
    """

    def __init__(self, config, *, clock=time):
        self.ip_limit = config.local_login_ip_rate_limit
        self.username_limit = config.local_login_username_rate_limit
        self.window = config.local_login_window_seconds
        self.lockout = config.local_login_lockout_seconds
        self.max_keys = config.rate_limit_max_keys
        self.global_limit = self.ip_limit * 10
        self.clock = clock
        self.buckets = OrderedDict()
        self._global = _LoginWindow(0)
        self._lock = Lock()

    def check(self, ip, username):
        with self._lock:
            now = self.clock()
            for key, bucket in list(self.buckets.items()):
                if max(bucket.expires, bucket.locked_until) <= now:
                    del self.buckets[key]
            if max(self._global.expires, self._global.locked_until) <= now:
                self._global = _LoginWindow(now + self.window)
            keys = (("ip", ip), ("username", username))
            blocked = None
            for key, limit in zip(keys, (self.ip_limit, self.username_limit)):
                bucket = self.buckets.get(key)
                if bucket and (bucket.attempts >= limit or bucket.locked_until > now):
                    blocked = bucket
                    break
            if blocked is None and (
                self._global.attempts >= self.global_limit
                or self._global.locked_until > now
                or len(self.buckets) + sum(key not in self.buckets for key in keys) > self.max_keys
            ):
                if not self._global.locked_until:
                    self._global.locked_until = now + self.lockout
                blocked = self._global
            if blocked is not None:
                audit = not blocked.reported
                blocked.reported = True
                return None, max(1, ceil(max(blocked.expires, blocked.locked_until) - now)), audit
            ticket = []
            for key in keys:
                bucket = self.buckets.setdefault(key, _LoginWindow(now + self.window))
                bucket.attempts += 1
                self.buckets.move_to_end(key)
                ticket.append((key, bucket))
            self._global.attempts += 1
            return ticket, 0, False

    def finish(self, ticket, *, success):
        with self._lock:
            now = self.clock()
            for (key, bucket), limit in zip(ticket, (self.ip_limit, self.username_limit)):
                if self.buckets.get(key) is not bucket:
                    continue
                if success:
                    if key[0] == "username":
                        del self.buckets[key]
                else:
                    bucket.failures += 1
                    if bucket.failures >= limit:
                        bucket.locked_until = max(bucket.locked_until, now + self.lockout)

    def reset(self):
        with self._lock:
            self.buckets.clear()
            self._global = _LoginWindow(0)
