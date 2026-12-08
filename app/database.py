import json   
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Generator, Optional

from app.config import DATABASE_PATH
from app.defaults import (
    DEFAULT_ANIMATION_CONFIG,
    DEFAULT_CAKE_CATALOG,
    DEFAULT_FINAL_CONFIG,
    DEFAULT_INTRO_CONFIG,
    DEFAULT_SECTION_ORDER,
    DEFAULT_SONG_SLIDE_CONFIG,
    DEFAULT_THEME_CONFIG,
)


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DATABASE_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def db_session() -> Generator[sqlite3.Connection, None, None]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'manager' CHECK (role IN ('admin', 'manager')),
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS password_reset_tokens (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at TEXT NOT NULL,
                used_at TEXT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_reset_tokens_hash ON password_reset_tokens(token_hash);

            CREATE TABLE IF NOT EXISTS birthday_projects (
                id TEXT PRIMARY KEY,
                owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                slug TEXT UNIQUE NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
                recipient_name TEXT NOT NULL DEFAULT '',
                recipient_nickname TEXT NOT NULL DEFAULT '',
                greeting_name TEXT NOT NULL DEFAULT '',
                creator_name TEXT NOT NULL DEFAULT '',
                relationship_category TEXT NOT NULL DEFAULT 'friends',
                relationship_label TEXT NOT NULL DEFAULT 'Best friend',
                birthday_date TEXT NOT NULL DEFAULT '',
                age INTEGER NULL,
                thumbnail_url TEXT NOT NULL DEFAULT '',
                password_mode TEXT NOT NULL DEFAULT 'pin' CHECK (password_mode IN ('pin', 'keyword', 'password', 'none')),
                password_hint TEXT NOT NULL DEFAULT '',
                password_hash TEXT NOT NULL DEFAULT '',
                published_at TEXT NULL,
                published_snapshot TEXT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS project_settings (
                project_id TEXT PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
                theme_config TEXT NOT NULL,
                animation_config TEXT NOT NULL,
                section_order TEXT NOT NULL,
                intro_config TEXT NOT NULL,
                final_config TEXT NOT NULL,
                song_slide_config TEXT NOT NULL DEFAULT '{}',
                music_enabled INTEGER NOT NULL DEFAULT 1,
                sfx_enabled INTEGER NOT NULL DEFAULT 1,
                typing_sfx_enabled INTEGER NOT NULL DEFAULT 1,
                default_volume REAL NOT NULL DEFAULT 0.65
            );

            CREATE TABLE IF NOT EXISTS birthday_wishes (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                heading TEXT NOT NULL DEFAULT '',
                subtitle TEXT NOT NULL DEFAULT '',
                body TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS cake_options (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                cake_key TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                style_preset TEXT NOT NULL DEFAULT 'chocolate-eclipse',
                custom_image_url TEXT NOT NULL DEFAULT '',
                is_selected INTEGER NOT NULL DEFAULT 0,
                allow_recipient_choice INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS balloon_messages (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                color TEXT NOT NULL DEFAULT '#EC2380',
                emoji TEXT NOT NULL DEFAULT '🎈',
                message TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS surprise_content (
                project_id TEXT PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
                style TEXT NOT NULL DEFAULT 'mystery-machine' CHECK (style IN ('mystery-machine', 'gift-box')),
                title TEXT NOT NULL DEFAULT 'A Special Surprise Just For You',
                subtitle TEXT NOT NULL DEFAULT 'Tap to uncover what is waiting inside!',
                reveal_heading TEXT NOT NULL DEFAULT 'Surprise Unlocked!',
                reveal_message TEXT NOT NULL DEFAULT '',
                reveal_image_url TEXT NOT NULL DEFAULT '',
                slot_symbols TEXT NOT NULL DEFAULT '["🎂","✨","🎁","🎈","💖","🌟"]'
            );

            CREATE TABLE IF NOT EXISTS gallery_photos (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                file_path TEXT NOT NULL,
                public_url TEXT NOT NULL,
                thumbnail_url TEXT NOT NULL DEFAULT '',
                caption TEXT NOT NULL DEFAULT '',
                memory_date TEXT NOT NULL DEFAULT '',
                sticker TEXT NOT NULL DEFAULT '✨',
                width INTEGER NULL,
                height INTEGER NULL,
                layout_style TEXT NOT NULL DEFAULT 'parallelogram-timeline',
                focal_point TEXT NOT NULL DEFAULT 'center',
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS videos (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                file_path TEXT NOT NULL,
                public_url TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                caption TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'memories' CHECK (category IN ('memories', 'wishes')),
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS letters (
                project_id TEXT PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
                heading TEXT NOT NULL DEFAULT 'A Little Letter For You',
                opening_line TEXT NOT NULL DEFAULT '',
                body TEXT NOT NULL DEFAULT '',
                closing_line TEXT NOT NULL DEFAULT '',
                signature TEXT NOT NULL DEFAULT '',
                letter_date TEXT NOT NULL DEFAULT '',
                typing_speed TEXT NOT NULL DEFAULT 'natural' CHECK (typing_speed IN ('slow', 'natural', 'fast'))
            );

            CREATE TABLE IF NOT EXISTS music_tracks (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                file_path TEXT NOT NULL,
                public_url TEXT NOT NULL,
                title TEXT NOT NULL,
                section_key TEXT NOT NULL DEFAULT 'global',
                volume REAL NOT NULL DEFAULT 0.65,
                is_active INTEGER NOT NULL DEFAULT 1,
                is_primary INTEGER NOT NULL DEFAULT 0,
                loop_enabled INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sfx_tracks (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                event_key TEXT NOT NULL,
                file_path TEXT NOT NULL,
                public_url TEXT NOT NULL,
                title TEXT NOT NULL,
                volume REAL NOT NULL DEFAULT 0.75,
                is_enabled INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                UNIQUE(project_id, event_key)
            );

            CREATE TABLE IF NOT EXISTS publication_records (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
                slug TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                published_by TEXT NOT NULL REFERENCES users(id),
                published_at TEXT NOT NULL
            );
            """
        )
        # Safe additive migrations for existing SQLite databases
        u_cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "role" not in u_cols:
            conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'manager'")
            first_user = conn.execute("SELECT id FROM users ORDER BY created_at ASC LIMIT 1").fetchone()
            if first_user:
                conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (first_user["id"],))
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(music_tracks)").fetchall()}
        if "is_primary" not in cols:
            conn.execute("ALTER TABLE music_tracks ADD COLUMN is_primary INTEGER NOT NULL DEFAULT 0")
        if "loop_enabled" not in cols:
            conn.execute("ALTER TABLE music_tracks ADD COLUMN loop_enabled INTEGER NOT NULL DEFAULT 1")
        s_cols = {row["name"] for row in conn.execute("PRAGMA table_info(project_settings)").fetchall()}
        if "song_slide_config" not in s_cols:
            conn.execute("ALTER TABLE project_settings ADD COLUMN song_slide_config TEXT NOT NULL DEFAULT '{}'")
        gp_cols = {row["name"] for row in conn.execute("PRAGMA table_info(gallery_photos)").fetchall()}
        if "focal_point" not in gp_cols:
            conn.execute("ALTER TABLE gallery_photos ADD COLUMN focal_point TEXT NOT NULL DEFAULT 'center'")
        v_cols = {row["name"] for row in conn.execute("PRAGMA table_info(videos)").fetchall()}
        if "category" not in v_cols:
            conn.execute("ALTER TABLE videos ADD COLUMN category TEXT NOT NULL DEFAULT 'memories'")


def create_default_project_children(
    conn: sqlite3.Connection,
    project_id: str,
    recipient_name: str = "",
    creator_name: str = "",
) -> None:
    conn.execute(
        """
        INSERT INTO project_settings (
            project_id, theme_config, animation_config, section_order,
            intro_config, final_config, song_slide_config,
            music_enabled, sfx_enabled, typing_sfx_enabled, default_volume
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 0.65)
        """,
        (
            project_id,
            json.dumps(DEFAULT_THEME_CONFIG),
            json.dumps(DEFAULT_ANIMATION_CONFIG),
            json.dumps(DEFAULT_SECTION_ORDER),
            json.dumps(DEFAULT_INTRO_CONFIG),
            json.dumps(DEFAULT_FINAL_CONFIG),
            json.dumps(DEFAULT_SONG_SLIDE_CONFIG),
        ),
    )

    conn.execute(
        """
        INSERT INTO birthday_wishes (id, project_id, heading, subtitle, body, image_url, sort_order)
        VALUES (?, ?, ?, ?, ?, '', 0)
        """,
        (
            str(uuid.uuid4()),
            project_id,
            "Happy Birthday to an incredible soul!",
            "Here is to celebrating the warmth, laughter, and light you bring everywhere.",
            "Every single memory we share is one I treasure deeply. Today is all about celebrating you!",
        ),
    )

    for idx, cake in enumerate(DEFAULT_CAKE_CATALOG):
        conn.execute(
            """
            INSERT INTO cake_options (
                id, project_id, cake_key, name, description, style_preset,
                custom_image_url, is_selected, allow_recipient_choice, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 1, ?)
            """,
            (
                str(uuid.uuid4()),
                project_id,
                cake["cake_key"],
                cake["name"],
                cake["description"],
                cake["style_preset"],
                1 if idx == 0 else 0,
                idx,
            ),
        )

    default_balloons = [
        ("#EC2380", "🎈", "You show up when it counts, every single time."),
        ("#F59E0B", "✨", "You make ordinary days feel like my favorite memories."),
        ("#8B5CF6", "💛", "Thank you for always celebrating my wins like your own."),
        ("#38BDF8", "🌟", "You remember the tiny details no one else notices."),
    ]
    for idx, (color, emoji, msg) in enumerate(default_balloons):
        conn.execute(
            """
            INSERT INTO balloon_messages (id, project_id, color, emoji, message, sort_order)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), project_id, color, emoji, msg, idx),
        )

    conn.execute(
        """
        INSERT INTO surprise_content (
            project_id, style, title, subtitle, reveal_heading, reveal_message, reveal_image_url, slot_symbols
        ) VALUES (?, 'mystery-machine', ?, ?, ?, ?, '', ?)
        """,
        (
            project_id,
            "Your Birthday Mystery Surprise",
            "Spin the reels or open the box to unlock a special treat!",
            "A Little Birthday Promise ✨",
            "Redeemable anytime: one coffee & dessert date, zero excuses, my treat!",
            json.dumps(["🎂", "✨", "🎁", "🎈", "💛", "🌟"]),
        ),
    )

    conn.execute(
        """
        INSERT INTO letters (
            project_id, heading, opening_line, body, closing_line, signature, letter_date, typing_speed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'natural')
        """,
        (
            project_id,
            "A Little Letter For You",
            f"Dear {recipient_name or 'Friend'},",
            "",
            "Always cheering the loudest for you,",
            creator_name or "Your Best Friend",
            "",
        ),
    )
