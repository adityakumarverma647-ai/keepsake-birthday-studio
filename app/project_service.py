import json
import re
import uuid
from typing import Any, Dict, List, Optional

from app import config as app_config
from app.database import parse_json_col, utcnow_iso
from app.defaults import (
    DEFAULT_ANIMATION_CONFIG,
    DEFAULT_FINAL_CONFIG,
    DEFAULT_INTRO_CONFIG,
    DEFAULT_SECTION_ORDER,
    DEFAULT_SONG_SLIDE_CONFIG,
    DEFAULT_THEME_CONFIG,
)
from app.storage import copy_project_media, get_project_audio_usage, rewrite_media_url


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return cleaned[:60] or f"birthday-{uuid.uuid4().hex[:6]}"


def generate_unique_slug(
    conn: Any,
    candidate: str,
    exclude_project_id: Optional[str] = None,
) -> str:
    base = slugify(candidate)
    slug = base
    counter = 2
    while True:
        row = conn.execute(
            "SELECT id FROM birthday_projects WHERE slug = ?",
            (slug,),
        ).fetchone()
        if not row or (exclude_project_id and row["id"] == exclude_project_id):
            return slug
        slug = f"{base[:52]}-{counter}"
        counter += 1


def _parse_json(raw: Any, fallback: Any) -> Any:
    return parse_json_col(raw, fallback)


def assemble_project(
    conn: Any,
    project_id: str,
    *,
    audio_usage_override: Optional[Dict[str, int]] = None,
) -> Optional[Dict[str, Any]]:
    proj = conn.execute(
        """
        SELECT id, owner_id, slug, status, recipient_name, recipient_nickname,
               greeting_name, creator_name, relationship_category, relationship_label,
               birthday_date, age, thumbnail_url, password_mode, password_hint,
               password_hash, published_at, created_at, updated_at
        FROM birthday_projects WHERE id = ?
        """,
        (project_id,),
    ).fetchone()
    if not proj:
        return None

    settings_row = conn.execute(
        "SELECT * FROM project_settings WHERE project_id = ?",
        (project_id,),
    ).fetchone()
    wishes_rows = conn.execute(
        "SELECT id, heading, subtitle, body, image_url, sort_order FROM birthday_wishes WHERE project_id = ? ORDER BY sort_order, id",
        (project_id,),
    ).fetchall()
    cake_rows = conn.execute(
        """
        SELECT id, cake_key, name, description, style_preset, custom_image_url,
               is_selected, allow_recipient_choice, sort_order
        FROM cake_options WHERE project_id = ? ORDER BY sort_order, id
        """,
        (project_id,),
    ).fetchall()
    balloon_rows = conn.execute(
        "SELECT id, color, emoji, message, sort_order FROM balloon_messages WHERE project_id = ? ORDER BY sort_order, id",
        (project_id,),
    ).fetchall()
    surprise_row = conn.execute(
        "SELECT * FROM surprise_content WHERE project_id = ?",
        (project_id,),
    ).fetchone()
    photo_rows = conn.execute(
        """
        SELECT id, file_path, public_url, thumbnail_url, caption, memory_date, sticker,
               width, height, layout_style, COALESCE(focal_point, 'center') AS focal_point,
               sort_order, created_at
        FROM gallery_photos WHERE project_id = ? ORDER BY sort_order, created_at
        """,
        (project_id,),
    ).fetchall()
    video_rows = conn.execute(
        """
        SELECT id, file_path, public_url, title, caption,
               COALESCE(category, 'memories') AS category, sort_order, created_at
        FROM videos WHERE project_id = ? ORDER BY sort_order, created_at
        """,
        (project_id,),
    ).fetchall()
    letter_row = conn.execute(
        "SELECT * FROM letters WHERE project_id = ?",
        (project_id,),
    ).fetchone()
    music_rows = conn.execute(
        """
        SELECT id, file_path, public_url, title, section_key, volume, is_active,
               COALESCE(is_primary, 0) AS is_primary, COALESCE(loop_enabled, 1) AS loop_enabled,
               created_at
        FROM music_tracks WHERE project_id = ? ORDER BY is_primary DESC, created_at ASC
        """,
        (project_id,),
    ).fetchall()
    sfx_rows = conn.execute(
        """
        SELECT id, event_key, file_path, public_url, title, volume, is_enabled, created_at
        FROM sfx_tracks WHERE project_id = ? ORDER BY created_at ASC
        """,
        (project_id,),
    ).fetchall()
    pub_rows = conn.execute(
        "SELECT id, slug, version, published_at FROM publication_records WHERE project_id = ? ORDER BY version DESC LIMIT 10",
        (project_id,),
    ).fetchall()

    settings = (
        {
            "theme_config": {**DEFAULT_THEME_CONFIG, **_parse_json(settings_row["theme_config"], {})},
            "animation_config": {**DEFAULT_ANIMATION_CONFIG, **_parse_json(settings_row["animation_config"], {})},
            "section_order": _parse_json(settings_row["section_order"], DEFAULT_SECTION_ORDER),
            "intro_config": {**DEFAULT_INTRO_CONFIG, **_parse_json(settings_row["intro_config"], {})},
            "final_config": {**DEFAULT_FINAL_CONFIG, **_parse_json(settings_row["final_config"], {})},
            "song_slide_config": {
                **DEFAULT_SONG_SLIDE_CONFIG,
                **_parse_json(
                    settings_row["song_slide_config"] if "song_slide_config" in settings_row.keys() else "{}",
                    {},
                ),
            },
            "music_enabled": bool(settings_row["music_enabled"]),
            "sfx_enabled": bool(settings_row["sfx_enabled"]),
            "typing_sfx_enabled": bool(settings_row["typing_sfx_enabled"]),
            "default_volume": settings_row["default_volume"],
        }
        if settings_row
        else {
            "theme_config": dict(DEFAULT_THEME_CONFIG),
            "animation_config": dict(DEFAULT_ANIMATION_CONFIG),
            "section_order": list(DEFAULT_SECTION_ORDER),
            "intro_config": dict(DEFAULT_INTRO_CONFIG),
            "final_config": dict(DEFAULT_FINAL_CONFIG),
            "song_slide_config": dict(DEFAULT_SONG_SLIDE_CONFIG),
            "music_enabled": True,
            "sfx_enabled": True,
            "typing_sfx_enabled": True,
            "default_volume": 0.65,
        }
    )

    cakes = [
        {
            "id": r["id"],
            "cake_key": r["cake_key"],
            "name": r["name"],
            "description": r["description"],
            "style_preset": r["style_preset"],
            "custom_image_url": r["custom_image_url"],
            "is_selected": bool(r["is_selected"]),
            "allow_recipient_choice": bool(r["allow_recipient_choice"]),
            "sort_order": r["sort_order"],
        }
        for r in cake_rows
    ]

    allow_choice = cakes[0]["allow_recipient_choice"] if cakes else True
    photos = [dict(r) for r in photo_rows]
    thumbnail_url = proj["thumbnail_url"] or (photos[0]["thumbnail_url"] if photos else "")

    return {
        "id": proj["id"],
        "slug": proj["slug"],
        "status": proj["status"],
        "recipient_name": proj["recipient_name"],
        "recipient_nickname": proj["recipient_nickname"],
        "greeting_name": proj["greeting_name"],
        "creator_name": proj["creator_name"],
        "relationship_category": proj["relationship_category"],
        "relationship_label": proj["relationship_label"],
        "birthday_date": proj["birthday_date"],
        "age": proj["age"],
        "thumbnail_url": thumbnail_url,
        "password_mode": proj["password_mode"],
        "password_hint": proj["password_hint"],
        "has_password": bool(proj["password_hash"]) and proj["password_mode"] != "none",
        "published_at": proj["published_at"],
        "created_at": proj["created_at"],
        "updated_at": proj["updated_at"],
        "settings": settings,
        "wishes": [dict(r) for r in wishes_rows],
        "cakes_config": {
            "allow_recipient_choice": allow_choice,
            "cakes": cakes,
        },
        "balloons": [dict(r) for r in balloon_rows],
        "surprise": (
            {
                "style": surprise_row["style"],
                "title": surprise_row["title"],
                "subtitle": surprise_row["subtitle"],
                "reveal_heading": surprise_row["reveal_heading"],
                "reveal_message": surprise_row["reveal_message"],
                "reveal_image_url": surprise_row["reveal_image_url"],
                "slot_symbols": _parse_json(
                    surprise_row["slot_symbols"], ["🎂", "✨", "🎁", "🎈", "💛", "🌟"]
                ),
            }
            if surprise_row
            else {}
        ),
        "photos": photos,
        "videos": [dict(r) for r in video_rows],
        "letter": dict(letter_row) if letter_row else {},
        "music_tracks": [
            {
                "id": r["id"],
                "file_path": r["file_path"],
                "public_url": r["public_url"],
                "title": r["title"],
                "section_key": r["section_key"],
                "volume": r["volume"],
                "is_active": bool(r["is_active"]),
                "is_primary": bool(r["is_primary"]),
                "loop_enabled": bool(r["loop_enabled"]),
                "created_at": r["created_at"],
            }
            for r in music_rows
        ],
        "sfx_tracks": [
            {
                "id": r["id"],
                "event_key": r["event_key"],
                "file_path": r["file_path"],
                "public_url": r["public_url"],
                "title": r["title"],
                "volume": r["volume"],
                "is_enabled": bool(r["is_enabled"]),
                "created_at": r["created_at"],
            }
            for r in sfx_rows
        ],
        "audio_usage": (
            audio_usage_override
            if audio_usage_override is not None
            else (
                {
                    "used_bytes": 0,
                    "max_track_bytes": app_config.MAX_AUDIO_BYTES,
                    "max_sfx_bytes": 5 * 1024 * 1024,
                }
                if (
                    not music_rows
                    and not sfx_rows
                    and not (settings.get("song_slide_config", {}).get("public_url") or "")
                )
                else get_project_audio_usage(project_id)
            )
        ),
        "publications": [dict(r) for r in pub_rows],
    }


def build_public_experience_payload(project: Dict[str, Any]) -> Dict[str, Any]:
    display_name = (
        project.get("greeting_name")
        or project.get("recipient_nickname")
        or project.get("recipient_name")
        or "Friend"
    )
    all_cakes = project.get("cakes_config", {}).get("cakes", [])
    selected_cakes = [c for c in all_cakes if c.get("is_selected")][:2]
    if not selected_cakes and all_cakes:
        selected_cakes = [all_cakes[0]]
    public_cakes_config = {
        "allow_recipient_choice": len(selected_cakes) > 1,
        "cakes": selected_cakes,
    }
    return {
        "id": project["id"],
        "slug": project["slug"],
        "display_name": display_name,
        "recipient_name": project["recipient_name"],
        "recipient_nickname": project["recipient_nickname"],
        "greeting_name": project["greeting_name"],
        "creator_name": project["creator_name"],
        "relationship_category": project["relationship_category"],
        "relationship_label": project["relationship_label"],
        "birthday_date": project["birthday_date"],
        "age": project["age"],
        "settings": project["settings"],
        "wishes": project["wishes"],
        "cakes_config": public_cakes_config,
        "balloons": project["balloons"],
        "surprise": project["surprise"],
        "photos": project["photos"],
        "videos": project["videos"],
        "letter": project["letter"],
        "music_tracks": [t for t in project["music_tracks"] if t.get("is_active", True)],
        "sfx_tracks": [s for s in project.get("sfx_tracks", []) if s.get("is_enabled", True)],
    }


def validate_for_publish(project: Dict[str, Any]) -> List[str]:
    errors: List[str] = []
    if not (project.get("recipient_name") or "").strip():
        errors.append("Recipient name is required before publishing.")
    if not (project.get("creator_name") or "").strip():
        errors.append("Your name (sender) is required before publishing.")
    if project.get("password_mode") != "none" and not project.get("has_password"):
        errors.append("Set an access PIN/password or switch Secret Entry mode to 'No password'.")
    cakes = project.get("cakes_config", {}).get("cakes", [])
    selected_cakes = [c for c in cakes if c.get("is_selected")]
    if not cakes or not selected_cakes:
        errors.append("Select 1 or 2 cakes for this birthday project before publishing.")
    elif len(selected_cakes) > 2:
        errors.append("Select at most 2 cakes per birthday project.")
    return errors


def duplicate_project_record(
    conn: Any,
    src_project_id: str,
    owner_id: str,
) -> Dict[str, Any]:
    actor = conn.execute("SELECT role FROM users WHERE id = ?", (owner_id,)).fetchone()
    if actor and actor["role"] == "admin":
        src = conn.execute(
            "SELECT * FROM birthday_projects WHERE id = ?",
            (src_project_id,),
        ).fetchone()
    else:
        src = conn.execute(
            "SELECT * FROM birthday_projects WHERE id = ? AND owner_id = ?",
            (src_project_id, owner_id),
        ).fetchone()
    if not src:
        raise ValueError("Source project not found")

    new_id = str(uuid.uuid4())
    now = utcnow_iso()
    new_slug = generate_unique_slug(conn, f"{src['slug']}-copy")
    copy_name = f"{src['recipient_name'] or 'Untitled'} (Copy)"

    copy_project_media(src_project_id, new_id)

    conn.execute(
        """
        INSERT INTO birthday_projects (
            id, owner_id, slug, status, recipient_name, recipient_nickname,
            greeting_name, creator_name, relationship_category, relationship_label,
            birthday_date, age, thumbnail_url, password_mode, password_hint,
            password_hash, published_at, published_snapshot, created_at, updated_at
        ) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
        """,
        (
            new_id,
            owner_id,
            new_slug,
            copy_name,
            src["recipient_nickname"],
            src["greeting_name"],
            src["creator_name"],
            src["relationship_category"],
            src["relationship_label"],
            src["birthday_date"],
            src["age"],
            rewrite_media_url(src["thumbnail_url"], src_project_id, new_id),
            src["password_mode"],
            src["password_hint"],
            src["password_hash"],
            now,
            now,
        ),
    )

    s_row = conn.execute(
        "SELECT * FROM project_settings WHERE project_id = ?",
        (src_project_id,),
    ).fetchone()
    if s_row:
        final_cfg = _parse_json(s_row["final_config"], DEFAULT_FINAL_CONFIG)
        if final_cfg.get("final_photo_url"):
            final_cfg["final_photo_url"] = rewrite_media_url(
                final_cfg["final_photo_url"], src_project_id, new_id
            )
        song_cfg = _parse_json(
            s_row["song_slide_config"] if "song_slide_config" in s_row.keys() else "{}",
            DEFAULT_SONG_SLIDE_CONFIG,
        )
        if song_cfg.get("public_url"):
            song_cfg["public_url"] = rewrite_media_url(song_cfg["public_url"], src_project_id, new_id)
        conn.execute(
            """
            INSERT INTO project_settings (
                project_id, theme_config, animation_config, section_order,
                intro_config, final_config, song_slide_config,
                music_enabled, sfx_enabled, typing_sfx_enabled, default_volume
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                s_row["theme_config"] if isinstance(s_row["theme_config"], str) else json.dumps(s_row["theme_config"]),
                s_row["animation_config"] if isinstance(s_row["animation_config"], str) else json.dumps(s_row["animation_config"]),
                s_row["section_order"] if isinstance(s_row["section_order"], str) else json.dumps(s_row["section_order"]),
                s_row["intro_config"] if isinstance(s_row["intro_config"], str) else json.dumps(s_row["intro_config"]),
                json.dumps(final_cfg),
                json.dumps(song_cfg),
                s_row["music_enabled"],
                s_row["sfx_enabled"],
                s_row["typing_sfx_enabled"],
                s_row["default_volume"],
            ),
        )

    for w in conn.execute("SELECT * FROM birthday_wishes WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO birthday_wishes (id, project_id, heading, subtitle, body, image_url, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                w["heading"],
                w["subtitle"],
                w["body"],
                rewrite_media_url(w["image_url"], src_project_id, new_id),
                w["sort_order"],
            ),
        )

    for c in conn.execute("SELECT * FROM cake_options WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO cake_options (
                id, project_id, cake_key, name, description, style_preset,
                custom_image_url, is_selected, allow_recipient_choice, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                c["cake_key"],
                c["name"],
                c["description"],
                c["style_preset"],
                rewrite_media_url(c["custom_image_url"], src_project_id, new_id),
                c["is_selected"],
                c["allow_recipient_choice"],
                c["sort_order"],
            ),
        )

    for b in conn.execute("SELECT * FROM balloon_messages WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO balloon_messages (id, project_id, color, emoji, message, sort_order)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), new_id, b["color"], b["emoji"], b["message"], b["sort_order"]),
        )

    sup = conn.execute(
        "SELECT * FROM surprise_content WHERE project_id = ?", (src_project_id,)
    ).fetchone()
    if sup:
        conn.execute(
            """
            INSERT INTO surprise_content (
                project_id, style, title, subtitle, reveal_heading, reveal_message, reveal_image_url, slot_symbols
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                sup["style"],
                sup["title"],
                sup["subtitle"],
                sup["reveal_heading"],
                sup["reveal_message"],
                rewrite_media_url(sup["reveal_image_url"], src_project_id, new_id),
                sup["slot_symbols"] if isinstance(sup["slot_symbols"], str) else json.dumps(sup["slot_symbols"]),
            ),
        )

    for p in conn.execute("SELECT * FROM gallery_photos WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO gallery_photos (
                id, project_id, file_path, public_url, thumbnail_url, caption, memory_date,
                sticker, width, height, layout_style, focal_point, sort_order, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                p["file_path"],
                rewrite_media_url(p["public_url"], src_project_id, new_id),
                rewrite_media_url(p["thumbnail_url"], src_project_id, new_id),
                p["caption"],
                p["memory_date"],
                p["sticker"],
                p["width"],
                p["height"],
                p["layout_style"],
                p["focal_point"] if "focal_point" in p.keys() else "center",
                p["sort_order"],
                now,
            ),
        )

    for v in conn.execute("SELECT * FROM videos WHERE project_id = ?", (src_project_id,)):
        v_cat = v["category"] if "category" in v.keys() and v["category"] in ("memories", "wishes") else "memories"
        conn.execute(
            """
            INSERT INTO videos (id, project_id, file_path, public_url, title, caption, category, sort_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                v["file_path"],
                rewrite_media_url(v["public_url"], src_project_id, new_id),
                v["title"],
                v["caption"],
                v_cat,
                v["sort_order"],
                now,
            ),
        )

    ltr = conn.execute("SELECT * FROM letters WHERE project_id = ?", (src_project_id,)).fetchone()
    if ltr:
        conn.execute(
            """
            INSERT INTO letters (
                project_id, heading, opening_line, body, closing_line, signature, letter_date, typing_speed
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_id,
                ltr["heading"],
                ltr["opening_line"],
                ltr["body"],
                ltr["closing_line"],
                ltr["signature"],
                ltr["letter_date"],
                ltr["typing_speed"],
            ),
        )

    for m in conn.execute("SELECT * FROM music_tracks WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO music_tracks (
                id, project_id, file_path, public_url, title, section_key,
                volume, is_active, is_primary, loop_enabled, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                m["file_path"],
                rewrite_media_url(m["public_url"], src_project_id, new_id),
                m["title"],
                m["section_key"],
                m["volume"],
                m["is_active"],
                m["is_primary"] if "is_primary" in m.keys() else 0,
                m["loop_enabled"] if "loop_enabled" in m.keys() else 1,
                now,
            ),
        )

    for sfx in conn.execute("SELECT * FROM sfx_tracks WHERE project_id = ?", (src_project_id,)):
        conn.execute(
            """
            INSERT INTO sfx_tracks (
                id, project_id, event_key, file_path, public_url, title, volume, is_enabled, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                new_id,
                sfx["event_key"],
                sfx["file_path"],
                rewrite_media_url(sfx["public_url"], src_project_id, new_id),
                sfx["title"],
                sfx["volume"],
                sfx["is_enabled"],
                now,
            ),
        )

    result = assemble_project(conn, new_id)
    assert result is not None
    return result
