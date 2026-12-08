from contextlib import asynccontextmanager
from pathlib import Path
import uuid

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import ALLOWED_ORIGINS, STUDIO_ADMIN_EMAIL, STUDIO_ADMIN_PASSWORD
from app.database import db_session, init_db, utcnow_iso
from app.routes_public import router as public_router
from app.routes_studio import router as studio_router
from app.security import hash_secret

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


def _seed_env_admin_if_configured() -> None:
    if not (STUDIO_ADMIN_EMAIL and STUDIO_ADMIN_PASSWORD):
        return
    with db_session() as conn:
        cnt = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if cnt == 0:
            conn.execute(
                "INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
                (
                    str(uuid.uuid4()),
                    STUDIO_ADMIN_EMAIL.lower(),
                    "Creator",
                    hash_secret(STUDIO_ADMIN_PASSWORD),
                    utcnow_iso(),
                ),
            )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    _seed_env_admin_if_configured()
    yield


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
