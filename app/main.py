from contextlib import asynccontextmanager
from pathlib import Path
import uuid

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import ALLOWED_ORIGINS, STUDIO_ADMIN_EMAIL, STUDIO_ADMIN_PASSWORD
from app.database import close_db_pool, db_session, init_db, utcnow_iso
from app.routes_public import router as public_router
from app.routes_studio import router as studio_router
from app.security import hash_secret
from app.supabase_auth import (
    is_supabase_auth_enabled,
    supabase_admin_create_user,
    supabase_admin_find_user_by_email,
)

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


def _seed_env_admin_if_configured() -> None:
    if not (STUDIO_ADMIN_EMAIL and STUDIO_ADMIN_PASSWORD):
        return
    email = STUDIO_ADMIN_EMAIL.strip().lower()
    with db_session() as conn:
        cnt = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if cnt == 0:
            user_id = str(uuid.uuid4())
            pw_hash = hash_secret(STUDIO_ADMIN_PASSWORD)
            if is_supabase_auth_enabled():
                existing_sb = supabase_admin_find_user_by_email(email)
                if existing_sb and existing_sb.get("id"):
                    user_id = existing_sb["id"]
                else:
                    created = supabase_admin_create_user(
                        email=email,
                        password=STUDIO_ADMIN_PASSWORD,
                        display_name="Creator",
                        user_id=user_id,
                        email_confirm=True,
                    )
                    user_id = created.get("id") or user_id
                pw_hash = ""
            conn.execute(
                "INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
                (
                    user_id,
                    email,
                    "Creator",
                    pw_hash,
                    utcnow_iso(),
                ),
            )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    _seed_env_admin_if_configured()
    try:
        yield
    finally:
        close_db_pool()


app = FastAPI(
    title="Personalized Birthday Surprise Creator Platform",
    version="1.0.0",
    lifespan=lifespan,
)

if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(studio_router)
app.include_router(public_router)

if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/api/health")
def health():
    return {"status": "ok"}


def _serve_spa():
    index_file = FRONTEND_DIR / "index.html"
    if not index_file.exists():
        return JSONResponse({"error": "Frontend assets not found."}, status_code=500)
    return FileResponse(str(index_file))


@app.get("/")
def spa_root():
    return _serve_spa()


@app.get("/studio")
@app.get("/studio/{rest:path}")
def spa_studio(rest: str = ""):
    return _serve_spa()


@app.get("/preview/{project_id}")
def spa_preview(project_id: str):
    return _serve_spa()


@app.get("/birthday/{slug}")
def spa_birthday(slug: str):
    return _serve_spa()
