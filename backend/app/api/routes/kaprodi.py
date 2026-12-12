"""Routes khusus Kaprodi."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.models.student import Student
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.kaprodi_student import (
    KaprodiResetPasswordRequest,
    KaprodiStudentCreate,
    KaprodiStudentResponse,
    KaprodiStudentUpdate,
    StudentImportPreviewResponse,
    StudentImportResultResponse,
    StudentImportRowResponse,
)
from app.schemas.supervisor_assignment import (
    SupervisorAssignmentCreate,
    SupervisorAssignmentLecturerResponse,
    SupervisorAssignmentResponse,
    SupervisorAssignmentStudentResponse,
)
from app.services.profile_photo_service import resolve_storage_file
from app.schemas.thesis_submission import (
    KaprodiThesisSubmissionListItemResponse,
    KaprodiThesisSubmissionStatusResponse,
    KaprodiThesisSubmissionStatusUpdateRequest,
)
from app.services.kaprodi_student_service import (
    KaprodiStudentError,
    create_kaprodi_student,
    delete_kaprodi_student,
    get_kaprodi_student_or_404,
    list_kaprodi_students,
    reset_kaprodi_student_password,
    update_kaprodi_student,
)
from app.services.student_import_service import (
    MAX_IMPORT_BYTES,
    ImportRow,
    ParsedImport,
    StudentImportError,
    build_import_template,
    import_students,
    preview_student_import,
)
# Penetapan final melalui app.api.routes.kaprodi_supervisor_selection.
# Jalur assign_supervisors lama tidak dipakai pada request Kaprodi.
from app.services.notification_service import create_event_notification

router = APIRouter(prefix="/api/kaprodi", tags=["kaprodi"])


@router.get("/students", response_model=list[KaprodiStudentResponse])
def kaprodi_list_students(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> list[KaprodiStudentResponse]:
    return [KaprodiStudentResponse(**item) for item in list_kaprodi_students(db)]


@router.post("/students", response_model=KaprodiStudentResponse, status_code=status.HTTP_201_CREATED)
def kaprodi_create_student(
    payload: KaprodiStudentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiStudentResponse:
    try:
        return KaprodiStudentResponse(**create_kaprodi_student(db, payload))
    except KaprodiStudentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menyimpan data mahasiswa.") from None


# --- Import Excel data mahasiswa -------------------------------------------
# Catatan: route `/students/import-*` harus didaftarkan SEBELUM `/students/{student_id}`.

_XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _read_upload(file: UploadFile) -> bytes:
    try:
        return file.file.read(MAX_IMPORT_BYTES + 1)
    finally:
        file.file.close()


def _import_row_payload(row: ImportRow) -> StudentImportRowResponse:
    # Kata sandi awal intentionally NOT returned.
    return StudentImportRowResponse(
        row=row.row_number,
        full_name=row.full_name,
        student_number=row.student_number,
        faculty=row.faculty,
        study_program=row.study_program,
        cohort_year=row.cohort_year,
        date_of_birth=row.date_of_birth,
        email=row.email,
        errors=list(row.errors),
    )


def _preview_payload(parsed: ParsedImport) -> StudentImportPreviewResponse:
    return StudentImportPreviewResponse(
        total_rows=parsed.total_rows,
        valid_rows=len(parsed.valid_rows),
        invalid_rows=len(parsed.invalid_rows),
        rows=[_import_row_payload(row) for row in parsed.rows],
    )


@router.get("/students/import-template")
def kaprodi_student_import_template(
    current_user: User = Depends(require_kaprodi),
) -> Response:
    """Template Excel resmi + sheet petunjuk. Hanya Kaprodi."""
    return Response(
        content=build_import_template(),
        media_type=_XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": 'attachment; filename="template-import-mahasiswa.xlsx"'},
    )


@router.post(
    "/students/import-excel/preview",
    response_model=StudentImportPreviewResponse,
)
def kaprodi_preview_student_import(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> StudentImportPreviewResponse:
    """Baca & validasi XLSX + konflik DB TANPA menyimpan. Hanya Kaprodi."""
    try:
        parsed = preview_student_import(db, file.filename, _read_upload(file))
    except StudentImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    return _preview_payload(parsed)


@router.post(
    "/students/import-excel",
    response_model=StudentImportResultResponse,
    status_code=status.HTTP_201_CREATED,
)
def kaprodi_import_students(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> StudentImportResultResponse:
    """Import massal mahasiswa + akun login dalam satu transaksi. Hanya Kaprodi."""
    try:
        parsed = import_students(db, file.filename, _read_upload(file))
    except StudentImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menyimpan hasil import data mahasiswa.") from None
    return StudentImportResultResponse(
        message=f"{len(parsed.valid_rows)} data mahasiswa berhasil diimpor.",
        imported=len(parsed.valid_rows),
        total_rows=parsed.total_rows,
    )


@router.get("/students/{student_id}", response_model=KaprodiStudentResponse)
def kaprodi_get_student(
    student_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiStudentResponse:
    try:
        return KaprodiStudentResponse(**get_kaprodi_student_or_404(db, student_id))
    except KaprodiStudentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/students/{student_id}/photo")
def kaprodi_get_student_photo(
    student_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> FileResponse:
    """Kaprodi read-only access to a student's existing profile photo."""
    student = db.execute(select(Student).where(Student.id == student_id)).scalar_one_or_none()
    if student is None:
        raise HTTPException(status_code=404, detail="Mahasiswa tidak ditemukan.")
    if not student.profile_photo_path:
        raise HTTPException(status_code=404, detail="Foto profil belum tersedia.")
    try:
        path = resolve_storage_file(student.profile_photo_path)
    except HTTPException:
        raise
    return FileResponse(path, headers={"Cache-Control": "no-store"})


@router.post("/students/{student_id}/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def kaprodi_reset_student_password(
    student_id: int,
    payload: KaprodiResetPasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> None:
    try:
        reset_kaprodi_student_password(db, student_id, payload.new_password, payload.confirm_password)
    except KaprodiStudentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal mengatur ulang kata sandi.") from None


@router.put("/students/{student_id}", response_model=KaprodiStudentResponse)
def kaprodi_update_student(
    student_id: int,
    payload: KaprodiStudentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiStudentResponse:
    try:
        return KaprodiStudentResponse(**update_kaprodi_student(db, student_id, payload))
    except KaprodiStudentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui data mahasiswa.") from None


@router.delete("/students/{student_id}")
def kaprodi_delete_student(
    student_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    try:
        result = delete_kaprodi_student(db, student_id)
    except KaprodiStudentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menghapus data mahasiswa.") from None
    return result


@router.get(
    "/thesis-submissions",
    response_model=list[KaprodiThesisSubmissionListItemResponse],
)
def list_all_thesis_submissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> list[KaprodiThesisSubmissionListItemResponse]:
    """Tampilkan seluruh pengajuan mahasiswa beserta identitas mahasiswa.

    Relasi Student di-join dalam satu query agar tidak terjadi N+1 query.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
    )
    rows = db.execute(stmt).all()

    return [
        KaprodiThesisSubmissionListItemResponse(
            id=submission.id,
            title=submission.title,
            research_description=submission.research_description,
            status=submission.status,
            submitted_at=submission.submitted_at,
            student_number=student.student_number,
            full_name=student.full_name,
            study_program=student.study_program,
            student_id=student.id,
            profile_photo_url=(
                f"/api/kaprodi/students/{student.id}/photo"
                if bool(student.profile_photo_path)
                else None
            ),
        )
        for submission, student in rows
    ]


@router.get(
    "/thesis-submissions/{submission_id}",
    response_model=KaprodiThesisSubmissionListItemResponse,
)
def get_thesis_submission_detail(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiThesisSubmissionListItemResponse:
    """Tampilkan detail satu pengajuan beserta identitas mahasiswa.

    Relasi Student di-join dalam satu query agar tidak terjadi N+1 query.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .where(ThesisSubmission.id == submission_id)
    )
    row = db.execute(stmt).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengajuan tidak ditemukan.",
        )

    submission, student = row
    return KaprodiThesisSubmissionListItemResponse(
        id=submission.id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
        student_number=student.student_number,
        full_name=student.full_name,
        study_program=student.study_program,
        student_id=student.id,
        profile_photo_url=(
            f"/api/kaprodi/students/{student.id}/photo"
            if bool(student.profile_photo_path)
            else None
        ),
    )


@router.patch(
    "/thesis-submissions/{submission_id}/status",
    response_model=KaprodiThesisSubmissionStatusResponse,
)
def update_thesis_submission_status(
    submission_id: int,
    payload: KaprodiThesisSubmissionStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiThesisSubmissionStatusResponse:
    """Terima atau tolak pengajuan yang masih menunggu peninjauan.

    Transisi yang diizinkan hanya:
    - `menunggu_peninjauan` -> `diterima`
    - `menunggu_peninjauan` -> `ditolak`
    Pengajuan yang sudah diproses tidak dapat diubah.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .where(ThesisSubmission.id == submission_id)
        .with_for_update()
    )
    row = db.execute(stmt).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengajuan tidak ditemukan.",
        )

    submission, student = row
    if submission.status != "menunggu_peninjauan":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Status pengajuan tidak dapat diubah.",
        )

    target_status = payload.status
    now = datetime.now()

    if target_status == "ditolak":
        notes = (payload.notes or "").strip()
        if not notes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Alasan penolakan tidak boleh kosong.",
            )
        submission.status = "ditolak"
        submission.notes = notes
        submission.reviewed_at = now
        submission.reviewed_by_user_id = current_user.id
        notif_title = "Pengajuan judul skripsi ditolak"
        notif_body = (
            f"Pengajuan judul skripsi Anda \"{submission.title}\" ditolak oleh Kaprodi."
            f"\nCatatan Kaprodi: {notes}"
        )
        notif_event_type = "submission_rejected"
        notif_event_key = f"submission_rejected:{submission.id}"
        fail_detail = "Gagal menyimpan penolakan."
    elif target_status == "diterima":
        submission.status = "diterima"
        submission.reviewed_at = now
        submission.reviewed_by_user_id = current_user.id
        # notes tidak diubah; biarkan catatan sebelumnya (jika ada) tetap tersimpan.

        # Otomatis proses pilihan dosen pembimbing (jika sudah diajukan mahasiswa).
        auto_result = {"status": "no_selection"}
        try:
            from app.services.supervisor_selection_service import auto_process_pending_selection_for_submission
            auto_result = auto_process_pending_selection_for_submission(
                db, submission=submission, reviewer_user_id=current_user.id,
            )
        except Exception:
            # biarkan exception propagasi ke handler umum (rollback) agar tidak ada state parsial
            raise

        if auto_result.get("status") == "assigned":
            notif_title = "Judul diterima & dosen pembimbing ditetapkan otomatis"
            notif_body = (
                f"Pengajuan judul skripsi Anda \"{submission.title}\" telah diterima oleh Kaprodi. "
                f"Sistem otomatis menetapkan dua dosen pembimbing berdasarkan pilihan Anda dan ketersediaan kuota (first-come, first-served)."
            )
            notif_event_type = "submission_accepted"
            notif_event_key = f"submission_accepted_assigned:{submission.id}"
        elif auto_result.get("status") == "needs_fix":
            reasons = "; ".join(auto_result.get("reasons") or [])
            notif_title = "Judul diterima, pilihan dosen perlu diganti"
            notif_body = (
                f"Pengajuan judul skripsi Anda \"{submission.title}\" telah diterima oleh Kaprodi. "
                f"Namun pilihan dosen pembimbing tidak dapat ditetapkan otomatis karena: {reasons}. "
                f"Silakan pilih dosen pengganti yang masih tersedia (pilihan tidak diganti otomatis)."
            )
            notif_event_type = "submission_accepted"
            notif_event_key = f"submission_accepted_needs_fix:{submission.id}"
        else:
            notif_title = "Pengajuan judul skripsi diterima"
            notif_body = (
                f"Pengajuan judul skripsi Anda \"{submission.title}\" telah diterima oleh Kaprodi. "
                f"Silakan lanjut memilih Dosen Pembimbing 1 dan 2."
            )
            notif_event_type = "submission_accepted"
            notif_event_key = f"submission_accepted:{submission.id}"
        fail_detail = "Gagal menyimpan penerimaan pengajuan."
    else:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Status tidak valid.")

    response = KaprodiThesisSubmissionStatusResponse(
        id=submission.id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
        student_number=student.student_number,
        full_name=student.full_name,
        study_program=student.study_program,
        notes=submission.notes,
        reviewed_at=submission.reviewed_at,
    )

    # Notifikasi otomatis ke mahasiswa pemilik pengajuan (same transaction).
    if student.user_id:
        create_event_notification(
            db,
            sender_user_id=current_user.id,
            title=notif_title,
            body=notif_body,
            event_type=notif_event_type,
            event_key=notif_event_key,
            recipient_user_ids=[int(student.user_id)],
            auto_commit=False,
        )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=fail_detail,
        )

    return response


@router.post(
    "/thesis-submissions/{submission_id}/assignments",
    response_model=SupervisorAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_supervisor_assignment(
    submission_id: int,
    payload: SupervisorAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> SupervisorAssignmentResponse:
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=(
            "Jalur penetapan langsung dinonaktifkan. Kaprodi harus menyetujui permintaan "
            "pilihan pembimbing mahasiswa melalui /api/kaprodi/supervisor-selection-requests/{id}/approve."
        ),
    )
