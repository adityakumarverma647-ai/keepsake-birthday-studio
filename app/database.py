import json
import queue
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Generator, Iterable, List, Optional, Sequence, Tuple

from app import config as app_config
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


def is_postgres_enabled() -> bool:
    return bool(app_config.DATABASE_URL)


def parse_json_col(raw: Any, fallback: Any) -> Any:
    """Safely decode JSON text (SQLite) or pre-parsed dict/list (Postgres JSONB)."""
    if raw is None or raw == "":
        return fallback
    if isinstance(raw, (dict, list)):
        return raw
    try:
        return json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return fallback


def _coerce_pg_value(val: Any) -> Any:
    if isinstance(val, uuid.UUID):
        return str(val)
    if isinstance(val, datetime):
        return val.isoformat()
    return val


def _translate_qmarks(sql: str) -> str:
    """Convert SQLite '?' placeholders outside string literals to PostgreSQL '%s'."""
    out: List[str] = []
    in_single = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'" and not in_single:
            in_single = True
            out.append(ch)
        elif ch == "'" and in_single:
            out.append(ch)
            if i + 1 < n and sql[i + 1] == "'":
                out.append("'")
                i += 1
            else:
                in_single = False
        elif ch == "?" and not in_single:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class _PgRow(dict):
    """Dict-like row matching sqlite3.Row indexing & .keys() interface."""


class _PgCursorWrapper:
    def __init__(self, cursor):
        self._cursor = cursor

    def _wrap(self, row: Optional[Dict[str, Any]]) -> Optional[_PgRow]:
        if row is None:
            return None
        return _PgRow({k: _coerce_pg_value(v) for k, v in row.items()})

    def fetchone(self) -> Optional[_PgRow]:
        return self._wrap(self._cursor.fetchone())

    def fetchall(self) -> List[_PgRow]:
        return [self._wrap(r) for r in self._cursor.fetchall() if r is not None]

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    def __iter__(self) -> Generator[_PgRow, None, None]:
        for r in self._cursor:
            wrapped = self._wrap(r)
            if wrapped is not None:
                yield wrapped


class _PgConnectionWrapper:
    def __init__(self, conn, release_fn=None):
        self._conn = conn
        self._release_fn = release_fn
        self._released = False

    def execute(self, sql: str, params: Sequence[Any] = ()) -> _PgCursorWrapper:
        translated = _translate_qmarks(sql)
        cur = self._conn.execute(translated, tuple(params) if params else ())
        return _PgCursorWrapper(cur)

    def executemany(self, sql: str, params_seq: Sequence[Sequence[Any]]) -> None:
        translated = _translate_qmarks(sql)
        with self._conn.cursor() as cur:
            cur.executemany(translated, [tuple(p) for p in params_seq])

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        if self._released:
            return
        self._released = True
        if self._release_fn is not None:
            self._release_fn(self._conn)
        else:
            self._conn.close()


class _PgConnectionPool:
    """Lightweight thread-safe LifoQueue connection pool built directly on psycopg v3."""

    def __init__(self, dsn: str, max_size: int = 6, max_age_seconds: float = 1800.0) -> None:
        self.dsn = dsn
        self.max_size = max_size
        self.max_age_seconds = max_age_seconds
        self._idle: "queue.LifoQueue[Tuple[Any, float]]" = queue.LifoQueue(maxsize=max_size)
        self._lock = threading.Lock()
        self._closed = False
        self.stats = {"created": 0, "reused": 0, "discarded": 0}

    def _is_healthy(self, conn: Any, created_at: float) -> bool:
        if conn.closed or conn.broken:
            return False
        if (time.monotonic() - created_at) > self.max_age_seconds:
            return False
        return True

    def acquire(self) -> Tuple[Any, float]:
        import psycopg
        from psycopg.rows import dict_row

        while True:
            try:
                conn, created_at = self._idle.get_nowait()
            except queue.Empty:
                break
            if self._is_healthy(conn, created_at):
                with self._lock:
                    self.stats["reused"] += 1
                return conn, created_at
            with self._lock:
                self.stats["discarded"] += 1
            try:
                conn.close()
            except Exception:
                pass

        conn = psycopg.connect(
            self.dsn,
            row_factory=dict_row,
            prepare_threshold=None,
            connect_timeout=10,
        )
        with self._lock:
            self.stats["created"] += 1
        return conn, time.monotonic()

    def release(self, conn: Any, created_at: float) -> None:
        if self._closed or conn.closed or conn.broken or (time.monotonic() - created_at) > self.max_age_seconds:
            with self._lock:
                self.stats["discarded"] += 1
            try:
                conn.close()
            except Exception:
                pass
            return

        try:
            # Roll back any uncommitted transaction state before returning to pool
            from psycopg.pq import TransactionStatus

            if conn.info.transaction_status != TransactionStatus.IDLE:
                conn.rollback()
            self._idle.put_nowait((conn, created_at))
        except Exception:
            try:
                conn.close()
            except Exception:
                pass

    def close_all(self) -> None:
        self._closed = True
        while True:
            try:
                conn, _ = self._idle.get_nowait()
            except queue.Empty:
                break
            try:
                conn.close()
            except Exception:
                pass


_pg_pool_lock = threading.Lock()
_pg_pool: Optional[_PgConnectionPool] = None


def _get_or_create_pg_pool() -> _PgConnectionPool:
    global _pg_pool
    current_dsn = app_config.DATABASE_URL
    with _pg_pool_lock:
        if _pg_pool is not None and (_pg_pool.dsn != current_dsn or _pg_pool._closed):
            _pg_pool.close_all()
            _pg_pool = None
        if _pg_pool is None:
            _pg_pool = _PgConnectionPool(current_dsn, max_size=6, max_age_seconds=1800.0)
        return _pg_pool


def close_db_pool() -> None:
    global _pg_pool
    with _pg_pool_lock:
        if _pg_pool is not None:
            _pg_pool.close_all()
            _pg_pool = None


def get_pg_pool_stats() -> Dict[str, Any]:
    with _pg_pool_lock:
        if _pg_pool is None:
            return {"active": False, "created": 0, "reused": 0, "discarded": 0, "idle": 0}
        return {
            "active": not _pg_pool._closed,
            "idle": _pg_pool._idle.qsize(),
            **_pg_pool.stats,
        }


def get_connection() -> Any:
    if is_postgres_enabled():
        pool = _get_or_create_pg_pool()
        raw_conn, created_at = pool.acquire()
        return _PgConnectionWrapper(raw_conn, release_fn=lambda c: pool.release(c, created_at))

    db_path = app_config.DATABASE_PATH
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def db_session() -> Generator[Any, None, None]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


_PG_DDL_STATEMENTS: Tuple[str, ...] = (
    'CREATE EXTENSION IF NOT EXISTS "pgcrypto"',
    """
    CREATE TABLE IF NOT EXISTS public.users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'manager' CHECK (role IN ('admin', 'manager')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.birthday_projects (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      slug TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
      recipient_name TEXT NOT NULL DEFAULT '',
      recipient_nickname TEXT NOT NULL DEFAULT '',
      greeting_name TEXT NOT NULL DEFAULT '',
      creator_name TEXT NOT NULL DEFAULT '',
      relationship_category TEXT NOT NULL DEFAULT 'friends' CHECK (relationship_category IN ('friends', 'family', 'partner')),
      relationship_label TEXT NOT NULL DEFAULT 'Best friend',
      birthday_date TEXT NOT NULL DEFAULT '',
      age INTEGER NULL,
      thumbnail_url TEXT NOT NULL DEFAULT '',
      password_mode TEXT NOT NULL DEFAULT 'pin' CHECK (password_mode IN ('pin', 'keyword', 'password', 'none')),
      password_hint TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      published_at TIMESTAMPTZ NULL,
      published_snapshot JSONB NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.project_settings (
      project_id UUID PRIMARY KEY REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      animation_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      section_order JSONB NOT NULL DEFAULT '[]'::jsonb,
      intro_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      final_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      song_slide_config JSONB NOT NULL DEFAULT '{}'::jsonb,
      music_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (music_enabled IN (0, 1)),
      sfx_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (sfx_enabled IN (0, 1)),
      typing_sfx_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (typing_sfx_enabled IN (0, 1)),
      default_volume REAL NOT NULL DEFAULT 0.65
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.birthday_wishes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      heading TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.cake_options (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      cake_key TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      style_preset TEXT NOT NULL DEFAULT 'chocolate-eclipse',
      custom_image_url TEXT NOT NULL DEFAULT '',
      is_selected SMALLINT NOT NULL DEFAULT 0 CHECK (is_selected IN (0, 1)),
      allow_recipient_choice SMALLINT NOT NULL DEFAULT 1 CHECK (allow_recipient_choice IN (0, 1)),
      sort_order INTEGER NOT NULL DEFAULT 0
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.balloon_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      color TEXT NOT NULL DEFAULT '#EC2380',
      emoji TEXT NOT NULL DEFAULT '🎈',
      message TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.surprise_content (
      project_id UUID PRIMARY KEY REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      style TEXT NOT NULL DEFAULT 'mystery-machine' CHECK (style IN ('mystery-machine', 'gift-box')),
      title TEXT NOT NULL DEFAULT 'A Special Surprise Just For You',
      subtitle TEXT NOT NULL DEFAULT '',
      reveal_heading TEXT NOT NULL DEFAULT '',
      reveal_message TEXT NOT NULL DEFAULT '',
      reveal_image_url TEXT NOT NULL DEFAULT '',
      slot_symbols JSONB NOT NULL DEFAULT '["🎂","✨","🎁","🎈","💛","🌟"]'::jsonb
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.gallery_photos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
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
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.videos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      public_url TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'memories' CHECK (category IN ('memories', 'wishes')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.letters (
      project_id UUID PRIMARY KEY REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      heading TEXT NOT NULL DEFAULT 'A Little Letter For You',
      opening_line TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      closing_line TEXT NOT NULL DEFAULT '',
      signature TEXT NOT NULL DEFAULT '',
      letter_date TEXT NOT NULL DEFAULT '',
      typing_speed TEXT NOT NULL DEFAULT 'natural' CHECK (typing_speed IN ('slow', 'natural', 'fast'))
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.music_tracks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      public_url TEXT NOT NULL,
      title TEXT NOT NULL,
      section_key TEXT NOT NULL DEFAULT 'global',
      volume REAL NOT NULL DEFAULT 0.65,
      is_active SMALLINT NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      is_primary SMALLINT NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
      loop_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (loop_enabled IN (0, 1)),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.sfx_tracks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      event_key TEXT NOT NULL,
      file_path TEXT NOT NULL,
      public_url TEXT NOT NULL,
      title TEXT NOT NULL,
      volume REAL NOT NULL DEFAULT 0.75,
      is_enabled SMALLINT NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(project_id, event_key)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.publication_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      published_by UUID NOT NULL REFERENCES public.users(id),
      published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS public.project_create_idempotency (
      owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      idempotency_key TEXT NOT NULL,
      project_id UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (owner_id, idempotency_key)
    )
    """,
    "ALTER TABLE public.project_create_idempotency ENABLE ROW LEVEL SECURITY",
    "DROP POLICY IF EXISTS owner_all_project_idempotency ON public.project_create_idempotency",
    "CREATE POLICY owner_all_project_idempotency ON public.project_create_idempotency FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id)",
    "CREATE INDEX IF NOT EXISTS idx_reset_tokens_hash ON public.password_reset_tokens(token_hash)",
    "CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.birthday_projects(owner_id, updated_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_projects_slug_status ON public.birthday_projects(slug, status)",
    "CREATE INDEX IF NOT EXISTS idx_photos_project_sort ON public.gallery_photos(project_id, sort_order)",
    "CREATE INDEX IF NOT EXISTS idx_videos_project_sort ON public.videos(project_id, sort_order)",
    "CREATE INDEX IF NOT EXISTS idx_music_project_primary ON public.music_tracks(project_id, is_primary DESC, created_at ASC)",
)


def init_db() -> None:
    if is_postgres_enabled():
        with db_session() as conn:
            has_idem = conn.execute(
                """
                SELECT COUNT(*) AS cnt
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN ('users', 'birthday_projects', 'project_create_idempotency')
                """
            ).fetchone()["cnt"]
            if has_idem < 3:
                for stmt in _PG_DDL_STATEMENTS:
                    conn.execute(stmt)
        return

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

            CREATE TABLE IF NOT EXISTS project_create_idempotency (
                owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                idempotency_key TEXT NOT NULL,
                project_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (owner_id, idempotency_key)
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

    cake_rows = [
        (
            str(uuid.uuid4()),
            project_id,
            cake["cake_key"],
            cake["name"],
            cake["description"],
            cake["style_preset"],
            1 if idx == 0 else 0,
            idx,
        )
        for idx, cake in enumerate(DEFAULT_CAKE_CATALOG)
    ]
    conn.executemany(
        """
        INSERT INTO cake_options (
            id, project_id, cake_key, name, description, style_preset,
            custom_image_url, is_selected, allow_recipient_choice, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, '', ?, 1, ?)
        """,
        cake_rows,
    )

    default_balloons = [
        ("#EC2380", "🎈", "You show up when it counts, every single time."),
        ("#F59E0B", "✨", "You make ordinary days feel like my favorite memories."),
        ("#8B5CF6", "💛", "Thank you for always celebrating my wins like your own."),
        ("#38BDF8", "🌟", "You remember the tiny details no one else notices."),
    ]
    balloon_rows = [
        (str(uuid.uuid4()), project_id, color, emoji, msg, idx)
        for idx, (color, emoji, msg) in enumerate(default_balloons)
    ]
    conn.executemany(
        """
        INSERT INTO balloon_messages (id, project_id, color, emoji, message, sort_order)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        balloon_rows,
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
