-- ============================================================================
-- Keepsake Studio — Supabase PostgreSQL Schema, Indexes, Storage & RLS
-- Safe to run multiple times (idempotent) in Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (Creator Studio admins & managers, linked to Supabase Auth user UUIDs)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'manager' CHECK (role IN ('admin', 'manager')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Password Reset Tokens (Fallback local token recovery audit & lifecycle)
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Birthday Projects (Root entity per personalized birthday website)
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
);

-- 4. Project Settings (Theme, animations, slide ordering, intro/final texts, song slide)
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
);

-- 5. Birthday Wishes
CREATE TABLE IF NOT EXISTS public.birthday_wishes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
  heading TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 6. Cake Options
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
);

-- 7. Balloon Messages
CREATE TABLE IF NOT EXISTS public.balloon_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
  color TEXT NOT NULL DEFAULT '#EC2380',
  emoji TEXT NOT NULL DEFAULT '🎈',
  message TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 8. Surprise Content (Mystery Machine or Gift Box)
CREATE TABLE IF NOT EXISTS public.surprise_content (
  project_id UUID PRIMARY KEY REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
  style TEXT NOT NULL DEFAULT 'mystery-machine' CHECK (style IN ('mystery-machine', 'gift-box')),
  title TEXT NOT NULL DEFAULT 'A Special Surprise Just For You',
  subtitle TEXT NOT NULL DEFAULT '',
  reveal_heading TEXT NOT NULL DEFAULT '',
  reveal_message TEXT NOT NULL DEFAULT '',
  reveal_image_url TEXT NOT NULL DEFAULT '',
  slot_symbols JSONB NOT NULL DEFAULT '["🎂","✨","🎁","🎈","💛","🌟"]'::jsonb
);

-- 9. Gallery Photos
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
);

-- 10. Videos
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
);

-- 11. Personal Letters
CREATE TABLE IF NOT EXISTS public.letters (
  project_id UUID PRIMARY KEY REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
  heading TEXT NOT NULL DEFAULT 'A Little Letter For You',
  opening_line TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  closing_line TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  letter_date TEXT NOT NULL DEFAULT '',
  typing_speed TEXT NOT NULL DEFAULT 'natural' CHECK (typing_speed IN ('slow', 'natural', 'fast'))
);

-- 12. Music Tracks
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
);

-- 13. Custom Sound Effects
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
);

-- 14. Publication Records
CREATE TABLE IF NOT EXISTS public.publication_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.birthday_projects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  published_by UUID NOT NULL REFERENCES public.users(id),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_reset_tokens_hash ON public.password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.birthday_projects(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_slug_status ON public.birthday_projects(slug, status);
CREATE INDEX IF NOT EXISTS idx_wishes_project_sort ON public.birthday_wishes(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_cakes_project_sort ON public.cake_options(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_balloons_project_sort ON public.balloon_messages(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_photos_project_sort ON public.gallery_photos(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_videos_project_sort ON public.videos(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_music_project_primary ON public.music_tracks(project_id, is_primary DESC, created_at ASC);

-- ============================================================================
-- Row Level Security (RLS) Policies — Private by Default
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.birthday_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.birthday_wishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cake_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.balloon_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surprise_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sfx_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_self_select ON public.users;
CREATE POLICY user_self_select ON public.users
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS user_self_update ON public.users;
CREATE POLICY user_self_update ON public.users
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS owner_all_projects ON public.birthday_projects;
CREATE POLICY owner_all_projects ON public.birthday_projects
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS owner_all_settings ON public.project_settings;
CREATE POLICY owner_all_settings ON public.project_settings
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_wishes ON public.birthday_wishes;
CREATE POLICY owner_all_wishes ON public.birthday_wishes
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_cakes ON public.cake_options;
CREATE POLICY owner_all_cakes ON public.cake_options
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_balloons ON public.balloon_messages;
CREATE POLICY owner_all_balloons ON public.balloon_messages
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_surprise ON public.surprise_content;
CREATE POLICY owner_all_surprise ON public.surprise_content
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_photos ON public.gallery_photos;
CREATE POLICY owner_all_photos ON public.gallery_photos
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_videos ON public.videos;
CREATE POLICY owner_all_videos ON public.videos
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_letters ON public.letters;
CREATE POLICY owner_all_letters ON public.letters
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_music ON public.music_tracks;
CREATE POLICY owner_all_music ON public.music_tracks
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_sfx ON public.sfx_tracks;
CREATE POLICY owner_all_sfx ON public.sfx_tracks
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS owner_all_publications ON public.publication_records;
CREATE POLICY owner_all_publications ON public.publication_records
  FOR ALL USING (EXISTS (SELECT 1 FROM public.birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

-- ============================================================================
-- Private Storage Bucket for Birthday Media (accessed via signed URLs)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('keepsake-media', 'keepsake-media', false)
ON CONFLICT (id) DO NOTHING;
