"""Persistent plan, voucher and payment operations."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException

from .database import audit, end_vip, grant_vip, page
from .payments import PaymentError

ACTIVE_VOUCHER_ORDERS = ("pending", "paid", "review", "refunded")
# Valid provider reversals can arrive after payment. Old pending events cannot undo a settlement.
TRANSITIONS = {
    "pending": {"paid", "failed", "expired", "cancelled", "refunded", "review"},
    "paid": {"refunded", "review", "cancelled"},
    "review": {"paid", "failed", "expired", "cancelled", "refunded"},
    "failed": {"paid", "refunded", "review"},
    "expired": {"paid", "refunded", "review"},
    "cancelled": {"refunded", "review"},
    "refunded": set(),
}
ORDER_FIELDS = ("id", "mode", "plan_id", "plan_name", "duration", "base_price", "discount", "gross",
                "voucher_code", "currency", "status", "redirect_url", "created_at", "expires_at",
                "paid_at", "checked_at", "last_error")


def order_view(row):
    result = {key: row[key] for key in ORDER_FIELDS}
    if row["status"] != "pending" or row["expires_at"] <= datetime.now(timezone.utc):
        result["redirect_url"] = None
    return result


def plan_row(conn, plan, *, required=True):
    row = conn.execute("select * from plans where id=%s", (plan,)).fetchone()
    if required and (not row or not row["enabled"]):
        raise HTTPException(404, "Paket VIP tidak tersedia.")
    return row


def voucher_row(conn, code, kind, user, *, plan=None, lock=False):
    row = conn.execute(
        "select * from vouchers where code=%s" + (" for update" if lock else ""), (code,),
    ).fetchone()
    if (not row or not row["enabled"] or row["kind"] != kind or row["expires_at"] <= datetime.now(timezone.utc)
            or (row["user_id"] and row["user_id"] != user) or (row["plan_id"] and row["plan_id"] != plan)):
        raise HTTPException(409, "Voucher tidak berlaku untuk akun atau paket ini.")
    if kind == "free":
        used = conn.execute(
            """select count(*) as total, bool_or(user_id=%s) as claimed
               from redemptions where code=%s""", (user, code),
        ).fetchone()
    else:
        used = conn.execute(
            """select count(*) as total, bool_or(user_id=%s) as claimed
               from orders where voucher_code=%s and status=any(%s)""",
            (user, code, list(ACTIVE_VOUCHER_ORDERS)),
        ).fetchone()
    if used["claimed"] or used["total"] >= row["max_uses"]:
        raise HTTPException(409, "Voucher sudah digunakan atau kuotanya habis.")
    return row


def quote(conn, plan, voucher, user, *, lock=False):
    row = plan_row(conn, plan)
    discount = 0
    if voucher:
        offer = voucher_row(conn, voucher, "discount", user, plan=plan, lock=lock)
        discount = row["price"] * offer["percent"] // 100 if offer["percent"] else offer["amount"]
        if row["price"] - discount < 1000:
            raise HTTPException(409, "Setelah diskon, jumlah pembayaran harus minimal Rp1.000.")
    return {"plan_id": row["id"], "plan_name": row["name"], "duration": row["duration"],
            "base_price": row["price"], "discount": discount, "gross": row["price"] - discount,
            "voucher_code": voucher, "currency": "IDR"}


def redeem_free(ops, conn, user, code):
    old = ops.member(conn, user)
    offer = voucher_row(conn, code, "free", user, lock=True)
    conn.execute("insert into redemptions (code,user_id) values (%s,%s)", (code, user))
    new, _, expiry = grant_vip(conn, user, old, offer["duration"])
    audit(conn, user, "voucher.redeem", code, None, old, new)
    return {"duration": offer["duration"], "vip_ends_at": expiry}


def reserve(ops, conn, user, request):
    ops.member(conn, user)
    existing = conn.execute("select * from orders where user_id=%s and request_id=%s",
                            (user, request.request_id)).fetchone()
    if existing:
        if existing["plan_id"] != request.plan_id or existing["voucher_code"] != request.voucher:
            raise HTTPException(409, "Permintaan pembayaran sudah terpakai untuk paket lain.")
        return existing
    pending = conn.execute("select count(*) as n from orders where user_id=%s and status='pending'",
                           (user,)).fetchone()["n"]
    if pending >= 3:
        raise HTTPException(409, "Periksa pembayaran tertunda sebelum membuat transaksi baru.")
    bill = quote(conn, request.plan_id, request.voucher, user, lock=True)
    row = conn.execute(
        """insert into orders (user_id,request_id,mode,plan_id,plan_name,duration,base_price,discount,gross,
                   voucher_code,expires_at) values (%s,%s,'SANDBOX',%s,%s,%s,%s,%s,%s,%s,now()+interval '65 minutes')
           returning *""",
        (user, request.request_id, bill["plan_id"], bill["plan_name"], bill["duration"],
         bill["base_price"], bill["discount"], bill["gross"], bill["voucher_code"]),
    ).fetchone()
    audit(conn, user, "payment.created", row["id"], after={k: v for k, v in order_view(row).items() if k != "redirect_url"})
    return row


def find_order(conn, identifier, *, user=None, lock=False):
    row = conn.execute(
        "select * from orders where id=%s" + (" and user_id=%s" if user else "") + (" for update" if lock else ""),
        (identifier, user) if user else (identifier,),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Pembayaran tidak ditemukan.")
    return row


def lock_order(ops, conn, identifier, *, user=None, require_active=False):
    row = find_order(conn, identifier, user=user)
    # All order changes lock the account first. A reversal can then update later credits
    # for the same account without competing with another order transition.
    ops.member(conn, row["user_id"], allow_inactive=not require_active)
    return find_order(conn, identifier, user=user, lock=True)


def start_checkout(conn, row, provider):
    # The merchant order ID is stable across ambiguous provider responses. Never issue a second order for a retry.
    if row["redirect_url"] or row["status"] != "pending" or row["expires_at"] <= datetime.now(timezone.utc):
        return row
    if row["checked_at"] and datetime.now(timezone.utc) - row["checked_at"] < timedelta(seconds=10):
        return row
    try:
        redirect = provider.checkout("dc-" + row["id"].hex, row["gross"])
    except PaymentError as exc:
        audit(conn, row["user_id"], "payment.checkout_unconfirmed", row["id"], str(exc))
        return conn.execute(
            "update orders set checked_at=now(),last_error=%s where id=%s returning *", (str(exc), row["id"]),
        ).fetchone()
    return conn.execute(
        """update orders set redirect_url=%s, last_error=null, checked_at=now(),
                             expires_at=clock_timestamp()+interval '65 minutes' where id=%s returning *""",
        (redirect, row["id"]),
    ).fetchone()


def reconcile(ops, conn, row, provider, actor=None, notice_amount=None):
    now = datetime.now(timezone.utc)
    if notice_amount is not None and Decimal(notice_amount) != row["gross"]:
        raise HTTPException(409, "Jumlah notifikasi berbeda dari pesanan.")
    if notice_amount is None and row["checked_at"] and now - row["checked_at"] < timedelta(seconds=10):
        return row, None
    try:
        verified = provider.status("dc-" + row["id"].hex, row["gross"], currency=row["currency"])
        if verified and row["provider_transaction"] and row["provider_transaction"] != verified["transaction"]:
            raise PaymentError("Identitas transaksi Midtrans berubah.")
    except PaymentError as exc:
        audit(conn, actor, "payment.reconciliation_error", row["id"], str(exc))
        updated = conn.execute(
            "update orders set checked_at=now(),last_error=%s where id=%s returning *", (str(exc), row["id"]),
        ).fetchone()
        return updated, exc
    if verified is None and notice_amount is not None:
        # Midtrans can send notifications before its status endpoint catches up.
        return row, PaymentError("Status notifikasi belum tersedia dari Midtrans.", 503)

    status = row["status"]
    incoming = verified["state"] if verified else "expired" if row["expires_at"] <= now else "pending"
    # A missing transaction may mean checkout has not started. Only close our reservation after
    # its sandbox window. An authoritative late settlement may still be reconciled.
    changed = incoming in TRANSITIONS[status]
    if changed and status == "review" and row["paid_at"] and incoming in {"failed", "expired"}:
        changed = False
    paid = row["paid_at"]
    credit_from, credit_until = row["credited_from"], row["credited_until"]
    if changed and incoming == "paid" and not paid:
        membership = ops.member(conn, row["user_id"], allow_inactive=True)
        updated_member, credit_from, credit_until = grant_vip(conn, row["user_id"], membership, row["duration"])
        paid = now
        audit(conn, None, "membership.payment_grant", row["user_id"], str(row["id"]), membership, updated_member)
    if changed and incoming in {"refunded", "cancelled"} and status not in {"refunded", "cancelled"} and credit_until:
        reverse_credit(ops, conn, row, now)

    if changed:
        status = incoming
        audit(conn, actor, f"payment.{status}", row["id"], verified["provider_status"] if verified else None,
              {"status": row["status"]}, {"status": status, "gross": row["gross"], "mode": row["mode"]})
    provider_status = verified["provider_status"] if verified and (changed or incoming == status) else row["provider_status"]
    updated = conn.execute(
        """update orders set status=%s,provider_transaction=coalesce(provider_transaction,%s),provider_status=%s,
           paid_at=%s,credited_from=%s,credited_until=%s,checked_at=now(),last_error=null where id=%s returning *""",
        (status, verified["transaction"] if verified else None, provider_status, paid,
         credit_from, credit_until, row["id"]),
    ).fetchone()
    return updated, None


def reverse_credit(ops, conn, order, now):
    if order["credited_until"] <= now:
        return
    member = ops.member(conn, order["user_id"], allow_inactive=True)
    revoked = conn.execute("select revoked_at from revocations where user_id=%s", (order["user_id"],)).fetchone()
    if not member["vip_ends_at"] or member["vip_ends_at"] <= now or (revoked and revoked["revoked_at"] >= order["paid_at"]):
        return
    unused = order["credited_until"] - max(now, order["credited_from"])
    expiry = member["vip_ends_at"]
    if expiry == order["credited_until"] and order["credited_from"] <= (member["trial_ends_at"] or now):
        end = now
    else:
        end = max(now, expiry - unused)
    updated = end_vip(conn, order["user_id"], member, end)
    conn.execute(
        """update orders set credited_from=credited_from-%s, credited_until=credited_until-%s
           where user_id=%s and id<>%s and credited_from >= %s and paid_at is not null
             and status not in ('refunded','cancelled')""",
        (unused, unused, order["user_id"], order["id"], order["credited_until"]),
    )
    audit(conn, None, "membership.payment_reversed", order["user_id"], str(order["id"]), member, updated)


def save_plan(conn, actor, identifier, data):
    old = plan_row(conn, identifier, required=False) if identifier else None
    if identifier:
        row = conn.execute(
            "update plans set name=%s,duration=%s,price=%s,enabled=%s,updated_at=now() where id=%s returning *",
            (data.name, data.duration, data.price, data.enabled, identifier),
        ).fetchone()
    else:
        row = conn.execute("insert into plans (name,duration,price,enabled) values (%s,%s,%s,%s) returning *",
                           (data.name, data.duration, data.price, data.enabled)).fetchone()
    if row is None:
        raise HTTPException(404, "Paket VIP tidak ditemukan.")
    audit(conn, actor, "plan.save", row["id"], None, old, row)
    return row


def save_voucher(conn, actor, code, data, *, create):
    conn.execute("select pg_advisory_xact_lock(hashtextextended(%s, 72311))", (code,))
    old = conn.execute("select * from vouchers where code=%s for update", (code,)).fetchone()
    if create and old:
        raise HTTPException(409, "Kode voucher sudah digunakan.")
    if not create and not old:
        raise HTTPException(404, "Voucher tidak ditemukan.")
    if old and old["kind"] != data.kind:
        raise HTTPException(409, "Jenis voucher tidak bisa diubah.")
    if data.user_id and not conn.execute("select 1 from directory where id=%s", (data.user_id,)).fetchone():
        raise HTTPException(404, "Akun penerima tidak ditemukan.")
    if data.plan_id and plan_row(conn, data.plan_id, required=False) is None:
        raise HTTPException(404, "Paket VIP tidak ditemukan.")
    row = conn.execute(
        """insert into vouchers (code,kind,percent,amount,duration,plan_id,user_id,max_uses,expires_at,enabled)
           values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
           on conflict (code) do update set percent=excluded.percent,amount=excluded.amount,
             duration=excluded.duration,plan_id=excluded.plan_id,user_id=excluded.user_id,max_uses=excluded.max_uses,
             expires_at=excluded.expires_at,enabled=excluded.enabled,updated_at=now() returning *""",
        (code, data.kind, data.percent, data.amount, data.duration, data.plan_id, data.user_id,
         data.max_uses, data.expires_at, data.enabled),
    ).fetchone()
    audit(conn, actor, "voucher.save", code, None, old, row)
    return row


def admin_orders(conn, status, start, end, offset):
    rows = conn.execute(
        """select id,user_id,mode,plan_name,duration,base_price,discount,gross,voucher_code,currency,status,
                  provider_status,provider_transaction,created_at,expires_at,checked_at,paid_at,last_error from orders
           where (%s='' or status=%s) and (%s::date is null or created_at >= (%s::date::timestamp at time zone 'Asia/Jakarta'))
             and (%s::date is null or created_at < ((%s::date+1)::timestamp at time zone 'Asia/Jakarta'))
           order by created_at desc,id limit 51 offset %s""",
        (status, status, start, start, end, end, offset),
    ).fetchall()
    return page(rows, offset)
