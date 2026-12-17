(() => {
  const API_BASE = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

  const DEFAULT_CAT = {
    name: "Mochi",
    color: "#e6ecf3",
    pattern: "solid",
    eyes: "sparkle",
    hat: "none",
    glasses: "none",
    collar: "bell",
    prop: "none",
  };

  function loadSavedCat() {
    try {
      const raw = localStorage.getItem("catAvatarConfig");
      if (raw) return { ...DEFAULT_CAT, ...JSON.parse(raw) };
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_CAT };
  }

  function saveCatConfig(cat) {
    try {
      localStorage.setItem("catAvatarConfig", JSON.stringify(cat));
    } catch {
      // ignore storage errors
    }
  }

  function loadBestScores() {
    try {
      const raw = localStorage.getItem("pianoBestScores");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveBestScores(scores) {
    try {
      localStorage.setItem("pianoBestScores", JSON.stringify(scores));
    } catch {
      // ignore
    }
  }

  const state = {
    currentPage: "recommend",
    cat: loadSavedCat(),
    bestScores: loadBestScores(),
    data: null,
    searchQuery: "",
    view: "cards",
    pageOffset: 0,
    pageSize: 10,
    gridActive: true,
    sfxEnabled: true,
    warpBoost: 1,
    pianoSearch: "",
    selectedPianoTrack: null,
  };

  const el = {
    canvas: document.getElementById("gridCanvas3D"),

    // Cat Avatar Studio (for Piano Tiles)
    avatarPage: document.getElementById("avatarPage"),
    catPreviewCanvas: document.getElementById("catPreviewCanvas"),
    avatarNamePreview: document.getElementById("avatarNamePreview"),
    catNameInput: document.getElementById("catNameInput"),
    colorOptions: document.getElementById("colorOptions"),
    patternSelect: document.getElementById("patternSelect"),
    eyesSelect: document.getElementById("eyesSelect"),
    hatSelect: document.getElementById("hatSelect"),
    glassesSelect: document.getElementById("glassesSelect"),
    collarSelect: document.getElementById("collarSelect"),
    propSelect: document.getElementById("propSelect"),
    backFromAvatarBtn: document.getElementById("backFromAvatarBtn"),
    resetCatBtn: document.getElementById("resetCatBtn"),
    randomizeCatBtn: document.getElementById("randomizeCatBtn"),
    enterAppBtn: document.getElementById("enterAppBtn"),

    // Recommendations Page (Initial Page)
    recommendPage: document.getElementById("recommendPage"),
    analyzeForm: document.getElementById("analyzeForm"),
    playlistUrl: document.getElementById("playlistUrl"),
    clearInputBtn: document.getElementById("clearInputBtn"),
    analyzeBtn: document.getElementById("analyzeBtn"),
    analyzeBtnLabel: document.getElementById("analyzeBtnLabel"),
    errorBanner: document.getElementById("errorBanner"),
    loadingPanel: document.getElementById("loadingPanel"),
    resultsWorkspace: document.getElementById("resultsWorkspace"),
    playlistCover: document.getElementById("playlistCover"),
    playlistGridIcon: document.getElementById("playlistGridIcon"),
    playlistTitle: document.getElementById("playlistTitle"),
    goToPianoBtn: document.getElementById("goToPianoBtn"),
    recsHeading: document.getElementById("recsHeading"),
    rangePill: document.getElementById("rangePill"),
    searchInput: document.getElementById("searchInput"),
    trackGrid: document.getElementById("trackGrid"),
    trackTableWrap: document.getElementById("trackTableWrap"),
    trackTableBody: document.getElementById("trackTableBody"),
    prevBatchBtn: document.getElementById("prevBatchBtn"),
    refreshBatchBtn: document.getElementById("refreshBatchBtn"),
    pageIndicator: document.getElementById("pageIndicator"),
    cardViewBtn: document.getElementById("cardViewBtn"),
    tableViewBtn: document.getElementById("tableViewBtn"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),

    // Piano Tiles Game Page
    pianoPage: document.getElementById("pianoPage"),
    backToRecsFromPiano: document.getElementById("backToRecsFromPiano"),
    editCatFromPiano: document.getElementById("editCatFromPiano"),
    pianoEmptyState: document.getElementById("pianoEmptyState"),
    backToRecsFromEmpty: document.getElementById("backToRecsFromEmpty"),
    pianoWorkspace: document.getElementById("pianoWorkspace"),
    pianoPlaylistCount: document.getElementById("pianoPlaylistCount"),
    pianoSearchInput: document.getElementById("pianoSearchInput"),
    pianoSongList: document.getElementById("pianoSongList"),
    pianoSongThumbWrap: document.getElementById("pianoSongThumbWrap"),
    pianoSongTitle: document.getElementById("pianoSongTitle"),
    pianoSongArtist: document.getElementById("pianoSongArtist"),
    pianoAudioModeBadge: document.getElementById("pianoAudioModeBadge"),
    pianoScore: document.getElementById("pianoScore"),
    pianoCombo: document.getElementById("pianoCombo"),
    pianoAccuracy: document.getElementById("pianoAccuracy"),
    pianoCanvas: document.getElementById("pianoCanvas"),
    pianoOverlay: document.getElementById("pianoOverlay"),
    pianoOverlayBadge: document.getElementById("pianoOverlayBadge"),
    pianoOverlayTitle: document.getElementById("pianoOverlayTitle"),
    pianoOverlayDesc: document.getElementById("pianoOverlayDesc"),
    pianoResultMetrics: document.getElementById("pianoResultMetrics"),
    resMastery: document.getElementById("resMastery"),
    resRank: document.getElementById("resRank"),
    resCombo: document.getElementById("resCombo"),
    startPianoBtn: document.getElementById("startPianoBtn"),
    stopPianoBtn: document.getElementById("stopPianoBtn"),
    pianoSongDock: document.getElementById("pianoSongDock"),

    // Sticky In-Site Player
    inSitePlayer: document.getElementById("inSitePlayer"),
    playerThumbWrap: document.getElementById("playerThumbWrap"),
    playerKicker: document.getElementById("playerKicker"),
    playerTitle: document.getElementById("playerTitle"),
    playerArtist: document.getElementById("playerArtist"),
    playerYoutubeEmbed: document.getElementById("playerYoutubeEmbed"),
    playerSpotifyEmbed: document.getElementById("playerSpotifyEmbed"),
    playerAudioEl: document.getElementById("playerAudioEl"),
    playerFallbackMsg: document.getElementById("playerFallbackMsg"),
    closePlayerBtn: document.getElementById("closePlayerBtn"),
  };

  // =========================================================================
  // Web Audio Synth for Hop & Piano Tiles Notes
  // =========================================================================
  let audioCtx = null;
  function getAudioCtx() {
    const AudioContextCls = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCls) return null;
    if (!audioCtx) audioCtx = new AudioContextCls();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  let hopMusicStep = 0;
  function playHopSound(type) {
    if (!state.sfxEnabled) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const melody = [523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 659.25];
      const bass = [130.81, 130.81, 164.81, 174.61, 196.0, 174.61, 146.83, 196.0];

      if (type === "jump") {
        const note = melody[hopMusicStep % melody.length];
        const root = bass[hopMusicStep % bass.length];
        hopMusicStep += 1;

        const lead = ctx.createOscillator();
        const leadGain = ctx.createGain();
        lead.type = "triangle";
        lead.frequency.setValueAtTime(note * 0.85, now);
        lead.frequency.exponentialRampToValueAtTime(note, now + 0.08);
        leadGain.gain.setValueAtTime(0.085, now);
        leadGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        lead.connect(leadGain);
        leadGain.connect(ctx.destination);
        lead.start(now);
        lead.stop(now + 0.25);

        const pad = ctx.createOscillator();
        const padGain = ctx.createGain();
        pad.type = "sine";
        pad.frequency.setValueAtTime(root, now);
        padGain.gain.setValueAtTime(0.06, now);
        padGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        pad.connect(padGain);
        padGain.connect(ctx.destination);
        pad.start(now);
        pad.stop(now + 0.35);
      } else {
        const harmony = melody[(hopMusicStep + 1) % melody.length];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(harmony * 0.75, now);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.17);
      }
    } catch {
      // ignore
    }
  }

  function playGrandPianoNote(freq, durationSec = 0.65, volume = 0.14) {
    if (!state.sfxEnabled) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.6), now + durationSec);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(volume, now + 0.012);
      masterGain.gain.exponentialRampToValueAtTime(volume * 0.35, now + durationSec * 0.28);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Fundamental + 2nd & 3rd piano string harmonics
      const partials = [
        { mult: 1, type: "triangle", gain: 0.7 },
        { mult: 2, type: "sine", gain: 0.28 },
        { mult: 3, type: "sine", gain: 0.12 },
      ];
      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(freq * p.mult, now);
        g.gain.setValueAtTime(p.gain, now);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + durationSec + 0.04);
      });
    } catch {
      // ignore
    }
  }

  let backingTimer = null;
  let backingStep = 0;
  function stopBackingGroove() {
    if (backingTimer) {
      clearInterval(backingTimer);
      backingTimer = null;
    }
  }

  function hashSongSeed(str) {
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function getSongScaleAndRoots(track) {
    const valence = Number(track?.valence ?? 0.55);
    const seed = hashSongSeed(String(track?.name || "Song"));
    const shiftSemis = (seed % 7) - 3; // Transpose subtly per song
    const factor = Math.pow(2, shiftSemis / 12);

    const majorScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25].map((f) => f * factor);
    const minorScale = [261.63, 293.66, 311.13, 392.0, 415.3, 523.25, 587.33, 622.25].map((f) => f * factor);
    const majorRoots = [130.81, 174.61, 196.0, 146.83].map((f) => f * factor);
    const minorRoots = [130.81, 155.56, 174.61, 196.0].map((f) => f * factor);

    return {
      scale: valence >= 0.45 ? majorScale : minorScale,
      roots: valence >= 0.45 ? majorRoots : minorRoots,
      seed,
    };
  }

  function startSoloPianoArrangement(track) {
    stopBackingGroove();
    if (!state.sfxEnabled) return;
    const bpm = Math.max(75, Math.min(175, Number(track?.tempo || 120)));
    const eighthMs = Math.max(180, Math.min(420, Math.round((60 / bpm) * 500)));
    const { roots, seed } = getSongScaleAndRoots(track);
    const arpPattern = seed % 2 === 0 ? [1, 1.5, 2, 2.5] : [1, 2, 1.5, 3];
    backingStep = 0;

    const triggerPianoStep = () => {
      if (!state.sfxEnabled || !pianoGame.running) return;
      const step = backingStep;
      backingStep += 1;
      const chordIdx = Math.floor(step / 4) % roots.length;
      const root = roots[chordIdx];

      // Left-hand grand piano arpeggio accompaniment
      const freq = root * arpPattern[step % arpPattern.length];
      playGrandPianoNote(freq, 0.72, step % 4 === 0 ? 0.1 : 0.065);
    };

    triggerPianoStep();
    backingTimer = setInterval(triggerPianoStep, eighthMs);
  }

  function playPianoNote(laneIdx, track, stepIdx = 0, quiet = false) {
    const { scale, seed } = getSongScaleAndRoots(track);
    const offset = (seed + laneIdx * 2 + (stepIdx % 2)) % scale.length;
    playGrandPianoNote(scale[offset], 0.6, quiet ? 0.075 : 0.15);
  }

  function playMissBuzz() {
    if (!state.sfxEnabled) return;
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // ignore
    }
  }

  // =========================================================================
  // Shared Customizable Matte Cat Renderer (Avatar Studio, 3D Game, Piano)
  // =========================================================================
  function shadeHex(hex, amt) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (num & 255) + amt));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function isDarkCoat(hex) {
    const clean = (hex || "#e6ecf3").replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 135;
  }

  function drawCatAvatar(ctx, cx, cy, r, opts = {}) {
    const cat = opts.cat || state.cat;
    const squashY = opts.squashY || 0;
    const isJumping = Boolean(opts.isJumping);
    const happy = Boolean(opts.happy);
    const blinking = Boolean(opts.blinking);
    const accentColor = opts.accentColor || "#2cc2ff";
    const timeMs = opts.timeMs || performance.now();

    const scaleY = 1 + squashY;
    const scaleX = 1 - squashY * 0.55;
    const rw = r * scaleX;
    const rh = r * scaleY;

    const baseCol = cat.color || "#e6ecf3";
    const darkerCol = shadeHex(baseCol, -28);
    const outlineCol = shadeHex(baseCol, -68);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
    ctx.shadowBlur = 4;

    // Tail
    const tailWag = Math.sin(timeMs * 0.0055) * rw * 0.14;
    ctx.strokeStyle = darkerCol;
    ctx.lineWidth = Math.max(3, r * 0.16);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rw * 0.65, rh * 0.45);
    ctx.quadraticCurveTo(rw * 1.15, rh * 0.15 + tailWag, rw * 0.96, -rh * 0.25 + tailWag);
    ctx.stroke();

    // Pointed cat ears
    const drawEar = (side) => {
      ctx.fillStyle = baseCol;
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = Math.max(1.2, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(side * rw * 0.24, -rh * 0.72);
      ctx.lineTo(side * rw * 0.78, -rh * 1.18);
      ctx.lineTo(side * rw * 0.85, -rh * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#e898ad";
      ctx.beginPath();
      ctx.moveTo(side * rw * 0.35, -rh * 0.69);
      ctx.lineTo(side * rw * 0.69, -rh * 1.0);
      ctx.lineTo(side * rw * 0.73, -rh * 0.44);
      ctx.closePath();
      ctx.fill();
    };
    drawEar(-1);
    drawEar(1);

    // Paws
    const footOffset = isJumping ? rh * 0.16 : 0;
    ctx.fillStyle = darkerCol;
    ctx.beginPath();
    ctx.ellipse(-rw * 0.4, rh * 0.86 + footOffset, rw * 0.21, rh * 0.13, isJumping ? 0.25 : 0, 0, Math.PI * 2);
    ctx.ellipse(rw * 0.4, rh * 0.86 + footOffset, rw * 0.21, rh * 0.13, isJumping ? -0.25 : 0, 0, Math.PI * 2);
    ctx.fill();

    // Main matte cat body
    const bodyGrad = ctx.createLinearGradient(0, -rh, 0, rh);
    bodyGrad.addColorStop(0, baseCol);
    bodyGrad.addColorStop(1, darkerCol);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fur Patterns clipped to body (adaptive high-contrast for every coat colour)
    if (cat.pattern && cat.pattern !== "solid") {
      const darkCoat = isDarkCoat(baseCol);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, rw, rh * 0.92, 0, 0, Math.PI * 2);
      ctx.clip();

      if (cat.pattern === "tabby") {
        ctx.fillStyle = darkCoat ? "rgba(235, 242, 250, 0.5)" : "rgba(35, 45, 58, 0.55)";
        [-0.22, 0, 0.22].forEach((ox) => {
          ctx.fillRect(rw * ox - r * 0.055, -rh * 0.92, r * 0.11, rh * 0.36);
        });
        ctx.fillRect(-rw, -rh * 0.06, rw * 0.44, rh * 0.12);
        ctx.fillRect(rw * 0.56, -rh * 0.06, rw * 0.44, rh * 0.12);
      } else if (cat.pattern === "tuxedo") {
        ctx.fillStyle = "#1d2532";
        ctx.beginPath();
        ctx.ellipse(-rw * 0.68, rh * 0.45, rw * 0.5, rh * 0.65, 0.25, 0, Math.PI * 2);
        ctx.ellipse(rw * 0.68, rh * 0.45, rw * 0.5, rh * 0.65, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f7f9fc";
        ctx.beginPath();
        ctx.ellipse(0, rh * 0.5, rw * 0.44, rh * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (cat.pattern === "calico") {
        ctx.fillStyle = "#e89448";
        ctx.beginPath();
        ctx.ellipse(-rw * 0.55, -rh * 0.45, rw * 0.44, rh * 0.34, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#322826";
        ctx.beginPath();
        ctx.ellipse(rw * 0.58, rh * 0.32, rw * 0.42, rh * 0.38, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f8f4eb";
        ctx.beginPath();
        ctx.ellipse(-rw * 0.38, rh * 0.48, rw * 0.34, rh * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (cat.pattern === "siamese") {
        ctx.fillStyle = darkCoat ? "rgba(244, 232, 216, 0.72)" : "rgba(74, 54, 46, 0.72)";
        ctx.beginPath();
        ctx.ellipse(0, rh * 0.05, rw * 0.52, rh * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Collar / Neck Accessory
    if (cat.collar === "bell") {
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(2.5, r * 0.1);
      ctx.beginPath();
      ctx.arc(0, rh * 0.24, rw * 0.68, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();

      ctx.fillStyle = "#ffbe2e";
      ctx.beginPath();
      ctx.arc(0, rh * 0.56, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.collar === "bowtie") {
      ctx.fillStyle = "#ff3b4e";
      ctx.beginPath();
      ctx.moveTo(0, rh * 0.45);
      ctx.lineTo(-rw * 0.34, rh * 0.3);
      ctx.lineTo(-rw * 0.34, rh * 0.6);
      ctx.closePath();
      ctx.moveTo(0, rh * 0.45);
      ctx.lineTo(rw * 0.34, rh * 0.3);
      ctx.lineTo(rw * 0.34, rh * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(0, rh * 0.45, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.collar === "scarf") {
      ctx.fillStyle = "#22b563";
      ctx.beginPath();
      ctx.ellipse(0, rh * 0.42, rw * 0.72, rh * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(rw * 0.22, rh * 0.42, rw * 0.24, rh * 0.45);
    } else if (cat.collar === "bandana") {
      ctx.fillStyle = "#2cc2ff";
      ctx.beginPath();
      ctx.moveTo(-rw * 0.58, rh * 0.34);
      ctx.lineTo(rw * 0.58, rh * 0.34);
      ctx.lineTo(0, rh * 0.82);
      ctx.closePath();
      ctx.fill();
    } else if (cat.collar === "chain") {
      ctx.strokeStyle = "#f2be3d";
      ctx.lineWidth = Math.max(3, r * 0.11);
      ctx.setLineDash([r * 0.12, r * 0.06]);
      ctx.beginPath();
      ctx.arc(0, rh * 0.24, rw * 0.68, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (cat.collar === "lei") {
      const flowerCols = ["#ff5c8a", "#ffbe2e", "#2cc2ff", "#22e574", "#ff5c8a"];
      flowerCols.forEach((fc, idx) => {
        const ang = Math.PI * (0.22 + idx * 0.14);
        const fx = Math.cos(ang) * rw * 0.66;
        const fy = rh * 0.22 + Math.sin(ang) * rh * 0.46;
        ctx.fillStyle = fc;
        ctx.beginPath();
        ctx.arc(fx, fy, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Rosy cheeks
    ctx.fillStyle = "rgba(235, 118, 145, 0.45)";
    ctx.beginPath();
    ctx.ellipse(-rw * 0.52, rh * 0.12, rw * 0.14, rh * 0.08, 0, 0, Math.PI * 2);
    ctx.ellipse(rw * 0.52, rh * 0.12, rw * 0.14, rh * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Whiskers
    ctx.strokeStyle = outlineCol;
    ctx.lineWidth = Math.max(1.2, r * 0.04);
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(side * rw * 0.55, rh * 0.04);
      ctx.lineTo(side * rw * 0.96, -rh * 0.02);
      ctx.moveTo(side * rw * 0.56, rh * 0.14);
      ctx.lineTo(side * rw * 0.96, rh * 0.16);
      ctx.stroke();
    });

    // Eyes (happy ^ ^ on landing, blink, or custom eye expression)
    const eyeX = rw * 0.34;
    const eyeY = -rh * 0.08;
    const eyeStyle = cat.eyes || "sparkle";
    if (happy) {
      ctx.strokeStyle = "#141d29";
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = "round";
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.arc(side * eyeX, eyeY + rh * 0.04, r * 0.15, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      });
    } else if (blinking) {
      ctx.strokeStyle = "#141d29";
      ctx.lineWidth = Math.max(2, r * 0.08);
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.moveTo(side * eyeX - r * 0.12, eyeY);
        ctx.lineTo(side * eyeX + r * 0.12, eyeY);
        ctx.stroke();
      });
    } else if (eyeStyle === "sleepy") {
      ctx.strokeStyle = "#141d29";
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = "round";
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.arc(side * eyeX, eyeY - rh * 0.02, r * 0.14, 0.15, Math.PI - 0.15);
        ctx.stroke();
      });
    } else if (eyeStyle === "wink") {
      ctx.fillStyle = "#141d29";
      ctx.beginPath();
      ctx.ellipse(-eyeX, eyeY, r * 0.13, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2f6fa";
      ctx.beginPath();
      ctx.arc(-eyeX - r * 0.04, eyeY - r * 0.05, r * 0.045, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#141d29";
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY + rh * 0.04, r * 0.14, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (eyeStyle === "heart") {
      ctx.fillStyle = "#e63956";
      [-1, 1].forEach((side) => {
        const hx = side * eyeX;
        const hy = eyeY;
        const hs = r * 0.14;
        ctx.beginPath();
        ctx.moveTo(hx, hy + hs * 0.7);
        ctx.bezierCurveTo(hx - hs * 1.3, hy - hs * 0.2, hx - hs * 0.6, hy - hs * 1.1, hx, hy - hs * 0.35);
        ctx.bezierCurveTo(hx + hs * 0.6, hy - hs * 1.1, hx + hs * 1.3, hy - hs * 0.2, hx, hy + hs * 0.7);
        ctx.fill();
      });
    } else if (eyeStyle === "fierce") {
      [-1, 1].forEach((side) => {
        ctx.fillStyle = "#141d29";
        ctx.beginPath();
        ctx.ellipse(side * eyeX, eyeY + r * 0.02, r * 0.13, r * 0.15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#141d29";
        ctx.lineWidth = Math.max(2, r * 0.075);
        ctx.beginPath();
        ctx.moveTo(side * eyeX - side * r * 0.18, eyeY - r * 0.2);
        ctx.lineTo(side * eyeX + side * r * 0.16, eyeY - r * 0.09);
        ctx.stroke();
      });
    } else {
      [-1, 1].forEach((side) => {
        ctx.fillStyle = "#141d29";
        ctx.beginPath();
        ctx.ellipse(side * eyeX, eyeY, r * 0.13, r * 0.17, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f2f6fa";
        ctx.beginPath();
        ctx.arc(side * eyeX - r * 0.04, eyeY - r * 0.05, r * 0.045, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Sunglasses / Eyewear (semi-translucent tinted lenses so Eye Expressions always remain visible!)
    if (cat.glasses === "shades") {
      ctx.fillStyle = "rgba(12, 18, 28, 0.48)";
      ctx.strokeStyle = "#dce6f2";
      ctx.lineWidth = Math.max(1.8, r * 0.055);
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.roundRect(side * eyeX - r * 0.24, eyeY - r * 0.15, r * 0.48, r * 0.3, r * 0.07);
        ctx.fill();
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(-eyeX + r * 0.24, eyeY - r * 0.03);
      ctx.lineTo(eyeX - r * 0.24, eyeY - r * 0.03);
      ctx.stroke();
    } else if (cat.glasses === "round") {
      ctx.strokeStyle = "#ffbe2e";
      ctx.lineWidth = Math.max(2, r * 0.065);
      [-1, 1].forEach((side) => {
        ctx.fillStyle = "rgba(44, 194, 255, 0.16)";
        ctx.beginPath();
        ctx.arc(side * eyeX, eyeY, r * 0.23, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(-eyeX + r * 0.23, eyeY);
      ctx.lineTo(eyeX - r * 0.23, eyeY);
      ctx.stroke();
    } else if (cat.glasses === "visor") {
      ctx.fillStyle = "rgba(44, 194, 255, 0.34)";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.8, r * 0.055);
      ctx.beginPath();
      ctx.roundRect(-rw * 0.62, eyeY - r * 0.16, rw * 1.24, r * 0.32, r * 0.09);
      ctx.fill();
      ctx.stroke();
    } else if (cat.glasses === "stars") {
      ctx.fillStyle = "rgba(255, 190, 46, 0.3)";
      ctx.strokeStyle = "#ffbe2e";
      ctx.lineWidth = Math.max(1.8, r * 0.055);
      [-1, 1].forEach((side) => {
        const sx = side * eyeX;
        const sy = eyeY;
        ctx.beginPath();
        for (let k = 0; k < 10; k += 1) {
          const rad = k % 2 === 0 ? r * 0.28 : r * 0.13;
          const ang = (Math.PI / 5) * k - Math.PI / 2;
          const px = sx + Math.cos(ang) * rad;
          const py = sy + Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    } else if (cat.glasses === "hearts") {
      ctx.fillStyle = "rgba(255, 79, 123, 0.32)";
      ctx.strokeStyle = "#ff6b93";
      ctx.lineWidth = Math.max(1.8, r * 0.055);
      [-1, 1].forEach((side) => {
        const hx = side * eyeX;
        const hy = eyeY;
        const hs = r * 0.24;
        ctx.beginPath();
        ctx.moveTo(hx, hy + hs * 0.75);
        ctx.bezierCurveTo(hx - hs * 1.3, hy - hs * 0.2, hx - hs * 0.65, hy - hs * 1.1, hx, hy - hs * 0.35);
        ctx.bezierCurveTo(hx + hs * 0.65, hy - hs * 1.1, hx + hs * 1.3, hy - hs * 0.2, hx, hy + hs * 0.75);
        ctx.fill();
        ctx.stroke();
      });
    } else if (cat.glasses === "monocle") {
      ctx.strokeStyle = "#f2be3d";
      ctx.lineWidth = Math.max(2, r * 0.065);
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, r * 0.23, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(eyeX + r * 0.23, eyeY + r * 0.06);
      ctx.quadraticCurveTo(eyeX + r * 0.32, eyeY + rh * 0.45, eyeX + r * 0.15, rh * 0.65);
      ctx.stroke();
    }

    // Nose & Mouth
    ctx.fillStyle = "#e07a93";
    ctx.beginPath();
    ctx.arc(0, rh * 0.05, r * 0.06, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#16202c";
    ctx.lineWidth = Math.max(1.6, r * 0.07);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(-r * 0.06, rh * 0.14, r * 0.065, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.06, rh * 0.14, r * 0.065, 0.1, Math.PI - 0.1);
    ctx.stroke();

    // Hats
    if (cat.hat === "crown") {
      ctx.fillStyle = "#ffbe2e";
      ctx.strokeStyle = "#8a600c";
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(-rw * 0.42, -rh * 0.78);
      ctx.lineTo(-rw * 0.48, -rh * 1.24);
      ctx.lineTo(-rw * 0.18, -rh * 1.0);
      ctx.lineTo(0, -rh * 1.32);
      ctx.lineTo(rw * 0.18, -rh * 1.0);
      ctx.lineTo(rw * 0.48, -rh * 1.24);
      ctx.lineTo(rw * 0.42, -rh * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (cat.hat === "cap") {
      ctx.fillStyle = "#2b7de9";
      ctx.beginPath();
      ctx.arc(0, -rh * 0.72, rw * 0.56, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#1c54a3";
      ctx.beginPath();
      ctx.ellipse(rw * 0.34, -rh * 0.72, rw * 0.52, rh * 0.12, 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.hat === "wizard") {
      ctx.fillStyle = "#4b389b";
      ctx.beginPath();
      ctx.moveTo(-rw * 0.58, -rh * 0.74);
      ctx.lineTo(rw * 0.05, -rh * 1.56);
      ctx.lineTo(rw * 0.58, -rh * 0.74);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#362575";
      ctx.beginPath();
      ctx.ellipse(0, -rh * 0.74, rw * 0.76, rh * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffbe2e";
      ctx.beginPath();
      ctx.arc(0, -rh * 1.08, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.hat === "beanie") {
      ctx.fillStyle = "#e04856";
      ctx.beginPath();
      ctx.arc(0, -rh * 0.72, rw * 0.54, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "#b52d3a";
      ctx.beginPath();
      ctx.roundRect(-rw * 0.58, -rh * 0.8, rw * 1.16, rh * 0.18, r * 0.08);
      ctx.fill();
      ctx.fillStyle = "#f4f8ff";
      ctx.beginPath();
      ctx.arc(0, -rh * 1.28, r * 0.17, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.hat === "headphones") {
      ctx.strokeStyle = "#2cc2ff";
      ctx.lineWidth = Math.max(3, r * 0.12);
      ctx.beginPath();
      ctx.arc(0, -rh * 0.14, rw * 0.96, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.fillStyle = "#18283c";
      ctx.strokeStyle = "#2cc2ff";
      ctx.lineWidth = Math.max(1.8, r * 0.06);
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.roundRect(side * rw * 0.92 - r * 0.14, -rh * 0.25, r * 0.28, rh * 0.52, r * 0.1);
        ctx.fill();
        ctx.stroke();
      });
    } else if (cat.hat === "tophat") {
      ctx.fillStyle = "#1a2230";
      ctx.strokeStyle = "#526682";
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.beginPath();
      ctx.roundRect(-rw * 0.42, -rh * 1.44, rw * 0.84, rh * 0.68, r * 0.06);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ff3b4e";
      ctx.fillRect(-rw * 0.42, -rh * 0.94, rw * 0.84, rh * 0.14);
      ctx.fillStyle = "#1a2230";
      ctx.beginPath();
      ctx.ellipse(0, -rh * 0.76, rw * 0.72, rh * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (cat.hat === "beret") {
      ctx.fillStyle = "#c93b5b";
      ctx.beginPath();
      ctx.ellipse(-rw * 0.08, -rh * 0.88, rw * 0.66, rh * 0.26, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#91233c";
      ctx.beginPath();
      ctx.arc(-rw * 0.12, -rh * 1.14, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.hat === "halo") {
      ctx.strokeStyle = "#ffbe2e";
      ctx.lineWidth = Math.max(3, r * 0.1);
      ctx.beginPath();
      ctx.ellipse(0, -rh * 1.24, rw * 0.52, rh * 0.14, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hand Prop (drawn beside left paw)
    if (cat.prop === "mic") {
      ctx.strokeStyle = "#334257";
      ctx.lineWidth = Math.max(3, r * 0.11);
      ctx.beginPath();
      ctx.moveTo(-rw * 0.92, rh * 0.45);
      ctx.lineTo(-rw * 1.08, -rh * 0.08);
      ctx.stroke();
      ctx.fillStyle = "#b8c7d9";
      ctx.beginPath();
      ctx.arc(-rw * 1.1, -rh * 0.16, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (cat.prop === "guitar") {
      ctx.save();
      ctx.translate(-rw * 0.95, rh * 0.22);
      ctx.rotate(-0.45);
      ctx.fillStyle = "#ff3b4e";
      ctx.beginPath();
      ctx.ellipse(0, rh * 0.24, r * 0.26, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a2518";
      ctx.fillRect(-r * 0.05, -rh * 0.55, r * 0.1, rh * 0.65);
      ctx.restore();
    } else if (cat.prop === "wand") {
      ctx.strokeStyle = "#9d6cff";
      ctx.lineWidth = Math.max(2.5, r * 0.08);
      ctx.beginPath();
      ctx.moveTo(-rw * 0.88, rh * 0.45);
      ctx.lineTo(-rw * 1.16, -rh * 0.25);
      ctx.stroke();
      ctx.fillStyle = "#ffbe2e";
      ctx.beginPath();
      for (let k = 0; k < 10; k += 1) {
        const rad = k % 2 === 0 ? r * 0.22 : r * 0.1;
        const ang = (Math.PI / 5) * k - Math.PI / 2;
        const px = -rw * 1.16 + Math.cos(ang) * rad;
        const py = -rh * 0.28 + Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (cat.prop === "boba") {
      ctx.fillStyle = "#e8c59e";
      ctx.strokeStyle = "#6e4e2e";
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.beginPath();
      ctx.roundRect(-rw * 1.18, rh * 0.02, r * 0.34, r * 0.46, r * 0.06);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#22e574";
      ctx.lineWidth = Math.max(2, r * 0.065);
      ctx.beginPath();
      ctx.moveTo(-rw * 1.0, rh * 0.02);
      ctx.lineTo(-rw * 0.94, -rh * 0.28);
      ctx.stroke();
    }

    ctx.restore();
  }

  // =========================================================================
  // Page 0: Cat Avatar Customization Studio
  // =========================================================================
  let syncAvatarControlsUI = () => {};

  function initAvatarStudio() {
    const canvas = el.catPreviewCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    function syncControlsUI() {
      el.catNameInput.value = state.cat.name;
      el.avatarNamePreview.textContent = (state.cat.name || "Mochi").toUpperCase();

      Array.from(el.colorOptions.querySelectorAll(".color-swatch")).forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.color === state.cat.color);
      });
      el.patternSelect.value = state.cat.pattern || "solid";
      el.eyesSelect.value = state.cat.eyes || "sparkle";
      el.hatSelect.value = state.cat.hat || "none";
      el.glassesSelect.value = state.cat.glasses || "none";
      el.collarSelect.value = state.cat.collar || "bell";
      el.propSelect.value = state.cat.prop || "none";
    }
    syncAvatarControlsUI = syncControlsUI;

    el.catNameInput.addEventListener("input", (e) => {
      const val = e.target.value.trim() || "Mochi";
      state.cat.name = val;
      el.avatarNamePreview.textContent = val.toUpperCase();
      saveCatConfig(state.cat);
    });

    el.colorOptions.addEventListener("click", (e) => {
      const btn = e.target.closest(".color-swatch");
      if (!btn) return;
      state.cat.color = btn.dataset.color;
      saveCatConfig(state.cat);
      syncControlsUI();
    });

    [
      [el.patternSelect, "pattern"],
      [el.eyesSelect, "eyes"],
      [el.hatSelect, "hat"],
      [el.glassesSelect, "glasses"],
      [el.collarSelect, "collar"],
      [el.propSelect, "prop"],
    ].forEach(([selectEl, key]) => {
      selectEl.addEventListener("change", (e) => {
        state.cat[key] = e.target.value;
        saveCatConfig(state.cat);
        syncControlsUI();
      });
    });

    el.resetCatBtn.addEventListener("click", () => {
      state.cat = { ...DEFAULT_CAT };
      saveCatConfig(state.cat);
      syncControlsUI();
    });

    el.randomizeCatBtn.addEventListener("click", () => {
      const colors = ["#e6ecf3", "#f2b279", "#6b7788", "#c6b2e8", "#9be0c5", "#324156", "#f6d57a", "#f2a7be", "#8ec8f5", "#966b52"];
      const patterns = ["solid", "tabby", "tuxedo", "calico", "siamese"];
      const eyesList = ["sparkle", "sleepy", "wink", "heart", "fierce"];
      const hats = ["none", "crown", "cap", "wizard", "beanie", "headphones", "tophat", "beret", "halo"];
      const glasses = ["none", "shades", "stars", "round", "visor", "hearts", "monocle"];
      const collars = ["bell", "bowtie", "scarf", "bandana", "chain", "lei", "none"];
      const props = ["none", "mic", "guitar", "wand", "boba"];
      state.cat.color = colors[Math.floor(Math.random() * colors.length)];
      state.cat.pattern = patterns[Math.floor(Math.random() * patterns.length)];
      state.cat.eyes = eyesList[Math.floor(Math.random() * eyesList.length)];
      state.cat.hat = hats[Math.floor(Math.random() * hats.length)];
      state.cat.glasses = glasses[Math.floor(Math.random() * glasses.length)];
      state.cat.collar = collars[Math.floor(Math.random() * collars.length)];
      state.cat.prop = props[Math.floor(Math.random() * props.length)];
      saveCatConfig(state.cat);
      syncControlsUI();
    });

    el.enterAppBtn.addEventListener("click", () => {
      const cleaned = el.catNameInput.value.trim() || "Mochi";
      state.cat.name = cleaned;
      saveCatConfig(state.cat);
      showPage("piano");
    });

    el.backFromAvatarBtn.addEventListener("click", () => showPage("recommend"));

    syncControlsUI();

    let blinkTimer = 2.4;
    let lastT = performance.now();
    function renderPreview(now) {
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;

      if (state.currentPage === "avatar") {
        blinkTimer -= dt;
        const isBlinking = blinkTimer <= 0 && blinkTimer > -0.14;
        if (blinkTimer <= -0.14) blinkTimer = 2.2 + Math.random() * 2.2;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Subtle grid backdrop inside avatar frame
        ctx.strokeStyle = "rgba(44, 194, 255, 0.12)";
        ctx.lineWidth = 1;
        for (let x = 0; x <= canvas.width; x += 30) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, canvas.height);
          ctx.stroke();
        }
        for (let y = 0; y <= canvas.height; y += 30) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(canvas.width, y);
          ctx.stroke();
        }

        const bob = Math.sin(now * 0.004) * 5;
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.beginPath();
        ctx.ellipse(150, 232, 62, 14, 0, 0, Math.PI * 2);
        ctx.fill();

        drawCatAvatar(ctx, 150, 165 + bob, 68, {
          cat: state.cat,
          blinking: isBlinking,
          timeMs: now,
          accentColor: "#2cc2ff",
        });
      }
      requestAnimationFrame(renderPreview);
    }
    requestAnimationFrame(renderPreview);
  }

  // =========================================================================
  // 3D Perspective Wireframe Corridor & Spacebar Cat Game Background
  // =========================================================================
  let triggerCreatureHop = () => {};

  function init3DGridRoom() {
    const canvas = el.canvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let targetMouseX = 0;
    let targetMouseY = 0;
    let camX = 0;
    let camY = 0;
    let gridScrollSteps = 0;
    let lastTime = performance.now();

    const TUNNEL_W = 1.65;
    const TUNNEL_H = 1.05;
    const Z_NEAR = 0.55;
    const Z_FAR = 14.0;
    const DEPTH_STEPS = 18;
    const GRID_COLS = 14;
    const GRID_ROWS = 10;
    const STEP_SIZE = (Z_FAR - Z_NEAR) / DEPTH_STEPS;
    const BLOCK_SPACING = STEP_SIZE * 1.45;
    const BASE_Z = 2.05;
    const BLOCK_HEIGHT = 0.09;

    const BLOCK_PALETTE = [
      { main: "#2cc2ff", dark: "#115478", glow: "rgba(44, 194, 255, 0.65)" },
      { main: "#22e574", dark: "#0e6635", glow: "rgba(34, 229, 116, 0.65)" },
      { main: "#ffbe2e", dark: "#7c5508", glow: "rgba(255, 190, 46, 0.65)" },
      { main: "#ff3b4e", dark: "#781320", glow: "rgba(255, 59, 78, 0.65)" },
    ];

    function colToX(col) {
      return -TUNNEL_W + (col / GRID_COLS) * (TUNNEL_W * 2);
    }

    function colCenterX(col) {
      return colToX(col + 0.5);
    }

    function nextLaneCol(prevCol) {
      const offsets = [-2, -1, 1, 2].filter((d) => prevCol + d >= 3 && prevCol + d <= GRID_COLS - 4);
      return prevCol + offsets[Math.floor(Math.random() * offsets.length)];
    }

    const blocks = [];
    let seedCol = 6;
    for (let i = 0; i < 9; i += 1) {
      blocks.push({ col: seedCol, colorIdx: i % BLOCK_PALETTE.length });
      seedCol = nextLaneCol(seedCol);
    }

    const creature = {
      jumping: false,
      queuedJump: false,
      progress: 0,
      duration: 0.38,
      fromCol: blocks[0].col,
      toCol: blocks[1].col,
      happyTimer: 0,
      blinkTimer: 2.5,
      squish: 0,
    };

    const particles = [];
    const ripples = [];

    const wallTrails = [
      { wall: "top", u: 0.48, len: 2.2, z: 2.2, speed: 1.3, color: "#ffbe2e" },
      { wall: "top", u: 0.34, len: 1.6, z: 7.4, speed: 1.7, color: "#ffbe2e" },
      { wall: "left", u: 0.45, len: 2.3, z: 3.1, speed: 1.4, color: "#22e574" },
      { wall: "left", u: 0.25, len: 1.5, z: 8.8, speed: 1.8, color: "#22e574" },
      { wall: "right", u: 0.42, len: 2.4, z: 2.8, speed: 1.35, color: "#ff3b4e" },
      { wall: "right", u: 0.68, len: 1.7, z: 7.9, speed: 1.65, color: "#ff3b4e" },
    ];

    function startJump() {
      if (state.currentPage === "piano") return;
      if (creature.jumping) {
        creature.queuedJump = true;
        return;
      }
      creature.jumping = true;
      creature.queuedJump = false;
      creature.progress = 0;
      creature.fromCol = blocks[0].col;
      creature.toCol = blocks[1].col;
      creature.squish = -0.24;
      playHopSound("jump");
    }

    triggerCreatureHop = startJump;

    function spawnLandingEffects(x, y, z, colorObj) {
      ripples.push({ x, y, z, radius: 0.06, alpha: 0.9, color: colorObj.main });
      for (let i = 0; i < 12; i += 1) {
        const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
        const speed = 0.6 + Math.random() * 1.0;
        particles.push({
          x,
          y: y - 0.04,
          z,
          vx: Math.cos(angle) * speed,
          vy: -(0.6 + Math.random() * 0.8),
          vz: Math.sin(angle) * speed * 0.4,
          life: 1,
          color: colorObj.main,
          size: 2.5 + Math.random() * 2,
        });
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", (e) => {
      targetMouseX = (e.clientX / Math.max(width, 1) - 0.5) * 0.28;
      targetMouseY = (e.clientY / Math.max(height, 1) - 0.5) * 0.18;
    });
    resize();

    function project(x, y, z) {
      const fov = Math.min(width, height) * 0.92;
      const scale = fov / Math.max(z, 0.15);
      return {
        x: width * 0.5 + (x - camX) * scale,
        y: height * 0.48 + (y - camY) * scale,
        scale,
      };
    }

    function drawQuad(p1, p2, p3, p4, fillStyle, strokeStyle) {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.stroke();
      }
    }

    function drawSteppingBlock(col, zCenter, colorObj, isCurrent, alphaFactor) {
      const x1 = colToX(col) + 0.014;
      const x2 = colToX(col + 1) - 0.014;
      const z1 = zCenter - 0.34;
      const z2 = zCenter + 0.34;
      if (z2 <= Z_NEAR || z1 >= Z_FAR) return;

      const yFloor = TUNNEL_H;
      const yTop = TUNNEL_H - BLOCK_HEIGHT - (isCurrent ? 0.015 : 0);

      const fTL = project(x1, yTop, z1);
      const fTR = project(x2, yTop, z1);
      const fBR = project(x2, yFloor, z1);
      const fBL = project(x1, yFloor, z1);

      const bTL = project(x1, yTop, z2);
      const bTR = project(x2, yTop, z2);
      const bBR = project(x2, yFloor, z2);
      const bBL = project(x1, yFloor, z2);

      ctx.save();
      ctx.globalAlpha = alphaFactor;

      if (camX < x1) {
        drawQuad(fTL, bTL, bBL, fBL, colorObj.dark, "rgba(255,255,255,0.22)");
      } else if (camX > x2) {
        drawQuad(fTR, bTR, bBR, fBR, colorObj.dark, "rgba(255,255,255,0.22)");
      }

      drawQuad(fTL, fTR, fBR, fBL, colorObj.dark, "rgba(255,255,255,0.28)");
      drawQuad(fTL, fTR, bTR, bTL, colorObj.main, "#ffffff");
      ctx.restore();
    }

    function drawFrame(now) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      camX += (targetMouseX - camX) * 0.08;
      camY += (targetMouseY - camY) * 0.08;

      if (state.gridActive) {
        wallTrails.forEach((tr) => {
          tr.z -= dt * tr.speed * state.warpBoost;
          if (tr.z + tr.len < Z_NEAR) tr.z = Z_FAR;
        });
      }

      let jumpEase = 0;
      let jumpArcHeight = 0;
      if (creature.jumping) {
        creature.progress = Math.min(1, creature.progress + dt / creature.duration);
        const t = creature.progress;
        jumpEase = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        jumpArcHeight = Math.sin(t * Math.PI) * 0.58;
        creature.squish = Math.sin(t * Math.PI) * 0.22;

        if (t >= 1) {
          creature.jumping = false;
          creature.progress = 0;
          creature.squish = -0.26;
          creature.happyTimer = 0.34;
          gridScrollSteps = (gridScrollSteps + BLOCK_SPACING / STEP_SIZE) % 1.0;

          blocks.shift();
          const lastBlock = blocks[blocks.length - 1];
          blocks.push({
            col: nextLaneCol(lastBlock.col),
            colorIdx: (lastBlock.colorIdx + 1) % BLOCK_PALETTE.length,
          });

          const landedColor = BLOCK_PALETTE[blocks[0].colorIdx];
          playHopSound("land");
          spawnLandingEffects(colCenterX(blocks[0].col), TUNNEL_H - BLOCK_HEIGHT, BASE_Z, landedColor);

          if (creature.queuedJump) startJump();
        }
      } else {
        creature.squish *= Math.pow(0.002, dt);
      }

      if (creature.happyTimer > 0) creature.happyTimer = Math.max(0, creature.happyTimer - dt);
      creature.blinkTimer -= dt;
      const isBlinking = creature.blinkTimer <= 0 && creature.blinkTimer > -0.13;
      if (creature.blinkTimer <= -0.13) creature.blinkTimer = 2.2 + Math.random() * 2.4;

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        20,
        width * 0.5,
        height * 0.48,
        Math.max(width, height) * 0.78
      );
      const isPianoTheme = state.currentPage === "piano" || state.currentPage === "avatar";
      if (isPianoTheme) {
        bgGrad.addColorStop(0, "#0b141c");
        bgGrad.addColorStop(0.55, "#05090e");
        bgGrad.addColorStop(1, "#020407");
      } else {
        bgGrad.addColorStop(0, "#090a0d");
        bgGrad.addColorStop(0.55, "#040507");
        bgGrad.addColorStop(1, "#010102");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const nTL = project(-TUNNEL_W, -TUNNEL_H, Z_NEAR);
      const nTR = project(TUNNEL_W, -TUNNEL_H, Z_NEAR);
      const nBR = project(TUNNEL_W, TUNNEL_H, Z_NEAR);
      const nBL = project(-TUNNEL_W, TUNNEL_H, Z_NEAR);

      const fTL = project(-TUNNEL_W, -TUNNEL_H, Z_FAR);
      const fTR = project(TUNNEL_W, -TUNNEL_H, Z_FAR);
      const fBR = project(TUNNEL_W, TUNNEL_H, Z_FAR);
      const fBL = project(-TUNNEL_W, TUNNEL_H, Z_FAR);

      if (isPianoTheme) {
        const topGrad = ctx.createLinearGradient(0, 0, 0, fTL.y);
        topGrad.addColorStop(0, "rgba(255, 190, 46, 0.22)");
        topGrad.addColorStop(1, "rgba(255, 190, 46, 0.0)");
        drawQuad(nTL, nTR, fTR, fTL, topGrad);

        const botGrad = ctx.createLinearGradient(0, height, 0, fBL.y);
        botGrad.addColorStop(0, "rgba(44, 194, 255, 0.24)");
        botGrad.addColorStop(1, "rgba(44, 194, 255, 0.0)");
        drawQuad(nBL, nBR, fBR, fBL, botGrad);

        const leftGrad = ctx.createLinearGradient(0, 0, fTL.x, 0);
        leftGrad.addColorStop(0, "rgba(34, 229, 116, 0.22)");
        leftGrad.addColorStop(1, "rgba(34, 229, 116, 0.0)");
        drawQuad(nTL, fTL, fBL, nBL, leftGrad);

        const rightGrad = ctx.createLinearGradient(width, 0, fTR.x, 0);
        rightGrad.addColorStop(0, "rgba(255, 59, 78, 0.24)");
        rightGrad.addColorStop(1, "rgba(255, 59, 78, 0.0)");
        drawQuad(nTR, fTR, fBR, nBR, rightGrad);

        wallTrails.forEach((tr) => {
          const z1 = Math.max(Z_NEAR, tr.z);
          const z2 = Math.min(Z_FAR, tr.z + tr.len);
          if (z2 <= z1) return;
          const depthAlpha = Math.max(0.08, 1 - z1 / Z_FAR) * 0.5;
          ctx.save();
          ctx.globalAlpha = depthAlpha;
          if (tr.wall === "top") {
            const x1 = -TUNNEL_W + tr.u * (TUNNEL_W * 2);
            const x2 = x1 + (TUNNEL_W * 2) / GRID_COLS;
            drawQuad(project(x1, -TUNNEL_H, z1), project(x2, -TUNNEL_H, z1), project(x2, -TUNNEL_H, z2), project(x1, -TUNNEL_H, z2), tr.color);
          } else {
            const x = tr.wall === "left" ? -TUNNEL_W : TUNNEL_W;
            const y1 = -TUNNEL_H + tr.u * (TUNNEL_H * 2);
            const y2 = y1 + (TUNNEL_H * 2) / GRID_ROWS;
            drawQuad(project(x, y1, z1), project(x, y2, z1), project(x, y2, z2), project(x, y1, z2), tr.color);
          }
          ctx.restore();
        });
      }

      ctx.lineWidth = 1;
      for (let c = 0; c <= GRID_COLS; c += 1) {
        const x = -TUNNEL_W + (c / GRID_COLS) * (TUNNEL_W * 2);
        let pN = project(x, -TUNNEL_H, Z_NEAR);
        let pF = project(x, -TUNNEL_H, Z_FAR);
        let g = ctx.createLinearGradient(pN.x, pN.y, pF.x, pF.y);
        g.addColorStop(0, isPianoTheme ? "rgba(255, 220, 140, 0.44)" : "rgba(130, 140, 155, 0.22)");
        g.addColorStop(1, isPianoTheme ? "rgba(255, 190, 46, 0.04)" : "rgba(70, 75, 85, 0.02)");
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pF.x, pF.y);
        ctx.stroke();

        pN = project(x, TUNNEL_H, Z_NEAR);
        pF = project(x, TUNNEL_H, Z_FAR);
        g = ctx.createLinearGradient(pN.x, pN.y, pF.x, pF.y);
        g.addColorStop(0, isPianoTheme ? "rgba(130, 225, 255, 0.5)" : "rgba(140, 150, 165, 0.24)");
        g.addColorStop(1, isPianoTheme ? "rgba(44, 194, 255, 0.05)" : "rgba(70, 75, 85, 0.02)");
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pF.x, pF.y);
        ctx.stroke();
      }

      for (let r = 0; r <= GRID_ROWS; r += 1) {
        const y = -TUNNEL_H + (r / GRID_ROWS) * (TUNNEL_H * 2);
        let pN = project(-TUNNEL_W, y, Z_NEAR);
        let pF = project(-TUNNEL_W, y, Z_FAR);
        let g = ctx.createLinearGradient(pN.x, pN.y, pF.x, pF.y);
        g.addColorStop(0, isPianoTheme ? "rgba(140, 255, 185, 0.44)" : "rgba(120, 130, 145, 0.2)");
        g.addColorStop(1, isPianoTheme ? "rgba(34, 229, 116, 0.04)" : "rgba(70, 75, 85, 0.02)");
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pF.x, pF.y);
        ctx.stroke();

        pN = project(TUNNEL_W, y, Z_NEAR);
        pF = project(TUNNEL_W, y, Z_FAR);
        g = ctx.createLinearGradient(pN.x, pN.y, pF.x, pF.y);
        g.addColorStop(0, isPianoTheme ? "rgba(255, 145, 155, 0.46)" : "rgba(120, 130, 145, 0.2)");
        g.addColorStop(1, isPianoTheme ? "rgba(255, 59, 78, 0.04)" : "rgba(70, 75, 85, 0.02)");
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(pN.x, pN.y);
        ctx.lineTo(pF.x, pF.y);
        ctx.stroke();
      }

      const activeRingShift = (gridScrollSteps + (creature.jumping ? (BLOCK_SPACING / STEP_SIZE) * jumpEase : 0)) % 1.0;
      for (let i = 0; i <= DEPTH_STEPS; i += 1) {
        const z = Z_NEAR + i * STEP_SIZE - activeRingShift * STEP_SIZE;
        if (z < Z_NEAR || z > Z_FAR) continue;
        const alpha = Math.pow(1 - (z - Z_NEAR) / (Z_FAR - Z_NEAR), 1.35) * (isPianoTheme ? 0.42 : 0.24);
        const tl = project(-TUNNEL_W, -TUNNEL_H, z);
        const tr = project(TUNNEL_W, -TUNNEL_H, z);
        const br = project(TUNNEL_W, TUNNEL_H, z);
        const bl = project(-TUNNEL_W, TUNNEL_H, z);
        ctx.strokeStyle = isPianoTheme
          ? `rgba(215, 240, 255, ${alpha.toFixed(3)})`
          : `rgba(165, 175, 190, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(tl.x, tl.y);
        ctx.lineTo(tr.x, tr.y);
        ctx.lineTo(br.x, br.y);
        ctx.lineTo(bl.x, bl.y);
        ctx.closePath();
        ctx.stroke();
      }

      // Cat avatar & stepping blocks only appear for the Piano Tiles experience
      if (state.currentPage === "piano") {
        const blockShiftZ = creature.jumping ? BLOCK_SPACING * jumpEase : 0;
        for (let i = blocks.length - 1; i >= 0; i -= 1) {
          const blk = blocks[i];
          const bz = BASE_Z + i * BLOCK_SPACING - blockShiftZ;
          const alphaFactor = Math.max(0.15, Math.min(1, 1.1 - bz / Z_FAR));
          const isTargetOrCurrent = creature.jumping ? i === 1 : i === 0;
          drawSteppingBlock(blk.col, bz, BLOCK_PALETTE[blk.colorIdx], isTargetOrCurrent, alphaFactor);
        }

        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          const rp = ripples[i];
          rp.radius += dt * 1.1;
          rp.alpha -= dt * 2.1;
          if (rp.alpha <= 0) {
            ripples.splice(i, 1);
            continue;
          }
          const pCenter = project(rp.x, rp.y, rp.z);
          const rx = rp.radius * pCenter.scale;
          ctx.save();
          ctx.globalAlpha = Math.max(0, rp.alpha);
          ctx.strokeStyle = rp.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(pCenter.x, pCenter.y, rx, rx * 0.32, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        for (let i = particles.length - 1; i >= 0; i -= 1) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 2.2 * dt;
          pt.z += pt.vz * dt;
          pt.life -= dt * 1.9;
          if (pt.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          const pp = project(pt.x, pt.y, pt.z);
          ctx.save();
          ctx.globalAlpha = pt.life;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, pt.size * pt.life, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const curX = creature.jumping
          ? colCenterX(creature.fromCol) + (colCenterX(creature.toCol) - colCenterX(creature.fromCol)) * jumpEase
          : colCenterX(blocks[0].col);
        const idleBob = creature.jumping ? 0 : Math.abs(Math.sin(now * 0.0042)) * 0.045;
        const idleSquish = creature.jumping ? creature.squish : -Math.cos(now * 0.0084) * 0.045 + creature.squish;
        const creatureY = TUNNEL_H - BLOCK_HEIGHT - 0.015 - jumpArcHeight - idleBob;
        const creatureAura = creature.jumping
          ? BLOCK_PALETTE[blocks[1].colorIdx].main
          : BLOCK_PALETTE[blocks[0].colorIdx].main;

        const pCat = project(curX, creatureY, BASE_Z);
        const rCat = Math.max(12, pCat.scale * 0.145);

        const shadowP = project(curX, TUNNEL_H - BLOCK_HEIGHT - 0.01, BASE_Z);
        const shadowScale = Math.max(0.35, 1 - (jumpArcHeight + idleBob) * 1.1);
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
        ctx.beginPath();
        ctx.ellipse(shadowP.x, shadowP.y, rCat * 0.9 * shadowScale, rCat * 0.28 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        drawCatAvatar(pCat.x, pCat.y - rCat * (1 + idleSquish) * 0.92, rCat, {
          cat: state.cat,
          squashY: idleSquish,
          isJumping: creature.jumping,
          happy: creature.happyTimer > 0,
          blinking: isBlinking,
          accentColor: creatureAura,
          timeMs: now,
        });

        // Cat Name Label above cat
        ctx.save();
        ctx.font = '700 12px "Raleway", sans-serif';
        ctx.textAlign = "center";
        ctx.fillStyle = "#f4f8ff";
        ctx.fillText((state.cat.name || "Mochi").toUpperCase(), pCat.x, pCat.y - rCat * 2.45);
        ctx.restore();
      }

      requestAnimationFrame(drawFrame);
    }

    requestAnimationFrame(drawFrame);
  }

  // =========================================================================
  // Page Navigation
  // =========================================================================
  function showPage(pageName) {
    state.currentPage = pageName;
    el.avatarPage.classList.toggle("hidden", pageName !== "avatar");
    el.recommendPage.classList.toggle("hidden", pageName !== "recommend");
    el.pianoPage.classList.toggle("hidden", pageName !== "piano");
    document.body.classList.toggle("theme-piano", pageName === "piano" || pageName === "avatar");

    if (pageName === "avatar") {
      syncAvatarControlsUI();
    }

    if (pageName === "piano") {
      renderPianoPage();
    } else {
      stopPianoGame(false);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // =========================================================================
  // Page 1: Recommendations Logic
  // =========================================================================
  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showError(msg) {
    el.errorBanner.textContent = msg;
    el.errorBanner.classList.remove("hidden");
  }

  function clearError() {
    el.errorBanner.textContent = "";
    el.errorBanner.classList.add("hidden");
  }

  function getFilteredRecommendations() {
    if (!state.data || !Array.isArray(state.data.recommendations)) return [];
    let list = state.data.recommendations;

    if (state.searchQuery) {
      const q = state.searchQuery.toLowerCase();
      list = list.filter(
        (r) =>
          String(r["Recommended Song"] || "").toLowerCase().includes(q) ||
          String(r["Artist"] || "").toLowerCase().includes(q)
      );
    }

    return list;
  }

  const artworkPromiseCache = {};

  function createAlbumImgEl(imageUrl, thumbClass, fallbackClass) {
    const img = document.createElement("img");
    img.className = thumbClass;
    img.src = imageUrl;
    img.alt = "Album cover";
    img.loading = "lazy";
    img.onerror = () => {
      img.replaceWith(makeEl("div", fallbackClass, "\u266B"));
    };
    return img;
  }

  function resolveTrackArtwork(track) {
    if (!track) return Promise.resolve("");
    const norm = normalizeTrackItem(track);
    if (norm.image_url) return Promise.resolve(norm.image_url);
    const key = norm.track_id || `${norm.name.toLowerCase()}::${norm.artist.toLowerCase()}`;
    if (artworkPromiseCache[key]) return artworkPromiseCache[key];

    const params = new URLSearchParams({
      track_id: norm.track_id || "",
      song: norm.name || "",
      artist: norm.artist || "",
    });
    artworkPromiseCache[key] = fetch(`${API_BASE}/api/track-artwork?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : { image_url: "" }))
      .then((data) => {
        const url = data.image_url || "";
        if (url) track.image_url = url;
        return url;
      })
      .catch(() => "");
    return artworkPromiseCache[key];
  }

  function buildTrackThumb(imageUrl, thumbClass, fallbackClass, trackObj = null) {
    if (imageUrl) {
      return createAlbumImgEl(imageUrl, thumbClass, fallbackClass);
    }
    const placeholder = makeEl("div", fallbackClass, "\u266B");
    if (trackObj) {
      resolveTrackArtwork(trackObj).then((resolvedUrl) => {
        if (resolvedUrl && placeholder.isConnected) {
          placeholder.replaceWith(createAlbumImgEl(resolvedUrl, thumbClass, fallbackClass));
        }
      });
    }
    return placeholder;
  }

  function normalizeTrackItem(raw) {
    return {
      name: raw["Recommended Song"] || raw.name || "Unknown Song",
      artist: raw["Artist"] || raw.artist || "Unknown Artist",
      track_id: raw.track_id || "",
      image_url: raw.image_url || "",
      preview_url: raw.preview_url || "",
      spotify_link: raw["Spotify Link"] || raw.spotify_link || "#",
    };
  }

  let activePlayRequestId = 0;

  function resetInSiteMedia() {
    el.playerAudioEl.pause();
    el.playerAudioEl.removeAttribute("src");
    el.playerYoutubeEmbed.src = "about:blank";
    el.playerSpotifyEmbed.src = "about:blank";
    el.playerYoutubeEmbed.classList.add("hidden");
    el.playerSpotifyEmbed.classList.add("hidden");
    el.playerAudioEl.classList.add("hidden");
    el.playerFallbackMsg.classList.add("hidden");
  }

  function applyTrackAudioToPlayer(tr, songInfo) {
    resetInSiteMedia();
    if (songInfo && songInfo.youtube_video_id) {
      el.playerKicker.textContent = "PLAYING FULL SONG";
      el.playerYoutubeEmbed.src = `https://www.youtube.com/embed/${encodeURIComponent(
        songInfo.youtube_video_id
      )}?autoplay=1&rel=0`;
      el.playerYoutubeEmbed.classList.remove("hidden");
      return;
    }

    const previewUrl = tr.preview_url || (songInfo && songInfo.preview_url) || "";
    if (previewUrl) {
      el.playerKicker.textContent = "PLAYING AUDIO PREVIEW";
      el.playerAudioEl.src = previewUrl;
      el.playerAudioEl.classList.remove("hidden");
      el.playerAudioEl.play().catch(() => {});
      return;
    }

    if (tr.track_id) {
      el.playerKicker.textContent = "PLAYING SPOTIFY TRACK";
      el.playerSpotifyEmbed.src = `https://open.spotify.com/embed/track/${encodeURIComponent(tr.track_id)}?theme=0`;
      el.playerSpotifyEmbed.classList.remove("hidden");
      return;
    }

    el.playerKicker.textContent = "UNAVAILABLE";
    el.playerFallbackMsg.classList.remove("hidden");
  }

  async function playSongInSite(rawTrack) {
    const reqId = ++activePlayRequestId;
    const tr = normalizeTrackItem(rawTrack);
    el.playerThumbWrap.replaceChildren(buildTrackThumb(tr.image_url, "table-thumb", "table-thumb-fallback", rawTrack));
    el.playerTitle.textContent = tr.name;
    el.playerArtist.textContent = tr.artist;

    resetInSiteMedia();
    el.inSitePlayer.classList.remove("hidden");
    document.body.classList.add("has-player");

    const cacheKey = getTrackKey(tr);
    if (fullSongCache[cacheKey]) {
      applyTrackAudioToPlayer(tr, fullSongCache[cacheKey]);
      return;
    }

    el.playerKicker.textContent = "LOADING FULL SONG...";
    const songInfo = await resolveFullSong(tr);
    if (reqId !== activePlayRequestId) return;
    applyTrackAudioToPlayer(tr, songInfo);
  }

  function closeInSitePlayer() {
    activePlayRequestId += 1;
    resetInSiteMedia();
    el.inSitePlayer.classList.add("hidden");
    document.body.classList.remove("has-player");
  }

  function renderTelemetry(data) {
    if (data.playlist_image) {
      el.playlistCover.src = data.playlist_image;
      el.playlistCover.classList.remove("hidden");
      el.playlistGridIcon.classList.add("hidden");
    } else {
      el.playlistCover.classList.add("hidden");
      el.playlistGridIcon.classList.remove("hidden");
    }

    el.playlistTitle.textContent = data.playlist_title || "Your Playlist";
  }

  function renderRecommendations() {
    const items = getFilteredRecommendations();
    const total = items.length;

    if (state.pageOffset >= total) {
      state.pageOffset = 0;
    }

    const start = state.pageOffset;
    const end = Math.min(start + state.pageSize, total);
    const batch = items.slice(start, end);

    const title = state.data ? state.data.playlist_title : "";
    el.recsHeading.textContent = title ? `RECOMMENDED TRACKS FOR "${title.toUpperCase()}"` : "TOP RECOMMENDED TRACKS";
    el.rangePill.textContent = total > 0 ? `SHOWING ${start + 1}–${end} OF ${total}` : "0 TRACKS";

    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    const currentPage = Math.floor(start / state.pageSize) + 1;
    el.pageIndicator.textContent = `BATCH ${currentPage} / ${totalPages}`;
    el.prevBatchBtn.disabled = total <= state.pageSize || start === 0;
    el.refreshBatchBtn.disabled = total <= state.pageSize;

    // Render Card View (Photo + Song Name + Artist + Only Spotify Link, NO %)
    el.trackGrid.replaceChildren();
    if (batch.length === 0) {
      el.trackGrid.appendChild(makeEl("div", "card-sub", "NO TRACKS MATCH THE SELECTED FILTER."));
    } else {
      batch.forEach((track, idx) => {
        const globalRank = start + idx + 1;
        const card = makeEl("article", `track-card${globalRank <= 3 ? " top-rank" : ""}`);
        card.style.animationDelay = `${idx * 30}ms`;

        const left = makeEl("div", "track-left");
        const rankPlate = makeEl("div", "rank-plate", String(globalRank).padStart(2, "0"));
        const thumb = buildTrackThumb(track.image_url, "track-thumb", "track-thumb-fallback", track);
        const info = makeEl("div", "track-info");
        info.appendChild(makeEl("h3", "track-title", track["Recommended Song"]));
        info.appendChild(makeEl("p", "track-artist", track["Artist"]));
        left.append(rankPlate, thumb, info);

        const right = makeEl("div", "track-right");
        const actions = makeEl("div", "card-actions");

        const playBtn = makeEl("button", "btn-play-song", "\u25B6 PLAY");
        playBtn.type = "button";
        playBtn.addEventListener("click", () => playSongInSite(track));

        actions.append(playBtn);
        right.appendChild(actions);

        card.append(left, right);
        el.trackGrid.appendChild(card);
      });
    }

    // Render Table View (Song Photo + Name Column + Play / Add Toggle)
    el.trackTableBody.replaceChildren();
    batch.forEach((track, idx) => {
      const globalRank = start + idx + 1;
      const tr = document.createElement("tr");

      const tdRank = makeEl("td", "", String(globalRank).padStart(2, "0"));

      const tdSong = document.createElement("td");
      const songCell = makeEl("div", "table-song-cell");
      const thumb = buildTrackThumb(track.image_url, "table-thumb", "table-thumb-fallback", track);
      const nameWrap = document.createElement("div");
      nameWrap.append(
        makeEl("div", "table-song-name", track["Recommended Song"]),
        makeEl("div", "table-artist-name", track["Artist"])
      );
      songCell.append(thumb, nameWrap);
      tdSong.appendChild(songCell);

      const tdAction = document.createElement("td");
      const actions = makeEl("div", "card-actions");

      const playBtn = makeEl("button", "btn-play-song", "\u25B6 PLAY");
      playBtn.type = "button";
      playBtn.addEventListener("click", () => playSongInSite(track));

      actions.append(playBtn);
      tdAction.appendChild(actions);

      tr.append(tdRank, tdSong, tdAction);
      el.trackTableBody.appendChild(tr);
    });

    const showCards = state.view === "cards";
    el.trackGrid.classList.toggle("hidden", !showCards);
    el.trackTableWrap.classList.toggle("hidden", showCards);
  }

  async function handleAnalyze(event) {
    event.preventDefault();
    clearError();

    const url = el.playlistUrl ? el.playlistUrl.value.trim() : "";
    if (!url) {
      showError("Please paste a public Spotify playlist link.");
      return;
    }

    el.analyzeBtn.disabled = true;
    el.analyzeBtnLabel.textContent = "ANALYZING...";
    el.loadingPanel.classList.remove("hidden");
    state.warpBoost = 4.2;

    try {
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playlist_url: url,
          strict_language: true,
        }),
      });

      const rawText = await res.text();
      let payload = {};
      if (rawText) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          payload = { detail: rawText.slice(0, 200) };
        }
      }
      if (!res.ok) {
        throw new Error(payload.detail || `Server error (${res.status}).`);
      }

      state.data = payload;
      state.pageOffset = 0;
      state.searchQuery = "";
      if (el.searchInput) el.searchInput.value = "";

      const tracks = payload.playlist_tracks || [];
      state.selectedPianoTrack = tracks.length > 0 ? tracks[0] : null;

      renderTelemetry(payload);
      renderRecommendations();
      el.resultsWorkspace.classList.remove("hidden");
    } catch (err) {
      const msg = err && err.message ? err.message : "";
      const isNetworkErr =
        err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg);
      if (isNetworkErr) {
        showError(
          "Cannot reach backend server at http://127.0.0.1:8000 — start it by running 'python server.py' in c:\\playlist_recommender."
        );
      } else {
        showError(msg || "Unexpected error analyzing playlist.");
      }
    } finally {
      state.warpBoost = 1;
      el.analyzeBtn.disabled = false;
      el.analyzeBtnLabel.textContent = "RECOMMEND SONGS";
      el.loadingPanel.classList.add("hidden");
      el.analyzeBtn.blur();
    }
  }

  function exportCsv() {
    const items = getFilteredRecommendations();
    if (!items.length) return;
    const headers = ["Rank", "Recommended Song", "Artist", "Spotify Link"];
    const rows = items.map((t, i) => [
      i + 1,
      t["Recommended Song"],
      t["Artist"],
      t["Spotify Link"],
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "song_recommendations.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function nextBatch() {
    const total = getFilteredRecommendations().length;
    if (total <= state.pageSize) return;
    if (state.pageOffset + state.pageSize < total) {
      state.pageOffset += state.pageSize;
    } else {
      state.pageOffset = 0;
    }
    renderRecommendations();
  }

  function prevBatch() {
    if (state.pageOffset <= 0) return;
    state.pageOffset = Math.max(0, state.pageOffset - state.pageSize);
    renderRecommendations();
  }

  // =========================================================================
  // Page 2: Cat Piano Tiles Game (Playlist Song Mastery)
  // =========================================================================
  const LANE_COLORS = ["#2cc2ff", "#22e574", "#ffbe2e", "#ff3b4e"];
  const LANE_KEYS = ["1", "2", "3", "4"];
  const KEY_TO_LANE = {
    Digit1: 0,
    Digit2: 1,
    Digit3: 2,
    Digit4: 3,
    Numpad1: 0,
    Numpad2: 1,
    Numpad3: 2,
    Numpad4: 3,
  };

  const pianoGame = {
    running: false,
    rafId: null,
    audioPreview: null,
    tiles: [],
    totalTiles: 64,
    spawnedCount: 0,
    nextSpawnTimer: 0,
    spawnInterval: 0.5,
    speed: 260,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfects: 0,
    goods: 0,
    misses: 0,
    catLane: 1,
    catX: 180,
    catTargetX: 180,
    catJumpTimer: 0,
    catHappyTimer: 0,
    laneFlash: [0, 0, 0, 0],
    hitPopups: [],
    lastTime: 0,
  };

  const fullSongCache = {};

  function getTrackKey(track) {
    return track.track_id || `${track.name}::${track.artist}`;
  }

  async function resolveFullSong(track) {
    if (!track) return { youtube_video_id: "", youtube_title: "", preview_url: "" };
    const key = getTrackKey(track);
    if (fullSongCache[key] !== undefined) {
      return fullSongCache[key];
    }
    try {
      const params = new URLSearchParams({ song: track.name || "", artist: track.artist || "" });
      const res = await fetch(`${API_BASE}/api/full-song?${params.toString()}`);
      if (!res.ok) throw new Error("lookup failed");
      const info = await res.json();
      fullSongCache[key] = {
        youtube_video_id: info.youtube_video_id || "",
        youtube_title: info.youtube_title || "",
        preview_url: info.preview_url || "",
      };
      return fullSongCache[key];
    } catch {
      fullSongCache[key] = { youtube_video_id: "", youtube_title: "", preview_url: "" };
      return fullSongCache[key];
    }
  }

  function updatePianoAudioBadge(tr, songInfo) {
    if (!el.pianoAudioModeBadge || !tr) return;
    if (songInfo && songInfo.youtube_video_id) {
      el.pianoAudioModeBadge.textContent = "FULL SONG AUDIO";
      el.pianoAudioModeBadge.classList.add("cover");
    } else if (tr.preview_url || (songInfo && songInfo.preview_url)) {
      el.pianoAudioModeBadge.textContent = "ORIGINAL SONG PREVIEW";
      el.pianoAudioModeBadge.classList.add("cover");
    } else {
      el.pianoAudioModeBadge.textContent = `SOLO PIANO ARRANGEMENT • ${Math.round(tr.tempo || 120)} BPM`;
      el.pianoAudioModeBadge.classList.remove("cover");
    }
  }

  function renderPianoPage() {
    const tracks = state.data?.playlist_tracks || [];
    const hasTracks = tracks.length > 0;
    el.pianoEmptyState.classList.toggle("hidden", hasTracks);
    el.pianoWorkspace.classList.toggle("hidden", !hasTracks);
    if (!hasTracks) return;

    if (!state.selectedPianoTrack) {
      state.selectedPianoTrack = tracks[0];
    }

    el.pianoPlaylistCount.textContent = `${tracks.length} SONGS`;
    renderPianoSongList();
    updateSelectedPianoHeader();
    drawPianoStaticFrame();

    // Warm full-song metadata for top tracks so playback starts instantaneously on click
    tracks.slice(0, 3).forEach((t) => {
      resolveFullSong(t);
    });
  }

  function renderPianoSongList() {
    const tracks = state.data?.playlist_tracks || [];
    const q = state.pianoSearch.toLowerCase();
    const filtered = q
      ? tracks.filter(
          (t) =>
            String(t.name || "").toLowerCase().includes(q) ||
            String(t.artist || "").toLowerCase().includes(q)
        )
      : tracks;

    el.pianoSongList.replaceChildren();
    if (filtered.length === 0) {
      el.pianoSongList.appendChild(makeEl("div", "card-sub", "NO MATCHING PLAYLIST SONGS"));
      return;
    }

    filtered.forEach((tr) => {
      const isSelected = state.selectedPianoTrack && getTrackKey(state.selectedPianoTrack) === getTrackKey(tr);
      const item = makeEl("button", `piano-song-item${isSelected ? " active" : ""}`);
      item.type = "button";

      const left = makeEl("div", "piano-song-item-left");
      left.appendChild(buildTrackThumb(tr.image_url, "table-thumb", "table-thumb-fallback", tr));

      const meta = makeEl("div", "piano-item-meta");
      meta.appendChild(makeEl("div", "piano-item-title", tr.name));
      meta.appendChild(makeEl("div", "piano-item-artist", tr.artist));
      left.appendChild(meta);

      item.appendChild(left);

      const best = state.bestScores[getTrackKey(tr)];
      if (best !== undefined) {
        item.appendChild(makeEl("span", "piano-best-badge", `${best}%`));
      }

      item.addEventListener("click", () => {
        stopPianoGame(false);
        state.selectedPianoTrack = tr;
        renderPianoSongList();
        updateSelectedPianoHeader();
        resetPianoOverlay();
        drawPianoStaticFrame();
      });

      el.pianoSongList.appendChild(item);
    });
  }

  function updateSelectedPianoHeader() {
    const tr = state.selectedPianoTrack;
    if (!tr) return;
    el.pianoSongThumbWrap.replaceChildren(buildTrackThumb(tr.image_url, "track-thumb", "track-thumb-fallback", tr));
    el.pianoSongTitle.textContent = tr.name;
    el.pianoSongArtist.textContent = `${tr.artist} • ${Math.round(tr.tempo || 120)} BPM`;
    updatePianoAudioBadge(tr, null);
    resolveFullSong(tr).then((songInfo) => {
      if (state.selectedPianoTrack && getTrackKey(state.selectedPianoTrack) === getTrackKey(tr)) {
        updatePianoAudioBadge(tr, songInfo);
      }
    });
  }

  function resetPianoOverlay() {
    const tr = state.selectedPianoTrack;
    el.pianoOverlayBadge.textContent = "READY TO PLAY";
    el.pianoOverlayTitle.textContent = tr ? tr.name.toUpperCase() : "HOW WELL DO YOU KNOW THIS SONG?";
    el.pianoOverlayDesc.innerHTML =
      "Tap the falling tiles using keys <strong>1 &middot; 2 &middot; 3 &middot; 4</strong> or click/tap the 4 lanes. Your cat leaps across the lanes with the music!";
    el.pianoResultMetrics.classList.add("hidden");
    el.startPianoBtn.textContent = "START PIANO TILES";
    el.pianoOverlay.classList.remove("hidden");
  }

  function computeCurrentMastery() {
    const judged = pianoGame.perfects + pianoGame.goods + pianoGame.misses;
    if (judged === 0) return 100;
    const weighted = pianoGame.perfects * 100 + pianoGame.goods * 80;
    return Math.max(0, Math.min(100, Math.round(weighted / judged)));
  }

  function updatePianoStatsUI() {
    el.pianoScore.textContent = String(pianoGame.score);
    el.pianoCombo.textContent = String(pianoGame.combo);
    el.pianoAccuracy.textContent = `${computeCurrentMastery()}%`;
  }

  async function startPianoGame() {
    const tr = state.selectedPianoTrack;
    if (!tr) return;

    stopPianoGame(false);

    const bpm = Math.max(75, Math.min(175, Number(tr.tempo || 120)));
    const energy = Number(tr.energy ?? 0.65);

    pianoGame.running = true;
    pianoGame.tiles = [];
    pianoGame.totalTiles = 64;
    pianoGame.spawnedCount = 0;
    pianoGame.spawnInterval = Math.max(0.32, Math.min(0.68, 60 / bpm * (0.95 - energy * 0.2)));
    pianoGame.nextSpawnTimer = 0.05;
    pianoGame.speed = 230 + (bpm - 80) * 1.65;
    pianoGame.score = 0;
    pianoGame.combo = 0;
    pianoGame.maxCombo = 0;
    pianoGame.perfects = 0;
    pianoGame.goods = 0;
    pianoGame.misses = 0;
    pianoGame.catLane = 1;
    pianoGame.catX = (el.pianoCanvas.width / 4) * 1.5;
    pianoGame.catTargetX = pianoGame.catX;
    pianoGame.catJumpTimer = 0;
    pianoGame.catHappyTimer = 0;
    pianoGame.laneFlash = [0, 0, 0, 0];
    pianoGame.hitPopups = [];
    pianoGame.lastTime = performance.now();
    pianoGame.hasPianoCover = false;

    updatePianoStatsUI();
    el.pianoOverlay.classList.add("hidden");
    el.stopPianoBtn.classList.remove("hidden");

    pianoGame.rafId = requestAnimationFrame(loopPianoGame);

    const key = getTrackKey(tr);
    const songInfo = fullSongCache[key] !== undefined ? fullSongCache[key] : await resolveFullSong(tr);
    if (!pianoGame.running || getTrackKey(state.selectedPianoTrack) !== key) return;

    updatePianoAudioBadge(tr, songInfo);
    if (!state.sfxEnabled) return;

    if (songInfo && songInfo.youtube_video_id && el.pianoSongDock) {
      const iframe = document.createElement("iframe");
      iframe.title = `${tr.name} Full Song`;
      iframe.allow = "autoplay; encrypted-media; picture-in-picture";
      iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(
        songInfo.youtube_video_id
      )}?autoplay=1&rel=0`;
      el.pianoSongDock.replaceChildren(iframe);
      el.pianoSongDock.classList.remove("hidden");
      pianoGame.hasPianoCover = true;
      return;
    }

    const previewUrl = tr.preview_url || (songInfo && songInfo.preview_url) || "";
    if (previewUrl) {
      try {
        pianoGame.audioPreview = new Audio(previewUrl);
        pianoGame.audioPreview.volume = 0.5;
        pianoGame.audioPreview.loop = true;
        pianoGame.hasPianoCover = true;
        await pianoGame.audioPreview.play();
        return;
      } catch {
        pianoGame.audioPreview = null;
        pianoGame.hasPianoCover = false;
      }
    }

    startSoloPianoArrangement(tr);
  }

  function stopPianoGame(showResults = false) {
    pianoGame.running = false;
    stopBackingGroove();
    if (pianoGame.rafId) {
      cancelAnimationFrame(pianoGame.rafId);
      pianoGame.rafId = null;
    }
    if (pianoGame.audioPreview) {
      try {
        pianoGame.audioPreview.pause();
      } catch {
        // ignore
      }
      pianoGame.audioPreview = null;
    }
    if (el.pianoSongDock) {
      el.pianoSongDock.replaceChildren();
      el.pianoSongDock.classList.add("hidden");
    }
    el.stopPianoBtn.classList.add("hidden");

    if (showResults && state.selectedPianoTrack) {
      const mastery = computeCurrentMastery();
      const rank = mastery >= 92 ? "S" : mastery >= 80 ? "A" : mastery >= 65 ? "B" : "C";
      const key = getTrackKey(state.selectedPianoTrack);
      const prevBest = state.bestScores[key] || 0;
      if (mastery > prevBest) {
        state.bestScores[key] = mastery;
        saveBestScores(state.bestScores);
        renderPianoSongList();
      }

      let verdict = "Keep practicing this playlist track!";
      if (mastery >= 92) verdict = `You know "${state.selectedPianoTrack.name}" inside out!`;
      else if (mastery >= 80) verdict = `Strong rhythm! You know "${state.selectedPianoTrack.name}" very well.`;
      else if (mastery >= 65) verdict = `Good feel for "${state.selectedPianoTrack.name}" — play again for Rank A/S!`;

      el.pianoOverlayBadge.textContent = "SONG COMPLETE";
      el.pianoOverlayTitle.textContent = `${mastery}% SONG KNOWLEDGE`;
      el.pianoOverlayDesc.textContent = verdict;
      el.resMastery.textContent = `${mastery}%`;
      el.resRank.textContent = rank;
      el.resCombo.textContent = String(pianoGame.maxCombo);
      el.pianoResultMetrics.classList.remove("hidden");
      el.startPianoBtn.textContent = "PLAY AGAIN";
      el.pianoOverlay.classList.remove("hidden");
    }
  }

  function awardPianoTileHit(tile, laneIdx, isPerfect, viaStand = false) {
    const canvas = el.pianoCanvas;
    const laneW = canvas.width / 4;
    const hitY = canvas.height - 96;

    tile.hit = true;
    pianoGame.combo += 1;
    pianoGame.maxCombo = Math.max(pianoGame.maxCombo, pianoGame.combo);
    pianoGame.laneFlash[laneIdx] = viaStand ? 0.85 : 1;

    const streak = Math.min(pianoGame.combo, 25);
    if (isPerfect) {
      pianoGame.perfects += 1;
      pianoGame.score += 100 + streak * 10;
      pianoGame.hitPopups.push({
        x: laneW * (laneIdx + 0.5),
        y: hitY - 26,
        text: viaStand ? "CATCH!" : "PERFECT!",
        color: "#22e574",
        life: 1,
      });
    } else {
      pianoGame.goods += 1;
      pianoGame.score += 75 + streak * 5;
      pianoGame.hitPopups.push({
        x: laneW * (laneIdx + 0.5),
        y: hitY - 26,
        text: "GOOD",
        color: "#2cc2ff",
        life: 1,
      });
    }

    if (viaStand) {
      pianoGame.catJumpTimer = Math.max(pianoGame.catJumpTimer, 0.14);
    }
    pianoGame.catHappyTimer = 0.22;
    playPianoNote(laneIdx, state.selectedPianoTrack, tile.index, Boolean(pianoGame.hasPianoCover));
  }

  function hitPianoLane(laneIdx) {
    if (!pianoGame.running) return;
    const canvas = el.pianoCanvas;
    const laneW = canvas.width / 4;
    const hitY = canvas.height - 96;
    const hitLimitY = canvas.height - 46;

    pianoGame.catLane = laneIdx;
    pianoGame.catTargetX = laneW * (laneIdx + 0.5);
    pianoGame.catJumpTimer = 0.18;
    pianoGame.laneFlash[laneIdx] = 1;

    // Find unhit tile in this lane overlapping the hit zone
    let candidate = null;
    let bestDist = Infinity;
    for (let i = 0; i < pianoGame.tiles.length; i += 1) {
      const t = pianoGame.tiles[i];
      if (t.lane !== laneIdx || t.hit || t.missed) continue;
      const overlapsHitZone = t.y + t.h >= hitY - 28 && t.y <= hitLimitY + 14;
      if (!overlapsHitZone) continue;
      const tileCenterY = t.y + t.h * 0.5;
      const dist = Math.abs(tileCenterY - hitY);
      if (dist < bestDist) {
        bestDist = dist;
        candidate = t;
      }
    }

    if (candidate) {
      awardPianoTileHit(candidate, laneIdx, bestDist <= 44, false);
      updatePianoStatsUI();
    }
  }

  function drawPianoScene(now, dt) {
    const canvas = el.pianoCanvas;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const laneW = W / 4;
    const hitY = H - 96;

    // Solid dark arena
    ctx.fillStyle = "#070d16";
    ctx.fillRect(0, 0, W, H);

    // 4 lanes + flash feedback
    for (let l = 0; l < 4; l += 1) {
      if (pianoGame.laneFlash[l] > 0) {
        ctx.fillStyle = LANE_COLORS[l];
        ctx.globalAlpha = pianoGame.laneFlash[l] * 0.16;
        ctx.fillRect(l * laneW, 0, laneW, H);
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = "#1a2d46";
      ctx.lineWidth = 1.5;
      if (l > 0) {
        ctx.beginPath();
        ctx.moveTo(l * laneW, 0);
        ctx.lineTo(l * laneW, H);
        ctx.stroke();
      }
    }

    // Horizontal rhythm lines
    ctx.strokeStyle = "rgba(44, 194, 255, 0.1)";
    ctx.lineWidth = 1;
    for (let y = 40; y < H; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Hit Target Zone Bar
    ctx.fillStyle = "#0e1a2b";
    ctx.fillRect(0, hitY - 18, W, 36);
    ctx.strokeStyle = "#2cc2ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, hitY - 18);
    ctx.lineTo(W, hitY - 18);
    ctx.moveTo(0, hitY + 18);
    ctx.lineTo(W, hitY + 18);
    ctx.stroke();

    // Falling Tiles
    pianoGame.tiles.forEach((t) => {
      if (t.hit) return;
      const col = LANE_COLORS[t.lane];
      const pad = 8;
      ctx.fillStyle = t.missed ? "#4a1b24" : col;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(t.lane * laneW + pad, t.y, laneW - pad * 2, t.h, 8);
      ctx.fill();
      ctx.stroke();

      // Key letter inside tile
      ctx.fillStyle = "#06101b";
      ctx.font = '800 16px "Raleway", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(LANE_KEYS[t.lane], t.lane * laneW + laneW * 0.5, t.y + t.h * 0.5);
    });

    // Lane key labels at bottom
    ctx.textBaseline = "alphabetic";
    for (let l = 0; l < 4; l += 1) {
      ctx.fillStyle = "#6c86a3";
      ctx.font = '800 13px "Raleway", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(LANE_KEYS[l], l * laneW + laneW * 0.5, H - 12);
    }

    // Cat Avatar hopping between lanes at hit zone!
    pianoGame.catX += (pianoGame.catTargetX - pianoGame.catX) * Math.min(1, dt * 18);
    const jumpArc = pianoGame.catJumpTimer > 0 ? Math.sin((pianoGame.catJumpTimer / 0.18) * Math.PI) * 20 : 0;
    const catY = H - 52 - jumpArc;
    drawCatAvatar(ctx, pianoGame.catX, catY, 24, {
      cat: state.cat,
      isJumping: pianoGame.catJumpTimer > 0,
      happy: pianoGame.catHappyTimer > 0,
      accentColor: LANE_COLORS[pianoGame.catLane],
      timeMs: now,
    });

    // Popups
    pianoGame.hitPopups.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.font = '800 14px "Raleway", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    });
  }

  function drawPianoStaticFrame() {
    pianoGame.catX = (el.pianoCanvas.width / 4) * 1.5;
    pianoGame.catTargetX = pianoGame.catX;
    drawPianoScene(performance.now(), 0.016);
  }

  function loopPianoGame(now) {
    if (!pianoGame.running) return;
    const dt = Math.min((now - pianoGame.lastTime) / 1000, 0.05);
    pianoGame.lastTime = now;

    // Spawn tiles up to totalTiles
    if (pianoGame.spawnedCount < pianoGame.totalTiles) {
      pianoGame.nextSpawnTimer -= dt;
      if (pianoGame.nextSpawnTimer <= 0) {
        const prevLane = pianoGame.tiles.length > 0 ? pianoGame.tiles[pianoGame.tiles.length - 1].lane : 1;
        const choices = [0, 1, 2, 3].filter((l) => l !== prevLane);
        const lane = choices[Math.floor(Math.random() * choices.length)];
        pianoGame.tiles.push({
          index: pianoGame.spawnedCount,
          lane,
          y: -86,
          h: 82,
          hit: false,
          missed: false,
        });
        pianoGame.spawnedCount += 1;
        pianoGame.nextSpawnTimer = pianoGame.spawnInterval;
      }
    }

    // Move tiles, auto-catch tiles arriving in the cat's current lane, & check missed tiles
    const laneW = el.pianoCanvas.width / 4;
    const hitY = el.pianoCanvas.height - 96;
    const hitLimitY = el.pianoCanvas.height - 46;
    let statsDirty = false;
    for (let i = pianoGame.tiles.length - 1; i >= 0; i -= 1) {
      const t = pianoGame.tiles[i];
      t.y += pianoGame.speed * dt;

      if (!t.hit && !t.missed && t.lane === pianoGame.catLane) {
        const tileCenterY = t.y + t.h * 0.5;
        if (tileCenterY >= hitY - 8 && tileCenterY <= hitY + 30) {
          awardPianoTileHit(t, t.lane, true, true);
          statsDirty = true;
        }
      }

      if (!t.hit && !t.missed && t.y > hitLimitY) {
        t.missed = true;
        pianoGame.combo = 0;
        pianoGame.misses += 1;
        pianoGame.hitPopups.push({
          x: laneW * (t.lane + 0.5),
          y: hitY - 26,
          text: "MISS",
          color: "#ff3b4e",
          life: 1,
        });
        playMissBuzz();
        statsDirty = true;
      }
      if (t.y > el.pianoCanvas.height + 30) {
        pianoGame.tiles.splice(i, 1);
      }
    }
    if (statsDirty) updatePianoStatsUI();

    // Update flashes, cat timers & popups
    for (let l = 0; l < 4; l += 1) {
      pianoGame.laneFlash[l] = Math.max(0, pianoGame.laneFlash[l] - dt * 4);
    }
    if (pianoGame.catJumpTimer > 0) pianoGame.catJumpTimer = Math.max(0, pianoGame.catJumpTimer - dt);
    if (pianoGame.catHappyTimer > 0) pianoGame.catHappyTimer = Math.max(0, pianoGame.catHappyTimer - dt);

    for (let i = pianoGame.hitPopups.length - 1; i >= 0; i -= 1) {
      const p = pianoGame.hitPopups[i];
      p.y -= dt * 42;
      p.life -= dt * 1.9;
      if (p.life <= 0) pianoGame.hitPopups.splice(i, 1);
    }

    drawPianoScene(now, dt);

    // Check song finish
    if (pianoGame.spawnedCount >= pianoGame.totalTiles && pianoGame.tiles.length === 0) {
      stopPianoGame(true);
      return;
    }

    pianoGame.rafId = requestAnimationFrame(loopPianoGame);
  }

  // =========================================================================
  // Event Bindings
  // =========================================================================
  initAvatarStudio();
  init3DGridRoom();
  showPage("recommend");

  el.closePlayerBtn.addEventListener("click", closeInSitePlayer);

  // Clicking bottom Piano Tiles button opens Cat Avatar setup for Piano Tiles
  el.goToPianoBtn.addEventListener("click", () => showPage("avatar"));
  el.backToRecsFromEmpty.addEventListener("click", () => showPage("recommend"));
  el.backToRecsFromPiano.addEventListener("click", () => showPage("recommend"));
  el.editCatFromPiano.addEventListener("click", () => showPage("avatar"));

  el.analyzeForm.addEventListener("submit", handleAnalyze);

  el.clearInputBtn.addEventListener("click", () => {
    el.playlistUrl.value = "";
    el.playlistUrl.focus();
  });

  el.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value.trim();
    state.pageOffset = 0;
    renderRecommendations();
  });

  el.cardViewBtn.addEventListener("click", () => {
    state.view = "cards";
    el.cardViewBtn.classList.add("active");
    el.tableViewBtn.classList.remove("active");
    renderRecommendations();
  });

  el.tableViewBtn.addEventListener("click", () => {
    state.view = "table";
    el.tableViewBtn.classList.add("active");
    el.cardViewBtn.classList.remove("active");
    renderRecommendations();
  });

  el.refreshBatchBtn.addEventListener("click", nextBatch);
  el.prevBatchBtn.addEventListener("click", prevBatch);
  el.exportCsvBtn.addEventListener("click", exportCsv);

  // Piano Tiles events
  el.pianoSearchInput.addEventListener("input", (e) => {
    state.pianoSearch = e.target.value.trim();
    renderPianoSongList();
  });

  el.startPianoBtn.addEventListener("click", startPianoGame);
  el.stopPianoBtn.addEventListener("click", () => stopPianoGame(false));

  el.pianoCanvas.addEventListener("pointerdown", (e) => {
    if (!pianoGame.running) return;
    const rect = el.pianoCanvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const lane = Math.max(0, Math.min(3, Math.floor((relX / rect.width) * 4)));
    hitPianoLane(lane);
  });

  // Keyboard bindings: Spacebar hops background cat; 1/2/3/4 play Piano Tiles; Arrows paginate
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === "INPUT" || tag === "TEXTAREA";
    if (isTyping) return;

    const numKeyLane = KEY_TO_LANE[e.code] !== undefined
      ? KEY_TO_LANE[e.code]
      : (["1", "2", "3", "4"].includes(e.key) ? Number(e.key) - 1 : undefined);

    if (state.currentPage === "piano" && pianoGame.running && numKeyLane !== undefined) {
      e.preventDefault();
      if (!e.repeat) hitPianoLane(numKeyLane);
      return;
    }

    if (state.currentPage === "piano" && !pianoGame.running && (e.code === "Space" || e.key === " ")) {
      e.preventDefault();
      triggerCreatureHop();
      return;
    }

    if (state.currentPage === "recommend" && state.data) {
      if (e.key === "ArrowRight") nextBatch();
      if (e.key === "ArrowLeft") prevBatch();
    }
  });
})();
