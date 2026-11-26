"""Server-side controls for the protected fixture environment."""
import base64
import os
import re
import secrets

from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse


def enabled(name: str) -> bool:
    value = os.getenv(name, "0")
    if value not in ("0", "1"):
        raise ValueError(f"{name} must be 0 or 1")
    return value == "1"


def configure_uat(app: FastAPI) -> bool:
    uat = enabled("DESCHART_B3_UAT")
    source = os.getenv("DESCHART_B3_PROVIDER")
    if source == "fixture" and os.getenv("RENDER") == "true" and not uat:
        raise RuntimeError("Fixture data on Render requires DESCHART_B3_UAT=1")
    if not uat:
        return False
    if source != "fixture" or os.getenv("DESCHART_PROVIDER", "disabled") != "disabled":
        raise RuntimeError("Hosted UAT requires fixture B3 data and the legacy provider disabled")
    if not os.getenv("DESCHART_B3_DATABASE_URL", "").strip():
        raise RuntimeError("Hosted UAT requires DESCHART_B3_DATABASE_URL")

    password, scan_token = (
        os.getenv(name, "") for name in ("DESCHART_B3_UAT_PASSWORD", "DESCHART_B3_SCAN_TOKEN")
    )
    for name, value in (("DESCHART_B3_UAT_PASSWORD", password), ("DESCHART_B3_SCAN_TOKEN", scan_token)):
        if not re.fullmatch(r"[A-Za-z0-9_-]{24,128}", value):
            raise ValueError(f"{name} requires a 24–128 character URL-safe secret")
    secret_values = [password, scan_token]
    if eod_token := os.getenv("DESCHART_B3_EOD_TOKEN"):
        secret_values.append(eod_token)
    if len(set(secret_values)) != len(secret_values):
        raise ValueError("UAT, Manual Scan, and Auto EOD secrets must be distinct")

    expected = base64.b64encode(f"uat:{password}".encode())

    @app.middleware("http")
    async def require_uat_access(request: Request, call_next):
        if request.url.path == "/healthz" and request.method == "GET":
            return await call_next(request)
        scheme, _, supplied = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "basic" or not secrets.compare_digest(supplied.encode(), expected):
            return PlainTextResponse("Akses UAT DESCHART diperlukan.", status_code=401, headers={
                "WWW-Authenticate": 'Basic realm="DESCHART UAT", charset="UTF-8"',
                "Cache-Control": "private, no-store",
            })
        response = await call_next(request)
        response.headers["Cache-Control"] = "private, no-store"
        return response

    return True
