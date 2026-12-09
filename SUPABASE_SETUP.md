# Keepsake Studio — Supabase Setup Guide

Follow these steps once to connect **Keepsake Studio** permanently to **Supabase Auth**, **Supabase PostgreSQL**, and **Supabase Storage**.

---

## 1. Run the Database & Storage Schema

1. Open your Supabase project dashboard (`https://supabase.com/dashboard`).
2. Go to **SQL Editor → New query**.
3. Copy and run the entire contents of [`supabase/schema.sql`](supabase/schema.sql) *(also mirrored at [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql))*.
4. Verify:
   - **Table Editor** shows all 14 tables (`users`, `password_reset_tokens`, `birthday_projects`, `project_settings`, `birthday_wishes`, `cake_options`, `balloon_messages`, `surprise_content`, `gallery_photos`, `videos`, `letters`, `music_tracks`, `sfx_tracks`, `publication_records`) with **RLS enabled**.
   - **Storage → Buckets** shows the **private** bucket `keepsake-media` (**Public = OFF**).

---

## 2. Configure Supabase Authentication URLs

1. Go to **Authentication → URL Configuration**:
   - **Site URL:** Your live domain (e.g. `https://your-service.onrender.com` or `https://keepsake-birthday-studio.netlify.app`).
   - **Redirect URLs:** Add:
     - `https://your-service.onrender.com/studio`
     - `https://your-service.onrender.com/studio/reset-password`
     - `http://127.0.0.1:8000/studio`
     - `http://127.0.0.1:8000/studio/reset-password`
2. *(Optional for Manager Signup)* In **Authentication → Providers → Email**:
   - If you want newly registered Managers to sign in immediately without waiting for an email confirmation click, toggle **Confirm email** OFF; otherwise keep it ON and configure SMTP below so confirmation/reset emails deliver reliably.
3. *(Recommended for Password Recovery)* Under **Project Settings → Authentication → SMTP Settings**, configure your custom SMTP sender (Gmail App Password, Brevo, or Resend) so **Forgot Password?** emails aren't capped by Supabase's small built-in email quota.

---

## 3. Collect Your Required Environment Variables

From **Supabase Dashboard**:

1. **Click `Connect` (top bar) → Connection String → Method: `Session pooler`** *(IPv4-compatible for Render Free)*:
   - Set `DATABASE_URL` to that URI (replace `[YOUR-PASSWORD]` with your Supabase DB password).
2. **Go to `Project Settings → API Keys`:**
   - Set `SUPABASE_URL` = Project URL (`https://<project-ref>.supabase.co`)
   - Set `SUPABASE_PUBLISHABLE_KEY` = Publishable (`sb_publishable_...` or `anon`) key
   - Set `SUPABASE_SECRET_KEY` = Secret (`sb_secret_...` or `service_role`) key *(keep strictly server-side; never expose in frontend JS or Git!)*
   - Set `SUPABASE_STORAGE_BUCKET` = `keepsake-media`
   - Set `SUPABASE_AUTH_ENABLED` = `true`

---

## 4. Migrate Your Existing Local Admin Account, Projects & Media

Before deploying or right after configuring `.env` locally:

1. Create a local `.env` (git-ignored) from `.env.example` containing your `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `APP_SECRET_KEY`.
2. Preview the migration safely first:
   ```powershell
   python scripts/migrate_to_supabase.py --dry-run
   ```
3. Run the idempotent migration (`ON CONFLICT DO NOTHING` — preserves existing Admin role & password hash and uploads all photos/videos/audio):
   ```powershell
   python scripts/migrate_to_supabase.py
   ```

Your existing Admin login (`adityakumarverma647@gmail.com`) will keep working with the **exact same password** — on first login after migration, the backend automatically syncs your existing Argon2 user into Supabase Auth while keeping your `role = 'admin'` intact.
