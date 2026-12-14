"""Uji alur pengajuan judul (POST /api/thesis-submissions) pada database uji.

Test ini HANYA boleh menunjuk database uji (default thesora_hard_problem_test).
Setiap test membuat data sendiri (user, mahasiswa, pengajuan) ber-prefix TEST-
dan menghapusnya kembali pada teardown, sehingga data panduan manual dan
database produksi tidak berubah.

Jalankan dari folder backend:
    .venv\\Scripts\\python.exe -m pytest tests/integration/test_thesis_submission_flow.py -v
"""

from __future__ import annotations

import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from types import SimpleNamespace
from urllib.parse import quote_plus

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, delete, func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.api.dependencies import require_mahasiswa
from app.core.database import get_db
from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.thesis_submission import ThesisSubmissionCreate
from app.services.thesis_submission_service import (
    ThesisSubmissionConflictError,
    create_submission,
)

TEST_DB_HOST = os.getenv("THESORA_TEST_DB_HOST", "127.0.0.1")
TEST_DB_PORT = int(os.getenv("THESORA_TEST_DB_PORT", "3314"))
TEST_DB_USER = os.getenv("THESORA_TEST_DB_USER", "root")
TEST_DB_PASSWORD = os.getenv("THESORA_TEST_DB_PASSWORD", "")
TEST_DB_NAME = os.getenv("THESORA_TEST_DB_NAME", "thesora_hard_problem_test")

FORBIDDEN_DB_NAMES = {"thesora_db", "thesora_quota_test"}

ACTIVE_STATUSES = ("menunggu_peninjauan", "diterima", "ditetapkan")


def _safe_db_name(name: str) -> bool:
    if name in FORBIDDEN_DB_NAMES:
        return False
    return name.endswith("_test")


def _database_url() -> str:
    user = quote_plus(TEST_DB_USER)
    password = quote_plus(TEST_DB_PASSWORD)
    return (
        f"mysql+pymysql://{user}:{password}@{TEST_DB_HOST}:{TEST_DB_PORT}/"
        f"{TEST_DB_NAME}?charset=utf8mb4"
    )


def _payload(title: str = "Judul uji otomatis") -> ThesisSubmissionCreate:
    return ThesisSubmissionCreate(
        title=title,
        research_background="Latar belakang uji otomatis.",
        research_problem="Rumusan masalah uji otomatis.",
        research_objectives="Tujuan uji otomatis.",
        research_method="Metode uji otomatis.",
    )


@dataclass
class SubmissionScenario:
    student_id: int
    user_id: int
    other_student_id: int
    other_user_id: int


@pytest.fixture(scope="module")
def db_engine():
    if not _safe_db_name(TEST_DB_NAME):
        pytest.skip(f"Refusing to run thesis submission tests against {TEST_DB_NAME!r}.")

    engine = create_engine(
        _database_url(),
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        future=True,
    )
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
    session_factory = sessionmaker(bind=db_engine, expire_on_commit=False, future=True)
    suffix = uuid.uuid4().hex[:10]
    user_ids: list[int] = []
    student_ids: list[int] = []

    with session_factory() as db:
        for index in range(2):
            user = User(
                name=f"Test Submission Student {index} {suffix}",
                email=f"test-submission-{index}-{suffix}@example.test",
                password_hash="x",
                role="mahasiswa",
                is_active=1,
                must_change_password=0,
            )
            db.add(user)
            db.flush()
            user_ids.append(user.id)

            student = Student(
                user_id=user.id,
                student_number=f"TEST-SUB-{suffix}-{index}",
                full_name=f"Test Submission Student {index} {suffix}",
                study_program="Teknik Informatika",
            )
            db.add(student)
            db.flush()
            student_ids.append(student.id)
        db.commit()

    yield SubmissionScenario(
        student_id=student_ids[0],
        user_id=user_ids[0],
        other_student_id=student_ids[1],
        other_user_id=user_ids[1],
    )

    with session_factory() as db:
        db.execute(
            delete(NotificationRecipient).where(
                NotificationRecipient.recipient_user_id.in_(user_ids)
            )
        )
        db.execute(delete(Notification).where(Notification.sender_user_id.in_(user_ids)))
        db.execute(
            delete(ThesisSubmission).where(ThesisSubmission.student_id.in_(student_ids))
        )
        db.execute(delete(Student).where(Student.id.in_(student_ids)))
        db.execute(delete(User).where(User.id.in_(user_ids)))
        db.commit()


def _seed_submission(db: Session, student_id: int, status: str) -> int:
    submission = ThesisSubmission(
        student_id=student_id,
        title=f"Pengajuan seed status {status}",
        research_description="Data seed untuk pengujian.",
        status=status,
    )
    db.add(submission)
    db.commit()
    return int(submission.id)


@pytest.fixture()
def api_client(db_engine, scenario: SubmissionScenario):
    from main import app

    session_factory = sessionmaker(bind=db_engine, expire_on_commit=False, future=True)

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    def override_require_mahasiswa():
        return SimpleNamespace(
            id=scenario.user_id,
            role="mahasiswa",
            student=SimpleNamespace(id=scenario.student_id),
        )

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_mahasiswa] = override_require_mahasiswa
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


# 1) Mahasiswa tanpa pengajuan sebelumnya dapat mengajukan judul.
def test_new_student_can_submit_title(db_engine, scenario: SubmissionScenario):
    with Session(db_engine) as db:
        student = db.get(Student, scenario.student_id)
        submission = create_submission(db, student, _payload())

    assert submission.status == "menunggu_peninjauan"
    assert submission.student_id == scenario.student_id

    with Session(db_engine) as db:
        count = db.execute(
            select(func.count(ThesisSubmission.id)).where(
                ThesisSubmission.student_id == scenario.student_id
            )
        ).scalar_one()
    assert int(count) == 1


# 2) + 4) Pengajuan aktif (menunggu/diterima/ditetapkan) memblokir pengajuan kedua.
@pytest.mark.parametrize("active_status", ACTIVE_STATUSES)
def test_active_submission_blocks_second_submission(
    db_engine, scenario: SubmissionScenario, active_status: str
):
    with Session(db_engine) as db:
        _seed_submission(db, scenario.student_id, active_status)

    with Session(db_engine) as db:
        student = db.get(Student, scenario.student_id)
        with pytest.raises(ThesisSubmissionConflictError) as excinfo:
            create_submission(db, student, _payload("Judul kedua"))

    assert "pengajuan aktif" in str(excinfo.value).lower()

    with Session(db_engine) as db:
        count = db.execute(
            select(func.count(ThesisSubmission.id)).where(
                ThesisSubmission.student_id == scenario.student_id
            )
        ).scalar_one()
    assert int(count) == 1


# 3) Pengajuan yang sudah ditolak dapat diajukan kembali.
def test_rejected_submission_allows_resubmission(db_engine, scenario: SubmissionScenario):
    with Session(db_engine) as db:
        rejected_id = _seed_submission(db, scenario.student_id, "ditolak")

    with Session(db_engine) as db:
        student = db.get(Student, scenario.student_id)
        submission = create_submission(db, student, _payload("Judul pengganti"))

    assert submission.id != rejected_id
    assert submission.status == "menunggu_peninjauan"


# 5) Payload tidak dapat menargetkan mahasiswa lain; identitas dari token/current_user.
def test_payload_cannot_target_another_student():
    with pytest.raises(ValidationError):
        ThesisSubmissionCreate.model_validate(
            {
                "title": "Judul",
                "research_background": "Latar",
                "research_problem": "Rumusan",
                "student_id": 999,
            }
        )


def test_http_submission_uses_current_user_identity(api_client, db_engine, scenario: SubmissionScenario):
    response = api_client.post(
        "/api/thesis-submissions",
        json={
            "title": "Judul lewat HTTP",
            "research_background": "Latar HTTP.",
            "research_problem": "Rumusan HTTP.",
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["student_id"] == scenario.student_id

    with Session(db_engine) as db:
        other_count = db.execute(
            select(func.count(ThesisSubmission.id)).where(
                ThesisSubmission.student_id == scenario.other_student_id
            )
        ).scalar_one()
    assert int(other_count) == 0


# 6) Dua request bersamaan tidak menghasilkan data ganda.
def test_concurrent_submissions_do_not_create_duplicates(db_engine, scenario: SubmissionScenario):
    barrier = threading.Barrier(2)

    def worker() -> str:
        barrier.wait(timeout=15)
        with Session(db_engine) as db:
            student = db.get(Student, scenario.student_id)
            try:
                create_submission(db, student, _payload("Judul bersamaan"))
                return "success"
            except ThesisSubmissionConflictError:
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(worker) for _ in range(2)]
        results = [future.result(timeout=60) for future in futures]

    assert sorted(results) == ["conflict", "success"], results

    with Session(db_engine) as db:
        count = db.execute(
            select(func.count(ThesisSubmission.id)).where(
                ThesisSubmission.student_id == scenario.student_id
            )
        ).scalar_one()
    assert int(count) == 1


# 7) Konflik menghasilkan HTTP 409 dengan pesan informatif.
def test_conflict_returns_informative_409(api_client, db_engine, scenario: SubmissionScenario):
    with Session(db_engine) as db:
        _seed_submission(db, scenario.student_id, "diterima")

    response = api_client.post(
        "/api/thesis-submissions",
        json={
            "title": "Judul saat pengajuan aktif",
            "research_background": "Latar.",
            "research_problem": "Rumusan.",
        },
    )

    assert response.status_code == 409, response.text
    assert response.json()["detail"] == "Mahasiswa sudah memiliki pengajuan aktif."
