# QRCloud — Cloud-Based QR Code Generator

Cloud Computing mini project **#24**: *"Develop a cloud application that generates QR codes
from user-provided information and stores the generated codes in cloud storage."*

**Live site:** https://qrcloud-six.vercel.app

The website is a React app with a light and a dark theme (yellow, black, grey,
white and cream). Everything runs on free cloud plans with no credit card: **Vercel** (website + serverless
API) and **Supabase** (login, file storage, database).

---

## How it works

```mermaid
flowchart LR
    U[Browser] -- "1. log in" --> A[Supabase Auth]
    U -- "2. HTTPS + login token" --> F["Vercel serverless function<br/>(Python + Flask, app.py)"]
    F -- "check token" --> A
    F -- "draw QR (segno)" --> F
    F -- "save image" --> S[(Supabase Storage<br/>private bucket)]
    F -- "save details" --> D[(Supabase Postgres<br/>qr_codes table)]
    U -- "3. view / download<br/>(signed link, expires)" --> S
    C[Vercel Cron, daily] --> F
```

1. The user signs up / logs in. Supabase Auth gives the browser a **login token**.
2. The browser calls our API (`/api/...`) with that token. The API is one Python
   **serverless function**: Vercel starts it only when a request arrives and scales it
   automatically, so nothing runs (or costs money) while idle.
3. The function checks the token, draws the QR code, uploads the image to a **private
   storage bucket**, and saves its details in a **Postgres table**.
4. Images are never public. The API hands out **signed links** that expire (15 minutes for
   viewing, 5 minutes to 7 days for "share" links).
5. A **daily cron job** deletes QR codes older than 90 days.

### Cloud concepts used (for the viva)

| Concept | Where |
|---|---|
| SaaS | The web app: users just open a URL |
| FaaS / serverless | `app.py` runs as a Vercel Function: auto-scaling, scale-to-zero, pay-per-use |
| Object storage | QR images in a Supabase Storage bucket (built on S3-compatible storage) |
| Managed database (DBaaS) | Supabase Postgres, table `qr_codes` |
| Identity as a service | Supabase Auth (sign-up, login, tokens) |
| CDN / edge | Vercel builds `frontend/` and caches the site's files on its global CDN |
| Security | Private bucket + expiring signed URLs, Row Level Security, secret key only on the server, per-user isolation, input validation, 8 KB request limit, quota per user |
| Scheduled jobs | Vercel Cron → `/api/cleanup` |
| Infrastructure as code | `vercel.json` + `supabase/schema.sql` recreate the whole setup |
| Multi-region | Website on a global CDN; function placed in `iad1` next to the database |

### Same design on AWS / Azure / GCP

The first version of this project targeted AWS (kept in `legacy-aws/`). Each part maps
one-to-one:

| QRCloud (now) | AWS | Azure | GCP |
|---|---|---|---|
| Vercel Function | Lambda + API Gateway | Azure Functions | Cloud Functions |
| Supabase Storage | S3 | Blob Storage | Cloud Storage |
| Supabase Postgres | DynamoDB / RDS | Cosmos DB / Azure SQL | Firestore / Cloud SQL |
| Supabase Auth | Cognito | Entra ID B2C | Identity Platform |
| Vercel CDN | CloudFront | Front Door | Cloud CDN |
| Vercel Cron | EventBridge Scheduler | Logic Apps timer | Cloud Scheduler |
| Signed URL | S3 presigned URL | SAS token | Signed URL |

---

## Project files

```
qrcloud/
├── app.py                 # the API: every route, ~250 lines (start here)
├── common/
│   ├── supabase.py        # talks to Supabase Auth, Storage and Database over HTTPS
│   ├── payloads.py        # turns form data into QR text (Wi-Fi, vCard, SMS, ...)
│   ├── validators.py      # checks every input field
│   ├── qr_render.py       # draws the PNG/SVG with segno, warns about low contrast
│   ├── ids.py             # time-sortable IDs (newest-first without extra indexes)
│   ├── config.py          # settings from environment variables
│   └── errors.py          # error types -> HTTP status codes
├── frontend/              # the website: React + Vite + Tailwind, Motion & GSAP animations
│   ├── src/pages/         # Landing, Auth, app/Dashboard, app/Studio, app/Library, app/Account
│   ├── src/sections/      # landing page sections (Hero, Types, HowItWorks, ...)
│   ├── src/components/    # QRMatrix (live QR renderer), buttons, fields, toasts, theme
│   └── src/lib/           # api.js (login + API calls), payloads.js (live preview)
├── supabase/schema.sql    # creates the table and the private bucket
├── scripts/
│   ├── setup_database.py  # runs schema.sql against the cloud database
│   └── smoke_test.py      # 27 end-to-end checks against the live site
├── tests/                 # 126 automated tests (no internet needed)
├── vercel.json            # region, cron job, security headers
├── requirements.txt       # Python packages: flask, requests, segno
└── legacy-aws/            # the earlier AWS (SAM/Lambda) version, for reference
```

## API

All routes need `Authorization: Bearer <login token>` except `config`, `signup` and `health`.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/config` | Supabase URL + public key for the login form |
| POST | `/api/signup` | `{email, password}` → creates an account |
| POST | `/api/qr` | `{type, title, data, options}` → generates and stores a QR code |
| GET | `/api/qr?limit=20&nextToken=…` | my QR codes, newest first |
| GET | `/api/qr/{id}[?download=1]` | one QR code with a fresh view/download link |
| POST | `/api/qr/{id}/share` | `{minutes}` → public link that expires |
| DELETE | `/api/qr/{id}` | deletes the image and its record |
| GET | `/api/stats` | totals by type and storage used |

QR types: `text`, `url`, `wifi`, `email`, `phone`, `sms`, `vcard`.
Options: `size` 128–1024, `ec` L/M/Q/H, `fg`/`bg` colours, `format` png/svg, `border` 0–10.

---

## Common tasks

```bash
cd qrcloud

# Run the tests (offline)
.venv/bin/python -m pytest -q

# Work on the website (opens http://localhost:5173, uses the live API)
cd frontend && npm install && npm run dev

# Deploy: just push to GitHub. Vercel builds the React site and the API.
git push

# Check the live site end to end
.venv/bin/python scripts/smoke_test.py https://qrcloud-six.vercel.app

# See the live server logs
vercel logs --environment production

# Get the cloud keys onto this computer (writes .env.local, never commit it)
vercel env pull
```

To see the stored images and rows: open the Vercel dashboard → **Storage** → `qrcloud-db`
→ *Open in Supabase* → **Storage** (bucket `qr-codes`) and **Table Editor** (`qr_codes`).

### Free-plan notes

- Supabase pauses a free project after **7 days with no activity**. Open the site or the
  Supabase dashboard before a demo; resuming takes a minute.
- Free limits are far above what a demo needs: 1 GB storage, 500 MB database,
  50,000 monthly users, and Vercel's Hobby limits for functions and bandwidth.
