import { getCachedAuthStatus, invalidateStudioCache, renderSparkleLayer } from "./api.js";
import { renderEditor } from "./editor.js";
import { adminPreviewAudio } from "./effects.js";
import { musicPlayer, renderGuestExperience } from "./guest-experience.js";
import { renderAuthView, renderStudioDashboard } from "./studio-dashboard.js";
import { renderWizard } from "./wizard.js";

const appRoot = document.getElementById("app");
let activeNavSeq = 0;

function renderLoadingView(label = "Loading Keepsake Studio...") {
  appRoot.innerHTML = `
    ${renderSparkleLayer(true)}
    <main class="guest-stage">
      <div class="surface-card guest-card" style="max-width:420px;">
        <div style="font-size:2.4rem;margin-bottom:10px;animation:pulseOpacity 1.2s ease-in-out infinite;">✨</div>
        <h2 class="serif-heading" style="font-size:1.45rem;">${label}</h2>
        <p class="muted-text" style="margin:8px 0 0;font-size:0.9rem;">Please wait just a moment...</p>
      </div>
    </main>
  `;
}

function navigate(path, navState = {}) {
  window.history.pushState({}, "", path);
  route(navState);
}

async function route(navState = {}) {
  const navSeq = ++activeNavSeq;
  const path = window.location.pathname;
  const isCurrent = () => navSeq === activeNavSeq;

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

    if (!navState.project) {
      renderLoadingView("Loading Keepsake Studio...");
    }

    const auth = await getCachedAuthStatus(Boolean(navState.forceAuth));
    if (!isCurrent()) return;

    // Password reset link route (/studio/reset-password?token=... or Supabase #access_token=...&type=recovery)
    if (/^\/studio\/reset-password\/?$/.test(path)) {
      const searchParams = new URLSearchParams(window.location.search);
      const hashRaw = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
      const hashParams = new URLSearchParams(hashRaw);
      const token = searchParams.get("token") || "";
      const tokenHash = searchParams.get("token_hash") || "";
      const accessToken = hashParams.get("access_token") || "";
      renderAuthView(appRoot, auth, () => {
        invalidateStudioCache();
        navigate("/studio", { forceAuth: true });
      }, {
        mode: "reset",
        token,
        tokenHash,
        accessToken,
      });
      return;
    }

    if (!auth.authenticated) {
      renderAuthView(appRoot, auth, () => {
        invalidateStudioCache();
        route({ forceAuth: true });
      });
      return;
    }

    const wizMatch = path.match(/^\/studio\/wizard\/([^/]+)\/?$/);
    if (wizMatch) {
      await renderWizard(appRoot, decodeURIComponent(wizMatch[1]), navigate, {
        prefetchedProject: navState.project || null,
        isCurrent,
      });
      return;
    }

    const edMatch = path.match(/^\/studio\/project\/([^/]+)\/?$/);
    if (edMatch) {
      await renderEditor(appRoot, decodeURIComponent(edMatch[1]), navigate, {
        prefetchedProject: navState.project || null,
        isCurrent,
      });
      return;
    }

    // Default Studio Dashboard (/ or /studio)
    await renderStudioDashboard(appRoot, auth.user, navigate, { isCurrent });
  } catch (err) {
    if (!isCurrent()) return;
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

window.addEventListener("popstate", () => route());
route();
