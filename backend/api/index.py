import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

BACKEND_ROOT = str(Path(__file__).resolve().parents[1])
if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

from app.main import app as fastapi_app  # noqa: E402


class VercelPathRestoreMiddleware:
    """Restore original request path when Vercel rewrites /(.*) -> /api/index?__sf_path=$1."""

    def __init__(self, asgi_app):
        self.asgi_app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope.get("type") in {"http", "websocket"}:
            raw_qs = scope.get("query_string", b"").decode("latin-1")
            if "__sf_path=" in raw_qs:
                pairs = parse_qsl(raw_qs, keep_blank_values=True)
                restored_path = None
                filtered = []
                for k, v in pairs:
                    if k == "__sf_path" and restored_path is None:
                        restored_path = v
                    else:
                        filtered.append((k, v))
                if restored_path is not None:
                    normalized = "/" + restored_path.lstrip("/")
                    scope = dict(scope)
                    scope["path"] = normalized
                    scope["raw_path"] = normalized.encode("utf-8")
                    scope["query_string"] = urlencode(filtered).encode("latin-1")
        await self.asgi_app(scope, receive, send)


app = VercelPathRestoreMiddleware(fastapi_app)
