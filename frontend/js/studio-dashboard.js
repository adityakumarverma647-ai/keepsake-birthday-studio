import {
  apiRequest,
  esc,
  formatDateShort,
  invalidateStudioCache,
  makeClientKey,
  renderSparkleLayer,
  setButtonBusy,
  showToast,
  withButtonLock,
} from "./api.js";

export function renderAuthView(container, authState, onSuccess, initialOpts = {}) {
  const isSetup = Boolean(authState.needs_setup);
  let mode = isSetup ? "setup" : initialOpts.mode || "signin";
  let resetToken = initialOpts.token || "";
  let resetTokenHash = initialOpts.tokenHash || "";
  let resetAccessToken = initialOpts.accessToken || "";
  let forgotSentEmail = "";
  let signupConfirmMsg = "";
  let resetCheck = { loading: mode === "reset", valid: false, emailHint: "", detail: "" };

  async function verifyResetLink() {
    if (!resetToken && !resetAccessToken && !resetTokenHash) {
      resetCheck = {
        loading: false,
        valid: false,
        emailHint: "",
        detail: "Missing password reset token. Please request a fresh reset link.",
      };
      draw();
      return;
    }
    try {
      const q = new URLSearchParams();
      if (resetAccessToken) q.set("access_token", resetAccessToken);
      else if (resetTokenHash) q.set("token_hash", resetTokenHash);
      else q.set("token", resetToken);
      const res = await apiRequest(`/api/auth/reset-password/verify?${q.toString()}`);
      resetCheck = {
        loading: false,
        valid: Boolean(res.valid),
        emailHint: res.email_hint || "",
        detail: res.detail || "",
      };
    } catch (err) {
      resetCheck = {
        loading: false,
        valid: false,
        emailHint: "",
        detail: err.message || "Unable to validate reset link.",
      };
    }
    draw();
  }

  function renderModeContent() {
    if (mode === "setup") {
      return `
        <div style="text-align:center;margin-bottom:22px;">
          <div class="brand-badge" style="margin:0 auto 12px;width:54px;height:54px;font-size:1.6rem;">🎀</div>
          <p class="pink-label" style="margin:0 0 6px;">BIRTHDAY CREATOR STUDIO</p>
          <h1 class="serif-heading" style="font-size:1.95rem;">Create your Creator Studio</h1>
          <p class="muted-text" style="margin:8px 0 0;font-size:0.93rem;">
            Set up your private Admin account to craft unlimited personalized birthday websites.
          </p>
        </div>

        <form id="studio-auth-form">
          <div class="field-group">
            <label class="pink-label">Your display name</label>
            <input class="input-field" name="display_name" required placeholder="e.g. Aditya" />
          </div>
          <div class="field-group">
            <label class="pink-label">Email address</label>
            <input class="input-field" type="email" name="email" required placeholder="you@example.com" />
          </div>
          <div class="field-group">
            <label class="pink-label">Password (min 6 characters)</label>
            <input class="input-field" type="password" name="password" required minlength="6" placeholder="••••••••" />
          </div>
          <button type="submit" class="btn btn-primary btn-block" id="auth-submit-btn">
            Create Studio Admin Account ✨
          </button>
        </form>
      `;
    }

    if (mode === "forgot") {
      const missingVars = authState.missing_email_vars || [];
      return `
        <div style="text-align:center;margin-bottom:20px;">
          <div class="brand-badge" style="margin:0 auto 12px;width:54px;height:54px;font-size:1.55rem;">🔐</div>
          <p class="pink-label" style="margin:0 0 6px;">ACCOUNT RECOVERY</p>
          <h1 class="serif-heading" style="font-size:1.85rem;">Reset Your Password</h1>
          <p class="muted-text" style="margin:8px 0 0;font-size:0.92rem;">
            Enter your registered email address to receive a secure password reset link.
          </p>
        </div>

        ${
          !authState.email_configured
            ? `<div style="background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;border-radius:14px;padding:12px 14px;font-size:0.84rem;line-height:1.45;margin-bottom:16px;">
                 <strong>Email provider not configured yet.</strong> Set
                 <code>${esc((missingVars.length ? missingVars : ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"]).join(", "))}</code>
                 (or <code>RESEND_API_KEY</code> + <code>EMAIL_FROM</code>) in your <code>.env</code> file to send reset emails.
               </div>`
            : ""
        }

        ${
          forgotSentEmail
            ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;border-radius:16px;padding:16px;text-align:center;margin-bottom:16px;">
                 <div style="font-size:1.5rem;margin-bottom:6px;">✉️</div>
                 <div style="font-weight:700;margin-bottom:4px;">Check your inbox</div>
                 <div style="font-size:0.88rem;line-height:1.45;">
                   If an account exists for <strong>${esc(forgotSentEmail)}</strong>, we've sent a password reset link.
                 </div>
               </div>
               <button type="button" class="btn btn-primary btn-block" id="auth-back-signin">Back to Sign In →</button>`
            : `<form id="studio-forgot-form">
                 <div class="field-group">
                   <label class="pink-label">Registered Email</label>
                   <input class="input-field" type="email" name="email" required placeholder="you@example.com" />
                 </div>
                 <button type="submit" class="btn btn-primary btn-block" id="auth-forgot-btn">
                   Send Reset Link ✉️
                 </button>
               </form>
               <div style="text-align:center;margin-top:14px;">
                 <button type="button" class="btn btn-ghost btn-sm" id="auth-back-signin">← Back to Sign In</button>
               </div>`
        }
      `;
    }

    if (mode === "reset") {
      return `
        <div style="text-align:center;margin-bottom:20px;">
          <div class="brand-badge" style="margin:0 auto 12px;width:54px;height:54px;font-size:1.55rem;">🔑</div>
          <p class="pink-label" style="margin:0 0 6px;">PASSWORD RECOVERY</p>
          <h1 class="serif-heading" style="font-size:1.85rem;">Create a New Password</h1>
          ${
            resetCheck.valid && resetCheck.emailHint
              ? `<p class="muted-text" style="margin:8px 0 0;font-size:0.92rem;">Recovering account <strong>${esc(resetCheck.emailHint)}</strong></p>`
              : ""
          }
        </div>

        ${
          resetCheck.loading
            ? `<div style="text-align:center;padding:20px 0;" class="muted-text">Verifying your password reset link...</div>`
            : !resetCheck.valid
              ? `<div style="background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;border-radius:16px;padding:16px;text-align:center;margin-bottom:16px;">
                   <div style="font-weight:700;margin-bottom:4px;">Reset Link Unavailable</div>
                   <div style="font-size:0.88rem;line-height:1.45;">${esc(resetCheck.detail || "This reset link is invalid or has expired.")}</div>
                 </div>
                 <div style="display:flex;flex-direction:column;gap:8px;">
                   <button type="button" class="btn btn-primary btn-block" id="auth-go-forgot">Request a New Reset Link</button>
                   <button type="button" class="btn btn-outline btn-block" id="auth-back-signin">Back to Sign In</button>
                 </div>`
              : `<form id="studio-reset-form">
                   <div class="field-group">
                     <label class="pink-label">New Password (min 6 characters)</label>
                     <input class="input-field" type="password" name="new_password" required minlength="6" placeholder="••••••••" />
                   </div>
                   <div class="field-group">
                     <label class="pink-label">Confirm New Password</label>
                     <input class="input-field" type="password" name="confirm_password" required minlength="6" placeholder="••••••••" />
                   </div>
                   <button type="submit" class="btn btn-primary btn-block" id="auth-reset-btn">
                     Save New Password &amp; Open Studio ✨
                   </button>
                 </form>`
        }
      `;
    }

    const isSignup = mode === "signup";
    return `
      <div style="text-align:center;margin-bottom:18px;">
        <div class="brand-badge" style="margin:0 auto 12px;width:54px;height:54px;font-size:1.6rem;">🎀</div>
        <p class="pink-label" style="margin:0 0 6px;">BIRTHDAY CREATOR STUDIO</p>
        <h1 class="serif-heading" style="font-size:1.9rem;">
          ${isSignup ? "Create a Manager Account" : "Welcome back, Creator"}
        </h1>
        <p class="muted-text" style="margin:6px 0 0;font-size:0.9rem;">
          ${
            isSignup
              ? "Sign up as a Manager to create and manage your own personalized birthday websites."
              : "Sign in to manage, preview, and publish your personalized birthday surprises."
          }
        </p>
      </div>

      <div class="pill-tabs" style="display:grid;grid-template-columns:1fr 1fr;margin-bottom:18px;">
        <button type="button" class="pill-tab ${!isSignup ? "active" : ""}" data-auth-tab="signin">Sign In</button>
        <button type="button" class="pill-tab ${isSignup ? "active" : ""}" data-auth-tab="signup">Sign Up</button>
      </div>

      ${
        signupConfirmMsg
          ? `<div style="background:#ECFDF5;border:1px solid #A7F3D0;color:#065F46;border-radius:14px;padding:12px 14px;font-size:0.86rem;line-height:1.45;margin-bottom:14px;">
               ${esc(signupConfirmMsg)}
             </div>`
          : ""
      }

      ${
        isSignup
          ? `<form id="studio-signup-form">
               <div class="field-group">
                 <label class="pink-label">Full Name</label>
                 <input class="input-field" name="display_name" required placeholder="Your name" />
               </div>
               <div class="field-group">
                 <label class="pink-label">Email address</label>
                 <input class="input-field" type="email" name="email" required placeholder="you@example.com" />
               </div>
               <div class="field-group">
                 <label class="pink-label">Password (min 6 characters)</label>
                 <input class="input-field" type="password" name="password" required minlength="6" placeholder="••••••••" />
               </div>
               <div class="field-group">
                 <label class="pink-label">Confirm Password</label>
                 <input class="input-field" type="password" name="confirm_password" required minlength="6" placeholder="••••••••" />
               </div>
               <p class="muted-text" style="font-size:0.8rem;margin:0 0 14px;">
                 New registrations receive <strong>Manager</strong> access for their own birthday projects.
               </p>
               <button type="submit" class="btn btn-primary btn-block" id="auth-signup-btn">
                 Create Manager Account ✨
               </button>
             </form>`
          : `<form id="studio-auth-form">
               <div class="field-group">
                 <label class="pink-label">Email address</label>
                 <input class="input-field" type="email" name="email" required placeholder="you@example.com" />
               </div>
               <div class="field-group">
                 <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                   <label class="pink-label" style="margin:0;">Password</label>
                   <button type="button" id="auth-forgot-link" style="background:none;border:none;padding:0;color:var(--primary);font-size:0.82rem;font-weight:700;cursor:pointer;">
                     Forgot Password?
                   </button>
                 </div>
                 <input class="input-field" type="password" name="password" required minlength="1" placeholder="••••••••" />
               </div>
               <button type="submit" class="btn btn-primary btn-block" id="auth-submit-btn">
                 Sign In to Studio →
               </button>
             </form>`
      }
    `;
  }

  function draw() {
    container.innerHTML = `
      ${renderSparkleLayer(true)}
      <div class="wizard-shell" style="justify-content:center;">
        <div class="surface-card wizard-card" style="max-width:460px;">
          ${renderModeContent()}
        </div>
      </div>
    `;

    container.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.authTab;
        forgotSentEmail = "";
        draw();
      });
    });

    container.querySelector("#auth-forgot-link")?.addEventListener("click", () => {
      mode = "forgot";
      forgotSentEmail = "";
      draw();
    });

    container.querySelector("#auth-go-forgot")?.addEventListener("click", () => {
      mode = "forgot";
      forgotSentEmail = "";
      draw();
    });

    container.querySelector("#auth-back-signin")?.addEventListener("click", () => {
      mode = "signin";
      forgotSentEmail = "";
      if (window.location.pathname !== "/studio") {
        window.history.replaceState({}, "", "/studio");
      }
      draw();
    });

    const loginForm = document.getElementById("studio-auth-form");
    loginForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("auth-submit-btn");
      btn.disabled = true;
      const fd = new FormData(loginForm);
      try {
        if (mode === "setup") {
          await apiRequest("/api/auth/setup", {
            method: "POST",
            body: {
              display_name: fd.get("display_name"),
              email: fd.get("email"),
              password: fd.get("password"),
            },
          });
          showToast("Creator Studio Admin account created!", "success");
        } else {
          await apiRequest("/api/auth/login", {
            method: "POST",
            body: {
              email: fd.get("email"),
              password: fd.get("password"),
            },
          });
          showToast("Welcome back!", "success");
        }
        onSuccess();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });

    const signupForm = document.getElementById("studio-signup-form");
    signupForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(signupForm);
      if (fd.get("password") !== fd.get("confirm_password")) {
        showToast("Password and confirm password do not match.", "error");
        return;
      }
      const btn = document.getElementById("auth-signup-btn");
      btn.disabled = true;
      try {
        const res = await apiRequest("/api/auth/signup", {
          method: "POST",
          body: {
            display_name: fd.get("display_name"),
            email: fd.get("email"),
            password: fd.get("password"),
            confirm_password: fd.get("confirm_password"),
          },
        });
        if (res.requires_confirmation) {
          signupConfirmMsg = res.message || "Check your email to confirm your account, then sign in.";
          mode = "signin";
          showToast(signupConfirmMsg, "info");
          draw();
          return;
        }
        showToast("Manager account created! Welcome to Keepsake Studio.", "success");
        onSuccess();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });

    const forgotForm = document.getElementById("studio-forgot-form");
    forgotForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("auth-forgot-btn");
      btn.disabled = true;
      const fd = new FormData(forgotForm);
      const email = String(fd.get("email") || "").trim();
      try {
        await apiRequest("/api/auth/forgot-password", {
          method: "POST",
          body: { email },
        });
        forgotSentEmail = email;
        showToast("Reset link request sent!", "success");
        draw();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });

    const resetForm = document.getElementById("studio-reset-form");
    resetForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(resetForm);
      const newPassword = String(fd.get("new_password") || "");
      const confirmPassword = String(fd.get("confirm_password") || "");
      if (newPassword !== confirmPassword) {
        showToast("New password and confirm password do not match.", "error");
        return;
      }
      const btn = document.getElementById("auth-reset-btn");
      btn.disabled = true;
      try {
        await apiRequest("/api/auth/reset-password", {
          method: "POST",
          body: {
            token: resetToken,
            access_token: resetAccessToken,
            token_hash: resetTokenHash,
            new_password: newPassword,
            confirm_password: confirmPassword,
          },
        });
        showToast("Password updated! Opening your Studio dashboard...", "success");
        onSuccess();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });
  }

  draw();
  if (mode === "reset") {
    verifyResetLink();
  }
}

export async function renderStudioDashboard(container, user, navigate, opts = {}) {
  const isCurrent = opts.isCurrent || (() => true);
  let activeFilter = "all";
  let searchQuery = "";
  let projects = [];
  let createInFlight = false;
  let pendingCreateKey = null;

  container.innerHTML = `
    ${renderSparkleLayer(true)}
    <div class="studio-shell">
      <header class="studio-topbar">
        <div class="brand-lockup">
          <div class="brand-badge">🎂</div>
          <div>
            <div class="pink-label" style="font-size:0.75rem;">CREATOR STUDIO</div>
            <h1 class="serif-heading" style="font-size:1.35rem;">Keepsake Birthday Builder</h1>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="muted-text" style="font-size:0.88rem;">Signed in as <strong>${esc(user.display_name)}</strong></span>
          <span style="padding:4px 10px;border-radius:999px;font-size:0.74rem;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;${
            user.role === "admin"
              ? "background:#FCE3EE;color:#B91C5C;"
              : "background:#EDE9FE;color:#5B21B6;"
          }">${user.role === "admin" ? "Admin" : "Manager"}</span>
          <button class="btn btn-primary btn-sm" id="btn-create-new">+ Create New Birthday Website</button>
          <button class="btn btn-outline btn-sm" id="btn-logout">Sign Out</button>
        </div>
      </header>

      <section class="surface-card" style="padding:22px 24px;margin-bottom:24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;">
        <div>
          <span class="pink-label">REUSABLE BIRTHDAY PLATFORM</span>
          <h2 class="serif-heading" style="font-size:1.75rem;margin-top:4px;">My Birthday Websites</h2>
          <p class="muted-text" style="margin:6px 0 0;font-size:0.93rem;">
            Every project has its own photos, wishes, cakes, music, password, and unique shareable URL.
          </p>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;" id="dashboard-stats"></div>
      </section>

      <div class="studio-filters">
        <div class="pill-tabs" id="status-tabs">
          <button class="pill-tab active" data-filter="all">All Projects</button>
          <button class="pill-tab" data-filter="published">Published</button>
          <button class="pill-tab" data-filter="draft">Drafts</button>
          <button class="pill-tab" data-filter="archived">Archived</button>
          <button class="pill-tab" data-filter="recent">Recently Edited</button>
        </div>
        <div class="search-box">
          <span class="search-icon">🔍</span>
          <input class="input-field" id="project-search" placeholder="Search recipient, slug, relation..." />
        </div>
      </div>

      <div id="projects-grid" class="projects-grid">
        <div class="surface-card" style="grid-column:1 / -1;padding:36px 24px;text-align:center;">
          <div style="font-size:2rem;margin-bottom:8px;animation:pulseOpacity 1.2s ease-in-out infinite;">✨</div>
          <div class="muted-text">Loading your birthday websites...</div>
        </div>
      </div>
    </div>
  `;

  async function loadProjects() {
    const res = await apiRequest("/api/projects");
    if (!isCurrent()) return;
    projects = res.projects || [];
    renderStats();
    renderList();
  }

  function renderStats() {
    const total = projects.length;
    const published = projects.filter((p) => p.status === "published").length;
    const drafts = projects.filter((p) => p.status === "draft").length;
    document.getElementById("dashboard-stats").innerHTML = `
      <div style="background:#FFF6F9;padding:10px 16px;border-radius:16px;text-align:center;">
        <div style="font-size:1.3rem;font-weight:800;color:var(--heading);">${total}</div>
        <div class="muted-text" style="font-size:0.75rem;">Total</div>
      </div>
      <div style="background:#ECFDF5;padding:10px 16px;border-radius:16px;text-align:center;">
        <div style="font-size:1.3rem;font-weight:800;color:#166534;">${published}</div>
        <div style="font-size:0.75rem;color:#166534;">Published</div>
      </div>
      <div style="background:#FEF3C7;padding:10px 16px;border-radius:16px;text-align:center;">
        <div style="font-size:1.3rem;font-weight:800;color:#92400E;">${drafts}</div>
        <div style="font-size:0.75rem;color:#92400E;">Drafts</div>
      </div>
    `;
  }

  function renderList() {
    const grid = document.getElementById("projects-grid");
    let filtered = projects.filter((p) => {
      if (activeFilter === "published" && p.status !== "published") return false;
      if (activeFilter === "draft" && p.status !== "draft") return false;
      if (activeFilter === "archived" && p.status !== "archived") return false;
      if (activeFilter === "recent" && p.status === "archived") return false;
      if (searchQuery) {
        const hay = `${p.recipient_name} ${p.recipient_nickname} ${p.slug} ${p.relationship_label}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });

    if (activeFilter === "recent") {
      filtered = [...filtered].sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || "")).slice(0, 6);
    }

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="surface-card" style="grid-column:1 / -1;padding:44px 24px;text-align:center;">
          <div style="font-size:2.4rem;margin-bottom:10px;">🎁</div>
          <h3 class="serif-heading" style="font-size:1.45rem;">No birthday websites here yet</h3>
          <p class="muted-text" style="margin:8px 0 20px;">Create your first personalized birthday surprise in under 5 minutes.</p>
          <button class="btn btn-primary" id="empty-create-btn">+ Create New Birthday Website</button>
        </div>
      `;
      document.getElementById("empty-create-btn")?.addEventListener("click", (e) => startNewProject(e.currentTarget));
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const fullUrl = `${window.location.origin}/birthday/${p.slug}`;
        const statusClass =
          p.status === "published" ? "status-published" : p.status === "archived" ? "status-archived" : "status-draft";
        return `
          <article class="project-card" data-id="${esc(p.id)}">
            <div class="project-card-thumb">
              ${
                p.thumbnail_url
                  ? `<img src="${esc(p.thumbnail_url)}" alt="${esc(p.recipient_name)}" loading="lazy" />`
                  : `<div style="text-align:center;">
                       <div style="font-size:2.8rem;">🎂</div>
                       <div class="pink-label" style="margin-top:4px;">${esc(p.relationship_label || "Friends")}</div>
                     </div>`
              }
              <span class="status-badge ${statusClass}">${esc(p.status)}</span>
              ${
                p.has_password
                  ? `<span class="status-badge" style="top:12px;right:12px;left:auto;background:rgba(36,20,33,0.72);color:#fff;">🔒 Protected</span>`
                  : ""
              }
            </div>
            <div class="project-card-body">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
                  <h3 class="serif-heading" style="font-size:1.3rem;">${esc(p.recipient_name || "Untitled Surprise")}</h3>
                  <span class="muted-text" style="font-size:0.78rem;">${p.photo_count} photos</span>
                </div>
                <div class="muted-text" style="font-size:0.83rem;margin-top:4px;">
                  ${p.birthday_date ? `Birthday: ${esc(p.birthday_date)} · ` : ""}Edited ${esc(formatDateShort(p.updated_at))}
                </div>
              </div>

              <div class="project-url-chip">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">/birthday/${esc(p.slug)}</span>
                <button class="btn btn-ghost btn-sm" style="padding:3px 8px;font-size:0.76rem;" data-copy="${esc(fullUrl)}">Copy</button>
              </div>

              <div class="project-card-actions">
                <button class="btn btn-primary btn-sm" data-action="edit" data-id="${esc(p.id)}">Edit</button>
                <button class="btn btn-soft btn-sm" data-action="wizard" data-id="${esc(p.id)}">Wizard</button>
                <button class="btn btn-outline btn-sm" data-action="preview" data-id="${esc(p.id)}">Preview</button>
                <button class="btn btn-outline btn-sm" data-action="duplicate" data-id="${esc(p.id)}">Duplicate</button>
                <button class="btn btn-ghost btn-sm" data-action="archive" data-id="${esc(p.id)}" data-status="${esc(p.status)}">
                  ${p.status === "archived" ? "Restore" : "Archive"}
                </button>
                <button class="btn btn-danger btn-sm" data-action="delete" data-id="${esc(p.id)}" data-name="${esc(p.recipient_name)}">Delete</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function startNewProject(triggerBtn = null) {
    if (createInFlight) return;
    createInFlight = true;
    pendingCreateKey = pendingCreateKey || makeClientKey();
    const topBtn = document.getElementById("btn-create-new");
    const emptyBtn = document.getElementById("empty-create-btn");
    const activeBtn = triggerBtn || topBtn;
    setButtonBusy(topBtn, true, "Creating Studio...");
    if (emptyBtn && emptyBtn !== topBtn) setButtonBusy(emptyBtn, true, "Creating Studio...");

    try {
      const res = await apiRequest("/api/projects", {
        method: "POST",
        headers: { "Idempotency-Key": pendingCreateKey },
        body: {
          recipient_name: "",
          relationship_category: "friends",
          relationship_label: "Best friend",
        },
      });
      pendingCreateKey = null;
      if (!isCurrent()) return;
      showToast("Studio created! Opening setup wizard...", "success");
      navigate(`/studio/wizard/${res.project.id}`, { project: res.project });
    } catch (err) {
      showToast(err.message, "error");
      createInFlight = false;
      setButtonBusy(topBtn, false);
      if (emptyBtn && emptyBtn !== topBtn) setButtonBusy(emptyBtn, false);
      if (activeBtn && activeBtn !== topBtn && activeBtn !== emptyBtn) setButtonBusy(activeBtn, false);
    }
  }

  document.getElementById("btn-create-new").addEventListener("click", (e) => startNewProject(e.currentTarget));
  document.getElementById("btn-logout").addEventListener("click", async (e) => {
    await withButtonLock(e.currentTarget, "Signing out...", async () => {
      await apiRequest("/api/auth/logout", { method: "POST" });
      invalidateStudioCache();
      window.location.href = "/studio";
    });
  });

  document.getElementById("status-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    document.querySelectorAll("#status-tabs .pill-tab").forEach((el) => el.classList.remove("active"));
    btn.classList.add("active");
    renderList();
  });

  document.getElementById("project-search").addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderList();
  });

  document.getElementById("projects-grid").addEventListener("click", async (e) => {
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      try {
        await navigator.clipboard.writeText(copyBtn.dataset.copy);
        showToast("Shareable link copied!", "success");
      } catch {
        showToast(copyBtn.dataset.copy);
      }
      return;
    }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === "edit") {
      navigate(`/studio/project/${id}`);
    } else if (action === "wizard") {
      navigate(`/studio/wizard/${id}`);
    } else if (action === "preview") {
      window.open(`/preview/${id}`, "_blank");
    } else if (action === "duplicate") {
      await withButtonLock(btn, "Duplicating...", async () => {
        try {
          const res = await apiRequest(`/api/projects/${id}/duplicate`, { method: "POST" });
          showToast(`Duplicated as "${res.project.recipient_name}"!`, "success");
          await loadProjects();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    } else if (action === "archive") {
      const nextStatus = btn.dataset.status === "archived" ? "draft" : "archived";
      await withButtonLock(btn, nextStatus === "archived" ? "Archiving..." : "Restoring...", async () => {
        try {
          await apiRequest(`/api/projects/${id}`, { method: "PATCH", body: { status: nextStatus } });
          showToast(nextStatus === "archived" ? "Project archived." : "Project restored to drafts.", "success");
          await loadProjects();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    } else if (action === "delete") {
      showDeleteModal(btn.dataset.name || "this project", async () => {
        await apiRequest(`/api/projects/${id}`, { method: "DELETE" });
        showToast("Project and its media deleted.", "success");
        await loadProjects();
      });
    }
  });

  await loadProjects();
}

function showDeleteModal(name, onConfirm) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-panel">
      <h3 class="serif-heading" style="font-size:1.45rem;">Delete "${esc(name)}"?</h3>
      <p class="muted-text" style="margin:10px 0 20px;line-height:1.5;">
        This permanently removes this birthday website and its uploaded photos, videos, and music. Other projects remain completely untouched.
      </p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button class="btn btn-outline btn-sm" id="modal-cancel">Cancel</button>
        <button class="btn btn-danger btn-sm" id="modal-confirm">Yes, Delete Project</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  backdrop.querySelector("#modal-cancel").addEventListener("click", () => backdrop.remove());
  backdrop.querySelector("#modal-confirm").addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      await onConfirm();
      backdrop.remove();
    } catch (err) {
      showToast(err.message, "error");
      e.target.disabled = false;
    }
  });
}
