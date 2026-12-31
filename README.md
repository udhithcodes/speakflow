# SpeakFlow – 60 Days to Confident English

**SpeakFlow** is a full-stack English communication learning platform designed for beginner and intermediate learners who understand English and want to speak it confidently in daily life, social conversations, and workplace environments.

It supports **English** and **Tamil (தமிழ்)** explanations, a structured **60-day speaking-first curriculum** across 6 progressive levels, **Google OAuth 2.0 + OpenID Connect**, **Neon Serverless PostgreSQL**, interactive **Speaking, Listening, and Writing Labs**, and real-time **Human Conversation Rooms**.

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Axios, TanStack React Query, Lucide React icons
- **Backend:** Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, HTTP-only session + CSRF protection, WebSockets
- **Database:** Neon Serverless PostgreSQL (30+ normalized tables with UUID PKs, UTC timestamps, JSONB activity payloads, and Alembic migrations)
- **Authentication:** Google OAuth 2.0 + OpenID Connect (`openid email profile` scopes only, PKCE S256, signed `state` + `nonce` verification)

---

## Strict 5-Colour Design System

SpeakFlow strictly uses **only** these five approved colours across every page, component, border, shadow, and utility class (enforced via Tailwind v4 `@theme` and `npm run check-colors`):

| Token | Hex | Role |
|---|---|---|
| Dark Espresso | `#4A3028` | Brand identity, headings, sidebar, header, footer |
| Dusty Mocha | `#967060` | Subtle borders, secondary navigation accents, secondary buttons |
| Sky Blue | `#A9D8FF` | Highlights, progress indicators, selected states, badges |
| Ice White | `#F3FAFF` | Main page backgrounds, cards, forms, text on Dark Espresso |
| Steel Blue | `#426B8F` | Primary CTA buttons, interactive links, secondary headings, active nav |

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

### BugDrop Feedback & Bug-Reporting Integration (`@bugdrop-js/react`)

SpeakFlow includes an integrated Shadow DOM-isolated **BugDrop** feedback button, screenshot annotation editor, and `BugDropErrorBoundary` ([BugDropIntegration.tsx](frontend/src/components/BugDropIntegration.tsx)). Reports go straight to your GitHub repository as Issues without putting any GitHub tokens on the client.

To activate it:
1. Open **[bugdrop-dashboard.vercel.app](https://bugdrop-dashboard.vercel.app)** and sign in with GitHub.
2. Install the **BugDrop1** GitHub App on your repository (`udhithcodes/speakflow`) and click **+ New Project**.
3. Copy your `projectKey` into `frontend/.env` (and your Vercel Frontend Environment Variables):
   ```env
   VITE_BUGDROP_ENDPOINT=https://bugdrop-server.vercel.app
   VITE_BUGDROP_PROJECT_KEY=your-registered-project-key
   ```
4. Add `http://localhost:5173` and your production Vercel URLs to the project's **Allowed Origins** in the BugDrop Dashboard.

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

1. Configure `backend/.env` with your Neon `DATABASE_URL`, production `GOOGLE_REDIRECT_URI`, `COOKIE_SECURE=true`, HTTPS `FRONTEND_URL`, and `CORS_ORIGINS`.
2. Build and launch:

```bash
docker compose up --build -d
```

The backend container runs `alembic upgrade head`, runs the idempotent curriculum seeder, and starts Uvicorn on port `8000`. The frontend Nginx container serves the optimized SPA and proxies `/api/` (including WebSockets for Conversation Rooms) to the backend.
