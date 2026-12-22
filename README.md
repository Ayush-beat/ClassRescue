# ClassRescue

**Academic Disruptions. Intelligently Resolved.**

An AI-powered intelligent academic timetable recovery platform built for **AIgnite 2026** (ACES, Department of Computer Engineering, JSPM's Rajarshi Shahu College of Engineering, Pune).

---

## Architecture

- **Frontend (`/frontend`)**: React 18, Vite, Tailwind CSS, Lucide React
  - Linear/Notion-inspired enterprise operations UI (`#172B4D` Navy, `#315EFB` Royal Blue, `#F7F8FA` Canvas, Inter + IBM Plex Mono)
  - 7 functional screens: Overview, Live Timetable (Matrix Grid & List View), AI Rescue Center, Resource Availability, Change History & Versions, Student Notifications, Settings
- **Backend (`/backend`)**: Python, FastAPI, Pydantic, SQLAlchemy, SQLite
  - **AI Layer (`app/gemini_client.py`)**: Google Gemini REST API (`generateContent`) for natural-language disruption extraction (English, Hindi, Marathi), ambiguity detection, student announcements, and grounded schedule queries. Uses backend env var `GEMINI_API_KEY` — never exposed to the browser and never substitutes hardcoded AI responses.
  - **Deterministic Scheduling Engine (`app/scheduler.py`)**: Zero AI dependency. Performs half-open interval-overlap conflict checking across faculty, class, room, laboratory compatibility, explicitly declared free windows, and all previously active disruptions. Generates up to 3 genuinely valid alternatives scored for minimal disruption, plus honest no-solution diagnostics.

---

## Local Setup

### 1. Backend

```bash
cd backend
python -m pip install -r requirements.txt
```

Create `backend/.env` from `backend/.env.example`:

```bash
copy .env.example .env
```

Set your real Gemini API key in `backend/.env`:

```env
GEMINI_API_KEY=your_real_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
```

Start FastAPI:

```bash
python -m uvicorn app.main:app --reload --port 8000
```

API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open: `http://localhost:5173`

---

## Testing

Run the deterministic scheduling engine tests (covers Tests 1, 2, 4, 5, 7, 8, multi-entry simultaneous recovery, and repairing previously modified lectures):

```bash
python -m pytest backend/tests/test_scheduler.py -v
```

---

## REST API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check, Gemini configuration flag, current version |
| `GET` | `/api/dashboard/stats` | Live calculated KPI statistics |
| `GET` | `/api/timetable` / `/api/timetable/current` | Current timetable with search & filters |
| `POST` | `/api/timetable/validate-assignment` | Independent manual conflict validator (Test 8) |
| `GET` | `/api/resources` / `/api/resources/availability` | Faculty, rooms, labs with remaining free windows |
| `POST` | `/api/resources/availability` | Add coordinator-declared free period |
| `DELETE` | `/api/resources/availability/{id}` | Remove declared free period |
| `POST` | `/api/disruptions/analyse` | Gemini extraction + deterministic solver (side-effect free) |
| `POST` | `/api/disruptions/simulate` | What-if simulation without committing |
| `POST` | `/api/disruptions/apply` | Re-validate, commit atomically, snapshot version, create notices |
| `POST` | `/api/disruptions/record-unresolved` | Log infeasible disruption into audit history |
| `GET` | `/api/disruptions/history` | Disruption & change audit log |
| `GET` | `/api/timetable/history` | Version snapshots (`v1`, `v2`, ...) |
| `POST` | `/api/timetable/undo` | Roll back last committed timetable change |
| `POST` | `/api/timetable/restore` | Restore any historical timetable version |
| `POST` | `/api/system/reset` | Reset to initial AIgnite 2026 baseline data |
| `GET` | `/api/notifications` | List generated student announcements |
| `POST` | `/api/notifications/generate` | Generate/regenerate announcements for modified classes |
| `POST` | `/api/query` | Grounded natural-language schedule query via Gemini |

---

## Deployment

### Backend (Render)
1. Push repository to GitHub.
2. Create a new Render Web Service pointing to `backend/` (or use `backend/render.yaml`).
3. Set environment variable `GEMINI_API_KEY` (required), `GEMINI_MODEL=gemini-2.5-flash`, and `CORS_ORIGINS=<your-vercel-url>`.
4. Note: On free ephemeral disks, configure a persistent Render disk or PostgreSQL `DATABASE_URL` for durable storage across restarts.

### Frontend (Vercel)
1. Import repository in Vercel with Root Directory set to `frontend`.
2. Add environment variable `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`.
3. Deploy — `vercel.json` handles SPA routing.

---

## Sample Data Loaded on Startup

| Time | Class | Subject | Faculty | Room |
|---|---|---|---|---|
| 10–11 | SY-A | DSA | Patil | 301 |
| 11–12 | SY-A | DBMS Lab | Kulkarni | Lab 2 |
| 11–12 | SY-B | DSA | Patil | 302 |
| 12–1 | SY-B | Maths | Joshi | 302 |

Explicit free periods: `Joshi` (10–12), `Deshmukh` (11–1), `Kulkarni` (12–1), `Room 303` (10–1), `Lab 1` (12–1).
