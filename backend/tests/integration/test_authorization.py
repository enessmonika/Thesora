from __future__ import annotations

from unittest.mock import patch

from tests.conftest import FakeScalarResult, make_user


def _auth_header(token: str = "validtoken") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_token_valid_mahasiswa_can_access_me(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=1, role="mahasiswa", is_active=True, must_change_password=False)
    fake_db.execute_result = FakeScalarResult(user)
    profile = type(
        "S",
        (),
        {
            "student_number": "12345",
            "full_name": "Test User",
            "study_program": "TI",
            "faculty": None,
            "cohort_year": None,
            "date_of_birth": None,
            "profile_photo_path": None,
        },
    )()

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "1", "role": "mahasiswa"}):
        with patch("app.api.routes.auth.load_student_profile_by_user_id", return_value=profile):
            resp = client.get("/api/auth/me", headers=_auth_header())

    assert resp.status_code == 200
    assert resp.json()["role"] == "mahasiswa"


def test_token_invalid_returns_401(app_client):
    client, _app, _db = app_client
    with patch("app.api.dependencies.decode_access_token", side_effect=ValueError("invalid")):
        resp = client.get("/api/auth/me", headers=_auth_header("bad"))

    assert resp.status_code == 401
    assert resp.json()["detail"] == "Token autentikasi tidak valid."


def test_token_expired_returns_401(app_client):
    client, _app, _db = app_client
    with patch("app.api.dependencies.decode_access_token", side_effect=ValueError("Token kedaluwarsa.")):
        resp = client.get("/api/auth/me", headers=_auth_header("expired"))

    assert resp.status_code == 401


def test_user_not_found_returns_401(app_client):
    client, _app, fake_db = app_client
    fake_db.execute_result = FakeScalarResult(None)
    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "999", "role": "mahasiswa"}):
        resp = client.get("/api/auth/me", headers=_auth_header())

    assert resp.status_code == 401


def test_role_token_mismatch_returns_403(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=1, role="mahasiswa", is_active=True, must_change_password=False)
    fake_db.execute_result = FakeScalarResult(user)

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "1", "role": "kaprodi"}):
        resp = client.get("/api/auth/me", headers=_auth_header())

    assert resp.status_code == 403


def test_mahasiswa_cannot_access_kaprodi_endpoint(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=1, role="mahasiswa", is_active=True, must_change_password=False)
    fake_db.execute_result = FakeScalarResult(user)

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "1", "role": "mahasiswa"}):
        resp = client.get("/api/kaprodi/thesis-submissions", headers=_auth_header())

    assert resp.status_code == 403


def test_kaprodi_can_access_kaprodi_endpoint(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=2, role="kaprodi", is_active=True, must_change_password=False)
    # first execute call (dependency) returns user; second (route list query) returns empty list
    class Result:
        def __init__(self, value):
            self._value = value
        def scalar_one_or_none(self):
            return self._value
        def scalars(self):
            return self
        def all(self):
            return []

    fake_db.execute = lambda *a, **k: Result(user) if fake_db.execute_result is None else fake_db.execute_result
    # make dependency return user, but route query also uses db.execute; easier to patch route service
    fake_db.execute_result = None
    # simpler: patch the route handler's db access by making execute return user first then empty
    calls = {"n": 0}
    def exec_side_effect(*a, **k):
        calls["n"] += 1
        if calls["n"] == 1:
            return FakeScalarResult(user)
        return Result([])
    fake_db.execute = exec_side_effect

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "2", "role": "kaprodi"}):
        resp = client.get("/api/kaprodi/thesis-submissions", headers=_auth_header())

    # 200 with empty list is acceptable; key is not 401/403
    assert resp.status_code == 200


def test_must_change_password_does_not_block_regular_endpoint(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=1, role="mahasiswa", is_active=True, must_change_password=True)
    fake_db.execute_result = FakeScalarResult(user)
    profile = type(
        "S",
        (),
        {
            "student_number": "12345",
            "full_name": "Test User",
            "study_program": "TI",
            "faculty": None,
            "cohort_year": None,
            "date_of_birth": None,
            "profile_photo_path": None,
        },
    )()

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "1", "role": "mahasiswa"}):
        with patch("app.api.routes.auth.load_student_profile_by_user_id", return_value=profile):
            resp = client.get("/api/auth/me", headers=_auth_header())

    assert resp.status_code == 200
    assert resp.json()["must_change_password"] is True
