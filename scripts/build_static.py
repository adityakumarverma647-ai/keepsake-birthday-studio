#!/usr/bin/env python3
"""
Static frontend builder for Keepsake Studio (Netlify / Cloudflare Pages / Vercel Static).

Copies `frontend/index.html` -> `dist/index.html` and `frontend/{css,js}` -> `dist/static/{css,js}`
so `/static/...` asset URLs resolve identically on static hosts while `/api/*` and `/media/*`
proxy to the persistent FastAPI backend (see `netlify.toml` and `DEPLOYMENT.md`).
"""
from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
DIST_DIR = ROOT / "dist"


def build_static() -> Path:
    if not FRONTEND_DIR.is_dir():
        raise FileNotFoundError(f"Frontend directory not found: {FRONTEND_DIR}")

    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    static_target = DIST_DIR / "static"
    static_target.mkdir(parents=True, exist_ok=True)

    # Copy SPA shell
    shutil.copy2(FRONTEND_DIR / "index.html", DIST_DIR / "index.html")

    # Copy static subdirectories (css, js, optional assets)
    for sub_name in ("css", "js", "assets"):
        src = FRONTEND_DIR / sub_name
        if src.is_dir():
            shutil.copytree(src, static_target / sub_name)

    return DIST_DIR


if __name__ == "__main__":
    out = build_static()
    files = sorted(p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file())
    print(f"Built {len(files)} static files in {out}:")
    for rel in files:
        print(f"  - {rel}")
