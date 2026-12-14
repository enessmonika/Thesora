import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.routes.academic_card_images import router as academic_card_images_router
from app.api.routes.auth import router as auth_router
from app.api.routes.kaprodi import router as kaprodi_router
from app.api.routes.kaprodi_password_reset import router as kaprodi_password_reset_router
from app.api.routes.kaprodi_supervisor_selection import router as kaprodi_supervisor_selection_router
from app.api.routes.kaprodi_profile import router as kaprodi_profile_router
from app.api.routes.lecturers import router as lecturers_router
from app.api.routes.mahasiswa_supervisors import router as mahasiswa_supervisors_router
from app.api.routes.notifications import (
    kaprodi_notifications_router,
    mahasiswa_notifications_router,
    notifications_ws_router,
)
from app.api.routes.profile import router as profile_router
from app.api.routes.test_delegation import router as test_delegation_router
from app.api.routes.thesis_submissions import router as thesis_submissions_router
from app.core.database import get_db
from app.core.mariadb import ensure_mariadb_ready
from app.core.rate_limit import LOGIN_RATE_LIMIT_MESSAGE, limiter
from app.core.security_logging import (
    ensure_request_id,
    get_app_logger,
    get_client_ip,
    get_security_logger,
    log_security_event,
    setup_security_logging,
)

setup_security_logging()
security_logger = get_security_logger()
app_logger = get_app_logger()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Pastikan MariaDB kandidat Thesora siap sebelum aplikasi menerima request."""
    await asyncio.to_thread(ensure_mariadb_ready)
    yield


app = FastAPI(
    title="Thesora API",
    description="API Sistem Pengelolaan Tugas Akhir dan Bimbingan Akademik",
    version="1.0.0",
    lifespan=lifespan,
)
app.state.limiter = limiter


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    """Pastikan setiap request memiliki request_id aman untuk korelasi log."""
    request_id = ensure_request_id(request, request.headers.get("X-Request-ID"))
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


@app.exception_handler(RateLimitExceeded)
async def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Respons 429 generik untuk rate limit (tanpa bocor detail sensitif)."""
    response = JSONResponse(
        status_code=429,
        content={"detail": LOGIN_RATE_LIMIT_MESSAGE},
    )
    retry_after = getattr(exc, "retry_after", None)
    if not retry_after:
        exc_headers = getattr(exc, "headers", None)
        if isinstance(exc_headers, dict):
            retry_after = exc_headers.get("Retry-After") or exc_headers.get("retry-after")
    if retry_after:
        response.headers["Retry-After"] = str(retry_after)

    # Event limit per-IP (SlowAPI). Limit per-IP+identifier dicatat di limiter.
    log_security_event(
        security_logger,
        logging.WARNING,
        event_type="LOGIN_RATE_LIMITED",
        outcome="blocked",
        endpoint=f"{request.method} {request.url.path}",
        client_ip=get_client_ip(request),
        request_id=getattr(request.state, "request_id", None),
        reason_code="rate_limit_ip",
        limit_scope="ip",
    )
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Catat exception tak terduga secara aman; respons tetap generik."""
    log_security_event(
        app_logger,
        logging.ERROR,
        event_type="INTERNAL_ERROR",
        outcome="error",
        endpoint=f"{request.method} {request.url.path}",
        client_ip=get_client_ip(request),
        request_id=getattr(request.state, "request_id", None),
        reason_code="unhandled_exception",
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Terjadi kesalahan internal."},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
    ],
    allow_credentials=False,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allow_headers=[
        "Authorization",
        "Content-Type",
    ],
)

app.include_router(auth_router)
app.include_router(thesis_submissions_router)
app.include_router(kaprodi_router)
app.include_router(kaprodi_supervisor_selection_router)
app.include_router(kaprodi_password_reset_router)
app.include_router(kaprodi_profile_router)
app.include_router(kaprodi_notifications_router)
app.include_router(mahasiswa_notifications_router)
app.include_router(notifications_ws_router)
app.include_router(lecturers_router)
app.include_router(mahasiswa_supervisors_router)
app.include_router(academic_card_images_router)
app.include_router(profile_router)
app.include_router(test_delegation_router)


@app.get("/api")
def api_root():
    return {
        "message": "Selamat datang di Thesora API",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "Thesora"
    }


@app.get("/health/db")
def health_db_check(db: Session = Depends(get_db)):
    """Periksa koneksi database melalui dependency SQLAlchemy."""
    try:
        db_name = db.execute(text("SELECT DATABASE()")).scalar()
        return {
            "status": "healthy",
            "database": db_name,
        }
    except Exception:
        # Jangan membocorkan detail sensitif (mis. kredensial/URL koneksi).
        raise HTTPException(
            status_code=503,
            detail="Koneksi database tidak tersedia.",
        )


# ---------------------------------------------------------------------------
# Frontend React (hasil `npm run build` di frontend/dist) disajikan FastAPI
# pada origin yang sama. Fallback SPA dilakukan lewat middleware yang HANYA
# mengganti respons 404 untuk GET/HEAD non-API, sehingga route API, dokumentasi,
# health check, dan route yang ditambahkan kemudian tetap berprioritas.
# ---------------------------------------------------------------------------
FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
FRONTEND_ASSETS_DIR = FRONTEND_DIST_DIR / "assets"
_RESERVED_PREFIXES = ("/api", "/docs", "/redoc", "/openapi.json", "/health")

if FRONTEND_DIST_DIR.is_dir():
    if FRONTEND_ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=FRONTEND_ASSETS_DIR), name="frontend-assets")

    @app.middleware("http")
    async def spa_fallback_middleware(request: Request, call_next):
        response = await call_next(request)
        if request.method not in ("GET", "HEAD") or response.status_code != 404:
            return response
        path = request.url.path
        if path.startswith(_RESERVED_PREFIXES):
            return response

        dist_root = FRONTEND_DIST_DIR.resolve()
        candidate = (dist_root / path.lstrip("/")).resolve()
        headers = {}
        request_id = response.headers.get("X-Request-ID")
        if request_id:
            headers["X-Request-ID"] = request_id
        try:
            candidate.relative_to(dist_root)
        except ValueError:
            return response
        if candidate.is_file():
            return FileResponse(candidate, headers=headers)

        index_file = dist_root / "index.html"
        if index_file.is_file():
            return FileResponse(index_file, headers=headers)
        return response





