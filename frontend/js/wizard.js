import {
  apiRequest,
  esc,
  getCachedCatalog,
  renderSparkleLayer,
  showToast,
  withButtonLock,
} from "./api.js";
import { computeNextCakeSelection, renderCakeVisual } from "./cake-svg.js";

const STEP_META = [
  { num: 1, icon: "🌟", label: "The Star" },
  { num: 2, icon: "✏️", label: "About Them" },
  { num: 3, icon: "🎂", label: "The Cake" },
  { num: 4, icon: "🎈", label: "The Balloons" },
  { num: 5, icon: "📸", label: "The Memories" },
  { num: 6, icon: "💌", label: "The Letter" },
];

const BALLOON_COLORS = ["#EC2380", "#F59E0B", "#8B5CF6", "#38BDF8", "#10B981", "#F43F5E"];

export async function renderWizard(container, projectId, navigate, opts = {}) {
  const isCurrent = opts.isCurrent || (() => true);
  let step = 1;
  let [{ project }, catalog] = await Promise.all([
    opts.prefetchedProject && opts.prefetchedProject.id === projectId
      ? Promise.resolve({ project: opts.prefetchedProject })
      : apiRequest(`/api/projects/${projectId}`),
    getCachedCatalog(),
  ]);
  if (!isCurrent()) return;

  let ideaLang = "english";
  let letterPreviewOpen = false;
  let saveTimer = null;
  let saveSeq = 0;
  let pendingSaveFn = null;

  function setSaveStatus(text) {
    const el = document.getElementById("wizard-save-status");
    if (el) el.textContent = text;
  }

  function scheduleAutosave(fn) {
    const mySeq = ++saveSeq;
    pendingSaveFn = async () => {
      try {
        const res = await fn();
        if (res?.project && mySeq === saveSeq) {
          project = res.project;
        }
        setSaveStatus("Autosaved ✓");
      } catch (err) {
        setSaveStatus("Save failed");
        showToast(err.message, "error");
      }
    };
    setSaveStatus("Saving...");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const work = pendingSaveFn;
      pendingSaveFn = null;
      if (work) await work();
    }, 380);
  }

  async function flushPendingSave() {
    clearTimeout(saveTimer);
    if (pendingSaveFn) {
      const work = pendingSaveFn;
      pendingSaveFn = null;
      await work();
    }
  }

  function renderFrame() {
    const meta = STEP_META[step - 1];
    container.innerHTML = `
      ${renderSparkleLayer(true)}
      <div class="wizard-shell">
        <div class="wizard-header">
          <button class="circle-icon-btn" id="wiz-back-btn" title="Back">←</button>
          <div class="wizard-progress-center">
            <div class="wizard-step-icons">
              ${STEP_META.map(
                (s) => `
                  <span class="wizard-step-icon ${s.num === step ? "active" : s.num < step ? "done" : ""}"
                        data-jump="${s.num}" title="Step ${s.num}: ${s.label}">${s.icon}</span>
                `
              ).join("")}
            </div>
            <div class="pink-label" style="font-size:0.8rem;">
              Step ${step} of 6 · ${meta.label}
              <span id="wizard-save-status" class="muted-text" style="font-weight:500;margin-left:6px;">Saved</span>
            </div>
          </div>
          <button class="btn btn-outline btn-sm" id="wiz-to-editor" title="Open Advanced Editor">Editor</button>
        </div>

        <div class="surface-card wizard-card" id="wizard-card-body"></div>
      </div>
    `;

    document.getElementById("wiz-back-btn").addEventListener("click", async () => {
      await flushPendingSave();
      if (step > 1) {
        step -= 1;
        renderFrame();
      } else {
        navigate("/studio");
      }
    });

    document.getElementById("wiz-to-editor").addEventListener("click", async (e) => {
      await withButtonLock(e.currentTarget, "Opening...", async () => {
        await flushPendingSave();
        navigate(`/studio/project/${project.id}`, { project });
      });
    });

    document.querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", async () => {
        await flushPendingSave();
        step = Number(el.dataset.jump);
        renderFrame();
      });
    });

    const card = document.getElementById("wizard-card-body");
    if (step === 1) renderStep1(card);
    else if (step === 2) renderStep2(card);
    else if (step === 3) renderStep3(card);
    else if (step === 4) renderStep4(card);
    else if (step === 5) renderStep5(card);
    else renderStep6(card);
  }

  // ---------------- STEP 1 — THE STAR ----------------
  function renderStep1(card) {
    const cat = project.relationship_category || "friends";
    const relOptions = catalog.relationship_options[cat] || ["Best friend", "Female friend", "Male friend", "Other"];
    const currentLabel = project.relationship_label || relOptions[0];
    const isCustom = !relOptions.includes(currentLabel);

    card.innerHTML = `
      <div style="text-align:center;margin-bottom:22px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">Who are we surprising? 🎀</h2>
        <p class="muted-text" style="margin:8px 0 0;">Something unforgettable is waiting to be shared 💝</p>
      </div>

      <div class="field-group">
        <label class="pink-label">Who's it for?</label>
        <div class="choice-pills-row">
          <button type="button" class="choice-pill ${cat === "friends" ? "selected" : ""}" data-cat="friends">🤝 Friends</button>
          <button type="button" class="choice-pill ${cat === "family" ? "selected" : ""}" data-cat="family">🏡 Family</button>
          <button type="button" class="choice-pill ${cat === "partner" ? "selected" : ""}" data-cat="partner">💞 Partner</button>
        </div>
      </div>

      <div class="field-group">
        <label class="pink-label">Who are they to you?</label>
        <div class="choice-grid-2">
          ${relOptions
            .map(
              (opt) => `
                <button type="button" class="choice-list-btn ${currentLabel === opt ? "selected" : ""}" data-rel="${esc(opt)}">
                  ${esc(opt)}
                </button>`
            )
            .join("")}
        </div>
      </div>

      <div class="field-group">
        <label class="pink-label">Custom relationship label (optional)</label>
        <input class="input-field" id="custom-rel-input" value="${esc(isCustom ? currentLabel : "")}" placeholder="e.g. Childhood bestie, Roommate..." />
      </div>

      <button class="btn btn-primary btn-block" id="step1-next">Next →</button>
    `;

    card.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextCat = btn.dataset.cat;
        const firstOpt = (catalog.relationship_options[nextCat] || ["Best friend"])[0];
        project.relationship_category = nextCat;
        project.relationship_label = firstOpt;
        renderStep1(card);
        await apiRequest(`/api/projects/${project.id}`, {
          method: "PATCH",
          body: { relationship_category: nextCat, relationship_label: firstOpt },
        });
      });
    });

    card.querySelectorAll("[data-rel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        project.relationship_label = btn.dataset.rel;
        renderStep1(card);
        await apiRequest(`/api/projects/${project.id}`, {
          method: "PATCH",
          body: { relationship_label: btn.dataset.rel },
        });
      });
    });

    card.querySelector("#custom-rel-input").addEventListener("input", (e) => {
      const val = e.target.value.trim();
      if (val) {
        project.relationship_label = val;
        scheduleAutosave(() =>
          apiRequest(`/api/projects/${project.id}`, {
            method: "PATCH",
            body: { relationship_label: val },
          })
        );
      }
    });

    card.querySelector("#step1-next").addEventListener("click", () => {
      step = 2;
      renderFrame();
    });
  }

  // ---------------- STEP 2 — ABOUT THEM ----------------
  function renderStep2(card) {
    card.innerHTML = `
      <div style="text-align:center;margin-bottom:22px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">What do you call them? 💬</h2>
        <p class="muted-text" style="margin:8px 0 0;">A couple of details and we're set.</p>
      </div>

      <form id="step2-form">
        <div class="field-group">
          <label class="pink-label">Birthday person's name *</label>
          <input class="input-field" name="recipient_name" required value="${esc(project.recipient_name)}" placeholder="e.g. Aanya" />
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Nickname</label>
            <input class="input-field" name="recipient_nickname" value="${esc(project.recipient_nickname)}" placeholder="e.g. Yaar, Bestie" />
          </div>
          <div class="field-group">
            <label class="pink-label">Custom greeting name</label>
            <input class="input-field" name="greeting_name" value="${esc(project.greeting_name)}" placeholder="Shown in Happy Birthday!" />
          </div>
        </div>
        <div class="field-group">
          <label class="pink-label">Your name *</label>
          <input class="input-field" name="creator_name" required value="${esc(project.creator_name)}" placeholder="e.g. Vihaan" />
        </div>
        <div class="choice-grid-2">
          <div class="field-group">
            <label class="pink-label">Birthday date</label>
            <input class="input-field" name="birthday_date" value="${esc(project.birthday_date)}" placeholder="e.g. 28 September" />
          </div>
          <div class="field-group">
            <label class="pink-label">Turning age (optional)</label>
            <input class="input-field" type="number" min="1" max="130" name="age" value="${project.age ?? ""}" placeholder="e.g. 25" />
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Start the surprise ✨</button>
      </form>
    `;

    const form = card.querySelector("#step2-form");
    const collect = () => {
      const fd = new FormData(form);
      const ageRaw = String(fd.get("age") || "").trim();
      return {
        recipient_name: String(fd.get("recipient_name") || "").trim(),
        recipient_nickname: String(fd.get("recipient_nickname") || "").trim(),
        greeting_name: String(fd.get("greeting_name") || "").trim(),
        creator_name: String(fd.get("creator_name") || "").trim(),
        birthday_date: String(fd.get("birthday_date") || "").trim(),
        age: ageRaw ? Number(ageRaw) : null,
        clear_age: !ageRaw,
      };
    };

    form.addEventListener("input", () => {
      const payload = collect();
      Object.assign(project, payload);
      scheduleAutosave(async () => {
        const res = await apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body: payload });
        project = res.project;
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = collect();
      if (!payload.recipient_name || !payload.creator_name) {
        showToast("Please fill in both their name and your name.", "error");
        return;
      }
      const submitBtn = form.querySelector('button[type="submit"]');
      await withButtonLock(submitBtn, "Saving...", async () => {
        clearTimeout(saveTimer);
        pendingSaveFn = null;
        const mySeq = ++saveSeq;
        try {
          const res = await apiRequest(`/api/projects/${project.id}`, { method: "PATCH", body: payload });
          if (mySeq === saveSeq) project = res.project;
          step = 3;
          renderFrame();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  // ---------------- STEP 3 — THE CAKE (MAX 2 PER PROJECT) ----------------
  function renderStep3(card) {
    const cakes = project.cakes_config?.cakes || [];
    const selectedCakes = cakes.filter((c) => c.is_selected);

    card.innerHTML = `
      <div style="text-align:center;margin-bottom:18px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">Choose 1 or 2 cakes 🎂</h2>
        <p class="muted-text" style="margin:6px 0 0;">Only the cake(s) you pick here will appear on their birthday page.</p>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#FFF7FA;padding:12px 14px;border-radius:16px;margin-bottom:16px;flex-wrap:wrap;">
        <span class="ribbon-pill" style="font-size:0.82rem;">${selectedCakes.length} / 2 Selected</span>
        <span class="muted-text" style="font-size:0.85rem;">
          ${
            selectedCakes.length === 2
              ? `Recipient chooses between ${esc(selectedCakes[0].name)} &amp; ${esc(selectedCakes[1].name)}`
              : `Auto-builds ${esc(selectedCakes[0]?.name || "selected cake")} directly (pick 1 more to offer 2 choices)`
          }
        </span>
      </div>

      <div class="cake-grid" id="wiz-cake-grid">
        ${cakes
          .map((c) => {
            const selIdx = selectedCakes.findIndex((s) => s.cake_key === c.cake_key);
            return `
              <button type="button" class="cake-select-card ${c.is_selected ? "selected" : ""}" data-cake="${esc(c.cake_key)}" style="position:relative;">
                ${selIdx >= 0 ? `<span class="ribbon-pill" style="position:absolute;top:10px;right:10px;font-size:0.72rem;padding:3px 9px;">✓ #${selIdx + 1}</span>` : ""}
                ${renderCakeVisual(c, { size: 118, showCandles: true, candlesLit: true })}
                <strong style="font-size:0.96rem;color:var(--heading);">${esc(c.name)}</strong>
                <span class="muted-text" style="font-size:0.78rem;line-height:1.35;">${esc(c.description)}</span>
              </button>`;
          })
          .join("")}
      </div>

      <div style="margin-top:16px;padding:14px;border-radius:18px;border:1.5px dashed rgba(236,35,128,0.28);background:#FFF9FB;">
        <div class="pink-label" style="margin-bottom:8px;">Or upload a custom cake design</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input class="input-field" id="custom-cake-name" placeholder="Custom cake name" style="flex:1;min-width:140px;padding:9px 12px;" />
          <label class="btn btn-soft btn-sm" style="cursor:pointer;">
            Upload Image
            <input type="file" id="custom-cake-file" accept=".jpg,.jpeg,.png,.webp" hidden />
          </label>
        </div>
      </div>

      <button class="btn btn-primary btn-block" style="margin-top:18px;" id="step3-next">Continue →</button>
    `;

    card.querySelectorAll("[data-cake]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const next = computeNextCakeSelection(cakes, btn.dataset.cake);
        if (next.error) {
          showToast(next.error, "error");
          return;
        }
        const res = await apiRequest(`/api/projects/${project.id}/cakes`, {
          method: "PUT",
          body: {
            allow_recipient_choice: next.keys.length > 1,
            selected_cake_keys: next.keys,
          },
        });
        project = res.project;
        renderStep3(card);
      });
    });

    card.querySelector("#custom-cake-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", card.querySelector("#custom-cake-name").value.trim() || "Custom Birthday Cake");
      fd.append("description", "Custom uploaded cake design.");
      try {
        const res = await apiRequest(`/api/projects/${project.id}/cakes/upload`, {
          method: "POST",
          body: fd,
        });
        project = res.project;
        showToast("Custom cake uploaded and selected!", "success");
        renderStep3(card);
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    card.querySelector("#step3-next").addEventListener("click", () => {
      step = 4;
      renderFrame();
    });
  }

  // ---------------- STEP 4 — BALLOON WISHES ----------------
  function renderStep4(card) {
    const balloons = project.balloons || [];
    const nameLabel = project.greeting_name || project.recipient_nickname || project.recipient_name || "them";
    const ideas = catalog.balloon_suggestions[ideaLang] || [];

    card.innerHTML = `
      <div style="text-align:center;margin-bottom:18px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">Add little wishes to the balloons. 🎈</h2>
        <p class="muted-text" style="margin:6px 0 0;">
          All ${balloons.length} are ready — ${esc(nameLabel)} gets to pop every one 🎈
        </p>
      </div>

      <div id="balloon-list" style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
        ${balloons
          .map(
            (b, idx) => `
              <div style="display:flex;align-items:center;gap:8px;background:#FFF9FB;border:1.5px solid rgba(36,20,33,0.08);border-radius:16px;padding:10px 12px;">
                <input type="color" value="${esc(b.color)}" data-bidx="${idx}" data-bfield="color"
                       style="width:30px;height:30px;border:none;background:none;cursor:pointer;padding:0;" title="Balloon color" />
                <input class="input-field" value="${esc(b.emoji)}" data-bidx="${idx}" data-bfield="emoji"
                       style="width:46px;padding:6px;text-align:center;" title="Emoji" />
                <input class="input-field" value="${esc(b.message)}" data-bidx="${idx}" data-bfield="message"
                       placeholder="Write a wish..." style="flex:1;padding:9px 12px;" />
                <button type="button" class="btn btn-ghost btn-sm" data-bmove="${idx}:-1" title="Move up">↑</button>
                <button type="button" class="btn btn-ghost btn-sm" data-bmove="${idx}:1" title="Move down">↓</button>
                <button type="button" class="btn btn-ghost btn-sm" data-bdel="${idx}" title="Remove">✕</button>
              </div>`
          )
          .join("")}
      </div>

      <button type="button" class="btn btn-soft btn-sm btn-block" id="add-balloon-btn" style="margin-bottom:18px;">
        + Add Another Balloon
      </button>

      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;">
        <span class="muted-text" style="font-size:0.75rem;font-weight:700;letter-spacing:0.06em;">NEED AN IDEA? TAP TO USE ONE</span>
        <div class="segmented-toggle">
          <button type="button" class="${ideaLang === "english" ? "active" : ""}" data-blang="english">English</button>
          <button type="button" class="${ideaLang === "hinglish" ? "active" : ""}" data-blang="hinglish">Hinglish</button>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;max-height:210px;overflow-y:auto;margin-bottom:18px;">
        ${ideas
          .map(
            (idea) => `
              <button type="button" class="idea-card" data-bidea="${esc(idea)}">
                <span class="idea-plus">+</span>
                <span style="font-size:0.9rem;color:var(--heading);">${esc(idea)}</span>
              </button>`
          )
          .join("")}
      </div>

      <button class="btn btn-primary btn-block" id="step4-next">Continue →</button>
    `;

    const syncBalloons = (immediate = false) => {
      const payload = {
        balloons: project.balloons.filter((b) => b.message.trim().length > 0),
      };
      if (immediate) {
        return apiRequest(`/api/projects/${project.id}/balloons`, { method: "PUT", body: payload }).then((r) => {
          project = r.project;
        });
      }
      scheduleAutosave(async () => {
        const r = await apiRequest(`/api/projects/${project.id}/balloons`, { method: "PUT", body: payload });
        project = r.project;
      });
    };

    card.querySelectorAll("[data-bfield]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.bidx);
        project.balloons[idx][inp.dataset.bfield] = inp.value;
        syncBalloons(false);
      });
    });

    card.querySelectorAll("[data-bmove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [iStr, dirStr] = btn.dataset.bmove.split(":");
        const i = Number(iStr);
        const j = i + Number(dirStr);
        if (j < 0 || j >= project.balloons.length) return;
        [project.balloons[i], project.balloons[j]] = [project.balloons[j], project.balloons[i]];
        await syncBalloons(true);
        renderStep4(card);
      });
    });

    card.querySelectorAll("[data-bdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.bdel);
        project.balloons.splice(idx, 1);
        await syncBalloons(true);
        renderStep4(card);
      });
    });

    card.querySelector("#add-balloon-btn").addEventListener("click", async () => {
      const color = BALLOON_COLORS[project.balloons.length % BALLOON_COLORS.length];
      project.balloons.push({ color, emoji: "🎈", message: "Wishing you endless smiles today!" });
      await syncBalloons(true);
      renderStep4(card);
    });

    card.querySelectorAll("[data-blang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ideaLang = btn.dataset.blang;
        renderStep4(card);
      });
    });

    card.querySelectorAll("[data-bidea]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const color = BALLOON_COLORS[project.balloons.length % BALLOON_COLORS.length];
        project.balloons.push({ color, emoji: "✨", message: btn.dataset.bidea });
        await syncBalloons(true);
        renderStep4(card);
      });
    });

    card.querySelector("#step4-next").addEventListener("click", async (e) => {
      await withButtonLock(e.currentTarget, "Saving wishes...", async () => {
        clearTimeout(saveTimer);
        pendingSaveFn = null;
        await syncBalloons(true);
        step = 5;
        renderFrame();
      });
    });
  }

  // ---------------- STEP 5 — MEMORIES (50+ Photos Supported!) ----------------
  function renderStep5(card) {
    const photos = project.photos || [];
    const nameLabel = project.greeting_name || project.recipient_nickname || project.recipient_name || "them";

    card.innerHTML = `
      <div style="text-align:center;margin-bottom:18px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">Upload photos to add magic 📸</h2>
        <p class="muted-text" style="margin:6px 0 0;">
          Share beautiful memories of ${esc(nameLabel)} and add a tiny note beneath each one. (Supports 50+ photos!)
        </p>
      </div>

      <div class="dropzone-box" id="wiz-dropzone">
        <div style="font-size:2rem;margin-bottom:6px;">🖼️</div>
        <div style="font-weight:700;color:var(--heading);">Add photos (${photos.length} uploaded)</div>
        <div class="muted-text" style="font-size:0.83rem;margin-top:4px;">Drag & drop or tap · JPG, JPEG, PNG or WebP · No 5-photo limit</div>
        <input type="file" id="wiz-photo-input" multiple accept=".jpg,.jpeg,.png,.webp" hidden />
      </div>

      <div id="wiz-photo-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:12px;margin:16px 0;">
        ${photos
          .map(
            (p, idx) => `
              <div style="background:#FFFDFC;border:1px solid rgba(36,20,33,0.08);border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:8px;">
                <img src="${esc(p.thumbnail_url || p.public_url)}" alt="Memory ${idx + 1}" style="width:100%;height:auto;border-radius:10px;" />
                <input class="input-field" value="${esc(p.caption)}" data-pcap="${esc(p.id)}" placeholder="Add tiny note..." style="padding:8px 10px;font-size:0.84rem;" />
                <div style="display:flex;justify-content:space-between;gap:6px;">
                  <button type="button" class="btn btn-ghost btn-sm" data-pmove="${idx}:-1">←</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-pmove="${idx}:1">→</button>
                  <button type="button" class="btn btn-danger btn-sm" data-pdel="${esc(p.id)}">✕</button>
                </div>
              </div>`
          )
          .join("")}
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-soft" style="flex:1;" id="step5-later">Do this later</button>
        <button type="button" class="btn btn-primary" style="flex:2;" id="step5-next">Continue →</button>
      </div>
    `;

    const dz = card.querySelector("#wiz-dropzone");
    const inp = card.querySelector("#wiz-photo-input");
    let uploadingPhotos = false;

    async function handleFiles(fileList) {
      if (!fileList?.length || uploadingPhotos) return;
      uploadingPhotos = true;
      inp.disabled = true;
      const origDzHtml = dz.innerHTML;
      dz.style.opacity = "0.72";
      dz.innerHTML = `<div style="font-size:1.7rem;margin-bottom:6px;">⏳</div><div style="font-weight:700;">Uploading ${fileList.length} photo(s)...</div><div class="muted-text" style="font-size:0.82rem;margin-top:4px;">Generating thumbnails and saving to cloud storage</div>`;
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append("files", f));
      setSaveStatus("Uploading...");
      try {
        const upRes = await apiRequest(`/api/projects/${project.id}/photos`, { method: "POST", body: fd });
        project.photos = [...(project.photos || []), ...(upRes.photos || [])];
        setSaveStatus("Autosaved ✓");
        showToast(`${fileList.length} photo(s) uploaded!`, "success");
        renderStep5(card);
      } catch (err) {
        uploadingPhotos = false;
        inp.disabled = false;
        dz.style.opacity = "";
        dz.innerHTML = origDzHtml;
        setSaveStatus("Upload failed");
        showToast(err.message, "error");
      }
    }

    dz.addEventListener("click", () => inp.click());
    inp.addEventListener("change", (e) => handleFiles(e.target.files));
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("drag-over");
    });
    dz.addEventListener("dragleave", () => dz.classList.remove("drag-over"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("drag-over");
      handleFiles(e.dataTransfer.files);
    });

    card.querySelectorAll("[data-pcap]").forEach((el) => {
      el.addEventListener("input", () => {
        const pid = el.dataset.pcap;
        const found = project.photos.find((x) => x.id === pid);
        if (found) found.caption = el.value;
        scheduleAutosave(() =>
          apiRequest(`/api/projects/${project.id}/photos/${pid}`, {
            method: "PATCH",
            body: { caption: el.value },
          })
        );
      });
    });

    card.querySelectorAll("[data-pmove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [iStr, dStr] = btn.dataset.pmove.split(":");
        const i = Number(iStr);
        const j = i + Number(dStr);
        if (j < 0 || j >= project.photos.length) return;
        [project.photos[i], project.photos[j]] = [project.photos[j], project.photos[i]];
        await apiRequest(`/api/projects/${project.id}/photos/reorder`, {
          method: "PUT",
          body: { ordered_ids: project.photos.map((x) => x.id) },
        });
        renderStep5(card);
      });
    });

    card.querySelectorAll("[data-pdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.dataset.pdel;
        await apiRequest(`/api/projects/${project.id}/photos/${pid}`, { method: "DELETE" });
        project.photos = project.photos.filter((x) => x.id !== pid);
        renderStep5(card);
      });
    });

    const goNext = () => {
      step = 6;
      renderFrame();
    };
    card.querySelector("#step5-later").addEventListener("click", goNext);
    card.querySelector("#step5-next").addEventListener("click", goNext);
  }

  // ---------------- STEP 6 — THE LETTER ----------------
  function renderStep6(card) {
    const ltr = project.letter || {};
    const suggestions = catalog.letter_suggestions[ideaLang] || [];

    card.innerHTML = `
      <div style="text-align:center;margin-bottom:18px;">
        <h2 class="serif-heading" style="font-size:1.85rem;">End with your birthday letter 💌</h2>
        <p class="muted-text" style="margin:6px 0 0;">The part that turns a sweet surprise into a lasting memory.</p>
      </div>

      <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
        <button type="button" class="btn btn-outline btn-sm" id="toggle-letter-preview">
          ${letterPreviewOpen ? "Back to Editor" : "Preview Letter 📄"}
        </button>
      </div>

      ${
        letterPreviewOpen
          ? `<div class="letter-paper" style="margin-bottom:18px;">
               <div class="pink-label" style="margin-bottom:6px;">${esc(ltr.heading || "A Little Letter For You")}</div>
               ${ltr.letter_date ? `<div class="muted-text" style="font-size:0.82rem;margin-bottom:10px;">${esc(ltr.letter_date)}</div>` : ""}
               <div class="letter-handwriting">${esc(ltr.opening_line || "")}\n\n${esc(ltr.body || "(Write your letter to preview it here...)")}\n\n${esc(ltr.closing_line || "")}\n${esc(ltr.signature || "")}</div>
             </div>`
          : `<form id="step6-form">
               <div class="choice-grid-2">
                 <div class="field-group">
                   <label class="pink-label">Letter heading</label>
                   <input class="input-field" name="heading" value="${esc(ltr.heading || "A Little Letter For You")}" />
                 </div>
                 <div class="field-group">
                   <label class="pink-label">Optional date</label>
                   <input class="input-field" name="letter_date" value="${esc(ltr.letter_date || "")}" placeholder="e.g. Dec 7, 2026" />
                 </div>
               </div>

               <div class="field-group">
                 <label class="pink-label">Opening line</label>
                 <input class="input-field" name="opening_line" value="${esc(ltr.opening_line || "")}" placeholder="e.g. Dear Bestie," />
               </div>

               <div class="field-group">
                 <label class="pink-label">Main letter (multiple paragraphs supported)</label>
                 <textarea class="textarea-field" name="body" id="wiz-letter-body" rows="6" placeholder="Write from the heart...">${esc(ltr.body || "")}</textarea>
                 <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;" class="muted-text">
                   <span>Typing speed:
                     <select name="typing_speed" style="border:none;background:transparent;font-weight:700;color:var(--primary);cursor:pointer;">
                       <option value="slow" ${ltr.typing_speed === "slow" ? "selected" : ""}>Slow & emotional</option>
                       <option value="natural" ${!ltr.typing_speed || ltr.typing_speed === "natural" ? "selected" : ""}>Natural</option>
                       <option value="fast" ${ltr.typing_speed === "fast" ? "selected" : ""}>Fast</option>
                     </select>
                   </span>
                   <span id="letter-char-count">${(ltr.body || "").length} chars</span>
                 </div>
               </div>

               <div class="choice-grid-2">
                 <div class="field-group">
                   <label class="pink-label">Closing line</label>
                   <input class="input-field" name="closing_line" value="${esc(ltr.closing_line || "")}" placeholder="Always cheering for you," />
                 </div>
                 <div class="field-group">
                   <label class="pink-label">Signature</label>
                   <input class="input-field" name="signature" value="${esc(ltr.signature || project.creator_name || "")}" />
                 </div>
               </div>
             </form>

             <div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 10px;gap:8px;">
               <span class="muted-text" style="font-size:0.75rem;font-weight:700;letter-spacing:0.06em;">NEED AN IDEA? TAP TO INSERT</span>
               <div class="segmented-toggle">
                 <button type="button" class="${ideaLang === "english" ? "active" : ""}" data-llang="english">English</button>
                 <button type="button" class="${ideaLang === "hinglish" ? "active" : ""}" data-llang="hinglish">Hinglish</button>
               </div>
             </div>

             <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
               ${suggestions
                 .map(
                   (txt, idx) => `
                     <button type="button" class="idea-card" data-lidea="${idx}">
                       <span class="idea-plus">+</span>
                       <span style="font-size:0.85rem;line-height:1.4;color:var(--heading);">${esc(txt)}</span>
                     </button>`
                 )
                 .join("")}
             </div>`
      }

      <button type="button" class="btn btn-primary btn-block" id="bring-to-life-btn">Bring it all to life ✨</button>
    `;

    card.querySelector("#toggle-letter-preview").addEventListener("click", () => {
      letterPreviewOpen = !letterPreviewOpen;
      renderStep6(card);
    });

    const form = card.querySelector("#step6-form");
    const readLetter = () => {
      if (!form) return project.letter;
      const fd = new FormData(form);
      return {
        heading: String(fd.get("heading") || "A Little Letter For You"),
        letter_date: String(fd.get("letter_date") || ""),
        opening_line: String(fd.get("opening_line") || ""),
        body: String(fd.get("body") || ""),
        closing_line: String(fd.get("closing_line") || ""),
        signature: String(fd.get("signature") || ""),
        typing_speed: String(fd.get("typing_speed") || "natural"),
      };
    };

    if (form) {
      form.addEventListener("input", () => {
        project.letter = readLetter();
        const cnt = card.querySelector("#letter-char-count");
        if (cnt) cnt.textContent = `${project.letter.body.length} chars`;
        scheduleAutosave(() =>
          apiRequest(`/api/projects/${project.id}/letter`, { method: "PUT", body: project.letter })
        );
      });
    }

    card.querySelectorAll("[data-llang]").forEach((b) => {
      b.addEventListener("click", () => {
        ideaLang = b.dataset.llang;
        renderStep6(card);
      });
    });

    card.querySelectorAll("[data-lidea]").forEach((b) => {
      b.addEventListener("click", () => {
        const idx = Number(b.dataset.lidea);
        const text = suggestions[idx];
        const bodyEl = card.querySelector("#wiz-letter-body");
        if (!bodyEl) return;
        const current = bodyEl.value.trim();
        if (current && !window.confirm("Append this suggestion to your letter? (Click Cancel to keep as-is)")) {
          return;
        }
        bodyEl.value = current ? `${current}\n\n${text}` : text;
        project.letter = readLetter();
        scheduleAutosave(() =>
          apiRequest(`/api/projects/${project.id}/letter`, { method: "PUT", body: project.letter })
        );
        const cnt = card.querySelector("#letter-char-count");
        if (cnt) cnt.textContent = `${bodyEl.value.length} chars`;
      });
    });

    card.querySelector("#bring-to-life-btn").addEventListener("click", async (e) => {
      await withButtonLock(e.currentTarget, "Opening Editor...", async () => {
        clearTimeout(saveTimer);
        pendingSaveFn = null;
        project.letter = readLetter();
        const mySeq = ++saveSeq;
        const res = await apiRequest(`/api/projects/${project.id}/letter`, { method: "PUT", body: project.letter });
        if (res?.project && mySeq === saveSeq) project = res.project;
        showToast("Draft saved! Opening Advanced Editor ✨", "success");
        navigate(`/studio/project/${project.id}`, { project });
      });
    });
  }

  renderFrame();
}
