"""Routes pengelolaan dosen pembimbing (Kaprodi) dan daftar dosen (Mahasiswa)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.supervisor_assignment import SupervisorAssignment

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.models.user import User
from app.schemas.lecturer import (
    LecturerCreate,
    LecturerImportPreviewResponse,
    LecturerImportResultResponse,
    LecturerImportRowResponse,
    LecturerResponse,
    LecturerUpdate,
    StudentLecturerOptionResponse,
)
from app.services.lecturer_import_service import (
    MAX_IMPORT_BYTES,
    ImportRow,
    LecturerImportError,
    ParsedImport,
    build_import_template,
    import_lecturers,
    preview_lecturer_import,
)
from app.services.lecturer_service import (
    LecturerServiceError,
    SIMULATION_LECTURER_NUMBERS,
    create_lecturer,
    delete_lecturer,
    delete_simulation_lecturers,
    get_lecturer_monitoring_summary,
    get_lecturer_or_404,
    list_simulation_lecturers,
    list_lecturers,
    serialize_lecturer,
    serialize_student_lecturer_option,
    update_lecturer,
)

router = APIRouter(tags=["lecturers"])


@router.get("/api/kaprodi/lecturers", response_model=list[LecturerResponse])
def kaprodi_list_lecturers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> list[LecturerResponse]:
    lecturers = list_lecturers(db, active_only=False)
    return [LecturerResponse(**serialize_lecturer(lec)) for lec in lecturers]


@router.post("/api/kaprodi/lecturers", response_model=LecturerResponse, status_code=status.HTTP_201_CREATED)
def kaprodi_create_lecturer(
    payload: LecturerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> LecturerResponse:
    try:
        lecturer = create_lecturer(db, payload)
    except LecturerServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menyimpan data dosen.") from None
    return LecturerResponse(**serialize_lecturer(lecturer))


@router.put("/api/kaprodi/lecturers/{lecturer_id}", response_model=LecturerResponse)
def kaprodi_update_lecturer(
    lecturer_id: int,
    payload: LecturerUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> LecturerResponse:
    try:
        lecturer = update_lecturer(db, lecturer_id, payload)
    except LecturerServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui data dosen.") from None
    return LecturerResponse(**serialize_lecturer(lecturer))


def _read_upload(file: UploadFile) -> bytes:
    try:
        return file.file.read(MAX_IMPORT_BYTES + 1)
    finally:
        file.file.close()


def _import_row_payload(row: ImportRow) -> LecturerImportRowResponse:
    return LecturerImportRowResponse(
        row=row.row_number,
        lecturer_number=row.lecturer_number,
        full_name=row.full_name,
        email=row.email,
        faculty=row.faculty,
        study_program=row.study_program,
        max_quota=row.max_quota,
        is_active=row.is_active,
        errors=list(row.errors),
    )


def _preview_payload(parsed: ParsedImport) -> LecturerImportPreviewResponse:
    return LecturerImportPreviewResponse(
        total_rows=parsed.total_rows,
        valid_rows=len(parsed.valid_rows),
        invalid_rows=len(parsed.invalid_rows),
        rows=[_import_row_payload(row) for row in parsed.rows],
    )


@router.get("/api/kaprodi/lecturers/import-template")
def kaprodi_lecturer_import_template(
    current_user: User = Depends(require_kaprodi),
) -> Response:
    return Response(
        content=build_import_template(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="template-import-dosen.xlsx"'},
    )


@router.post(
    "/api/kaprodi/lecturers/import-excel/preview",
    response_model=LecturerImportPreviewResponse,
)
def kaprodi_preview_lecturer_import(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> LecturerImportPreviewResponse:
    try:
        parsed = preview_lecturer_import(db, file.filename, _read_upload(file))
    except LecturerImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    return _preview_payload(parsed)


@router.post(
    "/api/kaprodi/lecturers/import-excel",
    response_model=LecturerImportResultResponse,
    status_code=status.HTTP_201_CREATED,
)
def kaprodi_import_lecturers(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> LecturerImportResultResponse:
    try:
        parsed = import_lecturers(db, file.filename, _read_upload(file))
    except LecturerImportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menyimpan hasil import data dosen.") from None
    return LecturerImportResultResponse(
        message=f"{len(parsed.valid_rows)} data dosen berhasil diimpor.",
        imported=len(parsed.valid_rows),
        total_rows=parsed.total_rows,
    )



@router.delete("/api/kaprodi/lecturers/{lecturer_id}")
def kaprodi_delete_lecturer(
    lecturer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    """Hapus satu dosen (Kaprodi-only). Cek relasi, transaksi, rollback."""
    try:
        result = delete_lecturer(db, lecturer_id)
    except LecturerServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menghapus data dosen.") from None
    return result

@router.get("/api/kaprodi/lecturers/monitoring/summary")
def kaprodi_lecturer_monitoring(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    return get_lecturer_monitoring_summary(db)



@router.get("/api/kaprodi/lecturers/simulation/preview")
def kaprodi_preview_simulation_lecturers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    """Preview dosen simulasi yang teridentifikasi pasti (read-only)."""
    items = []
    for lec in list_simulation_lecturers(db):
        has_assignments = db.execute(
            select(func.count()).select_from(SupervisorAssignment).where(
                (SupervisorAssignment.supervisor_1_id == lec.id) | (SupervisorAssignment.supervisor_2_id == lec.id)
            )
        ).scalar_one()
        items.append({
            "id": lec.id,
            "lecturer_number": lec.lecturer_number,
            "full_name": lec.full_name,
            "email": lec.email,
            "has_assignments": int(has_assignments or 0) > 0,
        })
    return {
        "count": len(items),
        "lecturers": items,
        "criteria": {
            "lecturer_numbers": sorted(list(SIMULATION_LECTURER_NUMBERS)),
            "note": "Hanya dosen yang cocok dengan seluruh marker simulasi yang diketahui (NIP+email+nama). Dosen non-simulasi tidak akan dihapus.",
        },
    }


@router.delete("/api/kaprodi/lecturers/simulation")
def kaprodi_delete_simulation_lecturers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    """Hapus dosen simulasi yang teridentifikasi pasti. Kaprodi only, transaksi atomik."""
    try:
        result = delete_simulation_lecturers(db)
    except LecturerServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal menghapus data dosen simulasi.") from None
    return result

@router.get("/api/kaprodi/lecturers/{lecturer_id}", response_model=LecturerResponse)
def kaprodi_get_lecturer(
    lecturer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> LecturerResponse:
    try:
        lecturer = get_lecturer_or_404(db, lecturer_id)
    except LecturerServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    return LecturerResponse(**serialize_lecturer(lecturer))