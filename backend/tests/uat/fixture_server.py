"""Local UAT bridge to actual GoTrue and PostgREST. Never used by the web build."""
import httpx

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


def fixture_app():
    return create_app(auth_transport=httpx.MockTransport(forward))
