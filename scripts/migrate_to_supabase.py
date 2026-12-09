#!/usr/bin/env python3
"""
Idempotent one-time migration script: Local SQLite + storage/ -> Supabase PostgreSQL + Storage.

Usage:
  python scripts/migrate_to_supabase.py --dry-run   # Inspect counts only (no writes)
  python scripts/migrate_to_supabase.py             # Migrate rows (ON CONFLICT DO NOTHING) & upload media
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import config as app_config
from app.database import _translate_qmarks, init_db
from app.storage import is_supabase_storage_enabled, upload_local_file_to_supabase_storage


def _json_str_or_dump(val, fallback="{}") -> str:
    if val is None or val == "":
        return fallback
    if isinstance(val, str):
        return val
    return json.dumps(val)


def migrate(dry_run: bool = False) -> None:
    sqlite_path = app_config.DATABASE_PATH
    storage_root = app_config.STORAGE_ROOT / "birthday-projects"

    if not sqlite_path.exists():
        raise FileNotFoundError(f"Local SQLite database not found: {sqlite_path}")

    sconn = sqlite3.connect(str(sqlite_path))
    sconn.row_factory = sqlite3.Row

    users = sconn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()
    projects = sconn.execute("SELECT * FROM birthday_projects ORDER BY created_at ASC").fetchall()
    settings_rows = sconn.execute("SELECT * FROM project_settings").fetchall()
    wishes = sconn.execute("SELECT * FROM birthday_wishes").fetchall()
    cakes = sconn.execute("SELECT * FROM cake_options").fetchall()
    balloons = sconn.execute("SELECT * FROM balloon_messages").fetchall()
    surprises = sconn.execute("SELECT * FROM surprise_content").fetchall()
    photos = sconn.execute("SELECT * FROM gallery_photos").fetchall()
    videos = sconn.execute("SELECT * FROM videos").fetchall()
    letters = sconn.execute("SELECT * FROM letters").fetchall()
    music = sconn.execute("SELECT * FROM music_tracks").fetchall()
    sfx = sconn.execute("SELECT * FROM sfx_tracks").fetchall()
    pubs = sconn.execute("SELECT * FROM publication_records").fetchall()

    media_files = (
        sorted(p for p in storage_root.rglob("*") if p.is_file())
        if storage_root.exists()
        else []
    )

    print("Local inventory found:")
    print(f"  - Users: {len(users)}")
    print(f"  - Birthday projects: {len(projects)}")
    print(f"  - Photos: {len(photos)} | Videos: {len(videos)} | Music: {len(music)} | SFX: {len(sfx)}")
    print(f"  - Storage files: {len(media_files)}")

    if dry_run:
        print("Dry-run complete. Zero remote writes performed.")
        sconn.close()
        return

    if not app_config.DATABASE_URL:
        raise RuntimeError("DATABASE_URL must be set to your Supabase PostgreSQL Session Pooler URI.")
    if not is_supabase_storage_enabled():
        raise RuntimeError("SUPABASE_URL and SUPABASE_SECRET_KEY must be set to upload media files.")

    # Ensure tables exist cleanly in Supabase Postgres
    init_db()

    import psycopg

    with psycopg.connect(app_config.DATABASE_URL, prepare_threshold=None) as pconn:
        def pg_exec(sql: str, params=()):
            pconn.execute(_translate_qmarks(sql), tuple(params))

        for u in users:
            role = u["role"] if "role" in u.keys() and u["role"] in ("admin", "manager") else "admin"
            pg_exec(
                """
                INSERT INTO public.users (id, email, display_name, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (u["id"], u["email"], u["display_name"], u["password_hash"], role, u["created_at"]),
            )

        for p in projects:
            pg_exec(
                """
                INSERT INTO public.birthday_projects (
                    id, owner_id, slug, status, recipient_name, recipient_nickname,
                    greeting_name, creator_name, relationship_category, relationship_label,
                    birthday_date, age, thumbnail_url, password_mode, password_hint,
                    password_hash, published_at, published_snapshot, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    p["id"],
                    p["owner_id"],
                    p["slug"],
                    p["status"],
                    p["recipient_name"],
                    p["recipient_nickname"],
                    p["greeting_name"],
                    p["creator_name"],
                    p["relationship_category"],
                    p["relationship_label"],
                    p["birthday_date"],
                    p["age"],
                    p["thumbnail_url"],
                    p["password_mode"],
                    p["password_hint"],
                    p["password_hash"],
                    p["published_at"],
                    p["published_snapshot"],
                    p["created_at"],
                    p["updated_at"],
                ),
            )

        for s in settings_rows:
            pg_exec(
                """
                INSERT INTO public.project_settings (
                    project_id, theme_config, animation_config, section_order,
                    intro_config, final_config, song_slide_config,
                    music_enabled, sfx_enabled, typing_sfx_enabled, default_volume
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (project_id) DO NOTHING
                """,
                (
                    s["project_id"],
                    _json_str_or_dump(s["theme_config"]),
                    _json_str_or_dump(s["animation_config"]),
                    _json_str_or_dump(s["section_order"], "[]"),
                    _json_str_or_dump(s["intro_config"]),
                    _json_str_or_dump(s["final_config"]),
                    _json_str_or_dump(s["song_slide_config"] if "song_slide_config" in s.keys() else "{}"),
                    s["music_enabled"],
                    s["sfx_enabled"],
                    s["typing_sfx_enabled"],
                    s["default_volume"],
                ),
            )

        for w in wishes:
            pg_exec(
                """
                INSERT INTO public.birthday_wishes (id, project_id, heading, subtitle, body, image_url, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (w["id"], w["project_id"], w["heading"], w["subtitle"], w["body"], w["image_url"], w["sort_order"]),
            )

        for c in cakes:
            pg_exec(
                """
                INSERT INTO public.cake_options (
                    id, project_id, cake_key, name, description, style_preset,
                    custom_image_url, is_selected, allow_recipient_choice, sort_order
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    c["id"],
                    c["project_id"],
                    c["cake_key"],
                    c["name"],
                    c["description"],
                    c["style_preset"],
                    c["custom_image_url"],
                    c["is_selected"],
                    c["allow_recipient_choice"],
                    c["sort_order"],
                ),
            )

        for b in balloons:
            pg_exec(
                """
                INSERT INTO public.balloon_messages (id, project_id, color, emoji, message, sort_order)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (b["id"], b["project_id"], b["color"], b["emoji"], b["message"], b["sort_order"]),
            )

        for sup in surprises:
            pg_exec(
                """
                INSERT INTO public.surprise_content (
                    project_id, style, title, subtitle, reveal_heading, reveal_message, reveal_image_url, slot_symbols
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (project_id) DO NOTHING
                """,
                (
                    sup["project_id"],
                    sup["style"],
                    sup["title"],
                    sup["subtitle"],
                    sup["reveal_heading"],
                    sup["reveal_message"],
                    sup["reveal_image_url"],
                    _json_str_or_dump(sup["slot_symbols"], "[]"),
                ),
            )

        for ph in photos:
            pg_exec(
                """
                INSERT INTO public.gallery_photos (
                    id, project_id, file_path, public_url, thumbnail_url, caption, memory_date,
                    sticker, width, height, layout_style, focal_point, sort_order, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    ph["id"],
                    ph["project_id"],
                    ph["file_path"],
                    ph["public_url"],
                    ph["thumbnail_url"],
                    ph["caption"],
                    ph["memory_date"],
                    ph["sticker"],
                    ph["width"],
                    ph["height"],
                    ph["layout_style"],
                    ph["focal_point"] if "focal_point" in ph.keys() else "center",
                    ph["sort_order"],
                    ph["created_at"],
                ),
            )

        for v in videos:
            pg_exec(
                """
                INSERT INTO public.videos (
                    id, project_id, file_path, public_url, title, caption, category, sort_order, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    v["id"],
                    v["project_id"],
                    v["file_path"],
                    v["public_url"],
                    v["title"],
                    v["caption"],
                    v["category"] if "category" in v.keys() else "memories",
                    v["sort_order"],
                    v["created_at"],
                ),
            )

        for lt in letters:
            pg_exec(
                """
                INSERT INTO public.letters (
                    project_id, heading, opening_line, body, closing_line, signature, letter_date, typing_speed
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (project_id) DO NOTHING
                """,
                (
                    lt["project_id"],
                    lt["heading"],
                    lt["opening_line"],
                    lt["body"],
                    lt["closing_line"],
                    lt["signature"],
                    lt["letter_date"],
                    lt["typing_speed"],
                ),
            )

        for m in music:
            pg_exec(
                """
                INSERT INTO public.music_tracks (
                    id, project_id, file_path, public_url, title, section_key,
                    volume, is_active, is_primary, loop_enabled, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    m["id"],
                    m["project_id"],
                    m["file_path"],
                    m["public_url"],
                    m["title"],
                    m["section_key"],
                    m["volume"],
                    m["is_active"],
                    m["is_primary"] if "is_primary" in m.keys() else 0,
                    m["loop_enabled"] if "loop_enabled" in m.keys() else 1,
                    m["created_at"],
                ),
            )

        for sx in sfx:
            pg_exec(
                """
                INSERT INTO public.sfx_tracks (
                    id, project_id, event_key, file_path, public_url, title, volume, is_enabled, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (
                    sx["id"],
                    sx["project_id"],
                    sx["event_key"],
                    sx["file_path"],
                    sx["public_url"],
                    sx["title"],
                    sx["volume"],
                    sx["is_enabled"],
                    sx["created_at"],
                ),
            )

        for pub in pubs:
            pg_exec(
                """
                INSERT INTO public.publication_records (id, project_id, slug, version, published_by, published_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING
                """,
                (pub["id"], pub["project_id"], pub["slug"], pub["version"], pub["published_by"], pub["published_at"]),
            )

        pconn.commit()

    uploaded = 0
    for fpath in media_files:
        rel = fpath.relative_to(storage_root).as_posix()
        parts = rel.split("/", 1)
        if len(parts) != 2:
            continue
        project_id, rel_media = parts
        upload_local_file_to_supabase_storage(project_id, rel_media, fpath)
        uploaded += 1
        print(f"  Uploaded [{uploaded}/{len(media_files)}]: birthday-projects/{project_id}/{rel_media}")

    sconn.close()
    print(f"Migration finished cleanly! Uploaded {uploaded} media files and synced all database tables.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Migrate local Keepsake Studio data to Supabase.")
    parser.add_argument("--dry-run", action="store_true", help="Inspect counts without modifying Supabase.")
    args = parser.parse_args()
    migrate(dry_run=args.dry_run)
