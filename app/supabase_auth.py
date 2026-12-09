"""Supabase GoTrue Auth client for persistent manager/admin registration, login, and password recovery."""
from __future__ import annotations

from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException

from app import config as app_config


class SupabaseAuthError(HTTPException):
    """HTTPException carrying clean upstream Supabase Auth error messages."""


def is_supabase_auth_enabled() -> bool:
    return bool(
        app_config.SUPABASE_AUTH_ENABLED
        and app_config.SUPABASE_URL
        and app_config.SUPABASE_PUBLISHABLE_KEY
        and app_config.SUPABASE_SECRET_KEY
    )


def _pub_headers() -> Dict[str, str]:
    return {
        "apikey": app_config.SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
    }


def _admin_headers() -> Dict[str, str]:
    return app_config.build_supabase_secret_headers(
        app_config.SUPABASE_SECRET_KEY,
        content_type="application/json",
    )


def _extract_error_msg(res: httpx.Response, fallback: str) -> str:
    try:
        data = res.json()
        return str(data.get("msg") or data.get("error_description") or data.get("message") or data.get("error") or fallback)
    except Exception:
        return fallback


def supabase_sign_in(email: str, password: str) -> Dict[str, Any]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/token?grant_type=password"
    with httpx.Client(timeout=15.0) as client:
        res = client.post(url, json={"email": email, "password": password}, headers=_pub_headers())
    if res.status_code >= 400:
        msg = _extract_error_msg(res, "Invalid email or password.")
        if "email not confirmed" in msg.lower():
            raise SupabaseAuthError(
                status_code=403,
                detail="Please confirm your email address before signing in.",
            )
        raise SupabaseAuthError(status_code=401, detail="Invalid email or password.")
    return res.json()


def supabase_sign_up(email: str, password: str, display_name: str, redirect_to: str = "") -> Dict[str, Any]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/signup"
    payload: Dict[str, Any] = {
        "email": email,
        "password": password,
        "data": {"display_name": display_name},
    }
    if redirect_to:
        payload["gotrue_meta_security"] = {}
    params = {"redirect_to": redirect_to} if redirect_to else None
    with httpx.Client(timeout=15.0) as client:
        res = client.post(url, params=params, json=payload, headers=_pub_headers())
    if res.status_code >= 400:
        msg = _extract_error_msg(res, "Unable to create account.")
        lower = msg.lower()
        if "already registered" in lower or "already exists" in lower:
            raise SupabaseAuthError(status_code=409, detail="An account with this email already exists.")
        raise SupabaseAuthError(status_code=400, detail=msg)

    data = res.json()
    user_obj = data.get("user") if isinstance(data, dict) else None
    # GoTrue obfuscates duplicate signups when email confirmation is enabled by returning identities=[]
    if isinstance(user_obj, dict) and isinstance(user_obj.get("identities"), list) and len(user_obj["identities"]) == 0:
        raise SupabaseAuthError(status_code=409, detail="An account with this email already exists.")
    return data


def supabase_admin_create_user(
    *,
    email: str,
    password: str,
    display_name: str,
    user_id: Optional[str] = None,
    email_confirm: bool = True,
) -> Dict[str, Any]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/admin/users"
    body: Dict[str, Any] = {
        "email": email,
        "password": password,
        "email_confirm": email_confirm,
        "user_metadata": {"display_name": display_name},
    }
    if user_id:
        body["id"] = user_id
    with httpx.Client(timeout=15.0) as client:
        res = client.post(url, json=body, headers=_admin_headers())
    if res.status_code >= 400:
        msg = _extract_error_msg(res, "Unable to provision user in Supabase Auth.")
        if "already" in msg.lower():
            raise SupabaseAuthError(status_code=409, detail="An account with this email already exists.")
        raise SupabaseAuthError(status_code=400, detail=msg)
    return res.json()


def supabase_admin_find_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/admin/users"
    target = email.strip().lower()
    with httpx.Client(timeout=15.0) as client:
        res = client.get(url, params={"page": 1, "per_page": 1000}, headers=_admin_headers())
    if res.status_code >= 400:
        return None
    users = res.json().get("users") or []
    for u in users:
        if (u.get("email") or "").strip().lower() == target:
            return u
    return None


def supabase_send_recovery_email(email: str, redirect_to: str) -> None:
    url = f"{app_config.SUPABASE_URL}/auth/v1/recover"
    with httpx.Client(timeout=15.0) as client:
        res = client.post(
            url,
            params={"redirect_to": redirect_to} if redirect_to else None,
            json={"email": email, "redirect_to": redirect_to},
            headers=_pub_headers(),
        )
    if res.status_code >= 400:
        msg = _extract_error_msg(res, "Unable to send password recovery email.")
        raise SupabaseAuthError(status_code=502, detail=msg)


def supabase_get_user_from_access_token(access_token: str) -> Optional[Dict[str, Any]]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/user"
    headers = {
        "apikey": app_config.SUPABASE_PUBLISHABLE_KEY,
        "Authorization": f"Bearer {access_token}",
    }
    with httpx.Client(timeout=15.0) as client:
        res = client.get(url, headers=headers)
    if res.status_code >= 400:
        return None
    return res.json()


def supabase_verify_recovery_token_hash(token_hash: str) -> str:
    url = f"{app_config.SUPABASE_URL}/auth/v1/verify"
    with httpx.Client(timeout=15.0) as client:
        res = client.post(
            url,
            json={"type": "recovery", "token_hash": token_hash},
            headers=_pub_headers(),
        )
    if res.status_code >= 400:
        raise SupabaseAuthError(
            status_code=400,
            detail="This password reset link is invalid or has expired. Please request a new one.",
        )
    data = res.json()
    token = data.get("access_token") or ""
    if not token:
        raise SupabaseAuthError(
            status_code=400,
            detail="This password reset link is invalid or has expired.",
        )
    return token


def supabase_update_password_with_access_token(access_token: str, new_password: str) -> Dict[str, Any]:
    url = f"{app_config.SUPABASE_URL}/auth/v1/user"
    headers = {
        "apikey": app_config.SUPABASE_PUBLISHABLE_KEY,
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    with httpx.Client(timeout=15.0) as client:
        res = client.put(url, json={"password": new_password}, headers=headers)
    if res.status_code >= 400:
        msg = _extract_error_msg(res, "This password reset link is invalid or has expired.")
        raise SupabaseAuthError(status_code=400, detail=msg)
    return res.json()
