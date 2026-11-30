"""Process-local sliding windows with bounded storage and atomic admission."""

from collections import OrderedDict, deque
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
