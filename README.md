# SpeakFlow – 60 Days to Confident English

**SpeakFlow** is a full-stack, AI-powered English communication learning platform designed for beginner and intermediate learners who understand English and want to speak it confidently in daily life, social conversations, and workplace environments.

It supports **English** and **Tamil (தமிழ்)** explanations, a structured **60-day speaking-first curriculum** across 6 progressive levels, **Google OAuth 2.0 + OpenID Connect**, **Neon Serverless PostgreSQL**, interactive **Speaking, Listening, and Writing Labs**, a **patient AI English Tutor**, and real-time **Human Conversation Rooms**.

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Axios, TanStack React Query, Lucide React icons
- **Backend:** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, HTTP-only session + CSRF protection, WebSockets
- **Database:** Neon Serverless PostgreSQL (30+ normalized tables with UUID PKs, UTC timestamps, JSONB activity payloads, and Alembic migrations)
- **Authentication:** Google OAuth 2.0 + OpenID Connect (`openid email profile` scopes only, PKCE S256, signed `state` + `nonce` verification)
- **AI Integration:** Provider-independent backend service supporting `openai`, `openai_compatible`, `gemini`, and `anthropic`, plus optional STT/TTS and acoustic pronunciation providers

---

## Strict 6-Colour Design System

SpeakFlow strictly uses **only** these six approved colours across every page, component, border, shadow, and utility class (enforced via Tailwind v4 `@theme` and `npm run check-colors`):

| Token | Hex | Role |
|---|---|---|
| Obsidian Black | `#0B0F0D` | Main dark backgrounds, hero, footer |
| Dark Pine | `#1F2A1F` | Desktop sidebar, navigation, dark cards |
| Muted Forest Green | `#3E5A3F` | Primary brand identity, headings on light surfaces |
| Sage Green | `#8CA98C` | Secondary accents, borders, progress indicators |
| Warm Sand | `#D9C7A3` | Light page backgrounds, warm cards, dark-surface text |
| Antique Gold | `#B08D57` | Primary CTA buttons, active indicators, XP & badges |

---

## 1. Backend Setup (FastAPI + Neon PostgreSQL)

1. Create and activate the Python virtual environment (already created in `backend/.venv` during setup, or recreate):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

2. Create `backend/.env` from `backend/.env.example`:

```bash
cp .env.example .env
```

3. Fill in required environment variables in `backend/.env`:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string (e.g., `postgresql://user:pass@ep-xxx.aws.neon.tech/speakflow?sslmode=require`). Note: `postgres://` and `postgresql://` URLs are automatically normalized to `postgresql+psycopg://`.
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`: From Google Cloud Console (Authorized redirect URI: `http://localhost:8000/api/v1/auth/google/callback`).
   - `SESSION_SECRET` and `JWT_SECRET`: Strong random secrets.
   - `AI_PROVIDER` (`openai` | `gemini` | `anthropic` | `openai_compatible`) and `AI_API_KEY`: Kept strictly on the backend.
   - `ADMIN_EMAILS`: Comma-separated Google emails allowed to open the Admin Dashboard.

4. Run Alembic database migrations and seed the 60-day curriculum:

```bash
cd backend
.venv/bin/alembic upgrade head
.venv/bin/python -m app.seeds.seeder
```

5. Start the FastAPI server:

```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Interactive Swagger docs are available at `http://localhost:8000/docs`.

---

## 2. Frontend Setup (React + Vite + Tailwind CSS)

1. Create `frontend/.env` from `frontend/.env.example`:

```bash
cd frontend
cp .env.example .env
npm install
```

2. Start the development server:

```bash
npm run dev
```

Open `http://localhost:5173`.

---

## 3. Verification & Automated Tests

### Backend Tests (Pytest)
```bash
cd backend
.venv/bin/pytest -v
```

### Frontend Colour Policy & Production Build
```bash
cd frontend
npm run check-colors
npm run build
```

---

## 4. Production Deployment

Production Dockerfiles and `docker-compose.yml` are included:

1. Configure `backend/.env` with your Neon `DATABASE_URL`, production `GOOGLE_REDIRECT_URI`, `COOKIE_SECURE=true`, HTTPS `FRONTEND_URL`, `CORS_ORIGINS`, and `AI_API_KEY`.
2. Build and launch:

```bash
docker compose up --build -d
```

The backend container runs `alembic upgrade head`, runs the idempotent curriculum seeder, and starts Uvicorn on port `8000`. The frontend Nginx container serves the optimized SPA and proxies `/api/` (including WebSockets for Conversation Rooms) to the backend.
