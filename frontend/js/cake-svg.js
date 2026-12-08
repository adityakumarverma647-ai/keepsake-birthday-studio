import { esc } from "./api.js";

const CAKE_PALETTES = {
  "chocolate-eclipse": {
    top: "#5A3322",
    topHighlight: "#7D4C36",
    sideLight: "#9C694B",
    sideDark: "#4B2A1C",
    filling: "#E8C39E",
    dripTop: "#3A1E13",
    dripBot: "#24110A",
    cream: "#FFF1E6",
    sprinkles: ["#EBCB75", "#EC2380", "#FFFFFF", "#F59E0B"],
  },
  "strawberry-bloom": {
    top: "#FF9EC7",
    topHighlight: "#FFD0E4",
    sideLight: "#FFE3EE",
    sideDark: "#F49EC1",
    filling: "#EC2380",
    dripTop: "#EC2380",
    dripBot: "#C81467",
    cream: "#FFFFFF",
    sprinkles: ["#FFFFFF", "#FDE68A", "#EC2380", "#A78BFA"],
  },
  "vanilla-pearl": {
    top: "#FFF8EC",
    topHighlight: "#FFFFFF",
    sideLight: "#FFFBF4",
    sideDark: "#EAD8C0",
    filling: "#EBCB75",
    dripTop: "#F6DF9F",
    dripBot: "#D9B258",
    cream: "#FFFFFF",
    sprinkles: ["#EBCB75", "#F472B6", "#FFFFFF", "#93C5FD"],
  },
  "red-velvet": {
    top: "#B9243E",
    topHighlight: "#E0435E",
    sideLight: "#C72B47",
    sideDark: "#7B1225",
    filling: "#FFFDF9",
    dripTop: "#FFF7F0",
    dripBot: "#EADCD0",
    cream: "#FFFFFF",
    sprinkles: ["#EBCB75", "#9E1B32", "#FFFFFF"],
  },
  "rainbow-cake": {
    top: "#FDE68A",
    topHighlight: "#FEF9C3",
    sideLight: "#FBCFE8",
    sideDark: "#C4B5FD",
    filling: "#34D399",
    dripTop: "#A78BFA",
    dripBot: "#EC2380",
    cream: "#FFFFFF",
    sprinkles: ["#EC2380", "#38BDF8", "#34D399", "#FBBF24"],
  },
  "floral-cake": {
    top: "#FBCFE8",
    topHighlight: "#FFF1F2",
    sideLight: "#FCE7F3",
    sideDark: "#DDD6FE",
    filling: "#F472B6",
    dripTop: "#C084FC",
    dripBot: "#9333EA",
    cream: "#FFFDF9",
    sprinkles: ["#F472B6", "#C084FC", "#FDE68A", "#6EE7B7"],
  },
  "minimal-pastel": {
    top: "#FCE7F3",
    topHighlight: "#FFFFFF",
    sideLight: "#FFF5F7",
    sideDark: "#F5C6D8",
    filling: "#F472B6",
    dripTop: "#FFFFFF",
    dripBot: "#F9A8D4",
    cream: "#FFFFFF",
    sprinkles: ["#EC2380", "#EBCB75", "#FFFFFF"],
  },
  "cartoon-cake": {
    top: "#FEF08A",
    topHighlight: "#FEF9C3",
    sideLight: "#BAE6FD",
    sideDark: "#7DD3FC",
    filling: "#EC2380",
    dripTop: "#EC2380",
    dripBot: "#BE185D",
    cream: "#FFFFFF",
    sprinkles: ["#EC2380", "#FBBF24", "#34D399", "#241421"],
    outline: "#241421",
  },
};

function getCutPositions(maxCuts) {
  const total = Math.max(1, Math.min(6, Number(maxCuts) || 2));
  if (total === 1) return [160];
  if (total === 2) return [128, 192];
  const start = 94;
  const end = 226;
  return Array.from({ length: total }, (_, i) => Math.round(start + ((end - start) * i) / (total - 1)));
}

function renderCustomImageCake(cake, { size, candlesLit, cutStage, requiredCuts = 2, showCandles }) {
  const cutXs = getCutPositions(requiredCuts).slice(0, Math.min(cutStage, requiredCuts));
  const bounds = [0, ...cutXs.map((x) => (x / 320) * 100), 100];
  const segments = bounds.length - 1;
  const mid = (segments - 1) / 2;

  return `
    <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;">
      ${
        showCandles
          ? `<div style="display:flex;gap:14px;margin-bottom:-6px;z-index:3;">
              ${[0, 1, 2]
                .map(
                  () => `
                  <div style="display:flex;flex-direction:column;align-items:center;">
                    ${
                      candlesLit
                        ? `<span style="font-size:1.25rem;animation:flickerFlame 0.6s ease-in-out infinite;">🔥</span>`
                        : `<span style="font-size:1rem;opacity:0.45;">💨</span>`
                    }
                    <div style="width:8px;height:22px;border-radius:4px;background:linear-gradient(#FF7EB6,#EC2380);"></div>
                  </div>`
                )
                .join("")}
            </div>`
          : ""
      }
      <div style="position:relative;width:${size}px;max-width:100%;aspect-ratio:1/1;overflow:visible;">
        ${Array.from({ length: segments }, (_, s) => {
          const x1 = bounds[s];
          const x2 = bounds[s + 1];
          const dx = cutStage > 0 ? (s - mid) * 9 : 0;
          const dy = cutStage >= 2 && s > 0 && s < segments - 1 ? 5 : 0;
          return `
            <img src="${esc(cake.custom_image_url)}" alt="${esc(cake.name)}" draggable="false"
                 style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:20px;
                        clip-path:polygon(${x1}% 0%, ${x2}% 0%, ${x2}% 100%, ${x1}% 100%);
                        transform:translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px);
                        transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);
                        box-shadow:0 14px 28px rgba(36,20,33,0.16);" />
          `;
        }).join("")}
      </div>
    </div>
  `;
}

/**
 * Renders a realistic dimensional 3D-styled multi-layer birthday cake with
 * frosting drips, sprinkles, animated candles, and actual vertical slice
 * separation revealing inner cake layers, buttercream bands, and crumbs.
 */
export function renderCakeVisual(cake, options = {}) {
  const {
    size = 280,
    candlesLit = true,
    isCut = false,
    cutStage = isCut ? 2 : 0,
    requiredCuts = 2,
    showCandles = true,
  } = options;

  const cutsDone = Math.max(0, Number(cutStage) || 0);
  const maxCuts = Math.max(1, Math.min(6, Number(requiredCuts) || Math.max(2, cutsDone)));

  if (cake?.custom_image_url) {
    return renderCustomImageCake(cake, { size, candlesLit, cutStage: cutsDone, requiredCuts: maxCuts, showCandles });
  }

  const p = CAKE_PALETTES[cake?.style_preset || cake?.cake_key] || CAKE_PALETTES["chocolate-eclipse"];
  const uid = (cake?.cake_key || "cake").replace(/[^a-z0-9]/gi, "") + Math.floor(Math.random() * 10000);
  const stroke = p.outline || "rgba(36,20,33,0.12)";
  const strokeW = p.outline ? "2.2" : "1";

  const fullCakeBody = `
    <!-- Pedestal Shadow & Ceramic Plate -->
    <ellipse cx="160" cy="244" rx="134" ry="22" fill="rgba(36,20,33,0.12)" />
    <ellipse cx="160" cy="236" rx="126" ry="20" fill="url(#plateGrad-${uid})" stroke="rgba(236,35,128,0.12)" stroke-width="1.5" />
    <ellipse cx="160" cy="232" rx="108" ry="15" fill="#FFFFFF" opacity="0.85" />

    <!-- Bottom Cylindrical Cake Tier (3D gradient + sponge filling band + drips) -->
    <path d="M54,152 L54,218 A106,24 0 0,0 266,218 L266,152 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
    <path d="M54,184 A106,24 0 0,0 266,184 L266,193 A106,24 0 0,1 54,193 Z" fill="${p.filling}" opacity="0.9" />
    <path d="M54,152 A106,24 0 0,0 266,152 L266,170 Q252,196 240,172 Q226,202 212,174 Q196,210 180,174 Q162,198 148,175 Q132,208 116,174 Q98,198 84,172 Q68,196 54,170 Z"
          fill="url(#dripGrad-${uid})" />
    <ellipse cx="160" cy="152" rx="106" ry="24" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" />

    <!-- Upper 3D Cake Tier -->
    <path d="M84,96 L84,148 A76,18 0 0,0 236,148 L236,96 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
    <path d="M84,122 A76,18 0 0,0 236,122 L236,129 A76,18 0 0,1 84,129 Z" fill="${p.filling}" opacity="0.9" />
    <path d="M84,96 A76,18 0 0,0 236,96 L236,112 Q223,134 212,114 Q198,140 184,116 Q168,138 156,116 Q142,140 128,116 Q112,134 98,112 Q90,128 84,112 Z"
          fill="url(#dripGrad-${uid})" />
    <ellipse cx="160" cy="96" rx="76" ry="18" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />

    <!-- Piped Cream Swirls along Top Rim -->
    ${[102, 124, 148, 172, 196, 218]
      .map(
        (cx, i) => `
        <circle cx="${cx}" cy="${i === 0 || i === 5 ? 98 : 104}" r="6.5" fill="${p.cream}" />
        <circle cx="${cx - 1.5}" cy="${(i === 0 || i === 5 ? 98 : 104) - 1.5}" r="2.2" fill="rgba(255,255,255,0.9)" />`
      )
      .join("")}

    <!-- Colorful Sprinkles -->
    <rect x="115" y="130" width="8" height="3" rx="1.5" transform="rotate(25 115 130)" fill="${p.sprinkles[0]}" />
    <rect x="195" y="133" width="8" height="3" rx="1.5" transform="rotate(-22 195 133)" fill="${p.sprinkles[1]}" />
    <rect x="155" y="199" width="9" height="3.2" rx="1.6" transform="rotate(18 155 199)" fill="${p.sprinkles[2 % p.sprinkles.length]}" />
    <rect x="95" y="200" width="8" height="3" rx="1.5" transform="rotate(-30 95 200)" fill="${p.sprinkles[0]}" />
    <rect x="216" y="198" width="8" height="3" rx="1.5" transform="rotate(28 216 198)" fill="${p.sprinkles[1]}" />
    <circle cx="142" cy="90" r="2.8" fill="${p.sprinkles[0]}" />
    <circle cx="179" cy="89" r="2.8" fill="${p.sprinkles[1]}" />
  `;

  const candlesMarkup = showCandles
    ? [124, 160, 196]
        .map(
          (cx, idx) => `
          <g>
            <rect x="${cx - 4.5}" y="52" width="9" height="36" rx="4.5" fill="url(#candleGrad-${uid}-${idx})" />
            <rect x="${cx - 4.5}" y="62" width="9" height="4" fill="rgba(255,255,255,0.5)" />
            <rect x="${cx - 4.5}" y="74" width="9" height="4" fill="rgba(255,255,255,0.5)" />
            <line x1="${cx}" y1="47" x2="${cx}" y2="52" stroke="#241421" stroke-width="1.8" />
            ${
              candlesLit
                ? `<g style="transform-origin:${cx}px 44px;animation:flickerFlame 0.55s ease-in-out infinite;animation-delay:${idx * 0.14}s;">
                     <ellipse cx="${cx}" cy="36" rx="9" ry="12" fill="rgba(251,191,36,0.28)" />
                     <path d="M${cx} 22 C${cx + 8} 32 ${cx + 6} 44 ${cx} 45 C${cx - 6} 44 ${cx - 8} 32 ${cx} 22 Z" fill="#F59E0B" />
                     <path d="M${cx} 30 C${cx + 4} 36 ${cx + 3} 43 ${cx} 44 C${cx - 3} 43 ${cx - 4} 36 ${cx} 30 Z" fill="#FEF08A" />
                   </g>`
                : `<path d="M${cx} 44 Q${cx - 5} 34 ${cx + 3} 25" stroke="rgba(137,129,138,0.55)" stroke-width="2" stroke-linecap="round" fill="none" />`
            }
          </g>`
        )
        .join("")
    : "";

  const activeCutXs = getCutPositions(maxCuts).slice(0, Math.min(cutsDone, maxCuts));
  const sliceBounds = [0, ...activeCutXs, 320];
  const segments = sliceBounds.length - 1;
  const midIdx = (segments - 1) / 2;

  const clipDefs = Array.from({ length: segments }, (_, s) => {
    const x1 = sliceBounds[s];
    const x2 = sliceBounds[s + 1];
    return `<clipPath id="clip-seg-${s}-${uid}"><rect x="${x1}" y="0" width="${x2 - x1}" height="280" /></clipPath>`;
  }).join("");

  const defsMarkup = `
    <defs>
      <radialGradient id="topGrad-${uid}" cx="40%" cy="35%" r="70%">
        <stop offset="0%" stop-color="${p.topHighlight}" />
        <stop offset="100%" stop-color="${p.top}" />
      </radialGradient>
      <linearGradient id="sideGrad-${uid}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${p.sideDark}" />
        <stop offset="35%" stop-color="${p.sideLight}" />
        <stop offset="72%" stop-color="${p.sideLight}" />
        <stop offset="100%" stop-color="${p.sideDark}" />
      </linearGradient>
      <linearGradient id="dripGrad-${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${p.dripTop}" />
        <stop offset="100%" stop-color="${p.dripBot}" />
      </linearGradient>
      <linearGradient id="plateGrad-${uid}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#EAD8E4" />
        <stop offset="50%" stop-color="#FFFFFF" />
        <stop offset="100%" stop-color="#EAD8E4" />
      </linearGradient>
      <linearGradient id="candleGrad-${uid}-0" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FF7EB6" />
        <stop offset="100%" stop-color="#EC2380" />
      </linearGradient>
      <linearGradient id="candleGrad-${uid}-1" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FDE68A" />
        <stop offset="100%" stop-color="#F59E0B" />
      </linearGradient>
      <linearGradient id="candleGrad-${uid}-2" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#C4B5FD" />
        <stop offset="100%" stop-color="#8B5CF6" />
      </linearGradient>
      ${clipDefs}
    </defs>
  `;

  // Exposed inner cake layers, frosting ribbons, cut crevice shadow, and crumbs for every active slice
  const renderCutGapDecorations = () => {
    if (!activeCutXs.length) return "";
    return activeCutXs
      .map((xCut, ci) => {
        const leftShift = (ci - midIdx) * 8.5;
        const rightShift = (ci + 1 - midIdx) * 8.5;
        const leftDx = leftShift.toFixed(1);
        const rightDx = rightShift.toFixed(1);
        const crumbX = (xCut + (leftShift + rightShift) / 2).toFixed(1);
        return `
          <g style="animation:popReveal 0.35s ease;">
            <!-- Left Slice Cut Interior Face (sponge + filling layers) -->
            <g style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${leftDx}px, 0px);">
              <rect x="${xCut - 5}" y="96" width="5" height="130" rx="1.5" fill="${p.sideLight}" stroke="rgba(36,20,33,0.16)" stroke-width="0.6" />
              <rect x="${xCut - 4.5}" y="122" width="4" height="7" fill="${p.filling}" />
              <rect x="${xCut - 4.5}" y="184" width="4" height="9" fill="${p.filling}" />
              <rect x="${xCut - 5}" y="95" width="5" height="6" fill="${p.top}" />
            </g>
            <!-- Right Slice Cut Interior Face -->
            <g style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${rightDx}px, 0px);">
              <rect x="${xCut}" y="96" width="5" height="130" rx="1.5" fill="${p.sideDark}" stroke="rgba(36,20,33,0.16)" stroke-width="0.6" />
              <rect x="${xCut + 0.5}" y="122" width="4" height="7" fill="${p.cream}" />
              <rect x="${xCut + 0.5}" y="184" width="4" height="9" fill="${p.cream}" />
              <rect x="${xCut}" y="95" width="5" height="6" fill="${p.topHighlight}" />
            </g>
            <!-- Frosting & Sponge Crumbs on Plate -->
            <circle cx="${crumbX}" cy="233" r="2.1" fill="${p.sideLight}" />
            <circle cx="${Number(crumbX) - 5}" cy="236" r="1.6" fill="${p.filling}" />
            <circle cx="${Number(crumbX) + 6}" cy="235" r="1.8" fill="${p.cream}" />
          </g>
        `;
      })
      .join("");
  };

  const renderedSlices = Array.from({ length: segments }, (_, s) => {
    const dx = cutsDone > 0 ? (s - midIdx) * 8.5 : 0;
    const dy = cutsDone >= 2 && s > 0 && s < segments - 1 ? 5 : 0;
    return `
      <g clip-path="url(#clip-seg-${s}-${uid})"
         style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px);">
        ${fullCakeBody}
        ${candlesMarkup}
      </g>
    `;
  }).join("");

  return `
    <svg width="${size}" height="${Math.round(size * 0.86)}" viewBox="0 0 320 274" fill="none" xmlns="http://www.w3.org/2000/svg"
         style="max-width:100%;height:auto;overflow:visible;filter:drop-shadow(0 16px 26px rgba(36,20,33,0.16));">
      ${defsMarkup}
      ${renderCutGapDecorations()}
      ${renderedSlices}
    </svg>
  `;
}

/**
 * Layer-by-layer cake assembly animation:
 * Plate -> Tier 1 falls -> Tier 2 falls -> Frosting drips -> Cream & Sprinkles -> Candles -> Flames ignite!
 */
export function renderCakeAssemblySvg(cake, size = 290, options = {}) {
  const { manualStep = null } = options;
  const isManual = manualStep !== null && manualStep !== undefined;

  if (cake?.custom_image_url) {
    const showCandles = !isManual || manualStep >= 3;
    return `
      <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;">
        ${
          showCandles
            ? `<div class="${isManual ? (manualStep === 3 ? "cake-layer-drop-1" : "") : "cake-candle-drop"}" style="display:flex;gap:14px;margin-bottom:-6px;z-index:3;">
                ${[0, 1, 2]
                  .map(
                    () => `
                    <div style="display:flex;flex-direction:column;align-items:center;">
                      <span class="${isManual ? "" : "cake-flame-ignite"}" style="font-size:1.25rem;animation:flickerFlame 0.6s ease-in-out infinite;">🔥</span>
                      <div style="width:8px;height:22px;border-radius:4px;background:linear-gradient(#FF7EB6,#EC2380);"></div>
                    </div>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        <img class="${isManual ? (manualStep === 1 ? "cake-layer-drop-1" : "") : "cake-layer-drop-1"}" src="${esc(cake.custom_image_url)}" alt="${esc(cake.name)}"
             style="width:${size}px;max-width:100%;height:auto;border-radius:20px;box-shadow:0 16px 32px rgba(36,20,33,0.18);" />
      </div>
    `;
  }

  const p = CAKE_PALETTES[cake?.style_preset || cake?.cake_key] || CAKE_PALETTES["chocolate-eclipse"];
  const uid = "asm" + Math.floor(Math.random() * 100000);
  const stroke = p.outline || "rgba(36,20,33,0.12)";
  const strokeW = p.outline ? "2.2" : "1";

  const showStep = (step) => !isManual || manualStep >= step;
  const clsFor = (step, autoCls) => {
    if (!isManual) return autoCls;
    return manualStep === step ? "cake-layer-drop-1" : "";
  };

  return `
    <svg width="${size}" height="${Math.round(size * 0.86)}" viewBox="0 0 320 274" fill="none" xmlns="http://www.w3.org/2000/svg"
         style="max-width:100%;height:auto;overflow:visible;filter:drop-shadow(0 16px 26px rgba(36,20,33,0.16));">
      <defs>
        <radialGradient id="topGrad-${uid}" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stop-color="${p.topHighlight}" />
          <stop offset="100%" stop-color="${p.top}" />
        </radialGradient>
        <linearGradient id="sideGrad-${uid}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${p.sideDark}" />
          <stop offset="35%" stop-color="${p.sideLight}" />
          <stop offset="72%" stop-color="${p.sideLight}" />
          <stop offset="100%" stop-color="${p.sideDark}" />
        </linearGradient>
        <linearGradient id="dripGrad-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${p.dripTop}" />
          <stop offset="100%" stop-color="${p.dripBot}" />
        </linearGradient>
        <linearGradient id="plateGrad-${uid}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#EAD8E4" />
          <stop offset="50%" stop-color="#FFFFFF" />
          <stop offset="100%" stop-color="#EAD8E4" />
        </linearGradient>
      </defs>

      <!-- Step 0: Ceramic Plate -->
      <g>
        <ellipse cx="160" cy="244" rx="134" ry="22" fill="rgba(36,20,33,0.12)" />
        <ellipse cx="160" cy="236" rx="126" ry="20" fill="url(#plateGrad-${uid})" stroke="rgba(236,35,128,0.12)" stroke-width="1.5" />
        <ellipse cx="160" cy="232" rx="108" ry="15" fill="#FFFFFF" opacity="0.85" />
      </g>

      ${
        showStep(1)
          ? `<g class="${clsFor(1, "cake-layer-drop-1")}">
               <path d="M54,152 L54,218 A106,24 0 0,0 266,218 L266,152 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
               <path d="M54,184 A106,24 0 0,0 266,184 L266,193 A106,24 0 0,1 54,193 Z" fill="${p.filling}" opacity="0.9" />
               <ellipse cx="160" cy="152" rx="106" ry="24" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" />
             </g>`
          : ""
      }

      ${
        showStep(2)
          ? `<g class="${clsFor(2, "cake-layer-drop-2")}">
               <path d="M84,96 L84,148 A76,18 0 0,0 236,148 L236,96 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
               <path d="M84,122 A76,18 0 0,0 236,122 L236,129 A76,18 0 0,1 84,129 Z" fill="${p.filling}" opacity="0.9" />
               <ellipse cx="160" cy="96" rx="76" ry="18" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />
             </g>`
          : ""
      }

      ${
        showStep(3)
          ? `<g class="${clsFor(3, "cake-frosting-pour")}">
               <path d="M54,152 A106,24 0 0,0 266,152 L266,170 Q252,196 240,172 Q226,202 212,174 Q196,210 180,174 Q162,198 148,175 Q132,208 116,174 Q98,198 84,172 Q68,196 54,170 Z"
                     fill="url(#dripGrad-${uid})" />
               <path d="M84,96 A76,18 0 0,0 236,96 L236,112 Q223,134 212,114 Q198,140 184,116 Q168,138 156,116 Q142,140 128,116 Q112,134 98,112 Q90,128 84,112 Z"
                     fill="url(#dripGrad-${uid})" />
             </g>`
          : ""
      }

      ${
        showStep(4)
          ? `<g class="${clsFor(4, "cake-sprinkles-pop")}">
               ${[102, 124, 148, 172, 196, 218]
                 .map(
                   (cx, i) => `
                   <circle cx="${cx}" cy="${i === 0 || i === 5 ? 98 : 104}" r="6.5" fill="${p.cream}" />
                   <circle cx="${cx - 1.5}" cy="${(i === 0 || i === 5 ? 98 : 104) - 1.5}" r="2.2" fill="rgba(255,255,255,0.9)" />`
                 )
                 .join("")}
               <rect x="115" y="130" width="8" height="3" rx="1.5" transform="rotate(25 115 130)" fill="${p.sprinkles[0]}" />
               <rect x="195" y="133" width="8" height="3" rx="1.5" transform="rotate(-22 195 133)" fill="${p.sprinkles[1]}" />
               <rect x="155" y="199" width="9" height="3.2" rx="1.6" transform="rotate(18 155 199)" fill="${p.sprinkles[2 % p.sprinkles.length]}" />
               <rect x="95" y="200" width="8" height="3" rx="1.5" transform="rotate(-30 95 200)" fill="${p.sprinkles[0]}" />
               <rect x="216" y="198" width="8" height="3" rx="1.5" transform="rotate(28 216 198)" fill="${p.sprinkles[1]}" />
             </g>`
          : ""
      }

      ${
        showStep(5)
          ? `<g class="${clsFor(5, "cake-candle-drop")}">
               ${[124, 160, 196]
                 .map(
                   (cx, idx) => `
                   <g>
                     <rect x="${cx - 4.5}" y="52" width="9" height="36" rx="4.5" fill="${idx === 1 ? "#F59E0B" : idx === 2 ? "#8B5CF6" : "#EC2380"}" />
                     <rect x="${cx - 4.5}" y="62" width="9" height="4" fill="rgba(255,255,255,0.5)" />
                     <rect x="${cx - 4.5}" y="74" width="9" height="4" fill="rgba(255,255,255,0.5)" />
                     <line x1="${cx}" y1="47" x2="${cx}" y2="52" stroke="#241421" stroke-width="1.8" />
                     <g class="${isManual ? "" : "cake-flame-ignite"}">
                       <ellipse cx="${cx}" cy="36" rx="9" ry="12" fill="rgba(251,191,36,0.28)" />
                       <path d="M${cx} 22 C${cx + 8} 32 ${cx + 6} 44 ${cx} 45 C${cx - 6} 44 ${cx - 8} 32 ${cx} 22 Z" fill="#F59E0B" />
                       <path d="M${cx} 30 C${cx + 4} 36 ${cx + 3} 43 ${cx} 44 C${cx - 3} 43 ${cx - 4} 36 ${cx} 30 Z" fill="#FEF08A" />
                     </g>
                   </g>`
                 )
                 .join("")}
             </g>`
          : ""
      }
    </svg>
  `;
}
