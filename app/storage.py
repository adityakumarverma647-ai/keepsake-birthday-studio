import os
import re
import shutil
import uuid
from io import BytesIO
from pathlib import Path
from typing import Dict, Optional, Tuple

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from app.config import MAX_AUDIO_BYTES, MAX_PHOTO_BYTES, MAX_VIDEO_BYTES, STORAGE_ROOT

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v"}
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a", ".aac"}


def project_storage_dir(project_id: str) -> Path:
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", project_id)
    if not safe_id:
        raise ValueError("Invalid project ID")
    return STORAGE_ROOT / "birthday-projects" / safe_id


def ensure_project_media_dirs(project_id: str) -> Path:
    base = project_storage_dir(project_id)
    for sub in ("photos", "thumbs", "videos", "music", "sfx", "song_slide", "cakes"):
        (base / sub).mkdir(parents=True, exist_ok=True)
    return base


def _safe_ext(filename: Optional[str], allowed: set[str]) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext or 'unknown'}'. Allowed: {', '.join(sorted(allowed))}",
        )
    return ext


async def _read_limited(file: UploadFile, max_bytes: int, label: str) -> bytes:
    chunks = []
    total = 0
    while True:
        chunk = await file.read(1024 * 512)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"{label} exceeds the {max_bytes // (1024 * 1024)}MB size limit.",
            )
        chunks.append(chunk)
    if total == 0:
        raise HTTPException(status_code=400, detail=f"Uploaded {label.lower()} file is empty.")
    return b"".join(chunks)


async def save_project_image(
    project_id: str,
    file: UploadFile,
    kind: str = "photos",
) -> Dict[str, object]:
    if kind not in {"photos", "cakes"}:
        raise ValueError("Invalid image kind")
    ext = _safe_ext(file.filename, ALLOWED_IMAGE_EXTS)
    raw = await _read_limited(file, MAX_PHOTO_BYTES, "Image")

    try:
        with Image.open(BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            width, height = img.size

            base = ensure_project_media_dirs(project_id)
            file_id = uuid.uuid4().hex[:16]
            filename = f"{file_id}{ext}"
            dest_path = base / kind / filename

            # Save oriented image cleanly while preserving original format & aspect ratio
            save_format = "JPEG" if ext in {".jpg", ".jpeg"} else ("PNG" if ext == ".png" else "WEBP")
            if save_format == "JPEG" and img.mode not in ("RGB", "L"):
                img_to_save = img.convert("RGB")
            else:
                img_to_save = img
            img_to_save.save(dest_path, format=save_format, quality=92)

            thumb_url = ""
            if kind == "photos":
                thumb = img_to_save.copy()
                thumb.thumbnail((720, 720), Image.Resampling.LANCZOS)
                thumb_name = f"{file_id}_thumb.webp"
                thumb_path = base / "thumbs" / thumb_name
                if thumb.mode not in ("RGB", "RGBA"):
                    thumb = thumb.convert("RGB")
                thumb.save(thumb_path, format="WEBP", quality=82)
                thumb_url = f"/media/{project_id}/thumbs/{thumb_name}"

            return {
                "file_path": f"{kind}/{filename}",
                "public_url": f"/media/{project_id}/{kind}/{filename}",
                "thumbnail_url": thumb_url or f"/media/{project_id}/{kind}/{filename}",
                "width": width,
                "height": height,
            }
    except UnidentifiedImageError:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")


async def save_project_video(project_id: str, file: UploadFile) -> Dict[str, str]:
    ext = _safe_ext(file.filename, ALLOWED_VIDEO_EXTS)
    raw = await _read_limited(file, MAX_VIDEO_BYTES, "Video")
    base = ensure_project_media_dirs(project_id)
    filename = f"{uuid.uuid4().hex[:16]}{ext}"
    dest = base / "videos" / filename
    dest.write_bytes(raw)
    return {
        "file_path": f"videos/{filename}",
        "public_url": f"/media/{project_id}/videos/{filename}",
    }


async def save_project_audio(project_id: str, file: UploadFile, subdir: str = "music") -> Dict[str, object]:
    if subdir not in {"music", "sfx", "song_slide"}:
        raise ValueError("Invalid audio subdir")
    ext = _safe_ext(file.filename, ALLOWED_AUDIO_EXTS)
    limit = MAX_AUDIO_BYTES if subdir in {"music", "song_slide"} else 5 * 1024 * 1024
    label = "Audio" if subdir in {"music", "song_slide"} else "Sound effect"
    raw = await _read_limited(file, limit, label)
    base = ensure_project_media_dirs(project_id)
    filename = f"{uuid.uuid4().hex[:16]}{ext}"
    dest = base / subdir / filename
    dest.write_bytes(raw)
    return {
        "file_path": f"{subdir}/{filename}",
        "public_url": f"/media/{project_id}/{subdir}/{filename}",
        "size_bytes": len(raw),
    }


def get_project_audio_usage(project_id: str) -> Dict[str, int]:
    base = project_storage_dir(project_id)
    used_bytes = 0
    for sub in ("music", "sfx", "song_slide"):
        folder = base / sub
        if folder.exists():
            for p in folder.iterdir():
                if p.is_file():
                    used_bytes += p.stat().st_size
    return {
        "used_bytes": used_bytes,
        "max_track_bytes": MAX_AUDIO_BYTES,
        "max_sfx_bytes": 5 * 1024 * 1024,
    }


def resolve_media_file(project_id: str, kind: str, filename: str) -> Path:
    if kind not in {"photos", "thumbs", "videos", "music", "sfx", "song_slide", "cakes"}:
        raise HTTPException(status_code=404, detail="Media category not found.")
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename.")
    target = (project_storage_dir(project_id) / kind / filename).resolve()
    base = project_storage_dir(project_id).resolve()
    if not str(target).startswith(str(base)) or not target.is_file():
        raise HTTPException(status_code=404, detail="Media file not found.")
    return target


def delete_relative_media(project_id: str, relative_path: str) -> None:
    if not relative_path:
        return
    base = project_storage_dir(project_id).resolve()
    target = (base / relative_path).resolve()
    if str(target).startswith(str(base)) and target.is_file():
        target.unlink(missing_ok=True)


def delete_project_media(project_id: str) -> None:
    base = project_storage_dir(project_id)
    if base.exists() and base.is_dir():
        shutil.rmtree(base, ignore_errors=True)


def copy_project_media(src_project_id: str, dst_project_id: str) -> None:
    src = project_storage_dir(src_project_id)
    dst = project_storage_dir(dst_project_id)
    if src.exists() and src.is_dir():
        shutil.copytree(src, dst, dirs_exist_ok=True)
    else:
        ensure_project_media_dirs(dst_project_id)


def rewrite_media_url(url: str, src_project_id: str, dst_project_id: str) -> str:
    if not url:
        return url
    return url.replace(f"/media/{src_project_id}/", f"/media/{dst_project_id}/")
