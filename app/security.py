import hashlib
from typing import Any, Dict, Optional

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Cookie, HTTPException, Request, status
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from app.config import APP_SECRET_KEY
from app.database import db_session

_ph = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)
_serializer = URLSafeTimedSerializer(APP_SECRET_KEY)

STUDIO_COOKIE_NAME = "bday_studio_session"
GUEST_COOKIE_NAME = "bday_guest_unlocks"
STUDIO_MAX_AGE = 60 * 60 * 24 * 7  # 7 days
GUEST_MAX_AGE = 60 * 60 * 24 * 3   # 3 days


def hash_secret(plain: str) -> str:
    return _ph.hash(plain)


def verify_secret(plain: str, hashed: str) -> bool:
    if not hashed or not plain:
        return False
    try:
        return _ph.verify(hashed, plain)
    except (VerifyMismatchError, InvalidHashError):
        return False


def password_fingerprint(hashed: str) -> str:
    if not hashed:
        return "none"
    return hashlib.sha256(hashed.encode("utf-8")).hexdigest()[:16]


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def sign_studio_session(user_id: str, email: str) -> str:
    return _serializer.dumps({"user_id": user_id, "email": email}, salt="studio-auth")


def verify_studio_session(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token:
        return None
    try:
        data = _serializer.loads(token, salt="studio-auth", max_age=STUDIO_MAX_AGE)
        if isinstance(data, dict) and "user_id" in data:
            return data
    except (BadSignature, SignatureExpired):
        return None
    return None


def get_optional_studio_user(request: Request, conn: Any = None) -> Optional[Dict[str, Any]]:
    token = request.cookies.get(STUDIO_COOKIE_NAME)
    payload = verify_studio_session(token)
    if not payload:
        return None
    if conn is not None:
        row = conn.execute(
            "SELECT id, email, display_name, role, created_at FROM users WHERE id = ?",
            (payload["user_id"],),
        ).fetchone()
    else:
        with db_session() as db_conn:
            row = db_conn.execute(
                "SELECT id, email, display_name, role, created_at FROM users WHERE id = ?",
                (payload["user_id"],),
            ).fetchone()
    if not row:
        return None
    return dict(row)


def require_studio_user(request: Request) -> Dict[str, Any]:
    user = get_optional_studio_user(request)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to access Creator Studio.",
        )
    return user


def decode_guest_unlocks(token: Optional[str]) -> Dict[str, str]:
    if not token:
        return {}
    try:
        data = _serializer.loads(token, salt="guest-unlock", max_age=GUEST_MAX_AGE)
        if isinstance(data, dict):
            return {str(k): str(v) for k, v in data.items()}
    except (BadSignature, SignatureExpired):
        return {}
    return {}


def encode_guest_unlocks(unlocks: Dict[str, str]) -> str:
    return _serializer.dumps(unlocks, salt="guest-unlock")


def is_guest_unlocked(request: Request, project_id: str, expected_fp: str) -> bool:
    if expected_fp == "none":
        return True
    unlocks = decode_guest_unlocks(request.cookies.get(GUEST_COOKIE_NAME))
    return unlocks.get(project_id) == expected_fp
