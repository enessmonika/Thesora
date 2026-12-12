"""Routes notifikasi (Kaprodi kirim, Mahasiswa terima) + WebSocket realtime."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi, require_mahasiswa
from app.core.database import SessionLocal, get_db
from app.core.notification_realtime import manager, publish_notification_read
from app.core.security import decode_access_token
from app.models.user import User
from app.schemas.notification import (
    KaprodiNotificationDetailResponse,
    KaprodiNotificationListItemResponse,
    MahasiswaMarkReadResponse,
    MahasiswaNotificationItemResponse,
    MahasiswaUnreadCountResponse,
)
from app.services.notification_service import (
    NotificationError,
    get_kaprodi_notification_detail,
    get_mahasiswa_unread_count,
    list_kaprodi_notifications,
    list_mahasiswa_notifications,
    mark_all_mahasiswa_notifications_read,
    mark_mahasiswa_notification_read,
)

kaprodi_notifications_router = APIRouter(prefix="/api/kaprodi/notifications", tags=["kaprodi-notifications"])
mahasiswa_notifications_router = APIRouter(prefix="/api/mahasiswa/notifications", tags=["mahasiswa-notifications"])
notifications_ws_router = APIRouter(tags=["notifications-ws"])


def _get_ws_user(token: str) -> User | None:
    """Validasi token WS dan kembalikan user aktif (kaprodi/mahasiswa)."""
    try:
        payload = decode_access_token(token)
    except Exception:
        return None
    sub = payload.get("sub")
    role = payload.get("role")
    if role not in {"mahasiswa", "kaprodi"}:
        return None
    try:
        user_id = int(sub)
    except (TypeError, ValueError):
        return None
    db = SessionLocal()
    try:
        user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
        if user is None:
            return None
        if not bool(user.is_active):
            return None
        if user.role != role:
            return None
        return user
    finally:
        db.close()


@notifications_ws_router.websocket("/api/notifications/ws")
async def notifications_websocket(websocket: WebSocket, token: str = Query(default="")):
    user = _get_ws_user(token)
    if user is None:
        await websocket.close(code=4401)
        return

    user_id = int(user.id)
    manager.bind_loop(asyncio.get_running_loop())
    await manager.connect(user_id, websocket)
    try:
        # Snapshot awal agar client sinkron saat buka/reconnect (tanpa refresh).
        db = SessionLocal()
        try:
            unread = get_mahasiswa_unread_count(db, recipient_user_id=user_id)
        except Exception:
            unread = 0
        finally:
            db.close()
        await websocket.send_json({"type": "notification.snapshot", "unread_count": int(unread)})

        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await manager.disconnect(user_id, websocket)


def _raise_notification_error(exc: NotificationError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


# Manual create/recipient-picker endpoints intentionally removed.
# Notifikasi dibuat otomatis oleh backend saat event bisnis terjadi.


@kaprodi_notifications_router.get("", response_model=list[KaprodiNotificationListItemResponse])
def kaprodi_list_notifications(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> list[KaprodiNotificationListItemResponse]:
    return [KaprodiNotificationListItemResponse(**row) for row in list_kaprodi_notifications(db, limit=limit, offset=offset, recipient_user_id=current_user.id)]


@kaprodi_notifications_router.get("/unread-count")
def kaprodi_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    return {"unread_count": get_mahasiswa_unread_count(db, recipient_user_id=current_user.id)}


@kaprodi_notifications_router.patch("/read-all")
def kaprodi_mark_all_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    updated = mark_all_mahasiswa_notifications_read(db, recipient_user_id=current_user.id)
    return {"updated": updated, "unread_count": 0}


@kaprodi_notifications_router.get("/{notification_id}", response_model=KaprodiNotificationDetailResponse)
def kaprodi_get_notification_detail(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiNotificationDetailResponse:
    try:
        return KaprodiNotificationDetailResponse(**get_kaprodi_notification_detail(db, notification_id, recipient_user_id=current_user.id))
    except NotificationError as exc:
        _raise_notification_error(exc)


@kaprodi_notifications_router.patch("/{notification_id}/read")
def kaprodi_mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    try:
        return mark_mahasiswa_notification_read(db, recipient_user_id=current_user.id, notification_id=notification_id)
    except NotificationError as exc:
        _raise_notification_error(exc)
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui status baca.") from None


@mahasiswa_notifications_router.get("", response_model=list[MahasiswaNotificationItemResponse])
def mahasiswa_list_notifications(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> list[MahasiswaNotificationItemResponse]:
    return [MahasiswaNotificationItemResponse(**row) for row in list_mahasiswa_notifications(db, recipient_user_id=current_user.id, limit=limit, offset=offset)]


@mahasiswa_notifications_router.get("/unread-count", response_model=MahasiswaUnreadCountResponse)
def mahasiswa_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> MahasiswaUnreadCountResponse:
    return MahasiswaUnreadCountResponse(unread_count=get_mahasiswa_unread_count(db, recipient_user_id=current_user.id))


@mahasiswa_notifications_router.patch("/read-all")
def mahasiswa_mark_all_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
):
    updated = mark_all_mahasiswa_notifications_read(db, recipient_user_id=current_user.id)
    return {"updated": updated, "unread_count": 0}


@mahasiswa_notifications_router.patch("/{notification_id}/read", response_model=MahasiswaMarkReadResponse)
def mahasiswa_mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> MahasiswaMarkReadResponse:
    try:
        return MahasiswaMarkReadResponse(**mark_mahasiswa_notification_read(db, recipient_user_id=current_user.id, notification_id=notification_id))
    except NotificationError as exc:
        _raise_notification_error(exc)
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui status baca notifikasi.") from None
