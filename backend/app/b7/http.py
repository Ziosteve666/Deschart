"""Authenticated membership and Headquarter API, plus signed sandbox notifications."""
import json
import os
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from anyio import to_thread
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from . import commerce
from .database import audit, page
from .payments import Midtrans, PaymentError

Duration = Literal[1, 3, 6, 12]
Code = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Z0-9_-]{4,32}$")]
Offset = Annotated[int, Query(ge=0, le=20000)]
StatusFilter = Literal["", "pending", "paid", "failed", "expired", "cancelled", "refunded", "review"]
MemberFilter = Literal["", "FREE", "TRIAL_ACTIVE", "TRIAL_EXPIRED", "VIP_ACTIVE", "VIP_EXPIRED",
                       "OWNER_ACTIVE", "SUSPENDED", "DISABLED"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Plan(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    duration: Duration
    price: Annotated[int, Field(strict=True, ge=1000, le=100000000)]
    enabled: bool = False


class Voucher(Input):
    kind: Literal["discount", "free"]
    percent: Annotated[int, Field(strict=True, ge=1, le=99)] | None = None
    amount: Annotated[int, Field(strict=True, ge=1, le=100000000)] | None = None
    duration: Duration | None = None
    plan_id: UUID | None = None
    user_id: UUID | None = None
    max_uses: Annotated[int, Field(strict=True, ge=1, le=10000)]
    expires_at: AwareDatetime
    enabled: bool = False

    @model_validator(mode="after")
    def matching_fields(self):
        if self.kind == "free":
            valid = self.duration is not None and all(x is None for x in (self.percent, self.amount, self.plan_id))
        else:
            valid = (self.percent is None) != (self.amount is None) and self.duration is None
        if not valid:
            raise ValueError("Jenis dan nilai voucher tidak cocok.")
        return self


class NewVoucher(Voucher):
    code: Code


class ExpirationChange(Input):
    action: Literal["suspend", "reactivate", "disable", "grant", "revoke"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]
    duration: Duration | None = None

    @model_validator(mode="after")
    def valid_duration(self):
        if (self.action == "grant") != (self.duration is not None):
            raise ValueError("Durasi wajib untuk pemberian VIP.")
        return self


class Quote(Input):
    plan_id: UUID
    voucher: Code | None = None


class Order(Quote):
    request_id: UUID


class Redeem(Input):
    code: Code


class PaymentConfig:
    def __init__(self, *, transport=None):
        mode = os.getenv("DESCHART_B7_PAYMENT_MODE", "DISABLED").strip().upper()
        key = os.getenv("DESCHART_B7_MIDTRANS_SERVER_KEY", "")
        self.mode = "SANDBOX" if mode == "SANDBOX" and key.startswith("SB-Mid-server-") else "DISABLED"
        self.reason = None if self.mode == "SANDBOX" else {
            "SANDBOX": "Kredensial Midtrans Sandbox belum tersedia.",
            "LIVE": "Pembayaran LIVE belum diizinkan.",
        }.get(mode, "Pembayaran sedang dinonaktifkan.")
        self.key, self.transport = key, transport

    def provider(self):
        if self.mode != "SANDBOX":
            raise HTTPException(503, self.reason)
        return Midtrans(self.key, transport=self.transport)


async def bounded_json(request, maximum):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > maximum:
            raise HTTPException(413, "Unggahan melebihi batas ukuran.")
        raw.extend(chunk)
    try:
        body = json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(422, "Format data belum valid.") from None
    if not isinstance(body, dict):
        raise HTTPException(422, "Format data belum valid.")
    return body


def admin_identity(accounts, authorization):
    user, confirmed = accounts.verified_identity(authorization)
    if not confirmed:
        raise HTTPException(403, "Akses administrator memerlukan email terverifikasi.")
    return user


def build_router(accounts, operations, *, payment_transport=None):
    router = APIRouter(prefix="/api/b7")
    payment = PaymentConfig(transport=payment_transport)

    def storage():
        if operations is None:
            raise HTTPException(503, "Penyimpanan operasi DESCHART belum dikonfigurasi.")
        return operations

    def user(authorization: str | None = Header(default=None)):
        return accounts.identity(authorization)

    def admin(authorization: str | None = Header(default=None)):
        return admin_identity(accounts, authorization)

    @router.get("/catalog")
    def catalog(_user=Depends(user)):
        with storage().connection() as conn:
            plans = conn.execute("select id,name,duration,price from plans where enabled order by duration, name").fetchall()
        return {"plans": plans, "mode": payment.mode, "payment_notice": payment.reason}

    @router.post("/quote")
    def quote(body: Quote, user_id=Depends(user)):
        ops = storage()
        with ops.connection() as conn:
            ops.member(conn, user_id)
            return commerce.quote(conn, body.plan_id, body.voucher, user_id)

    @router.post("/redeem")
    def redeem(body: Redeem, user_id=Depends(user)):
        ops = storage()
        with ops.connection() as conn:
            return commerce.redeem_free(ops, conn, user_id, body.code)

    @router.post("/orders", status_code=201)
    def create_order(body: Order, user_id=Depends(user)):
        ops = storage()
        with payment.provider() as provider:
            with ops.connection() as conn:
                row = commerce.reserve(ops, conn, user_id, body)
            with ops.connection() as conn:
                row = commerce.lock_order(ops, conn, row["id"], user=user_id, require_active=True)
                return commerce.order_view(commerce.start_checkout(conn, row, provider))

    @router.get("/orders")
    def own_orders(user_id=Depends(user)):
        with storage().connection() as conn:
            rows = conn.execute(
                "select * from orders where user_id=%s order by created_at desc, id limit 30", (user_id,),
            ).fetchall()
            return [commerce.order_view(row) for row in rows]

    @router.get("/orders/{identifier}")
    def own_order(identifier: UUID, user_id=Depends(user)):
        with storage().connection() as conn:
            return commerce.order_view(commerce.find_order(conn, identifier, user=user_id))

    @router.post("/orders/{identifier}/checkout")
    def retry_checkout(identifier: UUID, user_id=Depends(user)):
        ops = storage()
        with payment.provider() as provider:
            with ops.connection() as conn:
                row = commerce.lock_order(ops, conn, identifier, user=user_id, require_active=True)
                return commerce.order_view(commerce.start_checkout(conn, row, provider))

    @router.post("/orders/{identifier}/reconcile")
    def own_reconcile(identifier: UUID, user_id=Depends(user)):
        ops = storage()
        with ops.connection() as conn:
            row = commerce.lock_order(ops, conn, identifier, user=user_id)
            with payment.provider() as provider:
                row, _ = commerce.reconcile(ops, conn, row, provider, actor=user_id)
            return commerce.order_view(row)

    def apply_notice(body):
        # Disabled deployments neither accept callbacks nor talk to a provider.
        if payment.mode != "SANDBOX":
            raise HTTPException(404)
        ops = storage()
        with payment.provider() as provider:
            try:
                identifier = UUID(provider.verify_notice(body)[3:])
            except PaymentError as exc:
                raise HTTPException(exc.status, str(exc)) from None
            with ops.connection() as conn:
                row = commerce.lock_order(ops, conn, identifier)
                _, failure = commerce.reconcile(ops, conn, row, provider, notice_amount=body["gross_amount"])
            if failure:
                raise HTTPException(failure.status, str(failure))
        return Response(status_code=204)

    @router.post("/payments/midtrans/notification", status_code=204)
    async def notification(request: Request):
        return await to_thread.run_sync(apply_notice, await bounded_json(request, 32768))

    @router.get("/admin/overview")
    def overview(actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return {**ops.summary(conn), "payment_mode": payment.mode, "payment_notice": payment.reason}

    @router.get("/admin/users")
    def users(q: Annotated[str, Query(max_length=100)] = "", state: MemberFilter = "",
              offset: Offset = 0, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return ops.directory(conn, q.strip(), state, offset)

    @router.post("/admin/users/{identifier}")
    def change_user(identifier: UUID, body: ExpirationChange, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return ops.change_member(conn, actor, identifier, body.action, body.reason, body.duration)

    @router.get("/admin/plans")
    def all_plans(offset: Offset = 0, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return page(conn.execute("select * from plans order by duration, name,id limit 51 offset %s",
                                     (offset,)).fetchall(), offset)

    @router.post("/admin/plans", status_code=201)
    def create_plan(body: Plan, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return commerce.save_plan(conn, actor, None, body)

    @router.put("/admin/plans/{identifier}")
    def change_plan(identifier: UUID, body: Plan, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return commerce.save_plan(conn, actor, identifier, body)

    @router.get("/admin/vouchers")
    def all_vouchers(kind: Literal["discount", "free"], offset: Offset = 0, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return page(conn.execute(
                """select v.*, case when v.kind='free' then
                    (select count(*) from redemptions r where r.code=v.code) else
                    (select count(*) from orders o where o.voucher_code=v.code and o.status=any(%s)) end as uses
                   from vouchers v where kind=%s order by updated_at desc,code limit 51 offset %s""",
                (list(commerce.ACTIVE_VOUCHER_ORDERS), kind, offset),
            ).fetchall(), offset)

    @router.post("/admin/vouchers", status_code=201)
    def create_voucher(body: NewVoucher, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return commerce.save_voucher(conn, actor, body.code, body, create=True)

    @router.put("/admin/vouchers/{code}")
    def change_voucher(code: Code, body: Voucher, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            return commerce.save_voucher(conn, actor, code, body, create=False)

    @router.get("/admin/payments")
    def payments(status: StatusFilter = "", start: date | None = None, end: date | None = None,
                 offset: Offset = 0, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            if start and end and end < start:
                raise HTTPException(422, "Rentang tanggal belum valid.")
            return commerce.admin_orders(conn, status, start, end, offset)

    @router.post("/admin/payments/{identifier}/reconcile")
    def reconcile_payment(identifier: UUID, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            row = commerce.lock_order(ops, conn, identifier)
            with payment.provider() as provider:
                row, _ = commerce.reconcile(ops, conn, row, provider, actor=actor)
            audit(conn, actor, "payment.reconcile_requested", identifier, after={"status": row["status"]})
            return commerce.order_view(row)

    @router.get("/admin/audit")
    def audit_records(offset: Offset = 0, actor=Depends(admin)):
        ops = storage()
        with ops.connection() as conn:
            ops.require_admin(conn, actor)
            entries = conn.execute("""
                select * from (
                    select 'audit-' || id as id, actor, action, target, reason, before_value, after_value, created_at from audit
                    union all
                    select 'rsi-' || version, changed_by, 'rsi.revised', version::text, null, null,
                           jsonb_build_object('period', period, 'version', version), created_at
                    from deschart_accounts.rsi_versions where changed_by is not null
                ) revisions order by created_at desc,id desc limit 51 offset %s
                """, (offset,)).fetchall()
            return page(entries, offset)

    return router
