import json
from typing import Any, Dict

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, RedirectResponse

from app.config import ALLOWED_ORIGINS, COOKIE_SECURE
from app.database import db_session, parse_json_col
from app.models import UnlockRequest
from app.project_service import assemble_project, build_public_experience_payload
from app.security import (
    GUEST_COOKIE_NAME,
    GUEST_MAX_AGE,
    decode_guest_unlocks,
    encode_guest_unlocks,
    get_optional_studio_user,
    is_guest_unlocked,
    password_fingerprint,
    verify_secret,
)
from app.storage import (
    create_signed_media_url,
    is_supabase_storage_enabled,
    resolve_media_file,
)

router = APIRouter(tags=["public"])


def _load_published_project(conn, slug: str):
    row = conn.execute(
        "SELECT * FROM birthday_projects WHERE slug = ? AND status = 'published'",
        (slug,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="This birthday surprise could not be found or is not published yet.")
    return row


@router.get("/api/public/projects/{slug}/gate")
def get_public_gate(slug: str, request: Request):
    """Returns ONLY non-sensitive Secret Entry screen metadata. Never leaks wishes, photos, videos, or letter."""
    with db_session() as conn:
        row = _load_published_project(conn, slug)
        settings_row = conn.execute(
            "SELECT theme_config, intro_config, section_order FROM project_settings WHERE project_id = ?",
            (row["id"],),
        ).fetchone()

    fp = password_fingerprint(row["password_hash"]) if row["password_mode"] != "none" else "none"
    unlocked = is_guest_unlocked(request, row["id"], fp)
    theme = parse_json_col(settings_row["theme_config"], {}) if settings_row else {}
    intro = parse_json_col(settings_row["intro_config"], {}) if settings_row else {}
    sections = parse_json_col(settings_row["section_order"], []) if settings_row else []
    secret_entry_enabled = True
    for sec in sections:
        if sec.get("key") == "secret_entry":
            secret_entry_enabled = bool(sec.get("enabled", True))
            break

    return {
        "project_id": row["id"],
        "slug": row["slug"],
        "requires_password": row["password_mode"] != "none" and bool(row["password_hash"]),
        "password_mode": row["password_mode"],
        "password_hint": row["password_hint"],
        "secret_entry_enabled": secret_entry_enabled,
        "unlocked": unlocked,
        "gate_heading": intro.get("gate_heading", "A little surprise is waiting for you!"),
        "gate_subtitle": intro.get("gate_subtitle", "Enter your secret code to step inside."),
        "theme_config": theme,
    }


@router.post("/api/public/projects/{slug}/unlock")
def unlock_public_project(slug: str, payload: UnlockRequest, request: Request, response: Response):
    with db_session() as conn:
        row = _load_published_project(conn, slug)

    if row["password_mode"] == "none" or not row["password_hash"]:
        return {"unlocked": True}

    if not verify_secret(payload.code.strip(), row["password_hash"]):
        raise HTTPException(status_code=403, detail="That secret code doesn't quite match. Try again!")

    unlocks = decode_guest_unlocks(request.cookies.get(GUEST_COOKIE_NAME))
    unlocks[row["id"]] = password_fingerprint(row["password_hash"])
    token = encode_guest_unlocks(unlocks)
    response.set_cookie(
        key=GUEST_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="none" if (COOKIE_SECURE and ALLOWED_ORIGINS) else "lax",
        max_age=GUEST_MAX_AGE,
    )
    return {"unlocked": True}


@router.get("/api/public/projects/{slug}/experience")
def get_public_experience(slug: str, request: Request):
    with db_session() as conn:
        row = _load_published_project(conn, slug)
        fp = password_fingerprint(row["password_hash"]) if row["password_mode"] != "none" else "none"
        if not is_guest_unlocked(request, row["id"], fp):
            raise HTTPException(status_code=403, detail="Unlock required to view this birthday experience.")

        if row["published_snapshot"]:
            experience = parse_json_col(row["published_snapshot"], {})
        else:
            assembled = assemble_project(conn, row["id"])
            assert assembled is not None
            experience = build_public_experience_payload(assembled)

    return {
        "preview": False,
        "experience": experience,
    }


@router.get("/media/{project_id}/{kind}/{filename}")
def serve_project_media(project_id: str, kind: str, filename: str, request: Request):
    """Protected project-isolated media serving.

    Allows access only to:
    1) Authenticated Creator Studio owner of the project (for editing & preview), OR
    2) Valid guest who has unlocked the published project (or if project has no password).
    """
    with db_session() as conn:
        row = conn.execute(
            "SELECT id, owner_id, status, password_mode, password_hash FROM birthday_projects WHERE id = ?",
            (project_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Media not found.")

    studio_user = get_optional_studio_user(request)
    is_owner = studio_user is not None and (
        studio_user.get("role") == "admin" or studio_user["id"] == row["owner_id"]
    )

    if not is_owner:
        if row["status"] != "published":
            raise HTTPException(status_code=403, detail="Access denied.")
        fp = password_fingerprint(row["password_hash"]) if row["password_mode"] != "none" else "none"
        if not is_guest_unlocked(request, row["id"], fp):
            raise HTTPException(status_code=403, detail="Unlock required to view private birthday media.")

    if is_supabase_storage_enabled():
        signed_url = create_signed_media_url(project_id, kind, filename)
        return RedirectResponse(
            url=signed_url,
            status_code=307,
            headers={"Cache-Control": "private, no-store"},
        )

    file_path = resolve_media_file(project_id, kind, filename)
    return FileResponse(path=str(file_path))
