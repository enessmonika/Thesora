from __future__ import annotations

import time

import pytest

from app.core.security import hash_password, verify_password
from app.services import kaprodi_password_reset_service as svc


class _ScalarResult:
    def __init__(self, value): self._value = value
    def scalar_one_or_none(self): return self._value


class _ResetDb:
    def __init__(self, user, *, commit_error: bool = False):
        self.user = user
        self.commit_error = commit_error
        self.commits = 0
        self.rollbacks = 0
    def execute(self, _stmt): return _ScalarResult(self.user)
    def commit(self):
        self.commits += 1
        if self.commit_error:
            raise RuntimeError("forced commit failure")
    def rollback(self): self.rollbacks += 1


def _kaprodi(user_id=999, *, nip="198500000000000001", email="kaprodi.test@example.test", role="kaprodi"):
    return type("FakeUser", (), {
        "id": user_id,
        "nip": nip,
        "email": email,
        "role": role,
        "is_active": True,
        "password_hash": hash_password("OldPassword123"),
    })()


def _insert_token(user, *, raw="x" * 43, expires_at=None):
    digest = svc._token_digest(raw)
    svc._reset_tokens_by_hash[digest] = svc._ResetToken(
        token_hash=digest,
        user_id=user.id,
        nip=svc.normalize_nip(user.nip),
        email=svc.normalize_email(user.email),
        created_at=time.time(),
        expires_at=time.time() + 60 if expires_at is None else expires_at,
    )
    svc._reset_token_hash_by_user[user.id] = digest
    return raw, digest


def setup_function(): svc.clear_reset_state_for_tests()
def teardown_function(): svc.clear_reset_state_for_tests()


def test_issue_verified_token_only_for_active_kaprodi_and_hash_at_rest():
    user = _kaprodi(); db = _ResetDb(user)
    result = svc.issue_reset_token_for_verified_kaprodi(db, user.id)
    raw = result["reset_token"]; digest = svc._token_digest(raw)
    assert raw != digest
    assert digest in svc._reset_tokens_by_hash
    assert raw not in svc._reset_tokens_by_hash
    assert result["expires_in"] == svc.RESET_TOKEN_TTL_SECONDS
    assert svc._reset_tokens_by_hash[digest].user_id == user.id
    assert svc._reset_tokens_by_hash[digest].nip == user.nip
    assert svc._reset_tokens_by_hash[digest].email == user.email
    assert svc._reset_tokens_by_hash[digest].expires_at > time.time()

    for invalid_user in [_kaprodi(role="mahasiswa"), _kaprodi(role="kaprodi")]:
        if invalid_user.role == "kaprodi": invalid_user.is_active = False
        with pytest.raises(svc.KaprodiPasswordResetError): svc.issue_reset_token_for_verified_kaprodi(_ResetDb(invalid_user), invalid_user.id)
    with pytest.raises(svc.KaprodiPasswordResetError): svc.issue_reset_token_for_verified_kaprodi(_ResetDb(None), 999)


def test_token_expired_one_time_and_invalid():
    user = _kaprodi()
    raw, _digest = _insert_token(user, raw="a" * 43)
    claimed = svc._claim_token(raw); assert claimed.user_id == user.id
    with pytest.raises(svc.KaprodiPasswordResetError): svc._claim_token(raw)  # reuse
    with pytest.raises(svc.KaprodiPasswordResetError): svc._claim_token("not-a-token")

    svc.clear_reset_state_for_tests()
    expired_raw, _ = _insert_token(user, raw="b" * 43, expires_at=time.time() - 1)
    with pytest.raises(svc.KaprodiPasswordResetError): svc._claim_token(expired_raw)


def test_reset_matching_kaprodi_only_changes_password_hash_and_consumes_token():
    user = _kaprodi(); original_hash = user.password_hash
    snapshot = {key: getattr(user, key) for key in ["id", "nip", "email", "role", "is_active"]}
    raw, _digest = _insert_token(user, raw="c" * 43); db = _ResetDb(user)

    result = svc.reset_kaprodi_password_with_verified_token(db, raw_token=raw, new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")

    assert result["message"] == svc.RESET_SUCCESS_MESSAGE
    assert db.commits == 1 and db.rollbacks == 0
    assert user.password_hash != original_hash
    assert not verify_password("OldPassword123", user.password_hash)
    assert verify_password("NewPassword123", user.password_hash)
    assert {key: getattr(user, key) for key in snapshot} == snapshot
    with pytest.raises(svc.KaprodiPasswordResetError): svc._claim_token(raw)


def test_reset_rejects_non_kaprodi_and_identity_or_active_changes_and_rolls_back():
    for mutation in [
        {"role": "mahasiswa"}, {"role": "kaprodi", "is_active": False}, {"nip": "999"}, {"email": "other@example.test"},
    ]:
        svc.clear_reset_state_for_tests()
        user = _kaprodi(); original_hash = user.password_hash
        raw, _ = _insert_token(user, raw="d" * 43)
        claimed_snapshot = svc._reset_tokens_by_hash[svc._token_digest(raw)]
        _ = claimed_snapshot
        # Recreate token after resetting rate limits but keep claimed NIP/email snapshot; mutate current account.
        for key, value in mutation.items(): setattr(user, key, value)
        db = _ResetDb(user)
        with pytest.raises(svc.KaprodiPasswordResetError):
            svc.reset_kaprodi_password_with_verified_token(db, raw_token=raw, new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
        assert user.password_hash == original_hash
        assert db.rollbacks == 1 and db.commits == 0


def test_db_failure_rolls_back():
    user = _kaprodi(); raw, _ = _insert_token(user, raw="e" * 43); db = _ResetDb(user, commit_error=True)
    with pytest.raises(RuntimeError):
        svc.reset_kaprodi_password_with_verified_token(db, raw_token=raw, new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
    assert db.rollbacks == 1


@pytest.mark.parametrize("new_password,confirm_password", [
    ("", ""), ("short", "short"), ("lowercase123", "lowercase123"), ("UPPERCASE123", "UPPERCASE123"), ("NoDigitsAbc", "NoDigitsAbc"), ("NewPassword123", "Mismatch123"),
])
def test_password_strength_and_confirmation(new_password, confirm_password):
    with pytest.raises(svc.KaprodiPasswordResetError): svc.validate_new_password(new_password, confirm_password)


def test_invalid_password_does_not_consume_token():
    user = _kaprodi(); raw, _digest = _insert_token(user, raw="f" * 43); db = _ResetDb(user)
    with pytest.raises(svc.KaprodiPasswordResetError):
        svc.reset_kaprodi_password_with_verified_token(db, raw_token=raw, new_password="NewPassword123", confirm_password="Mismatch123", client_ip="127.0.0.1")
    assert svc._token_digest(raw) in svc._reset_tokens_by_hash
    assert db.commits == 0



def test_direct_development_reset_requires_flag_localhost_and_rejects_production(monkeypatch):
    monkeypatch.setattr(svc.settings if hasattr(svc, "settings") else __import__("app.core.config", fromlist=["settings"]).settings, "app_env", "development") if False else None
    from app.core.config import settings
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.delenv("THESORA_DEV_DIRECT_PASSWORD_RESET", raising=False)
    assert svc.direct_reset_allowed("127.0.0.1") is False
    monkeypatch.setenv("THESORA_DEV_DIRECT_PASSWORD_RESET", "true")
    assert svc.direct_reset_allowed("127.0.0.1") is True
    assert svc.direct_reset_allowed("203.0.113.10") is False
    monkeypatch.setattr(settings, "app_env", "production")
    assert svc.direct_reset_allowed("127.0.0.1") is False


def test_direct_development_reset_disabled_does_not_touch_db(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.delenv("THESORA_DEV_DIRECT_PASSWORD_RESET", raising=False)
    class NoDb:
        def execute(self, *_a, **_k): raise AssertionError("DB must not be touched")
    with pytest.raises(svc.KaprodiPasswordResetError) as exc:
        svc.reset_kaprodi_password_development_direct(NoDb(), new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
    assert exc.value.status_code == 403


def test_direct_development_reset_server_selected_kaprodi_4_only_password_hash(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "app_env", "development"); monkeypatch.setenv("THESORA_DEV_DIRECT_PASSWORD_RESET", "true")
    user = _kaprodi(user_id=svc.DEVELOPMENT_RESET_KAPRODI_ID, nip=svc.DEVELOPMENT_RESET_KAPRODI_NIP, email="kaprodi.test@example.test")
    original_hash = user.password_hash
    snapshot = {key: getattr(user, key) for key in ["id", "nip", "email", "role", "is_active"]}
    db = _ResetDb(user)
    result = svc.reset_kaprodi_password_development_direct(db, new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
    assert result["message"] == "Password berhasil diperbarui"
    assert db.commits == 1 and db.rollbacks == 0
    assert user.password_hash != original_hash
    assert verify_password("NewPassword123", user.password_hash)
    assert not verify_password("OldPassword123", user.password_hash)
    assert {key: getattr(user, key) for key in snapshot} == snapshot


def test_direct_development_reset_rejects_mahasiswa_wrong_target_and_mismatch(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "app_env", "development"); monkeypatch.setenv("THESORA_DEV_DIRECT_PASSWORD_RESET", "true")

    mahasiswa = _kaprodi(user_id=4, nip=svc.DEVELOPMENT_RESET_KAPRODI_NIP, email="kaprodi.test@example.test", role="mahasiswa"); original=mahasiswa.password_hash
    with pytest.raises(svc.KaprodiPasswordResetError):
        svc.reset_kaprodi_password_development_direct(_ResetDb(mahasiswa), new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
    assert mahasiswa.password_hash == original

    wrong = _kaprodi(user_id=4, nip="wrong", email="kaprodi.test@example.test"); original=wrong.password_hash
    with pytest.raises(svc.KaprodiPasswordResetError):
        svc.reset_kaprodi_password_development_direct(_ResetDb(wrong), new_password="NewPassword123", confirm_password="NewPassword123", client_ip="127.0.0.1")
    assert wrong.password_hash == original

    matching = _kaprodi(user_id=4, nip=svc.DEVELOPMENT_RESET_KAPRODI_NIP, email="kaprodi.test@example.test"); original=matching.password_hash; db=_ResetDb(matching)
    with pytest.raises(svc.KaprodiPasswordResetError):
        svc.reset_kaprodi_password_development_direct(db, new_password="NewPassword123", confirm_password="Mismatch123", client_ip="127.0.0.1")
    assert matching.password_hash == original and db.commits == 0

def test_rate_limit():
    for _ in range(svc.REQUEST_MAX_PER_WINDOW):
        svc.check_request_rate_limit(client_ip="127.0.0.1", identifier="198500000000000001")
    with pytest.raises(svc.KaprodiPasswordResetRateLimited):
        svc.check_request_rate_limit(client_ip="127.0.0.1", identifier="198500000000000001")
