// Reusable 3D-Style Birthday Illustrations & Full-Viewport Decorative Environment

export function renderBuntingBanner(isDark = false) {
  const colors = isDark
    ? ["#EBCB75", "#EC2380", "#A78BFA", "#38BDF8", "#F472B6"]
    : ["#FBBF24", "#34D399", "#F472B6", "#A78BFA", "#FB7185", "#60A5FA"];
  const flags = Array.from({ length: 14 }, (_, i) => {
    const x = i * 88;
    const fill = colors[i % colors.length];
    return `
      <g>
        <polygon points="${x + 6},8 ${x + 82},8 ${x + 44},68" fill="${fill}" opacity="0.92" />
        <polygon points="${x + 14},12 ${x + 74},12 ${x + 44},58" fill="rgba(255,255,255,0.2)" />
        <circle cx="${x + 44}" cy="30" r="3.5" fill="rgba(255,255,255,0.7)" />
      </g>
    `;
  }).join("");

  return `
    <div class="bunting-top" aria-hidden="true">
      <svg viewBox="0 0 1232 82" preserveAspectRatio="none" class="bunting-svg">
        <path d="M0,10 Q308,26 616,10 T1232,10" stroke="${isDark ? "#EBCB75" : "#D6B4C8"}" stroke-width="3" fill="none" />
        ${flags}
      </svg>
    </div>
  `;
}

export function renderTeddyBearSvg(size = 150) {
  return `
    <svg width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 180 200" fill="none" xmlns="http://www.w3.org/2000/svg" class="deco-svg-shadow">
      <defs>
        <radialGradient id="furBody" cx="42%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#FCD79B" />
          <stop offset="65%" stop-color="#E5A960" />
          <stop offset="100%" stop-color="#C68138" />
        </radialGradient>
        <radialGradient id="furBelly" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stop-color="#FFF4E0" />
          <stop offset="100%" stop-color="#F6D5A6" />
        </radialGradient>
      </defs>
      <!-- Party Hat -->
      <polygon points="90,8 65,52 115,52" fill="#EC2380" />
      <path d="M74,36 L106,36 L110,44 L70,44 Z" fill="#FDE68A" />
      <path d="M81,22 L99,22 L103,29 L77,29 Z" fill="#A78BFA" />
      <circle cx="90" cy="8" r="8" fill="#FFFDF9" stroke="#EBCB75" stroke-width="2" />
      <!-- Ears -->
      <circle cx="52" cy="58" r="18" fill="url(#furBody)" />
      <circle cx="52" cy="58" r="9" fill="#F6C1C7" />
      <circle cx="128" cy="58" r="18" fill="url(#furBody)" />
      <circle cx="128" cy="58" r="9" fill="#F6C1C7" />
      <!-- Body & Limbs -->
      <ellipse cx="90" cy="145" rx="44" ry="44" fill="url(#furBody)" />
      <ellipse cx="90" cy="148" rx="27" ry="30" fill="url(#furBelly)" />
      <!-- Waving Arm -->
      <ellipse cx="42" cy="126" rx="14" ry="24" transform="rotate(-38 42 126)" fill="url(#furBody)" />
      <ellipse cx="138" cy="116" rx="14" ry="26" transform="rotate(42 138 116)" fill="url(#furBody)" />
      <circle cx="147" cy="99" r="9" fill="#F6C1C7" />
      <!-- Feet -->
      <ellipse cx="62" cy="182" rx="18" ry="13" fill="url(#furBody)" />
      <ellipse cx="62" cy="182" rx="10" ry="7" fill="#F6C1C7" />
      <ellipse cx="118" cy="182" rx="18" ry="13" fill="url(#furBody)" />
      <ellipse cx="118" cy="182" rx="10" ry="7" fill="#F6C1C7" />
      <!-- Head -->
      <ellipse cx="90" cy="84" rx="42" ry="36" fill="url(#furBody)" />
      <ellipse cx="90" cy="95" rx="19" ry="14" fill="url(#furBelly)" />
      <!-- Eyes, Blush, Smile -->
      <circle cx="72" cy="78" r="5" fill="#241421" />
      <circle cx="70.5" cy="76.5" r="1.8" fill="#FFFFFF" />
      <circle cx="108" cy="78" r="5" fill="#241421" />
      <circle cx="106.5" cy="76.5" r="1.8" fill="#FFFFFF" />
      <ellipse cx="60" cy="89" rx="7" ry="4" fill="#FB7185" opacity="0.45" />
      <ellipse cx="120" cy="89" rx="7" ry="4" fill="#FB7185" opacity="0.45" />
      <ellipse cx="90" cy="89" rx="6" ry="4.5" fill="#3B2314" />
      <path d="M84,96 Q90,103 96,96" stroke="#3B2314" stroke-width="2.5" stroke-linecap="round" fill="none" />
      <!-- Cute Bowtie -->
      <polygon points="90,118 74,110 74,126" fill="#EC2380" />
      <polygon points="90,118 106,110 106,126" fill="#EC2380" />
      <circle cx="90" cy="118" r="4.5" fill="#FDE68A" />
    </svg>
  `;
}

export function renderBalloonClusterSvg(size = 160, flip = false) {
  return `
    <svg width="${size}" height="${Math.round(size * 1.25)}" viewBox="0 0 180 225" fill="none" xmlns="http://www.w3.org/2000/svg"
         style="${flip ? "transform:scaleX(-1);" : ""}" class="deco-svg-shadow">
      <defs>
        <radialGradient id="bPink" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#FF9FCE" />
          <stop offset="65%" stop-color="#EC2380" />
          <stop offset="100%" stop-color="#B91562" />
        </radialGradient>
        <radialGradient id="bLav" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#DDD6FE" />
          <stop offset="65%" stop-color="#A78BFA" />
          <stop offset="100%" stop-color="#7C3AED" />
        </radialGradient>
        <radialGradient id="bGold" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#FEF3C7" />
          <stop offset="65%" stop-color="#FBBF24" />
          <stop offset="100%" stop-color="#D97706" />
        </radialGradient>
        <radialGradient id="bMint" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#D1FAE5" />
          <stop offset="65%" stop-color="#6EE7B7" />
          <stop offset="100%" stop-color="#10B981" />
        </radialGradient>
      </defs>
      <!-- Strings -->
      <path d="M52,102 Q72,145 90,174" stroke="rgba(137,129,138,0.55)" stroke-width="2" fill="none" />
      <path d="M98,84 Q92,132 90,174" stroke="rgba(137,129,138,0.55)" stroke-width="2" fill="none" />
      <path d="M134,116 Q110,148 90,174" stroke="rgba(137,129,138,0.55)" stroke-width="2" fill="none" />
      <path d="M68,144 Q82,160 90,174" stroke="rgba(137,129,138,0.55)" stroke-width="2" fill="none" />
      <!-- Balloons -->
      <ellipse cx="52" cy="70" rx="28" ry="34" fill="url(#bLav)" />
      <ellipse cx="42" cy="56" rx="7" ry="11" transform="rotate(-22 42 56)" fill="rgba(255,255,255,0.45)" />
      <ellipse cx="100" cy="50" rx="30" ry="37" fill="url(#bPink)" />
      <ellipse cx="89" cy="34" rx="8" ry="12" transform="rotate(-20 89 34)" fill="rgba(255,255,255,0.48)" />
      <ellipse cx="134" cy="84" rx="26" ry="32" fill="url(#bGold)" />
      <ellipse cx="124" cy="71" rx="6" ry="10" transform="rotate(-18 124 71)" fill="rgba(255,255,255,0.5)" />
      <ellipse cx="68" cy="112" rx="25" ry="30" fill="url(#bMint)" />
      <ellipse cx="59" cy="100" rx="6" ry="9" transform="rotate(-18 59 100)" fill="rgba(255,255,255,0.5)" />
      <!-- Satin Bow -->
      <polygon points="90,176 70,166 72,186" fill="#F472B6" />
      <polygon points="90,176 110,166 108,186" fill="#F472B6" />
      <circle cx="90" cy="176" r="5" fill="#EC2380" />
      <path d="M88,180 Q76,204 68,216" stroke="#F472B6" stroke-width="4" stroke-linecap="round" fill="none" />
      <path d="M92,180 Q104,204 114,216" stroke="#F472B6" stroke-width="4" stroke-linecap="round" fill="none" />
    </svg>
  `;
}

export function renderGiftBoxSvg(size = 110) {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg" class="deco-svg-shadow">
      <defs>
        <linearGradient id="gBox" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FCE7F3" />
          <stop offset="100%" stop-color="#F9A8D4" />
        </linearGradient>
        <linearGradient id="gRib" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FF65AC" />
          <stop offset="100%" stop-color="#EC2380" />
        </linearGradient>
      </defs>
      <rect x="24" y="54" width="92" height="68" rx="12" fill="url(#gBox)" stroke="rgba(236,35,128,0.22)" stroke-width="2" />
      <rect x="61" y="54" width="18" height="68" fill="url(#gRib)" />
      <rect x="18" y="40" width="104" height="22" rx="9" fill="#FFF1F7" stroke="rgba(236,35,128,0.25)" stroke-width="2" />
      <rect x="61" y="40" width="18" height="22" fill="url(#gRib)" />
      <!-- Bow Loops -->
      <path d="M70,40 C48,14 26,28 46,42 Z" fill="#EC2380" />
      <path d="M70,40 C92,14 114,28 94,42 Z" fill="#FF4B9E" />
      <circle cx="70" cy="40" r="7" fill="#EBCB75" />
    </svg>
  `;
}

export function renderFlowerBouquetSvg(size = 115) {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg" class="deco-svg-shadow">
      <!-- Leaves -->
      <ellipse cx="44" cy="54" rx="18" ry="9" transform="rotate(-35 44 54)" fill="#6EE7B7" />
      <ellipse cx="96" cy="54" rx="18" ry="9" transform="rotate(35 96 54)" fill="#34D399" />
      <ellipse cx="70" cy="38" rx="10" ry="20" fill="#A7F3D0" />
      <!-- Cone Wrap -->
      <polygon points="36,64 104,64 70,128" fill="#FCE7F3" stroke="#F472B6" stroke-width="2" />
      <polygon points="48,64 92,64 70,118" fill="#FFFDF9" opacity="0.6" />
      <!-- Flowers -->
      <circle cx="52" cy="54" r="14" fill="#F472B6" />
      <circle cx="52" cy="54" r="5" fill="#FEF08A" />
      <circle cx="88" cy="54" r="14" fill="#C084FC" />
      <circle cx="88" cy="54" r="5" fill="#FEF08A" />
      <circle cx="70" cy="44" r="16" fill="#FB7185" />
      <circle cx="70" cy="44" r="6" fill="#FDE68A" />
      <circle cx="70" cy="64" r="13" fill="#FBBF24" />
      <circle cx="70" cy="64" r="4.5" fill="#FFFFFF" />
      <!-- Ribbon -->
      <rect x="61" y="88" width="18" height="8" rx="4" fill="#EC2380" />
    </svg>
  `;
}

export function renderLuxuryBowSvg() {
  return `
    <svg width="96" height="54" viewBox="0 0 96 54" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="luxBowGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FEF08A" />
          <stop offset="55%" stop-color="#F59E0B" />
          <stop offset="100%" stop-color="#B47B14" />
        </linearGradient>
      </defs>
      <path d="M46 34 L26 52 L35 39 Z" fill="#C88A1B" />
      <path d="M50 34 L70 52 L61 39 Z" fill="#C88A1B" />
      <path d="M48 32 C24 4 4 18 16 34 C25 44 42 36 48 32 Z" fill="url(#luxBowGrad)" stroke="rgba(255,255,255,0.45)" stroke-width="1" />
      <path d="M48 32 C72 4 92 18 80 34 C71 44 54 36 48 32 Z" fill="url(#luxBowGrad)" stroke="rgba(255,255,255,0.45)" stroke-width="1" />
      <path d="M48 30 C30 12 18 22 28 31 Z" fill="rgba(255,255,255,0.28)" />
      <path d="M48 30 C66 12 78 22 68 31 Z" fill="rgba(255,255,255,0.28)" />
      <ellipse cx="48" cy="32" rx="9" ry="7.5" fill="#FDE68A" stroke="#C88A1B" stroke-width="1.5" />
    </svg>
  `;
}

export function renderHeartMemoryTreeSvg() {
  const palette = ["#EC2380", "#FF4D6D", "#FF758F", "#FF9EC7", "#FDBA74", "#FFE4E6", "#FB7185", "#F9A8D4"];
  const leaves = [];

  // Deterministic pseudo-random helper so tree looks organic every render
  const rand = (seed) => {
    const x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };

  // Generate 4 concentric shells + inner fill inside the classic parametric heart silhouette
  const rings = [
    { scale: 1.0, count: 34, size: 17 },
    { scale: 0.76, count: 24, size: 18 },
    { scale: 0.5, count: 15, size: 19 },
    { scale: 0.25, count: 7, size: 20 },
  ];

  let idx = 1;
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const t = (i / ring.count) * Math.PI * 2 + rand(idx) * 0.14;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      const jitterX = (rand(idx * 3) - 0.5) * 8;
      const jitterY = (rand(idx * 7) - 0.5) * 8;
      const cx = 190 + hx * 8.6 * ring.scale + jitterX;
      const cy = 148 + hy * 8.1 * ring.scale + jitterY;
      const sc = (ring.size / 22) * (0.86 + rand(idx * 11) * 0.32);
      const rot = (rand(idx * 13) - 0.5) * 28;
      const color = palette[idx % palette.length];
      const delay = (0.28 + (idx % 20) * 0.045).toFixed(2);
      leaves.push(`
        <g class="heart-leaf-pop" style="animation-delay:${delay}s;">
          <g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${sc.toFixed(2)})">
            <path d="M0,12 C-16,1 -18,-13 -8,-16 C-2,-18 0,-11 0,-9 C0,-11 2,-18 8,-16 C18,-13 16,1 0,12 Z"
                  fill="${color}" stroke="rgba(255,255,255,0.42)" stroke-width="1" />
            <ellipse cx="-5" cy="-9" rx="3.2" ry="4.5" transform="rotate(-24 -5 -9)" fill="rgba(255,255,255,0.45)" />
          </g>
        </g>
      `);
      idx += 1;
    }
  }

  return `
    <svg class="heart-tree-svg" viewBox="0 0 380 420" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="treeTrunkGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#3B2314" />
          <stop offset="50%" stop-color="#5C3A24" />
          <stop offset="100%" stop-color="#2B180D" />
        </linearGradient>
      </defs>
      <!-- Soft Ground Shadow -->
      <ellipse cx="190" cy="402" rx="88" ry="12" fill="rgba(59, 35, 20, 0.14)" />
      <!-- Natural Trunk & Branches -->
      <path d="M168,402 Q178,310 180,225 Q182,190 142,146 L154,138 Q186,174 190,192 Q196,172 228,136 L240,145 Q202,190 202,226 Q204,310 214,402 Z"
            fill="url(#treeTrunkGrad)" />
      <path d="M188,205 L190,118 L195,118 L196,205 Z" fill="#4B2E1B" />
      <!-- Falling Drifting Petals -->
      <path d="M56,210 C50,204 51,197 56,198 C61,197 62,204 56,210 Z" fill="#FF758F" opacity="0.7" />
      <path d="M88,295 C82,289 83,282 88,283 C93,282 94,289 88,295 Z" fill="#FDBA74" opacity="0.7" />
      <path d="M312,268 C306,262 307,255 312,256 C317,255 318,262 312,268 Z" fill="#FF9EC7" opacity="0.75" />
      <!-- Lush Heart Canopy -->
      ${leaves.join("")}
    </svg>
  `;
}

/**
 * Full-viewport ambient birthday decorations around the screen edges.
 * Uses pointer-events: none so it never blocks interactive UI.
 */
export function renderBirthdayEnvironment(variant = "party-stripes", options = {}) {
  const { showBear = true, showBalloons = true, showGifts = true, showFlowers = true, isDark = false } = options;
  return `
    <div class="bday-env env-${variant}" aria-hidden="true">
      ${renderBuntingBanner(isDark)}
      <div class="env-fairy-lights">
        ${Array.from({ length: 12 }, (_, i) => `<span class="fairy-bulb" style="animation-delay:${(i * 0.25).toFixed(2)}s;"></span>`).join("")}
      </div>

      ${
        showBalloons
          ? `<div class="env-prop env-balloons-left">${renderBalloonClusterSvg(156, false)}</div>
             <div class="env-prop env-balloons-right">${renderBalloonClusterSvg(146, true)}</div>`
          : ""
      }

      ${
        showBear
          ? `<div class="env-prop env-teddy-bottom-left">${renderTeddyBearSvg(138)}</div>`
          : ""
      }

      ${
        showGifts
          ? `<div class="env-prop env-gift-bottom-right">${renderGiftBoxSvg(104)}</div>`
          : ""
      }

      ${
        showFlowers
          ? `<div class="env-prop env-flower-top-right">${renderFlowerBouquetSvg(102)}</div>`
          : ""
      }

      <div class="env-floating-icons">
        <span class="float-ornament" style="top:18%;left:8%;animation-delay:0s;">✨</span>
        <span class="float-ornament" style="top:24%;right:9%;animation-delay:0.8s;">⭐</span>
        <span class="float-ornament" style="top:54%;left:5%;animation-delay:1.4s;">💛</span>
        <span class="float-ornament" style="top:60%;right:6%;animation-delay:0.5s;">🎀</span>
        <span class="float-ornament" style="bottom:18%;left:22%;animation-delay:1.1s;">🌸</span>
        <span class="float-ornament" style="bottom:20%;right:22%;animation-delay:1.8s;">✨</span>
      </div>
    </div>
  `;
}
