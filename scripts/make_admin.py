"""Give an existing account admin rights (or take them away).

Admin rights are stored in the account's app_metadata ({"role": "admin"}), which
only the server's secret key can change. Reads the keys from .env.local.

    .venv/bin/python scripts/make_admin.py someone@example.com
    .venv/bin/python scripts/make_admin.py someone@example.com --remove
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
for line in (ROOT / ".env.local").read_text().splitlines():
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        os.environ.setdefault(key, value.strip().strip('"'))

from common import supabase as cloud  # noqa: E402

if len(sys.argv) < 2:
    sys.exit(__doc__)
email = sys.argv[1].strip().lower()
user = next((u for u in cloud.list_users() if u.get("email", "").lower() == email), None)
if user is None:
    sys.exit(f"No account with the e-mail {email}. Sign up on the website first.")
role = "user" if "--remove" in sys.argv else "admin"
cloud.update_user(user["id"], {"app_metadata": {**(user.get("app_metadata") or {}), "role": role}})
print(f"{email} is now {'an admin' if role == 'admin' else 'a normal user'}.")
