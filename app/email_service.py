"""Transactional email sender supporting SMTP and Resend HTTP API."""
from __future__ import annotations

import json
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage
from typing import List

from app import config


class EmailNotConfiguredError(RuntimeError):
    """Raised when no email provider environment variables are configured."""

    def __init__(self, missing_vars: List[str]):
        self.missing_vars = missing_vars
        super().__init__(
            "Email delivery is not configured on the server. Set "
            + ", ".join(missing_vars)
            + " in your .env file (or configure RESEND_API_KEY + EMAIL_FROM)."
        )


class EmailDeliveryError(RuntimeError):
    """Raised when an email provider rejects or fails to send a message."""


def get_email_provider_status() -> dict:
    """Return non-secret configuration diagnostics for password reset emails."""
    has_resend = bool(config.RESEND_API_KEY and config.EMAIL_FROM)
    has_smtp = bool(config.SMTP_HOST and config.EMAIL_FROM)
    if has_resend:
        return {"configured": True, "provider": "resend", "missing_vars": []}
    if has_smtp:
        return {"configured": True, "provider": "smtp", "missing_vars": []}

    missing = []
    if not config.SMTP_HOST and not config.RESEND_API_KEY:
        missing.extend(["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD"])
    if not config.EMAIL_FROM:
        missing.append("EMAIL_FROM")
    return {"configured": False, "provider": "none", "missing_vars": missing}


def _send_via_resend(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    payload = json.dumps(
        {
            "from": config.EMAIL_FROM,
            "to": [to_email],
            "subject": subject,
            "text": text_body,
            "html": html_body,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {config.RESEND_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "KeepsakeStudio/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status >= 400:
                raise EmailDeliveryError(f"Resend returned HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise EmailDeliveryError(f"Resend error ({exc.code}): {detail}") from exc
    except urllib.error.URLError as exc:
        raise EmailDeliveryError(f"Unable to reach Resend API: {exc.reason}") from exc


def _send_via_smtp(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = config.EMAIL_FROM
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    try:
        if config.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, context=context, timeout=15) as server:
                if config.SMTP_USER and config.SMTP_PASSWORD:
                    server.login(config.SMTP_USER, config.SMTP_PASSWORD)
                server.send_message(msg)
        else:
            with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as server:
                server.ehlo()
                if config.SMTP_USE_TLS:
                    server.starttls(context=context)
                    server.ehlo()
                if config.SMTP_USER and config.SMTP_PASSWORD:
                    server.login(config.SMTP_USER, config.SMTP_PASSWORD)
                server.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        raise EmailDeliveryError(f"SMTP delivery failed: {exc}") from exc


def send_password_reset_email(
    *,
    to_email: str,
    display_name: str,
    reset_url: str,
    expires_minutes: int,
) -> None:
    """Send a password reset email using the configured Resend or SMTP provider."""
    status = get_email_provider_status()
    if not status["configured"]:
        raise EmailNotConfiguredError(status["missing_vars"])

    safe_name = display_name.strip() or "Creator"
    subject = "Reset your Keepsake Studio password"
    text_body = (
        f"Hi {safe_name},\n\n"
        f"We received a request to reset your Keepsake Studio password.\n\n"
        f"Open this link to set a new password (expires in {expires_minutes} minutes):\n"
        f"{reset_url}\n\n"
        f"If you did not request this, you can safely ignore this email."
    )
    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#FFF7FA;border-radius:16px;border:1px solid #F9C6DC;color:#241421;">
      <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#EC2380;font-weight:700;margin:0 0 8px;">Keepsake Studio</p>
      <h2 style="margin:0 0 12px;font-size:22px;">Reset Your Password</h2>
      <p style="line-height:1.55;margin:0 0 18px;">Hi <strong>{safe_name}</strong>,<br/>Use the secure link below to set a new password for your Keepsake Studio account. This link expires in <strong>{expires_minutes} minutes</strong>.</p>
      <p style="margin:0 0 22px;">
        <a href="{reset_url}" style="display:inline-block;background:#EC2380;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">Reset Password</a>
      </p>
      <p style="font-size:12px;color:#6E626C;line-height:1.5;word-break:break-all;">Or copy and paste this URL into your browser:<br/>{reset_url}</p>
    </div>
    """

    if status["provider"] == "resend":
        _send_via_resend(to_email, subject, text_body, html_body)
    else:
        _send_via_smtp(to_email, subject, text_body, html_body)
