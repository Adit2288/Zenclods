"""Create a local Spring/Docker configuration. Never overwrite a previous one."""

import os
from pathlib import Path
import re
import secrets

out = Path(".env")
if out.exists():
    raise SystemExit(
        "Keep your existing .env. Add new optional keys manually from .env.example."
    )
email = input("Email for your initial administrator > ").strip().lower()
if not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+[.][a-z]{2,}", email):
    raise SystemExit("Use a valid email address.")
config = Path(".env.example").read_text(encoding="utf-8")
values = {
    "ADMIN_EMAIL": email,
    "ADMIN_PASSWORD": secrets.token_hex(14),
    "JWT_SECRET": secrets.token_hex(32),
    "NID_SECRET": secrets.token_hex(32),
    "DB_PASSWORD": secrets.token_hex(20),
}
with os.fdopen(
    os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8"
) as stream:
    for line in config.splitlines():
        key = line.split("=")[0]
        print(key + "=" + values[key] if key in values else line, file=stream)
print(
    "Created .env. Read ADMIN_PASSWORD privately for the first login. Do not commit or share this file."
)
