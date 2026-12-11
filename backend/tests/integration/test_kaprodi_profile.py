"""Integration tests untuk profil akun Kaprodi (nama, NIP, email, foto)."""

from __future__ import annotations

from unittest.mock import patch

from tests.conftest import FakeScalarResult, make_user


def _auth_header(token: str = "validtoken") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _kaprodi(**overrides):
    user = make_user(
        user_id=2,
        name="Kaprodi Development",
        role="kaprodi",
        is_active=True,
        must_change_password=False,
        email="kaprodi@example.com",
        **overrides,
    )
    user.nip = "198001012005011001"
    return user


def _patch_token():
    return patch(
        "app.api.dependencies.decode_access_token",
        return_value={"sub": "2", "role": "kaprodi"},
    )


def test_kaprodi_can_read_own_profile(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_result = FakeScalarResult(user)

    with _patch_token():
        resp = client.get("/api/kaprodi/profile", headers=_auth_header())

    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == 2
    assert body["name"] == "Kaprodi Development"
    assert body["nip"] == "198001012005011001"
    assert body["email"] == "kaprodi@example.com"
    assert body["role"] == "kaprodi"
    assert body["profile_photo_url"] is None


def test_kaprodi_can_update_name_nip_and_email(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    original_hash = user.password_hash
    fake_db.execute_queue = [
        FakeScalarResult(user),  # require_kaprodi
        FakeScalarResult(None),  # cek NIP unik
        FakeScalarResult(None),  # cek email unik
    ]

    with _patch_token():
        resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={
                "name": "  Kaprodi   Baru  ",
                "nip": " 198001012005011002 ",
                "email": "  Kaprodi.Baru@Example.COM ",
            },
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["name"] == "Kaprodi Baru"
    assert body["nip"] == "198001012005011002"
    assert body["email"] == "kaprodi.baru@example.com"
    assert body["role"] == "kaprodi"
    assert user.password_hash == original_hash
    assert fake_db.committed is True



def test_kaprodi_can_update_identity_and_optional_password_atomically(app_client):
    from app.core.security import hash_password, verify_password

    client, _app, fake_db = app_client
    user = _kaprodi()
    user.password_hash = hash_password("OldPassword123")
    user.must_change_password = True
    original_role = user.role
    original_must_change_password = user.must_change_password
    original_hash = user.password_hash
    fake_db.execute_queue = [FakeScalarResult(user), FakeScalarResult(None), FakeScalarResult(None)]

    with _patch_token():
        resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={
                "name": "Kaprodi Baru",
                "nip": "198001012005011002",
                "email": "kaprodi.baru@example.com",
                "current_password": "OldPassword123",
                "new_password": "NewPassword123",
                "confirm_password": "NewPassword123",
            },
        )

    assert resp.status_code == 200
    assert resp.json()["name"] == "Kaprodi Baru"
    assert user.nip == "198001012005011002"
    assert user.email == "kaprodi.baru@example.com"
    assert user.password_hash != original_hash
    assert verify_password("NewPassword123", user.password_hash)
    assert not verify_password("OldPassword123", user.password_hash)
    assert user.role == original_role
    assert user.must_change_password == original_must_change_password == True
    assert fake_db.committed is True


def test_kaprodi_wrong_current_password_and_mismatch_do_not_mutate(app_client):
    from app.core.security import hash_password

    for extra in (
        {"current_password": "WrongPassword123", "new_password": "NewPassword123", "confirm_password": "NewPassword123"},
        {"current_password": "OldPassword123", "new_password": "NewPassword123", "confirm_password": "Mismatch123"},
    ):
        client, _app, fake_db = app_client
        user = _kaprodi(); user.password_hash = hash_password("OldPassword123")
        original_hash = user.password_hash
        fake_db.execute_queue = [FakeScalarResult(user)]
        payload = {"name": "Kaprodi Baru", "nip": user.nip, "email": user.email, **extra}
        with _patch_token():
            resp = client.put("/api/kaprodi/profile", headers=_auth_header(), json=payload)
        assert resp.status_code == 400
        assert user.password_hash == original_hash
        assert user.name == "Kaprodi Development"
        assert fake_db.committed is False
        fake_db.execute_queue = []


def test_kaprodi_blank_new_password_does_not_verify_or_change_password(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi(); original_hash = user.password_hash
    fake_db.execute_queue = [FakeScalarResult(user), FakeScalarResult(None), FakeScalarResult(None)]
    with _patch_token(), patch("app.api.routes.kaprodi_profile.verify_password", return_value=True) as verify_mock:
        resp = client.put("/api/kaprodi/profile", headers=_auth_header(), json={"name": "Kaprodi Baru", "nip": user.nip, "email": user.email, "current_password": "anything", "new_password": "", "confirm_password": "anything"})
    assert resp.status_code == 200
    assert verify_mock.call_count == 0
    assert user.password_hash == original_hash

def test_kaprodi_cannot_submit_role_or_password_via_profile(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_result = FakeScalarResult(user)

    with _patch_token():
        resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={
                "name": "Kaprodi Baru",
                "nip": "198001012005011001",
                "email": "kaprodi@example.com",
                "role": "mahasiswa",
                "password_hash": "hacked",
            },
        )

    assert resp.status_code == 422
    assert user.role == "kaprodi"
    assert user.password_hash == "hashed"
    assert fake_db.committed is False


def test_kaprodi_profile_requires_name_nip_and_email(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_result = FakeScalarResult(user)

    with _patch_token():
        for payload in (
            {"nip": "198001012005011001", "email": "kaprodi@example.com"},
            {"name": "Kaprodi", "email": "kaprodi@example.com"},
            {"name": "Kaprodi", "nip": "198001012005011001"},
            {"name": "   ", "nip": "198001012005011001", "email": "kaprodi@example.com"},
            {"name": "Kaprodi", "nip": "198001012005011001", "email": "bukan-email"},
        ):
            resp = client.put("/api/kaprodi/profile", headers=_auth_header(), json=payload)
            assert resp.status_code == 422, payload

    assert fake_db.committed is False


def test_kaprodi_duplicate_nip_is_rejected(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_queue = [
        FakeScalarResult(user),  # require_kaprodi
        FakeScalarResult(99),  # NIP dipakai akun lain
    ]

    with _patch_token():
        resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={
                "name": "Kaprodi Development",
                "nip": "198001012005011009",
                "email": "kaprodi@example.com",
            },
        )

    assert resp.status_code == 409
    assert "NIP" in resp.json()["detail"]
    assert user.nip == "198001012005011001"
    assert fake_db.committed is False


def test_kaprodi_duplicate_email_is_rejected(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_queue = [
        FakeScalarResult(user),  # require_kaprodi
        FakeScalarResult(None),  # NIP bebas
        FakeScalarResult(7),  # email dipakai akun lain
    ]

    with _patch_token():
        resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={
                "name": "Kaprodi Development",
                "nip": "198001012005011001",
                "email": "mahasiswa@example.com",
            },
        )

    assert resp.status_code == 409
    assert "Email" in resp.json()["detail"]
    assert user.email == "kaprodi@example.com"
    assert fake_db.committed is False


def test_kaprodi_can_upload_own_photo(app_client):
    client, _app, fake_db = app_client
    user = _kaprodi()
    fake_db.execute_result = FakeScalarResult(user)
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"0" * 64

    with _patch_token(), patch(
        "app.api.routes.kaprodi_profile.save_profile_photo",
        return_value="storage/profile_photos/2/profile-test.png",
    ), patch(
        "app.api.routes.kaprodi_profile.delete_storage_file",
    ) as delete_mock:
        resp = client.post(
            "/api/kaprodi/profile/photo",
            headers=_auth_header(),
            files={"file": ("avatar.png", png_bytes, "image/png")},
        )

    assert resp.status_code == 200
    assert resp.json()["profile_photo_url"] == "/api/kaprodi/profile/photo/me"
    assert user.profile_photo_path == "storage/profile_photos/2/profile-test.png"
    assert fake_db.committed is True
    # Foto lama tidak ada, jadi tidak ada file yang dihapus.
    delete_mock.assert_not_called()


def test_mahasiswa_cannot_access_kaprodi_profile(app_client):
    client, _app, fake_db = app_client
    user = make_user(user_id=1, role="mahasiswa", is_active=True, must_change_password=False)
    fake_db.execute_result = FakeScalarResult(user)

    with patch(
        "app.api.dependencies.decode_access_token",
        return_value={"sub": "1", "role": "mahasiswa"},
    ):
        get_resp = client.get("/api/kaprodi/profile", headers=_auth_header())
        put_resp = client.put(
            "/api/kaprodi/profile",
            headers=_auth_header(),
            json={"name": "Bukan Kaprodi", "nip": "1", "email": "x@example.com"},
        )
        photo_resp = client.post(
            "/api/kaprodi/profile/photo",
            headers=_auth_header(),
            files={"file": ("avatar.png", b"\x89PNG\r\n\x1a\n", "image/png")},
        )

    assert get_resp.status_code == 403
    assert put_resp.status_code == 403
    assert photo_resp.status_code == 403
