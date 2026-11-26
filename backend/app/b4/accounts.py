"""Use Supabase Auth to verify the bearer presented to DESCHART."""
import os
import re
from contextlib import asynccontextmanager
from uuid import UUID

import httpx
from fastapi import APIRouter, Header, HTTPException, Response


class Accounts:
    def __init__(self, transport=None):
        url = os.getenv("DESCHART_SUPABASE_URL", "").rstrip("/")
        key = os.getenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "")
        if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not key.startswith("sb_publishable_"):
            raise RuntimeError("B4 requires the Supabase project URL and a publishable key")
        self.client = httpx.Client(
            base_url=url, headers={"apikey": key}, timeout=5,
            follow_redirects=False, transport=transport,
            limits=httpx.Limits(max_connections=12, max_keepalive_connections=8),
        )

    def request(self, method, path, authorization, **kwargs):
        if not authorization or not re.fullmatch(r"Bearer [A-Za-z0-9._~-]{1,8192}", authorization):
            raise HTTPException(401, "Silakan masuk kembali.")
        try:
            response = self.client.request(method, path, headers={"Authorization": authorization}, **kwargs)
            if response.status_code == 401:
                raise HTTPException(401, "Sesi berakhir. Silakan masuk kembali.")
            if response.status_code == 429:
                raise HTTPException(429, "Terlalu banyak permintaan. Coba lagi sebentar.")
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError):
            raise HTTPException(503, "Layanan akun sementara tidak tersedia.") from None

    def identity(self, authorization):
        result = self.request("GET", "/auth/v1/user", authorization)
        try:
            return UUID(result["id"])
        except (ValueError, KeyError, TypeError, AttributeError):
            raise HTTPException(503, "Identitas akun belum dapat diverifikasi.") from None

    def router(self):
        @asynccontextmanager
        async def lifespan(_app):
            try:
                yield
            finally:
                self.client.close()

        router = APIRouter(prefix="/api/b4", lifespan=lifespan)

        @router.get("/session")
        def session(response: Response, authorization: str | None = Header(default=None)):
            response.headers["Cache-Control"] = "no-store"
            return {"user_id": self.identity(authorization)}

        return router
