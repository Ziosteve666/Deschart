from datetime import datetime, timezone
from hashlib import sha512

import httpx
import pytest

from app.b7.payments import Midtrans, PaymentError, payment_state, vip_period

UTC = timezone.utc


def at(month, day, hour=0):
    return datetime(2026, month, day, hour, tzinfo=UTC)


def test_calendar_renewal_and_unused_trial():
    assert vip_period({}, 1, at(1, 31)) == (at(1, 31), at(2, 28), at(1, 31))
    assert vip_period({"trial_ends_at": at(2, 2)}, 1, at(1, 31))[1] == at(3, 2)
    assert vip_period({"vip_started_at": at(1, 31), "vip_ends_at": at(2, 28)}, 1, at(2, 1)) == (
        at(1, 31), at(3, 28), at(2, 28)
    )


def test_provider_signature_checkout_and_authoritative_status():
    key = "SB-Mid-server-test"
    order = "dc-247d4f4cd1224071a337253420a1493d"
    notice = {"order_id": order, "status_code": "200", "gross_amount": "50000.00"}
    notice["signature_key"] = sha512(f"{order}20050000.00{key}".encode()).hexdigest()

    def respond(req):
        assert req.headers["authorization"].startswith("Basic ")
        if req.method == "POST":
            assert req.url.host == "app.sandbox.midtrans.com"
            assert req.url.path == "/snap/v1/transactions"
            return httpx.Response(201, json={"redirect_url": "https://app.sandbox.midtrans.com/snap/v4/redirection/token"})
        assert req.url.host == "api.sandbox.midtrans.com"
        assert req.url.path == f"/v2/{order}/status"
        return httpx.Response(200, json={**notice, "currency": "IDR", "transaction_status": "settlement",
                                        "transaction_id": "tx-1"})

    with Midtrans(key, transport=httpx.MockTransport(respond)) as provider:
        assert provider.verify_notice({**notice, "transaction_status": "deny"}) == order
        with pytest.raises(PaymentError):
            provider.verify_notice({**notice, "gross_amount": "50001.00"})
        assert provider.checkout(order, 50000).endswith("/token")
        assert provider.status(order, 50000)["state"] == "paid"
        with pytest.raises(PaymentError, match="Jumlah"):
            provider.status(order, 50001)


@pytest.mark.parametrize(("raw", "fraud", "expected"), [
    ("capture", "accept", "paid"), ("capture", "challenge", "pending"),
    ("capture", "deny", "failed"), ("settlement", None, "paid"), ("settlement", "challenge", "pending"),
    ("refund", None, "refunded"), ("partial_refund", None, "review"),
    ("deny", None, "failed"), ("expire", None, "expired"), ("cancel", None, "cancelled"),
])
def test_status_mapping(raw, fraud, expected):
    assert payment_state(raw, fraud) == expected
