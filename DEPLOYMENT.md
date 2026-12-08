# Keepsake Studio — Production Deployment Guide

This guide explains how to deploy **Keepsake Studio** so your **Creator Studio**, **generated `/birthday/{slug}` links**, **access codes**, **music**, **photos**, **videos**, and **projects** work reliably in production without losing uploaded files on restart.

---

## 1. Architecture Overview (Important for Persistent Media)

Keepsake Studio consists of two parts:
1. **Static Frontend (`dist/`)**: Vanilla HTML, CSS, and ES modules built via `python scripts/build_static.py`.
2. **FastAPI Backend (`app/main.py`)**: Handles Creator Studio auth, password-protected guest links, SQLite/PostgreSQL persistence, and uploaded media streaming (`/api/*` and `/media/*`).

> **Why persistent backend storage matters:** Netlify only hosts static frontend assets (`dist/`). Uploaded photos, videos, audio tracks, and SQLite project records **must** live on a host with a persistent volume (such as **Render with Disk**, **Railway Volume**, or **Fly.io Volume**), or external storage such as **Supabase**.

---

## 2. Option A — Recommended: Netlify Frontend + Render/Railway Persistent Backend

Using Netlify's `/api/*` and `/media/*` proxy rules keeps cookies **same-origin**, avoids browser cross-site cookie blocking, and delivers fast global edge caching for UI assets.

### Step 1: Deploy the Backend (Render Example using `render.yaml`)
1. Push your repository to GitHub (make sure `data/`, `storage/`, and `.env` remain git-ignored).
2. In **Render**, click **New + -> Blueprint** (or **New Web Service**) and connect your GitHub repository.
3. Render automatically reads `render.yaml`:
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Persistent Disk:** Mounted at `/var/data` (`DATABASE_PATH=/var/data/birthday_studio.db`, `STORAGE_ROOT=/var/data/storage`)
4. Set environment variables in Render Dashboard:
   - `APP_SECRET_KEY`: Random 64-character hex string (`openssl rand -hex 32`)
   - `PUBLIC_BASE_URL`: Your public Netlify URL (e.g. `https://keepsake-studio.netlify.app`) so generated share links use your custom domain automatically.
   - `COOKIE_SECURE`: `true`
   - `ALLOWED_ORIGINS`: Your Netlify URL (optional when proxied via Netlify, required only for direct cross-origin API calls).
5. Copy your deployed backend URL (e.g. `https://keepsake-backend.onrender.com`).

### Step 2: Configure & Deploy Frontend on Netlify
1. Open [`netlify.toml`](netlify.toml) and replace `https://YOUR_BACKEND_HOST.onrender.com` in both `/api/*` and `/media/*` redirects with your actual Render/Railway backend URL:
   ```toml
   [[redirects]]
     from = "/api/*"
     to = "https://YOUR_ACTUAL_BACKEND.onrender.com/api/:splat"
     status = 200
     force = true

   [[redirects]]
     from = "/media/*"
     to = "https://YOUR_ACTUAL_BACKEND.onrender.com/media/:splat"
     status = 200
     force = true
   ```
2. Push this change to GitHub.
3. Log in to **Netlify** -> **Add new site** -> **Import an existing project** -> choose **GitHub** and select this repository.
4. Confirm Netlify build settings (automatically detected from `netlify.toml`):
   - **Build command:** `python scripts/build_static.py`
   - **Publish directory:** `dist`
5. Click **Deploy site**.

---

## 3. Option B — Single-Service Hosting (Render / Railway / VPS / Docker)

Because FastAPI directly serves `frontend/` at `/static` plus `/studio` and `/birthday/{slug}`, you can run **everything** from one service without Netlify:
- **Docker:** `docker build -t keepsake-studio .` and mount `/data` (`DATABASE_PATH=/data/birthday_studio.db`, `STORAGE_ROOT=/data/storage`).
- **Render / Railway:** Point your custom domain directly to the Web Service with the attached persistent disk.

---

## 4. Database & File Storage Persistence Checklist

- Never store `birthday_studio.db` or `storage/` inside an ephemeral container filesystem (`/tmp` or unmounted `/app`).
- Verify your mounted disk environment variables before creating live projects:
  ```env
  DATABASE_PATH=/var/data/birthday_studio.db
  STORAGE_ROOT=/var/data/storage
  ```
- Optional external cloud storage (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) can be provided via `.env` / host secrets for future cloud object extensions. Never expose `APP_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `frontend/` or `netlify.toml`.

---

## 5. Setting Up a Custom Domain on Netlify

1. In Netlify Dashboard -> **Site configuration** -> **Domain management** -> **Add a domain**.
2. Point your registrar DNS (`CNAME` for `www` / subdomain or Netlify DNS `A` record for apex domain).
3. Wait for automatic **Let's Encrypt HTTPS** provisioning.
4. Update `PUBLIC_BASE_URL=https://yourdomain.com` on your backend so every newly copied birthday link points to your custom domain.

---

## 6. Updating Your Deployed Website After Code Edits

1. Commit and push changes to your `main` branch (`git push`).
2. Netlify automatically runs `python scripts/build_static.py` and republishes `dist/`.
3. Your backend host redeploys `app/` while preserving `/var/data/birthday_studio.db` and `/var/data/storage` intact across restarts.

---

## 7. Post-Deployment Verification Steps

1. Open `https://your-site.netlify.app/studio` -> Create or sign in to your Creator Studio admin account.
2. Create a test birthday project, upload a photo, song, and custom slide text, and click **Publish**.
3. Open the generated `/birthday/{slug}` link in an incognito browser -> Enter the access code -> Confirm music plays, photos/videos load, cake selection/assembly/vertical slice separation works smoothly, and restart/redeploy backend once to confirm all data and media persist.
