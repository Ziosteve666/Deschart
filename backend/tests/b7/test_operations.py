from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from hashlib import sha512
from uuid import UUID, uuid4

import httpx
from fastapi.testclient import TestClient

from app.main import create_app


def test_disabled_and_normal_user_admin_gate(tmp_path, monkeypatch):
    setup_app(tmp_path, monkeypatch)
    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(lambda request:
                    httpx.Response(200, json={"id": str(uuid4()), "email_confirmed_at": "confirmed"})))) as client:
        assert client.get("/api/b7/admin/overview").status_code == 401
        assert client.post("/api/b7/payments/midtrans/notification", json={}).status_code == 404
        assert client.post("/api/b7/payments/midtrans/notification", content="x" * 33000).status_code == 413


def setup_app(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<html></html>")
    monkeypatch.setenv("DESCHART_B4_ENABLED", "1")
    monkeypatch.setenv("DESCHART_SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("DESCHART_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testing")
    monkeypatch.setenv("DESCHART_B7_PAYMENT_MODE", "LIVE")


def exercise_payment_api(client, owner, member, stranger, provider, key):
    def admin(path, body):
        return client.post("/api/b7/admin" + path, json=body, headers=owner)

    assert client.get("/api/b7/admin/overview", headers=member).status_code == 403
    assert client.get("/api/b7/admin/users", headers=owner).json()["items"]
    plan_data = {"name": "VIP UAT", "duration": 1, "price": 50000, "enabled": True}
    response = admin("/plans", plan_data)
    assert response.status_code == 201, response.text
    plan = response.json()["id"]
    assert client.get("/api/b7/catalog", headers=member).json()["plans"][0]["price"] == 50000
    expires = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    response = admin("/vouchers", {"kind": "discount", "code": "SALE20", "percent": 20, "max_uses": 1,
                                  "expires_at": expires, "enabled": True})
    assert response.status_code == 201, response.text
    request = {"plan_id": plan, "voucher": "SALE20", "request_id": str(uuid4())}
    assert client.post("/api/b7/orders", json={**request, "gross": 1}, headers=member).status_code == 422
    assert client.post("/api/b7/orders", json=request, headers=member).status_code == 201
    order = client.post("/api/b7/orders", json=request, headers=member).json()
    assert order["gross"] == 40000 and order["status"] == "pending" and order["redirect_url"]
    assert client.post("/api/b7/orders", json={**request, "request_id": str(uuid4())}, headers=stranger).status_code == 409
    assert client.put(f"/api/b7/admin/plans/{plan}", json={**plan_data, "price": 60000}, headers=owner).status_code == 200
    assert client.get(f"/api/b7/orders/{order['id']}", headers=stranger).status_code == 404
    assert client.post(f"/api/b7/orders/{order['id']}/reconcile", headers=stranger).status_code == 404
    assert client.get(f"/api/b7/orders/{order['id']}", headers=member).json()["gross"] == 40000
    assert client.get("/api/b4/membership", headers=member).json()["state"] == "TRIAL_ACTIVE"

    def notify(order, amount=None, *, valid=True):
        merchant_id = "dc-" + order["id"].replace("-", "")
        gross = f"{amount if amount is not None else order['gross']}.00"
        signed = sha512(f"{merchant_id}200{gross}{key}".encode()).hexdigest()
        return client.post("/api/b7/payments/midtrans/notification",
                           json={"order_id": merchant_id, "status_code": "200", "gross_amount": gross,
                                 "signature_key": signed if valid else "0" * 128})

    assert notify(order, valid=False).status_code == 401
    assert notify(order, 1000).status_code == 409
    provider[order["id"]] = ("settlement", 39999)
    assert notify(order).status_code == 502
    assert client.get("/api/b4/membership", headers=member).json()["state"] == "TRIAL_ACTIVE"
    provider[order["id"]] = ("settlement", 40000)
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert [r.status_code for r in pool.map(notify, [order, order])] == [204, 204]
    member_row = client.get("/api/b4/membership", headers=member).json()
    assert member_row["state"] == "VIP_ACTIVE" and member_row["vip_ends_at"] > member_row["trial_ends_at"]
    provider[order["id"]] = ("pending", 40000)
    assert notify(order).status_code == 204
    assert client.get("/api/b4/membership", headers=member).json()["vip_ends_at"] == member_row["vip_ends_at"]

    failed = client.post("/api/b7/orders", headers=member,
                         json={"plan_id": plan, "request_id": str(uuid4())}).json()
    provider[failed["id"]] = ("deny", 60000)
    assert notify(failed).status_code == 204
    assert client.get(f"/api/b7/orders/{failed['id']}", headers=member).json()["status"] == "failed"
    provider[order["id"]] = ("refund", 40000)
    assert notify(order).status_code == 204
    assert notify(order).status_code == 204
    assert client.get(f"/api/b7/orders/{order['id']}", headers=member).json()["status"] == "refunded"
    assert client.get("/api/b4/membership", headers=member).json()["state"] == "TRIAL_ACTIVE"

    assert admin("/vouchers", {"kind": "free", "code": "FREE1", "duration": 1, "max_uses": 1,
                               "expires_at": expires, "enabled": True}).status_code == 201
    def redeem(headers):
        return client.post("/api/b7/redeem", json={"code": "FREE1"}, headers=headers).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(redeem, [member, stranger])) == [200, 409]
    response = client.get("/api/b7/admin/audit", headers=owner)
    assert sum(x["action"] == "membership.payment_grant" and x["reason"] == order["id"] for x in response.json()["items"]) == 1
    assert sum(x["action"] == "membership.payment_reversed" and x["reason"] == order["id"] for x in response.json()["items"]) == 1
    assert client.get("/api/b7/admin/payments?status=failed", headers=owner).json()["items"][0]["id"] == failed["id"]

    expired = client.post("/api/b7/orders", headers=member,
                          json={"plan_id": plan, "request_id": str(uuid4())}).json()
    provider[expired["id"]] = ("expire", 60000)
    assert notify(expired).status_code == 204
    assert client.get(f"/api/b7/orders/{expired['id']}", headers=member).json()["status"] == "expired"

    user = client.get("/api/b4/membership", headers=member).json()["user_id"]
    owner_id = client.get("/api/b4/membership", headers=owner).json()["user_id"]
    target = f"/users/{user}"
    assert admin(f"/users/{owner_id}", {"action": "suspend", "reason": "Owner protection"}).status_code == 409
    assert admin(target, {"action": "suspend", "reason": "UAT verified suspension"}).json()["state"] == "SUSPENDED"
    assert client.post("/api/b7/quote", json={"plan_id": plan}, headers=member).status_code == 403
    assert admin(target, {"action": "reactivate", "reason": "UAT reactivation"}).status_code == 200
    granted = admin(target, {"action": "grant", "duration": 3, "reason": "UAT admin grant"}).json()
    assert granted["state"] == "VIP_ACTIVE"
    extended = admin(target, {"action": "grant", "duration": 1, "reason": "UAT admin renewal"}).json()
    assert extended["vip_started_at"] == granted["vip_started_at"] and extended["vip_ends_at"] > granted["vip_ends_at"]
    assert admin(target, {"action": "revoke", "reason": "UAT revoke"}).json()["state"] == "TRIAL_ACTIVE"
    assert admin(target, {"action": "disable", "reason": "UAT disable"}).json()["state"] == "DISABLED"


def test_persistent_commerce(tmp_path, monkeypatch):
    import base64
    import hmac
    import json
    import os
    from hashlib import sha256

    import pytest
    import psycopg

    if not (secret := os.getenv("UAT_JWT_SECRET")):
        pytest.skip("requires the disposable GoTrue and PostgreSQL UAT")
    setup_app(tmp_path, monkeypatch)
    key = "SB-Mid-server-uat-mock"
    monkeypatch.setenv("DESCHART_B7_PAYMENT_MODE", "SANDBOX")
    monkeypatch.setenv("DESCHART_B7_MIDTRANS_SERVER_KEY", key)
    providers = {}
    auth_endpoint = "http://127.0.0.1:55437"
    rest_endpoint = "http://127.0.0.1:55438"

    def forward(req):
        _, namespace, _, path = req.url.path.split("/", 3)
        upstream = {"auth": auth_endpoint, "rest": rest_endpoint}[namespace]
        return httpx.request(req.method, f"{upstream}/{path}?{req.url.query.decode()}",
                             headers={k: v for k, v in req.headers.items() if k in ("authorization", "content-type")},
                             content=req.content, trust_env=False)

    def provider(req):
        if req.method == "POST":
            return httpx.Response(201, json={"redirect_url": "https://app.sandbox.midtrans.com/snap/uat-checkout"})
        identifier = str(UUID(req.url.path.split("/")[2][3:]))
        response = providers.get(identifier)
        if response is None:
            return httpx.Response(404, json={"status_code": "404"})
        status, amount = response
        return httpx.Response(200, json={"order_id": "dc-" + identifier.replace("-", ""),
                                        "transaction_id": "tx-" + identifier, "gross_amount": f"{amount}.00",
                                        "currency": "IDR", "transaction_status": status})

    def encode(raw):
        return base64.urlsafe_b64encode(raw).rstrip(b"=")

    def new_user():
        email, password = f"commerce-{uuid4()}@example.com", str(uuid4())
        claims = json.dumps({"role": "service_role", "exp": int(datetime.now(timezone.utc).timestamp()) + 60})
        prefix = encode(b'{"alg":"HS256","typ":"JWT"}') + b"." + encode(claims.encode())
        token = prefix + b"." + encode(hmac.new(secret.encode(), prefix, sha256).digest())
        response = httpx.post(f"{auth_endpoint}/admin/users",
                              headers={"authorization": f"Bearer {token.decode()}"},
                              json={"email": email, "password": password, "email_confirm": True})
        response.raise_for_status()
        return signed_in(email, password)

    def signed_in(email, password):
        response = httpx.post(f"{auth_endpoint}/token", params={"grant_type": "password"},
                              json={"email": email, "password": password})
        response.raise_for_status()
        return {"authorization": "Bearer " + response.json()["access_token"]}

    member, stranger = new_user(), new_user()
    owner = signed_in(os.environ["UAT_OWNER_EMAIL"], os.environ["UAT_OWNER_PASSWORD"])
    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(forward),
                              payment_transport=httpx.MockTransport(provider))) as client:
        assert client.post("/api/b4/trial", headers=member).status_code == 204
        exercise_payment_api(client, owner, member, stranger, providers, key)
        assert client.get("/api/b7/admin/overview", headers=owner).json()["members"]["registered"] >= 3

    with psycopg.connect(os.environ["DESCHART_B6_TEST_ADMIN_DSN"]) as admin:
        assert not admin.execute(
            "select has_schema_privilege('authenticated','deschart_operations','usage')"
        ).fetchone()[0]
        assert not admin.execute(
            "select has_table_privilege('deschart_operations','deschart_operations.audit','update')"
        ).fetchone()[0]

    exercise_eod_control(monkeypatch, owner, member, forward)
    exercise_private_csv(tmp_path, monkeypatch, owner, member, forward)


def exercise_private_csv(tmp_path, monkeypatch, owner, member, forward):
    from app.b3 import http, jobs
    from app.engines.calendar import previous_trading_day
    from app.market_data.models import JAKARTA

    at = datetime(2026, 11, 26, 19, tzinfo=JAKARTA)

    class ScanClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return at.astimezone(tz) if tz else at.replace(tzinfo=None)

    monkeypatch.setattr(http, "datetime", ScanClock)
    monkeypatch.setattr(jobs, "datetime", ScanClock)
    monkeypatch.setenv("DESCHART_B3_PROVIDER", "personal_csv")
    monkeypatch.delenv("DESCHART_B6_CSV_BUNDLE", raising=False)
    days = [at.date()]
    for _ in range(79):
        days.append(previous_trading_day(days[-1]))

    def candles(sessions, turnover):
        header = "Date,Open,High,Low,Close,Volume,Regular Turnover IDR\n"
        return header + "".join(f"{day},120,140,100,125,20000000,{turnover}\n" for day in sessions)

    bundle = {
        "source": "authorized_csv", "currency": "IDR", "volume_unit": "shares", "timezone": "Asia/Jakarta",
        "adjustment": "raw", "acquired_at": at.isoformat(), "final_through": at.date().isoformat(),
        "symbols": {"BBCA.JK": candles(days, 2_500_000_000), "BBRI.JK": candles(days, ""),
                    "TLKM.JK": candles(days[1:], 2_500_000_000)},
    }
    payload = {"permission_confirmed": True, "bundle": bundle}
    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(forward))) as client:
        assert client.get("/api/b3/status", headers=member).status_code == 403
        assert client.get("/api/b3/status", headers=owner).status_code == 503
        assert client.post("/api/b3/admin/csv", headers=member, json=payload).status_code == 403
        assert client.put("/api/b3/admin/eod", headers=member, json={"paused": False}).status_code == 403
        assert client.put("/api/b3/admin/eod", headers=owner, json={"paused": False}).status_code == 409
        assert client.post("/api/b3/admin/csv", headers=owner, json={**payload, "permission_confirmed": False}).status_code == 422
        response = client.post("/api/b3/admin/csv", headers=owner, json=payload)
        assert response.status_code == 201, response.text
        imported = response.json()
        assert len(imported["ticker_coverage"]) == 3
        assert client.post("/api/b3/admin/csv", headers=owner, json=payload).json()["revision"] == imported["revision"]
        lagging = {**bundle, "symbols": {"TLKM.JK": bundle["symbols"]["TLKM.JK"]}}
        assert client.post("/api/b3/admin/csv", headers=owner, json=payload | {"bundle": lagging}).status_code == 422
        older = {
            **lagging, "final_through": str(days[1]), "acquired_at": at.replace(day=days[1].day).isoformat(),
        }
        assert client.post("/api/b3/admin/csv", headers=owner, json=payload | {"bundle": older}).status_code == 409
        assert client.get("/api/b3/tickers?query=bbca.jk", headers=owner).json()["symbols"] == ["BBCA"]

        price = client.get("/api/b3/stocks/BBCA.JK", headers=owner).json()
        assert price["series"][-1]["close"] == 125 and price["series"][-1]["volume"] == 20_000_000
        assert price["provenance"]["adjustment"] == "raw"
        assert all(item["reference"] is None and item["status"] != "SETUP_VALID"
                   for item in price["contracts"]["planner"]["items"])

        stale = client.get("/api/b3/stocks/TLKM", headers=owner).json()
        assert stale["provenance"]["historical_prices"] and stale["series"] and not stale["markers"]
        assert client.get("/api/b3/corporate-actions", headers=owner).json() == {"status": "unavailable"}

        response = client.post("/api/b3/scans", headers=owner)
        assert response.status_code == 202, response.text
        job = client.get("/api/b3/scans/" + response.json()["id"], headers=owner).json()
        assert job["status"] == "partial"
        assert job["counts"] == {"success": 1, "skipped": 0, "unavailable": 2, "failed": 0}
        outcomes = {row["ticker"]: row for row in job["outcomes"]}
        assert outcomes["BBRI"]["notice"] and outcomes["TLKM"]["notice"] != outcomes["BBRI"]["notice"]
        result = client.get("/api/b3/screener", headers=owner).json()
        assert result["current"] and result["job"]["id"] == job["id"]
        assert client.post("/api/b3/eod/trigger").status_code == 404

    with TestClient(create_app(tmp_path, auth_transport=httpx.MockTransport(forward))) as restarted:
        assert restarted.get("/api/b3/stocks/BBCA", headers=owner).json()["provenance"]["revision"] == price["provenance"]["revision"]


def exercise_eod_control(monkeypatch, owner, member, forward):
    import os

    from fastapi import FastAPI

    from app.b3.http import create_router
    from app.b3.market import FixtureProvider
    from app.b4.accounts import Accounts
    from app.b7.database import Operations

    token = "eod-test-credential-" + uuid4().hex
    monkeypatch.setenv("DESCHART_B3_EOD_TOKEN", token)
    accounts = Accounts(httpx.MockTransport(forward))
    ops = Operations(os.environ["DESCHART_B3_DATABASE_URL"], accounts.owner_id)
    app = FastAPI()
    app.include_router(accounts.router())
    app.include_router(create_router(FixtureProvider(), limit=5, test_fixture_eod=True,
                                     accounts=accounts, operations=ops))
    machine = {"authorization": f"Bearer {token}"}
    with TestClient(app) as client:
        assert client.get("/api/b3/eod/plan", headers=machine).status_code == 404
        assert client.get("/api/b3/eod/plan", headers=member).status_code == 401
        assert client.put("/api/b3/admin/eod", headers=member, json={"paused": False}).status_code == 403
        enabled = client.put("/api/b3/admin/eod", headers=owner, json={"paused": False})
        assert enabled.status_code == 200 and enabled.json()["enabled"]
        assert client.get("/api/b3/eod/plan", headers=owner).status_code == 401
        assert client.get("/api/b3/eod/plan", headers=machine).json()["current"] == "2026-11-26"
        paused = client.put("/api/b3/admin/eod", headers=owner, json={"paused": True})
        assert paused.status_code == 200 and not paused.json()["enabled"]
        assert client.get("/api/b3/eod/plan", headers=machine).status_code == 404
