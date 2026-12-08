from datetime import datetime, timedelta, timezone
import json
import secrets
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status

from app.config import ALLOWED_ORIGINS, COOKIE_SECURE, PASSWORD_RESET_EXPIRE_MINUTES, PUBLIC_BASE_URL
from app.database import create_default_project_children, db_session, utcnow_iso
from app.email_service import (
    EmailDeliveryError,
    EmailNotConfiguredError,
    get_email_provider_status,
    send_password_reset_email,
)
from app.defaults import (
    BALLOON_IDEA_SUGGESTIONS,
    DEFAULT_ANIMATION_CONFIG,
    DEFAULT_CAKE_CATALOG,
    DEFAULT_FINAL_CONFIG,
    DEFAULT_INTRO_CONFIG,
    DEFAULT_SECTION_ORDER,
    DEFAULT_SONG_SLIDE_CONFIG,
    DEFAULT_THEME_CONFIG,
    LETTER_IDEA_SUGGESTIONS,
    RELATIONSHIP_OPTIONS,
)
from app.models import (
    AccessPasswordPatch,
    AuthLoginRequest,
    AuthSetupRequest,
    AuthSignupRequest,
    BalloonsPatch,
    CakesPatch,
    ForgotPasswordRequest,
    LetterPatch,
    MusicTrackPatch,
    PhotoMetaPatch,
    ProjectCorePatch,
    ProjectCreateRequest,
    ReorderRequest,
    ResetPasswordRequest,
    SettingsPatch,
    SfxTrackPatch,
    SongSlidePatch,
    SurprisePatch,
    VideoMetaPatch,
    WishesPatch,
)
from app.project_service import (
    assemble_project,
    build_public_experience_payload,
    duplicate_project_record,
    generate_unique_slug,
    validate_for_publish,
)
from app.security import (
    STUDIO_COOKIE_NAME,
    STUDIO_MAX_AGE,
    get_optional_studio_user,
    hash_reset_token,
    hash_secret,
    require_studio_user,
    sign_studio_session,
    verify_secret,
)
from app.storage import (
    delete_project_media,
    delete_relative_media,
    ensure_project_media_dirs,
    save_project_audio,
    save_project_image,
    save_project_video,
)

router = APIRouter(prefix="/api", tags=["studio"])


def _get_owned_project_row(conn, project_id: str, user_id: str):
    actor = conn.execute("SELECT role FROM users WHERE id = ?", (user_id,)).fetchone()
    if actor and actor["role"] == "admin":
        row = conn.execute("SELECT * FROM birthday_projects WHERE id = ?", (project_id,)).fetchone()
    else:
        row = conn.execute(
            "SELECT * FROM birthday_projects WHERE id = ? AND owner_id = ?",
            (project_id, user_id),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Birthday project not found.")
    return row


def _touch_project(conn, project_id: str) -> str:
    now = utcnow_iso()
    conn.execute("UPDATE birthday_projects SET updated_at = ? WHERE id = ?", (now, project_id))
    return now


# ---------------------------------------------------------------------------
# Auth & Studio Metadata
# ---------------------------------------------------------------------------

def _set_studio_cookie(response: Response, user_id: str, email: str) -> None:
    token = sign_studio_session(user_id, email)
    response.set_cookie(
        key=STUDIO_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="none" if (COOKIE_SECURE and ALLOWED_ORIGINS) else "lax",
        max_age=STUDIO_MAX_AGE,
    )


def _user_payload(row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"],
        "role": row["role"] if "role" in row.keys() and row["role"] else "manager",
        "created_at": row["created_at"],
    }


def _mask_email(email: str) -> str:
    if "@" not in email:
        return email
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


@router.get("/auth/status")
def auth_status(request: Request):
    with db_session() as conn:
        user_count = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
    current_user = get_optional_studio_user(request)
    email_status = get_email_provider_status()
    return {
        "needs_setup": user_count == 0,
        "authenticated": current_user is not None,
        "user": current_user,
        "email_configured": email_status["configured"],
        "email_provider": email_status["provider"],
        "missing_email_vars": email_status["missing_vars"],
    }


@router.post("/auth/setup")
def auth_setup(payload: AuthSetupRequest, response: Response):
    with db_session() as conn:
        existing = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if existing > 0:
            raise HTTPException(status_code=400, detail="Creator account already exists. Please sign in.")
        user_id = str(uuid.uuid4())
        email = payload.email.strip().lower()
        name = payload.display_name.strip()
        now = utcnow_iso()
        conn.execute(
            "INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
            (user_id, email, name, hash_secret(payload.password), now),
        )
    _set_studio_cookie(response, user_id, email)
    return {
        "user": {"id": user_id, "email": email, "display_name": name, "role": "admin", "created_at": now}
    }


@router.post("/auth/signup", status_code=status.HTTP_201_CREATED)
def auth_signup(payload: AuthSignupRequest, response: Response):
    email = payload.email.strip().lower()
    name = payload.display_name.strip()
    if "@" not in email or "." not in email.split("@", 1)[1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if not name:
        raise HTTPException(status_code=400, detail="Please enter your full name.")
    if payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Password and confirm password do not match.")

    with db_session() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        user_id = str(uuid.uuid4())
        now = utcnow_iso()
        # Public registration always assigns 'manager' role — never 'admin'.
        conn.execute(
            "INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'manager', ?)",
            (user_id, email, name, hash_secret(payload.password), now),
        )
    _set_studio_cookie(response, user_id, email)
    return {
        "user": {"id": user_id, "email": email, "display_name": name, "role": "manager", "created_at": now}
    }


@router.post("/auth/login")
def auth_login(payload: AuthLoginRequest, response: Response):
    email = payload.email.strip().lower()
    with db_session() as conn:
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user or not verify_secret(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    _set_studio_cookie(response, user["id"], user["email"])
    return {"user": _user_payload(user)}


@router.post("/auth/forgot-password")
def auth_forgot_password(payload: ForgotPasswordRequest, request: Request):
    email_status = get_email_provider_status()
    if not email_status["configured"]:
        missing_str = ", ".join(email_status["missing_vars"])
        raise HTTPException(
            status_code=503,
            detail=(
                f"Password reset email is not configured yet. Missing environment variables: {missing_str} "
                "(or set RESEND_API_KEY and EMAIL_FROM)."
            ),
        )

    email = payload.email.strip().lower()
    with db_session() as conn:
        user = conn.execute("SELECT id, email, display_name FROM users WHERE email = ?", (email,)).fetchone()
        if not user:
            return {
                "ok": True,
                "message": "If an account exists for that email, a password reset link has been sent.",
            }

        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        expires_iso = (now_dt + timedelta(minutes=PASSWORD_RESET_EXPIRE_MINUTES)).isoformat()
        raw_token = secrets.token_urlsafe(32)
        token_id = str(uuid.uuid4())
        token_digest = hash_reset_token(raw_token)

        conn.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            (now_iso, user["id"]),
        )
        conn.execute(
            """
            INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
            VALUES (?, ?, ?, ?, NULL, ?)
            """,
            (token_id, user["id"], token_digest, expires_iso, now_iso),
        )

    base_url = PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
    reset_url = f"{base_url}/studio/reset-password?token={raw_token}"

    try:
        send_password_reset_email(
            to_email=user["email"],
            display_name=user["display_name"],
            reset_url=reset_url,
            expires_minutes=PASSWORD_RESET_EXPIRE_MINUTES,
        )
    except EmailNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except EmailDeliveryError as exc:
        with db_session() as conn:
            conn.execute("DELETE FROM password_reset_tokens WHERE id = ?", (token_id,))
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "ok": True,
        "message": "If an account exists for that email, a password reset link has been sent.",
    }


@router.get("/auth/reset-password/verify")
def auth_verify_reset_token(token: str = Query(..., min_length=10, max_length=500)):
    token_digest = hash_reset_token(token.strip())
    now_iso = utcnow_iso()
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT prt.id, prt.expires_at, prt.used_at, u.email
            FROM password_reset_tokens prt
            JOIN users u ON u.id = prt.user_id
            WHERE prt.token_hash = ?
            """,
            (token_digest,),
        ).fetchone()
    if not row or row["used_at"] is not None or row["expires_at"] <= now_iso:
        return {"valid": False, "detail": "This password reset link is invalid or has expired."}
    return {"valid": True, "email_hint": _mask_email(row["email"])}


@router.post("/auth/reset-password")
def auth_reset_password(payload: ResetPasswordRequest, response: Response):
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="New password and confirm password do not match.")

    token_digest = hash_reset_token(payload.token.strip())
    now_iso = utcnow_iso()
    with db_session() as conn:
        row = conn.execute(
            """
            SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at
            FROM password_reset_tokens prt
            WHERE prt.token_hash = ?
            """,
            (token_digest,),
        ).fetchone()
        if not row or row["used_at"] is not None or row["expires_at"] <= now_iso:
            raise HTTPException(
                status_code=400,
                detail="This password reset link is invalid or has expired. Please request a new one.",
            )

        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_secret(payload.new_password), row["user_id"]),
        )
        conn.execute(
            "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            (now_iso, row["user_id"]),
        )
        user = conn.execute(
            "SELECT id, email, display_name, role, created_at FROM users WHERE id = ?",
            (row["user_id"],),
        ).fetchone()

    _set_studio_cookie(response, user["id"], user["email"])
    return {"ok": True, "user": _user_payload(user)}


@router.post("/auth/logout")
def auth_logout(response: Response):
    response.delete_cookie(STUDIO_COOKIE_NAME)
    return {"ok": True}


@router.get("/studio/catalog")
def get_studio_catalog(user: Dict[str, Any] = Depends(require_studio_user)):
    return {
        "cakes": DEFAULT_CAKE_CATALOG,
        "relationship_options": RELATIONSHIP_OPTIONS,
        "balloon_suggestions": BALLOON_IDEA_SUGGESTIONS,
        "letter_suggestions": LETTER_IDEA_SUGGESTIONS,
        "default_section_order": DEFAULT_SECTION_ORDER,
        "default_theme": DEFAULT_THEME_CONFIG,
        "default_animations": DEFAULT_ANIMATION_CONFIG,
    }


# ---------------------------------------------------------------------------
# Projects Dashboard CRUD
# ---------------------------------------------------------------------------

@router.get("/projects")
def list_projects(
    q: str = Query(default="", max_length=100),
    status_filter: str = Query(default="all", alias="status"),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        if user.get("role") == "admin":
            rows = conn.execute(
                """
                SELECT p.id, p.slug, p.status, p.recipient_name, p.recipient_nickname,
                       p.greeting_name, p.creator_name, p.relationship_category, p.relationship_label,
                       p.birthday_date, p.age, p.thumbnail_url, p.password_mode, p.password_hash,
                       p.published_at, p.created_at, p.updated_at,
                       (SELECT COUNT(*) FROM gallery_photos gp WHERE gp.project_id = p.id) AS photo_count,
                       (SELECT COUNT(*) FROM balloon_messages bm WHERE bm.project_id = p.id) AS balloon_count
                FROM birthday_projects p
                ORDER BY p.updated_at DESC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT p.id, p.slug, p.status, p.recipient_name, p.recipient_nickname,
                       p.greeting_name, p.creator_name, p.relationship_category, p.relationship_label,
                       p.birthday_date, p.age, p.thumbnail_url, p.password_mode, p.password_hash,
                       p.published_at, p.created_at, p.updated_at,
                       (SELECT COUNT(*) FROM gallery_photos gp WHERE gp.project_id = p.id) AS photo_count,
                       (SELECT COUNT(*) FROM balloon_messages bm WHERE bm.project_id = p.id) AS balloon_count
                FROM birthday_projects p
                WHERE p.owner_id = ?
                ORDER BY p.updated_at DESC
                """,
                (user["id"],),
            ).fetchall()

        items = []
        search_q = q.strip().lower()
        for r in rows:
            if status_filter != "all" and r["status"] != status_filter:
                continue
            if search_q:
                haystack = f"{r['recipient_name']} {r['recipient_nickname']} {r['slug']} {r['relationship_label']}".lower()
                if search_q not in haystack:
                    continue
            thumb = r["thumbnail_url"]
            if not thumb:
                first_photo = conn.execute(
                    "SELECT thumbnail_url FROM gallery_photos WHERE project_id = ? ORDER BY sort_order, created_at LIMIT 1",
                    (r["id"],),
                ).fetchone()
                if first_photo:
                    thumb = first_photo["thumbnail_url"]
            items.append(
                {
                    "id": r["id"],
                    "slug": r["slug"],
                    "status": r["status"],
                    "recipient_name": r["recipient_name"] or "Untitled Surprise",
                    "recipient_nickname": r["recipient_nickname"],
                    "greeting_name": r["greeting_name"],
                    "creator_name": r["creator_name"],
                    "relationship_category": r["relationship_category"],
                    "relationship_label": r["relationship_label"],
                    "birthday_date": r["birthday_date"],
                    "age": r["age"],
                    "thumbnail_url": thumb,
                    "has_password": bool(r["password_hash"]) and r["password_mode"] != "none",
                    "photo_count": r["photo_count"],
                    "balloon_count": r["balloon_count"],
                    "published_at": r["published_at"],
                    "created_at": r["created_at"],
                    "updated_at": r["updated_at"],
                }
            )
    return {"projects": items}


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreateRequest,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    project_id = str(uuid.uuid4())
    now = utcnow_iso()
    ensure_project_media_dirs(project_id)

    with db_session() as conn:
        slug_seed = payload.slug or payload.recipient_name or f"surprise-{project_id[:6]}"
        slug = generate_unique_slug(conn, slug_seed)
        conn.execute(
            """
            INSERT INTO birthday_projects (
                id, owner_id, slug, status, recipient_name, recipient_nickname,
                greeting_name, creator_name, relationship_category, relationship_label,
                birthday_date, age, thumbnail_url, password_mode, password_hint,
                password_hash, created_at, updated_at
            ) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, '', 'none', '', '', ?, ?)
            """,
            (
                project_id,
                user["id"],
                slug,
                payload.recipient_name.strip(),
                payload.recipient_nickname.strip(),
                payload.greeting_name.strip(),
                payload.creator_name.strip() or user["display_name"],
                payload.relationship_category,
                payload.relationship_label.strip() or "Best friend",
                payload.birthday_date.strip(),
                payload.age,
                now,
                now,
            ),
        )
        create_default_project_children(
            conn,
            project_id,
            recipient_name=payload.recipient_name.strip(),
            creator_name=payload.creator_name.strip() or user["display_name"],
        )
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.get("/projects/{project_id}")
def get_project(project_id: str, user: Dict[str, Any] = Depends(require_studio_user)):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.get("/projects/{project_id}/preview")
def preview_project(project_id: str, user: Dict[str, Any] = Depends(require_studio_user)):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        project = assemble_project(conn, project_id)
    assert project is not None
    return {
        "preview": True,
        "status": project["status"],
        "has_password": project["has_password"],
        "password_mode": project["password_mode"],
        "password_hint": project["password_hint"],
        "experience": build_public_experience_payload(project),
    }


@router.patch("/projects/{project_id}")
def patch_project_core(
    project_id: str,
    payload: ProjectCorePatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        existing = _get_owned_project_row(conn, project_id, user["id"])
        updates: Dict[str, Any] = {}
        data = payload.model_dump(exclude_unset=True)

        for field in (
            "recipient_name",
            "recipient_nickname",
            "greeting_name",
            "creator_name",
            "relationship_category",
            "relationship_label",
            "birthday_date",
            "status",
            "thumbnail_url",
        ):
            if field in data and data[field] is not None:
                updates[field] = data[field].strip() if isinstance(data[field], str) else data[field]

        if data.get("clear_age"):
            updates["age"] = None
        elif "age" in data:
            updates["age"] = data["age"]

        if "slug" in data and data["slug"]:
            updates["slug"] = generate_unique_slug(conn, data["slug"], exclude_project_id=project_id)
        elif (
            "recipient_name" in updates
            and existing["slug"].startswith("surprise-")
            and updates["recipient_name"]
        ):
            updates["slug"] = generate_unique_slug(
                conn, updates["recipient_name"], exclude_project_id=project_id
            )

        updates["updated_at"] = utcnow_iso()
        set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
        conn.execute(
            f"UPDATE birthday_projects SET {set_clause} WHERE id = ?",
            (*updates.values(), project_id),
        )
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.post("/projects/{project_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_project(project_id: str, user: Dict[str, Any] = Depends(require_studio_user)):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        duplicated = duplicate_project_record(conn, project_id, user["id"])
    return {"project": duplicated}


@router.delete("/projects/{project_id}")
def delete_project(project_id: str, user: Dict[str, Any] = Depends(require_studio_user)):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        conn.execute("DELETE FROM birthday_projects WHERE id = ? AND owner_id = ?", (project_id, user["id"]))
    delete_project_media(project_id)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Section-Specific Configuration Endpoints
# ---------------------------------------------------------------------------

@router.put("/projects/{project_id}/password")
def update_project_password(
    project_id: str,
    payload: AccessPasswordPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        existing = _get_owned_project_row(conn, project_id, user["id"])
        new_hash = existing["password_hash"]
        if payload.password_mode == "none":
            new_hash = ""
        elif payload.password_value is not None and payload.password_value.strip() != "":
            val = payload.password_value.strip()
            if payload.password_mode == "pin" and not val.isdigit():
                raise HTTPException(status_code=400, detail="Numeric PIN must contain digits only.")
            new_hash = hash_secret(val)
        elif not existing["password_hash"]:
            raise HTTPException(status_code=400, detail="Please enter a password or PIN value.")

        conn.execute(
            "UPDATE birthday_projects SET password_mode = ?, password_hint = ?, password_hash = ?, updated_at = ? WHERE id = ?",
            (payload.password_mode, payload.password_hint.strip(), new_hash, utcnow_iso(), project_id),
        )
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/wishes")
def update_wishes(
    project_id: str,
    payload: WishesPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        conn.execute("DELETE FROM birthday_wishes WHERE project_id = ?", (project_id,))
        for idx, item in enumerate(payload.wishes):
            conn.execute(
                """
                INSERT INTO birthday_wishes (id, project_id, heading, subtitle, body, image_url, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item.id or str(uuid.uuid4()),
                    project_id,
                    item.heading.strip(),
                    item.subtitle.strip(),
                    item.body.strip(),
                    item.image_url.strip(),
                    idx,
                ),
            )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/cakes")
def update_cakes(
    project_id: str,
    payload: CakesPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        if payload.cakes is not None:
            if not payload.cakes:
                raise HTTPException(status_code=400, detail="At least one cake option is required.")
            conn.execute("DELETE FROM cake_options WHERE project_id = ?", (project_id,))
            for idx, cake in enumerate(payload.cakes):
                is_sel = (
                    cake.cake_key == payload.selected_cake_key
                    if payload.selected_cake_key
                    else cake.is_selected
                )
                conn.execute(
                    """
                    INSERT INTO cake_options (
                        id, project_id, cake_key, name, description, style_preset,
                        custom_image_url, is_selected, allow_recipient_choice, sort_order
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cake.id or str(uuid.uuid4()),
                        project_id,
                        cake.cake_key.strip(),
                        cake.name.strip(),
                        cake.description.strip(),
                        cake.style_preset.strip(),
                        cake.custom_image_url.strip(),
                        1 if is_sel else 0,
                        1 if payload.allow_recipient_choice else 0,
                        idx,
                    ),
                )
        else:
            conn.execute(
                "UPDATE cake_options SET allow_recipient_choice = ? WHERE project_id = ?",
                (1 if payload.allow_recipient_choice else 0, project_id),
            )
            if payload.selected_cake_key:
                conn.execute("UPDATE cake_options SET is_selected = 0 WHERE project_id = ?", (project_id,))
                conn.execute(
                    "UPDATE cake_options SET is_selected = 1 WHERE project_id = ? AND cake_key = ?",
                    (project_id, payload.selected_cake_key),
                )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.post("/projects/{project_id}/cakes/upload")
async def upload_custom_cake(
    project_id: str,
    file: UploadFile = File(...),
    name: str = Form(default="Custom Birthday Cake"),
    description: str = Form(default="A special custom-designed birthday cake."),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
    saved = await save_project_image(project_id, file, kind="cakes")
    cake_id = str(uuid.uuid4())
    cake_key = f"custom-{cake_id[:8]}"
    with db_session() as conn:
        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), -1) AS m FROM cake_options WHERE project_id = ?",
            (project_id,),
        ).fetchone()["m"]
        allow_choice_row = conn.execute(
            "SELECT allow_recipient_choice FROM cake_options WHERE project_id = ? LIMIT 1",
            (project_id,),
        ).fetchone()
        allow_choice = allow_choice_row["allow_recipient_choice"] if allow_choice_row else 1
        conn.execute("UPDATE cake_options SET is_selected = 0 WHERE project_id = ?", (project_id,))
        conn.execute(
            """
            INSERT INTO cake_options (
                id, project_id, cake_key, name, description, style_preset,
                custom_image_url, is_selected, allow_recipient_choice, sort_order
            ) VALUES (?, ?, ?, ?, ?, 'custom', ?, 1, ?, ?)
            """,
            (cake_id, project_id, cake_key, name.strip() or "Custom Cake", description.strip(), saved["public_url"], allow_choice, max_order + 1),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/balloons")
def update_balloons(
    project_id: str,
    payload: BalloonsPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        conn.execute("DELETE FROM balloon_messages WHERE project_id = ?", (project_id,))
        for idx, b in enumerate(payload.balloons):
            conn.execute(
                """
                INSERT INTO balloon_messages (id, project_id, color, emoji, message, sort_order)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (b.id or str(uuid.uuid4()), project_id, b.color.strip(), b.emoji.strip(), b.message.strip(), idx),
            )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/surprise")
def update_surprise(
    project_id: str,
    payload: SurprisePatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        conn.execute(
            """
            INSERT INTO surprise_content (
                project_id, style, title, subtitle, reveal_heading, reveal_message, reveal_image_url, slot_symbols
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                style = excluded.style,
                title = excluded.title,
                subtitle = excluded.subtitle,
                reveal_heading = excluded.reveal_heading,
                reveal_message = excluded.reveal_message,
                reveal_image_url = excluded.reveal_image_url,
                slot_symbols = excluded.slot_symbols
            """,
            (
                project_id,
                payload.style,
                payload.title.strip(),
                payload.subtitle.strip(),
                payload.reveal_heading.strip(),
                payload.reveal_message.strip(),
                payload.reveal_image_url.strip(),
                json.dumps(payload.slot_symbols or ["🎂", "✨", "🎁", "🎈", "💛", "🌟"]),
            ),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/letter")
def update_letter(
    project_id: str,
    payload: LetterPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        conn.execute(
            """
            INSERT INTO letters (
                project_id, heading, opening_line, body, closing_line, signature, letter_date, typing_speed
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                heading = excluded.heading,
                opening_line = excluded.opening_line,
                body = excluded.body,
                closing_line = excluded.closing_line,
                signature = excluded.signature,
                letter_date = excluded.letter_date,
                typing_speed = excluded.typing_speed
            """,
            (
                project_id,
                payload.heading.strip(),
                payload.opening_line.strip(),
                payload.body,
                payload.closing_line.strip(),
                payload.signature.strip(),
                payload.letter_date.strip(),
                payload.typing_speed,
            ),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.put("/projects/{project_id}/settings")
def update_settings(
    project_id: str,
    payload: SettingsPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT * FROM project_settings WHERE project_id = ?", (project_id,)
        ).fetchone()
        theme = {**DEFAULT_THEME_CONFIG, **(json.loads(existing["theme_config"]) if existing else {})}
        anim = {**DEFAULT_ANIMATION_CONFIG, **(json.loads(existing["animation_config"]) if existing else {})}
        order = json.loads(existing["section_order"]) if existing else list(DEFAULT_SECTION_ORDER)
        intro = {**DEFAULT_INTRO_CONFIG, **(json.loads(existing["intro_config"]) if existing else {})}
        final = {**DEFAULT_FINAL_CONFIG, **(json.loads(existing["final_config"]) if existing else {})}
        song_slide = {
            **DEFAULT_SONG_SLIDE_CONFIG,
            **(
                json.loads(existing["song_slide_config"])
                if existing and "song_slide_config" in existing.keys() and existing["song_slide_config"]
                else {}
            ),
        }

        if payload.theme_config is not None:
            theme.update(payload.theme_config)
        if payload.animation_config is not None:
            anim.update(payload.animation_config)
        if payload.section_order is not None:
            order = payload.section_order
        if payload.intro_config is not None:
            intro.update(payload.intro_config)
        if payload.final_config is not None:
            final.update(payload.final_config)
        if payload.song_slide_config is not None:
            song_slide.update(payload.song_slide_config)

        music_en = (
            1 if payload.music_enabled else 0
            if payload.music_enabled is not None
            else (existing["music_enabled"] if existing else 1)
        )
        sfx_en = (
            1 if payload.sfx_enabled else 0
            if payload.sfx_enabled is not None
            else (existing["sfx_enabled"] if existing else 1)
        )
        typing_en = (
            1 if payload.typing_sfx_enabled else 0
            if payload.typing_sfx_enabled is not None
            else (existing["typing_sfx_enabled"] if existing else 1)
        )
        vol = (
            payload.default_volume
            if payload.default_volume is not None
            else (existing["default_volume"] if existing else 0.65)
        )

        conn.execute(
            """
            INSERT INTO project_settings (
                project_id, theme_config, animation_config, section_order,
                intro_config, final_config, song_slide_config,
                music_enabled, sfx_enabled, typing_sfx_enabled, default_volume
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
                theme_config = excluded.theme_config,
                animation_config = excluded.animation_config,
                section_order = excluded.section_order,
                intro_config = excluded.intro_config,
                final_config = excluded.final_config,
                song_slide_config = excluded.song_slide_config,
                music_enabled = excluded.music_enabled,
                sfx_enabled = excluded.sfx_enabled,
                typing_sfx_enabled = excluded.typing_sfx_enabled,
                default_volume = excluded.default_volume
            """,
            (
                project_id,
                json.dumps(theme),
                json.dumps(anim),
                json.dumps(order),
                json.dumps(intro),
                json.dumps(final),
                json.dumps(song_slide),
                music_en,
                sfx_en,
                typing_en,
                vol,
            ),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


# ---------------------------------------------------------------------------
# Photos, Videos & Music Uploads (No 5-photo limit; supports 50+ photos)
# ---------------------------------------------------------------------------

@router.post("/projects/{project_id}/photos")
async def upload_photos(
    project_id: str,
    files: List[UploadFile] = File(...),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), -1) AS m FROM gallery_photos WHERE project_id = ?",
            (project_id,),
        ).fetchone()["m"]

    created_photos = []
    now = utcnow_iso()
    for idx, f in enumerate(files):
        saved = await save_project_image(project_id, f, kind="photos")
        photo_id = str(uuid.uuid4())
        with db_session() as conn:
            conn.execute(
                """
                INSERT INTO gallery_photos (
                    id, project_id, file_path, public_url, thumbnail_url, caption, memory_date,
                    sticker, width, height, layout_style, sort_order, created_at
                ) VALUES (?, ?, ?, ?, ?, '', '', '✨', ?, ?, 'polaroid', ?, ?)
                """,
                (
                    photo_id,
                    project_id,
                    saved["file_path"],
                    saved["public_url"],
                    saved["thumbnail_url"],
                    saved["width"],
                    saved["height"],
                    max_order + 1 + idx,
                    now,
                ),
            )
            _touch_project(conn, project_id)
            row = conn.execute("SELECT * FROM gallery_photos WHERE id = ?", (photo_id,)).fetchone()
            created_photos.append(dict(row))

    return {"photos": created_photos}


@router.patch("/projects/{project_id}/photos/{photo_id}")
def update_photo_meta(
    project_id: str,
    photo_id: str,
    payload: PhotoMetaPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT * FROM gallery_photos WHERE id = ? AND project_id = ?",
            (photo_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Photo not found.")
        updates = payload.model_dump(exclude_unset=True)
        if updates:
            set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
            conn.execute(
                f"UPDATE gallery_photos SET {set_clause} WHERE id = ? AND project_id = ?",
                (*updates.values(), photo_id, project_id),
            )
            _touch_project(conn, project_id)
        updated = conn.execute("SELECT * FROM gallery_photos WHERE id = ?", (photo_id,)).fetchone()
    return {"photo": dict(updated)}


@router.post("/projects/{project_id}/photos/{photo_id}/replace")
async def replace_photo(
    project_id: str,
    photo_id: str,
    file: UploadFile = File(...),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT * FROM gallery_photos WHERE id = ? AND project_id = ?",
            (photo_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Photo not found.")
        old_file = row["file_path"]
        old_thumb = row["thumbnail_url"].split("/")[-1] if row["thumbnail_url"] else ""

    saved = await save_project_image(project_id, file, kind="photos")
    with db_session() as conn:
        conn.execute(
            """
            UPDATE gallery_photos
            SET file_path = ?, public_url = ?, thumbnail_url = ?, width = ?, height = ?
            WHERE id = ? AND project_id = ?
            """,
            (
                saved["file_path"],
                saved["public_url"],
                saved["thumbnail_url"],
                saved["width"],
                saved["height"],
                photo_id,
                project_id,
            ),
        )
        _touch_project(conn, project_id)
        updated = conn.execute("SELECT * FROM gallery_photos WHERE id = ?", (photo_id,)).fetchone()

    delete_relative_media(project_id, old_file)
    if old_thumb:
        delete_relative_media(project_id, f"thumbs/{old_thumb}")
    return {"photo": dict(updated)}


@router.put("/projects/{project_id}/photos/reorder")
def reorder_photos(
    project_id: str,
    payload: ReorderRequest,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        for idx, pid in enumerate(payload.ordered_ids):
            conn.execute(
                "UPDATE gallery_photos SET sort_order = ? WHERE id = ? AND project_id = ?",
                (idx, pid, project_id),
            )
        _touch_project(conn, project_id)
    return {"ok": True}


@router.delete("/projects/{project_id}/photos/{photo_id}")
def delete_photo(
    project_id: str,
    photo_id: str,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT file_path, thumbnail_url FROM gallery_photos WHERE id = ? AND project_id = ?",
            (photo_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Photo not found.")
        conn.execute("DELETE FROM gallery_photos WHERE id = ? AND project_id = ?", (photo_id, project_id))
        _touch_project(conn, project_id)

    delete_relative_media(project_id, row["file_path"])
    if row["thumbnail_url"]:
        thumb_name = row["thumbnail_url"].split("/")[-1]
        delete_relative_media(project_id, f"thumbs/{thumb_name}")
    return {"ok": True}


@router.post("/projects/{project_id}/videos")
async def upload_video(
    project_id: str,
    file: UploadFile = File(...),
    title: str = Form(default="Memory Clip"),
    caption: str = Form(default=""),
    category: str = Form(default="memories"),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    clean_category = category.strip().lower()
    if clean_category not in ("memories", "wishes"):
        clean_category = "memories"

    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), -1) AS m FROM videos WHERE project_id = ?",
            (project_id,),
        ).fetchone()["m"]
    saved = await save_project_video(project_id, file)
    video_id = str(uuid.uuid4())
    now = utcnow_iso()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO videos (id, project_id, file_path, public_url, title, caption, category, sort_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (video_id, project_id, saved["file_path"], saved["public_url"], title.strip(), caption.strip(), clean_category, max_order + 1, now),
        )
        _touch_project(conn, project_id)
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    return {"video": dict(row)}


@router.put("/projects/{project_id}/videos/reorder")
def reorder_videos(
    project_id: str,
    payload: ReorderRequest,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        for idx, vid in enumerate(payload.ordered_ids):
            conn.execute(
                "UPDATE videos SET sort_order = ? WHERE id = ? AND project_id = ?",
                (idx, vid, project_id),
            )
        _touch_project(conn, project_id)
    return {"ok": True}


@router.patch("/projects/{project_id}/videos/{video_id}")
def update_video_meta(
    project_id: str,
    video_id: str,
    payload: VideoMetaPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        updates = payload.model_dump(exclude_unset=True)
        if updates:
            set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
            conn.execute(
                f"UPDATE videos SET {set_clause} WHERE id = ? AND project_id = ?",
                (*updates.values(), video_id, project_id),
            )
            _touch_project(conn, project_id)
        row = conn.execute("SELECT * FROM videos WHERE id = ? AND project_id = ?", (video_id, project_id)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Video not found.")
    return {"video": dict(row)}


@router.delete("/projects/{project_id}/videos/{video_id}")
def delete_video(
    project_id: str,
    video_id: str,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT file_path FROM videos WHERE id = ? AND project_id = ?",
            (video_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Video not found.")
        conn.execute("DELETE FROM videos WHERE id = ? AND project_id = ?", (video_id, project_id))
        _touch_project(conn, project_id)
    delete_relative_media(project_id, row["file_path"])
    return {"ok": True}


VALID_SFX_EVENTS = {
    "balloon_pop",
    "cake_cut",
    "confetti",
    "gift_open",
    "envelope_open",
    "button_tap",
}


def _serialize_track(row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "file_path": row["file_path"],
        "public_url": row["public_url"],
        "title": row["title"],
        "section_key": row["section_key"],
        "volume": row["volume"],
        "is_active": bool(row["is_active"]),
        "is_primary": bool(row["is_primary"]),
        "loop_enabled": bool(row["loop_enabled"]),
        "created_at": row["created_at"],
    }


@router.post("/projects/{project_id}/music")
async def upload_music(
    project_id: str,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    section_key: str = Form(default="global"),
    volume: float = Form(default=0.65),
    is_primary: bool = Form(default=False),
    loop_enabled: bool = Form(default=True),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing_cnt = conn.execute(
            "SELECT COUNT(*) AS cnt FROM music_tracks WHERE project_id = ?",
            (project_id,),
        ).fetchone()["cnt"]

    saved = await save_project_audio(project_id, file, subdir="music")
    track_id = str(uuid.uuid4())
    track_title = title.strip() or (file.filename or "Birthday Track").rsplit(".", 1)[0]
    make_primary = is_primary or existing_cnt == 0
    now = utcnow_iso()
    with db_session() as conn:
        if make_primary:
            conn.execute("UPDATE music_tracks SET is_primary = 0 WHERE project_id = ?", (project_id,))
        conn.execute(
            """
            INSERT INTO music_tracks (
                id, project_id, file_path, public_url, title, section_key,
                volume, is_active, is_primary, loop_enabled, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
            """,
            (
                track_id,
                project_id,
                saved["file_path"],
                saved["public_url"],
                track_title,
                section_key.strip() or "global",
                max(0.0, min(1.0, volume)),
                1 if make_primary else 0,
                1 if loop_enabled else 0,
                now,
            ),
        )
        _touch_project(conn, project_id)
        row = conn.execute("SELECT * FROM music_tracks WHERE id = ?", (track_id,)).fetchone()
        project = assemble_project(conn, project_id)
    return {"track": _serialize_track(row), "project": project}


@router.post("/projects/{project_id}/music/{track_id}/replace")
async def replace_music_track(
    project_id: str,
    track_id: str,
    file: UploadFile = File(...),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT * FROM music_tracks WHERE id = ? AND project_id = ?",
            (track_id, project_id),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Music track not found.")
        old_path = existing["file_path"]

    saved = await save_project_audio(project_id, file, subdir="music")
    with db_session() as conn:
        conn.execute(
            "UPDATE music_tracks SET file_path = ?, public_url = ? WHERE id = ? AND project_id = ?",
            (saved["file_path"], saved["public_url"], track_id, project_id),
        )
        _touch_project(conn, project_id)
        row = conn.execute("SELECT * FROM music_tracks WHERE id = ?", (track_id,)).fetchone()
        project = assemble_project(conn, project_id)

    delete_relative_media(project_id, old_path)
    return {"track": _serialize_track(row), "project": project}


@router.patch("/projects/{project_id}/music/{track_id}")
def update_music_meta(
    project_id: str,
    track_id: str,
    payload: MusicTrackPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT * FROM music_tracks WHERE id = ? AND project_id = ?",
            (track_id, project_id),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Music track not found.")

        data = payload.model_dump(exclude_unset=True)
        if data.get("is_primary") is True:
            conn.execute("UPDATE music_tracks SET is_primary = 0 WHERE project_id = ?", (project_id,))
        for bool_col in ("is_active", "is_primary", "loop_enabled"):
            if bool_col in data and data[bool_col] is not None:
                data[bool_col] = 1 if data[bool_col] else 0

        if data:
            set_clause = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(
                f"UPDATE music_tracks SET {set_clause} WHERE id = ? AND project_id = ?",
                (*data.values(), track_id, project_id),
            )
            _touch_project(conn, project_id)
        row = conn.execute("SELECT * FROM music_tracks WHERE id = ? AND project_id = ?", (track_id, project_id)).fetchone()
        project = assemble_project(conn, project_id)
    return {"track": _serialize_track(row), "project": project}


@router.delete("/projects/{project_id}/music/{track_id}")
def delete_music(
    project_id: str,
    track_id: str,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT file_path, is_primary FROM music_tracks WHERE id = ? AND project_id = ?",
            (track_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Music track not found.")
        conn.execute("DELETE FROM music_tracks WHERE id = ? AND project_id = ?", (track_id, project_id))
        if row["is_primary"]:
            nxt = conn.execute(
                "SELECT id FROM music_tracks WHERE project_id = ? ORDER BY created_at ASC LIMIT 1",
                (project_id,),
            ).fetchone()
            if nxt:
                conn.execute("UPDATE music_tracks SET is_primary = 1 WHERE id = ?", (nxt["id"],))
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    delete_relative_media(project_id, row["file_path"])
    return {"ok": True, "project": project}


# ---------------------------------------------------------------------------
# Dedicated Personalized Song Slide ("A SONG JUST FOR YOU")
# ---------------------------------------------------------------------------

@router.post("/projects/{project_id}/song-slide/upload")
async def upload_song_slide_audio(
    project_id: str,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    artist: str = Form(default=""),
    description: str = Form(default=""),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT song_slide_config FROM project_settings WHERE project_id = ?",
            (project_id,),
        ).fetchone()
        cfg = {
            **DEFAULT_SONG_SLIDE_CONFIG,
            **(json.loads(existing["song_slide_config"]) if existing and existing["song_slide_config"] else {}),
        }
        old_path = cfg.get("file_path") or ""

    saved = await save_project_audio(project_id, file, subdir="song_slide")
    cfg["file_path"] = saved["file_path"]
    cfg["public_url"] = saved["public_url"]
    cfg["enabled"] = True
    if title.strip():
        cfg["title"] = title.strip()
    elif not cfg.get("title"):
        cfg["title"] = (file.filename or "A Song Just For You").rsplit(".", 1)[0]
    if artist.strip():
        cfg["artist"] = artist.strip()
    if description.strip():
        cfg["description"] = description.strip()

    with db_session() as conn:
        conn.execute(
            "UPDATE project_settings SET song_slide_config = ? WHERE project_id = ?",
            (json.dumps(cfg), project_id),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)

    if old_path and old_path != saved["file_path"]:
        delete_relative_media(project_id, old_path)
    return {"project": project, "song_slide_config": cfg}


@router.put("/projects/{project_id}/song-slide")
def update_song_slide_config(
    project_id: str,
    payload: SongSlidePatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT song_slide_config FROM project_settings WHERE project_id = ?",
            (project_id,),
        ).fetchone()
        cfg = {
            **DEFAULT_SONG_SLIDE_CONFIG,
            **(json.loads(existing["song_slide_config"]) if existing and existing["song_slide_config"] else {}),
        }
        cfg.update(payload.model_dump(exclude_unset=True))
        conn.execute(
            "UPDATE project_settings SET song_slide_config = ? WHERE project_id = ?",
            (json.dumps(cfg), project_id),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project, "song_slide_config": cfg}


@router.delete("/projects/{project_id}/song-slide/audio")
def delete_song_slide_audio(
    project_id: str,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        existing = conn.execute(
            "SELECT song_slide_config FROM project_settings WHERE project_id = ?",
            (project_id,),
        ).fetchone()
        cfg = {
            **DEFAULT_SONG_SLIDE_CONFIG,
            **(json.loads(existing["song_slide_config"]) if existing and existing["song_slide_config"] else {}),
        }
        old_path = cfg.get("file_path") or ""
        cfg["file_path"] = ""
        cfg["public_url"] = ""
        cfg["enabled"] = False
        conn.execute(
            "UPDATE project_settings SET song_slide_config = ? WHERE project_id = ?",
            (json.dumps(cfg), project_id),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    if old_path:
        delete_relative_media(project_id, old_path)
    return {"project": project}


@router.post("/projects/{project_id}/sfx/{event_key}")
async def upload_custom_sfx(
    project_id: str,
    event_key: str,
    file: UploadFile = File(...),
    volume: float = Form(default=0.75),
    user: Dict[str, Any] = Depends(require_studio_user),
):
    if event_key not in VALID_SFX_EVENTS:
        raise HTTPException(status_code=400, detail="Unknown sound effect event key.")
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        old = conn.execute(
            "SELECT file_path FROM sfx_tracks WHERE project_id = ? AND event_key = ?",
            (project_id, event_key),
        ).fetchone()
        old_path = old["file_path"] if old else None

    saved = await save_project_audio(project_id, file, subdir="sfx")
    sfx_id = str(uuid.uuid4())
    title = (file.filename or event_key).rsplit(".", 1)[0]
    now = utcnow_iso()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO sfx_tracks (id, project_id, event_key, file_path, public_url, title, volume, is_enabled, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
            ON CONFLICT(project_id, event_key) DO UPDATE SET
                file_path = excluded.file_path,
                public_url = excluded.public_url,
                title = excluded.title,
                volume = excluded.volume,
                is_enabled = 1
            """,
            (sfx_id, project_id, event_key, saved["file_path"], saved["public_url"], title, max(0.0, min(1.0, volume)), now),
        )
        _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)

    if old_path:
        delete_relative_media(project_id, old_path)
    return {"project": project}


@router.patch("/projects/{project_id}/sfx/{event_key}")
def update_custom_sfx(
    project_id: str,
    event_key: str,
    payload: SfxTrackPatch,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        data = payload.model_dump(exclude_unset=True)
        if "is_enabled" in data and data["is_enabled"] is not None:
            data["is_enabled"] = 1 if data["is_enabled"] else 0
        if data:
            set_clause = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(
                f"UPDATE sfx_tracks SET {set_clause} WHERE project_id = ? AND event_key = ?",
                (*data.values(), project_id, event_key),
            )
            _touch_project(conn, project_id)
        project = assemble_project(conn, project_id)
    return {"project": project}


@router.delete("/projects/{project_id}/sfx/{event_key}")
def delete_custom_sfx(
    project_id: str,
    event_key: str,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        row = conn.execute(
            "SELECT file_path FROM sfx_tracks WHERE project_id = ? AND event_key = ?",
            (project_id, event_key),
        ).fetchone()
        if row:
            conn.execute(
                "DELETE FROM sfx_tracks WHERE project_id = ? AND event_key = ?",
                (project_id, event_key),
            )
            _touch_project(conn, project_id)
            delete_relative_media(project_id, row["file_path"])
        project = assemble_project(conn, project_id)
    return {"project": project}


# ---------------------------------------------------------------------------
# Publishing (Generates snapshot & independent shareable URL)
# ---------------------------------------------------------------------------

@router.post("/projects/{project_id}/publish")
def publish_project(
    project_id: str,
    request: Request,
    user: Dict[str, Any] = Depends(require_studio_user),
):
    with db_session() as conn:
        _get_owned_project_row(conn, project_id, user["id"])
        project = assemble_project(conn, project_id)
        assert project is not None
        errors = validate_for_publish(project)
        if errors:
            raise HTTPException(status_code=400, detail=" ".join(errors))

        snapshot = build_public_experience_payload(project)
        now = utcnow_iso()
        latest_ver_row = conn.execute(
            "SELECT COALESCE(MAX(version), 0) AS v FROM publication_records WHERE project_id = ?",
            (project_id,),
        ).fetchone()
        next_version = latest_ver_row["v"] + 1

        conn.execute(
            """
            UPDATE birthday_projects
            SET status = 'published', published_at = ?, published_snapshot = ?, updated_at = ?
            WHERE id = ?
            """,
            (now, json.dumps(snapshot), now, project_id),
        )
        conn.execute(
            """
            INSERT INTO publication_records (id, project_id, slug, version, published_by, published_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), project_id, project["slug"], next_version, user["id"], now),
        )
        updated_project = assemble_project(conn, project_id)

    base_url = PUBLIC_BASE_URL or str(request.base_url).rstrip("/")
    share_path = f"/birthday/{updated_project['slug']}"
    return {
        "project": updated_project,
        "share_path": share_path,
        "share_url": f"{base_url}{share_path}",
        "version": next_version,
    }
