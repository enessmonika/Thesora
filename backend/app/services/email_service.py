"""Minimal SMTP email delivery for Kaprodi password reset.

No secrets, passwords, reset tokens, or full reset URLs are logged/printed.
Configuration is read from environment-backed settings; no SMTP is implied ready
unless SMTP_HOST and SMTP_FROM_EMAIL are configured.
"""

from __future__ import annotations

import smtplib
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings


def _send(message: EmailMessage) -> bool:
    if not settings.smtp_host.strip() or not settings.smtp_from_email.strip():
        return False

    host = settings.smtp_host.strip()
    port = int(settings.smtp_port)
    username = settings.smtp_username.strip()
    password = settings.smtp_password
    timeout = int(settings.smtp_timeout_seconds)

    try:
        if settings.smtp_use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=timeout) as client:
                if username:
                    client.login(username, password)
                client.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=timeout) as client:
                if settings.smtp_use_tls:
                    client.starttls()
                if username:
                    client.login(username, password)
                client.send_message(message)
        return True
    except Exception:
        # Jangan log recipient, OTP, token, SMTP credentials, atau exception detail.
        return False


def send_kaprodi_password_reset_otp_email(to_email: str, otp: str, *, expires_minutes: int = 10) -> bool:
    """Send one-time Kaprodi reset OTP. Return False when SMTP unavailable/fails."""
    recipient = (to_email or "").strip()
    if not recipient or not otp:
        return False

    message = EmailMessage()
    message["Subject"] = "Kode Verifikasi Reset Password Kaprodi Thesora"
    message["From"] = formataddr((settings.smtp_from_name or "Thesora", settings.smtp_from_email))
    message["To"] = recipient
    message.set_content(
        "Permintaan reset password untuk akun Kaprodi Thesora telah diterima.\n\n"
        f"Kode verifikasi Anda: {otp}\n"
        f"Kode berlaku {expires_minutes} menit dan hanya dapat digunakan sekali.\n\n"
        "Jika Anda tidak meminta reset password, abaikan email ini. Jangan bagikan kode ini."
    )
    return _send(message)
