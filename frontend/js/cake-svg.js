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

const CANDLE_COLORS = [
  ["#FF7EB6", "#EC2380"],
  ["#FDE68A", "#F59E0B"],
  ["#C4B5FD", "#8B5CF6"],
  ["#93C5FD", "#2563EB"],
  ["#6EE7B7", "#059669"],
];

export const DEFAULT_CANDLE_SLOTS = [124, 160, 196];

/**
 * Shared 1-to-2 cake selection state transition helper for Studio Editor & Wizard.
 */
export function computeNextCakeSelection(cakes, clickedKey) {
  const selectedKeys = (cakes || []).filter((c) => c.is_selected).map((c) => c.cake_key);
  if (selectedKeys.includes(clickedKey)) {
    if (selectedKeys.length <= 1) {
      return { error: "Keep at least 1 cake selected for this birthday project." };
    }
    return { keys: selectedKeys.filter((k) => k !== clickedKey) };
  }
  if (selectedKeys.length >= 2) {
    return { error: "Maximum 2 cakes per project — deselect one cake first to switch." };
  }
  return { keys: [...selectedKeys, clickedKey] };
}

/**
 * Return decoration choices tailored to the selected cake style.
 */
export function getRelevantDecorations(cake) {
  const key = cake?.custom_image_url ? "custom" : (cake?.style_preset || cake?.cake_key || "chocolate-eclipse");
  if (key === "chocolate-eclipse") {
    return [
      { id: "berries", label: "Strawberries 🍓" },
      { id: "gold", label: "Golden Stars ✨" },
      { id: "flowers", label: "Cream Blooms 🌸" },
      { id: "confetti", label: "Choco Sprinkles 🎊" },
    ];
  }
  if (key === "strawberry-bloom" || key === "floral-cake") {
    return [
      { id: "flowers", label: "Sugar Blooms 🌸" },
      { id: "berries", label: "Fresh Berries 🍓" },
      { id: "pearls", label: "Sugar Pearls 🤍" },
      { id: "gold", label: "Sparkle Stars ✨" },
    ];
  }
  if (key === "vanilla-pearl" || key === "minimal-pastel") {
    return [
      { id: "pearls", label: "Ivory Pearls 🤍" },
      { id: "flowers", label: "Pastel Blooms 🌸" },
      { id: "berries", label: "Berry Garnish 🍓" },
      { id: "gold", label: "Gold Accent ✨" },
    ];
  }
  if (key === "custom") {
    return [
      { id: "gold", label: "Sparkle Stars ✨" },
      { id: "flowers", label: "Flower Garland 🌸" },
      { id: "berries", label: "Fresh Berries 🍓" },
      { id: "confetti", label: "Party Confetti 🎊" },
    ];
  }
  return [
    { id: "confetti", label: "Party Sprinkles 🎊" },
    { id: "berries", label: "Fresh Berries 🍓" },
    { id: "gold", label: "Golden Stars ✨" },
    { id: "pearls", label: "Cream Pearls 🤍" },
  ];
}

function renderDecorationOverlaySvg(decorations = []) {
  if (!decorations.length) return "";
  const set = new Set(decorations);
  const parts = [];

  if (set.has("berries")) {
    const berryPts = [
      [104, 88],
      [142, 82],
      [180, 82],
      [216, 88],
      [78, 146],
      [242, 146],
    ];
    berryPts.forEach(([x, y]) => {
      parts.push(`
        <g>
          <path d="M${x},${y - 7} C${x + 6},${y - 7} ${x + 7},${y + 3} ${x},${y + 7} C${x - 7},${y + 3} ${x - 6},${y - 7} ${x},${y - 7} Z" fill="#E11D48" stroke="#9F1239" stroke-width="0.7" />
          <path d="M${x - 4},${y - 6} L${x},${y - 9} L${x + 4},${y - 6} L${x},${y - 4} Z" fill="#22C55E" />
          <circle cx="${x - 1.5}" cy="${y - 1}" r="0.9" fill="#FDE68A" />
          <circle cx="${x + 1.8}" cy="${y + 1.2}" r="0.9" fill="#FDE68A" />
        </g>`);
    });
  }

  if (set.has("flowers")) {
    const flowerPts = [
      [96, 134, "#FF9EC7"],
      [224, 134, "#C4B5FD"],
      [112, 198, "#F9A8D4"],
      [208, 198, "#A78BFA"],
    ];
    flowerPts.forEach(([x, y, col]) => {
      parts.push(`
        <g>
          <circle cx="${x}" cy="${y - 5}" r="4.2" fill="${col}" />
          <circle cx="${x + 5}" cy="${y - 1}" r="4.2" fill="${col}" />
          <circle cx="${x + 3}" cy="${y + 4.5}" r="4.2" fill="${col}" />
          <circle cx="${x - 3}" cy="${y + 4.5}" r="4.2" fill="${col}" />
          <circle cx="${x - 5}" cy="${y - 1}" r="4.2" fill="${col}" />
          <circle cx="${x}" cy="${y + 0.5}" r="3" fill="#FDE68A" />
        </g>`);
    });
  }

  if (set.has("pearls")) {
    for (let i = 0; i <= 10; i++) {
      const px = 66 + i * 18.8;
      const py = 217 + Math.sin((i / 10) * Math.PI) * 9;
      parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.2" fill="#FFFDF9" stroke="rgba(235,203,117,0.7)" stroke-width="0.9" />`);
    }
  }

  if (set.has("gold")) {
    const starPts = [
      [126, 118, 6.5],
      [194, 118, 6.5],
      [82, 178, 7],
      [238, 178, 7],
      [160, 168, 6],
    ];
    starPts.forEach(([x, y, r]) => {
      parts.push(`
        <path d="M${x} ${y - r} L${x + r * 0.35} ${y - r * 0.35} L${x + r} ${y} L${x + r * 0.35} ${y + r * 0.35} L${x} ${y + r} L${x - r * 0.35} ${y + r * 0.35} L${x - r} ${y} L${x - r * 0.35} ${y - r * 0.35} Z"
              fill="#FDE68A" stroke="#D97706" stroke-width="0.6" />`);
    });
  }

  if (set.has("confetti")) {
    const conf = [
      [92, 114, "#EC2380", 24],
      [134, 140, "#38BDF8", -18],
      [182, 138, "#34D399", 30],
      [212, 116, "#FBBF24", -28],
      [74, 190, "#A78BFA", 20],
      [124, 206, "#EC2380", -22],
      [172, 204, "#38BDF8", 16],
      [230, 190, "#FBBF24", -15],
    ];
    conf.forEach(([x, y, col, rot]) => {
      parts.push(`<rect x="${x}" y="${y}" width="8" height="3.2" rx="1.6" transform="rotate(${rot} ${x} ${y})" fill="${col}" />`);
    });
  }

  return parts.join("");
}

function renderCandlesSvg(candles, candleState, uid) {
  const list = Array.isArray(candles) && candles.length
    ? candles
    : DEFAULT_CANDLE_SLOTS.map((x, idx) => ({ x, colorIdx: idx }));

  return list
    .map((c, idx) => {
      const cx = Math.max(88, Math.min(232, Number(c.x ?? DEFAULT_CANDLE_SLOTS[idx % 3])));
      const pal = CANDLE_COLORS[(c.colorIdx ?? idx) % CANDLE_COLORS.length];
      let topEffect = "";
      if (candleState === "lit") {
        topEffect = `
          <g class="candle-flame-active" style="transform-origin:${cx}px 44px;animation:flickerFlame 0.55s ease-in-out infinite;animation-delay:${(idx * 0.12).toFixed(2)}s;">
            <ellipse cx="${cx}" cy="35" rx="11" ry="14" fill="rgba(251,191,36,0.32)" />
            <path d="M${cx} 20 C${cx + 8} 31 ${cx + 6} 44 ${cx} 45 C${cx - 6} 44 ${cx - 8} 31 ${cx} 20 Z" fill="#F59E0B" />
            <path d="M${cx} 29 C${cx + 4} 36 ${cx + 3} 43 ${cx} 44 C${cx - 3} 43 ${cx - 4} 36 ${cx} 29 Z" fill="#FEF08A" />
          </g>`;
      } else if (candleState === "extinguished") {
        topEffect = `
          <g class="candle-smoke-group" style="animation-delay:${(idx * 0.08).toFixed(2)}s;">
            <path class="candle-smoke-wisp" d="M${cx} 45 Q${cx - 7} 34 ${cx + 4} 23 Q${cx + 9} 14 ${cx - 2} 5"
                  stroke="rgba(148,163,184,0.68)" stroke-width="2.4" stroke-linecap="round" fill="none" />
            <circle class="candle-smoke-puff" cx="${cx + 2}" cy="18" r="4" fill="rgba(203,213,225,0.55)" />
            <circle cx="${cx}" cy="46" r="2.2" fill="#F97316" opacity="0.55" />
          </g>`;
      }
      return `
        <g>
          <rect x="${cx - 4.5}" y="52" width="9" height="36" rx="4.5" fill="url(#candleGrad-${uid}-${idx % CANDLE_COLORS.length})" />
          <rect x="${cx - 4.5}" y="62" width="9" height="4" fill="rgba(255,255,255,0.5)" />
          <rect x="${cx - 4.5}" y="74" width="9" height="4" fill="rgba(255,255,255,0.5)" />
          <line x1="${cx}" y1="47" x2="${cx}" y2="52" stroke="#241421" stroke-width="1.8" />
          ${topEffect}
        </g>`;
    })
    .join("");
}

// ---------------------------------------------------------------------------
// Two-point Sutherland-Hodgman Geometric Polygon Cutting
// ---------------------------------------------------------------------------
function polygonArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function clipHalfPlane(poly, x1, y1, nx, ny, keepPositive) {
  if (!poly.length) return [];
  const sign = keepPositive ? 1 : -1;
  const dist = ([px, py]) => ((px - x1) * nx + (py - y1) * ny) * sign;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dc = dist(curr);
    const dp = dist(prev);
    const currIn = dc >= -1e-6;
    const prevIn = dp >= -1e-6;
    if (currIn !== prevIn) {
      const denom = dp - dc;
      const t = Math.abs(denom) < 1e-8 ? 0.5 : dp / denom;
      out.push([
        prev[0] + t * (curr[0] - prev[0]),
        prev[1] + t * (curr[1] - prev[1]),
      ]);
    }
    if (currIn) out.push(curr);
  }
  return out;
}

function lineRectChord(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const pts = [];
  const addIfIn = (t) => {
    const x = x1 + t * dx;
    const y = y1 + t * dy;
    if (x >= minX - 0.5 && x <= maxX + 0.5 && y >= minY - 0.5 && y <= maxY + 0.5) {
      pts.push([Math.max(minX, Math.min(maxX, x)), Math.max(minY, Math.min(maxY, y))]);
    }
  };
  if (Math.abs(dx) > 1e-6) {
    addIfIn((minX - x1) / dx);
    addIfIn((maxX - x1) / dx);
  }
  if (Math.abs(dy) > 1e-6) {
    addIfIn((minY - y1) / dy);
    addIfIn((maxY - y1) / dy);
  }
  if (pts.length < 2) return null;
  let best = [pts[0], pts[1]];
  let maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
      if (d > maxD) {
        maxD = d;
        best = [pts[i], pts[j]];
      }
    }
  }
  return maxD > 4 ? best : null;
}

export function doesCutCrossCake(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, x1 - 62],
    [dx, 258 - x1],
    [-dy, y1 - 96],
    [dy, 224 - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  if (t0 > t1) return false;
  const segLen = Math.hypot((t1 - t0) * dx, (t1 - t0) * dy);
  return segLen > 12;
}

function buildCutPieces(cutLines) {
  let pieces = [
    {
      poly: [
        [0, 0],
        [320, 0],
        [320, 274],
        [0, 274],
      ],
      tx: 0,
      ty: 0,
    },
  ];
  const seams = [];

  for (const cut of cutLines || []) {
    const dx = cut.x2 - cut.x1;
    const dy = cut.y2 - cut.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const nextPieces = [];
    let anySplit = false;

    for (const pc of pieces) {
      // Shift cut into piece's un-translated coordinates
      const cx1 = cut.x1 - pc.tx;
      const cy1 = cut.y1 - pc.ty;
      const pos = clipHalfPlane(pc.poly, cx1, cy1, nx, ny, true);
      const neg = clipHalfPlane(pc.poly, cx1, cy1, nx, ny, false);
      const areaPos = polygonArea(pos);
      const areaNeg = polygonArea(neg);

      if (areaPos > 140 && areaNeg > 140) {
        anySplit = true;
        // Smaller cut piece pulls outward further along the cut normal so slice direction matches angle cleanly
        const posIsSmaller = areaPos <= areaNeg;
        const posMag = posIsSmaller ? 18 : 4;
        const negMag = posIsSmaller ? 4 : 18;
        nextPieces.push({
          poly: pos,
          tx: pc.tx + nx * posMag,
          ty: pc.ty + ny * posMag,
        });
        nextPieces.push({
          poly: neg,
          tx: pc.tx - nx * negMag,
          ty: pc.ty - ny * negMag,
        });
      } else {
        nextPieces.push(pc);
      }
    }

    const chord = lineRectChord(cut.x1, cut.y1, cut.x2, cut.y2, 62, 102, 258, 224);
    if (anySplit && chord) {
      seams.push({ p1: chord[0], p2: chord[1], nx, ny });
    }
    pieces = nextPieces;
  }

  return { pieces, seams };
}

function getCutPositions(maxCuts) {
  const total = Math.max(1, Math.min(6, Number(maxCuts) || 2));
  if (total === 1) return [160];
  if (total === 2) return [128, 192];
  const start = 94;
  const end = 226;
  return Array.from({ length: total }, (_, i) => Math.round(start + ((end - start) * i) / (total - 1)));
}

function renderCustomImageCake(
  cake,
  { size, candles, candleState, showCandles, decorations, cutLines, cutStage, requiredCuts = 2 }
) {
  const hasTwoPointCuts = Array.isArray(cutLines) && cutLines.length > 0;
  let piecesMarkup = "";

  if (hasTwoPointCuts) {
    const { pieces } = buildCutPieces(cutLines);
    piecesMarkup = pieces
      .map((pc) => {
        const polyPct = pc.poly
          .map(([x, y]) => `${((x / 320) * 100).toFixed(1)}% ${((y / 274) * 100).toFixed(1)}%`)
          .join(", ");
        return `
          <img src="${esc(cake.custom_image_url)}" alt="${esc(cake.name)}" draggable="false"
               style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:20px;
                      clip-path:polygon(${polyPct});
                      --tx:${pc.tx.toFixed(1)}px;--ty:${pc.ty.toFixed(1)}px;
                      animation:slicePullApart 0.55s cubic-bezier(0.22,1,0.36,1) both;
                      box-shadow:0 14px 28px rgba(36,20,33,0.16);" />`;
      })
      .join("");
  } else {
    const cutXs = getCutPositions(requiredCuts).slice(0, Math.min(cutStage, requiredCuts));
    const bounds = [0, ...cutXs.map((x) => (x / 320) * 100), 100];
    const segments = bounds.length - 1;
    const mid = (segments - 1) / 2;
    piecesMarkup = Array.from({ length: segments }, (_, s) => {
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
                    box-shadow:0 14px 28px rgba(36,20,33,0.16);" />`;
    }).join("");
  }

  const uid = "cust" + Math.floor(Math.random() * 100000);
  return `
    <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;width:${size}px;max-width:100%;">
      <div style="position:relative;width:100%;aspect-ratio:320/274;overflow:visible;">
        ${piecesMarkup}
        <svg viewBox="0 0 320 274" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;">
          <defs>
            ${CANDLE_COLORS.map(
              ([c1, c2], i) => `
              <linearGradient id="candleGrad-${uid}-${i}" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="${c1}" />
                <stop offset="100%" stop-color="${c2}" />
              </linearGradient>`
            ).join("")}
          </defs>
          ${renderDecorationOverlaySvg(decorations)}
          ${showCandles ? renderCandlesSvg(candles, candleState, uid) : ""}
        </svg>
      </div>
    </div>
  `;
}

/**
 * Renders a dimensional 3D-styled multi-layer birthday cake with optional custom
 * decorations, interactive candle states ('unlit' | 'lit' | 'extinguished'),
 * and two-point geometric slice separation.
 */
export function renderCakeVisual(cake, options = {}) {
  const {
    size = 280,
    candlesLit = true,
    candleState = candlesLit ? "lit" : "extinguished",
    candles = null,
    decorations = [],
    cutLines = null,
    isCut = false,
    cutStage = isCut ? 2 : 0,
    requiredCuts = 2,
    showCandles = true,
  } = options;

  const cutsDone = Math.max(0, Number(cutStage) || 0);
  const maxCuts = Math.max(1, Math.min(6, Number(requiredCuts) || Math.max(2, cutsDone)));

  if (cake?.custom_image_url) {
    return renderCustomImageCake(cake, {
      size,
      candles,
      candleState,
      showCandles,
      decorations,
      cutLines,
      cutStage: cutsDone,
      requiredCuts: maxCuts,
    });
  }

  const p = CAKE_PALETTES[cake?.style_preset || cake?.cake_key] || CAKE_PALETTES["chocolate-eclipse"];
  const uid = (cake?.cake_key || "cake").replace(/[^a-z0-9]/gi, "") + Math.floor(Math.random() * 10000);
  const stroke = p.outline || "rgba(36,20,33,0.12)";
  const strokeW = p.outline ? "2.2" : "1";

  const fullCakeBody = `
    <ellipse cx="160" cy="244" rx="134" ry="22" fill="rgba(36,20,33,0.12)" />
    <ellipse cx="160" cy="236" rx="126" ry="20" fill="url(#plateGrad-${uid})" stroke="rgba(236,35,128,0.12)" stroke-width="1.5" />
    <ellipse cx="160" cy="232" rx="108" ry="15" fill="#FFFFFF" opacity="0.85" />

    <path d="M54,152 L54,218 A106,24 0 0,0 266,218 L266,152 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
    <path d="M54,184 A106,24 0 0,0 266,184 L266,193 A106,24 0 0,1 54,193 Z" fill="${p.filling}" opacity="0.9" />
    <path d="M54,152 A106,24 0 0,0 266,152 L266,170 Q252,196 240,172 Q226,202 212,174 Q196,210 180,174 Q162,198 148,175 Q132,208 116,174 Q98,198 84,172 Q68,196 54,170 Z"
          fill="url(#dripGrad-${uid})" />
    <ellipse cx="160" cy="152" rx="106" ry="24" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" />

    <path d="M84,96 L84,148 A76,18 0 0,0 236,148 L236,96 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
    <path d="M84,122 A76,18 0 0,0 236,122 L236,129 A76,18 0 0,1 84,129 Z" fill="${p.filling}" opacity="0.9" />
    <path d="M84,96 A76,18 0 0,0 236,96 L236,112 Q223,134 212,114 Q198,140 184,116 Q168,138 156,116 Q142,140 128,116 Q112,134 98,112 Q90,128 84,112 Z"
          fill="url(#dripGrad-${uid})" />
    <ellipse cx="160" cy="96" rx="76" ry="18" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />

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
    <circle cx="142" cy="90" r="2.8" fill="${p.sprinkles[0]}" />
    <circle cx="179" cy="89" r="2.8" fill="${p.sprinkles[1]}" />
    ${renderDecorationOverlaySvg(decorations)}
  `;

  const candlesMarkup = showCandles ? renderCandlesSvg(candles, candleState, uid) : "";
  const useTwoPoint = Array.isArray(cutLines) && cutLines.length > 0;

  let clipDefs = "";
  let renderedSlices = "";
  let gapDecorations = "";

  if (useTwoPoint) {
    const { pieces, seams } = buildCutPieces(cutLines);
    clipDefs = pieces
      .map((pc, s) => {
        const pts = pc.poly.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
        return `<clipPath id="clip-poly-${s}-${uid}"><polygon points="${pts}" /></clipPath>`;
      })
      .join("");

    gapDecorations = seams
      .map(({ p1, p2, nx, ny }) => {
        const mx = ((p1[0] + p2[0]) / 2).toFixed(1);
        const my = ((p1[1] + p2[1]) / 2).toFixed(1);
        return `
          <g style="animation:popReveal 0.35s ease;">
            <line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}"
                  stroke="${p.filling}" stroke-width="8" stroke-linecap="round" opacity="0.85" />
            <line x1="${p1[0].toFixed(1)}" y1="${p1[1].toFixed(1)}" x2="${p2[0].toFixed(1)}" y2="${p2[1].toFixed(1)}"
                  stroke="${p.cream}" stroke-width="3.5" stroke-linecap="round" opacity="0.92" />
            <circle cx="${mx}" cy="${my}" r="2.4" fill="${p.sideLight}" />
            <circle cx="${(Number(mx) + nx * 12).toFixed(1)}" cy="${(Number(my) + ny * 12).toFixed(1)}" r="2" fill="${p.cream}" />
            <circle cx="${(Number(mx) - nx * 10).toFixed(1)}" cy="${(Number(my) - ny * 10).toFixed(1)}" r="1.8" fill="${p.sprinkles[0]}" />
          </g>`;
      })
      .join("");

    renderedSlices = pieces
      .map(
        (pc, s) => `
        <g clip-path="url(#clip-poly-${s}-${uid})"
           style="--tx:${pc.tx.toFixed(1)}px;--ty:${pc.ty.toFixed(1)}px;animation:slicePullApart 0.55s cubic-bezier(0.22,1,0.36,1) both;">
          ${fullCakeBody}
          ${candlesMarkup}
        </g>`
      )
      .join("");
  } else {
    const activeCutXs = getCutPositions(maxCuts).slice(0, Math.min(cutsDone, maxCuts));
    const sliceBounds = [0, ...activeCutXs, 320];
    const segments = sliceBounds.length - 1;
    const midIdx = (segments - 1) / 2;

    clipDefs = Array.from({ length: segments }, (_, s) => {
      const x1 = sliceBounds[s];
      const x2 = sliceBounds[s + 1];
      return `<clipPath id="clip-seg-${s}-${uid}"><rect x="${x1}" y="0" width="${x2 - x1}" height="280" /></clipPath>`;
    }).join("");

    gapDecorations = activeCutXs
      .map((xCut, ci) => {
        const leftShift = (ci - midIdx) * 8.5;
        const rightShift = (ci + 1 - midIdx) * 8.5;
        const crumbX = (xCut + (leftShift + rightShift) / 2).toFixed(1);
        return `
          <g style="animation:popReveal 0.35s ease;">
            <g style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${leftShift.toFixed(1)}px, 0px);">
              <rect x="${xCut - 5}" y="96" width="5" height="130" rx="1.5" fill="${p.sideLight}" stroke="rgba(36,20,33,0.16)" stroke-width="0.6" />
              <rect x="${xCut - 4.5}" y="122" width="4" height="7" fill="${p.filling}" />
              <rect x="${xCut - 4.5}" y="184" width="4" height="9" fill="${p.filling}" />
              <rect x="${xCut - 5}" y="95" width="5" height="6" fill="${p.top}" />
            </g>
            <g style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${rightShift.toFixed(1)}px, 0px);">
              <rect x="${xCut}" y="96" width="5" height="130" rx="1.5" fill="${p.sideDark}" stroke="rgba(36,20,33,0.16)" stroke-width="0.6" />
              <rect x="${xCut + 0.5}" y="122" width="4" height="7" fill="${p.cream}" />
              <rect x="${xCut + 0.5}" y="184" width="4" height="9" fill="${p.cream}" />
              <rect x="${xCut}" y="95" width="5" height="6" fill="${p.topHighlight}" />
            </g>
            <circle cx="${crumbX}" cy="233" r="2.1" fill="${p.sideLight}" />
            <circle cx="${Number(crumbX) - 5}" cy="236" r="1.6" fill="${p.filling}" />
            <circle cx="${Number(crumbX) + 6}" cy="235" r="1.8" fill="${p.cream}" />
          </g>`;
      })
      .join("");

    renderedSlices = Array.from({ length: segments }, (_, s) => {
      const dx = cutsDone > 0 ? (s - midIdx) * 8.5 : 0;
      const dy = cutsDone >= 2 && s > 0 && s < segments - 1 ? 5 : 0;
      return `
        <g clip-path="url(#clip-seg-${s}-${uid})"
           style="transition:transform 0.55s cubic-bezier(0.22,1,0.36,1);transform:translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px);">
          ${fullCakeBody}
          ${candlesMarkup}
        </g>`;
    }).join("");
  }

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
      ${CANDLE_COLORS.map(
        ([c1, c2], i) => `
        <linearGradient id="candleGrad-${uid}-${i}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${c1}" />
          <stop offset="100%" stop-color="${c2}" />
        </linearGradient>`
      ).join("")}
      ${clipDefs}
    </defs>
  `;

  return `
    <svg width="${size}" height="${Math.round(size * 0.86)}" viewBox="0 0 320 274" fill="none" xmlns="http://www.w3.org/2000/svg"
         style="max-width:100%;height:auto;overflow:visible;filter:drop-shadow(0 16px 26px rgba(36,20,33,0.16));">
      ${defsMarkup}
      ${gapDecorations}
      ${renderedSlices}
    </svg>
  `;
}

/**
 * Automatic bottom-up layer-by-layer cake assembly animation:
 * Plate -> Bottom tier drops -> Upper tier drops -> Frosting pours -> Piped cream & sprinkles pop.
 * Candles & recipient decorations start immediately once assembled.
 */
export function renderCakeAssemblySvg(cake, size = 320, options = {}) {
  const { includeCandles = false } = options;

  if (cake?.custom_image_url) {
    return `
      <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;width:${size}px;max-width:100%;">
        <div class="cake-layer-drop-1" style="width:100%;aspect-ratio:320/274;border-radius:20px;overflow:hidden;box-shadow:0 16px 32px rgba(36,20,33,0.18);">
          <img src="${esc(cake.custom_image_url)}" alt="${esc(cake.name)}" style="width:100%;height:100%;object-fit:cover;" />
        </div>
      </div>
    `;
  }

  const p = CAKE_PALETTES[cake?.style_preset || cake?.cake_key] || CAKE_PALETTES["chocolate-eclipse"];
  const uid = "asm" + Math.floor(Math.random() * 100000);
  const stroke = p.outline || "rgba(36,20,33,0.12)";
  const strokeW = p.outline ? "2.2" : "1";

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
        ${CANDLE_COLORS.map(
          ([c1, c2], i) => `
          <linearGradient id="candleGrad-${uid}-${i}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${c1}" />
            <stop offset="100%" stop-color="${c2}" />
          </linearGradient>`
        ).join("")}
      </defs>

      <!-- Ceramic Plate Base -->
      <g>
        <ellipse cx="160" cy="244" rx="134" ry="22" fill="rgba(36,20,33,0.12)" />
        <ellipse cx="160" cy="236" rx="126" ry="20" fill="url(#plateGrad-${uid})" stroke="rgba(236,35,128,0.12)" stroke-width="1.5" />
        <ellipse cx="160" cy="232" rx="108" ry="15" fill="#FFFFFF" opacity="0.85" />
      </g>

      <!-- Tier 1: Bottom Sponge Drops Gently -->
      <g class="cake-layer-drop-1">
        <path d="M54,152 L54,218 A106,24 0 0,0 266,218 L266,152 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
        <path d="M54,184 A106,24 0 0,0 266,184 L266,193 A106,24 0 0,1 54,193 Z" fill="${p.filling}" opacity="0.9" />
        <ellipse cx="160" cy="152" rx="106" ry="24" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" />
      </g>

      <!-- Tier 2: Upper Sponge Drops Gently -->
      <g class="cake-layer-drop-2">
        <path d="M84,96 L84,148 A76,18 0 0,0 236,148 L236,96 Z" fill="url(#sideGrad-${uid})" stroke="${stroke}" stroke-width="${strokeW}" />
        <path d="M84,122 A76,18 0 0,0 236,122 L236,129 A76,18 0 0,1 84,129 Z" fill="${p.filling}" opacity="0.9" />
        <ellipse cx="160" cy="96" rx="76" ry="18" fill="url(#topGrad-${uid})" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />
      </g>

      <!-- Icing & Drips Pour -->
      <g class="cake-frosting-pour">
        <path d="M54,152 A106,24 0 0,0 266,152 L266,170 Q252,196 240,172 Q226,202 212,174 Q196,210 180,174 Q162,198 148,175 Q132,208 116,174 Q98,198 84,172 Q68,196 54,170 Z"
              fill="url(#dripGrad-${uid})" />
        <path d="M84,96 A76,18 0 0,0 236,96 L236,112 Q223,134 212,114 Q198,140 184,116 Q168,138 156,116 Q142,140 128,116 Q112,134 98,112 Q90,128 84,112 Z"
              fill="url(#dripGrad-${uid})" />
      </g>

      <!-- Cream Swirls & Sprinkles -->
      <g class="cake-sprinkles-pop">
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
      </g>

      ${
        includeCandles
          ? `<g class="cake-candle-drop">${renderCandlesSvg(null, "lit", uid)}</g>`
          : ""
      }
    </svg>
  `;
}
