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

export async function apiRequest(url, options = {}) {
  const opts = {
    credentials: "same-origin",
    ...options,
  };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== "string") {
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, opts);
  const contentType = res.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  if (!res.ok) {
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
