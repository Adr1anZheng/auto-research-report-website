"""Bounded same-origin requests and safe responses, including error responses."""

import asyncio
import logging
import re
from dataclasses import dataclass
from enum import Enum

from starlette.responses import JSONResponse

LOG = logging.getLogger(__name__)
MAX_BODY_BYTES = 16 * 1024
MAX_BODY_SECONDS = 10
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: https://avatars.githubusercontent.com; "
    "connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; "
    "form-action 'self'; frame-ancestors 'self'"
)

STATIC_CACHE_MARKER_KEY = "research_workbench.static_cache"
CANONICAL_PATH_KEY = "research_workbench.canonical_path"


class StaticCacheToken:
    """An identity-only capability, private to one application instance."""

    __slots__ = ()


class CacheTier(Enum):
    IMMUTABLE = b"public, max-age=31536000, immutable"
    INDEX_SHORT = b"public, max-age=0, s-maxage=60"
    STATIC_MEDIUM = b"public, max-age=0, s-maxage=300"
    HTML_ENTRY = b"public, max-age=0, must-revalidate"
    NO_STORE = b"no-store"


@dataclass(frozen=True)
class StaticCacheMarker:
    token: StaticCacheToken
    path: str
    tier: CacheTier


def canonicalize_request_path(scope):
    # ASGI path is already URL-decoded. Never unquote it again, or normalize '..' away.
    raw_path = scope.get("raw_path")
    if isinstance(raw_path, bytes) and re.search(rb"%2f|%5c|%00", raw_path, re.I):
        return None
    path = scope.get("path", "")
    if (
        not isinstance(path, str)
        or not path.startswith("/")
        or any(ord(c) < 32 or ord(c) == 127 or c in "\\%" for c in path)
        or any(part in {".", ".."} for part in path.split("/"))
    ):
        return None
    return re.sub(r"/+", "/", path)


def is_forbidden_path(path):
    if path is None:
        return True
    path = re.sub(r"/+", "/", path).casefold()
    return any(
        path == prefix or path.startswith(prefix + "/")
        for prefix in ("/api", "/auth", "/healthz", "/readyz", "/research")
    )


def _merge_vary(headers):
    values = {}
    for key, value in headers:
        if key.lower() == b"vary":
            for token in value.split(b","):
                token = token.strip()
                if token:
                    values.setdefault(token.lower(), token)
    result = [(k, v) for k, v in headers if k.lower() != b"vary"]
    if values:
        result.append((b"vary", b"*" if b"*" in values else b", ".join(values.values())))
    return result, b"cookie" in values


def error_response(status, code, message):
    return JSONResponse({"detail": {"code": code, "message": message}}, status_code=status)


class RequestBoundary:
    def __init__(self, app, *, config, static_token=None):
        self.app = app
        self.config = config
        self.static_token = static_token

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False
        canonical_path = canonicalize_request_path(scope)
        scope = {**scope, CANONICAL_PATH_KEY: canonical_path}
        normalized_path = (canonical_path or "").rstrip("/")
        auth_or_api = bool(canonical_path) and (
            normalized_path in {"/auth", "/api"} or normalized_path.startswith(("/auth/", "/api/"))
        )
        local_auth = normalized_path in {"/auth/local/register", "/auth/local/login"}

        async def safe_send(message):
            nonlocal started
            marker = message.pop(STATIC_CACHE_MARKER_KEY, None)
            if message["type"] == "http.response.start":
                started = True
                headers = list(message.get("headers", []))
                if auth_or_api:
                    headers.append((b"vary", b"Cookie"))
                headers, vary_cookie = _merge_vary(headers)
                cookies = any(k.lower() == b"set-cookie" for k, _ in headers)
                trusted = (
                    isinstance(marker, StaticCacheMarker)
                    and self.static_token is not None
                    and marker.token is self.static_token
                )
                if trusted and cookies:
                    LOG.error("Static response unexpectedly contained Set-Cookie")
                if trusted and vary_cookie:
                    LOG.error("Static response unexpectedly contained Vary: Cookie")
                allowed = (
                    trusted
                    and marker.path == canonical_path
                    and isinstance(marker.tier, CacheTier)
                    and marker.tier != CacheTier.NO_STORE
                    and scope["method"] in {"GET", "HEAD"}
                    and message["status"] in {200, 304}
                    and not is_forbidden_path(canonical_path)
                    and not cookies
                    and not vary_cookie
                )
                replace = {
                    b"cache-control": marker.tier.value if allowed else b"no-store",
                    b"x-content-type-options": b"nosniff",
                    b"referrer-policy": b"no-referrer",
                    b"x-frame-options": b"SAMEORIGIN",
                    b"permissions-policy": b"camera=(), microphone=(), geolocation=()",
                }
                if not any(k.lower() == b"content-security-policy" for k, _ in headers):
                    replace[b"content-security-policy"] = CSP.encode("ascii")
                if self.config.origin.startswith("https://"):
                    replace[b"strict-transport-security"] = b"max-age=31536000"
                remove = set(replace) | {
                    b"expires",
                    b"cdn-cache-control",
                    b"cloudflare-cdn-cache-control",
                    b"surrogate-control",
                    b"pragma",
                }
                message = {
                    **message,
                    "headers": [(k, v) for k, v in headers if k.lower() not in remove]
                    + list(replace.items()),
                }
            await send(message)

        async def reject(status, code, message):
            await error_response(status, code, message)(scope, receive, safe_send)

        headers = scope.get("headers", [])
        hosts = [v.decode("latin-1").lower() for k, v in headers if k == b"host"]
        if hosts != [self.config.host]:
            await reject(400, "invalid_host", "请求入口无效。")
            return
        if canonical_path is None:
            await reject(404, "not_found", "Content not found.")
            return
        origins = [v.decode("latin-1") for k, v in headers if k == b"origin"]
        if origins and origins != [self.config.origin]:
            await reject(403, "origin_rejected", "请从研究工作台发起操作。")
            return
        path = canonical_path.rstrip("/")
        if (
            path == "/api/research/jobs"
            or path.startswith("/api/research/jobs/")
            or path in {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}
        ):
            await reject(404, "not_found", "内容不存在、已到期或当前账号无法访问。")
            return
        unsafe = scope["method"] not in {"GET", "HEAD", "OPTIONS"}
        if unsafe:
            if origins != [self.config.origin]:
                await reject(403, "origin_rejected", "请从研究工作台发起操作。")
                return
            lengths = [v for k, v in headers if k == b"content-length"]
            if lengths and (
                len(lengths) != 1 or not lengths[0].isdigit() or len(lengths[0].lstrip(b"0")) > 6
            ):
                await reject(400, "invalid_length", "请求长度无效。")
                return
            max_bytes = 4096 if local_auth else MAX_BODY_BYTES
            max_seconds = 5 if local_auth else MAX_BODY_SECONDS
            size_code = "input_too_large" if local_auth else "request_too_large"
            if lengths and int(lengths[0].lstrip(b"0") or b"0") > max_bytes:
                await reject(413, size_code, "请求内容过长。")
                return
            body = bytearray()
            try:
                async with asyncio.timeout(max_seconds):
                    while True:
                        part = await receive()
                        if part["type"] == "http.disconnect":
                            return
                        body.extend(part.get("body", b""))
                        if len(body) > max_bytes:
                            await reject(413, size_code, "请求内容过长。")
                            return
                        if not part.get("more_body", False):
                            break
            except TimeoutError:
                await reject(
                    408,
                    "input_timeout" if local_auth else "request_timeout",
                    "提交超时，请重试。" if local_auth else "提交请求超时，请检查提交结果。",
                )
                return
            delivered = False

            async def bounded_receive():
                nonlocal delivered
                if delivered:
                    return await receive()
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}

            upstream_receive = bounded_receive
        else:
            upstream_receive = receive
        try:
            await self.app(scope, upstream_receive, safe_send)
        except Exception as exc:
            # Never format the exception, traceback, URL, query, body or headers.
            LOG.error("Workbench request failed (%s)", type(exc).__name__)
            if not started:
                await reject(503, "service_unavailable", "研究服务暂不可用，请稍后重试。")
