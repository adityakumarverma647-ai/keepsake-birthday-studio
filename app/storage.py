import mimetypes
import os
import re
import shutil
import uuid
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import threading
import time
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from app import config as app_config

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_VIDEO_EXTS = {".mp4", ".webm", ".mov", ".m4v"}
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a", ".aac"}
MEDIA_SUBDIRS = ("photos", "thumbs", "videos", "music", "sfx", "song_slide", "cakes")


def is_supabase_storage_enabled() -> bool:
    return bool(app_config.SUPABASE_URL and app_config.SUPABASE_SECRET_KEY)


def _safe_project_id(project_id: str) -> str:
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", project_id)
    if not safe_id:
        raise ValueError("Invalid project ID")
    return safe_id


def _object_key(project_id: str, relative_path: str) -> str:
    clean_rel = relative_path.lstrip("/").replace("\\", "/")
    return f"birthday-projects/{_safe_project_id(project_id)}/{clean_rel}"


def _supabase_headers(content_type: Optional[str] = None, upsert: bool = False) -> Dict[str, str]:
    return app_config.build_supabase_secret_headers(
        app_config.SUPABASE_SECRET_KEY,
        content_type=content_type,
        upsert=upsert,
    )


def _guess_mime(filename: str, fallback: str = "application/octet-stream") -> str:
    guessed, _ = mimetypes.guess_type(filename)
    return guessed or fallback


def _encode_key_path(key: str) -> str:
    return "/".join(quote(part, safe="") for part in key.split("/"))


def _upload_bytes_supabase(object_key: str, raw: bytes, content_type: str) -> None:
    bucket = quote(app_config.SUPABASE_STORAGE_BUCKET, safe="")
    url = f"{app_config.SUPABASE_URL}/storage/v1/object/{bucket}/{_encode_key_path(object_key)}"
    with httpx.Client(timeout=120.0) as client:
        res = client.post(
            url,
            content=raw,
            headers=_supabase_headers(content_type=content_type, upsert=True),
        )
    if res.status_code == 413:
        raise HTTPException(
            status_code=413,
            detail="Uploaded file exceeds your Supabase Storage file size limit.",
        )
    if res.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Supabase Storage upload failed ({res.status_code}): {res.text}",
        )


def _list_supabase_prefix(prefix: str) -> List[Dict[str, object]]:
    bucket = quote(app_config.SUPABASE_STORAGE_BUCKET, safe="")
    url = f"{app_config.SUPABASE_URL}/storage/v1/object/list/{bucket}"
    try:
        with httpx.Client(timeout=20.0) as client:
            res = client.post(
                url,
                json={"prefix": prefix, "limit": 1000, "offset": 0},
                headers=_supabase_headers(content_type="application/json"),
            )
        if res.status_code >= 400 or not isinstance(res.json(), list):
            return []
        return res.json()
    except (httpx.HTTPError, ValueError):
        return []


def _delete_supabase_keys(keys: List[str]) -> None:
    if not keys:
        return
    bucket = quote(app_config.SUPABASE_STORAGE_BUCKET, safe="")
    url = f"{app_config.SUPABASE_URL}/storage/v1/object/{bucket}"
    with httpx.Client(timeout=20.0) as client:
        client.request(
            "DELETE",
            url,
            json={"prefixes": keys},
            headers=_supabase_headers(content_type="application/json"),
        )


def create_signed_media_url(
    project_id: str,
    kind: str,
    filename: str,
    expires_in: int = 3600,
) -> str:
    if kind not in set(MEDIA_SUBDIRS):
        raise HTTPException(status_code=404, detail="Media category not found.")
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename.")
    key = _object_key(project_id, f"{kind}/{filename}")
    bucket = quote(app_config.SUPABASE_STORAGE_BUCKET, safe="")
    url = f"{app_config.SUPABASE_URL}/storage/v1/object/sign/{bucket}/{_encode_key_path(key)}"
    with httpx.Client(timeout=15.0) as client:
        res = client.post(
            url,
            json={"expiresIn": expires_in},
            headers=_supabase_headers(content_type="application/json"),
        )
    if res.status_code == 404 or res.status_code == 400:
        raise HTTPException(status_code=404, detail="Media file not found.")
    if res.status_code >= 400:
        raise HTTPException(status_code=502, detail="Unable to sign media URL from storage.")
    data = res.json()
    signed = data.get("signedURL") or data.get("signedUrl") or ""
    if not signed:
        raise HTTPException(status_code=502, detail="Storage did not return a signed media URL.")
    if signed.startswith("http"):
        return signed
    if not signed.startswith("/"):
        signed = "/" + signed
    if signed.startswith("/storage/v1"):
        return f"{app_config.SUPABASE_URL}{signed}"
    return f"{app_config.SUPABASE_URL}/storage/v1{signed}"


def upload_local_file_to_supabase_storage(project_id: str, relative_path: str, local_path: Path) -> None:
    if not is_supabase_storage_enabled():
        raise RuntimeError("Supabase Storage is not configured.")
    mime = _guess_mime(local_path.name)
    _upload_bytes_supabase(_object_key(project_id, relative_path), local_path.read_bytes(), mime)


def project_storage_dir(project_id: str) -> Path:
    return app_config.STORAGE_ROOT / "birthday-projects" / _safe_project_id(project_id)


def ensure_project_media_dirs(project_id: str) -> Path:
    base = project_storage_dir(project_id)
    if is_supabase_storage_enabled():
        return base
    for sub in MEDIA_SUBDIRS:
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
    raw = await _read_limited(file, app_config.MAX_PHOTO_BYTES, "Image")

    try:
        with Image.open(BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            width, height = img.size

            file_id = uuid.uuid4().hex[:16]
            filename = f"{file_id}{ext}"

            save_format = "JPEG" if ext in {".jpg", ".jpeg"} else ("PNG" if ext == ".png" else "WEBP")
            if save_format == "JPEG" and img.mode not in ("RGB", "L"):
                img_to_save = img.convert("RGB")
            else:
                img_to_save = img

            orig_buf = BytesIO()
            img_to_save.save(orig_buf, format=save_format, quality=92)
            orig_bytes = orig_buf.getvalue()

            thumb_bytes = b""
            thumb_name = ""
            if kind == "photos":
                thumb = img_to_save.copy()
                thumb.thumbnail((720, 720), Image.Resampling.LANCZOS)
                thumb_name = f"{file_id}_thumb.webp"
                if thumb.mode not in ("RGB", "RGBA"):
                    thumb = thumb.convert("RGB")
                thumb_buf = BytesIO()
                thumb.save(thumb_buf, format="WEBP", quality=82)
                thumb_bytes = thumb_buf.getvalue()

            if is_supabase_storage_enabled():
                tasks = [
                    (_object_key(project_id, f"{kind}/{filename}"), orig_bytes, _guess_mime(filename, "image/jpeg"))
                ]
                thumb_url = ""
                if thumb_bytes and thumb_name:
                    tasks.append((_object_key(project_id, f"thumbs/{thumb_name}"), thumb_bytes, "image/webp"))
                    thumb_url = f"/media/{project_id}/thumbs/{thumb_name}"
                if len(tasks) == 2:
                    with ThreadPoolExecutor(max_workers=2) as pool:
                        list(pool.map(lambda args: _upload_bytes_supabase(*args), tasks))
                else:
                    _upload_bytes_supabase(*tasks[0])
            else:
                base = ensure_project_media_dirs(project_id)
                (base / kind / filename).write_bytes(orig_bytes)
                thumb_url = ""
                if thumb_bytes and thumb_name:
                    (base / "thumbs" / thumb_name).write_bytes(thumb_bytes)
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
    raw = await _read_limited(file, app_config.MAX_VIDEO_BYTES, "Video")
    filename = f"{uuid.uuid4().hex[:16]}{ext}"

    if is_supabase_storage_enabled():
        _upload_bytes_supabase(
            _object_key(project_id, f"videos/{filename}"),
            raw,
            _guess_mime(filename, "video/mp4"),
        )
    else:
        base = ensure_project_media_dirs(project_id)
        (base / "videos" / filename).write_bytes(raw)

    return {
        "file_path": f"videos/{filename}",
        "public_url": f"/media/{project_id}/videos/{filename}",
    }


async def save_project_audio(project_id: str, file: UploadFile, subdir: str = "music") -> Dict[str, object]:
    if subdir not in {"music", "sfx", "song_slide"}:
        raise ValueError("Invalid audio subdir")
    ext = _safe_ext(file.filename, ALLOWED_AUDIO_EXTS)
    limit = app_config.MAX_AUDIO_BYTES if subdir in {"music", "song_slide"} else 5 * 1024 * 1024
    label = "Audio" if subdir in {"music", "song_slide"} else "Sound effect"
    raw = await _read_limited(file, limit, label)
    filename = f"{uuid.uuid4().hex[:16]}{ext}"

    if is_supabase_storage_enabled():
        _upload_bytes_supabase(
            _object_key(project_id, f"{subdir}/{filename}"),
            raw,
            _guess_mime(filename, "audio/mpeg"),
        )
        invalidate_audio_usage_cache(project_id)
    else:
        base = ensure_project_media_dirs(project_id)
        (base / subdir / filename).write_bytes(raw)

    return {
        "file_path": f"{subdir}/{filename}",
        "public_url": f"/media/{project_id}/{subdir}/{filename}",
        "size_bytes": len(raw),
    }


_AUDIO_USAGE_CACHE: Dict[str, Tuple[float, Dict[str, int]]] = {}
_AUDIO_USAGE_LOCK = threading.Lock()
_AUDIO_USAGE_TTL = 60.0


def invalidate_audio_usage_cache(project_id: str) -> None:
    try:
        safe_id = _safe_project_id(project_id)
    except ValueError:
        return
    with _AUDIO_USAGE_LOCK:
        _AUDIO_USAGE_CACHE.pop(safe_id, None)


def get_project_audio_usage(project_id: str, *, bypass_cache: bool = False) -> Dict[str, int]:
    used_bytes = 0
    if is_supabase_storage_enabled():
        safe_id = _safe_project_id(project_id)
        now = time.monotonic()
        if not bypass_cache:
            with _AUDIO_USAGE_LOCK:
                cached = _AUDIO_USAGE_CACHE.get(safe_id)
                if cached and (now - cached[0]) < _AUDIO_USAGE_TTL:
                    return dict(cached[1])

        bucket = quote(app_config.SUPABASE_STORAGE_BUCKET, safe="")
        url = f"{app_config.SUPABASE_URL}/storage/v1/object/list/{bucket}"
        headers = _supabase_headers(content_type="application/json")

        def _sum_prefix(client: httpx.Client, sub: str) -> int:
            try:
                res = client.post(
                    url,
                    json={"prefix": f"birthday-projects/{safe_id}/{sub}", "limit": 1000, "offset": 0},
                    headers=headers,
                )
                if res.status_code >= 400 or not isinstance(res.json(), list):
                    return 0
                sub_total = 0
                for item in res.json():
                    meta = item.get("metadata") if isinstance(item, dict) else None
                    if isinstance(meta, dict) and meta.get("size"):
                        sub_total += int(meta["size"])
                return sub_total
            except (httpx.HTTPError, ValueError):
                return 0

        with httpx.Client(timeout=20.0) as client:
            with ThreadPoolExecutor(max_workers=3) as pool:
                used_bytes = sum(pool.map(lambda sub: _sum_prefix(client, sub), ("music", "sfx", "song_slide")))

        result = {
            "used_bytes": used_bytes,
            "max_track_bytes": app_config.MAX_AUDIO_BYTES,
            "max_sfx_bytes": 5 * 1024 * 1024,
        }
        with _AUDIO_USAGE_LOCK:
            _AUDIO_USAGE_CACHE[safe_id] = (time.monotonic(), dict(result))
        return result
    else:
        base = project_storage_dir(project_id)
        for sub in ("music", "sfx", "song_slide"):
            folder = base / sub
            if folder.exists():
                for p in folder.iterdir():
                    if p.is_file():
                        used_bytes += p.stat().st_size
    return {
        "used_bytes": used_bytes,
        "max_track_bytes": app_config.MAX_AUDIO_BYTES,
        "max_sfx_bytes": 5 * 1024 * 1024,
    }


def resolve_media_file(project_id: str, kind: str, filename: str) -> Path:
    if kind not in set(MEDIA_SUBDIRS):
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
    if is_supabase_storage_enabled():
        _delete_supabase_keys([_object_key(project_id, relative_path)])
        invalidate_audio_usage_cache(project_id)
        return
    base = project_storage_dir(project_id).resolve()
    target = (base / relative_path).resolve()
    if str(target).startswith(str(base)) and target.is_file():
        target.unlink(missing_ok=True)


def delete_project_media(project_id: str) -> None:
    if is_supabase_storage_enabled():
        safe_id = _safe_project_id(project_id)
        keys: List[str] = []
        for sub in MEDIA_SUBDIRS:
            prefix = f"birthday-projects/{safe_id}/{sub}"
            for item in _list_supabase_prefix(prefix):
                name = item.get("name") if isinstance(item, dict) else None
                if name:
                    keys.append(f"{prefix}/{name}")
        _delete_supabase_keys(keys)
        invalidate_audio_usage_cache(project_id)
        return
    base = project_storage_dir(project_id)
    if base.exists() and base.is_dir():
        shutil.rmtree(base, ignore_errors=True)


def copy_project_media(src_project_id: str, dst_project_id: str) -> None:
    if is_supabase_storage_enabled():
        src_safe = _safe_project_id(src_project_id)
        dst_safe = _safe_project_id(dst_project_id)
        bucket = app_config.SUPABASE_STORAGE_BUCKET
        url = f"{app_config.SUPABASE_URL}/storage/v1/object/copy"
        with httpx.Client(timeout=30.0) as client:
            for sub in MEDIA_SUBDIRS:
                prefix = f"birthday-projects/{src_safe}/{sub}"
                for item in _list_supabase_prefix(prefix):
                    name = item.get("name") if isinstance(item, dict) else None
                    if not name:
                        continue
                    client.post(
                        url,
                        json={
                            "bucketId": bucket,
                            "sourceKey": f"{prefix}/{name}",
                            "destinationKey": f"birthday-projects/{dst_safe}/{sub}/{name}",
                        },
                        headers=_supabase_headers(content_type="application/json"),
                    )
        return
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
