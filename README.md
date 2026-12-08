# Keepsake Studio — Personalized Birthday Surprise Website Creator

A permanent, reusable birthday website generation platform consisting of:

1. **Birthday Creator Studio** (`/studio` & `/`): Private dashboard with Argon2-authenticated creator access, project search/filtering, a 6-step KoiKoi-inspired Creation Wizard, and an 18-section Advanced Content Editor.
2. **Guest Birthday Experience** (`/birthday/{slug}`): Reusable interactive frontend engine that dynamically loads each project's published snapshot with server-side secret PIN/password verification, protected project-isolated media, interactive cake lighting & cutting, balloon popping, mystery slot machine / gift box surprise, 6-layout photo memory gallery (50+ photos supported), video memories, envelope + live character-by-character letter typing, persistent background music, and final celebration.

## Quick Start (Local)

```powershell
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Then open `http://localhost:8000/studio` in your browser to create your Creator Studio account and start building birthday websites.

## Project Structure

- `app/` — FastAPI application, SQLite database layer, Argon2/HMAC security, project-isolated media storage, Studio API, Public Gate/Experience API.
- `frontend/` — Blush-pink & cream design system, Cake SVG engine, Canvas confetti/particles, Web Audio SFX + persistent music player, Creator Dashboard, 6-Step Wizard, 18-Section Editor, and 10-Screen Guest Experience.
- `supabase/schema.sql` — PostgreSQL + Row Level Security (RLS) schema covering all 12 core entities for cloud Supabase migration.
- `tests/test_platform.py` — End-to-end API, security, media isolation, duplication, and multi-project independence tests.

## Environment Variables (`.env`)

Copy `.env.example` to `.env` for production deployment:

- `APP_SECRET_KEY`: Random secret for signing session & guest unlock cookies.
- `STUDIO_ADMIN_EMAIL` / `STUDIO_ADMIN_PASSWORD`: Optional pre-seeded creator login (otherwise configured on first visit via the Setup UI).
- `PUBLIC_BASE_URL`: Public domain for generated share links (e.g. `https://birthdays.yourdomain.com`).
- `DATABASE_PATH` / `STORAGE_ROOT`: Persistent storage paths (attach a persistent disk on Render/Railway/Fly.io or Docker volume).

## Running Tests

```powershell
pytest -v
```
