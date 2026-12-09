from __future__ import annotations


def test_cors_allows_localhost_3000(app_client):
    client, _app, _db = app_client
    resp = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_cors_denies_unknown_origin(app_client):
    client, _app, _db = app_client
    resp = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://evil.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    # Starlette CORS returns 400 for disallowed origin preflight
    assert resp.status_code in (400, 403)
    assert resp.headers.get("access-control-allow-origin") is None
