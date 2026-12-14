"""Uji keamanan mekanisme delegasi pengujian (test-only) pada database uji.

Tidak menyentuh database asli: memakai database uji (default
thesora_hard_problem_test) dengan entitas ber-prefix TEST- yang dibersihkan
di teardown.
"""

from __future__ import annotations

import os
import uuid
from urllib.parse import quote_plus

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.api.dependencies import require_kaprodi
from app.api.routes import test_delegation as delegation_module
from app.core import config as config_module
from app.core.database import get_db
from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.supervisor_selection_request import SupervisorSelectionRequest
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User

TEST_DB_HOST = os.getenv("THESORA_TEST_DB_HOST", "127.0.0.1")
TEST_DB_PORT = int(os.getenv("THESORA_TEST_DB_PORT", "3314"))
TEST_DB_USER = os.getenv("THESORA_TEST_DB_USER", "root")
TEST_DB_PASSWORD = os.getenv("THESORA_TEST_DB_PASSWORD", "")
TEST_DB_NAME = os.getenv("THESORA_TEST_DB_NAME", "thesora_hard_problem_test")
FORBIDDEN_DB_NAMES = {"thesora_db", "thesora_quota_test"}

PAYLOAD_SUBMISSION = {
    "title": "Judul delegasi uji",
    "research_background": "Latar belakang delegasi uji.",
    "research_problem": "Rumusan masalah delegasi uji.",
}


def _database_url() -> str:
    return (
        f"mysql+pymysql://{quote_plus(TEST_DB_USER)}:{quote_plus(TEST_DB_PASSWORD)}"
        f"@{TEST_DB_HOST}:{TEST_DB_PORT}/{TEST_DB_NAME}?charset=utf8mb4"
    )


@pytest.fixture(scope="module")
def db_engine():
    if TEST_DB_NAME in FORBIDDEN_DB_NAMES or not TEST_DB_NAME.endswith("_test"):
        pytest.skip(f"Refusing to run against {TEST_DB_NAME!r}.")
    engine = create_engine(_database_url(), pool_pre_ping=True, future=True)
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:  # pragma: no cover - environment dependent
        engine.dispose()
        pytest.skip(f"MariaDB test database tidak dapat diakses: {exc}")
    yield engine
    engine.dispose()


@pytest.fixture()
def scenario(db_engine):
    factory = sessionmaker(bind=db_engine, expire_on_commit=False, future=True)
    suffix = uuid.uuid4().hex[:10]
    ids = {"users": [], "students": [], "submissions": [], "lecturers": []}

    with factory() as db:
        kaprodi = User(
            name=f"Test Kaprodi {suffix}", email=f"test-kap-{suffix}@example.test",
            nip=f"TEST-KAP-{suffix}", password_hash="x", role="kaprodi",
            is_active=1, must_change_password=0,
        )
        db.add(kaprodi)
        db.flush()
        ids["users"].append(kaprodi.id)

        for index in range(2):
            user = User(
                name=f"Test Delegation Student {index} {suffix}",
                email=f"test-deleg-{index}-{suffix}@example.test",
                password_hash="x", role="mahasiswa", is_active=1, must_change_password=0,
            )
            db.add(user)
            db.flush()
            ids["users"].append(user.id)
            student = Student(
                user_id=user.id, student_number=f"TEST-DELEG-{suffix}-{index}",
                full_name=f"Test Delegation Student {index} {suffix}",
                study_program="Teknik Informatika",
            )
            db.add(student)
            db.flush()
            ids["students"].append(student.id)
            submission = ThesisSubmission(
                student_id=student.id, title=f"Judul delegasi {index} {suffix}",
                research_description="Data uji delegasi.", status="diterima",
            )
            db.add(submission)
            db.flush()
            ids["submissions"].append(submission.id)

        for index, used in enumerate([4, 0]):
            lecturer = Lecturer(
                lecturer_number=f"TEST-LEC-DELEG-{suffix}-{index}",
                full_name=f"Test Lecturer Delegation {index} {suffix}",
                email=f"test-lec-deleg-{index}-{suffix}@example.test", is_active=1,
            )
            db.add(lecturer)
            db.flush()
            ids["lecturers"].append(lecturer.id)
            db.add(LecturerQuota(lecturer_id=lecturer.id, max_quota=5, used_quota=used, reserved_quota=0))
        db.commit()

        data = {
            "kaprodi_id": kaprodi.id,
            "student_ids": list(ids["students"]),
            "nims": [f"TEST-DELEG-{suffix}-{i}" for i in range(2)],
            "submission_ids": list(ids["submissions"]),
            "lecturer_ids": list(ids["lecturers"]),
        }

    yield data

    with factory() as db:
        db.execute(delete(NotificationRecipient).where(NotificationRecipient.recipient_user_id.in_(ids["users"])))
        db.execute(delete(Notification).where(Notification.sender_user_id.in_(ids["users"])))
        db.execute(delete(SupervisorSelectionRequest).where(SupervisorSelectionRequest.student_id.in_(ids["students"])))
        db.execute(delete(SupervisorAssignment).where(SupervisorAssignment.submission_id.in_(
            select(ThesisSubmission.id).where(ThesisSubmission.student_id.in_(ids["students"]))
        )))
        db.execute(delete(ThesisSubmission).where(ThesisSubmission.student_id.in_(ids["students"])))
        db.execute(delete(Student).where(Student.id.in_(ids["students"])))
        db.execute(delete(LecturerQuota).where(LecturerQuota.lecturer_id.in_(ids["lecturers"])))
        db.execute(delete(Lecturer).where(Lecturer.id.in_(ids["lecturers"])))
        db.execute(delete(User).where(User.id.in_(ids["users"])))
        db.commit()


@pytest.fixture()
def app_client(db_engine, scenario, isolated_settings, monkeypatch):
    from main import app

    factory = sessionmaker(bind=db_engine, expire_on_commit=False, future=True)

    def override_get_db():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    with factory() as db:
        kaprodi = db.get(User, scenario["kaprodi_id"])

    def override_require_kaprodi():
        return kaprodi

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_kaprodi] = override_require_kaprodi
    monkeypatch.setattr(delegation_module, "get_client_ip", lambda request: "127.0.0.1")
    config_module.settings.test_delegation_enabled = True
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield client, app
    finally:
        config_module.settings.test_delegation_enabled = False
        app.dependency_overrides.clear()


def _post_submission(client, nim, payload=None):
    return client.post(f"/api/test-delegation/mahasiswa/{nim}/thesis-submissions", json=payload or PAYLOAD_SUBMISSION)


def test_rejected_when_flag_disabled(app_client, isolated_settings):
    client, _ = app_client
    isolated_settings.test_delegation_enabled = False
    nim = "TEST-DELEG-ANY"
    response = _post_submission(client, nim)
    assert response.status_code == 403
    assert "tidak aktif" in response.json()["detail"].lower()
    isolated_settings.test_delegation_enabled = True


def test_rejected_from_non_loopback(app_client, scenario, monkeypatch):
    client, _ = app_client
    monkeypatch.setattr(delegation_module, "get_client_ip", lambda request: "10.1.2.3")
    response = _post_submission(client, scenario["nims"][0])
    assert response.status_code == 403
    assert "localhost" in response.json()["detail"].lower()


def test_rejected_without_operator_token(scenario, isolated_settings):
    from main import app

    config_module.settings.test_delegation_enabled = True
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            response = _post_submission(client, scenario["nims"][0])
        assert response.status_code == 401
    finally:
        config_module.settings.test_delegation_enabled = False


def test_unknown_student_rejected(app_client):
    client, _ = app_client
    response = _post_submission(client, "TEST-NOT-IN-DB-999")
    assert response.status_code == 404


def test_active_submission_blocks_delegation(app_client, scenario):
    client, _ = app_client
    response = _post_submission(client, scenario["nims"][0])
    assert response.status_code == 409
    assert "aktif" in response.json()["detail"].lower()


def test_valid_delegation_creates_submission_only_for_target(app_client, scenario, db_engine, isolated_settings):
    client, _ = app_client
    # Jadikan pengajuan seed tidak aktif agar aturan bisnis mengizinkan pengajuan baru.
    with Session(db_engine) as db:
        seed = db.get(ThesisSubmission, scenario["submission_ids"][0])
        seed.status = "ditolak"
        db.commit()

    target_nim = scenario["nims"][0]
    response = _post_submission(client, target_nim)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["student_id"] == scenario["student_ids"][0]

    with Session(db_engine) as db:
        count_target = db.execute(
            select(ThesisSubmission).where(ThesisSubmission.student_id == scenario["student_ids"][0])
        ).scalars().all()
        count_other = db.execute(
            select(ThesisSubmission).where(ThesisSubmission.student_id == scenario["student_ids"][1])
        ).scalars().all()
    assert len(count_target) == 2  # seed + baru
    assert len(count_other) == 1   # seed saja

    log_path = isolated_settings.log_file_path
    events = []
    if os.path.exists(log_path):
        with open(log_path, encoding="utf-8", errors="replace") as handle:
            events = [line for line in handle if "TEST_DELEGATION" in line]
    assert len(events) >= 1
    log_text = "\n".join(events)
    assert target_nim in log_text
    assert '"operator_user_id"' in log_text


def test_quota_enforced_via_delegation(app_client, scenario, db_engine):
    client, _ = app_client
    lec1, lec2 = scenario["lecturer_ids"]
    payload = {"supervisor_1_id": lec1, "supervisor_2_id": lec2}

    first = client.post(f"/api/test-delegation/mahasiswa/{scenario['nims'][0]}/supervisor-registrations", json=payload)
    second = client.post(f"/api/test-delegation/mahasiswa/{scenario['nims'][1]}/supervisor-registrations", json=payload)

    assert first.status_code == 201, first.text
    assert second.status_code == 409, second.text
    assert "penuh" in second.json()["detail"].lower()

    with Session(db_engine) as db:
        quota = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == lec1)).scalar_one()
        assignments = db.execute(
            select(SupervisorAssignment).where(SupervisorAssignment.submission_id.in_(scenario["submission_ids"]))
        ).scalars().all()
    assert int(quota.used_quota) == 5
    assert int(quota.reserved_quota) == 0
    assert len(assignments) == 1
