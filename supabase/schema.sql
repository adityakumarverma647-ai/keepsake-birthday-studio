-- ============================================================================
-- Personalized Birthday Surprise Platform — PostgreSQL / Supabase Schema
-- Covers all 12 core entities with project-level isolation and Row Level Security
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users (Creator Studio owners)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Birthday Projects (Root entity per generated birthday site)
CREATE TABLE IF NOT EXISTS birthday_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  recipient_name TEXT NOT NULL,
  recipient_nickname TEXT DEFAULT '',
  greeting_name TEXT DEFAULT '',
  creator_name TEXT NOT NULL DEFAULT '',
  relationship_category TEXT NOT NULL DEFAULT 'friends' CHECK (relationship_category IN ('friends', 'family', 'partner')),
  relationship_label TEXT NOT NULL DEFAULT 'Best friend',
  birthday_date TEXT DEFAULT '',
  age INTEGER NULL,
  thumbnail_url TEXT DEFAULT '',
  password_mode TEXT NOT NULL DEFAULT 'pin' CHECK (password_mode IN ('pin', 'keyword', 'password', 'none')),
  password_hint TEXT DEFAULT '',
  password_hash TEXT DEFAULT '',
  published_at TIMESTAMPTZ NULL,
  published_snapshot JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Project Settings (Theme, animations, section ordering, audio & intro settings)
CREATE TABLE IF NOT EXISTS project_settings (
  project_id UUID PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  animation_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  section_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  intro_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  final_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  song_slide_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  music_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sfx_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  typing_sfx_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_volume NUMERIC(3,2) NOT NULL DEFAULT 0.65
);

-- 4. Birthday Wishes (Personal Welcome & custom wish cards)
CREATE TABLE IF NOT EXISTS birthday_wishes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  heading TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  image_url TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 5. Cake Options
CREATE TABLE IF NOT EXISTS cake_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  cake_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  style_preset TEXT NOT NULL DEFAULT 'chocolate-eclipse',
  custom_image_url TEXT DEFAULT '',
  is_selected BOOLEAN NOT NULL DEFAULT FALSE,
  allow_recipient_choice BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 6. Balloon Messages
CREATE TABLE IF NOT EXISTS balloon_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  color TEXT NOT NULL DEFAULT '#EC2380',
  emoji TEXT NOT NULL DEFAULT '🎈',
  message TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 7. Surprise Content (Mystery Machine or Gift Box)
CREATE TABLE IF NOT EXISTS surprise_content (
  project_id UUID PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
  style TEXT NOT NULL DEFAULT 'mystery-machine' CHECK (style IN ('mystery-machine', 'gift-box')),
  title TEXT NOT NULL DEFAULT 'A Special Surprise Just For You',
  subtitle TEXT NOT NULL DEFAULT '',
  reveal_heading TEXT NOT NULL DEFAULT '',
  reveal_message TEXT NOT NULL DEFAULT '',
  reveal_image_url TEXT DEFAULT '',
  slot_symbols JSONB NOT NULL DEFAULT '["🎂","✨","🎁","🎈","💖","🌟"]'::jsonb
);

-- 8. Gallery Photos (Supports 50+ photos per project with aspect-ratio metadata)
CREATE TABLE IF NOT EXISTS gallery_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  thumbnail_url TEXT DEFAULT '',
  caption TEXT DEFAULT '',
  memory_date TEXT DEFAULT '',
  sticker TEXT DEFAULT '✨',
  width INTEGER NULL,
  height INTEGER NULL,
  layout_style TEXT NOT NULL DEFAULT 'parallelogram-timeline',
  focal_point TEXT NOT NULL DEFAULT 'center',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Videos
CREATE TABLE IF NOT EXISTS videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  title TEXT DEFAULT '',
  caption TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'memories' CHECK (category IN ('memories', 'wishes')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Letters
CREATE TABLE IF NOT EXISTS letters (
  project_id UUID PRIMARY KEY REFERENCES birthday_projects(id) ON DELETE CASCADE,
  heading TEXT NOT NULL DEFAULT 'For you',
  opening_line TEXT DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  closing_line TEXT DEFAULT '',
  signature TEXT DEFAULT '',
  letter_date TEXT DEFAULT '',
  typing_speed TEXT NOT NULL DEFAULT 'natural' CHECK (typing_speed IN ('slow', 'natural', 'fast'))
);

-- 11. Music
CREATE TABLE IF NOT EXISTS music_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  title TEXT NOT NULL,
  section_key TEXT NOT NULL DEFAULT 'global',
  volume NUMERIC(3,2) NOT NULL DEFAULT 0.65,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  loop_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11b. Custom Sound Effects (Optional per-event SFX)
CREATE TABLE IF NOT EXISTS sfx_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  file_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  title TEXT NOT NULL,
  volume NUMERIC(3,2) NOT NULL DEFAULT 0.75,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, event_key)
);

-- 12. Publication Records
CREATE TABLE IF NOT EXISTS publication_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES birthday_projects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  published_by UUID NOT NULL REFERENCES users(id),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================
ALTER TABLE birthday_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE birthday_wishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE cake_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE balloon_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE surprise_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE gallery_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE music_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE publication_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY owner_all_projects ON birthday_projects
  FOR ALL USING (auth.uid() = owner_id);

CREATE POLICY owner_all_settings ON project_settings
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_wishes ON birthday_wishes
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_cakes ON cake_options
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_balloons ON balloon_messages
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_surprise ON surprise_content
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_photos ON gallery_photos
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_videos ON videos
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_letters ON letters
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_music ON music_tracks
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

CREATE POLICY owner_all_publications ON publication_records
  FOR ALL USING (EXISTS (SELECT 1 FROM birthday_projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));
