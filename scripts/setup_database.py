"""Create the qr_codes table and the private qr-codes bucket in Supabase.

Reads POSTGRES_URL_NON_POOLING from .env.local (written by `vercel env pull`) and runs
supabase/schema.sql. Safe to run again.

    .venv/bin/python scripts/setup_database.py
"""

from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent.parent
env = {}
for line in (ROOT / ".env.local").read_text().splitlines():
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        env[key] = value.strip().strip('"')

url = env["POSTGRES_URL_NON_POOLING"].split("?")[0] + "?sslmode=require"
with psycopg.connect(url, autocommit=True) as conn:
    conn.execute((ROOT / "supabase" / "schema.sql").read_text())
    table = conn.execute("select count(*) from public.qr_codes").fetchone()[0]
    bucket = conn.execute("select public from storage.buckets where id = 'qr-codes'").fetchone()
print(f"Table qr_codes ready ({table} rows). Bucket qr-codes ready (public={bucket[0]}).")
