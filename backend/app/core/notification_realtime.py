"""In-memory real-time notification hub (single-process uvicorn).

Menyimpan koneksi WebSocket aktif per user_id dan mengirim event JSON.
Dirancang aman untuk dipanggil dari konteks sync (service/route def) maupun async.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("thesora.realtime")


class NotificationConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        # Simpan loop utama agar publish dari thread sync bisa dijadwalkan.
        self._loop = loop

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections[int(user_id)].add(websocket)
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass

    async def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            conns = self._connections.get(int(user_id))
            if not conns:
                return
            conns.discard(websocket)
            if not conns:
                self._connections.pop(int(user_id), None)

    async def _send_json_safe(self, websocket: WebSocket, payload: dict[str, Any]) -> bool:
        try:
            await websocket.send_text(json.dumps(payload, default=str))
            return True
        except Exception:
            return False

    async def send_to_user(self, user_id: int, payload: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._connections.get(int(user_id), set()))
        if not targets:
            return
        stale: list[WebSocket] = []
        for ws in targets:
            ok = await self._send_json_safe(ws, payload)
            if not ok:
                stale.append(ws)
        if stale:
            async with self._lock:
                conns = self._connections.get(int(user_id))
                if conns:
                    for ws in stale:
                        conns.discard(ws)
                    if not conns:
                        self._connections.pop(int(user_id), None)

    async def send_to_users(self, user_ids: list[int], payload: dict[str, Any]) -> None:
        seen: set[int] = set()
        for uid in user_ids:
            uid_int = int(uid)
            if uid_int in seen:
                continue
            seen.add(uid_int)
            await self.send_to_user(uid_int, payload)

    def publish_to_users(self, user_ids: list[int], payload: dict[str, Any]) -> None:
        """Dipanggil dari konteks sync. Menjadwalkan pengiriman ke loop async."""
        if not user_ids:
            return
        loop = self._loop
        if loop is None:
            try:
                loop = asyncio.get_running_loop()
            except RuntimeError:
                loop = None
        if loop is None:
            return
        try:
            if loop.is_running():
                asyncio.run_coroutine_threadsafe(self.send_to_users(user_ids, payload), loop)
            else:
                loop.run_until_complete(self.send_to_users(user_ids, payload))
        except Exception:
            logger.warning("Gagal menjadwalkan event notifikasi realtime", exc_info=True)


manager = NotificationConnectionManager()


def publish_notification_new(recipient_user_ids: list[int], *, notification_id: int | None = None, event_type: str | None = None) -> None:
    manager.publish_to_users(
        list(recipient_user_ids),
        {"type": "notification.new", "notification_id": notification_id, "event_type": event_type},
    )


def publish_notification_read(recipient_user_id: int, *, notification_id: int | None = None, all_read: bool = False) -> None:
    manager.publish_to_users(
        [int(recipient_user_id)],
        {"type": "notification.read", "notification_id": notification_id, "all_read": all_read},
    )
