"""Local UAT bridge to actual GoTrue and PostgREST. Never used by the web build."""
import httpx
from threading import Lock

from app.main import create_app

AUTH = "http://127.0.0.1:55437"
REST = "http://127.0.0.1:55438"


def forward(request):
    parts = request.url.path.split("/", 3)
    upstream = {"auth": AUTH, "rest": REST}[parts[1]]
    query = request.url.query.decode()
    return httpx.request(
        request.method, f"{upstream}/{parts[3]}?{query}",
        headers={key: value for key, value in request.headers.items()
                 if key in ("authorization", "content-type")},
        content=request.content, timeout=5, trust_env=False,
    )


def mock_midtrans():
    orders = {}
    lock = Lock()

    def handle(request):
        import json
        if request.method == "POST":
            order = json.loads(request.content)["transaction_details"]
            with lock:
                orders[order["order_id"]] = order["gross_amount"]
            return httpx.Response(201, json={"redirect_url": "https://app.sandbox.midtrans.com/snap/local-uat"})
        merchant_id = request.url.path.split("/")[2]
        with lock:
            gross = orders.get(merchant_id)
        if gross is None:
            return httpx.Response(404, json={"status_code": "404"})
        return httpx.Response(200, json={"order_id": merchant_id, "transaction_id": "uat-" + merchant_id,
                                        "gross_amount": f"{gross}.00", "currency": "IDR",
                                        "transaction_status": "settlement"})

    return httpx.MockTransport(handle)


def fixture_app():
    return create_app(auth_transport=httpx.MockTransport(forward), payment_transport=mock_midtrans())
