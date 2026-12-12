import json
from fastapi.testclient import TestClient
from main import app
from app.core.security import create_access_token
from app.core.database import SessionLocal
from sqlalchemy import text

kaprodi_token = create_access_token({"sub": "4", "role": "kaprodi"})
mhs_token = create_access_token({"sub": "2", "role": "mahasiswa"})  # MHS2026001

# find mahasiswa student_id
db = SessionLocal()
try:
    sid = db.execute(text("SELECT id FROM students WHERE user_id=2 LIMIT 1")).scalar()
finally:
    db.close()

results = {"student_id_for_user2": sid}

with TestClient(app) as client:
    # connect WS as mahasiswa (recipient) and kaprodi
    with client.websocket_connect(f"/api/notifications/ws?token={mhs_token}") as ws_mhs:
        snap = ws_mhs.receive_json()
        results["mhs_snapshot"] = snap
        with client.websocket_connect(f"/api/notifications/ws?token={kaprodi_token}") as ws_k:
            snapk = ws_k.receive_json()
            results["k_snapshot"] = snapk

            # kaprodi creates manual notification to selected student (user2)
            resp = client.post(
                "/api/kaprodi/notifications",
                headers={"Authorization": f"Bearer {kaprodi_token}"},
                json={"title":"Tes Realtime","body":"Pesan uji realtime","target_type":"selected_students","recipient_student_ids":[int(sid)]}
            )
            results["create_status"] = resp.status_code
            results["create_body"] = resp.json()

            # mahasiswa should receive WS event
            msg = ws_mhs.receive_json()
            results["mhs_ws_received"] = msg

            # kaprodi should not receive (ping->pong)
            ws_k.send_text("ping")
            results["k_after_create"] = ws_k.receive_json()

    # verify unread count via REST for mahasiswa
    r = client.get("/api/mahasiswa/notifications/unread-count", headers={"Authorization": f"Bearer {mhs_token}"})
    results["mhs_unread_count"] = r.json()
    # list
    r2 = client.get("/api/mahasiswa/notifications?limit=10&offset=0", headers={"Authorization": f"Bearer {mhs_token}"})
    results["mhs_list_count"] = len(r2.json())
    results["mhs_first_title"] = r2.json()[0]["title"] if r2.json() else None

print(json.dumps(results, ensure_ascii=False, default=str))
