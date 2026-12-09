import { apiRequest, esc, renderSparkleLayer, showToast } from "./api.js";
import {
  DEFAULT_CANDLE_SLOTS,
  doesCutCrossCake,
  getRelevantDecorations,
  renderCakeAssemblySvg,
  renderCakeVisual,
} from "./cake-svg.js";
import {
  renderBalloonClusterSvg,
  renderBirthdayEnvironment,
  renderBuntingBanner,
  renderHeartMemoryTreeSvg,
  renderLuxuryBowSvg,
  renderTeddyBearSvg,
} from "./decorations.js";
import { launchConfetti, launchPopParticles, PersistentMusicPlayer, sfx } from "./effects.js";

export const musicPlayer = new PersistentMusicPlayer();

function hexToRgba(hex, alpha = 0.8) {
  const m = String(hex || "").trim().match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return `rgba(252, 227, 238, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function formatSlideText(template, exp) {
  const name = exp?.display_name || "Friend";
  const sender = exp?.creator_name || "Your Friend";
  return String(template || "")
    .replaceAll("{name}", name)
    .replaceAll("{{name}}", name)
    .replaceAll("[Name]", name)
    .replaceAll("{sender}", sender);
}

function getPanelClass(settings, autoStyle = "panel-glass") {
  const mode = settings?.theme_config?.content_bg_style || "auto";
  if (mode === "glass") return "panel-glass";
  if (mode === "colored") return "panel-colored";
  if (mode === "decorative") return "panel-decorative";
  if (mode === "card") return "panel-card";
  return autoStyle;
}

function applyProjectTheme(theme = {}) {
  const root = document.documentElement.style;
  if (theme.background_color) {
    root.setProperty("--bg-base", theme.background_color);
    root.setProperty(
      "--bg-gradient",
      `linear-gradient(160deg, ${theme.background_color} 0%, ${theme.light_pink || "#FCE3EE"} 100%)`
    );
  }
  if (theme.primary_color) {
    root.setProperty("--primary", theme.primary_color);
    root.setProperty(
      "--primary-gradient",
      `linear-gradient(135deg, ${theme.primary_color} 0%, ${theme.primary_color}dd 100%)`
    );
  }
  if (theme.light_pink) root.setProperty("--light-pink", theme.light_pink);
  if (theme.heading_color) root.setProperty("--heading", theme.heading_color);
  if (theme.gold_accent) root.setProperty("--gold", theme.gold_accent);
  const pCol = theme.panel_color || theme.light_pink || "#FCE3EE";
  const pAlpha = theme.panel_opacity ?? 0.78;
  root.setProperty(
    "--custom-panel-bg",
    `linear-gradient(155deg, ${hexToRgba(pCol, pAlpha)}, ${hexToRgba("#F1E9FF", Math.min(0.95, pAlpha))})`
  );
}

export async function renderGuestExperience(container, { slug = null, previewId = null }) {
  let experience = null;
  let gateInfo = null;
  let isPreview = Boolean(previewId);

  if (isPreview) {
    const res = await apiRequest(`/api/projects/${previewId}/preview`);
    experience = res.experience;
    gateInfo = {
      requires_password: false,
      unlocked: true,
      theme_config: experience.settings?.theme_config || {},
    };
  } else {
    gateInfo = await apiRequest(`/api/public/projects/${slug}/gate`);
    if (gateInfo.unlocked || !gateInfo.requires_password || !gateInfo.secret_entry_enabled) {
      const res = await apiRequest(`/api/public/projects/${slug}/experience`);
      experience = res.experience;
    }
  }

  applyProjectTheme(gateInfo.theme_config || experience?.settings?.theme_config || {});

  if (!experience) {
    renderSecretGate(container, gateInfo, async () => {
      const res = await apiRequest(`/api/public/projects/${slug}/experience`);
      experience = res.experience;
      startExperienceFlow(true);
    });
    return;
  }

  startExperienceFlow(false);

  function startExperienceFlow(fromUnlockGesture = false) {
    const settings = experience.settings || {};
    applyProjectTheme(settings.theme_config || {});
    sfx.enabled = settings.sfx_enabled !== false;
    sfx.typingEnabled = settings.typing_sfx_enabled !== false;
    sfx.configureCustomTracks(experience.sfx_tracks || []);
    musicPlayer.configure(experience.id, experience.music_tracks || [], settings);

    if (fromUnlockGesture) {
      musicPlayer.startOnInteraction();
    }

    // Build ordered list of enabled sections (excluding secret_entry since already unlocked)
    const rawOrder = settings.section_order || [];
    const activeSteps = [];

    if (settings.intro_config?.envelope_intro_enabled !== false) {
      activeSteps.push({ key: "envelope_intro", label: "Surprise Envelope" });
    }
    activeSteps.push({ key: "surprise_question", label: "Birthday Question" });
    if (settings.intro_config?.dark_room_enabled !== false) {
      activeSteps.push({ key: "dark_room", label: "Lights On" });
    }
    if (settings.animation_config?.heart_scratch_enabled !== false) {
      activeSteps.push({ key: "heart_scratch", label: "Heart Surprise" });
    }

    const enabledKeys = rawOrder.filter((s) => s.enabled !== false && s.key !== "secret_entry").map((s) => s.key);
    const fallbackKeys = [
      "birthday_reveal",
      "personal_welcome",
      "balloon_wishes",
      "cake_experience",
      "special_surprise",
      "song_slide",
      "photo_memories",
      "video_memories",
      "personal_letter",
      "final_celebration",
    ];
    const sequence = enabledKeys.length ? enabledKeys : fallbackKeys;

    const songCfg = settings.song_slide_config || {};
    const hasSongSlide = Boolean(songCfg.enabled && songCfg.public_url);
    let insertedSong = false;

    for (const k of sequence) {
      if (k === "personal_welcome" && !(experience.wishes || []).length) continue;
      if (k === "balloon_wishes" && !(experience.balloons || []).length) continue;
      if (k === "photo_memories" && !(experience.photos || []).length) continue;
      if (k === "video_memories" && !(experience.videos || []).length) continue;
      if (k === "song_slide") {
        if (hasSongSlide) {
          activeSteps.push({ key: "song_slide", label: "A Song Just For You" });
          insertedSong = true;
        }
        continue;
      }
      if (k === "photo_memories" && hasSongSlide && !insertedSong) {
        activeSteps.push({ key: "song_slide", label: "A Song Just For You" });
        insertedSong = true;
      }
      activeSteps.push({ key: k, label: k });
    }
    if (hasSongSlide && !insertedSong) {
      const finIdx = activeSteps.findIndex((s) => s.key === "final_celebration");
      if (finIdx >= 0) activeSteps.splice(finIdx, 0, { key: "song_slide", label: "A Song Just For You" });
      else activeSteps.push({ key: "song_slide", label: "A Song Just For You" });
    }

    let stepIndex = 0;
    let letterCleanup = null;

    function goNext() {
      if (letterCleanup) {
        letterCleanup();
        letterCleanup = null;
      }
      if (stepIndex < activeSteps.length - 1) {
        stepIndex += 1;
        renderCurrentScreen();
      }
    }

    function goBack() {
      if (letterCleanup) {
        letterCleanup();
        letterCleanup = null;
      }
      if (stepIndex > 0) {
        stepIndex -= 1;
        renderCurrentScreen();
      }
    }

    function replayAll() {
      const revealIdx = activeSteps.findIndex((s) => s.key === "birthday_reveal");
      stepIndex = revealIdx >= 0 ? revealIdx : 0;
      renderCurrentScreen();
    }

    function renderMusicWidgetHtml() {
      const track = musicPlayer.currentTrack();
      const showMusic = settings.music_enabled !== false && (experience.music_tracks || []).length > 0;
      if (!showMusic) return "";

      const promptHtml = musicPlayer.blocked && !musicPlayer.playing
        ? `<button type="button" class="music-autoplay-prompt" id="mp-autoplay-btn">Tap to play the birthday music 🎵</button>`
        : "";

      const titleLabel = musicPlayer.errorMsg
        ? musicPlayer.errorMsg
        : musicPlayer.loading
          ? "Loading music..."
          : (track?.title || "Birthday Music");

      return `
        <div class="music-widget" id="guest-music-widget">
          ${promptHtml}
          <div class="music-pill" id="guest-music-pill">
            <button type="button" class="music-disc-btn ${musicPlayer.playing ? "playing" : ""}" id="mp-play-btn" title="${musicPlayer.playing ? "Pause music" : "Play music"}">
              ${musicPlayer.playing ? "⏸" : "🎵"}
            </button>
            <div class="eq-bars ${musicPlayer.playing ? "playing" : ""}" aria-hidden="true">
              <span class="eq-bar"></span>
              <span class="eq-bar"></span>
              <span class="eq-bar"></span>
            </div>
            <div style="min-width:75px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.79rem;font-weight:700;color:var(--heading);">
              ${esc(titleLabel)}
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="mp-mute-btn" style="padding:4px 6px;" title="${musicPlayer.muted ? "Unmute" : "Mute"}">
              ${musicPlayer.muted ? "🔇" : "🔊"}
            </button>
            <div class="music-vol-wrap" style="display:flex;align-items:center;">
              <input type="range" id="mp-vol" min="0" max="1" step="0.05" value="${musicPlayer.volume}" style="width:58px;" aria-label="Music volume" />
            </div>
          </div>
        </div>
      `;
    }

    function renderChrome(isDark = false) {
      const topHtml = `
        <div class="guest-topbar">
          <div style="display:flex;gap:8px;align-items:center;">
            ${
              stepIndex > 0
                ? `<button class="circle-icon-btn" id="guest-back-btn" title="Previous">←</button>`
                : `<div></div>`
            }
            ${
              isPreview
                ? `<span style="background:rgba(36,20,33,0.8);color:#fff;padding:6px 12px;border-radius:999px;font-size:0.75rem;font-weight:700;">PREVIEW MODE</span>`
                : ""
            }
          </div>
          <div style="background:rgba(255,255,255,0.88);padding:6px 13px;border-radius:999px;font-size:0.78rem;font-weight:700;color:var(--primary-dark);box-shadow:var(--shadow-soft);">
            ${stepIndex + 1} / ${activeSteps.length}
          </div>
        </div>
      `;

      return { topHtml, musicHtml: renderMusicWidgetHtml(), isDark };
    }

    function bindMusicWidgetEvents() {
      document.getElementById("mp-autoplay-btn")?.addEventListener("click", () => musicPlayer.togglePlay());
      document.getElementById("mp-play-btn")?.addEventListener("click", () => musicPlayer.togglePlay());
      document.getElementById("mp-mute-btn")?.addEventListener("click", () => musicPlayer.toggleMute());
      document.getElementById("mp-vol")?.addEventListener("input", (e) => musicPlayer.setVolume(e.target.value));
    }

    function bindChromeEvents() {
      document.getElementById("guest-back-btn")?.addEventListener("click", () => {
        sfx.playEvent("button_tap");
        goBack();
      });
      bindMusicWidgetEvents();
      musicPlayer.onChange = () => {
        const existing = document.getElementById("guest-music-widget");
        if (existing) {
          const wrapper = document.createElement("div");
          wrapper.innerHTML = renderMusicWidgetHtml();
          const fresh = wrapper.firstElementChild;
          if (fresh) {
            existing.replaceWith(fresh);
            bindMusicWidgetEvents();
          }
        }
      };
    }

    // If browser blocked initial autoplay after unlock, resume seamlessly on next tap anywhere
    const resumeOnFirstTap = () => {
      if (musicPlayer.blocked && !musicPlayer.playing) {
        musicPlayer.startOnInteraction();
      }
      if (musicPlayer.playing || !musicPlayer.blocked) {
        document.removeEventListener("pointerdown", resumeOnFirstTap);
      }
    };
    document.addEventListener("pointerdown", resumeOnFirstTap, { passive: true });

    function getEnvVariant(stepKey) {
      const decoPref = settings.theme_config?.decoration_style || "full-party";
      if (stepKey === "dark_room") {
        return { variant: "starry-night", opts: { isDark: true, showBalloons: false, showGifts: false, showFlowers: false, showBear: true } };
      }
      if (decoPref === "minimal-elegant") {
        return { variant: "pastel-glow", opts: { showBear: false, showBalloons: stepKey === "birthday_reveal", showGifts: false, showFlowers: true } };
      }
      if (decoPref === "starry") {
        return { variant: "starry-night", opts: { isDark: true, showBear: true, showBalloons: true, showGifts: true, showFlowers: false } };
      }
      switch (stepKey) {
        case "envelope_intro":
        case "birthday_reveal":
        case "final_celebration":
          return { variant: "party-stripes", opts: { showBear: true, showBalloons: true, showGifts: true, showFlowers: true } };
        case "photo_memories":
        case "video_memories":
        case "personal_letter":
          return { variant: "scrapbook-blush", opts: { showBear: true, showBalloons: false, showGifts: true, showFlowers: true } };
        default:
          return { variant: "pastel-glow", opts: { showBear: true, showBalloons: true, showGifts: true, showFlowers: true } };
      }
    }

    function renderCurrentScreen() {
      const current = activeSteps[stepIndex];
      const isDark = current.key === "dark_room" || settings.theme_config?.decoration_style === "starry";
      const { topHtml, musicHtml } = renderChrome(isDark);
      const env = getEnvVariant(current.key);

      container.innerHTML = `
        ${renderBirthdayEnvironment(env.variant, env.opts)}
        ${renderSparkleLayer(settings.theme_config?.sparkles_enabled !== false)}
        ${topHtml}
        <main class="guest-stage ${isDark ? "dark-room" : ""}" id="guest-stage"></main>
        ${musicHtml}
      `;
      bindChromeEvents();

      const stage = document.getElementById("guest-stage");
      switch (current.key) {
        case "envelope_intro":
          renderEnvelopeIntro(stage, experience, goNext);
          break;
        case "surprise_question":
          renderSurpriseQuestion(stage, experience, goNext);
          break;
        case "dark_room":
          renderDarkRoom(stage, experience, goNext);
          break;
        case "heart_scratch":
          letterCleanup = renderHeartScratch(stage, experience, goNext);
          break;
        case "birthday_reveal":
          letterCleanup = renderBirthdayReveal(stage, experience, goNext);
          break;
        case "personal_welcome":
          renderPersonalWelcome(stage, experience, goNext);
          break;
        case "cake_experience":
          letterCleanup = renderCakeExperience(stage, experience, goNext);
          break;
        case "balloon_wishes":
          letterCleanup = renderBalloonWishes(stage, experience, goNext);
          break;
        case "special_surprise":
          renderSpecialSurprise(stage, experience, goNext);
          break;
        case "song_slide":
          letterCleanup = renderSongSlide(stage, experience, goNext);
          break;
        case "photo_memories":
          renderPhotoMemories(stage, experience, goNext);
          break;
        case "video_memories":
          renderVideoMemories(stage, experience, goNext);
          break;
        case "personal_letter":
          letterCleanup = renderPersonalLetter(stage, experience, goNext);
          break;
        case "final_celebration":
          renderFinalCelebration(stage, experience, replayAll);
          break;
        default:
          goNext();
      }
    }

    renderCurrentScreen();
  }
}

// ---------------------------------------------------------------------------
// 01. Secret Entry Gate (Server-Side PIN / Password Validation)
// ---------------------------------------------------------------------------
function renderSecretGate(container, gateInfo, onUnlocked) {
  let code = "";
  const isPin = gateInfo.password_mode === "pin";

  container.innerHTML = `
    ${renderBirthdayEnvironment("pastel-glow", { showBear: true, showBalloons: true, showGifts: true, showFlowers: true })}
    ${renderSparkleLayer(true)}
    <main class="guest-stage">
      <div class="surface-card guest-card" id="gate-card" style="max-width:460px;">
        <div style="font-size:3rem;animation:floatBob 3s ease-in-out infinite;">🎁</div>
        <p class="pink-label" style="margin:8px 0 6px;">SECRET ENTRY</p>
        <h1 class="serif-heading" style="font-size:1.85rem;">${esc(gateInfo.gate_heading || "A little surprise is waiting for you!")}</h1>
        <p class="muted-text" style="margin:8px 0 14px;">${esc(gateInfo.gate_subtitle || "Enter your secret code to step inside.")}</p>
        ${gateInfo.password_hint ? `<div style="display:inline-block;background:var(--light-pink);color:var(--primary-dark);padding:5px 14px;border-radius:999px;font-size:0.8rem;font-weight:700;margin-bottom:10px;">Hint: ${esc(gateInfo.password_hint)}</div>` : ""}

        ${
          isPin
            ? `<div class="pin-dots" id="pin-dots">
                 ${[0, 1, 2, 3].map((i) => `<span class="pin-dot" data-dot="${i}"></span>`).join("")}
               </div>
               <div id="pin-extra" style="min-height:20px;font-weight:700;color:var(--primary);margin-bottom:10px;"></div>
               <div class="pin-keypad">
                 ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓"]
                   .map((k) => `<button type="button" class="pin-key" data-pkey="${k}">${k}</button>`)
                   .join("")}
               </div>`
            : `<form id="gate-pass-form" style="margin-top:16px;">
                 <input class="input-field" id="gate-text-code" type="password" placeholder="Enter secret keyword or password..." required style="text-align:center;margin-bottom:14px;" />
                 <button type="submit" class="btn btn-primary btn-block">Unlock Surprise ✨</button>
               </form>`
        }
        <div id="gate-error" style="color:#B91C1C;font-size:0.86rem;font-weight:600;min-height:20px;margin-top:8px;"></div>
      </div>
    </main>
  `;

  function updatePinDots() {
    const dots = document.querySelectorAll("[data-dot]");
    dots.forEach((d, idx) => d.classList.toggle("filled", idx < code.length));
    const extra = document.getElementById("pin-extra");
    if (extra) extra.textContent = code.length > 4 ? "•".repeat(code.length) : "";
  }

  async function submitCode(secret) {
    const errEl = document.getElementById("gate-error");
    const card = document.getElementById("gate-card");
    errEl.textContent = "";
    try {
      await apiRequest(`/api/public/projects/${gateInfo.slug}/unlock`, {
        method: "POST",
        body: { code: secret },
      });
      sfx.playUnlock();
      launchConfetti(80);
      await onUnlocked();
    } catch (err) {
      sfx.playError();
      errEl.textContent = err.message;
      card.classList.remove("shake-anim");
      void card.offsetWidth;
      card.classList.add("shake-anim");
      if (isPin) {
        code = "";
        updatePinDots();
      }
    }
  }

  if (isPin) {
    document.querySelectorAll("[data-pkey]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.pkey;
        if (key === "⌫") {
          code = code.slice(0, -1);
          updatePinDots();
        } else if (key === "✓") {
          if (code.length) submitCode(code);
        } else if (code.length < 12) {
          code += key;
          updatePinDots();
        }
      });
    });
  } else {
    document.getElementById("gate-pass-form").addEventListener("submit", (e) => {
      e.preventDefault();
      submitCode(document.getElementById("gate-text-code").value);
    });
  }
}

// ---------------------------------------------------------------------------
// Welcome / Surprise Introduction Screen (3D Envelope + Full Celebration Room)
// ---------------------------------------------------------------------------
function renderEnvelopeIntro(stage, exp, onNext) {
  const panelCls = getPanelClass(exp.settings, "panel-glass");
  const intro = exp.settings?.intro_config || {};
  const heading = formatSlideText(intro.envelope_heading || "There's something special waiting for you", exp);
  const subtitle = formatSlideText(
    intro.envelope_subtitle || "A personalized birthday celebration made with love & memories.",
    exp
  );
  const btnText = formatSlideText(intro.envelope_button_text || "Open Your Surprise ✨", exp);

  stage.innerHTML = `
    <div class="surface-card guest-card ${panelCls}" style="position:relative;">
      <div style="display:flex;justify-content:center;gap:10px;align-items:center;margin-bottom:6px;">
        <span style="font-size:1.4rem;">🎀</span>
        <p class="pink-label" style="margin:0;">A SPECIAL BIRTHDAY SURPRISE</p>
        <span style="font-size:1.4rem;">✨</span>
      </div>
      <h1 class="serif-heading" style="font-size:clamp(1.85rem,4.5vw,2.45rem);">
        ${esc(heading)}
      </h1>
      <p class="muted-text" style="margin:10px auto 4px;max-width:460px;line-height:1.5;color:var(--text-body);">
        ${esc(subtitle)}
      </p>

      <div class="envelope-stage" id="intro-envelope" title="Tap to open your birthday surprise">
        <div class="envelope-back"></div>
        <div class="envelope-letter-peek">
          <span class="pink-label" style="font-size:0.78rem;">SPECIALLY MADE FOR</span>
          <div class="serif-heading" style="font-size:1.55rem;color:var(--primary);margin-top:4px;">${esc(exp.display_name)} ✨</div>
        </div>
        <div class="envelope-pocket"></div>
        <div class="envelope-flap"></div>
        <div class="envelope-seal">💖</div>
        <div class="envelope-address-tag">For ${esc(exp.display_name)} ✨</div>
      </div>

      <button type="button" class="btn btn-3d" id="open-intro-env-btn">${esc(btnText)}</button>
    </div>
  `;

  const trigger = () => {
    musicPlayer.startOnInteraction();
    const env = document.getElementById("intro-envelope");
    if (env.classList.contains("opened")) return;
    env.classList.add("opened");
    sfx.playEvent("envelope_open");
    launchConfetti(60);
    setTimeout(onNext, 980);
  };
  document.getElementById("intro-envelope").addEventListener("click", trigger);
  document.getElementById("open-intro-env-btn").addEventListener("click", trigger);
}

// ---------------------------------------------------------------------------
// Playful YES / NO Interactive Surprise Screen (Friendship-oriented)
// ---------------------------------------------------------------------------
function renderSurpriseQuestion(stage, exp, onNext) {
  const panelCls = getPanelClass(exp.settings, "panel-colored");
  const intro = exp.settings?.intro_config || {};
  const qHeading = formatSlideText(intro.question_heading || "Do you want a birthday surprise?", exp);
  const yesLabel = formatSlideText(intro.question_yes_text || "YES !! 🎉", exp);
  const noLabel = formatSlideText(intro.question_no_text || "NO!! 🙈", exp);
  const firstPhoto = exp.photos?.[0];
  let noCount = 0;
  const funnyMessages = [
    "Are you sure? There's something special waiting for you! 🎁",
    "Wait... even birthday cake, balloons, and memories?! Try again! 🎂",
    "Nice try! Too much effort went into this surprise! 😄✨",
  ];

  stage.innerHTML = `
    <div class="surface-card guest-card ${panelCls}">
      <div style="display:flex;justify-content:center;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px;">
        ${
          firstPhoto
            ? `<div style="background:linear-gradient(145deg,#FFFDF9,#FCE3EE);padding:10px 10px 18px;border-radius:18px;box-shadow:var(--shadow-card);border:2px solid var(--gold);transform:rotate(-2deg);max-width:255px;">
                 <img src="${esc(firstPhoto.public_url || firstPhoto.thumbnail_url)}" alt="${esc(exp.display_name)}" style="width:100%;height:auto;border-radius:10px;object-position:${esc(firstPhoto.focal_point || "center")};" />
                 <div style="font-family:var(--font-letter);font-size:1.25rem;color:var(--primary-dark);margin-top:6px;">Favorite Person ✨</div>
               </div>`
            : `<div style="transform:scale(0.95);">${renderTeddyBearSvg(134)}</div>`
        }
        <div style="max-width:290px;">
          <p class="pink-label" style="margin:0 0 6px;">QUICK QUESTION 🎀</p>
          <h1 class="serif-heading" style="font-size:clamp(1.7rem,4vw,2.25rem);">
            ${esc(qHeading)}
          </h1>
        </div>
      </div>

      <div id="yesno-feedback" style="min-height:28px;font-weight:700;color:var(--primary-dark);font-size:0.95rem;margin-top:6px;"></div>

      <div class="yesno-arena" id="yesno-arena">
        <button type="button" class="btn btn-3d" id="btn-yes-surprise" style="min-width:136px;">${esc(yesLabel)}</button>
        <button type="button" class="btn btn-3d-soft no-btn-dodge" id="btn-no-surprise" style="min-width:126px;">${esc(noLabel)}</button>
      </div>
    </div>
  `;

  const yesBtn = document.getElementById("btn-yes-surprise");
  const noBtn = document.getElementById("btn-no-surprise");
  const feedback = document.getElementById("yesno-feedback");

  const celebrateAndGo = () => {
    musicPlayer.startOnInteraction();
    sfx.playEvent("confetti");
    launchConfetti(110);
    yesBtn.disabled = true;
    noBtn.disabled = true;
    feedback.textContent = "Yay!! Get ready for your celebration! 🥳✨";
    setTimeout(onNext, 650);
  };

  yesBtn.addEventListener("click", celebrateAndGo);

  const dodgeOffsets = [
    { x: 65, y: -28 },
    { x: -75, y: 24 },
    { x: 48, y: 34 },
  ];

  noBtn.addEventListener("click", () => {
    if (noCount >= 3) {
      celebrateAndGo();
      return;
    }
    sfx.playEvent("button_tap");
    feedback.textContent = funnyMessages[noCount % funnyMessages.length];
    const off = dodgeOffsets[noCount % dodgeOffsets.length];
    noBtn.style.transform = `translate(${off.x}px, ${off.y}px)`;
    noCount += 1;

    if (noCount >= 3) {
      setTimeout(() => {
        noBtn.style.transform = "translate(0px, 0px)";
        noBtn.textContent = "Okay fine, YES!! ✨";
        noBtn.className = "btn btn-3d";
      }, 420);
    }
  });
}

function renderDarkRoom(stage, exp, onNext) {
  const intro = exp.settings?.intro_config || {};
  stage.innerHTML = `
    <div style="text-align:center;max-width:480px;animation:fadeCardIn 0.5s ease;">
      <div style="font-size:3.2rem;margin-bottom:14px;">🌙</div>
      <p style="font-style:italic;color:#EBCB75;margin:0 0 8px;font-size:1.05rem;">Shhh...</p>
      <h1 class="serif-heading" style="color:#FFFFFF;font-size:2.15rem;">${esc(intro.dark_room_heading || "The room is waiting for you.")}</h1>
      <p style="color:rgba(255,255,255,0.72);margin:10px 0 26px;">${esc(intro.dark_room_subtitle || "Someone left the lights off on purpose.")}</p>
      <button type="button" class="btn" id="turn-lights-btn"
              style="background:linear-gradient(135deg,#FDE68A,#EBCB75);color:#241421;padding:15px 30px;box-shadow:0 0 32px rgba(235,203,117,0.45);">
        Turn on the lights 💡
      </button>
    </div>
  `;
  document.getElementById("turn-lights-btn").addEventListener("click", () => {
    musicPlayer.startOnInteraction();
    sfx.playEvent("confetti");
    launchConfetti(110);
    onNext();
  });
}

// ---------------------------------------------------------------------------
// Interactive Bow & Arrow 3D Heart Balloon Pop Surprise
// ---------------------------------------------------------------------------
function renderHeartScratch(stage, exp, onNext) {
  const panelCls = getPanelClass(exp.settings, "panel-decorative");
  const intro = exp.settings?.intro_config || {};
  const instruction = intro.heart_scratch_instruction || "A little something, for you";

  const BOW_X = 148;
  const BOW_Y = 338;
  const TARGET_X = 435;
  const TARGET_Y = 142;
  const BASE_ANGLE = Math.atan2(TARGET_Y - BOW_Y, TARGET_X - BOW_X);

  stage.innerHTML = `
    <div class="guest-card ${panelCls}" style="max-width:780px;width:100%;padding-top:6px;">
      <p style="font-size:1.08rem;font-weight:700;color:var(--heading);margin:0 0 8px;letter-spacing:0.01em;">
        ${esc(instruction)}
      </p>

      <div class="heart-bow-stage" id="heart-bow-stage">
        <svg class="heart-bow-svg" id="heart-bow-svg" viewBox="0 0 680 460" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="heart3dGrad" cx="34%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#FFB3D1" />
              <stop offset="32%" stop-color="#FF4D88" />
              <stop offset="72%" stop-color="#EC2380" />
              <stop offset="100%" stop-color="#9E0B4E" />
            </radialGradient>
            <radialGradient id="heartAuraGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(255, 117, 143, 0.45)" />
              <stop offset="65%" stop-color="rgba(236, 35, 128, 0.14)" />
              <stop offset="100%" stop-color="rgba(236, 35, 128, 0)" />
            </radialGradient>
            <linearGradient id="bowWoodGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#A16236" />
              <stop offset="50%" stop-color="#6B3E1E" />
              <stop offset="100%" stop-color="#4A2811" />
            </linearGradient>
          </defs>

          <!-- Soft Radiant Glow Behind 3D Heart Balloon -->
          <circle cx="${TARGET_X}" cy="${TARGET_Y}" r="138" fill="url(#heartAuraGrad)" />

          <!-- Floating Glossy 3D Heart Balloon -->
          <g id="target-heart-balloon" class="heart-balloon-group">
            <path d="M435,224 Q422,254 436,282 Q445,302 426,322" stroke="rgba(137,129,138,0.52)" stroke-width="2.4" fill="none" stroke-linecap="round" />
            <polygon points="435,222 426,232 444,232" fill="#BE125E" />
            <path d="M435,224 C336,154 328,72 390,54 C417,46 432,74 435,89 C438,74 453,46 480,54 C542,72 534,154 435,224 Z"
                  fill="url(#heart3dGrad)" stroke="rgba(255,255,255,0.42)" stroke-width="2"
                  style="filter:drop-shadow(0 18px 28px rgba(184,18,91,0.34));" />
            <!-- 3D Specular Reflection & Rim Highlight -->
            <ellipse cx="386" cy="96" rx="18" ry="26" transform="rotate(-24 386 96)" fill="rgba(255,255,255,0.52)" />
            <ellipse cx="376" cy="116" rx="7" ry="11" transform="rotate(-18 376 116)" fill="rgba(255,255,255,0.35)" />
            <path d="M482,66 Q510,82 504,118" stroke="rgba(255,255,255,0.28)" stroke-width="4" stroke-linecap="round" fill="none" />
          </g>

          <!-- Dotted Trajectory Preview While Pulling -->
          <g id="aim-guide-wrap" transform="translate(${BOW_X},${BOW_Y}) rotate(${((BASE_ANGLE * 180) / Math.PI).toFixed(2)})" opacity="0">
            <line x1="60" y1="0" x2="345" y2="0" stroke="rgba(236, 35, 128, 0.36)" stroke-width="3" stroke-dasharray="7 9" stroke-linecap="round" />
          </g>

          <!-- Interactive Slingshot Bow & Loaded Arrow -->
          <g id="bow-rig" transform="translate(${BOW_X},${BOW_Y}) rotate(${((BASE_ANGLE * 180) / Math.PI).toFixed(2)})">
            <polyline id="bow-string" points="0,-64 -10,0 0,64" fill="none" stroke="#897568" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
            <!-- Curved Bow Limbs -->
            <path d="M0,-64 Q36,-34 28,0 Q36,34 0,64" fill="none" stroke="url(#bowWoodGrad)" stroke-width="8" stroke-linecap="round" />
            <!-- Grip Wrap -->
            <rect x="22" y="-12" width="11" height="24" rx="5" fill="#4A2811" stroke="#EBCB75" stroke-width="1.5" />
            <!-- Nocked Arrow -->
            <g id="arrow-proj" transform="translate(-10,0)">
              <line x1="-26" y1="0" x2="62" y2="0" stroke="#5C3A24" stroke-width="4.2" stroke-linecap="round" />
              <!-- Feathered Tail -->
              <polygon points="-26,0 -40,-10 -22,-3 -14,0 -22,3 -40,10" fill="#EC2380" />
              <!-- Arrowhead -->
              <polygon points="74,0 54,-9 58,0 54,9" fill="#EBCB75" stroke="#B47B14" stroke-width="1.2" />
            </g>
          </g>

          <!-- Flying Loose Arrow (Activated After Release) -->
          <g id="flying-arrow" style="display:none;">
            <line x1="-30" y1="0" x2="62" y2="0" stroke="#5C3A24" stroke-width="4.2" stroke-linecap="round" />
            <polygon points="-26,0 -40,-10 -22,-3 -14,0 -22,3 -40,10" fill="#EC2380" />
            <polygon points="74,0 54,-9 58,0 54,9" fill="#EBCB75" stroke="#B47B14" stroke-width="1.2" />
          </g>
        </svg>
      </div>

      <div id="bow-hint-text" class="muted-text" style="font-size:0.86rem;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;margin-top:4px;">
        PULL &amp; RELEASE THE ARROW 💘
      </div>
    </div>
  `;

  const svg = document.getElementById("heart-bow-svg");
  const bowRig = document.getElementById("bow-rig");
  const bowString = document.getElementById("bow-string");
  const arrowProj = document.getElementById("arrow-proj");
  const aimGuideWrap = document.getElementById("aim-guide-wrap");
  const flyingArrow = document.getElementById("flying-arrow");
  const targetHeart = document.getElementById("target-heart-balloon");
  const hintEl = document.getElementById("bow-hint-text");

  let dragging = false;
  let fired = false;
  let activePid = null;
  let currentPull = 10;
  let currentAngle = BASE_ANGLE;
  let rafId = null;
  let transitionTimer = null;

  function toSvgCoords(clientX, clientY) {
    const r = svg.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * 680,
      y: ((clientY - r.top) / r.height) * 460,
    };
  }

  function updateBowVisual(pull, angle) {
    const deg = (angle * 180) / Math.PI;
    bowRig.setAttribute("transform", `translate(${BOW_X},${BOW_Y}) rotate(${deg.toFixed(2)})`);
    aimGuideWrap.setAttribute("transform", `translate(${BOW_X},${BOW_Y}) rotate(${deg.toFixed(2)})`);
    bowString.setAttribute("points", `0,-64 ${(-pull).toFixed(1)},0 0,64`);
    arrowProj.setAttribute("transform", `translate(${(-pull).toFixed(1)},0)`);
    aimGuideWrap.setAttribute("opacity", pull > 20 ? "0.9" : "0");
  }

  function resetBow() {
    currentPull = 10;
    currentAngle = BASE_ANGLE;
    updateBowVisual(currentPull, currentAngle);
  }

  svg.addEventListener("pointerdown", (e) => {
    if (fired) return;
    e.preventDefault();
    dragging = true;
    activePid = e.pointerId;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    hintEl.textContent = "KEEP PULLING BACK & RELEASE! ✨";
  });

  svg.addEventListener("pointermove", (e) => {
    if (!dragging || fired || e.pointerId !== activePid) return;
    e.preventDefault();
    const pt = toSvgCoords(e.clientX, e.clientY);
    const dx = BOW_X - pt.x;
    const dy = BOW_Y - pt.y;
    const rawDist = Math.hypot(dx, dy);
    currentPull = Math.max(12, Math.min(92, rawDist * 0.9));

    if (rawDist > 10) {
      let desiredAngle = Math.atan2(dy, dx);
      // Keep aim smoothly assisted near the heart balloon while reacting to pullback angle
      let diff = desiredAngle - BASE_ANGLE;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const clampedDiff = Math.max(-0.42, Math.min(0.42, diff * 0.55));
      currentAngle = BASE_ANGLE + clampedDiff;
    }
    updateBowVisual(currentPull, currentAngle);
  });

  function triggerHeartBurst() {
    targetHeart.classList.add("popped");
    sfx.playPop();
    sfx.playChime();
    const rect = targetHeart.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    launchPopParticles(cx, cy, "#EC2380");
    launchPopParticles(cx + 16, cy - 12, "#FDE68A");
    launchConfetti(145);
    hintEl.textContent = "💘 POP!! HERE COMES YOUR SURPRISE...";
    transitionTimer = setTimeout(onNext, 720);
  }

  const releaseArrow = (e) => {
    if (!dragging || fired || e.pointerId !== activePid) return;
    dragging = false;
    activePid = null;

    if (currentPull < 24) {
      resetBow();
      hintEl.textContent = "PULL THE ARROW FURTHER BACK & RELEASE! 💘";
      return;
    }

    fired = true;
    sfx.playEvent("button_tap");
    aimGuideWrap.setAttribute("opacity", "0");
    bowString.setAttribute("points", "0,-64 0,0 0,64");
    arrowProj.style.display = "none";
    flyingArrow.style.display = "block";
    hintEl.textContent = "🎯 Bullseye!";

    const startX = BOW_X + Math.cos(currentAngle) * 10;
    const startY = BOW_Y + Math.sin(currentAngle) * 10;
    const totalDist = Math.hypot(TARGET_X - startX, TARGET_Y - startY);
    const flyAngle = Math.atan2(TARGET_Y - startY, TARGET_X - startX);
    const flyDeg = (flyAngle * 180) / Math.PI;
    const startTime = performance.now();
    const duration = Math.max(240, 390 - currentPull * 1.3);

    function step(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 2);
      const travel = (totalDist - 58) * eased;
      const ax = startX + Math.cos(flyAngle) * travel;
      const ay = startY + Math.sin(flyAngle) * travel;
      flyingArrow.setAttribute("transform", `translate(${ax.toFixed(1)},${ay.toFixed(1)}) rotate(${flyDeg.toFixed(2)})`);

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        flyingArrow.style.display = "none";
        triggerHeartBurst();
      }
    }
    rafId = requestAnimationFrame(step);
  };

  svg.addEventListener("pointerup", releaseArrow);
  svg.addEventListener("pointercancel", () => {
    dragging = false;
    activePid = null;
    if (!fired) resetBow();
  });

  return () => {
    cancelAnimationFrame(rafId);
    clearTimeout(transitionTimer);
  };
}

// ---------------------------------------------------------------------------
// 02. Slide 4: Full-Screen HAPPY BIRTHDAY Intro -> Heart-Shaped Memory Tree
// ---------------------------------------------------------------------------
function renderBirthdayReveal(stage, exp, onNext) {
  const intro = exp.settings?.intro_config || {};
  const anim = exp.settings?.animation_config || {};
  const nameUpper = (exp.display_name || "FRIEND").toUpperCase();
  const displayTitle = exp.display_name || "Friend";
  let showTree = false;
  let treeReady = false;
  let t1 = null;
  let t2 = null;
  let t3 = null;

  if (anim.confetti_enabled !== false) launchConfetti(140);

  function renderStage() {
    if (!showTree) {
      stage.innerHTML = `
        <div class="hbd-fullscreen-intro" id="hbd-fullscreen-intro">
          ${renderSparkleLayer(true)}
          <h1 class="hbd-big-text">
            Happy<br/>Birthday
            <span class="hbd-name-accent">${esc(nameUpper)}! ✨</span>
          </h1>
        </div>
      `;
      return;
    }

    const panelCls = getPanelClass(exp.settings, "panel-decorative");
    stage.innerHTML = `
      <div class="guest-card-wide ${panelCls}" style="max-width:1080px;">
        <div class="hbd-tree-layout">
          <div class="hbd-tree-left">
            <span class="ribbon-pill" style="font-size:0.86rem;">
              ${esc(formatSlideText(intro.reveal_eyebrow || "it's officially your day ✨", exp))}
            </span>

            <h1 class="grand-bday-title" style="font-size:clamp(2.4rem,5.4vw,3.9rem);text-align:inherit;">
              ${esc(formatSlideText(intro.reveal_heading || "Happy Birthday,", exp))}<br/>
              <span class="grand-bday-name">${esc(displayTitle)}!</span>
            </h1>

            <p style="margin:2px 0 4px;font-size:1.12rem;font-weight:700;color:var(--primary-dark);">
              ${
                exp.age
                  ? `and just like that, you're turning ${exp.age} ✨`
                  : exp.birthday_date
                    ? `Celebrating your special day · ${esc(exp.birthday_date)} ✨`
                    : "Here's to your brightest chapter yet ✨"
              }
            </p>

            <p style="margin:0 0 12px;max-width:460px;line-height:1.6;font-size:1rem;font-weight:500;color:var(--heading);">
              ${esc(formatSlideText(intro.reveal_subtitle || "A little collection of memories, smiles, surprises and everything that makes today special.", exp))}
            </p>

            <div class="continue-delayed-fade ${treeReady ? "ready" : ""}" id="tree-continue-wrap">
              <button type="button" class="btn btn-3d" id="reveal-begin-btn" style="font-size:1.05rem;padding:15px 34px;">
                ${esc(formatSlideText(intro.reveal_button_text || "Continue Celebration ✨ →", exp))}
              </button>
            </div>
          </div>

          <div class="hbd-tree-right">
            ${renderHeartMemoryTreeSvg()}
          </div>
        </div>
      </div>
    `;

    stage.querySelector("#reveal-begin-btn")?.addEventListener("click", () => {
      musicPlayer.startOnInteraction();
      sfx.playEvent("button_tap");
      onNext();
    });
  }

  renderStage();

  // Hold full-screen HAPPY BIRTHDAY animation smoothly before fading into the Heart-Shaped Memory Tree
  t1 = setTimeout(() => {
    const el = document.getElementById("hbd-fullscreen-intro");
    if (el) el.classList.add("fading-out");
    t2 = setTimeout(() => {
      showTree = true;
      renderStage();
      sfx.playChime();
      t3 = setTimeout(() => {
        treeReady = true;
        document.getElementById("tree-continue-wrap")?.classList.add("ready");
      }, 1050);
    }, 520);
  }, 2400);

  return () => {
    clearTimeout(t1);
    clearTimeout(t2);
    clearTimeout(t3);
  };
}

// ---------------------------------------------------------------------------
// 03. Slide 5: Personal Welcome + Enlarged Ornate Main Photo Frame
// ---------------------------------------------------------------------------
function renderPersonalWelcome(stage, exp, onNext) {
  const wishes = exp.wishes || [];
  const panelCls = getPanelClass(exp.settings, "panel-glass");
  const firstPhoto = exp.photos?.[0];
  const heroImageUrl = wishes.find((w) => w.image_url)?.image_url || firstPhoto?.public_url || "";
  const heroCaption = firstPhoto?.caption || "";
  const heroFocal = firstPhoto?.focal_point || "center";

  stage.innerHTML = `
    <div class="surface-card guest-card-wide ${panelCls}" style="max-width:1040px;">
      <div style="text-align:center;margin-bottom:20px;">
        <span class="ribbon-pill">FROM ${esc((exp.creator_name || "YOUR FRIEND").toUpperCase())} 💛</span>
      </div>

      <div class="${heroImageUrl ? "main-hero-frame-layout" : ""}">
        ${
          heroImageUrl
            ? `<div class="main-hero-photo-card">
                 <div class="main-hero-photo-inner">
                   <img src="${esc(heroImageUrl)}" alt="${esc(exp.display_name)}"
                        style="object-position:${esc(heroFocal)};" />
                 </div>
                 ${
                   heroCaption
                     ? `<div style="margin-top:10px;text-align:center;font-family:var(--font-letter);font-size:1.35rem;color:var(--primary-dark);">
                          ✨ ${esc(heroCaption)} ✨
                        </div>`
                     : ""
                 }
               </div>`
            : ""
        }

        <div style="display:flex;flex-direction:column;gap:18px;">
          ${wishes
            .map(
              (w, idx) => `
                <div style="animation:fadeCardIn 0.5s ease ${idx * 0.14}s both;">
                  <h2 class="serif-heading" style="font-size:clamp(1.65rem,3.6vw,2.15rem);">${esc(w.heading)}</h2>
                  ${w.subtitle ? `<p class="pink-label" style="margin:8px 0 0;font-size:0.95rem;">${esc(w.subtitle)}</p>` : ""}
                  <p style="margin:12px 0 0;line-height:1.72;color:var(--heading);font-weight:500;font-size:1.03rem;">${esc(w.body)}</p>
                </div>`
            )
            .join("<hr style='border:none;border-top:1px solid rgba(36,20,33,0.1);width:100%;margin:4px 0;'/>")}

          <div style="margin-top:10px;">
            <button type="button" class="btn btn-3d" id="welcome-next-btn">
              Continue Surprise ✨ →
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.getElementById("welcome-next-btn").addEventListener("click", () => {
    sfx.playChime();
    onNext();
  });
}

// ---------------------------------------------------------------------------
// 04 & 05. Cake Selection (Max 2) -> Auto Assembly -> Decorate & Candles -> 2-Point Cut
// ---------------------------------------------------------------------------
function renderCakeExperience(stage, exp, onNext) {
  const rawCakes = exp.cakes_config?.cakes || [];
  const selectedCakes = rawCakes.filter((c) => c.is_selected).slice(0, 2);
  const visibleCakes = selectedCakes.length ? selectedCakes : rawCakes.slice(0, 1);

  const assemblyEnabled = exp.settings?.animation_config?.cake_assembly_enabled !== false;
  const intro = exp.settings?.intro_config || {};
  const panelCls = getPanelClass(exp.settings, "panel-glass");

  let chosen =
    visibleCakes[0] || {
      cake_key: "chocolate-eclipse",
      name: "Chocolate Eclipse",
      description: "Dark, fudgy, and celebratory with golden shimmer drizzle.",
      style_preset: "chocolate-eclipse",
    };

  let phase = visibleCakes.length === 2 ? "pick" : assemblyEnabled ? "assemble" : "decorate";
  let assemblyTimer = null;
  let blowTransitionTimer = null;
  let knifeRaf = null;

  // Interactive decoration & candle state
  let candles = DEFAULT_CANDLE_SLOTS.map((x, idx) => ({ x, colorIdx: idx }));
  let decorations = [];
  let candleState = "unlit"; // "unlit" | "lit" | "extinguished"

  // Interactive 2-point cutting state
  let cutLines = [];
  let point1 = null;
  let hoverPt = null;
  let cutHint = "";
  let knifeBusy = false;

  const toStageCoords = (el, clientX, clientY) => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(320, ((clientX - r.left) / r.width) * 320)),
      y: Math.max(0, Math.min(274, ((clientY - r.top) / r.height) * 274)),
      cx: clientX,
      cy: clientY,
    };
  };

  function draw() {
    if (phase === "pick") {
      stage.innerHTML = `
        <div class="surface-card guest-card-wide ${panelCls}" style="text-align:center;">
          <p class="pink-label">STEP 1 · CHOOSE YOUR CAKE 🎂</p>
          <h2 class="serif-heading" style="font-size:1.95rem;margin-top:4px;">
            ${esc(formatSlideText(intro.cake_heading || "Choose a Birthday Cake 🎂", exp))}
          </h2>
          <p class="muted-text" style="margin:8px 0 22px;">
            ${esc(formatSlideText(intro.cake_pick_instruction || "Pick which special cake you would like to celebrate with!", exp))}
          </p>
          <div class="cake-pick-two-grid">
            ${visibleCakes
              .map(
                (c) => `
                  <button type="button" class="cake-select-card ${chosen.cake_key === c.cake_key ? "selected" : ""}" data-pickcake="${esc(c.cake_key)}">
                    ${renderCakeVisual(c, { size: 155, candlesLit: false, showCandles: false })}
                    <strong>${esc(c.name)}</strong>
                    <span class="muted-text" style="font-size:0.8rem;">${esc(c.description)}</span>
                  </button>`
              )
              .join("")}
          </div>
          <button type="button" class="btn btn-3d" id="confirm-cake-btn" style="margin-top:22px;">
            Prepare ${esc(chosen.name)} ✨ →
          </button>
        </div>
      `;
      stage.querySelectorAll("[data-pickcake]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfx.playEvent("button_tap");
          chosen = visibleCakes.find((c) => c.cake_key === btn.dataset.pickcake) || chosen;
          draw();
        });
      });
      stage.querySelector("#confirm-cake-btn").addEventListener("click", () => {
        sfx.playChime();
        phase = assemblyEnabled ? "assemble" : "decorate";
        draw();
      });
      return;
    }

    if (phase === "assemble") {
      stage.innerHTML = `
        <div class="surface-card guest-card ${panelCls}" style="max-width:660px;">
          <span class="ribbon-pill">🎂 ${esc(chosen.name.toUpperCase())}</span>
          <h2 class="serif-heading" style="font-size:1.95rem;margin-top:10px;">
            ${esc(formatSlideText(intro.cake_assemble_heading || "Your Birthday Cake 🎂", exp))}
          </h2>
          <p class="muted-text" style="margin:6px 0 10px;">
            Building your ${esc(chosen.name)} layer by layer from the bottom up...
          </p>
          <div class="cake-interactive-stage" style="width:min(380px,88vw);">
            ${renderCakeAssemblySvg(chosen, 330, { includeCandles: false })}
          </div>
          <span class="ribbon-pill" style="font-size:0.84rem;">✨ Stacking layers, pouring icing &amp; sprinkles...</span>
        </div>
      `;
      clearTimeout(assemblyTimer);
      assemblyTimer = setTimeout(() => {
        sfx.playChime();
        phase = "decorate";
        draw();
      }, 2400);
      return;
    }

    if (phase === "decorate") {
      const decoOpts = getRelevantDecorations(chosen);
      const isLit = candleState === "lit";
      const isBlown = candleState === "extinguished";
      const stageGlow = isLit
        ? "filter:drop-shadow(0 0 22px rgba(251,191,36,0.35));"
        : "";

      stage.innerHTML = `
        <div class="surface-card guest-card ${panelCls}" style="max-width:690px;">
          <p class="pink-label">
            ${isBlown ? "WISH MADE! ✨" : isLit ? "CLOSE YOUR EYES &amp; MAKE A WISH 🕯️" : "DECORATE &amp; PLACE CANDLES 🎂"}
          </p>
          <h2 class="serif-heading" style="font-size:1.9rem;margin-top:4px;">
            ${
              isBlown
                ? "Candles blown out! Get ready to slice 🍰"
                : isLit
                  ? esc(formatSlideText(intro.cake_wish_heading || "Make a Birthday Wish ✨", exp))
                  : `Decorate Your ${esc(chosen.name)} ✨`
            }
          </h2>
          <p class="muted-text" style="margin:6px 0 8px;">
            ${
              isBlown
                ? "Your wish is locked in — starting cake cutting..."
                : isLit
                  ? esc(formatSlideText(intro.cake_wish_instruction || "Close your eyes, make a wish, and blow out all the candles in one click.", exp))
                  : "Tap the top of the cake to place candles, pick toppings below, then light the candles!"
            }
          </p>

          <div class="cake-interactive-stage" id="cake-deco-stage"
               style="width:min(380px,88vw);cursor:${candleState === "unlit" ? "crosshair" : "default"};${stageGlow}">
            ${renderCakeVisual(chosen, {
              size: 330,
              candles,
              candleState,
              decorations,
              showCandles: true,
            })}
          </div>

          ${
            candleState === "unlit"
              ? `
                <div style="display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin:6px 0 12px;">
                  <button type="button" class="btn btn-soft btn-sm" id="candle-minus-btn" ${candles.length <= 1 ? "disabled" : ""}>− Candle</button>
                  <span class="ribbon-pill" style="font-size:0.82rem;">🕯️ ${candles.length} ${candles.length === 1 ? "Candle" : "Candles"}</span>
                  <button type="button" class="btn btn-soft btn-sm" id="candle-plus-btn" ${candles.length >= 7 ? "disabled" : ""}>+ Candle</button>
                </div>
                <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
                  ${decoOpts
                    .map(
                      (d) => `
                        <button type="button" class="deco-pill-btn ${decorations.includes(d.id) ? "active" : ""}" data-deco="${esc(d.id)}">
                          ${esc(d.label)}
                        </button>`
                    )
                    .join("")}
                </div>
                <button type="button" class="btn btn-3d" id="light-candles-btn">
                  Light Candles 🔥
                </button>`
              : isLit
                ? `<button type="button" class="btn btn-3d" id="blow-candles-btn" style="margin-top:8px;">
                     Blow Candles 🌬️
                   </button>`
                : `<button type="button" class="btn btn-3d" id="go-cut-cake-btn" style="margin-top:8px;">
                     Cut the Cake 🔪 →
                   </button>`
          }
        </div>
      `;

      if (candleState === "unlit") {
        const decoStage = stage.querySelector("#cake-deco-stage");
        decoStage?.addEventListener("click", (e) => {
          const pt = toStageCoords(decoStage, e.clientX, e.clientY);
          // Place/adjust candle along the upper cake surface
          if (pt.y <= 155) {
            const clampedX = Math.round(Math.max(92, Math.min(228, pt.x)));
            sfx.playEvent("button_tap");
            if (candles.length < 7) {
              candles = [...candles, { x: clampedX, colorIdx: candles.length }];
            } else {
              // Reposition nearest candle when at max
              let nearestIdx = 0;
              let minD = Infinity;
              candles.forEach((c, idx) => {
                const d = Math.abs(c.x - clampedX);
                if (d < minD) {
                  minD = d;
                  nearestIdx = idx;
                }
              });
              candles = candles.map((c, idx) => (idx === nearestIdx ? { ...c, x: clampedX } : c));
            }
            draw();
          }
        });

        stage.querySelector("#candle-minus-btn")?.addEventListener("click", () => {
          if (candles.length <= 1) return;
          sfx.playEvent("button_tap");
          candles = candles.slice(0, -1);
          draw();
        });

        stage.querySelector("#candle-plus-btn")?.addEventListener("click", () => {
          if (candles.length >= 7) return;
          sfx.playEvent("button_tap");
          const presetPool = [142, 178, 108, 212, 160, 96, 224];
          const nextX = presetPool.find((px) => candles.every((c) => Math.abs(c.x - px) > 12)) ?? (98 + candles.length * 20);
          candles = [...candles, { x: Math.min(228, nextX), colorIdx: candles.length }];
          draw();
        });

        stage.querySelectorAll("[data-deco]").forEach((btn) => {
          btn.addEventListener("click", () => {
            sfx.playEvent("button_tap");
            const id = btn.dataset.deco;
            decorations = decorations.includes(id)
              ? decorations.filter((x) => x !== id)
              : [...decorations, id];
            draw();
          });
        });

        stage.querySelector("#light-candles-btn")?.addEventListener("click", () => {
          sfx.playChime();
          candleState = "lit";
          draw();
        });
      } else if (isLit) {
        stage.querySelector("#blow-candles-btn")?.addEventListener("click", () => {
          sfx.playCelebration();
          candleState = "extinguished";
          launchConfetti(85);
          draw();
          clearTimeout(blowTransitionTimer);
          blowTransitionTimer = setTimeout(() => {
            if (phase === "decorate") {
              phase = "cut";
              draw();
            }
          }, 1250);
        });
      } else {
        stage.querySelector("#go-cut-cake-btn")?.addEventListener("click", () => {
          clearTimeout(blowTransitionTimer);
          phase = "cut";
          draw();
        });
      }
      return;
    }

    // phase === "cut" — Two-point interactive cutting line + knife animation + real slice separation
    const slicesCount = cutLines.length + 1;
    const statusText = point1
      ? "Point 1 placed! Now click or tap Point 2 across the cake to make your cut."
      : cutLines.length === 0
        ? "Click or tap 2 points across the cake to cut your first slice!"
        : `${cutLines.length} ${cutLines.length === 1 ? "cut" : "cuts"} made (${slicesCount} pieces)! Click 2 points to cut another slice or continue.`;

    stage.innerHTML = `
      <div class="surface-card guest-card ${panelCls}" style="max-width:690px;">
        <p class="pink-label">INTERACTIVE CAKE CUTTING · ${cutLines.length} ${cutLines.length === 1 ? "CUT" : "CUTS"} MADE</p>
        <h2 class="serif-heading" style="font-size:1.95rem;margin-top:4px;">
          ${esc(formatSlideText(intro.cake_cut_heading || "Cut the Birthday Cake 🔪🎂", exp))}
        </h2>
        <p class="muted-text" style="margin:6px 0 8px;font-weight:600;">
          ${esc(statusText)}
        </p>

        <div class="cake-interactive-stage" id="cake-cut-stage" style="cursor:crosshair;width:min(390px,88vw);">
          ${renderCakeVisual(chosen, {
            size: 335,
            candles,
            candleState: "extinguished",
            decorations,
            cutLines,
            showCandles: true,
          })}
          <svg class="cut-blade-svg" id="cut-guide-svg" viewBox="0 0 320 274" style="overflow:visible;">
            <g id="cut-live-overlay">
              ${
                point1
                  ? `<circle cx="${point1.x.toFixed(1)}" cy="${point1.y.toFixed(1)}" r="9" fill="rgba(236,35,128,0.22)" stroke="#EC2380" stroke-width="2" />
                     <circle cx="${point1.x.toFixed(1)}" cy="${point1.y.toFixed(1)}" r="4" fill="#EC2380" />`
                  : ""
              }
              <line id="cut-preview-line"
                    x1="${point1 ? point1.x.toFixed(1) : 0}" y1="${point1 ? point1.y.toFixed(1) : 0}"
                    x2="${point1 && hoverPt ? hoverPt.x.toFixed(1) : point1 ? point1.x.toFixed(1) : 0}"
                    y2="${point1 && hoverPt ? hoverPt.y.toFixed(1) : point1 ? point1.y.toFixed(1) : 0}"
                    stroke="#EC2380" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"
                    opacity="${point1 && hoverPt ? "0.9" : "0"}" />
            </g>
            <g id="cut-knife-group" style="display:none;">
              <rect x="-44" y="-4" width="32" height="8" rx="4" fill="#EC2380" stroke="#9E0B4E" stroke-width="1" />
              <path d="M-12,-4 L34,-3 Q46,-2 48,1 L-12,4 Z" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.2" />
              <line x1="-10" y1="-1" x2="36" y2="-1" stroke="#FFFFFF" stroke-width="1.4" opacity="0.8" />
            </g>
          </svg>
        </div>

        <div id="cut-feedback-msg" style="min-height:22px;font-size:0.86rem;font-weight:700;color:var(--primary-dark);margin-bottom:8px;">
          ${esc(cutHint)}
        </div>

        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          ${
            point1
              ? `<button type="button" class="btn btn-soft btn-sm" id="reset-cut-pt1">Cancel Point 1 ↺</button>`
              : ""
          }
          ${
            cutLines.length > 0
              ? `<button type="button" class="btn btn-3d" id="cake-done-next">Continue Celebration 🎉 →</button>`
              : `<button type="button" class="btn btn-outline btn-sm" disabled style="opacity:0.55;">
                   🔒 Click 2 points across cake to slice
                 </button>`
          }
        </div>
      </div>
    `;

    const area = stage.querySelector("#cake-cut-stage");
    const previewLine = stage.querySelector("#cut-preview-line");
    const knifeGroup = stage.querySelector("#cut-knife-group");
    const msgEl = stage.querySelector("#cut-feedback-msg");

    area.addEventListener("pointermove", (e) => {
      if (!point1 || knifeBusy) return;
      hoverPt = toStageCoords(area, e.clientX, e.clientY);
      if (previewLine) {
        previewLine.setAttribute("x2", hoverPt.x.toFixed(1));
        previewLine.setAttribute("y2", hoverPt.y.toFixed(1));
        previewLine.setAttribute("opacity", "0.9");
      }
    });

    area.addEventListener("pointerdown", (e) => {
      if (knifeBusy) return;
      e.preventDefault();
      const pt = toStageCoords(area, e.clientX, e.clientY);

      if (!point1) {
        point1 = pt;
        hoverPt = pt;
        cutHint = "";
        sfx.playEvent("button_tap");
        draw();
        return;
      }

      const dist = Math.hypot(pt.x - point1.x, pt.y - point1.y);
      if (dist < 28) {
        cutHint = "Pick a second point further across the cake!";
        if (msgEl) msgEl.textContent = cutHint;
        return;
      }

      if (!doesCutCrossCake(point1.x, point1.y, pt.x, pt.y)) {
        cutHint = "Make sure the cutting line passes across the cake!";
        if (msgEl) msgEl.textContent = cutHint;
        point1 = null;
        hoverPt = null;
        draw();
        return;
      }

      // Animate the cake knife sliding across the chosen cut line, then separate the slice
      const pStart = point1;
      const pEnd = pt;
      knifeBusy = true;
      cutHint = "";
      if (previewLine) previewLine.setAttribute("opacity", "0");
      knifeGroup.style.display = "block";
      const deg = (Math.atan2(pEnd.y - pStart.y, pEnd.x - pStart.x) * 180) / Math.PI;
      const startTime = performance.now();
      const duration = 380;

      const animateKnife = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 2);
        const kx = pStart.x + (pEnd.x - pStart.x) * eased;
        const ky = pStart.y + (pEnd.y - pStart.y) * eased;
        knifeGroup.setAttribute("transform", `translate(${kx.toFixed(1)},${ky.toFixed(1)}) rotate(${deg.toFixed(1)})`);
        if (t < 1) {
          knifeRaf = requestAnimationFrame(animateKnife);
        } else {
          knifeGroup.style.display = "none";
          knifeBusy = false;
          cutLines = [...cutLines, { x1: pStart.x, y1: pStart.y, x2: pEnd.x, y2: pEnd.y }];
          point1 = null;
          hoverPt = null;
          sfx.playEvent("cake_cut");
          const midCx = (pStart.cx + pEnd.cx) / 2;
          const midCy = (pStart.cy + pEnd.cy) / 2;
          launchPopParticles(midCx, midCy, "#EBCB75");
          if (cutLines.length === 1) {
            launchConfetti(110);
          }
          draw();
        }
      };
      knifeRaf = requestAnimationFrame(animateKnife);
    });

    stage.querySelector("#reset-cut-pt1")?.addEventListener("click", () => {
      point1 = null;
      hoverPt = null;
      cutHint = "";
      draw();
    });

    stage.querySelector("#cake-done-next")?.addEventListener("click", () => {
      sfx.playChime();
      onNext();
    });
  }

  draw();
  return () => {
    clearTimeout(assemblyTimer);
    clearTimeout(blowTransitionTimer);
    cancelAnimationFrame(knifeRaf);
  };
}

// ---------------------------------------------------------------------------
// 06. Balloon Popping Surprise (Individual Burst + Sequential Reveal Fallback)
// ---------------------------------------------------------------------------
function renderBalloonWishes(stage, exp, onNext) {
  const maxQty = exp.settings?.theme_config?.balloon_quantity || 5;
  const balloonSize = exp.settings?.theme_config?.balloon_size || "large";
  const intro = exp.settings?.intro_config || {};
  const allConfigured = exp.balloons || [];
  const balloons = allConfigured.slice(0, Math.max(allConfigured.length, maxQty));
  const panelCls = getPanelClass(exp.settings, "panel-decorative");
  const sizeClass = balloonSize === "medium" ? "balloon-size-medium" : balloonSize === "xl" ? "balloon-size-xl" : "";

  const poppedIndices = [];
  let revealingSequence = false;
  let seqTimer = null;

  function draw() {
    const poppedSet = new Set(poppedIndices);
    const allPopped = poppedSet.size >= balloons.length;

    stage.innerHTML = `
      <div class="guest-card ${panelCls}" style="max-width:760px;">
        <span class="ribbon-pill">BALLOON WISHES (${poppedSet.size} / ${balloons.length})</span>
        <h2 class="serif-heading" style="font-size:clamp(1.75rem,4.5vw,2.35rem);margin-top:12px;">
          ${
            allPopped
              ? esc(formatSlideText(intro.balloon_done_heading || "Every birthday wish is yours! 🎉", exp))
              : esc(formatSlideText(intro.balloon_heading || "Pop Each Birthday Balloon 🎈", exp))
          }
        </h2>

        ${
          !allPopped
            ? `<div class="balloons-arena">
                 ${balloons
                   .map((b, idx) =>
                     poppedSet.has(idx)
                       ? ""
                       : `<button type="button" class="balloon-btn ${sizeClass}" data-pop="${idx}" style="animation-delay:${idx * 0.25}s;">
                            <div class="balloon-body" style="background:${esc(b.color || "#EC2380")};">${esc(b.emoji || "🎈")}</div>
                            <div class="balloon-knot" style="background:${esc(b.color || "#EC2380")};"></div>
                            <div class="balloon-string"></div>
                          </button>`
                   )
                   .join("")}
               </div>`
            : `<div style="margin:14px 0;font-size:2.4rem;">✨🎈💛</div>`
        }

        ${
          poppedIndices.length
            ? `<div class="balloon-wishes-stack">
                 ${poppedIndices
                   .map((i, seqIdx) => {
                     const b = balloons[i];
                     return `
                       <div class="balloon-wish-reveal">
                         <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                           <span style="font-size:1.25rem;">${esc(b.emoji || "✨")}</span>
                           <span class="pink-label" style="font-size:0.76rem;">WISH #${seqIdx + 1}</span>
                         </div>
                         <div style="font-size:1.02rem;font-weight:700;color:var(--heading);line-height:1.5;">${esc(b.message)}</div>
                       </div>`;
                   })
                   .join("")}
               </div>`
            : `<p style="font-weight:600;color:var(--heading);margin-top:8px;">${esc(formatSlideText(intro.balloon_instruction || "Tap any balloon above to pop it and reveal a wish!", exp))}</p>`
        }

        <div style="margin-top:20px;display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          ${
            allPopped
              ? `<button type="button" class="btn btn-3d" id="balloons-next-btn">Continue to Cake 🎂 →</button>`
              : `<button type="button" class="btn btn-outline btn-sm" id="balloons-reveal-rest" ${revealingSequence ? "disabled" : ""}>
                   ${revealingSequence ? "Revealing remaining wishes..." : "Reveal All Wishes & Continue →"}
                 </button>`
          }
        </div>
      </div>
    `;

    stage.querySelectorAll("[data-pop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (revealingSequence) return;
        const idx = Number(btn.dataset.pop);
        const b = balloons[idx];
        const rect = btn.getBoundingClientRect();
        sfx.playPop();
        launchPopParticles(rect.left + rect.width / 2, rect.top + rect.height / 3, b.color || "#EC2380");
        poppedIndices.push(idx);
        if (poppedIndices.length >= balloons.length) {
          launchConfetti(85);
        }
        draw();
      });
    });

    stage.querySelector("#balloons-reveal-rest")?.addEventListener("click", () => {
      if (revealingSequence) return;
      revealingSequence = true;
      const remaining = balloons.map((_, idx) => idx).filter((idx) => !poppedIndices.includes(idx));
      let pos = 0;
      const popNext = () => {
        if (pos >= remaining.length) {
          revealingSequence = false;
          launchConfetti(85);
          draw();
          return;
        }
        poppedIndices.push(remaining[pos]);
        sfx.playPop();
        pos += 1;
        draw();
        seqTimer = setTimeout(popNext, 420);
      };
      popNext();
    });

    stage.querySelector("#balloons-next-btn")?.addEventListener("click", () => {
      sfx.playEvent("button_tap");
      onNext();
    });
  }

  draw();
  return () => clearTimeout(seqTimer);
}

// ---------------------------------------------------------------------------
// 07. Special Surprise (Option A: Mystery Machine / Option B: Gift Box)
// ---------------------------------------------------------------------------
function renderSpecialSurprise(stage, exp, onNext) {
  const sup = exp.surprise || {};
  const panelCls = getPanelClass(exp.settings, "panel-colored");
  const style = sup.style || "mystery-machine";
  const symbols = sup.slot_symbols?.length ? sup.slot_symbols : ["🎂", "✨", "🎁", "🎈", "💛", "🌟"];
  let revealed = false;
  let spinning = false;
  let reels = [symbols[0], symbols[1 % symbols.length], symbols[2 % symbols.length]];

  function draw() {
    stage.innerHTML = `
      <div class="surface-card guest-card ${panelCls}">
        <p class="pink-label">SPECIAL SURPRISE</p>
        <h2 class="serif-heading" style="font-size:1.95rem;margin-top:4px;">${esc(sup.title || "Your Birthday Surprise")}</h2>
        <p class="muted-text" style="margin:6px 0 14px;">${esc(sup.subtitle || "Tap below to reveal what's waiting for you!")}</p>

        ${
          style === "mystery-machine"
            ? `<div class="slot-machine-box">
                 <div class="slot-reels">
                   ${reels.map((r) => `<div class="slot-reel ${spinning ? "spinning" : ""}">${esc(r)}</div>`).join("")}
                 </div>
                 ${
                   !revealed
                     ? `<button type="button" class="btn btn-3d btn-block" id="spin-reels-btn" ${spinning ? "disabled" : ""}>
                          ${spinning ? "Spinning..." : "Spin the Mystery Machine 🎰"}
                        </button>`
                     : ""
                 }
               </div>`
            : `<div class="gift-box-stage ${revealed ? "opened" : ""}" id="gift-box-trigger" title="Tap to unwrap your birthday gift">
                 <div class="gift-shadow-floor"></div>
                 <div class="gift-glow-rays"></div>
                 <div class="gift-base">
                   <div class="gift-ribbon-v"></div>
                   <div class="gift-ribbon-h"></div>
                 </div>
                 <div class="gift-lid"></div>
                 <div class="gift-bow">${renderLuxuryBowSvg()}</div>
               </div>
               ${
                 !revealed
                   ? `<button type="button" class="btn btn-3d" id="open-gift-btn">${esc(formatSlideText(exp.settings?.intro_config?.gift_button_text || "Unwrap Your Gift Box 🎁", exp))}</button>`
                   : ""
               }`
        }

        ${
          revealed
            ? `<div class="balloon-wish-reveal" style="margin-top:16px;text-align:center;">
                 <div class="pink-label" style="margin-bottom:4px;">✨ SURPRISE UNLOCKED</div>
                 <h3 class="serif-heading" style="font-size:1.45rem;">${esc(sup.reveal_heading || "A Birthday Treat!")}</h3>
                 <p style="margin:8px 0 0;line-height:1.55;">${esc(sup.reveal_message || "You deserve all the happiness today!")}</p>
               </div>
               <button type="button" class="btn btn-3d" id="surprise-next-btn" style="margin-top:18px;">Continue ✨ →</button>`
            : ""
        }
      </div>
    `;

    stage.querySelector("#spin-reels-btn")?.addEventListener("click", () => {
      if (spinning || revealed) return;
      spinning = true;
      draw();
      let ticks = 0;
      const timer = setInterval(() => {
        ticks += 1;
        sfx.playReelTick();
        reels = [
          symbols[Math.floor(Math.random() * symbols.length)],
          symbols[Math.floor(Math.random() * symbols.length)],
          symbols[Math.floor(Math.random() * symbols.length)],
        ];
        const reelEls = stage.querySelectorAll(".slot-reel");
        reelEls.forEach((el, idx) => {
          el.textContent = reels[idx];
        });
        if (ticks >= 14) {
          clearInterval(timer);
          const winSym = symbols[0];
          reels = [winSym, winSym, winSym];
          spinning = false;
          revealed = true;
          sfx.playCelebration();
          launchConfetti(90);
          draw();
        }
      }, 95);
    });

    const openGift = () => {
      if (revealed) return;
      revealed = true;
      sfx.playEvent("gift_open");
      launchConfetti(95);
      draw();
    };
    stage.querySelector("#gift-box-trigger")?.addEventListener("click", openGift);
    stage.querySelector("#open-gift-btn")?.addEventListener("click", openGift);
    stage.querySelector("#surprise-next-btn")?.addEventListener("click", onNext);
  }

  draw();
}

// ---------------------------------------------------------------------------
// Dedicated Personalized Song Slide ("A SONG JUST FOR YOU")
// ---------------------------------------------------------------------------
function renderSongSlide(stage, exp, onNext) {
  const cfg = exp.settings?.song_slide_config || {};
  const panelCls = getPanelClass(exp.settings, "panel-glass");
  const minSeconds = Math.max(5, Number(cfg.min_listen_seconds || 22));
  const isRequired = cfg.required !== false;

  // Pause background music cleanly & remember playback position
  musicPlayer.pauseForDedicatedSlide();

  const songAudio = new Audio(cfg.public_url);
  songAudio.volume = Math.max(0, Math.min(1, cfg.volume ?? 0.75));
  songAudio.preload = "auto";

  let playing = false;
  let listenedSeconds = 0;
  let unlocked = !isRequired;
  let songEnded = false;
  let tickTimer = null;

  function draw() {
    const pct = Math.min(100, Math.round((listenedSeconds / minSeconds) * 100));
    const remaining = Math.max(0, minSeconds - listenedSeconds);

    stage.innerHTML = `
      <div class="surface-card guest-card ${panelCls}" style="max-width:580px;">
        <span class="ribbon-pill">🎧 A SONG JUST FOR YOU</span>
        <h2 class="serif-heading" style="font-size:clamp(1.75rem,4.5vw,2.3rem);margin-top:12px;">
          ${esc(cfg.title || "A Song Just For You")}
        </h2>
        ${cfg.artist ? `<div class="pink-label" style="margin-top:4px;">${esc(cfg.artist)}</div>` : ""}
        <p class="muted-text" style="margin:8px auto 14px;max-width:460px;line-height:1.5;color:var(--text-body);">
          ${esc(cfg.description || "Turn up your volume and listen to this special song picked just for you.")}
        </p>

        <div class="song-slide-disc ${playing ? "playing" : ""}">
          <span style="font-size:1.75rem;">🎵</span>
        </div>

        <div class="song-visualizer ${playing ? "playing" : ""}" aria-hidden="true">
          ${Array.from({ length: 9 }, () => `<span class="song-bar"></span>`).join("")}
        </div>

        <div class="listen-progress-track">
          <div class="listen-progress-fill" style="width:${unlocked ? 100 : pct}%;"></div>
        </div>
        <div class="muted-text" style="font-size:0.84rem;font-weight:700;margin-bottom:16px;">
          ${
            unlocked
              ? "✨ You unlocked the next memory! Keep listening or continue anytime."
              : playing
                ? `Listening... ${remaining}s left to unlock Continue`
                : `Press Play & listen for ${minSeconds}s to unlock Continue`
          }
        </div>

        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          <button type="button" class="btn btn-3d" id="song-play-btn">
            ${playing ? "Pause Song ⏸" : songEnded ? "Replay Song ↻" : "Play Song ▶"}
          </button>
          <button type="button" class="btn ${unlocked ? "btn-3d-soft" : "btn-outline"}" id="song-next-btn" ${unlocked ? "" : "disabled"}>
            ${unlocked ? "Continue to Memories 📸 →" : `🔒 Unlocks in ${remaining}s`}
          </button>
        </div>
      </div>
    `;

    stage.querySelector("#song-play-btn").addEventListener("click", () => {
      if (songAudio.paused) {
        if (songEnded) {
          songAudio.currentTime = 0;
          songEnded = false;
        }
        songAudio.play().then(() => {
          playing = true;
          startTick();
          draw();
        }).catch(() => {
          showToast("Tap Play again to start the song.", "info");
        });
      } else {
        songAudio.pause();
        playing = false;
        clearInterval(tickTimer);
        draw();
      }
    });

    stage.querySelector("#song-next-btn").addEventListener("click", () => {
      if (!unlocked) return;
      cleanup();
      onNext();
    });
  }

  function startTick() {
    clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (!songAudio.paused) {
        listenedSeconds += 1;
        if (listenedSeconds >= minSeconds) {
          unlocked = true;
        }
        draw();
      }
    }, 1000);
  }

  songAudio.addEventListener("ended", () => {
    playing = false;
    songEnded = true;
    unlocked = true;
    clearInterval(tickTimer);
    draw();
  });

  function cleanup() {
    clearInterval(tickTimer);
    songAudio.pause();
    songAudio.removeAttribute("src");
    musicPlayer.resumeAfterDedicatedSlide();
  }

  draw();
  return cleanup;
}

// ---------------------------------------------------------------------------
// 08. Photo Memory Gallery (Single Continuous Horizontal Hanging Photo Wall)
// ---------------------------------------------------------------------------
function renderPhotoMemories(stage, exp, onNext) {
  const photos = exp.photos || [];
  const panelCls = getPanelClass(exp.settings, "panel-glass");
  let reachedEnd = photos.length <= 1;

  function openLightbox(startIdx) {
    let idx = startIdx;
    let zoom = 1;
    const lb = document.createElement("div");
    lb.className = "lightbox-backdrop";

    function renderLb() {
      const p = photos[idx];
      lb.innerHTML = `
        <div style="position:absolute;top:16px;right:18px;display:flex;gap:8px;">
          <button type="button" class="circle-icon-btn" id="lb-zoom-in" title="Zoom In">+</button>
          <button type="button" class="circle-icon-btn" id="lb-zoom-out" title="Zoom Out">−</button>
          <button type="button" class="circle-icon-btn" id="lb-close" title="Close">✕</button>
        </div>
        <img src="${esc(p.public_url)}" alt="${esc(p.caption)}" class="lightbox-img" style="transform:scale(${zoom});" />
        <div style="color:#fff;margin-top:14px;text-align:center;max-width:540px;">
          ${p.caption ? `<div style="font-weight:700;">${esc(p.caption)}</div>` : `<div style="font-weight:700;">Memory ${idx + 1} of ${photos.length}</div>`}
          ${p.memory_date ? `<div style="opacity:0.75;font-size:0.84rem;margin-top:3px;">${esc(p.memory_date)}</div>` : ""}
        </div>
        <div style="display:flex;gap:14px;margin-top:14px;">
          <button type="button" class="btn btn-outline btn-sm" id="lb-prev">← Previous</button>
          <span style="color:#fff;align-self:center;font-size:0.86rem;">${idx + 1} / ${photos.length}</span>
          <button type="button" class="btn btn-outline btn-sm" id="lb-next">Next →</button>
        </div>
      `;
      lb.querySelector("#lb-close").addEventListener("click", () => lb.remove());
      lb.querySelector("#lb-zoom-in").addEventListener("click", () => {
        zoom = Math.min(2.4, zoom + 0.35);
        renderLb();
      });
      lb.querySelector("#lb-zoom-out").addEventListener("click", () => {
        zoom = Math.max(0.7, zoom - 0.35);
        renderLb();
      });
      lb.querySelector("#lb-prev").addEventListener("click", () => {
        idx = (idx - 1 + photos.length) % photos.length;
        zoom = 1;
        renderLb();
      });
      lb.querySelector("#lb-next").addEventListener("click", () => {
        idx = (idx + 1) % photos.length;
        zoom = 1;
        renderLb();
      });
    }

    document.body.appendChild(lb);
    renderLb();
  }

  const intro = exp.settings?.intro_config || {};
  const tilts = ["-1.8deg", "1.4deg", "-1.2deg", "1.7deg"];

  stage.innerHTML = `
    <div class="surface-card guest-card-wide ${panelCls}" style="text-align:center;max-width:1120px;">
      <span class="ribbon-pill" style="margin-bottom:8px;">OUR HANGING MEMORY WALL 📸 (${photos.length})</span>
      <h2 class="serif-heading" style="font-size:clamp(1.75rem,4vw,2.3rem);margin:4px 0 4px;">
        ${esc(formatSlideText(intro.photo_heading || "A Walk Along Our Memories", exp))}
      </h2>
      ${
        intro.photo_subtitle
          ? `<p class="muted-text" style="margin:0 0 8px;">${esc(formatSlideText(intro.photo_subtitle, exp))}</p>`
          : ""
      }

      <div class="hanging-wall-shell">
        <div class="hanging-wall-viewport" id="hanging-wall-viewport">
          <div class="hanging-wall-track" id="hanging-wall-track">
            <div class="hanging-wall-wire" aria-hidden="true"></div>
            ${photos
              .map(
                (p, i) => `
                  <div class="hanging-wall-card" data-lb="${i}" style="transform:rotate(${tilts[i % tilts.length]});">
                    <span class="hanging-clothespin" aria-hidden="true"></span>
                    <div class="hanging-wall-frame">
                      <img src="${esc(p.public_url || p.thumbnail_url)}" alt="${esc(p.caption || `Memory ${i + 1}`)}" loading="lazy"
                           style="object-position:${esc(p.focal_point || "center")};" />
                    </div>
                    ${
                      p.caption || p.memory_date
                        ? `<div class="hanging-wall-caption">
                             ${p.caption ? `<span>${esc(p.sticker || "✨")} ${esc(p.caption)}</span>` : ""}
                             ${p.memory_date ? `<div class="muted-text" style="font-family:var(--font-body);font-size:0.74rem;">${esc(p.memory_date)}</div>` : ""}
                           </div>`
                        : ""
                    }
                  </div>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <div class="hanging-scroll-controls">
        <button type="button" class="btn btn-outline btn-sm" id="hw-prev">← Scroll Left</button>
        <span class="muted-text" id="hw-progress" style="font-size:0.84rem;font-weight:700;">
          Swipe or scroll right to see all ${photos.length} photos →
        </span>
        <button type="button" class="btn btn-outline btn-sm" id="hw-next">Scroll Right →</button>
      </div>

      <div style="margin-top:20px;">
        <button type="button" class="btn btn-3d" id="gallery-next-btn" style="display:${reachedEnd ? "inline-flex" : "none"};">
          Continue Surprise ✨ →
        </button>
      </div>
    </div>
  `;

  const viewport = stage.querySelector("#hanging-wall-viewport");
  const nextBtn = stage.querySelector("#gallery-next-btn");
  const progressText = stage.querySelector("#hw-progress");

  function checkReachedEnd() {
    if (!viewport) return;
    const atEnd = viewport.scrollWidth <= viewport.clientWidth + 24 ||
      viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 42;
    if (atEnd && !reachedEnd) {
      reachedEnd = true;
      nextBtn.style.display = "inline-flex";
      progressText.textContent = `✨ All ${photos.length} memories viewed!`;
    } else if (reachedEnd) {
      nextBtn.style.display = "inline-flex";
      progressText.textContent = `✨ All ${photos.length} memories viewed!`;
    }
  }

  viewport.addEventListener("scroll", checkReachedEnd, { passive: true });
  setTimeout(checkReachedEnd, 180);

  // Smooth horizontal wheel support on desktop
  viewport.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        viewport.scrollBy({ left: e.deltaY * 1.4, behavior: "smooth" });
      }
    },
    { passive: false }
  );

  stage.querySelector("#hw-prev")?.addEventListener("click", () => {
    viewport.scrollBy({ left: -Math.min(360, viewport.clientWidth * 0.72), behavior: "smooth" });
  });
  stage.querySelector("#hw-next")?.addEventListener("click", () => {
    viewport.scrollBy({ left: Math.min(360, viewport.clientWidth * 0.72), behavior: "smooth" });
    setTimeout(checkReachedEnd, 360);
  });

  stage.querySelectorAll("[data-lb]").forEach((el) => {
    el.addEventListener("click", () => openLightbox(Number(el.dataset.lb)));
  });

  nextBtn.addEventListener("click", onNext);
}

// ---------------------------------------------------------------------------
// Video Memories (Separated Categories: Our Memories vs Birthday Wishes)
// ---------------------------------------------------------------------------
function renderVideoMemories(stage, exp, onNext) {
  const videos = exp.videos || [];
  const memoriesVideos = videos.filter((v) => (v.category || "memories") !== "wishes");
  const wishVideos = videos.filter((v) => v.category === "wishes");
  const frameStyle = exp.settings?.theme_config?.video_frame_style || "balloon-hanging";
  const panelCls = getPanelClass(exp.settings, "panel-decorative");
  const frameClass = `video-frame-${frameStyle}`;

  const renderVideoGroup = (items, sectionTitle, sectionTag, isWishesSection = false) => {
    if (!items.length) return "";
    return `
      <div class="video-category-section ${isWishesSection ? "wishes-section" : ""}">
        <span class="ribbon-pill" style="font-size:0.8rem;">${esc(sectionTag)}</span>
        <h3 class="serif-heading" style="font-size:clamp(1.45rem,3.6vw,1.9rem);margin:10px 0 4px;">
          ${esc(sectionTitle)}
        </h3>
        <div class="video-frames-grid">
          ${items
            .map(
              (v) => `
                <div class="video-frame-card landscape" data-vcard>
                  ${
                    frameStyle === "balloon-hanging"
                      ? `<div style="margin-bottom:-10px;z-index:2;">${renderBalloonClusterSvg(84)}</div>`
                      : ""
                  }
                  <div class="${frameClass}">
                    ${
                      frameStyle === "camera"
                        ? `<div class="camera-top-bar"><span style="font-size:0.75rem;font-weight:800;color:#475569;">🎥 REC</span><span style="width:9px;height:9px;border-radius:50%;background:#EC2380;"></span></div>`
                        : ""
                    }
                    <video src="${esc(v.public_url)}" controls playsinline preload="metadata"></video>
                    <div style="font-weight:800;margin-top:10px;font-size:1rem;">${esc(v.title || (isWishesSection ? "Birthday Wish" : "Memory Clip"))}</div>
                    ${v.caption ? `<div style="font-size:0.86rem;opacity:0.8;margin-top:3px;">${esc(v.caption)}</div>` : ""}
                  </div>
                </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  };

  const vIntro = exp.settings?.intro_config || {};
  stage.innerHTML = `
    <div class="guest-card-wide ${panelCls}" style="text-align:center;">
      <span class="ribbon-pill">VIDEO MEMORIES &amp; WISHES 🎬</span>
      <h2 class="serif-heading" style="font-size:clamp(1.75rem,4.5vw,2.35rem);margin-top:10px;">
        ${esc(formatSlideText(vIntro.video_heading || "Moments & Messages in Motion", exp))}
      </h2>
      ${
        vIntro.video_subtitle
          ? `<p class="muted-text" style="margin:6px 0 0;">${esc(formatSlideText(vIntro.video_subtitle, exp))}</p>`
          : ""
      }

      ${renderVideoGroup(memoriesVideos, "Our Memories", "🎞️ SHARED MOMENTS & TRIPS", false)}
      ${renderVideoGroup(wishVideos, "Birthday Surprise & Wishes", "🥳 BIRTHDAY GREETINGS FOR YOU", true)}

      <button type="button" class="btn btn-3d" id="videos-next-btn" style="margin-top:24px;">Read Your Letter 💌 →</button>
    </div>
  `;

  const videoEls = Array.from(stage.querySelectorAll("video"));
  videoEls.forEach((vid) => {
    vid.addEventListener("loadedmetadata", () => {
      const card = vid.closest("[data-vcard]");
      if (!card) return;
      if (vid.videoHeight > vid.videoWidth) {
        card.classList.remove("landscape");
        card.classList.add("portrait");
      } else {
        card.classList.remove("portrait");
        card.classList.add("landscape");
      }
    });
    vid.addEventListener("play", () => {
      videoEls.forEach((other) => {
        if (other !== vid && !other.paused) other.pause();
      });
      musicPlayer.duckForVideo(true);
    });
    vid.addEventListener("pause", () => {
      if (videoEls.every((v) => v.paused)) musicPlayer.duckForVideo(false);
    });
    vid.addEventListener("ended", () => {
      if (videoEls.every((v) => v.paused)) musicPlayer.duckForVideo(false);
    });
  });

  stage.querySelector("#videos-next-btn").addEventListener("click", () => {
    musicPlayer.duckForVideo(false);
    sfx.playEvent("button_tap");
    onNext();
  });
}

// ---------------------------------------------------------------------------
// 09. Personal Letter (Animated Envelope + Live Character-by-Character Typing)
// ---------------------------------------------------------------------------
function renderPersonalLetter(stage, exp, onNext) {
  const ltr = exp.letter || {};
  const panelCls = getPanelClass(exp.settings, "panel-glass");
  const fullText = [
    ltr.opening_line ? `${ltr.opening_line}\n\n` : "",
    ltr.body || "Happy Birthday! Thank you for bringing so much joy into my life.",
    ltr.closing_line ? `\n\n${ltr.closing_line}` : "",
    ltr.signature ? `\n${ltr.signature}` : "",
  ].join("");

  const speedMap = { slow: 52, natural: 30, fast: 14 };
  const baseDelay = speedMap[ltr.typing_speed] || 30;

  let opened = false;
  let charIdx = 0;
  let paused = false;
  let finished = false;
  let timerId = null;

  function scheduleNextChar() {
    if (paused || finished) return;
    if (charIdx >= fullText.length) {
      finished = true;
      updateControls();
      return;
    }
    const ch = fullText[charIdx];
    charIdx += 1;
    const textEl = document.getElementById("typed-letter-content");
    if (textEl) textEl.textContent = fullText.slice(0, charIdx);
    if (ch.trim()) sfx.playTypeKey();

    let delay = baseDelay;
    if (ch === "\n") delay = baseDelay * 7;
    else if (ch === "." || ch === "!" || ch === "?") delay = baseDelay * 5;
    else if (ch === ",") delay = baseDelay * 2.5;

    timerId = setTimeout(scheduleNextChar, delay);
  }

  function updateControls() {
    const pauseBtn = document.getElementById("ltr-pause-btn");
    const skipBtn = document.getElementById("ltr-skip-btn");
    const cursor = document.getElementById("ltr-cursor");
    const nextBtn = document.getElementById("ltr-next-btn");
    if (pauseBtn) {
      pauseBtn.style.display = finished ? "none" : "inline-flex";
      pauseBtn.textContent = paused ? "Resume ▶" : "Pause ⏸";
    }
    if (skipBtn) skipBtn.style.display = finished ? "none" : "inline-flex";
    if (cursor) cursor.style.display = finished ? "none" : "inline-block";
    if (nextBtn) nextBtn.style.display = "inline-flex";
  }

  function draw() {
    if (!opened) {
      stage.innerHTML = `
        <div class="surface-card guest-card ${panelCls}">
          <p class="pink-label">FROM THE HEART</p>
          <h2 class="serif-heading" style="font-size:2rem;margin-top:4px;">${esc(ltr.heading || "A Little Letter For You")}</h2>
          <div class="envelope-stage" id="letter-envelope">
            <div class="envelope-back"></div>
            <div class="envelope-letter-peek">
              <span class="pink-label">FOR ${esc((exp.display_name || "YOU").toUpperCase())}</span>
              <span class="muted-text" style="font-size:0.82rem;margin-top:4px;">Opening...</span>
            </div>
            <div class="envelope-pocket"></div>
            <div class="envelope-flap"></div>
            <div class="envelope-seal">💌</div>
            <div class="envelope-address-tag">For ${esc(exp.display_name)} 💌</div>
          </div>
          <button type="button" class="btn btn-3d" id="open-letter-btn">Open Your Letter 💌</button>
        </div>
      `;

      const openAction = () => {
        const env = document.getElementById("letter-envelope");
        if (env.classList.contains("opened")) return;
        env.classList.add("opened");
        sfx.playEvent("envelope_open");
        setTimeout(() => {
          opened = true;
          draw();
          scheduleNextChar();
        }, 850);
      };
      document.getElementById("letter-envelope").addEventListener("click", openAction);
      document.getElementById("open-letter-btn").addEventListener("click", openAction);
      return;
    }

    stage.innerHTML = `
      <div class="guest-card panel-decorative" style="max-width:700px;">
        <div class="letter-paper">
          <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
            <span class="pink-label">${esc(ltr.heading || "A Little Letter For You")}</span>
            ${ltr.letter_date ? `<span class="muted-text" style="font-size:0.82rem;">${esc(ltr.letter_date)}</span>` : ""}
          </div>
          <div class="letter-handwriting"><span id="typed-letter-content"></span><span id="ltr-cursor" class="typing-cursor"></span></div>
        </div>

        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:18px;">
          <button type="button" class="btn btn-outline btn-sm" id="ltr-pause-btn">Pause ⏸</button>
          <button type="button" class="btn btn-outline btn-sm" id="ltr-replay-btn">Replay ↻</button>
          <button type="button" class="btn btn-soft btn-sm" id="ltr-skip-btn">Skip Typing ⏭</button>
          <button type="button" class="btn btn-3d btn-sm" id="ltr-next-btn">One Last Thing ✨ →</button>
        </div>
      </div>
    `;

    document.getElementById("ltr-pause-btn").addEventListener("click", () => {
      paused = !paused;
      updateControls();
      if (!paused) scheduleNextChar();
    });
    document.getElementById("ltr-replay-btn").addEventListener("click", () => {
      clearTimeout(timerId);
      charIdx = 0;
      paused = false;
      finished = false;
      document.getElementById("typed-letter-content").textContent = "";
      updateControls();
      scheduleNextChar();
    });
    document.getElementById("ltr-skip-btn").addEventListener("click", () => {
      clearTimeout(timerId);
      charIdx = fullText.length;
      finished = true;
      paused = false;
      document.getElementById("typed-letter-content").textContent = fullText;
      updateControls();
    });
    document.getElementById("ltr-next-btn").addEventListener("click", () => {
      clearTimeout(timerId);
      onNext();
    });
  }

  draw();
  return () => clearTimeout(timerId);
}

// ---------------------------------------------------------------------------
// 10. Final Celebration
// ---------------------------------------------------------------------------
function renderFinalCelebration(stage, exp, onReplay) {
  const finalCfg = exp.settings?.final_config || {};
  const anim = exp.settings?.animation_config || {};
  const panelCls = getPanelClass(exp.settings, "panel-decorative");
  if (anim.confetti_enabled !== false) launchConfetti(140);
  sfx.playCelebration();

  stage.innerHTML = `
    <div class="guest-card ${panelCls}" style="max-width:780px;">
      <span class="ribbon-pill" style="margin-bottom:14px;">🎉 CELEBRATING YOU</span>
      <h1 class="grand-bday-title">
        ${esc(formatSlideText(finalCfg.heading || "Once Again, Happy Birthday!", exp))}<br/>
        <span class="grand-bday-name">${esc(exp.display_name)} ✨</span>
      </h1>

      ${
        finalCfg.final_photo_url
          ? `<img src="${esc(finalCfg.final_photo_url)}" alt="Celebration" style="max-width:260px;height:auto;border-radius:18px;margin:18px auto;box-shadow:var(--shadow-soft);" />`
          : ""
      }

      <p style="margin:18px auto 20px;max-width:520px;line-height:1.65;font-size:1.06rem;font-weight:600;color:var(--heading);text-shadow:0 1px 10px rgba(255,255,255,0.9);">
        ${esc(formatSlideText(finalCfg.closing_message || "May this year bring you endless smiles and unforgettable memories.", exp))}
      </p>
      <p style="font-family:var(--font-letter);font-size:1.75rem;color:var(--primary);margin:0 0 24px;text-shadow:0 1px 8px rgba(255,255,255,0.9);">
        — With warmth, ${esc(exp.creator_name || "Your Friend")}
      </p>
      <button type="button" class="btn btn-3d" id="replay-exp-btn">
        ${esc(formatSlideText(finalCfg.replay_button_text || "Relive the Memories", exp))} ↻
      </button>
    </div>
  `;

  document.getElementById("replay-exp-btn").addEventListener("click", onReplay);
}
