import { apiRequest, renderSparkleLayer } from "./api.js";
import { renderEditor } from "./editor.js";
import { adminPreviewAudio } from "./effects.js";
import { musicPlayer, renderGuestExperience } from "./guest-experience.js";
import { renderAuthView, renderStudioDashboard } from "./studio-dashboard.js";
import { renderWizard } from "./wizard.js";

const appRoot = document.getElementById("app");

function navigate(path) {
  window.history.pushState({}, "", path);
  route();
}

async function route() {
  const path = window.location.pathname;

  try {
    // Guest Experience: /birthday/:slug
    const bdayMatch = path.match(/^\/birthday\/([^/]+)\/?$/);
    if (bdayMatch) {
      await renderGuestExperience(appRoot, { slug: decodeURIComponent(bdayMatch[1]) });
      return;
    }

    // Creator Preview: /preview/:id
    const prevMatch = path.match(/^\/preview\/([^/]+)\/?$/);
    if (prevMatch) {
      await renderGuestExperience(appRoot, { previewId: decodeURIComponent(prevMatch[1]) });
      return;
    }

    // Studio Auth Gate — stop guest music cleanly if returning to Creator Studio
    musicPlayer.stop();
    adminPreviewAudio.pause();
    const auth = await apiRequest("/api/auth/status");

    // Password reset link route (/studio/reset-password?token=...)
    if (/^\/studio\/reset-password\/?$/.test(path)) {
      const token = new URLSearchParams(window.location.search).get("token") || "";
      renderAuthView(appRoot, auth, () => navigate("/studio"), { mode: "reset", token });
      return;
    }

    if (!auth.authenticated) {
      renderAuthView(appRoot, auth, () => route());
      return;
    }

    const wizMatch = path.match(/^\/studio\/wizard\/([^/]+)\/?$/);
    if (wizMatch) {
      await renderWizard(appRoot, decodeURIComponent(wizMatch[1]), navigate);
      return;
    }

    const edMatch = path.match(/^\/studio\/project\/([^/]+)\/?$/);
    if (edMatch) {
      await renderEditor(appRoot, decodeURIComponent(edMatch[1]), navigate);
      return;
    }

    // Default Studio Dashboard (/ or /studio)
    await renderStudioDashboard(appRoot, auth.user, navigate);
  } catch (err) {
    appRoot.innerHTML = `
      ${renderSparkleLayer(true)}
      <main class="guest-stage">
        <div class="surface-card guest-card" style="max-width:460px;">
          <div style="font-size:2.6rem;margin-bottom:10px;">🎀</div>
          <h1 class="serif-heading" style="font-size:1.75rem;">Oops! Something went wrong</h1>
          <p class="muted-text" style="margin:10px 0 20px;">${err.message || "Unable to load this page."}</p>
          <a href="/studio" class="btn btn-primary">Go to Creator Studio</a>
        </div>
      </main>
    `;
  }
}

window.addEventListener("popstate", route);
route();
