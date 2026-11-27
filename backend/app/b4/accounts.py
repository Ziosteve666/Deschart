"""Use Supabase Auth to verify the bearer presented to DESCHART."""
import os
import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Header, HTTPException, Response
from pydantic import AwareDatetime, BaseModel, ValidationError


class Entitlement(BaseModel):
    user_id: UUID
    account_status: Literal["ACTIVE", "SUSPENDED", "DISABLED"] = "ACTIVE"
    is_admin: bool = False
    is_owner: bool = False
    trial_started_at: AwareDatetime | None = None
    trial_ends_at: AwareDatetime | None = None
    vip_started_at: AwareDatetime | None = None
    vip_ends_at: AwareDatetime | None = None

    @property
    def state(self):
        now = datetime.now(timezone.utc)
        if self.account_status != "ACTIVE":
            return self.account_status
        if self.is_owner:
            return "OWNER_ACTIVE"
        if self.vip_started_at and self.vip_ends_at and self.vip_started_at <= now < self.vip_ends_at:
            return "VIP_ACTIVE"
        if self.trial_started_at and self.trial_ends_at and self.trial_started_at <= now < self.trial_ends_at:
            return "TRIAL_ACTIVE"
        if self.vip_ends_at and self.vip_ends_at <= now:
            return "VIP_EXPIRED"
        if self.trial_ends_at and self.trial_ends_at <= now:
            return "TRIAL_EXPIRED"
        return "FREE"


class Accounts:
    def __init__(self, transport=None):
        url = os.getenv("DESCHART_SUPABASE_URL", "").rstrip("/")
        key = os.getenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "")
        if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not key.startswith("sb_publishable_"):
            raise RuntimeError("B4 requires the Supabase project URL and a publishable key")
        owner = os.getenv("DESCHART_B6_OWNER_ID", "").strip()
        self.owner_id = UUID(owner) if owner else None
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
            if response.status_code == 403:
                if path == "/auth/v1/user":
                    try:
                        error = response.json()
                    except ValueError:
                        error = None
                    if isinstance(error, dict) and error.get("error_code") in (
                        "bad_jwt", "session_expired", "session_not_found",
                    ):
                        raise HTTPException(401, "Sesi berakhir. Silakan masuk kembali.")
                raise HTTPException(403, "Akun tidak dapat mengakses layanan ini.")
            if response.status_code == 429:
                raise HTTPException(429, "Terlalu banyak permintaan. Coba lagi sebentar.")
            response.raise_for_status()
            return response.json() if response.content else None
        except (httpx.HTTPError, ValueError):
            raise HTTPException(503, "Layanan akun sementara tidak tersedia.") from None

    def verified_identity(self, authorization):
        result = self.request("GET", "/auth/v1/user", authorization)
        try:
            if result.get("is_anonymous") is True:
                raise HTTPException(403, "Gunakan akun DESCHART yang terdaftar.")
            confirmed = result.get("email_confirmed_at")
            return UUID(result["id"]), isinstance(confirmed, str) and bool(confirmed)
        except (ValueError, KeyError, TypeError, AttributeError):
            raise HTTPException(503, "Identitas akun belum dapat diverifikasi.") from None

    def identity(self, authorization):
        return self.verified_identity(authorization)[0]

    def entitlement(self, authorization):
        user_id, confirmed = self.verified_identity(authorization)
        rows = self.request("GET", "/rest/v1/b4_memberships", authorization,
                            params={"user_id": f"eq.{user_id}", "limit": 1})
        try:
            if not isinstance(rows, list):
                raise ValueError
            result = Entitlement.model_validate(rows[0]) if rows else Entitlement(user_id=user_id)
            if result.user_id != user_id:
                raise ValueError
            is_owner = user_id == self.owner_id and confirmed and result.is_admin
            return result.model_copy(update={
                "is_owner": is_owner,
                "is_admin": result.is_admin and (user_id != self.owner_id or confirmed),
            })
        except (ValidationError, ValueError):
            raise HTTPException(503, "Keanggotaan belum dapat diverifikasi.") from None

    def research(self, authorization):
        entitlement = self.entitlement(authorization)
        if entitlement.state not in ("TRIAL_ACTIVE", "VIP_ACTIVE", "OWNER_ACTIVE"):
            raise HTTPException(403, "Riset memerlukan akses Trial atau VIP yang aktif.")
        return entitlement.user_id

    def owner_research(self, authorization):
        entitlement = self.entitlement(authorization)
        if entitlement.state != "OWNER_ACTIVE":
            raise HTTPException(403, "Sumber CSV privat hanya tersedia untuk pemilik yang terverifikasi.")
        return entitlement.user_id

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

        @router.get("/membership")
        def membership(response: Response, authorization: str | None = Header(default=None)):
            response.headers["Cache-Control"] = "no-store"
            result = self.entitlement(authorization)
            return {**result.model_dump(), "state": result.state,
                    "is_admin": result.is_admin and result.account_status == "ACTIVE"}

        @router.post("/trial", status_code=204)
        def trial(authorization: str | None = Header(default=None)):
            self.identity(authorization)
            self.request("POST", "/rest/v1/rpc/b4_claim_trial", authorization, json={})
            return Response(status_code=204, headers={"Cache-Control": "no-store"})

        return router
