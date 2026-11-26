"""Server-side controls for the protected fixture environment."""
import os
import re

from fastapi import FastAPI


def enabled(name: str) -> bool:
    value = os.getenv(name, "0")
    if value not in ("0", "1"):
        raise ValueError(f"{name} must be 0 or 1")
    return value == "1"


def configure_uat(app: FastAPI, *, account_auth=False) -> bool:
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

    if account_auth:
        return True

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

    # B3 fixture pages are viewable without a browser-wide password prompt.
    # Manual scan retains its separate bearer-token authorization in http.py.

    return True
