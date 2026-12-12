"""Service notifikasi Kaprodi -> Mahasiswa (atomik, role-safe)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.user import User
from app.core.notification_realtime import publish_notification_new, publish_notification_read


class NotificationError(Exception):
    def __init__(self, detail: str, *, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _normalize_text(value: str, field_name: str, *, max_len: int | None = None) -> str:
    normalized = (value or "").strip()
    if not normalized:
        raise NotificationError(f"{field_name} wajib diisi.", status_code=422)
    if max_len is not None and len(normalized) > max_len:
        raise NotificationError(f"{field_name} terlalu panjang.", status_code=422)
    return normalized


def get_active_kaprodi_user_ids(db: Session) -> list[int]:
    rows = db.execute(
        select(User.id).where(User.role == "kaprodi").where(User.is_active == 1).order_by(User.id.asc())
    ).scalars().all()
    return [int(x) for x in rows]


def create_event_notification(
    db: Session,
    *,
    sender_user_id: int,
    title: str,
    body: str,
    event_type: str,
    event_key: str,
    recipient_user_ids: list[int],
    auto_commit: bool = False,
) -> dict | None:
    """Buat notifikasi otomatis berbasis event. Idempotent by event_key.

    - auto_commit=False: untuk dipanggil di dalam transaksi bisnis caller.
      Menggunakan SAVEPOINT agar duplikat/race tidak merusak transaksi utama.
    - auto_commit=True: mengelola commit sendiri (untuk kasus standalone).
    """
    normalized_title = _normalize_text(title, "Judul pemberitahuan", max_len=200)
    normalized_body = _normalize_text(body, "Isi pemberitahuan")
    normalized_event_type = _normalize_text(event_type, "Event type", max_len=50)
    normalized_event_key = _normalize_text(event_key, "Event key", max_len=191)

    # Dedupe/idempotency fast-path.
    existing = db.execute(select(Notification.id).where(Notification.event_key == normalized_event_key)).scalar_one_or_none()
    if existing is not None:
        return None

    # Resolve penerima aktif yang valid. Jangan percaya caller mentah.
    unique_ids = sorted({int(uid) for uid in recipient_user_ids if int(uid) > 0})
    if not unique_ids:
        return None
    users = db.execute(
        select(User).where(User.id.in_(unique_ids)).where(User.is_active == 1).where(User.role.in_(["kaprodi", "mahasiswa"]))
    ).scalars().all()
    valid_ids = sorted({int(u.id) for u in users})
    if not valid_ids:
        return None

    def _insert() -> Notification:
        notification = Notification(
            sender_user_id=sender_user_id,
            title=normalized_title,
            body=normalized_body,
            target_type="system_event",
            event_type=normalized_event_type,
            event_key=normalized_event_key,
        )
        db.add(notification)
        db.flush()  # dapatkan notification.id / deteksi duplikat event_key
        for uid in valid_ids:
            db.add(NotificationRecipient(notification_id=notification.id, recipient_user_id=uid, read_at=None))
        db.flush()
        return notification

    try:
        if auto_commit:
            notification = _insert()
            db.commit()
            db.refresh(notification)
        else:
            # SAVEPOINT: jika duplikat race terjadi, hanya savepoint yang rollback.
            with db.begin_nested():
                notification = _insert()
    except IntegrityError:
        # Duplicate event_key race (atau constraint lain). Aman: jangan buat duplikat.
        if auto_commit:
            db.rollback()
        # saat nested, context manager sudah rollback savepoint.
        return None
    except Exception:
        if auto_commit:
            db.rollback()
        raise

    result = {
        "id": int(notification.id),
        "title": notification.title,
        "event_type": notification.event_type,
        "recipient_count": len(valid_ids),
        "recipient_user_ids": valid_ids,
    }
    if auto_commit:
        publish_notification_new(valid_ids, notification_id=int(notification.id), event_type=notification.event_type)
    return result


def list_active_student_recipient_options(db: Session) -> list[dict]:
    """Daftar mahasiswa aktif untuk picker Kaprodi (server-side)."""
    stmt = (
        select(Student.id, User.id, Student.student_number, Student.full_name, Student.study_program)
        .join(User, Student.user_id == User.id)
        .where(User.role == "mahasiswa")
        .where(User.is_active == 1)
        .order_by(Student.full_name.asc(), Student.student_number.asc())
    )
    rows = db.execute(stmt).all()
    return [
        {
            "student_id": int(student_id),
            "user_id": int(user_id),
            "student_number": student_number,
            "full_name": full_name,
            "study_program": study_program,
        }
        for student_id, user_id, student_number, full_name, study_program in rows
    ]


def _resolve_recipients(db: Session, *, target_type: str, recipient_student_ids: list[int]) -> list[dict]:
    base = (
        select(Student.id, User.id, Student.student_number, Student.full_name)
        .join(User, Student.user_id == User.id)
        .where(User.role == "mahasiswa")
        .where(User.is_active == 1)
    )
    if target_type == "all_students":
        rows = db.execute(base.order_by(Student.id.asc())).all()
    elif target_type == "selected_students":
        ids = sorted({int(i) for i in recipient_student_ids if int(i) > 0})
        if not ids:
            raise NotificationError("Pilih minimal satu mahasiswa penerima.", status_code=422)
        rows = db.execute(base.where(Student.id.in_(ids)).order_by(Student.id.asc())).all()
        found_student_ids = {int(r[0]) for r in rows}
        missing = [sid for sid in ids if sid not in found_student_ids]
        if missing:
            raise NotificationError(
                "Ada mahasiswa penerima yang tidak valid atau tidak aktif. Muat ulang daftar penerima.",
                status_code=422,
            )
    else:
        raise NotificationError("Target penerima tidak valid.", status_code=422)

    # Dedupe by recipient_user_id (safety) while preserving deterministic order.
    seen_users: set[int] = set()
    recipients: list[dict] = []
    for student_id, user_id, student_number, full_name in rows:
        uid = int(user_id)
        if uid in seen_users:
            continue
        seen_users.add(uid)
        recipients.append(
            {
                "student_id": int(student_id),
                "recipient_user_id": uid,
                "student_number": student_number,
                "full_name": full_name,
            }
        )

    if not recipients:
        raise NotificationError("Tidak ada mahasiswa aktif yang dapat menerima pemberitahuan.", status_code=422)
    return recipients


def create_notification(
    db: Session,
    *,
    sender: User,
    title: str,
    body: str,
    target_type: str,
    recipient_student_ids: list[int],
) -> dict:
    if sender.role != "kaprodi" or not bool(sender.is_active):
        raise NotificationError("Hanya Kaprodi aktif yang dapat mengirim pemberitahuan.", status_code=403)

    normalized_title = _normalize_text(title, "Judul pemberitahuan", max_len=200)
    normalized_body = _normalize_text(body, "Isi pemberitahuan")
    normalized_target = (target_type or "").strip()
    if normalized_target not in {"all_students", "selected_students"}:
        raise NotificationError("Target penerima tidak valid.", status_code=422)

    try:
        recipients = _resolve_recipients(db, target_type=normalized_target, recipient_student_ids=recipient_student_ids)

        notification = Notification(
            sender_user_id=sender.id,
            title=normalized_title,
            body=normalized_body,
            target_type=normalized_target,
        )
        db.add(notification)
        db.flush()  # get notification.id

        # Create recipient rows in same transaction. Unique constraint guards duplicates.
        for recipient in recipients:
            db.add(
                NotificationRecipient(
                    notification_id=notification.id,
                    recipient_user_id=recipient["recipient_user_id"],
                    read_at=None,
                )
            )

        db.commit()
        db.refresh(notification)
        recipient_user_ids = [int(r["recipient_user_id"]) for r in recipients]
        publish_notification_new(recipient_user_ids, notification_id=int(notification.id), event_type=None)
        return {
            "id": notification.id,
            "title": notification.title,
            "target_type": notification.target_type,
            "recipient_count": len(recipients),
            "created_at": notification.created_at,
        }
    except NotificationError:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise NotificationError("Gagal mengirim pemberitahuan karena data penerima tidak valid/duplikat.", status_code=409)
    except Exception:
        db.rollback()
        raise


def list_kaprodi_notifications(db: Session, *, limit: int = 50, offset: int = 0, recipient_user_id: int | None = None) -> list[dict]:
    limit = max(1, min(int(limit or 50), 100))
    offset = max(0, int(offset or 0))

    counts_sq = (
        select(
            NotificationRecipient.notification_id.label("notification_id"),
            func.count(NotificationRecipient.id).label("recipient_count"),
            func.sum(case((NotificationRecipient.read_at.is_not(None), 1), else_=0)).label("read_count"),
        )
        .group_by(NotificationRecipient.notification_id)
        .subquery()
    )

    stmt = (
        select(
            Notification,
            func.coalesce(counts_sq.c.recipient_count, 0),
            func.coalesce(counts_sq.c.read_count, 0),
        )
        .outerjoin(counts_sq, counts_sq.c.notification_id == Notification.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    if recipient_user_id is not None:
        stmt = stmt.where(
            Notification.id.in_(
                select(NotificationRecipient.notification_id).where(NotificationRecipient.recipient_user_id == recipient_user_id)
            )
        )
    rows = db.execute(stmt).all()
    own_read: dict[int, bool] = {}
    if recipient_user_id is not None and rows:
        notification_ids = [int(notification.id) for notification, _, _ in rows]
        recipient_rows = db.execute(
            select(NotificationRecipient)
            .where(NotificationRecipient.notification_id.in_(notification_ids))
            .where(NotificationRecipient.recipient_user_id == recipient_user_id)
        ).scalars().all()
        own_read = {int(rec.notification_id): rec.read_at is not None for rec in recipient_rows}
    items: list[dict] = []
    for notification, recipient_count, read_count in rows:
        rc = int(recipient_count or 0)
        rdc = int(read_count or 0)
        body = notification.body or ""
        preview = body[:120] + ("..." if len(body) > 120 else "")
        items.append(
            {
                "id": notification.id,
                "title": notification.title,
                "body_preview": preview,
                "target_type": notification.target_type,
                "event_type": notification.event_type,
                "event_key": notification.event_key,
                "is_read": own_read.get(int(notification.id), False),
                "created_at": notification.created_at,
                "recipient_count": rc,
                "read_count": rdc,
                "unread_count": max(rc - rdc, 0),
            }
        )
    return items


def get_kaprodi_notification_detail(db: Session, notification_id: int, recipient_user_id: int | None = None) -> dict:
    notification = db.execute(select(Notification).where(Notification.id == notification_id)).scalar_one_or_none()
    if notification is None:
        raise NotificationError("Pemberitahuan tidak ditemukan.", status_code=404)
    if recipient_user_id is not None:
        own_recipient = db.execute(
            select(NotificationRecipient.id)
            .where(NotificationRecipient.notification_id == notification_id)
            .where(NotificationRecipient.recipient_user_id == recipient_user_id)
        ).scalar_one_or_none()
        if own_recipient is None:
            raise NotificationError("Pemberitahuan tidak ditemukan.", status_code=404)

    stmt = (
        select(NotificationRecipient, User, Student)
        .join(User, NotificationRecipient.recipient_user_id == User.id)
        .outerjoin(Student, Student.user_id == User.id)
        .where(NotificationRecipient.notification_id == notification_id)
        .order_by(func.coalesce(Student.full_name, User.name).asc(), NotificationRecipient.id.asc())
    )
    rows = db.execute(stmt).all()

    recipients = []
    read_count = 0
    for rec, user, student in rows:
        is_read = rec.read_at is not None
        if is_read:
            read_count += 1
        recipients.append(
            {
                "student_id": student.id if student else None,
                "recipient_user_id": user.id,
                "student_number": student.student_number if student else None,
                "full_name": (student.full_name if student and student.full_name else user.name),
                "is_read": is_read,
                "read_at": rec.read_at,
            }
        )

    recipient_count = len(recipients)
    return {
        "id": notification.id,
        "title": notification.title,
        "body": notification.body,
        "target_type": notification.target_type,
        "event_type": notification.event_type,
        "created_at": notification.created_at,
        "recipient_count": recipient_count,
        "read_count": read_count,
        "unread_count": max(recipient_count - read_count, 0),
        "recipients": recipients,
    }


def list_mahasiswa_notifications(db: Session, *, recipient_user_id: int, limit: int = 50, offset: int = 0) -> list[dict]:
    limit = max(1, min(int(limit or 50), 100))
    offset = max(0, int(offset or 0))
    stmt = (
        select(NotificationRecipient, Notification, User)
        .join(Notification, NotificationRecipient.notification_id == Notification.id)
        .join(User, Notification.sender_user_id == User.id)
        .where(NotificationRecipient.recipient_user_id == recipient_user_id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = db.execute(stmt).all()
    items = []
    for rec, notification, sender in rows:
        body = notification.body or ""
        preview = body[:120] + ("..." if len(body) > 120 else "")
        sender_name = "Sistem Thesora" if notification.event_type else (sender.name or "Kaprodi")
        items.append(
            {
                "notification_id": notification.id,
                "title": notification.title,
                "body": notification.body,
                "body_preview": preview,
                "event_type": notification.event_type,
                "sender_name": sender_name,
                "created_at": notification.created_at,
                "is_read": rec.read_at is not None,
                "read_at": rec.read_at,
            }
        )
    return items


def get_mahasiswa_unread_count(db: Session, *, recipient_user_id: int) -> int:
    stmt = (
        select(func.count(NotificationRecipient.id))
        .where(NotificationRecipient.recipient_user_id == recipient_user_id)
        .where(NotificationRecipient.read_at.is_(None))
    )
    return int(db.execute(stmt).scalar() or 0)


def mark_mahasiswa_notification_read(db: Session, *, recipient_user_id: int, notification_id: int) -> dict:
    stmt = (
        select(NotificationRecipient)
        .where(NotificationRecipient.notification_id == notification_id)
        .where(NotificationRecipient.recipient_user_id == recipient_user_id)
    )
    rec = db.execute(stmt).scalar_one_or_none()
    if rec is None:
        raise NotificationError("Pemberitahuan tidak ditemukan.", status_code=404)
    changed = False
    if rec.read_at is None:
        rec.read_at = datetime.now()
        try:
            db.add(rec)
            db.commit()
            db.refresh(rec)
            changed = True
        except Exception:
            db.rollback()
            raise
    if changed:
        publish_notification_read(int(recipient_user_id), notification_id=int(notification_id), all_read=False)
    return {"notification_id": notification_id, "is_read": True, "read_at": rec.read_at}


def mark_all_mahasiswa_notifications_read(db: Session, *, recipient_user_id: int) -> int:
    now = datetime.now()
    stmt = (
        select(NotificationRecipient)
        .where(NotificationRecipient.recipient_user_id == recipient_user_id)
        .where(NotificationRecipient.read_at.is_(None))
    )
    rows = db.execute(stmt).scalars().all()
    if not rows:
        return 0
    try:
        for rec in rows:
            rec.read_at = now
            db.add(rec)
        db.commit()
    except Exception:
        db.rollback()
        raise
    publish_notification_read(int(recipient_user_id), notification_id=None, all_read=True)
    return len(rows)
