// Confetti Canvas, Particle Pops, Web Audio + Custom SFX & Persistent Music Manager

class SoundEffectsEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.typingEnabled = true;
    this.customTracks = {};
  }

  configureCustomTracks(sfxTracks = []) {
    this.customTracks = {};
    for (const t of sfxTracks || []) {
      if (t.is_enabled !== false && t.public_url) {
        this.customTracks[t.event_key] = t;
      }
    }
  }

  _ensureCtx() {
    if (!this.enabled && !this.typingEnabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
    if (!this.enabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _playCustom(eventKey) {
    if (!this.enabled) return false;
    const custom = this.customTracks[eventKey];
    if (!custom) return false;
    try {
      const fx = new Audio(custom.public_url);
      fx.volume = Math.max(0, Math.min(1, custom.volume ?? 0.75));
      fx.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  playEvent(eventKey) {
    if (!this.enabled) return;
    if (this._playCustom(eventKey)) return;
    switch (eventKey) {
      case "balloon_pop":
        this.playPop();
        break;
      case "cake_cut":
        this.playCut();
        break;
      case "confetti":
        this.playCelebration();
        break;
      case "gift_open":
        this.playCelebration();
        break;
      case "envelope_open":
        this.playChime();
        break;
      case "button_tap":
        this._tone(640, 0.07, "sine", 0.04, 0);
        break;
      default:
        this.playChime();
    }
  }

  playPop() {
    if (!this.enabled) return;
    if (this._playCustom("balloon_pop")) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playChime() {
    this._tone(523.25, 0.25, "sine", 0.08, 0);
    this._tone(659.25, 0.25, "sine", 0.08, 0.09);
    this._tone(783.99, 0.35, "sine", 0.09, 0.18);
  }

  playCelebration() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => this._tone(f, 0.38, "triangle", 0.09, idx * 0.09));
  }

  playUnlock() {
    this._tone(587.33, 0.18, "sine", 0.08, 0);
    this._tone(880.0, 0.32, "sine", 0.09, 0.1);
  }

  playError() {
    this._tone(210, 0.18, "sawtooth", 0.05, 0);
    this._tone(175, 0.22, "sawtooth", 0.05, 0.12);
  }

  playCut() {
    if (this._playCustom("cake_cut")) return;
    this._tone(680, 0.12, "sine", 0.07, 0);
    this.playCelebration();
  }

  playReelTick() {
    this._tone(340, 0.05, "square", 0.03, 0);
  }

  playTypeKey() {
    if (!this.typingEnabled) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(600 + Math.random() * 140, now);
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }
}

export const sfx = new SoundEffectsEngine();

// Confetti & Burst Particles
const particles = [];
let animRunning = false;

function ensureLoop() {
  if (animRunning) return;
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  animRunning = true;
  function step() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.rot += p.vRot;
      p.life -= 1;
      if (p.life <= 0 || p.y > canvas.height + 40) {
        particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / 30);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === "circle") {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      }
      ctx.restore();
    }

    if (particles.length > 0) {
      requestAnimationFrame(step);
    } else {
      animRunning = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(step);
}

export function launchConfetti(count = 90) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#EC2380", "#EBCB75", "#FF7EB6", "#8B5CF6", "#38BDF8", "#34D399"];
  const w = window.innerWidth;
  for (let i = 0; i < count; i++) {
    particles.push({
      x: Math.random() * w,
      y: -15 - Math.random() * 60,
      vx: (Math.random() - 0.5) * 6,
      vy: 2.5 + Math.random() * 5,
      gravity: 0.11,
      size: 6 + Math.random() * 7,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.16,
      color: colors[i % colors.length],
      shape: i % 3 === 0 ? "circle" : "rect",
      life: 140 + Math.random() * 70,
    });
  }
  ensureLoop();
}

export function launchPopParticles(x, y, color = "#EC2380") {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const palette = [color, "#EBCB75", "#FFFFFF", "#FF7EB6"];
  for (let i = 0; i < 34; i++) {
    const angle = (Math.PI * 2 * i) / 34 + Math.random() * 0.2;
    const speed = 2.5 + Math.random() * 5.5;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.2,
      gravity: 0.16,
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI,
      vRot: (Math.random() - 0.5) * 0.2,
      color: palette[i % palette.length],
      shape: "circle",
      life: 55 + Math.random() * 25,
    });
  }
  ensureLoop();
}

/**
 * Single application-level persistent audio controller.
 * Never restarts or reloads audio across slide/screen transitions.
 */
export class PersistentMusicPlayer {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.loop = true;
    this.projectId = null;
    this.tracks = [];
    this.enabled = true;
    this.currentTrackId = null;
    this.currentSrc = "";
    this.muted = false;
    this.volume = 0.65;
    this.playing = false;
    this.loading = false;
    this.blocked = false;
    this.errorMsg = "";
    this.onChange = null;
    this._autoplayOnceTried = false;
    this._pausedForDedicated = false;
    this._wasPlayingBeforeDedicated = false;
    this._savedDedicatedTime = 0;

    this.audio.addEventListener("loadstart", () => {
      this.loading = true;
      this.onChange?.();
    });
    this.audio.addEventListener("canplay", () => {
      this.loading = false;
      this.errorMsg = "";
      this.onChange?.();
    });
    this.audio.addEventListener("playing", () => {
      this.loading = false;
      this.playing = true;
      this.blocked = false;
      this.errorMsg = "";
      this.onChange?.();
    });
    this.audio.addEventListener("pause", () => {
      this.playing = false;
      this.onChange?.();
    });
    this.audio.addEventListener("ended", () => {
      if (!this.audio.loop) {
        this.playing = false;
        this.onChange?.();
      }
    });
    this.audio.addEventListener("error", () => {
      this.loading = false;
      this.playing = false;
      this.errorMsg = "Could not load audio file.";
      this.onChange?.();
    });
  }

  _storageKey(projectId) {
    return projectId ? `bday_music_vol_${projectId}` : null;
  }

  _resolvePrimaryTrack() {
    if (!this.tracks.length) return null;
    return (
      this.tracks.find((t) => t.is_primary) ||
      this.tracks.find((t) => t.section_key === "global") ||
      this.tracks[0]
    );
  }

  configure(projectId, tracks, settings) {
    this.projectId = projectId || null;
    this.tracks = (tracks || []).filter((t) => t.is_active !== false);
    this.enabled = settings?.music_enabled !== false;

    const primary = this._resolvePrimaryTrack();
    let savedVol = null;
    const key = this._storageKey(this.projectId);
    if (key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw !== null && !Number.isNaN(Number(raw))) {
          savedVol = Number(raw);
        }
      } catch {
        // ignore storage errors
      }
    }
    this.volume = savedVol ?? primary?.volume ?? settings?.default_volume ?? 0.65;
    this.audio.volume = this.muted ? 0 : this.volume;

    if (!this.enabled || !primary) {
      this.stop();
      return;
    }

    // Load primary track ONLY if track changed (never reload if already active!)
    this.audio.loop = primary.loop_enabled !== false;
    if (this.currentTrackId !== primary.id || this.currentSrc !== primary.public_url) {
      const wasPlaying = this.playing;
      this.currentTrackId = primary.id;
      this.currentSrc = primary.public_url;
      this.audio.src = primary.public_url;
      this.blocked = false;
      this._autoplayOnceTried = false;
      if (wasPlaying) {
        this._safePlay();
      }
    }
    this.onChange?.();
  }

  // Call synchronously inside user tap/click before async network calls to preserve iOS/Android gesture
  primeFromGesture() {
    if (!this.enabled || !this.audio.src || this.playing) return;
    this._safePlay();
  }

  _safePlay() {
    if (!this.enabled || !this.audio.src) return Promise.resolve(false);
    try {
      const p = this.audio.play();
      if (p && typeof p.then === "function") {
        return p
          .then(() => {
            this.playing = true;
            this.blocked = false;
            this.onChange?.();
            return true;
          })
          .catch(() => {
            this.playing = false;
            this.blocked = true;
            this.onChange?.();
            return false;
          });
      }
      this.playing = true;
      this.blocked = false;
      return Promise.resolve(true);
    } catch {
      this.playing = false;
      this.blocked = true;
      this.onChange?.();
      return Promise.resolve(false);
    }
  }

  // Starts playback once if not already playing; never restarts if already playing
  startOnInteraction() {
    if (!this.enabled || !this.tracks.length) return;
    const primary = this._resolvePrimaryTrack();
    if (!primary) return;

    if (this.currentTrackId !== primary.id || this.currentSrc !== primary.public_url) {
      this.currentTrackId = primary.id;
      this.currentSrc = primary.public_url;
      this.audio.src = primary.public_url;
      this.audio.loop = primary.loop_enabled !== false;
    }

    if (!this.audio.paused) {
      // Already playing continuously: keep exact position!
      this.blocked = false;
      return;
    }
    if (!this._autoplayOnceTried || this.blocked) {
      this._autoplayOnceTried = true;
      this._safePlay();
    }
  }

  togglePlay() {
    if (!this.audio.src) {
      const primary = this._resolvePrimaryTrack();
      if (!primary) return;
      this.currentTrackId = primary.id;
      this.currentSrc = primary.public_url;
      this.audio.src = primary.public_url;
      this.audio.loop = primary.loop_enabled !== false;
    }
    if (this.audio.paused) {
      this._safePlay();
    } else {
      this.audio.pause();
      this.playing = false;
      this.blocked = false;
      this.onChange?.();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio.muted = this.muted;
    this.onChange?.();
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    this.audio.volume = this.muted ? 0 : this.volume;
    const key = this._storageKey(this.projectId);
    if (key) {
      try {
        localStorage.setItem(key, String(this.volume));
      } catch {
        // ignore
      }
    }
    this.onChange?.();
  }

  duckForVideo(duck = true) {
    if (!this.audio.src) return;
    this.audio.volume = this.muted ? 0 : (duck ? Math.min(this.volume, 0.12) : this.volume);
  }

  pauseForDedicatedSlide() {
    if (this._pausedForDedicated) return;
    this._pausedForDedicated = true;
    this._wasPlayingBeforeDedicated = !this.audio.paused && Boolean(this.audio.src);
    this._savedDedicatedTime = this.audio.currentTime || 0;
    if (this._wasPlayingBeforeDedicated) {
      this.audio.pause();
      this.playing = false;
      this.onChange?.();
    }
  }

  resumeAfterDedicatedSlide() {
    if (!this._pausedForDedicated) return;
    this._pausedForDedicated = false;
    if (this._wasPlayingBeforeDedicated && this.enabled && this.audio.src) {
      try {
        if (Math.abs((this.audio.currentTime || 0) - this._savedDedicatedTime) > 1) {
          this.audio.currentTime = this._savedDedicatedTime;
        }
      } catch {
        // ignore seek issues on streaming sources
      }
      this.audio.volume = this.muted ? 0 : this.volume;
      this._safePlay();
    }
  }

  stop() {
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.currentTrackId = null;
    this.currentSrc = "";
    this.playing = false;
    this.blocked = false;
    this.loading = false;
    this._autoplayOnceTried = false;
    this.onChange?.();
  }

  currentTrack() {
    return this.tracks.find((t) => t.id === this.currentTrackId) || this._resolvePrimaryTrack() || null;
  }
}

// Single shared preview player for Admin Studio (prevents overlapping audio tracks)
export const adminPreviewAudio = new Audio();
adminPreviewAudio.preload = "metadata";
