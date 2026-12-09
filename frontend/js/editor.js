import {
  apiRequest,
  esc,
  formatDateShort,
  getCachedCatalog,
  renderSparkleLayer,
  showToast,
  withButtonLock,
} from "./api.js";
import { computeNextCakeSelection, renderCakeVisual } from "./cake-svg.js";
import { adminPreviewAudio, launchConfetti, sfx } from "./effects.js";

const SFX_EVENT_LABELS = [
  { key: "balloon_pop", label: "Balloon Popping Sound", icon: "🎈" },
  { key: "cake_cut", label: "Cake-Cutting Sound", icon: "🎂" },
  { key: "confetti", label: "Confetti Celebration Sound", icon: "🎉" },
  { key: "gift_open", label: "Gift-Opening Sound", icon: "🎁" },
  { key: "envelope_open", label: "Envelope-Opening Sound", icon: "💌" },
  { key: "button_tap", label: "Button Interaction Sound", icon: "✨" },
];

const SECTIONS = [
  { key: "general", icon: "⚙️", label: "General Settings" },
  { key: "recipient", icon: "🎀", label: "Recipient Details" },
  { key: "password", icon: "🔐", label: "Access Password" },
  { key: "intro", icon: "✨", label: "Slide Texts & Intro" },
  { key: "wishes", icon: "🌸", label: "Birthday Wishes" },
  { key: "cake", icon: "🎂", label: "Cake Configuration" },
  { key: "balloons", icon: "🎈", label: "Balloon Messages" },
  { key: "surprise", icon: "🎁", label: "Surprise Configuration" },
  { key: "photos", icon: "📸", label: "Photo Gallery" },
  { key: "videos", icon: "🎬", label: "Video Gallery" },
  { key: "letter", icon: "💌", label: "Personal Letter" },
  { key: "music", icon: "🎵", label: "Background Music & Audio" },
  { key: "song_slide", icon: "🎧", label: "Dedicated Song Slide" },
  { key: "sfx", icon: "🔊", label: "Sound Effects" },
  { key: "theme", icon: "🎨", label: "Theme Customization" },
  { key: "animations", icon: "🪄", label: "Animation Settings" },
  { key: "order", icon: "↕️", label: "Section Ordering" },
  { key: "preview", icon: "👀", label: "Preview" },
  { key: "publish", icon: "🚀", label: "Publish" },
];

const THEME_PRESETS = {
  "blush-celebration": {
    name: "Blush Celebration",
    background_color: "#FFF3F0",
    card_color: "#FFFFFF",
    primary_color: "#EC2380",
    light_pink: "#FCE3EE",
    heading_color: "#241421",
    secondary_text: "#89818A",
    gold_accent: "#EBCB75",
  },
  "lavender-dream": {
    name: "Lavender Dream",
    background_color: "#F7F3FF",
    card_color: "#FFFFFF",
    primary_color: "#8B5CF6",
    light_pink: "#EDE9FE",
    heading_color: "#231942",
    secondary_text: "#7B748F",
    gold_accent: "#F5C451",
  },
  "champagne-ivory": {
    name: "Champagne Ivory",
    background_color: "#FDF8F1",
    card_color: "#FFFFFF",
    primary_color: "#D97706",
    light_pink: "#FEF3C7",
    heading_color: "#2B1E16",
    secondary_text: "#8C7B70",
    gold_accent: "#EBCB75",
  },
  "rose-gold": {
    name: "Rose Gold",
    background_color: "#FFF5F7",
    card_color: "#FFFFFF",
    primary_color: "#E11D48",
    light_pink: "#FFE4E6",
    heading_color: "#2D1520",
    secondary_text: "#8C6F7A",
    gold_accent: "#E5B976",
  },
};

export async function renderEditor(container, projectId, navigate, opts = {}) {
  const isCurrent = opts.isCurrent || (() => true);
  let activeSection = "general";
  let [{ project }, catalog] = await Promise.all([
    opts.prefetchedProject && opts.prefetchedProject.id === projectId
      ? Promise.resolve({ project: opts.prefetchedProject })
      : apiRequest(`/api/projects/${projectId}`),
    getCachedCatalog(),
  ]);
  if (!isCurrent()) return;
  let saveTimer = null;
  let saveSeq = 0;

  function setStatus(txt) {
    const el = document.getElementById("editor-save-state");
    if (el) el.textContent = txt;
  }

  function scheduleSave(fn) {
    const mySeq = ++saveSeq;
    setStatus("Saving...");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        const res = await fn();
        if (res?.project && mySeq === saveSeq) {
          project = res.project;
        }
        setStatus("Saved ✓");
      } catch (err) {
        setStatus("Error saving");
        showToast(err.message, "error");
      }
    }, 360);
  }

  function renderShell() {
    container.innerHTML = `
      ${renderSparkleLayer(true)}
      <div class="editor-layout">
        <aside class="editor-sidebar">
          <button class="btn btn-ghost btn-sm btn-block" id="ed-back-dash" style="justify-content:flex-start;margin-bottom:10px;">
            ← Back to Studio
          </button>
          <div style="padding:6px 10px 12px;border-bottom:1px solid rgba(36,20,33,0.08);margin-bottom:10px;">
            <div class="pink-label" style="font-size:0.74rem;">EDITING SURPRISE FOR</div>
            <div class="serif-heading" style="font-size:1.18rem;margin-top:2px;">${esc(project.recipient_name || "Untitled")}</div>
          </div>
          <nav class="editor-nav-list" id="editor-nav-list">
            ${SECTIONS.map(
              (s) => `
                <button class="editor-nav-btn ${activeSection === s.key ? "active" : ""}" data-sec="${s.key}">
                  <span>${s.icon}</span>
                  <span>${s.label}</span>
                </button>`
            ).join("")}
          </nav>
        </aside>

        <main class="editor-main">
          <div class="editor-header-bar">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button class="btn btn-outline btn-sm" id="ed-mobile-back">← Studio</button>
              <select class="select-field mobile-section-select" id="mobile-sec-select" style="width:auto;padding:8px 12px;">
                ${SECTIONS.map(
                  (s) => `<option value="${s.key}" ${activeSection === s.key ? "selected" : ""}>${s.icon} ${s.label}</option>`
                ).join("")}
              </select>
              <span class="status-badge ${project.status === "published" ? "status-published" : project.status === "archived" ? "status-archived" : "status-draft"}" style="position:static;">
                ${esc(project.status)}
              </span>
              <span id="editor-save-state" class="muted-text" style="font-size:0.84rem;">All changes saved</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-soft btn-sm" id="ed-wizard-btn">6-Step Wizard</button>
              <button class="btn btn-outline btn-sm" id="ed-preview-btn">Preview 👀</button>
              <button class="btn btn-primary btn-sm" id="ed-publish-shortcut">Publish 🚀</button>
            </div>
          </div>

          <section class="surface-card" style="padding:clamp(18px,3vw,30px);" id="editor-panel"></section>
        </main>
      </div>
    `;

    document.getElementById("ed-back-dash").addEventListener("click", () => navigate("/studio"));
    document.getElementById("ed-mobile-back").addEventListener("click", () => navigate("/studio"));
    document.getElementById("ed-wizard-btn").addEventListener("click", () =>
      navigate(`/studio/wizard/${project.id}`, { project })
    );
    document.getElementById("ed-preview-btn").addEventListener("click", () => window.open(`/preview/${project.id}`, "_blank"));
    document.getElementById("ed-publish-shortcut").addEventListener("click", () => {
      activeSection = "publish";
      renderShell();
    });

    document.getElementById("editor-nav-list").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sec]");
      if (!btn) return;
      activeSection = btn.dataset.sec;
      renderShell();
    });

    document.getElementById("mobile-sec-select").addEventListener("change", (e) => {
      activeSection = e.target.value;
      renderShell();
    });

    renderActiveSection(document.getElementById("editor-panel"));
  }

  function renderActiveSection(panel) {
    switch (activeSection) {
      case "general": return renderGeneral(panel);
      case "recipient": return renderRecipient(panel);
      case "password": return renderPassword(panel);
      case "intro": return renderIntro(panel);
      case "wishes": return renderWishes(panel);
      case "cake": return renderCake(panel);
      case "balloons": return renderBalloons(panel);
      case "surprise": return renderSurprise(panel);
      case "photos": return renderPhotos(panel);
      case "videos": return renderVideos(panel);
      case "letter": return renderLetter(panel);
      case "music": return renderMusic(panel);
      case "song_slide": return renderSongSlideEditor(panel);
      case "sfx": return renderSfx(panel);
      case "theme": return renderTheme(panel);
      case "animations": return renderAnimations(panel);
      case "order": return renderOrder(panel);
      case "preview": return renderPreviewPanel(panel);
      case "publish": return renderPublishPanel(panel);
    }
  }

  // 1. General Settings
  function renderGeneral(panel) {
    const shareUrl = `${window.location.origin}/birthday/${project.slug}`;
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">⚙️ General Settings</h2>
      <p class="muted-text" style="margin:6px 0 20px;">Configure the unique sharing URL slug and project status.</p>
      <div class="field-group">
        <label class="pink-label">Unique URL Slug</label>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="muted-text" style="font-size:0.9rem;">${esc(window.location.origin)}/birthday/</span>
          <input class="input-field" id="gen-slug" value="${esc(project.slug)}" style="flex:1;min-width:180px;" />
          <button class="btn btn-soft btn-sm" id="gen-save-slug">Update URL</button>
        </div>
        <div class="muted-text" style="font-size:0.82rem;">Live URL: <strong>${esc(shareUrl)}</strong></div>
      </div>
      <div class="field-group">
        <label class="pink-label">Project Status</label>
        <select class="select-field" id="gen-status" style="max-width:260px;">
          <option value="draft" ${project.status === "draft" ? "selected" : ""}>Draft</option>
          <option value="published" ${project.status === "published" ? "selected" : ""}>Published</option>
          <option value="archived" ${project.status === "archived" ? "selected" : ""}>Archived</option>
        </select>
      </div>
      <div class="field-group">
        <label class="pink-label">Project Created / Last Updated</label>
        <div class="muted-text" style="font-size:0.9rem;">Created ${formatDateShort(project.created_at)} · Updated ${formatDateShort(project.updated_at)}</div>
      </div>
    `;

    panel.querySelector("#gen-save-slug").addEventListener("click", async (e) => {
      const slug = panel.querySelector("#gen-slug").value.trim();
      await withButtonLock(e.currentTarget, "Saving...", async () => {
        try {
          const res = await apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body: { slug } });
          project = res.project;
          showToast("URL slug updated!", "success");
          renderShell();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
    panel.querySelector("#gen-status").addEventListener("change", async (e) => {
      const res = await apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body: { status: e.target.value } });
      project = res.project;
      showToast(`Status set to ${project.status}`, "success");
      renderShell();
    });
  }

  // 2. Recipient Details
  function renderRecipient(panel) {
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎀 Recipient Details</h2>
      <p class="muted-text" style="margin:6px 0 20px;">Automatically populates across all screens in the birthday experience.</p>
      <form id="ed-recipient-form">
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Birthday person's name *</label>
            <input class="input-field" name="recipient_name" value="${esc(project.recipient_name)}" required />
          </div>
          <div class="field-group">
            <label class="pink-label">Nickname</label>
            <input class="input-field" name="recipient_nickname" value="${esc(project.recipient_nickname)}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Custom greeting name</label>
            <input class="input-field" name="greeting_name" value="${esc(project.greeting_name)}" placeholder="Defaults to nickname/name" />
          </div>
          <div class="field-group">
            <label class="pink-label">Your name *</label>
            <input class="input-field" name="creator_name" value="${esc(project.creator_name)}" required />
          </div>
          <div class="field-group">
            <label class="pink-label">Relationship category</label>
            <select class="select-field" name="relationship_category">
              <option value="friends" ${project.relationship_category === "friends" ? "selected" : ""}>Friends</option>
              <option value="family" ${project.relationship_category === "family" ? "selected" : ""}>Family</option>
              <option value="partner" ${project.relationship_category === "partner" ? "selected" : ""}>Partner</option>
            </select>
          </div>
          <div class="field-group">
            <label class="pink-label">Relationship label</label>
            <input class="input-field" name="relationship_label" value="${esc(project.relationship_label)}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Birthday date</label>
            <input class="input-field" name="birthday_date" value="${esc(project.birthday_date)}" placeholder="e.g. 28 September" />
          </div>
          <div class="field-group">
            <label class="pink-label">Age (optional)</label>
            <input class="input-field" type="number" min="1" max="130" name="age" value="${project.age ?? ""}" />
          </div>
        </div>
      </form>
    `;
    const form = panel.querySelector("#ed-recipient-form");
    form.addEventListener("input", () => {
      const fd = new FormData(form);
      const ageRaw = String(fd.get("age") || "").trim();
      const body = {
        recipient_name: String(fd.get("recipient_name") || ""),
        recipient_nickname: String(fd.get("recipient_nickname") || ""),
        greeting_name: String(fd.get("greeting_name") || ""),
        creator_name: String(fd.get("creator_name") || ""),
        relationship_category: String(fd.get("relationship_category") || "friends"),
        relationship_label: String(fd.get("relationship_label") || "Best friend"),
        birthday_date: String(fd.get("birthday_date") || ""),
        age: ageRaw ? Number(ageRaw) : null,
        clear_age: !ageRaw,
      };
      scheduleSave(() => apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body }));
    });
  }

  // 3. Access Password
  function renderPassword(panel) {
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🔐 Access Password & Secret Entry</h2>
      <p class="muted-text" style="margin:6px 0 20px;">Validated server-side. Private wishes, photos, videos, and letter stay hidden until unlocked.</p>
      <form id="ed-pass-form" style="max-width:460px;">
        <div class="field-group">
          <label class="pink-label">Lock Mode</label>
          <select class="select-field" name="password_mode" id="ed-pass-mode">
            <option value="pin" ${project.password_mode === "pin" ? "selected" : ""}>Numeric PIN (with animated keypad)</option>
            <option value="keyword" ${project.password_mode === "keyword" ? "selected" : ""}>Secret Keyword</option>
            <option value="password" ${project.password_mode === "password" ? "selected" : ""}>Custom Password</option>
            <option value="none" ${project.password_mode === "none" ? "selected" : ""}>No Password (open directly)</option>
          </select>
        </div>
        <div class="field-group" id="ed-pass-val-wrap" style="${project.password_mode === "none" ? "display:none;" : ""}">
          <label class="pink-label">${project.has_password ? "New PIN / Password (leave blank to keep current)" : "Set PIN / Secret Code"}</label>
          <input class="input-field" name="password_value" id="ed-pass-val" placeholder="${project.has_password ? "•••• (saved securely)" : "e.g. 2809 or bestie"}" />
        </div>
        <div class="field-group">
          <label class="pink-label">Optional Hint (shown on lock screen)</label>
          <input class="input-field" name="password_hint" value="${esc(project.password_hint || "")}" placeholder="e.g. Your birthday DDMM!" />
        </div>
        <button type="submit" class="btn btn-primary">Save Security Settings</button>
      </form>
    `;

    const modeSel = panel.querySelector("#ed-pass-mode");
    modeSel.addEventListener("change", () => {
      panel.querySelector("#ed-pass-val-wrap").style.display = modeSel.value === "none" ? "none" : "flex";
    });
    panel.querySelector("#ed-pass-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiRequest(`/api/projects/${project.id}/password`, {
          method: "PUT",
          body: {
            password_mode: fd.get("password_mode"),
            password_value: fd.get("password_value") || null,
            password_hint: fd.get("password_hint") || "",
          },
        });
        project = res.project;
        showToast("Secret access settings saved!", "success");
        renderPassword(panel);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  // 4. Independent Slide Texts, Intro & Finale
  function renderIntro(panel) {
    const intro = project.settings?.intro_config || {};
    const finalCfg = project.settings?.final_config || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">✨ Independent Slide Texts &amp; Personalization</h2>
      <p class="muted-text" style="margin:6px 0 14px;">
        Edit every slide's heading, subtitle, instruction, and button text independently. Only include <code>{name}</code> or <code>{sender}</code> where you want dynamic insertion.
      </p>

      <div class="placeholder-toolbar">
        <span style="font-size:0.82rem;font-weight:700;color:var(--heading);">Insert variable into selected field:</span>
        <button type="button" class="placeholder-chip" data-insert-var="{name}">+ {name} (Recipient)</button>
        <button type="button" class="placeholder-chip" data-insert-var="{sender}">+ {sender} (Your Name)</button>
      </div>

      <form id="ed-intro-form">
        <div class="pink-label" style="margin:4px 0 10px;">🔐 Secret Entry Gate</div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Secret Entry Heading</label>
            <input class="input-field" name="gate_heading" value="${esc(intro.gate_heading || "")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Secret Entry Subtitle</label>
            <input class="input-field" name="gate_subtitle" value="${esc(intro.gate_subtitle || "")}" />
          </div>
        </div>

        <hr style="border:none;border-top:1px solid rgba(36,20,33,0.08);margin:14px 0;" />
        <div class="pink-label" style="margin-bottom:10px;">💌 Envelope Intro, Question &amp; Reveal</div>
        <label style="display:flex;gap:10px;align-items:center;margin-bottom:10px;cursor:pointer;">
          <input type="checkbox" name="envelope_intro_enabled" ${intro.envelope_intro_enabled !== false ? "checked" : ""} />
          <span>Show animated sealed envelope reveal slide</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;margin-bottom:14px;cursor:pointer;">
          <input type="checkbox" name="dark_room_enabled" ${intro.dark_room_enabled !== false ? "checked" : ""} />
          <span>Show "Turn on the lights" dark-room transition before Birthday Reveal</span>
        </label>

        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Envelope Heading</label>
            <input class="input-field" name="envelope_heading" value="${esc(intro.envelope_heading || "There's something special waiting for you")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Envelope Button Text</label>
            <input class="input-field" name="envelope_button_text" value="${esc(intro.envelope_button_text || "Open Your Surprise ✨")}" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Envelope Subtitle</label>
          <input class="input-field" name="envelope_subtitle" value="${esc(intro.envelope_subtitle || "A personalized birthday celebration made with love & memories.")}" />
        </div>

        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Surprise Question Heading</label>
            <input class="input-field" name="question_heading" value="${esc(intro.question_heading || "Do you want a birthday surprise?")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Heart Balloon Pop Prompt</label>
            <input class="input-field" name="heart_scratch_instruction" value="${esc(intro.heart_scratch_instruction || "A little something, for you")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Question YES Button</label>
            <input class="input-field" name="question_yes_text" value="${esc(intro.question_yes_text || "YES !! 🎉")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Question NO Button</label>
            <input class="input-field" name="question_no_text" value="${esc(intro.question_no_text || "NO!! 🙈")}" />
          </div>
        </div>

        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Reveal Eyebrow</label>
            <input class="input-field" name="reveal_eyebrow" value="${esc(intro.reveal_eyebrow || "IT'S OFFICIALLY YOUR DAY")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Reveal Heading (Slide 4)</label>
            <input class="input-field" name="reveal_heading" value="${esc(intro.reveal_heading || "Happy Birthday,")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Reveal Button Text</label>
            <input class="input-field" name="reveal_button_text" value="${esc(intro.reveal_button_text || "Celebrate Together ✨")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Reveal Subtitle</label>
            <input class="input-field" name="reveal_subtitle" value="${esc(intro.reveal_subtitle || "")}" />
          </div>
        </div>

        <hr style="border:none;border-top:1px solid rgba(36,20,33,0.08);margin:14px 0;" />
        <div class="pink-label" style="margin-bottom:10px;">🎂 Cake Slide Texts</div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Cake Selection Heading</label>
            <input class="input-field" name="cake_heading" value="${esc(intro.cake_heading || "Choose a Birthday Cake 🎂")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Cake Selection Instruction</label>
            <input class="input-field" name="cake_pick_instruction" value="${esc(intro.cake_pick_instruction || "Select your favorite cake style to view it up close.")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Cake Presentation Heading</label>
            <input class="input-field" name="cake_assemble_heading" value="${esc(intro.cake_assemble_heading || "Your Birthday Cake 🎂")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Candle Wish Heading</label>
            <input class="input-field" name="cake_wish_heading" value="${esc(intro.cake_wish_heading || "Make a Birthday Wish ✨")}" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Candle Wish Instruction</label>
          <input class="input-field" name="cake_wish_instruction" value="${esc(intro.cake_wish_instruction || "Close your eyes, make a wish, and blow out the candles.")}" />
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Cake Cutting Heading</label>
            <input class="input-field" name="cake_cut_heading" value="${esc(intro.cake_cut_heading || "Cut the Birthday Cake 🔪🎂")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Cake Cutting Instruction</label>
            <input class="input-field" name="cake_cut_instruction" value="${esc(intro.cake_cut_instruction || "Swipe horizontally across the cake to cut a slice!")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Cake Sliced Heading</label>
            <input class="input-field" name="cake_done_heading" value="${esc(intro.cake_done_heading || "Yay! The cake is sliced! 🍰✨")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Cake Sliced Message</label>
            <input class="input-field" name="cake_done_message" value="${esc(intro.cake_done_message || "Fresh birthday cake slices ready to share — your birthday wish is on its way!")}" />
          </div>
        </div>

        <hr style="border:none;border-top:1px solid rgba(36,20,33,0.08);margin:14px 0;" />
        <div class="pink-label" style="margin-bottom:10px;">🎈 Balloons, Gift &amp; Galleries</div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Balloon Slide Heading</label>
            <input class="input-field" name="balloon_heading" value="${esc(intro.balloon_heading || "Pop Each Birthday Balloon 🎈")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Balloon Pop Instruction</label>
            <input class="input-field" name="balloon_instruction" value="${esc(intro.balloon_instruction || "Tap any balloon above to pop it and reveal a wish!")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">All Balloons Popped Heading</label>
            <input class="input-field" name="balloon_done_heading" value="${esc(intro.balloon_done_heading || "Every birthday wish is yours! 🎉")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Gift Box Button Text (Slide 9)</label>
            <input class="input-field" name="gift_button_text" value="${esc(intro.gift_button_text || "Unwrap Your Gift Box 🎁")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Photo Gallery Heading</label>
            <input class="input-field" name="photo_heading" value="${esc(intro.photo_heading || "Our Memory Lane 📸")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Photo Gallery Subtitle</label>
            <input class="input-field" name="photo_subtitle" value="${esc(intro.photo_subtitle || "Swipe horizontally along the hanging string · tap any photo for a closer view.")}" />
          </div>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Video Gallery Heading</label>
            <input class="input-field" name="video_heading" value="${esc(intro.video_heading || "Video Wishes & Memories 🎬")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Video Gallery Subtitle</label>
            <input class="input-field" name="video_subtitle" value="${esc(intro.video_subtitle || "Press play on these recorded birthday clips & cherished reels.")}" />
          </div>
        </div>

        <hr style="border:none;border-top:1px solid rgba(36,20,33,0.08);margin:14px 0;" />
        <div class="pink-label" style="margin-bottom:10px;">🌟 Final Celebration Slide</div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Final Celebration Heading</label>
            <input class="input-field" name="final_heading" value="${esc(finalCfg.heading || "Once Again, Happy Birthday!")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Replay Button Label</label>
            <input class="input-field" name="replay_button_text" value="${esc(finalCfg.replay_button_text || "Relive the Memories")}" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Final Closing Message</label>
          <textarea class="textarea-field" name="final_closing_message" rows="3">${esc(finalCfg.closing_message || "")}</textarea>
        </div>
      </form>
    `;

    const form = panel.querySelector("#ed-intro-form");
    let lastFocusedInput = form.querySelector("[name=envelope_heading]");
    form.querySelectorAll("input[type=text], input:not([type]), textarea").forEach((el) => {
      el.addEventListener("focus", () => {
        lastFocusedInput = el;
      });
    });

    const saveIntro = () => {
      const fd = new FormData(form);
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: {
            intro_config: {
              gate_heading: fd.get("gate_heading"),
              gate_subtitle: fd.get("gate_subtitle"),
              envelope_intro_enabled: form.querySelector("[name=envelope_intro_enabled]").checked,
              dark_room_enabled: form.querySelector("[name=dark_room_enabled]").checked,
              envelope_heading: fd.get("envelope_heading"),
              envelope_subtitle: fd.get("envelope_subtitle"),
              envelope_button_text: fd.get("envelope_button_text"),
              question_heading: fd.get("question_heading"),
              question_yes_text: fd.get("question_yes_text"),
              question_no_text: fd.get("question_no_text"),
              heart_scratch_instruction: fd.get("heart_scratch_instruction"),
              reveal_eyebrow: fd.get("reveal_eyebrow"),
              reveal_heading: fd.get("reveal_heading"),
              reveal_subtitle: fd.get("reveal_subtitle"),
              reveal_button_text: fd.get("reveal_button_text"),
              cake_heading: fd.get("cake_heading"),
              cake_pick_instruction: fd.get("cake_pick_instruction"),
              cake_assemble_heading: fd.get("cake_assemble_heading"),
              cake_wish_heading: fd.get("cake_wish_heading"),
              cake_wish_instruction: fd.get("cake_wish_instruction"),
              cake_cut_heading: fd.get("cake_cut_heading"),
              cake_cut_instruction: fd.get("cake_cut_instruction"),
              cake_done_heading: fd.get("cake_done_heading"),
              cake_done_message: fd.get("cake_done_message"),
              balloon_heading: fd.get("balloon_heading"),
              balloon_instruction: fd.get("balloon_instruction"),
              balloon_done_heading: fd.get("balloon_done_heading"),
              gift_button_text: fd.get("gift_button_text"),
              photo_heading: fd.get("photo_heading"),
              photo_subtitle: fd.get("photo_subtitle"),
              video_heading: fd.get("video_heading"),
              video_subtitle: fd.get("video_subtitle"),
            },
            final_config: {
              heading: fd.get("final_heading"),
              closing_message: fd.get("final_closing_message"),
              replay_button_text: fd.get("replay_button_text"),
            },
          },
        })
      );
    };

    panel.querySelectorAll("[data-insert-var]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!lastFocusedInput) return;
        const token = btn.dataset.insertVar;
        const start = lastFocusedInput.selectionStart ?? lastFocusedInput.value.length;
        const end = lastFocusedInput.selectionEnd ?? start;
        const val = lastFocusedInput.value;
        lastFocusedInput.value = val.slice(0, start) + token + val.slice(end);
        lastFocusedInput.focus();
        lastFocusedInput.setSelectionRange(start + token.length, start + token.length);
        saveIntro();
      });
    });

    form.addEventListener("input", saveIntro);
  }

  // 5. Birthday Wishes
  function renderWishes(panel) {
    const wishes = project.wishes || [];
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🌸 Personal Welcome & Birthday Wishes</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Displayed on the Personal Welcome screen right after the Birthday Reveal.</p>
      <div id="ed-wishes-list" style="display:flex;flex-direction:column;gap:14px;">
        ${wishes
          .map(
            (w, idx) => `
              <div style="background:#FFF9FB;border:1px solid rgba(36,20,33,0.08);border-radius:18px;padding:14px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                  <strong class="pink-label">Wish Card #${idx + 1}</strong>
                  ${wishes.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-wdel="${idx}">Remove</button>` : ""}
                </div>
                <div class="field-group">
                  <label class="pink-label">Heading</label>
                  <input class="input-field" data-widx="${idx}" data-wfield="heading" value="${esc(w.heading)}" />
                </div>
                <div class="field-group">
                  <label class="pink-label">Subtitle</label>
                  <input class="input-field" data-widx="${idx}" data-wfield="subtitle" value="${esc(w.subtitle)}" />
                </div>
                <div class="field-group" style="margin-bottom:0;">
                  <label class="pink-label">Message</label>
                  <textarea class="textarea-field" rows="3" data-widx="${idx}" data-wfield="body">${esc(w.body)}</textarea>
                </div>
              </div>`
          )
          .join("")}
      </div>
      <button type="button" class="btn btn-soft btn-sm" id="ed-add-wish" style="margin-top:14px;">+ Add Wish Card</button>
    `;

    const sync = (immediate = false) => {
      if (immediate) {
        return apiRequest(`/api/projects/${project.id}/wishes`, {
          method: "PUT",
          body: { wishes: project.wishes },
        }).then((r) => {
          project = r.project;
        });
      }
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/wishes`, {
          method: "PUT",
          body: { wishes: project.wishes },
        })
      );
    };

    panel.querySelectorAll("[data-wfield]").forEach((el) => {
      el.addEventListener("input", () => {
        project.wishes[Number(el.dataset.widx)][el.dataset.wfield] = el.value;
        sync(false);
      });
    });
    panel.querySelectorAll("[data-wdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        project.wishes.splice(Number(btn.dataset.wdel), 1);
        await sync(true);
        renderWishes(panel);
      });
    });
    panel.querySelector("#ed-add-wish").addEventListener("click", async () => {
      project.wishes.push({ heading: "Another Birthday Wish", subtitle: "", body: "" });
      await sync(true);
      renderWishes(panel);
    });
  }

  // 6. Cake Configuration (Max 2 Cakes Per Project)
  function renderCake(panel) {
    const cakes = project.cakes_config?.cakes || [];
    const selectedCakes = cakes.filter((c) => c.is_selected);
    const anim = project.settings?.animation_config || {};
    const cutsReq = Math.max(1, Math.min(6, Number(anim.cake_cuts_required ?? 2)));
    const asmEnabled = anim.cake_assembly_enabled !== false;

    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎂 Cake Configuration &amp; Slicing</h2>
      <p class="muted-text" style="margin:6px 0 16px;">Select <strong>1 or 2 cakes</strong> for this project, or upload a custom cake. Only your selected cake(s) appear on the live birthday page.</p>
      <div style="background:#FFF7FA;padding:14px 16px;border-radius:16px;margin-bottom:16px;display:flex;flex-direction:column;gap:12px;border:1px solid rgba(236,35,128,0.14);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div>
            <span class="ribbon-pill" style="font-size:0.84rem;">
              ${selectedCakes.length} / 2 Selected for Recipient
            </span>
            <div class="muted-text" style="font-size:0.84rem;margin-top:6px;">
              ${
                selectedCakes.length === 2
                  ? `Recipient chooses between <strong>${esc(selectedCakes[0].name)}</strong> and <strong>${esc(selectedCakes[1].name)}</strong>.`
                  : `Recipient receives <strong>${esc(selectedCakes[0]?.name || "the selected cake")}</strong> automatically (select a 2nd cake to offer a choice).`
              }
            </div>
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
          <input type="checkbox" id="ed-cake-asm" ${asmEnabled ? "checked" : ""} />
          <span style="font-weight:600;">Play automatic bottom-up layer assembly before decoration &amp; candles</span>
        </label>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <label class="pink-label" for="ed-cake-cuts" style="margin:0;">Suggested Cake Cuts:</label>
          <select class="select-field" id="ed-cake-cuts" style="width:auto;min-width:190px;padding:7px 12px;">
            <option value="1" ${cutsReq === 1 ? "selected" : ""}>1 Cut</option>
            <option value="2" ${cutsReq === 2 ? "selected" : ""}>2 Cuts (Default)</option>
            <option value="3" ${cutsReq === 3 ? "selected" : ""}>3 Cuts</option>
            <option value="4" ${cutsReq === 4 ? "selected" : ""}>4 Cuts</option>
            <option value="5" ${cutsReq === 5 ? "selected" : ""}>5 Cuts</option>
            <option value="6" ${cutsReq === 6 ? "selected" : ""}>6 Cuts</option>
          </select>
        </div>
      </div>
      <div class="cake-grid">
        ${cakes
          .map((c) => {
            const selIdx = selectedCakes.findIndex((s) => s.cake_key === c.cake_key);
            return `
              <button type="button" class="cake-select-card ${c.is_selected ? "selected" : ""}" data-edcake="${esc(c.cake_key)}" style="position:relative;">
                ${selIdx >= 0 ? `<span class="ribbon-pill" style="position:absolute;top:10px;right:10px;font-size:0.72rem;padding:3px 9px;">✓ #${selIdx + 1}</span>` : ""}
                ${renderCakeVisual(c, { size: 112 })}
                <strong>${esc(c.name)}</strong>
                <span class="muted-text" style="font-size:0.78rem;">${esc(c.description)}</span>
              </button>`;
          })
          .join("")}
      </div>
      <div style="margin-top:18px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <input class="input-field" id="ed-custom-cake-name" placeholder="Custom cake name" style="max-width:240px;" />
        <label class="btn btn-soft btn-sm" style="cursor:pointer;">
          Upload Custom Cake Image
          <input type="file" id="ed-custom-cake-file" accept=".jpg,.jpeg,.png,.webp" hidden />
        </label>
      </div>
    `;

    const saveCakeAnim = async () => {
      const res = await apiRequest(`/api/projects/${project.id}/settings`, {
        method: "PUT",
        body: {
          animation_config: {
            cake_assembly_enabled: panel.querySelector("#ed-cake-asm").checked,
            cake_cuts_required: Number(panel.querySelector("#ed-cake-cuts").value || 2),
          },
        },
      });
      project = res.project;
      showToast("Cake settings saved!", "success");
    };
    panel.querySelector("#ed-cake-asm").addEventListener("change", saveCakeAnim);
    panel.querySelector("#ed-cake-cuts").addEventListener("change", saveCakeAnim);

    panel.querySelectorAll("[data-edcake]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const next = computeNextCakeSelection(cakes, btn.dataset.edcake);
        if (next.error) {
          showToast(next.error, "error");
          return;
        }
        const res = await apiRequest(`/api/projects/${project.id}/cakes`, {
          method: "PUT",
          body: {
            selected_cake_keys: next.keys,
            allow_recipient_choice: next.keys.length > 1,
          },
        });
        project = res.project;
        showToast(`${next.keys.length} / 2 cake${next.keys.length > 1 ? "s" : ""} saved for this project!`, "success");
        renderCake(panel);
      });
    });

    panel.querySelector("#ed-custom-cake-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", panel.querySelector("#ed-custom-cake-name").value.trim() || "Custom Cake");
      try {
        const res = await apiRequest(`/api/projects/${project.id}/cakes/upload`, { method: "POST", body: fd });
        project = res.project;
        showToast("Custom cake added and selected!", "success");
        renderCake(panel);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  // 7. Balloon Messages
  function renderBalloons(panel) {
    const balloons = project.balloons || [];
    const th = project.settings?.theme_config || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎈 Balloon Messages</h2>
      <p class="muted-text" style="margin:6px 0 16px;">Each floating balloon bursts individually to reveal its own wish. Supports long messages.</p>

      <div class="choice-grid-2" style="margin-bottom:16px;background:#FFF7FA;padding:12px 14px;border-radius:16px;">
        <div class="field-group" style="margin-bottom:0;">
          <label class="pink-label">Balloon Size</label>
          <select class="select-field" id="ed-balloon-size">
            <option value="medium" ${th.balloon_size === "medium" ? "selected" : ""}>Medium</option>
            <option value="large" ${!th.balloon_size || th.balloon_size === "large" ? "selected" : ""}>Large &amp; Glossy (Recommended)</option>
            <option value="xl" ${th.balloon_size === "xl" ? "selected" : ""}>Extra Large</option>
          </select>
        </div>
        <div class="field-group" style="margin-bottom:0;">
          <label class="pink-label">Max Balloons Shown</label>
          <input type="number" class="input-field" id="ed-balloon-qty" min="1" max="12" value="${th.balloon_quantity || 5}" />
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
        ${balloons
          .map(
            (b, idx) => `
              <div style="display:flex;align-items:center;gap:8px;background:#FFF9FB;border:1px solid rgba(36,20,33,0.08);border-radius:16px;padding:10px;">
                <input type="color" value="${esc(b.color)}" data-bidx="${idx}" data-bf="color" style="width:30px;height:30px;border:none;background:none;" />
                <input class="input-field" value="${esc(b.emoji)}" data-bidx="${idx}" data-bf="emoji" style="width:48px;text-align:center;padding:7px;" />
                <input class="input-field" value="${esc(b.message)}" data-bidx="${idx}" data-bf="message" style="flex:1;" />
                <button type="button" class="btn btn-danger btn-sm" data-bdel="${idx}">✕</button>
              </div>`
          )
          .join("")}
      </div>
      <button type="button" class="btn btn-soft btn-sm" id="ed-add-balloon">+ Add Balloon</button>
    `;

    panel.querySelector("#ed-balloon-size").addEventListener("change", (e) =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: { theme_config: { balloon_size: e.target.value } },
        })
      )
    );
    panel.querySelector("#ed-balloon-qty").addEventListener("change", (e) =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: { theme_config: { balloon_quantity: Math.max(1, Math.min(12, Number(e.target.value) || 5)) } },
        })
      )
    );

    const sync = (imm = false) => {
      const body = { balloons: project.balloons.filter((b) => b.message.trim()) };
      if (imm) return apiRequest(`/api/projects/${project.id}/balloons`, { method: "PUT", body }).then((r) => (project = r.project));
      scheduleSave(() => apiRequest(`/api/projects/${project.id}/balloons`, { method: "PUT", body }));
    };
    panel.querySelectorAll("[data-bf]").forEach((el) => {
      el.addEventListener("input", () => {
        project.balloons[Number(el.dataset.bidx)][el.dataset.bf] = el.value;
        sync(false);
      });
    });
    panel.querySelectorAll("[data-bdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        project.balloons.splice(Number(btn.dataset.bdel), 1);
        await sync(true);
        renderBalloons(panel);
      });
    });
    panel.querySelector("#ed-add-balloon").addEventListener("click", async () => {
      project.balloons.push({ color: "#EC2380", emoji: "🎈", message: "Another reason you are amazing!" });
      await sync(true);
      renderBalloons(panel);
    });
  }

  // 8. Surprise Configuration (Option A: Mystery Machine / Option B: Gift Box)
  function renderSurprise(panel) {
    const sup = project.surprise || {};
    const style = sup.style || "mystery-machine";
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎁 Special Surprise Configuration</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Choose between the Mystery Slot Machine or the Animated Gift Box.</p>
      <div class="choice-grid-2" style="margin-bottom:18px;">
        <button type="button" class="choice-list-btn ${style === "mystery-machine" ? "selected" : ""}" data-sstyle="mystery-machine">
          🎰 <strong>Option A — Mystery Machine</strong><br/><span class="muted-text" style="font-size:0.8rem;">Three animated reels + spin reveal</span>
        </button>
        <button type="button" class="choice-list-btn ${style === "gift-box" ? "selected" : ""}" data-sstyle="gift-box">
          🎁 <strong>Option B — Animated Gift Box</strong><br/><span class="muted-text" style="font-size:0.8rem;">Moving ribbons + confetti lid pop</span>
        </button>
      </div>
      <form id="ed-surprise-form">
        <div class="field-group">
          <label class="pink-label">Screen Title</label>
          <input class="input-field" name="title" value="${esc(sup.title || "")}" />
        </div>
        <div class="field-group">
          <label class="pink-label">Subtitle</label>
          <input class="input-field" name="subtitle" value="${esc(sup.subtitle || "")}" />
        </div>
        <div class="field-group">
          <label class="pink-label">Reveal Heading</label>
          <input class="input-field" name="reveal_heading" value="${esc(sup.reveal_heading || "")}" />
        </div>
        <div class="field-group">
          <label class="pink-label">Reveal Message / Gift Voucher</label>
          <textarea class="textarea-field" name="reveal_message" rows="3">${esc(sup.reveal_message || "")}</textarea>
        </div>
        <div class="field-group">
          <label class="pink-label">Slot Machine Symbols (comma-separated emojis)</label>
          <input class="input-field" name="slot_symbols" value="${esc((sup.slot_symbols || ["🎂", "✨", "🎁", "🎈", "💛", "🌟"]).join(", "))}" />
        </div>
      </form>
    `;

    const save = () => {
      const fd = new FormData(panel.querySelector("#ed-surprise-form"));
      const syms = String(fd.get("slot_symbols") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return apiRequest(`/api/projects/${project.id}/surprise`, {
        method: "PUT",
        body: {
          style: project.surprise.style || "mystery-machine",
          title: fd.get("title"),
          subtitle: fd.get("subtitle"),
          reveal_heading: fd.get("reveal_heading"),
          reveal_message: fd.get("reveal_message"),
          reveal_image_url: sup.reveal_image_url || "",
          slot_symbols: syms.length ? syms : ["🎂", "✨", "🎁"],
        },
      });
    };

    panel.querySelectorAll("[data-sstyle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        project.surprise.style = btn.dataset.sstyle;
        const res = await save();
        project = res.project;
        renderSurprise(panel);
      });
    });

    panel.querySelector("#ed-surprise-form").addEventListener("input", () => {
      scheduleSave(save);
    });
  }

  // 9. Photo Gallery (Unified Horizontal Hanging Photo Wall + Focal Alignment)
  function renderPhotos(panel) {
    const photos = project.photos || [];
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">📸 Photo Memory Gallery (${photos.length} photos)</h2>
      <p class="muted-text" style="margin:6px 0 16px;">
        Photos are presented in one continuous <strong>Horizontal Hanging Photo Wall</strong> with original clarity, natural aspect ratios, smooth swiping/scrolling, and custom focal alignment.
      </p>

      <div class="dropzone-box" id="ed-photo-dz" style="margin-bottom:18px;">
        <div style="font-weight:700;">Click or Drag & Drop Multiple Photos</div>
        <div class="muted-text" style="font-size:0.83rem;margin-top:4px;">JPG, JPEG, PNG, WEBP · Unlimited count (50+ supported)</div>
        <input type="file" id="ed-photo-file" multiple accept=".jpg,.jpeg,.png,.webp" hidden />
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:14px;">
        ${photos
          .map(
            (p, idx) => `
              <div style="background:#FFFDFC;border:1px solid rgba(36,20,33,0.08);border-radius:18px;padding:10px;display:flex;flex-direction:column;gap:8px;">
                <img src="${esc(p.thumbnail_url || p.public_url)}" alt="Photo ${idx + 1}" style="width:100%;height:auto;border-radius:10px;" />
                <input class="input-field" value="${esc(p.caption)}" data-epcap="${esc(p.id)}" placeholder="Caption..." style="padding:7px 10px;font-size:0.84rem;" />
                <div style="display:flex;gap:6px;">
                  <input class="input-field" value="${esc(p.memory_date || "")}" data-epdate="${esc(p.id)}" placeholder="Date/year" style="padding:6px 8px;font-size:0.8rem;flex:1;" />
                  <input class="input-field" value="${esc(p.sticker || "✨")}" data-epstick="${esc(p.id)}" style="width:44px;padding:6px;text-align:center;" title="Sticker" />
                </div>
                <select class="select-field" data-epfocal="${esc(p.id)}" style="padding:5px 8px;font-size:0.78rem;" title="Subject position inside frames">
                  <option value="center" ${!p.focal_point || p.focal_point === "center" ? "selected" : ""}>Position: Center</option>
                  <option value="top" ${p.focal_point === "top" ? "selected" : ""}>Position: Top (Faces)</option>
                  <option value="bottom" ${p.focal_point === "bottom" ? "selected" : ""}>Position: Bottom</option>
                  <option value="left" ${p.focal_point === "left" ? "selected" : ""}>Position: Left</option>
                  <option value="right" ${p.focal_point === "right" ? "selected" : ""}>Position: Right</option>
                </select>
                <div style="display:flex;justify-content:space-between;gap:4px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-ghost btn-sm" data-epmove="${idx}:-1">←</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-epmove="${idx}:1">→</button>
                  <label class="btn btn-outline btn-sm" style="cursor:pointer;padding:6px 10px;">
                    Replace
                    <input type="file" data-epreplace="${esc(p.id)}" accept=".jpg,.jpeg,.png,.webp" hidden />
                  </label>
                  <button type="button" class="btn btn-danger btn-sm" data-epdel="${esc(p.id)}">✕</button>
                </div>
              </div>`
          )
          .join("")}
      </div>
    `;

    const dz = panel.querySelector("#ed-photo-dz");
    const inp = panel.querySelector("#ed-photo-file");
    let uploadingEd = false;
    const upload = async (files) => {
      if (!files?.length || uploadingEd) return;
      uploadingEd = true;
      inp.disabled = true;
      const origDzHtml = dz.innerHTML;
      dz.style.opacity = "0.72";
      dz.innerHTML = `<div style="font-size:1.6rem;margin-bottom:4px;">⏳</div><strong>Uploading ${files.length} photo(s)...</strong><div class="muted-text" style="font-size:0.82rem;">Creating thumbnails &amp; saving to storage</div>`;
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append("files", f));
      setStatus("Uploading photos...");
      try {
        const upRes = await apiRequest(`/api/projects/${project.id}/photos`, { method: "POST", body: fd });
        project.photos = [...(project.photos || []), ...(upRes.photos || [])];
        setStatus("Saved ✓");
        showToast(`${files.length} photo(s) added!`, "success");
        renderPhotos(panel);
      } catch (err) {
        uploadingEd = false;
        inp.disabled = false;
        dz.style.opacity = "";
        dz.innerHTML = origDzHtml;
        setStatus("Upload failed");
        showToast(err.message, "error");
      }
    };
    dz.addEventListener("click", () => inp.click());
    inp.addEventListener("change", (e) => upload(e.target.files));
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("drag-over");
    });
    dz.addEventListener("dragleave", () => dz.classList.remove("drag-over"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("drag-over");
      upload(e.dataTransfer.files);
    });

    const bindMeta = (attr, field) => {
      panel.querySelectorAll(`[${attr}]`).forEach((el) => {
        el.addEventListener("input", () => {
          const pid = el.getAttribute(attr);
          const item = project.photos.find((x) => x.id === pid);
          if (item) item[field] = el.value;
          scheduleSave(() =>
            apiRequest(`/api/projects/${project.id}/photos/${pid}`, {
              method: "PATCH",
              body: { [field]: el.value },
            })
          );
        });
      });
    };
    bindMeta("data-epcap", "caption");
    bindMeta("data-epdate", "memory_date");
    bindMeta("data-epstick", "sticker");
    panel.querySelectorAll("[data-epfocal]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const pid = sel.getAttribute("data-epfocal");
        scheduleSave(() =>
          apiRequest(`/api/projects/${project.id}/photos/${pid}`, {
            method: "PATCH",
            body: { focal_point: sel.value },
          })
        );
      });
    });

    panel.querySelectorAll("[data-epmove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [iStr, dStr] = btn.dataset.epmove.split(":");
        const i = Number(iStr);
        const j = i + Number(dStr);
        if (j < 0 || j >= project.photos.length) return;
        [project.photos[i], project.photos[j]] = [project.photos[j], project.photos[i]];
        await apiRequest(`/api/projects/${project.id}/photos/reorder`, {
          method: "PUT",
          body: { ordered_ids: project.photos.map((x) => x.id) },
        });
        renderPhotos(panel);
      });
    });

    panel.querySelectorAll("[data-epreplace]").forEach((inpRep) => {
      inpRep.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        await apiRequest(`/api/projects/${project.id}/photos/${inpRep.dataset.epreplace}/replace`, {
          method: "POST",
          body: fd,
        });
        const r = await apiRequest(`/api/projects/${project.id}`);
        project = r.project;
        showToast("Photo replaced!", "success");
        renderPhotos(panel);
      });
    });

    panel.querySelectorAll("[data-epdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await apiRequest(`/api/projects/${project.id}/photos/${btn.dataset.epdel}`, { method: "DELETE" });
        project.photos = project.photos.filter((x) => x.id !== btn.dataset.epdel);
        renderPhotos(panel);
      });
    });
  }

  // 10. Video Gallery (Categorized: Our Memories vs Birthday Wishes + Order Controls)
  function renderVideos(panel) {
    const videos = project.videos || [];
    const frameStyle = project.settings?.theme_config?.video_frame_style || "balloon-hanging";
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎬 Video Gallery (${videos.length})</h2>
      <p class="muted-text" style="margin:6px 0 18px;">
        Organize videos into <strong>Our Memories</strong> (shared moments/trips) and <strong>Birthday Surprise / Birthday Wishes</strong> (AI or personalized greetings). Frames automatically preserve landscape or portrait proportions.
      </p>

      <div class="field-group">
        <label class="pink-label">Video Frame Style</label>
        <select class="select-field" id="ed-video-frame" style="max-width:320px;">
          <option value="balloon-hanging" ${frameStyle === "balloon-hanging" ? "selected" : ""}>Balloon-Hanging Celebration Frame</option>
          <option value="polaroid" ${frameStyle === "polaroid" ? "selected" : ""}>Polaroid Video Frame</option>
          <option value="vintage-tv" ${frameStyle === "vintage-tv" ? "selected" : ""}>Vintage Pastel TV Frame</option>
          <option value="camera" ${frameStyle === "camera" ? "selected" : ""}>Camera Viewfinder Frame</option>
          <option value="cinematic" ${frameStyle === "cinematic" ? "selected" : ""}>Gold-Trimmed Cinematic Frame</option>
        </select>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:18px;background:#FFF9FB;padding:14px;border-radius:16px;">
        <select class="select-field" id="ed-vid-category" style="max-width:260px;">
          <option value="memories">Category: Our Memories</option>
          <option value="wishes">Category: Birthday Surprise / Wishes</option>
        </select>
        <input class="input-field" id="ed-vid-title" placeholder="Video title (e.g. Birthday Shoutout)" style="flex:1;min-width:180px;" />
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
          Upload Video Clip
          <input type="file" id="ed-vid-file" accept=".mp4,.webm,.mov,.m4v" hidden />
        </label>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(265px,1fr));gap:14px;">
        ${videos
          .map(
            (v, idx) => `
              <div style="background:#FFFDFC;border:1px solid rgba(36,20,33,0.08);border-radius:18px;padding:12px;display:flex;flex-direction:column;gap:8px;">
                <video src="${esc(v.public_url)}" controls preload="metadata" style="width:100%;border-radius:10px;background:#000;"></video>
                <select class="select-field" data-vcat="${esc(v.id)}" style="padding:6px 10px;font-size:0.84rem;font-weight:700;">
                  <option value="memories" ${(v.category || "memories") === "memories" ? "selected" : ""}>🎞️ Our Memories</option>
                  <option value="wishes" ${v.category === "wishes" ? "selected" : ""}>🥳 Birthday Surprise / Wishes</option>
                </select>
                <input class="input-field" value="${esc(v.title)}" data-vtitle="${esc(v.id)}" placeholder="Title" style="padding:7px 10px;" />
                <input class="input-field" value="${esc(v.caption)}" data-vcap="${esc(v.id)}" placeholder="Description / caption..." style="padding:7px 10px;font-size:0.85rem;" />
                <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="btn btn-ghost btn-sm" data-vmove="${idx}:-1" title="Move Earlier">←</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-vmove="${idx}:1" title="Move Later">→</button>
                  </div>
                  <button type="button" class="btn btn-danger btn-sm" data-vdel="${esc(v.id)}">Delete</button>
                </div>
              </div>`
          )
          .join("")}
      </div>
    `;

    panel.querySelector("#ed-video-frame").addEventListener("change", (e) =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: { theme_config: { video_frame_style: e.target.value } },
        })
      )
    );

    panel.querySelector("#ed-vid-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", panel.querySelector("#ed-vid-title").value.trim() || file.name);
      fd.append("category", panel.querySelector("#ed-vid-category").value || "memories");
      setStatus("Uploading video...");
      try {
        await apiRequest(`/api/projects/${project.id}/videos`, { method: "POST", body: fd });
        const r = await apiRequest(`/api/projects/${project.id}`);
        project = r.project;
        setStatus("Saved ✓");
        showToast("Video uploaded!", "success");
        renderVideos(panel);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    panel.querySelectorAll("[data-vcat]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const vid = project.videos.find((x) => x.id === sel.dataset.vcat);
        if (vid) vid.category = sel.value;
        scheduleSave(() =>
          apiRequest(`/api/projects/${project.id}/videos/${sel.dataset.vcat}`, {
            method: "PATCH",
            body: { category: sel.value },
          })
        );
      });
    });
    panel.querySelectorAll("[data-vtitle]").forEach((el) => {
      el.addEventListener("input", () =>
        scheduleSave(() =>
          apiRequest(`/api/projects/${project.id}/videos/${el.dataset.vtitle}`, {
            method: "PATCH",
            body: { title: el.value },
          })
        )
      );
    });
    panel.querySelectorAll("[data-vcap]").forEach((el) => {
      el.addEventListener("input", () =>
        scheduleSave(() =>
          apiRequest(`/api/projects/${project.id}/videos/${el.dataset.vcap}`, {
            method: "PATCH",
            body: { caption: el.value },
          })
        )
      );
    });
    panel.querySelectorAll("[data-vmove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [iStr, dStr] = btn.dataset.vmove.split(":");
        const i = Number(iStr);
        const j = i + Number(dStr);
        if (j < 0 || j >= project.videos.length) return;
        [project.videos[i], project.videos[j]] = [project.videos[j], project.videos[i]];
        await apiRequest(`/api/projects/${project.id}/videos/reorder`, {
          method: "PUT",
          body: { ordered_ids: project.videos.map((x) => x.id) },
        });
        renderVideos(panel);
      });
    });
    panel.querySelectorAll("[data-vdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await apiRequest(`/api/projects/${project.id}/videos/${btn.dataset.vdel}`, { method: "DELETE" });
        project.videos = project.videos.filter((x) => x.id !== btn.dataset.vdel);
        renderVideos(panel);
      });
    });
  }

  // 11. Personal Letter
  function renderLetter(panel) {
    const ltr = project.letter || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">💌 Personal Letter</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Revealed inside an animated envelope with character-by-character live typing.</p>
      <form id="ed-letter-form">
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Letter Heading</label>
            <input class="input-field" name="heading" value="${esc(ltr.heading || "A Little Letter For You")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Letter Date</label>
            <input class="input-field" name="letter_date" value="${esc(ltr.letter_date || "")}" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Opening Line</label>
          <input class="input-field" name="opening_line" value="${esc(ltr.opening_line || "")}" />
        </div>
        <div class="field-group">
          <label class="pink-label">Main Letter</label>
          <textarea class="textarea-field" name="body" rows="8">${esc(ltr.body || "")}</textarea>
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Closing Line</label>
            <input class="input-field" name="closing_line" value="${esc(ltr.closing_line || "")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Signature</label>
            <input class="input-field" name="signature" value="${esc(ltr.signature || "")}" />
          </div>
        </div>
        <div class="field-group" style="max-width:240px;">
          <label class="pink-label">Typing Speed</label>
          <select class="select-field" name="typing_speed">
            <option value="slow" ${ltr.typing_speed === "slow" ? "selected" : ""}>Slow</option>
            <option value="natural" ${!ltr.typing_speed || ltr.typing_speed === "natural" ? "selected" : ""}>Natural</option>
            <option value="fast" ${ltr.typing_speed === "fast" ? "selected" : ""}>Fast</option>
          </select>
        </div>
      </form>
    `;

    const form = panel.querySelector("#ed-letter-form");
    form.addEventListener("input", () => {
      const fd = new FormData(form);
      const body = {
        heading: fd.get("heading"),
        letter_date: fd.get("letter_date"),
        opening_line: fd.get("opening_line"),
        body: fd.get("body"),
        closing_line: fd.get("closing_line"),
        signature: fd.get("signature"),
        typing_speed: fd.get("typing_speed"),
      };
      scheduleSave(() => apiRequest(`/api/projects/${project.id}/letter`, { method: "PUT", body }));
    });
  }

  // 12. Background Music & Audio 🎵
  function renderMusic(panel) {
    const tracks = project.music_tracks || [];
    const enabled = project.settings?.music_enabled !== false;
    const usage = project.audio_usage || { used_bytes: 0, max_track_bytes: 25 * 1024 * 1024 };
    const usedMb = (usage.used_bytes / (1024 * 1024)).toFixed(2);
    const maxMb = Math.round(usage.max_track_bytes / (1024 * 1024));
    const primaryTrack = tracks.find((t) => t.is_primary) || tracks[0] || null;

    let previewPlayingId =
      !adminPreviewAudio.paused && adminPreviewAudio.datasetTrackId ? adminPreviewAudio.datasetTrackId : null;

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:12px;">
        <div>
          <h2 class="serif-heading" style="font-size:1.6rem;">🎵 Background Music & Audio</h2>
          <p class="muted-text" style="margin:6px 0 0;">
            Upload your own songs (MP3, WAV, OGG, M4A, AAC). Selected music plays continuously across every screen without restarting.
          </p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" id="ed-music-live-preview">Preview Website with Music 👀</button>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;background:#FFF7FA;border:1px solid rgba(236,35,128,0.16);padding:12px 16px;border-radius:16px;margin-bottom:16px;">
        <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
          <input type="checkbox" id="ed-music-enabled" ${enabled ? "checked" : ""} />
          <span style="font-weight:700;">Enable continuous background music for this project</span>
        </label>
        <span class="muted-text" style="font-size:0.82rem;">
          Project audio used: <strong>${usedMb} MB</strong> · Max per song: <strong>${maxMb} MB</strong> (100% free self-hosted)
        </span>
      </div>

      <!-- Upload New Songs -->
      <div style="padding:16px;background:#FFF9FB;border:1.5px dashed rgba(236,35,128,0.3);border-radius:18px;margin-bottom:18px;">
        <div class="pink-label" style="margin-bottom:10px;">UPLOAD MUSIC FROM COMPUTER OR PHONE</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <input class="input-field" id="ed-track-title" placeholder="Song title (optional for multi-upload)" style="flex:1;min-width:180px;" />
          <label style="display:flex;align-items:center;gap:6px;font-size:0.86rem;font-weight:600;cursor:pointer;">
            <input type="checkbox" id="ed-track-loop" checked />
            Loop
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-size:0.86rem;font-weight:600;cursor:pointer;">
            <input type="checkbox" id="ed-track-primary" ${!tracks.length ? "checked" : ""} />
            Set as Primary
          </label>
          <label class="btn btn-primary btn-sm" style="cursor:pointer;">
            + Upload Audio File(s)
            <input type="file" id="ed-track-file" multiple accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*" hidden />
          </label>
        </div>
      </div>

      <!-- Track List -->
      <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:22px;">
        ${
          tracks.length
            ? tracks
                .map((t) => {
                  const isPlayingThis = previewPlayingId === t.id;
                  return `
                    <div style="background:${t.is_primary ? "#FFF5F9" : "#FFFDFC"};border:1.5px solid ${
                    t.is_primary ? "var(--primary)" : "rgba(36,20,33,0.09)"
                  };border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px;">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                        <div style="display:flex;align-items:center;gap:10px;">
                          <button type="button" class="music-disc-btn ${isPlayingThis ? "playing" : ""}" data-mplay="${esc(t.id)}" title="Preview song">
                            ${isPlayingThis ? "⏸" : "▶"}
                          </button>
                          <div>
                            <div style="font-weight:800;color:var(--heading);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                              <span>${esc(t.title)}</span>
                              ${
                                t.is_primary
                                  ? `<span style="background:var(--primary);color:#fff;font-size:0.7rem;padding:2px 9px;border-radius:999px;">PRIMARY SONG</span>`
                                  : ""
                              }
                            </div>
                            <div class="muted-text" style="font-size:0.78rem;">
                              Volume: ${Math.round((t.volume ?? 0.65) * 100)}% · Loop: ${t.loop_enabled !== false ? "On" : "Off"}
                            </div>
                          </div>
                        </div>

                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          ${
                            !t.is_primary
                              ? `<button type="button" class="btn btn-soft btn-sm" data-mprimary="${esc(t.id)}">Select as Primary</button>`
                              : ""
                          }
                          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                            Replace
                            <input type="file" data-mreplace="${esc(t.id)}" accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*" hidden />
                          </label>
                          <button type="button" class="btn btn-danger btn-sm" data-mdel="${esc(t.id)}">Delete</button>
                        </div>
                      </div>

                      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
                        <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;font-weight:600;flex:1;min-width:180px;">
                          <span>Volume (${Math.round((t.volume ?? 0.65) * 100)}%):</span>
                          <input type="range" min="0" max="1" step="0.05" value="${t.volume ?? 0.65}" data-mvol="${esc(t.id)}" style="flex:1;" />
                        </label>
                        <label style="display:flex;align-items:center;gap:6px;font-size:0.84rem;font-weight:600;cursor:pointer;">
                          <input type="checkbox" data-mloop="${esc(t.id)}" ${t.loop_enabled !== false ? "checked" : ""} />
                          <span>Continuous Loop</span>
                        </label>
                      </div>
                    </div>`;
                })
                .join("")
            : `<p class="muted-text">No background songs uploaded yet. Upload an MP3, WAV, or OGG file above to get started.</p>`
        }
      </div>

      <!-- Admin Live Player Preview Bar -->
      ${
        primaryTrack
          ? `<div style="background:#FFF8FB;border:1px solid rgba(236,35,128,0.18);border-radius:18px;padding:14px 16px;margin-bottom:22px;">
               <div class="pink-label" style="margin-bottom:8px;">ADMIN PLAYER TESTER (ACTIVE PRIMARY SONG)</div>
               <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                 <div style="display:flex;align-items:center;gap:10px;">
                   <button type="button" class="music-disc-btn ${previewPlayingId === primaryTrack.id ? "playing" : ""}" id="admin-tester-play">
                     ${previewPlayingId === primaryTrack.id ? "⏸" : "▶"}
                   </button>
                   <div>
                     <div style="font-weight:700;font-size:0.93rem;">${esc(primaryTrack.title)}</div>
                     <div id="admin-tester-status" class="muted-text" style="font-size:0.78rem;">
                       ${previewPlayingId === primaryTrack.id ? "Playing preview..." : "Ready to test"} · Loop ${primaryTrack.loop_enabled !== false ? "Enabled" : "Disabled"}
                     </div>
                   </div>
                 </div>
                 <div style="display:flex;align-items:center;gap:8px;">
                   <button type="button" class="btn btn-outline btn-sm" id="admin-tester-mute">${adminPreviewAudio.muted ? "Unmute 🔇" : "Mute 🔊"}</button>
                   <button type="button" class="btn btn-soft btn-sm" id="admin-tester-stop">Stop</button>
                 </div>
               </div>
             </div>`
          : ""
      }

      <hr style="border:none;border-top:1px solid rgba(36,20,33,0.08);margin:20px 0;" />
      <div id="embedded-sfx-section"></div>
    `;

    renderSfxBody(panel.querySelector("#embedded-sfx-section"));

    panel.querySelector("#ed-music-live-preview").addEventListener("click", () => {
      adminPreviewAudio.pause();
      window.open(`/preview/${project.id}`, "_blank");
    });

    panel.querySelector("#ed-music-enabled").addEventListener("change", async (e) => {
      const res = await apiRequest(`/api/projects/${project.id}/settings`, {
        method: "PUT",
        body: { music_enabled: e.target.checked },
      });
      project = res.project;
      showToast(e.target.checked ? "Background music enabled!" : "Background music disabled.", "success");
    });

    panel.querySelector("#ed-track-file").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      const customTitle = panel.querySelector("#ed-track-title").value.trim();
      const loopEn = panel.querySelector("#ed-track-loop").checked;
      const makePrimary = panel.querySelector("#ed-track-primary").checked;

      setStatus("Uploading song(s)...");
      try {
        for (let i = 0; i < files.length; i++) {
          const fd = new FormData();
          fd.append("file", files[i]);
          fd.append("title", files.length === 1 && customTitle ? customTitle : files[i].name.replace(/\.[^.]+$/, ""));
          fd.append("section_key", "global");
          fd.append("volume", String(project.settings?.default_volume ?? 0.65));
          fd.append("loop_enabled", String(loopEn));
          fd.append("is_primary", String(makePrimary && i === 0));
          const res = await apiRequest(`/api/projects/${project.id}/music`, { method: "POST", body: fd });
          project = res.project;
        }
        setStatus("Saved ✓");
        showToast(`${files.length} music track(s) uploaded!`, "success");
        renderMusic(panel);
      } catch (err) {
        setStatus("Upload failed");
        showToast(err.message, "error");
      }
    });

    function toggleAdminPreview(track) {
      if (!track) return;
      if (adminPreviewAudio.datasetTrackId === track.id && !adminPreviewAudio.paused) {
        adminPreviewAudio.pause();
        renderMusic(panel);
        return;
      }
      adminPreviewAudio.pause();
      adminPreviewAudio.datasetTrackId = track.id;
      adminPreviewAudio.src = track.public_url;
      adminPreviewAudio.loop = track.loop_enabled !== false;
      adminPreviewAudio.volume = adminPreviewAudio.muted ? 0 : (track.volume ?? 0.65);
      adminPreviewAudio.play().then(() => renderMusic(panel)).catch((err) => {
        showToast("Unable to preview audio: " + err.message, "error");
      });
    }

    panel.querySelectorAll("[data-mplay]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = project.music_tracks.find((x) => x.id === btn.dataset.mplay);
        toggleAdminPreview(t);
      });
    });

    panel.querySelector("#admin-tester-play")?.addEventListener("click", () => toggleAdminPreview(primaryTrack));
    panel.querySelector("#admin-tester-mute")?.addEventListener("click", () => {
      adminPreviewAudio.muted = !adminPreviewAudio.muted;
      renderMusic(panel);
    });
    panel.querySelector("#admin-tester-stop")?.addEventListener("click", () => {
      adminPreviewAudio.pause();
      adminPreviewAudio.currentTime = 0;
      renderMusic(panel);
    });

    panel.querySelectorAll("[data-mprimary]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await apiRequest(`/api/projects/${project.id}/music/${btn.dataset.mprimary}`, {
          method: "PATCH",
          body: { is_primary: true },
        });
        project = res.project;
        showToast("Primary background song updated!", "success");
        renderMusic(panel);
      });
    });

    panel.querySelectorAll("[data-mvol]").forEach((rng) => {
      rng.addEventListener("input", () => {
        if (adminPreviewAudio.datasetTrackId === rng.dataset.mvol) {
          adminPreviewAudio.volume = adminPreviewAudio.muted ? 0 : Number(rng.value);
        }
      });
      rng.addEventListener("change", async () => {
        const res = await apiRequest(`/api/projects/${project.id}/music/${rng.dataset.mvol}`, {
          method: "PATCH",
          body: { volume: Number(rng.value) },
        });
        project = res.project;
        showToast("Track volume saved!", "success");
        renderMusic(panel);
      });
    });

    panel.querySelectorAll("[data-mloop]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        if (adminPreviewAudio.datasetTrackId === cb.dataset.mloop) {
          adminPreviewAudio.loop = cb.checked;
        }
        const res = await apiRequest(`/api/projects/${project.id}/music/${cb.dataset.mloop}`, {
          method: "PATCH",
          body: { loop_enabled: cb.checked },
        });
        project = res.project;
        showToast(cb.checked ? "Loop enabled!" : "Loop disabled!", "success");
        renderMusic(panel);
      });
    });

    panel.querySelectorAll("[data-mreplace]").forEach((inp) => {
      inp.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        const res = await apiRequest(`/api/projects/${project.id}/music/${inp.dataset.mreplace}/replace`, {
          method: "POST",
          body: fd,
        });
        project = res.project;
        adminPreviewAudio.pause();
        showToast("Song file replaced!", "success");
        renderMusic(panel);
      });
    });

    panel.querySelectorAll("[data-mdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (adminPreviewAudio.datasetTrackId === btn.dataset.mdel) {
          adminPreviewAudio.pause();
          adminPreviewAudio.removeAttribute("src");
        }
        const res = await apiRequest(`/api/projects/${project.id}/music/${btn.dataset.mdel}`, { method: "DELETE" });
        project = res.project;
        showToast("Track removed.", "success");
        renderMusic(panel);
      });
    });
  }

  // 13. Sound Effects (also embedded in Background Music & Audio)
  function renderSfxBody(targetEl) {
    const s = project.settings || {};
    const customSfx = project.sfx_tracks || [];

    targetEl.innerHTML = `
      <h3 class="serif-heading" style="font-size:1.45rem;">🔊 Sound Effects Manager (Optional)</h3>
      <p class="muted-text" style="margin:6px 0 14px;">
        Free built-in celebratory sound effects play by default without interrupting background music. You may optionally upload custom audio per interaction.
      </p>
      <div style="display:flex;flex-direction:column;gap:12px;max-width:520px;margin-bottom:18px;">
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="sfx-en" ${s.sfx_enabled !== false ? "checked" : ""} />
          <span>Enable interactive celebration & pop sound effects</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="sfx-type" ${s.typing_sfx_enabled !== false ? "checked" : ""} />
          <span>Enable gentle typewriter sound during Personal Letter</span>
        </label>
        <div class="field-group" style="margin-bottom:0;">
          <label class="pink-label">Default Audio Volume (${Math.round((s.default_volume ?? 0.65) * 100)}%)</label>
          <input type="range" min="0" max="1" step="0.05" id="sfx-vol" value="${s.default_volume ?? 0.65}" />
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;">
        ${SFX_EVENT_LABELS.map((ev) => {
          const item = customSfx.find((x) => x.event_key === ev.key);
          return `
            <div style="background:#FFFDFC;border:1px solid rgba(36,20,33,0.08);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:0.9rem;">${ev.icon} ${esc(ev.label)}</strong>
                <button type="button" class="btn btn-ghost btn-sm" data-sfxtest="${ev.key}">Test ▶</button>
              </div>
              <div class="muted-text" style="font-size:0.78rem;">
                ${item ? `Custom: ${esc(item.title)}` : "Using built-in free synth sound"}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                  ${item ? "Replace" : "Upload Custom"}
                  <input type="file" data-sfxup="${ev.key}" accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*" hidden />
                </label>
                ${
                  item
                    ? `<button type="button" class="btn btn-danger btn-sm" data-sfxdel="${ev.key}">Reset Default</button>`
                    : ""
                }
              </div>
            </div>`;
        }).join("")}
      </div>
    `;

    const save = () =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: {
            sfx_enabled: targetEl.querySelector("#sfx-en").checked,
            typing_sfx_enabled: targetEl.querySelector("#sfx-type").checked,
            default_volume: Number(targetEl.querySelector("#sfx-vol").value),
          },
        })
      );
    targetEl.querySelector("#sfx-en").addEventListener("change", save);
    targetEl.querySelector("#sfx-type").addEventListener("change", save);
    targetEl.querySelector("#sfx-vol").addEventListener("input", save);

    targetEl.querySelectorAll("[data-sfxtest]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.enabled = true;
        sfx.configureCustomTracks(project.sfx_tracks || []);
        sfx.playEvent(btn.dataset.sfxtest);
      });
    });

    targetEl.querySelectorAll("[data-sfxup]").forEach((inp) => {
      inp.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        const res = await apiRequest(`/api/projects/${project.id}/sfx/${inp.dataset.sfxup}`, {
          method: "POST",
          body: fd,
        });
        project = res.project;
        showToast("Custom sound effect uploaded!", "success");
        renderSfxBody(targetEl);
      });
    });

    targetEl.querySelectorAll("[data-sfxdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await apiRequest(`/api/projects/${project.id}/sfx/${btn.dataset.sfxdel}`, {
          method: "DELETE",
        });
        project = res.project;
        showToast("Reverted to built-in sound effect.", "success");
        renderSfxBody(targetEl);
      });
    });
  }

  function renderSfx(panel) {
    panel.innerHTML = `<div id="sfx-standalone-root"></div>`;
    renderSfxBody(panel.querySelector("#sfx-standalone-root"));
  }

  // 12b. Dedicated Personalized Song Slide ("A SONG JUST FOR YOU")
  function renderSongSlideEditor(panel) {
    const cfg = project.settings?.song_slide_config || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎧 Dedicated Personalized Song Slide</h2>
      <p class="muted-text" style="margin:6px 0 18px;">
        A dedicated "A SONG JUST FOR YOU" slide separate from continuous background music. Background music automatically pauses while this song plays, then resumes from its exact saved position afterward.
      </p>

      <div style="display:flex;flex-direction:column;gap:12px;background:#FFF7FA;padding:14px 16px;border-radius:16px;margin-bottom:18px;">
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;font-weight:700;">
          <input type="checkbox" id="ss-enabled" ${cfg.enabled ? "checked" : ""} />
          <span>Enable "A SONG JUST FOR YOU" dedicated slide</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="ss-required" ${cfg.required !== false ? "checked" : ""} />
          <span>Require minimum listening duration before unlocking Continue</span>
        </label>
      </div>

      <div style="padding:16px;background:#FFF9FB;border:1.5px dashed rgba(236,35,128,0.3);border-radius:18px;margin-bottom:18px;">
        <div class="pink-label" style="margin-bottom:8px;">UPLOAD DEDICATED SONG (MP3, WAV, OGG, M4A)</div>
        ${
          cfg.public_url
            ? `<div style="margin-bottom:12px;">
                 <audio src="${esc(cfg.public_url)}" controls style="width:100%;height:40px;"></audio>
               </div>`
            : `<p class="muted-text" style="font-size:0.86rem;margin:0 0 10px;">No dedicated song uploaded yet.</p>`
        }
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <label class="btn btn-primary btn-sm" style="cursor:pointer;">
            ${cfg.public_url ? "Replace Song File" : "Upload Personalized Song"}
            <input type="file" id="ss-file" accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*" hidden />
          </label>
          ${
            cfg.public_url
              ? `<button type="button" class="btn btn-danger btn-sm" id="ss-delete">Remove Song</button>`
              : ""
          }
        </div>
      </div>

      <form id="ss-meta-form">
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Song Title</label>
            <input class="input-field" name="title" value="${esc(cfg.title || "A Song Just For You")}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Artist / Subtitle</label>
            <input class="input-field" name="artist" value="${esc(cfg.artist || "")}" placeholder="e.g. Dedicated by Aditya" />
          </div>
          <div class="field-group">
            <label class="pink-label">Minimum Listen Duration (seconds)</label>
            <input type="number" class="input-field" name="min_listen_seconds" min="5" max="120" value="${cfg.min_listen_seconds ?? 22}" />
          </div>
          <div class="field-group">
            <label class="pink-label">Playback Volume (${Math.round((cfg.volume ?? 0.75) * 100)}%)</label>
            <input type="range" name="volume" min="0" max="1" step="0.05" value="${cfg.volume ?? 0.75}" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Personalized Song Note</label>
          <textarea class="textarea-field" name="description" rows="2">${esc(cfg.description || "")}</textarea>
        </div>
      </form>
    `;

    panel.querySelector("#ss-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest(`/api/projects/${project.id}/song-slide/upload`, { method: "POST", body: fd });
      project = res.project;
      showToast("Dedicated song uploaded & slide enabled!", "success");
      renderSongSlideEditor(panel);
    });

    panel.querySelector("#ss-delete")?.addEventListener("click", async () => {
      const res = await apiRequest(`/api/projects/${project.id}/song-slide/audio`, { method: "DELETE" });
      project = res.project;
      showToast("Dedicated song removed.", "success");
      renderSongSlideEditor(panel);
    });

    const saveMeta = () => {
      const fd = new FormData(panel.querySelector("#ss-meta-form"));
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/song-slide`, {
          method: "PUT",
          body: {
            enabled: panel.querySelector("#ss-enabled").checked,
            required: panel.querySelector("#ss-required").checked,
            title: fd.get("title"),
            artist: fd.get("artist"),
            description: fd.get("description"),
            min_listen_seconds: Number(fd.get("min_listen_seconds") || 22),
            volume: Number(fd.get("volume") ?? 0.75),
          },
        })
      );
    };

    panel.querySelector("#ss-enabled").addEventListener("change", saveMeta);
    panel.querySelector("#ss-required").addEventListener("change", saveMeta);
    panel.querySelector("#ss-meta-form").addEventListener("input", saveMeta);
  }

  // 14. Theme & Content Presentation Customization
  function renderTheme(panel) {
    const t = project.settings?.theme_config || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🎨 Theme &amp; Content Presentation Style</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Customize colors, content panel style (Glass, Colored, Decorative, Auto), and viewport decoration richness.</p>
      <div class="choice-grid-2" style="margin-bottom:18px;">
        ${Object.entries(THEME_PRESETS)
          .map(
            ([k, p]) => `
              <button type="button" class="choice-list-btn ${t.preset === k ? "selected" : ""}" data-preset="${k}">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="width:20px;height:20px;border-radius:50%;background:${p.primary_color};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,0.1);"></span>
                  <strong>${p.name}</strong>
                </div>
              </button>`
          )
          .join("")}
      </div>

      <div class="choice-grid-2">
        <div class="field-group">
          <label class="pink-label">Content Background Style</label>
          <select class="select-field" id="th-panel-style">
            <option value="auto" ${!t.content_bg_style || t.content_bg_style === "auto" ? "selected" : ""}>Automatic Mix (Recommended)</option>
            <option value="glass" ${t.content_bg_style === "glass" ? "selected" : ""}>Transparent / Glassmorphism</option>
            <option value="colored" ${t.content_bg_style === "colored" ? "selected" : ""}>Colored Pastel Gradient</option>
            <option value="decorative" ${t.content_bg_style === "decorative" ? "selected" : ""}>Decorative (No Rectangular Box)</option>
            <option value="card" ${t.content_bg_style === "card" ? "selected" : ""}>Classic Rounded White Card</option>
          </select>
        </div>
        <div class="field-group">
          <label class="pink-label">Birthday Decoration Style</label>
          <select class="select-field" id="th-deco-style">
            <option value="full-party" ${!t.decoration_style || t.decoration_style === "full-party" ? "selected" : ""}>Full Party (Teddy, Balloons, Gifts, Flowers)</option>
            <option value="scrapbook" ${t.decoration_style === "scrapbook" ? "selected" : ""}>Scrapbook Pastel</option>
            <option value="minimal-elegant" ${t.decoration_style === "minimal-elegant" ? "selected" : ""}>Minimal Elegant Florals</option>
            <option value="starry" ${t.decoration_style === "starry" ? "selected" : ""}>Starry Night Celebration</option>
          </select>
        </div>
        <div class="field-group">
          <label class="pink-label">Background Color</label>
          <input type="color" id="th-bg" value="${esc(t.background_color || "#FFF3F0")}" style="width:64px;height:40px;" />
        </div>
        <div class="field-group">
          <label class="pink-label">Primary Accent Color</label>
          <input type="color" id="th-pri" value="${esc(t.primary_color || "#EC2380")}" style="width:64px;height:40px;" />
        </div>
        <div class="field-group">
          <label class="pink-label">Colored Panel Tint</label>
          <input type="color" id="th-pcol" value="${esc(t.panel_color || "#FCE3EE")}" style="width:64px;height:40px;" />
        </div>
        <div class="field-group">
          <label class="pink-label">Panel Opacity (${Math.round((t.panel_opacity ?? 0.78) * 100)}%)</label>
          <input type="range" id="th-popa" min="0.25" max="0.95" step="0.05" value="${t.panel_opacity ?? 0.78}" />
        </div>
      </div>

      <label style="display:flex;gap:10px;align-items:center;cursor:pointer;margin-top:8px;">
        <input type="checkbox" id="th-sparkles" ${t.sparkles_enabled !== false ? "checked" : ""} />
        <span>Show floating decorative sparkles</span>
      </label>
    `;

    panel.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const presetKey = btn.dataset.preset;
        const p = THEME_PRESETS[presetKey];
        const res = await apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: { theme_config: { ...p, preset: presetKey } },
        });
        project = res.project;
        showToast(`Applied ${p.name} theme!`, "success");
        renderTheme(panel);
      });
    });

    const saveCustom = () =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: {
            theme_config: {
              content_bg_style: panel.querySelector("#th-panel-style").value,
              decoration_style: panel.querySelector("#th-deco-style").value,
              background_color: panel.querySelector("#th-bg").value,
              primary_color: panel.querySelector("#th-pri").value,
              panel_color: panel.querySelector("#th-pcol").value,
              panel_opacity: Number(panel.querySelector("#th-popa").value),
              sparkles_enabled: panel.querySelector("#th-sparkles").checked,
            },
          },
        })
      );
    ["#th-panel-style", "#th-deco-style", "#th-bg", "#th-pri", "#th-pcol", "#th-popa", "#th-sparkles"].forEach((sel) => {
      panel.querySelector(sel).addEventListener("input", saveCustom);
      panel.querySelector(sel).addEventListener("change", saveCustom);
    });
  }

  // 15. Animation Settings
  function renderAnimations(panel) {
    const a = project.settings?.animation_config || {};
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🪄 Animation Settings</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Tune celebration particle intensity, Heart Scratch surprise, and Cake Assembly animations.</p>
      <div style="display:flex;flex-direction:column;gap:14px;max-width:480px;">
        <div class="field-group">
          <label class="pink-label">Animation Intensity</label>
          <select class="select-field" id="an-int">
            <option value="gentle" ${a.intensity === "gentle" ? "selected" : ""}>Gentle</option>
            <option value="balanced" ${!a.intensity || a.intensity === "balanced" ? "selected" : ""}>Balanced (Recommended)</option>
            <option value="festive" ${a.intensity === "festive" ? "selected" : ""}>Extra Festive</option>
          </select>
        </div>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="an-heart" ${a.heart_scratch_enabled !== false ? "checked" : ""} />
          <span>Enable Interactive Bow &amp; Arrow Heart Balloon Pop before Birthday Reveal</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="an-cake-asm" ${a.cake_assembly_enabled !== false ? "checked" : ""} />
          <span>Enable Layer-by-Layer Cake Assembly animation before cake cutting</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="an-conf" ${a.confetti_enabled !== false ? "checked" : ""} />
          <span>Enable confetti bursts on unlock, cake cut &amp; finale</span>
        </label>
        <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
          <input type="checkbox" id="an-bal" ${a.floating_balloons_enabled !== false ? "checked" : ""} />
          <span>Enable floating decorative balloons</span>
        </label>
      </div>
    `;
    const save = () =>
      scheduleSave(() =>
        apiRequest(`/api/projects/${project.id}/settings`, {
          method: "PUT",
          body: {
            animation_config: {
              intensity: panel.querySelector("#an-int").value,
              heart_scratch_enabled: panel.querySelector("#an-heart").checked,
              cake_assembly_enabled: panel.querySelector("#an-cake-asm").checked,
              cake_cuts_required: Number(a.cake_cuts_required ?? 2),
              confetti_enabled: panel.querySelector("#an-conf").checked,
              floating_balloons_enabled: panel.querySelector("#an-bal").checked,
            },
          },
        })
      );
    ["#an-int", "#an-heart", "#an-cake-asm", "#an-conf", "#an-bal"].forEach((sel) => {
      panel.querySelector(sel).addEventListener("change", save);
    });
  }

  // 16. Section Ordering
  function renderOrder(panel) {
    const sections = project.settings?.section_order || catalog.default_section_order || [];
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">↕️ Section Ordering & Visibility</h2>
      <p class="muted-text" style="margin:6px 0 18px;">Enable, disable, or reorder the screens in the recipient's birthday journey.</p>
      <div style="display:flex;flex-direction:column;gap:8px;max-width:560px;">
        ${sections
          .map(
            (sec, idx) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#FFF9FB;border:1px solid rgba(36,20,33,0.08);border-radius:14px;padding:10px 14px;">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:600;">
                  <input type="checkbox" data-sen="${idx}" ${sec.enabled !== false ? "checked" : ""} />
                  <span>${idx + 1}. ${esc(sec.label)}</span>
                </label>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="btn btn-outline btn-sm" data-smove="${idx}:-1">↑</button>
                  <button type="button" class="btn btn-outline btn-sm" data-smove="${idx}:1">↓</button>
                </div>
              </div>`
          )
          .join("")}
      </div>
    `;

    const saveOrder = async () => {
      const res = await apiRequest(`/api/projects/${project.id}/settings`, {
        method: "PUT",
        body: { section_order: sections },
      });
      project = res.project;
    };

    panel.querySelectorAll("[data-sen]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        sections[Number(cb.dataset.sen)].enabled = cb.checked;
        await saveOrder();
      });
    });

    panel.querySelectorAll("[data-smove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [iStr, dStr] = btn.dataset.smove.split(":");
        const i = Number(iStr);
        const j = i + Number(dStr);
        if (j < 0 || j >= sections.length) return;
        [sections[i], sections[j]] = [sections[j], sections[i]];
        await saveOrder();
        renderOrder(panel);
      });
    });
  }

  // 17. Preview
  function renderPreviewPanel(panel) {
    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">👀 Preview Birthday Experience</h2>
      <p class="muted-text" style="margin:6px 0 18px;">
        Test the entire interactive experience with your current draft settings before publishing. Note: Preview is private to you; publish when ready to share publicly.
      </p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px;">
        <a class="btn btn-primary" href="/preview/${esc(project.id)}" target="_blank">Open Fullscreen Preview ↗</a>
      </div>
      <iframe src="/preview/${esc(project.id)}" title="Birthday Experience Preview"
              style="width:100%;height:620px;border:1px solid rgba(36,20,33,0.12);border-radius:22px;background:#FFF3F0;"></iframe>
    `;
  }

  // 18. Publish
  function renderPublishPanel(panel) {
    const shareUrl = `${window.location.origin}/birthday/${project.slug}`;
    const checks = [
      { ok: Boolean(project.recipient_name?.trim()), label: "Recipient name configured" },
      { ok: Boolean(project.creator_name?.trim()), label: "Sender name configured" },
      { ok: (project.cakes_config?.cakes || []).length > 0, label: "Cake selected" },
      { ok: project.password_mode === "none" || project.has_password, label: "Secret Entry configured" },
    ];
    const pubs = project.publications || [];

    panel.innerHTML = `
      <h2 class="serif-heading" style="font-size:1.6rem;">🚀 Publish Birthday Website</h2>
      <p class="muted-text" style="margin:6px 0 18px;">
        Generates an independent published snapshot at its unique shareable URL. Updating drafts later will not break other projects.
      </p>

      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:20px;">
        ${checks
          .map(
            (c) => `
              <div style="display:flex;align-items:center;gap:8px;font-weight:600;color:${c.ok ? "#166534" : "#B91C1C"};">
                <span>${c.ok ? "✅" : "⚠️"}</span>
                <span>${esc(c.label)}</span>
              </div>`
          )
          .join("")}
      </div>

      <button type="button" class="btn btn-primary" id="btn-generate-site" style="font-size:1.05rem;padding:16px 32px;">
        GENERATE MY BIRTHDAY WEBSITE ✨
      </button>

      <div id="publish-result-box" style="margin-top:22px;${project.status === "published" ? "" : "display:none;"}background:#ECFDF5;border:1.5px solid #86EFAC;border-radius:20px;padding:18px;">
        <div style="font-weight:800;color:#166534;margin-bottom:6px;">🎉 Your birthday website is live!</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input class="input-field" id="published-share-url" readonly value="${esc(shareUrl)}" style="flex:1;min-width:220px;background:#fff;" />
          <button type="button" class="btn btn-soft btn-sm" id="copy-live-link">Copy Link</button>
          <a class="btn btn-primary btn-sm" href="/birthday/${esc(project.slug)}" target="_blank">Open Live URL ↗</a>
        </div>
      </div>

      ${
        pubs.length
          ? `<div style="margin-top:20px;">
               <div class="pink-label" style="margin-bottom:8px;">Publication History</div>
               ${pubs
                 .map(
                   (r) => `<div class="muted-text" style="font-size:0.84rem;">Version ${r.version} · /birthday/${esc(r.slug)} · ${formatDateShort(r.published_at)}</div>`
                 )
                 .join("")}
             </div>`
          : ""
      }
    `;

    panel.querySelector("#btn-generate-site").addEventListener("click", async (e) => {
      e.target.disabled = true;
      try {
        const res = await apiRequest(`/api/projects/${project.id}/publish`, { method: "POST" });
        project = res.project;
        launchConfetti(100);
        showToast(`Published v${res.version} successfully!`, "success");
        renderPublishPanel(panel);
      } catch (err) {
        showToast(err.message, "error");
        e.target.disabled = false;
      }
    });

    panel.querySelector("#copy-live-link")?.addEventListener("click", async () => {
      const val = panel.querySelector("#published-share-url").value;
      try {
        await navigator.clipboard.writeText(val);
        showToast("Shareable link copied!", "success");
      } catch {
        showToast(val);
      }
    });
  }

  renderShell();
}
