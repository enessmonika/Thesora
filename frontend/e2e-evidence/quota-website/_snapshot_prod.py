"""Read-only snapshot of thesora_db checksums/counts for production-safety evidence."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pymysql

DB = "thesora_db"
OUT = Path(r"C:\xampp\htdocs\Thesora\frontend\e2e-evidence\quota-website")
OUT.mkdir(parents=True, exist_ok=True)

conn = pymysql.connect(host="127.0.0.1", port=3314, user="root", password="", db=DB)
cur = conn.cursor()
cur.execute("SHOW TABLES")
tables = [r[0] for r in cur.fetchall()]
cur.execute("CHECKSUM TABLE " + ", ".join(f"`{DB}`.`{t}`" for t in tables))
checksums = {r[0].split(".")[-1].strip("`"): r[1] for r in cur.fetchall()}
counts = {}
for t in tables:
    cur.execute(f"SELECT COUNT(*) FROM `{DB}`.`{t}`")
    counts[t] = cur.fetchone()[0]
cur.close()
conn.close()

payload = {
    "database": DB,
    "server": "127.0.0.1:3314",
    "tables": len(tables),
    "checksums": checksums,
    "counts": counts,
}
path = OUT / (sys.argv[1] if len(sys.argv) > 1 else "prod-snapshot.json")
path.write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")
print(json.dumps(payload, indent=2, sort_keys=True))
