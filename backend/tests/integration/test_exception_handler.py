from __future__ import annotations

import json

from tests.conftest import FakeScalarResult, make_user


def _read_events(log_file_path):
    if not log_file_path.exists():
        return []
    events = []
    for line in log_file_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            events.append(json.loads(line))
    return events


def test_unhandled_exception_returns_500_and_logs_internal_error(app_client, log_file_path):
    client, app, _db = app_client

    async def boom():
        raise RuntimeError("boom-secret-internal")

    # unique path to avoid collision
    route_path = "/__test_boom__"
    if not any(getattr(r, "path", None) == route_path for r in app.router.routes):
        app.add_api_route(route_path, boom, methods=["GET"])

    resp = client.get(route_path)

    assert resp.status_code == 500
    assert resp.json() == {"detail": "Terjadi kesalahan internal."}
    assert "boom-secret-internal" not in resp.text

    events = _read_events(log_file_path)
    internal = [e for e in events if e.get("event_type") == "INTERNAL_ERROR"]
    assert internal, "INTERNAL_ERROR event not found"
    # stack trace should be in server log (controlled) - message/exception may contain it; response must not
    assert any(e.get("reason_code") == "unhandled_exception" for e in internal)
