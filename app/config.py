import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_PATH = Path(os.getenv("DATABASE_PATH", str(DATA_DIR / "birthday_studio.db")))
if not DATABASE_PATH.is_absolute():
    DATABASE_PATH = BASE_DIR / DATABASE_PATH
DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

STORAGE_ROOT = Path(os.getenv("STORAGE_ROOT", str(BASE_DIR / "storage")))
if not STORAGE_ROOT.is_absolute():
    STORAGE_ROOT = BASE_DIR / STORAGE_ROOT
(STORAGE_ROOT / "birthday-projects").mkdir(parents=True, exist_ok=True)


def _load_or_create_secret_key() -> str:
    env_key = os.getenv("APP_SECRET_KEY", "").strip()
    if env_key and env_key != "change-this-to-a-long-random-secret-key-in-production":
        return env_key
    key_file = DATA_DIR / ".secret_key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    generated = secrets.token_urlsafe(48)
    key_file.write_text(generated, encoding="utf-8")
    return generated


APP_SECRET_KEY = _load_or_create_secret_key()
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
STUDIO_ADMIN_EMAIL = os.getenv("STUDIO_ADMIN_EMAIL", "").strip()
STUDIO_ADMIN_PASSWORD = os.getenv("STUDIO_ADMIN_PASSWORD", "").strip()
ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "").strip().lower() in {"1", "true", "yes"}

# Transactional Email Settings (SMTP or Resend API for Password Recovery)
SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587") or "587")
SMTP_USER = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").strip().lower() in {"1", "true", "yes"}
SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", "false").strip().lower() in {"1", "true", "yes"}
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
EMAIL_FROM = os.getenv("EMAIL_FROM", os.getenv("SMTP_FROM", "")).strip() or SMTP_USER
PASSWORD_RESET_EXPIRE_MINUTES = max(5, int(os.getenv("PASSWORD_RESET_EXPIRE_MINUTES", "30") or "30"))

MAX_PHOTO_BYTES = 15 * 1024 * 1024  # 15 MB per photo
MAX_VIDEO_BYTES = 120 * 1024 * 1024  # 120 MB per video
MAX_AUDIO_BYTES = 25 * 1024 * 1024   # 25 MB per audio track
