import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict

from fastapi import Request

from app.core.exceptions import RateLimitError


class SlidingWindowRateLimiter:
    """Thread-safe sliding-window rate limiter keyed by client IP + route bucket."""

    def __init__(self) -> None:
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._hits[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - q[0])))
                raise RateLimitError(
                    message="Too many requests. Please wait a moment before trying again.",
                    retry_after=retry_after,
                )
            q.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


def client_identifier(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit_dependency(bucket: str, max_requests: int = 30, window_seconds: int = 60):
    def _checker(request: Request) -> None:
        key = f"{bucket}:{client_identifier(request)}"
        rate_limiter.check(key, max_requests=max_requests, window_seconds=window_seconds)

    return _checker
