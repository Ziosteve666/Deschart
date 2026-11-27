"""Fixed-host Midtrans sandbox and server-side VIP duration rules."""
import re
from calendar import monthrange
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from hashlib import sha512
from hmac import compare_digest
from urllib.parse import urlsplit

import httpx

from app.market_data.models import JAKARTA

DURATIONS = (1, 3, 6, 12)
ORDER_ID = re.compile(r"dc-[0-9a-f]{32}")
GROSS = re.compile(r"[0-9]{1,12}(?:\.[0-9]{1,2})?")
SNAP = "app.sandbox.midtrans.com"
CORE = "api.sandbox.midtrans.com"


class PaymentError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def add_months(at, months):
    local = at.astimezone(JAKARTA)
    year, month_index = divmod(local.year * 12 + local.month - 1 + months, 12)
    month = month_index + 1
    return local.replace(year=year, month=month, day=min(local.day, monthrange(year, month)[1])).astimezone(at.tzinfo)


def vip_period(membership, months, now):
    expiry = membership.get("vip_ends_at")
    if expiry and expiry > now:
        return membership["vip_started_at"], add_months(expiry, months), expiry
    trial = membership.get("trial_ends_at")
    remaining = max(trial - now, timedelta()) if trial else timedelta()
    return now, add_months(now, months) + remaining, now + remaining


def payment_state(status, fraud):
    if status in {"capture", "settlement"}:
        return {"accept": "paid", "deny": "failed", None: "paid" if status == "settlement" else "pending"}.get(fraud, "pending")
    return {
        "authorize": "pending", "pending": "pending",
        "deny": "failed", "failure": "failed", "expire": "expired", "cancel": "cancelled",
        "refund": "refunded", "chargeback": "refunded",
        "partial_refund": "review", "partial_chargeback": "review",
    }.get(status, "review")


class Midtrans:
    def __init__(self, key, *, transport=None):
        if not key.startswith("SB-Mid-server-"):
            raise ValueError("Midtrans requires a sandbox server key")
        self.key = key
        self.client = httpx.Client(auth=(key, ""), transport=transport, follow_redirects=False,
                                   timeout=5, limits=httpx.Limits(max_connections=6))

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        self.client.close()

    def verify_notice(self, notice):
        order = notice.get("order_id")
        code = notice.get("status_code")
        gross = notice.get("gross_amount")
        signature = notice.get("signature_key")
        if not (
            isinstance(order, str) and ORDER_ID.fullmatch(order)
            and isinstance(code, str) and re.fullmatch(r"[0-9]{3}", code)
            and isinstance(gross, str) and GROSS.fullmatch(gross)
            and isinstance(signature, str) and re.fullmatch(r"[a-f0-9]{128}", signature)
            and compare_digest(sha512(f"{order}{code}{gross}{self.key}".encode()).hexdigest(), signature)
        ):
            raise PaymentError("Tanda tangan notifikasi tidak valid.", 401)
        return order

    def request(self, method, host, path, **kwargs):
        try:
            response = self.client.request(method, f"https://{host}{path}", **kwargs)
            body = response.json()
            if not isinstance(body, dict):
                raise ValueError
        except (httpx.HTTPError, ValueError):
            raise PaymentError("Midtrans Sandbox belum dapat dihubungi.") from None
        if method == "GET" and (response.status_code == 404 or str(body.get("status_code")) == "404"):
            return None
        if not response.is_success:
            raise PaymentError("Midtrans Sandbox belum mengonfirmasi permintaan.")
        return body

    def checkout(self, order, amount):
        body = self.request(
            "POST", SNAP, "/snap/v1/transactions", json={
                "transaction_details": {"order_id": order, "gross_amount": amount},
                "page_expiry": {"unit": "hour", "duration": 1},
                "expiry": {"start_time": datetime.now(JAKARTA).strftime("%Y-%m-%d %H:%M:%S %z"),
                           "unit": "hour", "duration": 1},
            },
        )
        redirect = body.get("redirect_url")
        try:
            url = urlsplit(redirect) if isinstance(redirect, str) else None
            if not (url and url.scheme == "https" and url.netloc == SNAP
                    and url.path.startswith("/snap/") and len(redirect) <= 2048):
                raise ValueError
        except ValueError:
            raise PaymentError("Tautan pembayaran sandbox tidak valid.") from None
        return redirect

    def status(self, order, amount, *, currency="IDR"):
        body = self.request("GET", CORE, f"/v2/{order}/status")
        if body is None:
            return None
        tx = body.get("transaction_id")
        if body.get("order_id") != order or not isinstance(tx, str) or not 1 <= len(tx) <= 128:
            raise PaymentError("Identitas transaksi Midtrans berbeda.")
        gross = body.get("gross_amount")
        try:
            correct_amount = isinstance(gross, str) and GROSS.fullmatch(gross) and Decimal(gross) == amount
        except InvalidOperation:
            correct_amount = False
        if not correct_amount or body.get("currency") != currency:
            raise PaymentError("Jumlah atau mata uang pembayaran berbeda.")
        raw = body.get("transaction_status")
        fraud = body.get("fraud_status")
        if not (isinstance(raw, str) and re.fullmatch(r"[a-z_]{1,40}", raw)
                and (fraud is None or isinstance(fraud, str) and re.fullmatch(r"[a-z_]{1,40}", fraud))):
            raise PaymentError("Status Midtrans tidak valid.")
        return {"transaction": tx, "provider_status": raw, "state": payment_state(raw, fraud)}
