"""Service pengelolaan data dosen dan kuota pembimbing."""

from __future__ import annotations

from sqlalchemy import bindparam, func, inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.thesis_submission import ThesisSubmission
from app.schemas.lecturer import LecturerCreate, LecturerUpdate


class LecturerServiceError(Exception):
    def __init__(self, detail: str, *, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _normalize_email(email: str | None) -> str | None:
    if email is None:
        return None
    normalized = email.strip()
    return normalized or None


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


def _lecturer_extra_columns(db: Session) -> set[str]:
    """Inspect actual schema; never invent `faculty` / `study_program`."""

    if not hasattr(db, "get_bind"):
        return set()
    bind = db.get_bind()
    columns = inspect(bind).get_columns("lecturers")
    names = {str(column.get("name")) for column in columns if column.get("name")}
    return {"faculty", "study_program"} & names


def _attach_lecturer_extra(db: Session, lecturers: list[Lecturer]) -> None:
    if not lecturers:
        return
    available = _lecturer_extra_columns(db)
    for lecturer in lecturers:
        setattr(lecturer, "faculty", None)
        setattr(lecturer, "study_program", None)
    if not available:
        return
    columns = ["id", *sorted(available)]
    selected = ", ".join(columns)  # internal whitelist
    stmt = text(f"SELECT {selected} FROM lecturers WHERE id IN :ids").bindparams(bindparam("ids", expanding=True))
    rows = db.execute(stmt, {"ids": [lecturer.id for lecturer in lecturers]}).mappings().all()
    by_id = {int(row["id"]): dict(row) for row in rows}
    for lecturer in lecturers:
        row = by_id.get(int(lecturer.id), {})
        setattr(lecturer, "faculty", row.get("faculty"))
        setattr(lecturer, "study_program", row.get("study_program"))


def _set_lecturer_extra(db: Session, lecturer_id: int, *, faculty: str | None, study_program: str | None) -> None:
    available = _lecturer_extra_columns(db)
    normalized_faculty = _normalize_optional(faculty)
    normalized_study_program = _normalize_optional(study_program)

    if normalized_faculty is not None and "faculty" not in available:
        raise LecturerServiceError("Kolom lecturers.faculty belum tersedia; migration perlu disetujui.", status_code=409)
    if normalized_study_program is not None and "study_program" not in available:
        raise LecturerServiceError("Kolom lecturers.study_program belum tersedia; migration perlu disetujui.", status_code=409)

    if "faculty" in available:
        db.execute(text("UPDATE lecturers SET faculty = :faculty WHERE id = :lecturer_id"), {"faculty": normalized_faculty, "lecturer_id": lecturer_id})
    elif normalized_faculty is not None:
        raise LecturerServiceError("Kolom lecturers.faculty belum tersedia; migration perlu disetujui.", status_code=409)
    if "study_program" in available:
        db.execute(text("UPDATE lecturers SET study_program = :study_program WHERE id = :lecturer_id"), {"study_program": normalized_study_program, "lecturer_id": lecturer_id})
    elif normalized_study_program is not None:
        raise LecturerServiceError("Kolom lecturers.study_program belum tersedia; migration perlu disetujui.", status_code=409)


def _ensure_quota_row(db: Session, lecturer: Lecturer, *, max_quota: int) -> LecturerQuota:
    if int(max_quota) > 5:
        raise LecturerServiceError("Kuota maksimal dosen tidak boleh lebih dari 5.", status_code=422)
    quota = lecturer.quota
    if quota is None:
        quota = LecturerQuota(lecturer_id=lecturer.id, max_quota=max_quota, used_quota=0)
        db.add(quota)
        lecturer.quota = quota
        return quota
    reserved_quota = int(getattr(quota, "reserved_quota", 0) or 0)
    if max_quota < int(quota.used_quota) + reserved_quota:
        raise LecturerServiceError(
            "Kuota maksimal tidak boleh lebih kecil dari kuota terpakai + reservasi aktif.",
            status_code=409,
        )
    quota.max_quota = max_quota
    return quota


def _quota_payload(lecturer: Lecturer) -> dict:
    quota = lecturer.quota
    max_quota = int(quota.max_quota) if quota else 0
    used_quota = int(quota.used_quota) if quota else 0
    reserved_quota = int(getattr(quota, "reserved_quota", 0) or 0) if quota else 0
    remaining = max(max_quota - used_quota - reserved_quota, 0)
    return {
        "max_quota": max_quota,
        "used_quota": used_quota,
        "reserved_quota": reserved_quota,
        "remaining_quota": remaining,
        "is_full": remaining <= 0,
    }


def serialize_lecturer(lecturer: Lecturer) -> dict:
    payload = _quota_payload(lecturer)
    return {
        "id": lecturer.id,
        "lecturer_number": lecturer.lecturer_number,
        "nip": lecturer.lecturer_number,
        "full_name": lecturer.full_name,
        "email": lecturer.email,
        "is_active": bool(lecturer.is_active),
        "quota": payload,
        "faculty": getattr(lecturer, "faculty", None),
        "study_program": getattr(lecturer, "study_program", None),
    }


def serialize_student_lecturer_option(lecturer: Lecturer) -> dict:
    payload = _quota_payload(lecturer)
    return {
        "id": lecturer.id,
        "lecturer_number": lecturer.lecturer_number,
        "full_name": lecturer.full_name,
        "email": lecturer.email,
        "is_active": bool(lecturer.is_active),
        "max_quota": payload["max_quota"],
        "used_quota": payload["used_quota"],
        "reserved_quota": payload.get("reserved_quota", 0),
        "remaining_quota": payload["remaining_quota"],
        "is_available": bool(lecturer.is_active) and payload["remaining_quota"] > 0,
    }


def list_lecturers(db: Session, *, active_only: bool = False) -> list[Lecturer]:
    stmt = select(Lecturer).options(selectinload(Lecturer.quota)).order_by(Lecturer.full_name.asc(), Lecturer.id.asc())
    if active_only:
        stmt = stmt.where(Lecturer.is_active == 1)
    lecturers = list(db.execute(stmt).scalars().all())
    _attach_lecturer_extra(db, lecturers)
    return lecturers


def get_lecturer_or_404(db: Session, lecturer_id: int) -> Lecturer:
    stmt = select(Lecturer).options(selectinload(Lecturer.quota)).where(Lecturer.id == lecturer_id)
    lecturer = db.execute(stmt).scalar_one_or_none()
    if lecturer is None:
        raise LecturerServiceError("Dosen tidak ditemukan.", status_code=404)
    _attach_lecturer_extra(db, [lecturer])
    return lecturer


def create_lecturer(db: Session, payload: LecturerCreate) -> Lecturer:
    lecturer = Lecturer(
        lecturer_number=payload.lecturer_number.strip(),
        full_name=payload.full_name.strip(),
        email=_normalize_email(payload.email),
        is_active=1 if payload.is_active else 0,
    )
    db.add(lecturer)
    try:
        db.flush()
        _set_lecturer_extra(db, lecturer.id, faculty=payload.faculty, study_program=payload.study_program)
        _ensure_quota_row(db, lecturer, max_quota=payload.max_quota)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise LecturerServiceError("NIP/NIDN atau email dosen sudah digunakan.", status_code=409)
    except LecturerServiceError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(lecturer)
    return get_lecturer_or_404(db, lecturer.id)


def update_lecturer(db: Session, lecturer_id: int, payload: LecturerUpdate) -> Lecturer:
    lecturer = get_lecturer_or_404(db, lecturer_id)
    lecturer.lecturer_number = payload.lecturer_number.strip()
    lecturer.full_name = payload.full_name.strip()
    lecturer.email = _normalize_email(payload.email)
    lecturer.is_active = 1 if payload.is_active else 0
    try:
        _set_lecturer_extra(db, lecturer.id, faculty=payload.faculty, study_program=payload.study_program)
        _ensure_quota_row(db, lecturer, max_quota=payload.max_quota)
        db.add(lecturer)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise LecturerServiceError("NIP/NIDN atau email dosen sudah digunakan.", status_code=409)
    except LecturerServiceError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    return get_lecturer_or_404(db, lecturer_id)


def get_lecturer_monitoring_summary(db: Session) -> dict:
    lecturers = list_lecturers(db)
    total = len(lecturers)
    full = 0
    available = 0
    total_capacity = 0
    total_used = 0
    for lec in lecturers:
        q = _quota_payload(lec)
        total_capacity += q["max_quota"]
        total_used += q["used_quota"]
        if q["is_full"]:
            full += 1
        else:
            available += 1

    # Submission/assignment monitoring uses existing submission statuses.
    total_submissions = db.execute(select(func.count()).select_from(ThesisSubmission)).scalar_one()
    waiting = db.execute(select(func.count()).select_from(ThesisSubmission).where(ThesisSubmission.status == "menunggu_peninjauan")).scalar_one()
    accepted = db.execute(select(func.count()).select_from(ThesisSubmission).where(ThesisSubmission.status == "ditetapkan")).scalar_one()
    rejected = db.execute(select(func.count()).select_from(ThesisSubmission).where(ThesisSubmission.status == "ditolak")).scalar_one()
    total_assignments = db.execute(select(func.count()).select_from(SupervisorAssignment)).scalar_one()

    return {
        "lecturers_total": total,
        "lecturers_full": full,
        "lecturers_available": available,
        "quota_capacity_total": total_capacity,
        "quota_used_total": total_used,
        "quota_remaining_total": max(total_capacity - total_used, 0),
        "submissions_total": int(total_submissions or 0),
        "submissions_waiting": int(waiting or 0),
        "submissions_accepted": int(accepted or 0),
        "submissions_rejected": int(rejected or 0),
        "assignments_total": int(total_assignments or 0),
    }

# --- Hapus data dosen simulasi (aman, terbatas) ---------------------------
# Kriteria ketat: hanya baris yang cocok dengan SEMUA marker simulasi yang diketahui.
SIMULATION_LECTURER_NUMBERS = {"DSN2026001", "DSN2026002", "DSN2026003"}
SIMULATION_LECTURER_EMAILS = {"dosen.a@thesora.local", "dosen.b@thesora.local", "dosen.c@thesora.local"}
SIMULATION_LECTURER_NAMES = {"Dosen Simulasi A", "Dosen Simulasi B", "Dosen Simulasi C"}


def _is_simulation_lecturer(lecturer: Lecturer) -> bool:
    return (
        (lecturer.lecturer_number or "") in SIMULATION_LECTURER_NUMBERS
        and (lecturer.email or "") in SIMULATION_LECTURER_EMAILS
        and (lecturer.full_name or "") in SIMULATION_LECTURER_NAMES
    )


def list_simulation_lecturers(db: Session) -> list[Lecturer]:
    stmt = (
        select(Lecturer)
        .options(selectinload(Lecturer.quota))
        .where(Lecturer.lecturer_number.in_(SIMULATION_LECTURER_NUMBERS))
        .order_by(Lecturer.id.asc())
    )
    candidates = list(db.execute(stmt).scalars().all())
    return [lec for lec in candidates if _is_simulation_lecturer(lec)]


def delete_simulation_lecturers(db: Session) -> dict:
    """Hapus hanya dosen simulasi yang teridentifikasi pasti dan aman.

    - Hanya Kaprodi (dibatasi di route).
    - Tidak menghapus dosen non-simulasi.
    - Menolak jika ada supervisor_assignments terkait (riwayat/aktif).
    - Menghapus lecturer_quotas milik dosen simulasi tersebut, lalu lecturers.
    - Satu transaksi; rollback penuh bila gagal.
    """
    try:
        candidates = list_simulation_lecturers(db)
        if not candidates:
            return {"deleted_lecturers": 0, "deleted_quotas": 0, "lecturers": []}

        ids = [int(lec.id) for lec in candidates]

        # Safety: pastikan tidak ada assignment terkait dosen simulasi.
        assignment_count = db.execute(
            select(func.count())
            .select_from(SupervisorAssignment)
            .where(
                (SupervisorAssignment.supervisor_1_id.in_(ids))
                | (SupervisorAssignment.supervisor_2_id.in_(ids))
            )
        ).scalar_one()
        if int(assignment_count or 0) > 0:
            raise LecturerServiceError(
                "Penghapusan dibatalkan: data dosen simulasi memiliki riwayat penugasan pembimbing.",
                status_code=409,
            )

        # Hapus quota milik dosen simulasi saja (FK lecturer_quotas -> lecturers RESTRICT).
        quotas = list(
            db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id.in_(ids))).scalars().all()
        )
        deleted_quota_count = len(quotas)
        for q in quotas:
            # Guard: quota harus milik kandidat simulasi.
            if int(q.lecturer_id) not in ids:
                raise LecturerServiceError("Penghapusan dibatalkan: target kuota tidak valid.", status_code=409)
            db.delete(q)
        db.flush()

        deleted = []
        for lec in candidates:
            # Re-check identity guard before delete.
            if not _is_simulation_lecturer(lec):
                raise LecturerServiceError(
                    "Penghapusan dibatalkan: terdeteksi data non-simulasi pada target.",
                    status_code=409,
                )
            deleted.append({
                "id": int(lec.id),
                "lecturer_number": lec.lecturer_number,
                "full_name": lec.full_name,
                "email": lec.email,
            })
            db.delete(lec)

        db.commit()
        return {
            "deleted_lecturers": len(deleted),
            "deleted_quotas": deleted_quota_count,
            "lecturers": deleted,
        }
    except LecturerServiceError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
def delete_lecturer(db: Session, lecturer_id: int) -> dict:
    """Hapus satu dosen berdasarkan ID. Aman: cek relasi, transaksi, rollback."""
    lecturer = get_lecturer_or_404(db, lecturer_id)
    lid = int(lecturer.id)

    assignment_count = db.execute(
        select(func.count()).select_from(SupervisorAssignment).where(
            (SupervisorAssignment.supervisor_1_id == lid) | (SupervisorAssignment.supervisor_2_id == lid)
        )
    ).scalar_one()
    if int(assignment_count or 0) > 0:
        raise LecturerServiceError(
            "Dosen tidak dapat dihapus karena masih memiliki riwayat/penugasan pembimbing.",
            status_code=409,
        )

    quota = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == lid)).scalar_one_or_none()
    if quota is not None and int(quota.used_quota or 0) > 0:
        raise LecturerServiceError(
            "Dosen tidak dapat dihapus karena kuota bimbingan sudah terpakai. Periksa penugasan pembimbing terlebih dahulu.",
            status_code=409,
        )

    try:
        deleted_quota = False
        if quota is not None:
            # Pastikan quota milik dosen yang sama.
            if int(quota.lecturer_id) != lid:
                raise LecturerServiceError("Kuota dosen tidak valid untuk penghapusan ini.", status_code=409)
            db.delete(quota)
            deleted_quota = True
            db.flush()

        # Re-check assignment tepat sebelum delete (guard race sederhana dalam transaksi).
        assignment_count2 = db.execute(
            select(func.count()).select_from(SupervisorAssignment).where(
                (SupervisorAssignment.supervisor_1_id == lid) | (SupervisorAssignment.supervisor_2_id == lid)
            )
        ).scalar_one()
        if int(assignment_count2 or 0) > 0:
            raise LecturerServiceError(
                "Dosen tidak dapat dihapus karena masih memiliki riwayat/penugasan pembimbing.",
                status_code=409,
            )

        payload = {
            "id": lid,
            "lecturer_number": lecturer.lecturer_number,
            "full_name": lecturer.full_name,
            "deleted_quota": deleted_quota,
        }
        db.delete(lecturer)
        db.commit()
        return payload
    except LecturerServiceError:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise LecturerServiceError(
            "Dosen tidak dapat dihapus karena masih terhubung dengan data lain.",
            status_code=409,
        )
    except Exception:
        db.rollback()
        raise
