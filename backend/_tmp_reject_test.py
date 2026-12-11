import os
os.environ.setdefault('APP_ENV','development')
from fastapi.testclient import TestClient
from app.core.database import SessionLocal
from main import app
from app.api.dependencies import get_db

# transactional session that rolls back
connection = SessionLocal().bind.connect()
transaction = connection.begin()
from sqlalchemy.orm import Session
session = Session(bind=connection)

def override_get_db():
    try:
        yield session
    finally:
        pass

app.dependency_overrides[get_db] = override_get_db
# bypass ensure_mariadb_ready side effects by not using lifespan; TestClient can run lifespan though
client = TestClient(app, raise_server_exceptions=False)

# login as kaprodi (use known seeded kaprodi? we have Kaprodi Dummy but don't want to use password)
# Instead, call reject endpoint by overriding auth dependency.
from app.api.dependencies import require_kaprodi
from app.models.user import User
kaprodi = session.query(User).filter(User.role=='kaprodi').first()
app.dependency_overrides[require_kaprodi] = lambda: kaprodi

# get submission 1
r = client.get('/api/kaprodi/thesis-submissions/1')
print('GET_DETAIL_STATUS=' + str(r.status_code))
if r.status_code == 200:
    d = r.json()
    print('DETAIL_STATUS=' + str(d.get('status')))
    print('DETAIL_ID=' + str(d.get('id')))

# reject with empty notes -> should 422
r2 = client.patch('/api/kaprodi/thesis-submissions/1/status', json={'status':'ditolak','notes':''})
print('REJECT_EMPTY_NOTES_STATUS=' + str(r2.status_code))

# reject with notes (transaction will rollback)
r3 = client.patch('/api/kaprodi/thesis-submissions/1/status', json={'status':'ditolak','notes':'Topik belum fokus.'})
print('REJECT_VALID_STATUS=' + str(r3.status_code))
if r3.status_code == 200:
    b = r3.json()
    print('REJECTED_STATUS=' + str(b.get('status')))
    print('HAS_NOTES=' + str(bool(b.get('notes'))))
    print('HAS_REVIEWED_AT=' + str(bool(b.get('reviewed_at'))))
else:
    print('REJECT_BODY=' + str(r3.json())[:200])

# verify within same transaction it's rejected
r4 = client.get('/api/kaprodi/thesis-submissions/1')
if r4.status_code == 200:
    print('AFTER_STATUS_IN_TX=' + str(r4.json().get('status')))

# rollback
session.close()
transaction.rollback()
connection.close()
app.dependency_overrides.clear()
print('ROLLED_BACK=1')
