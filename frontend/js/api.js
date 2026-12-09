export function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

export function makeClientKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function setButtonBusy(btn, busy, busyLabel = "Working...") {
  if (!btn) return;
  if (busy) {
    if (btn.dataset.busy === "1") return;
    btn.dataset.busy = "1";
    btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.style.opacity = "0.75";
    btn.textContent = busyLabel;
  } else {
    btn.disabled = false;
    btn.style.opacity = "";
    if (btn.dataset.origHtml !== undefined) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
    delete btn.dataset.busy;
  }
}

export async function withButtonLock(btn, busyLabel, fn) {
  if (btn && btn.dataset.busy === "1") return null;
  setButtonBusy(btn, true, busyLabel);
  try {
    return await fn();
  } finally {
    setButtonBusy(btn, false);
  }
}

let _cachedAuth = null;
let _cachedAuthTs = 0;
let _cachedCatalog = null;

export function invalidateStudioCache() {
  _cachedAuth = null;
  _cachedAuthTs = 0;
}

export async function getCachedAuthStatus(force = false) {
  const now = Date.now();
  if (!force && _cachedAuth && _cachedAuth.authenticated && now - _cachedAuthTs < 15000) {
    return _cachedAuth;
  }
  const auth = await apiRequest("/api/auth/status");
  _cachedAuth = auth;
  _cachedAuthTs = Date.now();
  return auth;
}

export async function getCachedCatalog() {
  if (_cachedCatalog) return _cachedCatalog;
  _cachedCatalog = await apiRequest("/api/studio/catalog");
  return _cachedCatalog;
}

export async function apiRequest(url, options = {}) {
  const { timeoutMs: customTimeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const isMultipart = fetchOptions.body instanceof FormData;
  const timeoutMs = Number.isFinite(customTimeoutMs) ? customTimeoutMs : isMultipart ? 120000 : 25000;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const opts = {
    credentials: "same-origin",
    ...fetchOptions,
    signal: controller.signal,
  };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== "string") {
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }

  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    if (timedOut) {
      throw new Error("Request timed out — please check your connection and try again.");
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }

  const contentType = res.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  if (!res.ok) {
    if (res.status === 401) invalidateStudioCache();
    const detail = (data && data.detail) || `Request failed (${res.status})`;
    const err = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function formatDateShort(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function renderSparkleLayer(enabled = true) {
  if (!enabled) return "";
  const spots = [
    { top: "8%", left: "10%", size: "18px", delay: "0s" },
    { top: "18%", left: "86%", size: "22px", delay: "0.7s" },
    { top: "42%", left: "6%", size: "16px", delay: "1.3s" },
    { top: "64%", left: "91%", size: "20px", delay: "1.9s" },
    { top: "82%", left: "14%", size: "24px", delay: "0.4s" },
    { top: "88%", left: "78%", size: "17px", delay: "1.5s" },
  ];
  return `
    <div class="sparkle-layer" aria-hidden="true">
      ${spots
        .map(
          (s) =>
            `<span class="sparkle-dot" style="top:${s.top};left:${s.left};font-size:${s.size};animation-delay:${s.delay}">✦</span>`
        )
        .join("")}
    </div>
  `;
}
