"""End-to-end test against the live site: sign up, log in, generate, list, download,
share, delete, stats, plus security checks. Prints PASS/FAIL per step.

    .venv/bin/python scripts/smoke_test.py https://qrcloud-xxxx.vercel.app

It creates a throw-away test user (smoke-<random>@example.com) and deletes the QR
codes it creates.
"""

import secrets
import sys

import cv2
import numpy as np
import requests

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
failures = 0


def check(name: str, ok: bool, extra: str = "") -> None:
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}{'  ' + extra if extra and not ok else ''}")


def decode_png(data: bytes) -> str:
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    text, _, _ = cv2.QRCodeDetector().detectAndDecode(image)
    return text


def main() -> None:
    cfg = requests.get(f"{BASE}/api/config", timeout=20).json()
    check("config endpoint returns Supabase URL + public key",
          cfg.get("supabaseUrl", "").startswith("https://") and bool(cfg.get("supabaseKey")))

    email, password = f"smoke-{secrets.token_hex(4)}@example.com", secrets.token_urlsafe(12)
    r = requests.post(f"{BASE}/api/signup", json={"email": email, "password": password}, timeout=20)
    check("sign up", r.status_code == 201, r.text)

    r = requests.post(f"{cfg['supabaseUrl']}/auth/v1/token?grant_type=password",
                      headers={"apikey": cfg["supabaseKey"]},
                      json={"email": email, "password": password}, timeout=20)
    check("log in with Supabase Auth", r.status_code == 200, r.text)
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    samples = {
        "text": ({"text": "Hello from QRCloud"}, "Hello from QRCloud"),
        "url": ({"url": "https://example.com/cloud"}, "https://example.com/cloud"),
        "wifi": ({"ssid": "Lab", "password": "p@ss;word", "security": "WPA"},
                 "WIFI:T:WPA;S:Lab;P:p@ss\\;word;H:false;;"),
        "vcard": ({"first_name": "Asha", "last_name": "Rao", "phone": "+919876543210"}, None),
    }
    ids = []
    for qr_type, (data, expected) in samples.items():
        r = requests.post(f"{BASE}/api/qr", headers=h, timeout=30,
                          json={"type": qr_type, "title": f"smoke {qr_type}", "data": data})
        ok = r.status_code == 201
        check(f"generate {qr_type} QR", ok, r.text)
        if not ok:
            continue
        ids.append(r.json()["qrId"])
        image = requests.get(r.json()["url"], timeout=20)
        check(f"  image stored in cloud storage ({qr_type})", image.status_code == 200)
        if expected:
            decoded = decode_png(image.content)
            check(f"  image scans back to the same content ({qr_type})", decoded == expected,
                  decoded)

    listing = requests.get(f"{BASE}/api/qr?limit=50", headers=h, timeout=20).json()
    check("gallery lists them newest first", [i["qrId"] for i in listing["items"]] == ids[::-1])

    first = ids[0]
    dl = requests.get(f"{BASE}/api/qr/{first}?download=1", headers=h, timeout=20).json()
    check("download link works",
          requests.get(dl["url"], timeout=20).headers.get("content-type") == "image/png")

    share = requests.post(f"{BASE}/api/qr/{first}/share", headers=h, json={"minutes": 10},
                          timeout=20).json()
    check("share link opens without logging in",
          requests.get(share["shareUrl"], timeout=20).status_code == 200)

    stats = requests.get(f"{BASE}/api/stats", headers=h, timeout=20).json()
    check("stats count them", stats["total"] == len(ids) and stats["bytes"] > 0, str(stats))

    # ---- security checks
    check("no token -> 401", requests.get(f"{BASE}/api/qr", timeout=20).status_code == 401)
    check("bad input -> 400", requests.post(f"{BASE}/api/qr", headers=h, timeout=20,
                                            json={"type": "nope"}).status_code == 400)
    public = f"{cfg['supabaseUrl']}/storage/v1/object/public/qr-codes/x/{first}.png"
    check("bucket is private (public URL refused)",
          requests.get(public, timeout=20).status_code >= 400)
    other_email = f"smoke-{secrets.token_hex(4)}@example.com"
    requests.post(f"{BASE}/api/signup", json={"email": other_email, "password": password},
                  timeout=20)
    other = requests.post(f"{cfg['supabaseUrl']}/auth/v1/token?grant_type=password",
                          headers={"apikey": cfg["supabaseKey"]},
                          json={"email": other_email, "password": password}, timeout=20).json()
    oh = {"Authorization": f"Bearer {other['access_token']}"}
    check("another user cannot open my QR code (404)",
          requests.get(f"{BASE}/api/qr/{first}", headers=oh, timeout=20).status_code == 404)

    # ---- clean up
    for qr_id in ids:
        r = requests.delete(f"{BASE}/api/qr/{qr_id}", headers=h, timeout=20)
        check(f"delete {qr_id[:8]}…", r.status_code == 204)
    check("gallery empty after delete",
          requests.get(f"{BASE}/api/qr", headers=h, timeout=20).json()["items"] == [])

    print(f"\n{'ALL PASSED' if failures == 0 else f'{failures} FAILED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
