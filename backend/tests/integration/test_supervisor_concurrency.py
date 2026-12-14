"""Uji konkurensi penetapan dosen pembimbing pada database uji terisolasi.

Test ini HANYA boleh menunjuk database uji (mis. thesora_hard_problem_test).
Setiap test membuat data sendiri (dosen, kuota, mahasiswa, submission) dan
menghapusnya kembali pada teardown, sehingga data panduan manual tidak berubah.

Jalankan dari folder backend:
    .venv\\Scripts\\python.exe -m pytest tests/integration/test_supervisor_concurrency.py -v
"""

from __future__ import annotations

import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import quote_plus

import pymysql
import pytest
from sqlalchemy import create_engine, delete, func, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.supervisor_selection_request import SupervisorSelectionRequest
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.services import supervisor_selection_service as svc
from app.services.supervisor_selection_service import (
    SupervisorSelectionError,
    create_selection_request,
)

TEST_DB_HOST = os.getenv("THESORA_TEST_DB_HOST", "127.0.0.1")
TEST_DB_PORT = int(os.getenv("THESORA_TEST_DB_PORT", "3314"))
TEST_DB_USER = os.getenv("THESORA_TEST_DB_USER", "root")
TEST_DB_PASSWORD = os.getenv("THESORA_TEST_DB_PASSWORD", "")
TEST_DB_NAME = os.getenv("THESORA_TEST_DB_NAME", "thesora_hard_problem_test")

FORBIDDEN_DB_NAMES = {"thesora_db", "thesora_quota_test"}


def _safe_db_name(name: str) -> bool:
    if name in FORBIDDEN_DB_NAMES:
        return False
    return name.endswith("_test")


@dataclass
class Scenario:
    lecturer_a_id: int
    lecturer_b_id: int
    students: list[tuple[int, int]]  # (student_id, user_id)
    submission_ids: list[int]


def _database_url() -> str:
    user = quote_plus(TEST_DB_USER)
    password = quote_plus(TEST_DB_PASSWORD)
    return (
        f"mysql+pymysql://{user}:{password}@{TEST_DB_HOST}:{TEST_DB_PORT}/"
        f"{TEST_DB_NAME}?charset=utf8mb4"
    )


@pytest.fixture(scope="module")
def db_engine():
    if not _safe_db_name(TEST_DB_NAME):
        pytest.skip(f"Refusing to run concurrency tests against {TEST_DB_NAME!r}.")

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
    lecturer_ids: list[int] = []
    student_ids: list[int] = []
    submission_ids: list[int] = []

    with session_factory() as db:
        lec_a = Lecturer(
            lecturer_number=f"TEST-A-{suffix}",
            full_name=f"Test Lecturer A {suffix}",
            email=f"test-a-{suffix}@example.test",
            is_active=1,
        )
        lec_b = Lecturer(
            lecturer_number=f"TEST-B-{suffix}",
            full_name=f"Test Lecturer B {suffix}",
            email=f"test-b-{suffix}@example.test",
            is_active=1,
        )
        db.add_all([lec_a, lec_b])
        db.flush()
        lecturer_ids.extend([lec_a.id, lec_b.id])

        db.add_all(
            [
                LecturerQuota(
                    lecturer_id=lec_a.id,
                    max_quota=5,
                    used_quota=4,
                    reserved_quota=0,
                ),
                LecturerQuota(
                    lecturer_id=lec_b.id,
                    max_quota=5,
                    used_quota=0,
                    reserved_quota=0,
                ),
            ]
        )

        students: list[tuple[int, int]] = []
        for index in range(3):
            user = User(
                name=f"Test Student {index} {suffix}",
                email=f"test-student-{index}-{suffix}@example.test",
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
                student_number=f"TEST-{suffix}-{index}",
                full_name=f"Test Student {index} {suffix}",
                study_program="Teknik Informatika",
            )
            db.add(student)
            db.flush()
            student_ids.append(student.id)

            submission = ThesisSubmission(
                student_id=student.id,
                title=f"Uji konkurensi {index} {suffix}",
                research_description="Data uji konkurensi otomatis.",
                status="diterima",
                submitted_at=datetime.now(),
            )
            db.add(submission)
            db.flush()
            submission_ids.append(submission.id)

            students.append((student.id, user.id))

        db.commit()
        scenario = Scenario(
            lecturer_a_id=lec_a.id,
            lecturer_b_id=lec_b.id,
            students=students,
            submission_ids=submission_ids,
        )

    try:
        yield scenario
    finally:
        with session_factory() as db:
            # Lepaskan referensi user uji sebagai penerima notifikasi.
            db.execute(
                delete(NotificationRecipient).where(
                    NotificationRecipient.recipient_user_id.in_(user_ids)
                )
            )
            # Hapus notifikasi yang dibuat oleh user uji (penerima ikut cascade).
            db.execute(
                delete(Notification).where(Notification.sender_user_id.in_(user_ids))
            )
            db.execute(
                delete(SupervisorSelectionRequest).where(
                    SupervisorSelectionRequest.submission_id.in_(submission_ids)
                )
            )
            db.execute(
                delete(SupervisorAssignment).where(
                    SupervisorAssignment.submission_id.in_(submission_ids)
                )
            )
            db.execute(
                delete(ThesisSubmission).where(ThesisSubmission.id.in_(submission_ids))
            )
            db.execute(delete(Student).where(Student.id.in_(student_ids)))
            db.execute(
                delete(LecturerQuota).where(LecturerQuota.lecturer_id.in_(lecturer_ids))
            )
            db.execute(delete(Lecturer).where(Lecturer.id.in_(lecturer_ids)))
            db.execute(delete(User).where(User.id.in_(user_ids)))
            db.commit()


def _submit(
    engine,
    *,
    student_id: int,
    user_id: int,
    supervisor_1_id: int,
    supervisor_2_id: int,
    barrier: threading.Barrier,
) -> dict:
    barrier.wait(timeout=15)
    with Session(engine) as db:
        student = db.get(Student, student_id)
        try:
            req = create_selection_request(
                db,
                student=student,
                supervisor_1_id=supervisor_1_id,
                supervisor_2_id=supervisor_2_id,
                requested_by_user_id=user_id,
            )
            return {
                "kind": "success",
                "request_id": req.id,
                "submission_id": req.submission_id,
                "status": req.status,
            }
        except SupervisorSelectionError as exc:
            return {
                "kind": "error",
                "status_code": exc.status_code,
                "detail": exc.detail,
            }


def test_last_slot_only_goes_to_one_request_and_losers_get_409(db_engine, scenario: Scenario):
    barrier = threading.Barrier(len(scenario.students))
    with ThreadPoolExecutor(max_workers=len(scenario.students)) as pool:
        futures = [
            pool.submit(
                _submit,
                db_engine,
                student_id=student_id,
                user_id=user_id,
                supervisor_1_id=scenario.lecturer_a_id,
                supervisor_2_id=scenario.lecturer_b_id,
                barrier=barrier,
            )
            for student_id, user_id in scenario.students
        ]
        results = [future.result(timeout=60) for future in futures]

    successes = [result for result in results if result["kind"] == "success"]
    failures = [result for result in results if result["kind"] == "error"]

    print(f"[concurrency] results={results}")
    assert len(successes) == 1, results
    assert len(failures) == 2, results
    assert successes[0]["status"] == "disetujui", results
    assert all(result["status_code"] == 409 for result in failures), failures
    assert all("penuh" in result["detail"].lower() for result in failures), failures

    winner_submission_id = successes[0]["submission_id"]

    with Session(db_engine) as db:
        quota_a = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_a_id
            )
        ).scalar_one()
        quota_b = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_b_id
            )
        ).scalar_one()

        assert int(quota_a.used_quota) == 5
        assert int(quota_a.reserved_quota) == 0
        assert int(quota_a.used_quota) <= int(quota_a.max_quota)
        assert int(quota_b.used_quota) == 1
        assert int(quota_b.reserved_quota) == 0
        assert int(quota_b.used_quota) <= int(quota_b.max_quota)

        assignments = db.execute(
            select(SupervisorAssignment).where(
                SupervisorAssignment.submission_id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        assert len(assignments) == 1
        assert assignments[0].submission_id == winner_submission_id

        selections = db.execute(
            select(SupervisorSelectionRequest).where(
                SupervisorSelectionRequest.submission_id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        assert len(selections) == 1
        assert selections[0].submission_id == winner_submission_id
        assert selections[0].status == "disetujui"

        submissions = db.execute(
            select(ThesisSubmission).where(
                ThesisSubmission.id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        for submission in submissions:
            expected = "ditetapkan" if submission.id == winner_submission_id else "diterima"
            assert submission.status == expected

        duplicate_submissions = db.execute(
            select(
                SupervisorAssignment.submission_id,
                func.count(SupervisorAssignment.id),
            )
            .where(SupervisorAssignment.submission_id.in_(scenario.submission_ids))
            .group_by(SupervisorAssignment.submission_id)
            .having(func.count(SupervisorAssignment.id) > 1)
        ).all()
        assert duplicate_submissions == []

        total_reserved = db.execute(
            select(func.coalesce(func.sum(LecturerQuota.reserved_quota), 0)).where(
                LecturerQuota.lecturer_id.in_(
                    [scenario.lecturer_a_id, scenario.lecturer_b_id]
                )
            )
        ).scalar_one()
        assert int(total_reserved) == 0


@pytest.mark.parametrize("errno", [1205, 1213])
def test_transient_contention_is_retried_internally(
    db_engine, scenario: Scenario, monkeypatch, errno: int
):
    calls = {"count": 0}
    original = svc._lock_quota_rows

    def flaky_lock(*args, **kwargs):
        calls["count"] += 1
        if calls["count"] == 1:
            raise OperationalError(
                "SELECT ... FOR UPDATE",
                {},
                pymysql.err.OperationalError(errno, "transient contention"),
            )
        return original(*args, **kwargs)

    monkeypatch.setattr(svc, "_lock_quota_rows", flaky_lock)

    student_id, user_id = scenario.students[0]
    with Session(db_engine) as db:
        student = db.get(Student, student_id)
        req = create_selection_request(
            db,
            student=student,
            supervisor_1_id=scenario.lecturer_a_id,
            supervisor_2_id=scenario.lecturer_b_id,
            requested_by_user_id=user_id,
        )

    assert calls["count"] == 2
    assert req.status == "disetujui"

    with Session(db_engine) as db:
        quota_a = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_a_id
            )
        ).scalar_one()
        assert int(quota_a.used_quota) == 5
        assert int(quota_a.reserved_quota) == 0


def test_non_retryable_operational_error_is_not_retried(
    db_engine, scenario: Scenario, monkeypatch
):
    calls = {"count": 0}

    def failing_lock(*args, **kwargs):
        calls["count"] += 1
        raise OperationalError(
            "SELECT ... FOR UPDATE",
            {},
            pymysql.err.OperationalError(2003, "Can't connect to MySQL server"),
        )

    monkeypatch.setattr(svc, "_lock_quota_rows", failing_lock)

    student_id, user_id = scenario.students[0]
    with Session(db_engine) as db:
        student = db.get(Student, student_id)
        with pytest.raises(SupervisorSelectionError) as excinfo:
            create_selection_request(
                db,
                student=student,
                supervisor_1_id=scenario.lecturer_a_id,
                supervisor_2_id=scenario.lecturer_b_id,
                requested_by_user_id=user_id,
            )

    assert excinfo.value.status_code == 503
    assert calls["count"] == 1


def test_failure_after_reservation_rolls_back_quota_and_data(
    db_engine, scenario: Scenario, monkeypatch
):
    def boom(*args, **kwargs):
        raise RuntimeError("simulated failure after reservation")

    monkeypatch.setattr(svc, "create_event_notification", boom)

    student_id, user_id = scenario.students[0]
    with Session(db_engine) as db:
        student = db.get(Student, student_id)
        with pytest.raises(RuntimeError):
            create_selection_request(
                db,
                student=student,
                supervisor_1_id=scenario.lecturer_a_id,
                supervisor_2_id=scenario.lecturer_b_id,
                requested_by_user_id=user_id,
            )

    with Session(db_engine) as db:
        quota_a = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_a_id
            )
        ).scalar_one()
        quota_b = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_b_id
            )
        ).scalar_one()
        assert (int(quota_a.used_quota), int(quota_a.reserved_quota)) == (4, 0)
        assert (int(quota_b.used_quota), int(quota_b.reserved_quota)) == (0, 0)

        assignments = db.execute(
            select(SupervisorAssignment).where(
                SupervisorAssignment.submission_id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        selections = db.execute(
            select(SupervisorSelectionRequest).where(
                SupervisorSelectionRequest.submission_id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        assert assignments == []
        assert selections == []

        submission = db.get(ThesisSubmission, scenario.submission_ids[0])
        assert submission.status == "diterima"


def test_already_full_quota_returns_409_without_assignment(db_engine, scenario: Scenario):
    with Session(db_engine) as db:
        quota_a = db.execute(
            select(LecturerQuota).where(
                LecturerQuota.lecturer_id == scenario.lecturer_a_id
            )
        ).scalar_one()
        quota_a.used_quota = 5
        db.commit()

    student_id, user_id = scenario.students[0]
    with Session(db_engine) as db:
        student = db.get(Student, student_id)
        with pytest.raises(SupervisorSelectionError) as excinfo:
            create_selection_request(
                db,
                student=student,
                supervisor_1_id=scenario.lecturer_a_id,
                supervisor_2_id=scenario.lecturer_b_id,
                requested_by_user_id=user_id,
            )

    assert excinfo.value.status_code == 409
    assert "penuh" in excinfo.value.detail.lower()

    with Session(db_engine) as db:
        assignments = db.execute(
            select(SupervisorAssignment).where(
                SupervisorAssignment.submission_id.in_(scenario.submission_ids)
            )
        ).scalars().all()
        assert assignments == []


def _create_extra_students(db_engine, count: int) -> tuple[list[tuple[int, int]], list[int], list[int], list[int]]:
    """Buat mahasiswa+submission tambahan untuk uji skala konkurensi."""
    suffix = uuid.uuid4().hex[:8]
    user_ids: list[int] = []
    student_ids: list[int] = []
    submission_ids: list[int] = []
    students: list[tuple[int, int]] = []
    with Session(db_engine) as db:
        for index in range(count):
            user = User(
                name=f"Test Extreme {index} {suffix}",
                email=f"test-extreme-{suffix}-{index}@example.test",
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
                student_number=f"TEST-EXT-{suffix}-{index}",
                full_name=f"Test Extreme {index} {suffix}",
                study_program="Teknik Informatika",
            )
            db.add(student)
            db.flush()
            student_ids.append(student.id)
            submission = ThesisSubmission(
                student_id=student.id,
                title=f"Uji ekstrem {index} {suffix}",
                research_description="Data uji konkurensi ekstrem.",
                status="diterima",
                submitted_at=datetime.now(),
            )
            db.add(submission)
            db.flush()
            submission_ids.append(submission.id)
            students.append((student.id, user.id))
        db.commit()
    return students, user_ids, student_ids, submission_ids


def _cleanup_extra_students(db_engine, user_ids, student_ids, submission_ids) -> None:
    with Session(db_engine) as db:
        db.execute(delete(NotificationRecipient).where(NotificationRecipient.recipient_user_id.in_(user_ids)))
        db.execute(delete(Notification).where(Notification.sender_user_id.in_(user_ids)))
        db.execute(delete(SupervisorSelectionRequest).where(SupervisorSelectionRequest.submission_id.in_(submission_ids)))
        db.execute(delete(SupervisorAssignment).where(SupervisorAssignment.submission_id.in_(submission_ids)))
        db.execute(delete(ThesisSubmission).where(ThesisSubmission.id.in_(submission_ids)))
        db.execute(delete(Student).where(Student.id.in_(student_ids)))
        db.execute(delete(User).where(User.id.in_(user_ids)))
        db.commit()


@pytest.mark.parametrize("request_count", [3, 10, 25])
def test_extreme_concurrency_no_overbooking(db_engine, scenario: Scenario, request_count: int):
    """Kuota A 4/5 dengan N request bersamaan: tepat 1 sukses, sisanya 409."""
    extra = []
    try:
        participants = list(scenario.students)
        all_submission_ids = list(scenario.submission_ids)
        if request_count > len(participants):
            extra_students, extra_users, extra_student_ids, extra_submissions = _create_extra_students(
                db_engine, request_count - len(participants)
            )
            extra = (extra_users, extra_student_ids, extra_submissions)
            participants += extra_students
            all_submission_ids += extra_submissions

        barrier = threading.Barrier(len(participants))
        with ThreadPoolExecutor(max_workers=min(len(participants), 32)) as pool:
            futures = [
                pool.submit(
                    _submit,
                    db_engine,
                    student_id=student_id,
                    user_id=user_id,
                    supervisor_1_id=scenario.lecturer_a_id,
                    supervisor_2_id=scenario.lecturer_b_id,
                    barrier=barrier,
                )
                for student_id, user_id in participants
            ]
            results = [future.result(timeout=120) for future in futures]

        successes = [r for r in results if r["kind"] == "success"]
        failures = [r for r in results if r["kind"] == "error"]
        print(f"[extreme-{request_count}] successes={len(successes)} conflicts={len(failures)} server_err={sum(1 for r in failures if r.get('status_code', 0) >= 500)}")
        assert len(successes) == 1, results
        assert len(failures) == request_count - 1, results
        assert all(r["status_code"] == 409 for r in failures), failures
        assert all("penuh" in r["detail"].lower() for r in failures), failures

        with Session(db_engine) as db:
            quota_a = db.execute(
                select(LecturerQuota).where(LecturerQuota.lecturer_id == scenario.lecturer_a_id)
            ).scalar_one()
            assert int(quota_a.used_quota) == 5
            assert int(quota_a.reserved_quota) == 0
            assignments = db.execute(
                select(SupervisorAssignment).where(
                    SupervisorAssignment.submission_id.in_(all_submission_ids)
                )
            ).scalars().all()
            assert len(assignments) == 1
    finally:
        if extra:
            _cleanup_extra_students(db_engine, extra[0], extra[1], extra[2])


def test_direct_assignment_respects_reserved_quota(db_engine, scenario: Scenario):
    """Jalur assignment langsung Kaprodi tidak boleh melewati reserved_quota."""
    from app.services.supervisor_assignment_service import (
        SupervisorAssignmentError,
        assign_supervisors,
    )

    # Dosen B: used=4, reserved=1, max=5 -> sisa efektif 0.
    with Session(db_engine) as db:
        quota_b = db.execute(
            select(LecturerQuota).where(LecturerQuota.lecturer_id == scenario.lecturer_b_id)
        ).scalar_one()
        quota_b.used_quota = 4
        quota_b.reserved_quota = 1
        db.commit()

    _, user_id = scenario.students[0]
    with Session(db_engine) as db:
        with pytest.raises(SupervisorAssignmentError) as excinfo:
            assign_supervisors(
                db,
                submission_id=scenario.submission_ids[0],
                supervisor_1_id=scenario.lecturer_a_id,
                supervisor_2_id=scenario.lecturer_b_id,
                assigned_by_user_id=user_id,
            )
        db.rollback()

    assert excinfo.value.status_code == 409
    assert "penuh" in excinfo.value.detail.lower()

    with Session(db_engine) as db:
        assignments = db.execute(
            select(SupervisorAssignment).where(
                SupervisorAssignment.submission_id == scenario.submission_ids[0]
            )
        ).scalars().all()
        assert assignments == []
