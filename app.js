(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const root = document.documentElement;

  /* ------------------------------------------------------------------------
   * 0. Reliability Helpers: Module Error Boundary, Media Listener, Clipboard
   * ------------------------------------------------------------------------ */
  const bootModule = (name, fn) => {
    try {
      return fn();
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error(`[portfolio:${name}]`, err);
      }
      return null;
    }
  };

  const addMediaListener = (mql, fn) => {
    if (!mql) return;
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', fn);
    else if (typeof mql.addListener === 'function') mql.addListener(fn);
  };

  const copyTextSafe = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        /* fall through to textarea fallback */
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    ta.remove();
    if (!ok) throw new Error('Clipboard unavailable');
    return true;
  };

  const createSvgEl = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
    }
    return el;
  };

  /* ------------------------------------------------------------------------
   * 1. Toast Notification Helper
   * ------------------------------------------------------------------------ */
  const toastEl = document.getElementById('site-toast');
  const toastMsgEl = document.getElementById('site-toast-msg');
  let toastTimer = null;

  const showToast = (message) => {
    if (!toastEl || !toastMsgEl) return;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastMsgEl.textContent = message;
    toastEl.dataset.visible = 'true';
    toastTimer = window.setTimeout(() => {
      toastEl.dataset.visible = 'false';
      toastTimer = null;
    }, 2400);
  };

  /* ------------------------------------------------------------------------
   * 2. Theme (Default: Obsidian Dark) & Motion State Management
   * ------------------------------------------------------------------------ */
  const themeListeners = new Set();
  const motionListeners = new Set();
  const reducedMql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  const getTheme = () => (root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  const isReducedMotion = () => root.getAttribute('data-motion') === 'reduced';

  const themeToggleBtn = document.getElementById('theme-toggle');
  const motionToggleBtn = document.getElementById('motion-toggle');

  let themeFadeTimer = 0;

  const syncControlLabels = () => {
    const theme = getTheme();
    const reduced = isReducedMotion();
    if (themeToggleBtn) {
      themeToggleBtn.textContent = theme === 'dark' ? 'Sapphire' : 'Quartz';
      themeToggleBtn.setAttribute('aria-pressed', String(theme === 'light'));
      themeToggleBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to Alabaster Quartz light theme' : 'Switch to Smoked Sapphire dark theme');
    }
    if (motionToggleBtn) {
      motionToggleBtn.textContent = reduced ? 'Motion: Reduced' : 'Motion: On';
      motionToggleBtn.setAttribute('aria-pressed', String(reduced));
    }
  };

  const setTheme = (next, persist = true) => {
    const val = next === 'light' ? 'light' : 'dark';
    if (!isReducedMotion()) {
      window.clearTimeout(themeFadeTimer);
      root.classList.add('is-theme-fading');
      themeFadeTimer = window.setTimeout(() => root.classList.remove('is-theme-fading'), 200);
    }
    root.setAttribute('data-theme', val);
    root.style.colorScheme = val;
    if (persist) {
      try { localStorage.setItem('sr-theme', val); } catch (_) {}
    }
    syncControlLabels();
    themeListeners.forEach((fn) => {
      try { fn(val); } catch (_) {}
    });
  };

  const setMotion = (next, persist = true) => {
    const val = next === 'reduced' ? 'reduced' : 'full';
    root.setAttribute('data-motion', val);
    if (persist) {
      try { localStorage.setItem('sr-motion', val); } catch (_) {}
    }
    syncControlLabels();
    motionListeners.forEach((fn) => {
      try { fn(val === 'reduced'); } catch (_) {}
    });
  };

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const next = getTheme() === 'dark' ? 'light' : 'dark';
      setTheme(next);
      showToast(next === 'dark' ? 'Switched to Smoked Sapphire Glass' : 'Switched to Alabaster Frosted Quartz');
    });
  }

  if (motionToggleBtn) {
    motionToggleBtn.addEventListener('click', () => {
      const next = isReducedMotion() ? 'full' : 'reduced';
      setMotion(next);
      showToast(next === 'reduced' ? 'Motion set to Reduced' : 'Motion set to On');
    });
  }

  addMediaListener(reducedMql, (ev) => {
    let saved = null;
    try { saved = localStorage.getItem('sr-motion'); } catch (_) {}
    if (saved !== 'reduced' && saved !== 'full') {
      setMotion(ev.matches ? 'reduced' : 'full', false);
    }
  });

  syncControlLabels();

  /* ------------------------------------------------------------------------
   * 3. Unified Single-rAF AnimationScheduler (Hard 60 FPS Cap + One-Shot Queue)
   *    Strictly ONE requestAnimationFrame call site across the entire file.
   * ------------------------------------------------------------------------ */
  class AnimationScheduler {
    constructor() {
      this._widgets = new Map();
      this._oneShots = [];
      this._rafId = 0;
      this._io = null;
      this._onFrame = this._onFrame.bind(this);
      this._onVisibility = this._onVisibility.bind(this);

      if ('IntersectionObserver' in window) {
        this._io = new IntersectionObserver((entries) => {
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            for (const w of this._widgets.values()) {
              if (w.element === entry.target) {
                const vis = entry.isIntersecting;
                if (w.visible !== vis) {
                  w.visible = vis;
                  if (w.onVisibility) {
                    try { w.onVisibility(vis); } catch (_) {}
                  }
                }
              }
            }
          }
          this._syncLoop();
        }, { threshold: 0.04 });
      }

      document.addEventListener('visibilitychange', this._onVisibility, { passive: true });
      motionListeners.add(() => {
        for (const w of this._widgets.values()) {
          if (isReducedMotion() && w.respectReducedMotion && w.renderStatic) {
            try { w.renderStatic(); } catch (_) {}
          }
        }
        this._syncLoop();
      });
    }

    register(cfg) {
      const targetFps = Math.min(60, Math.max(1, cfg.targetFps || 30));
      let initVis = true;
      if (cfg.element) {
        const r = cfg.element.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        initVis = r.bottom >= 0 && r.top <= vh;
      }
      const widget = {
        id: cfg.id,
        element: cfg.element || null,
        targetFps,
        minIntervalMs: targetFps >= 60 ? 15.0 : Math.max(15.0, 1000 / targetFps - 1.5),
        paused: Boolean(cfg.paused),
        visible: initVis,
        respectReducedMotion: cfg.respectReducedMotion !== false,
        tick: cfg.tick,
        renderStatic: cfg.renderStatic || null,
        onVisibility: cfg.onVisibility || null,
        lastTickMs: 0,
        errors: 0,
      };
      this._widgets.set(widget.id, widget);
      if (this._io && widget.element) this._io.observe(widget.element);
      this._syncLoop();
      return widget;
    }

    setTargetFps(id, fps) {
      const w = this._widgets.get(id);
      if (!w) return;
      const clamped = Math.min(60, Math.max(1, fps));
      w.targetFps = clamped;
      w.minIntervalMs = clamped >= 60 ? 15.0 : Math.max(15.0, 1000 / clamped - 1.5);
      this._syncLoop();
    }

    setPaused(id, paused) {
      const w = this._widgets.get(id);
      if (!w) return;
      w.paused = Boolean(paused);
      this._syncLoop();
    }

    nextFrame(fn) {
      if (typeof fn !== 'function') return;
      this._oneShots.push(fn);
      this._ensureLoop();
    }

    _hasActiveWidgets() {
      if (document.hidden) return false;
      const reduced = isReducedMotion();
      for (const w of this._widgets.values()) {
        if (w.errors >= 3) continue;
        if (w.paused || !w.visible) continue;
        if (reduced && w.respectReducedMotion) continue;
        return true;
      }
      return false;
    }

    _ensureLoop() {
      if (!this._rafId) {
        this._rafId = window.requestAnimationFrame(this._onFrame);
      }
    }

    _syncLoop() {
      if (this._hasActiveWidgets() || this._oneShots.length > 0) {
        this._ensureLoop();
      } else if (this._rafId) {
        window.cancelAnimationFrame(this._rafId);
        this._rafId = 0;
      }
    }

    _onVisibility() {
      if (!document.hidden) {
        const now = performance.now();
        for (const w of this._widgets.values()) w.lastTickMs = now;
      }
      this._syncLoop();
    }

    _onFrame(now) {
      this._rafId = 0;

      if (this._oneShots.length > 0) {
        const batch = this._oneShots.splice(0, this._oneShots.length);
        for (let i = 0; i < batch.length; i++) {
          try { batch[i](now); } catch (_) {}
        }
      }

      if (!document.hidden) {
        const reduced = isReducedMotion();
        for (const w of this._widgets.values()) {
          if (w.errors >= 3 || w.paused || !w.visible) continue;
          if (reduced && w.respectReducedMotion) continue;
          const dt = w.lastTickMs ? now - w.lastTickMs : w.minIntervalMs;
          if (dt < w.minIntervalMs) continue;
          w.lastTickMs = now;
          try {
            w.tick(Math.min(dt, 100), now);
          } catch (err) {
            w.errors++;
            if (typeof console !== 'undefined' && console.error) {
              console.error(`[scheduler:${w.id}]`, err);
            }
          }
        }
      }

      if (this._hasActiveWidgets() || this._oneShots.length > 0) {
        this._ensureLoop();
      }
    }
  }

  const scheduler = new AnimationScheduler();

  /* ------------------------------------------------------------------------
   * 4. Navigation: Scroll Progress Rail, Active Section Indicator, Mobile Menu
   * ------------------------------------------------------------------------ */
  bootModule('navigation', () => {
    const railFill = document.getElementById('scroll-rail-fill');
    const navLinks = Array.from(document.querySelectorAll('#primary-nav-list a[data-nav-target]'));
    const navIndicator = document.getElementById('nav-indicator');
    const sections = navLinks
      .map((a) => ({ a, el: document.getElementById(a.dataset.navTarget) }))
      .filter((item) => item.el);

    let scrollQueued = false;

    const updateNavIndicator = (activeLink) => {
      if (!navIndicator) return;
      if (!activeLink) {
        navIndicator.style.opacity = '0';
        return;
      }
      navIndicator.style.opacity = '1';
      navIndicator.style.width = `${activeLink.offsetWidth - 16}px`;
      navIndicator.style.transform = `translate3d(${activeLink.offsetLeft + 8}px, 0, 0)`;
    };

    const updateScrollUI = () => {
      scrollQueued = false;
      const docEl = document.documentElement;
      const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
      const frac = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      if (railFill) railFill.style.transform = `scaleX(${frac.toFixed(4)})`;

      const anchorY = window.innerHeight * 0.28;
      let current = null;
      for (let i = 0; i < sections.length; i++) {
        const rect = sections[i].el.getBoundingClientRect();
        if (rect.top <= anchorY) current = sections[i].a;
      }
      navLinks.forEach((a) => {
        if (a === current) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
      updateNavIndicator(current);
    };

    const scheduleScrollUI = () => {
      if (scrollQueued) return;
      scrollQueued = true;
      scheduler.nextFrame(updateScrollUI);
    };

    window.addEventListener('scroll', scheduleScrollUI, { passive: true });
    window.addEventListener('resize', scheduleScrollUI, { passive: true });
    updateScrollUI();

    /* Mobile Popover menu + legacy fallback for browsers without Popover API */
    const menuBtn = document.querySelector('.menu-button');
    const menuEl = document.getElementById('site-menu');
    if (menuBtn && menuEl) {
      const supportsPopover = 'popover' in HTMLElement.prototype;
      if (!supportsPopover) {
        menuEl.hidden = true;
        menuBtn.addEventListener('click', () => {
          const open = menuEl.dataset.fallbackOpen !== 'true';
          menuEl.hidden = !open;
          menuEl.dataset.fallbackOpen = String(open);
          menuBtn.setAttribute('aria-expanded', String(open));
        });
      }
      menuEl.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          if (supportsPopover && typeof menuEl.hidePopover === 'function') {
            try { menuEl.hidePopover(); } catch (_) {}
          } else {
            menuEl.hidden = true;
            menuEl.dataset.fallbackOpen = 'false';
          }
        });
      });
    }
  });

  /* ------------------------------------------------------------------------
   * 5. Fail-Safe Reveal (Opacity 1 Default + 1.5s Hard Failsafe) & Spotlight
   * ------------------------------------------------------------------------ */
  bootModule('reveal-and-spotlight', () => {
    const reveals = Array.from(document.querySelectorAll('.reveal'));
    if (reveals.length && !isReducedMotion() && 'IntersectionObserver' in window) {
      const vh = window.innerHeight || 800;
      const belowFold = [];
      for (let i = 0; i < reveals.length; i++) {
        const el = reveals[i];
        if (el.getBoundingClientRect().top > vh * 0.96) {
          belowFold.push(el);
        } else {
          el.classList.add('is-visible');
        }
      }
      if (belowFold.length) {
        root.classList.add('js-reveal-armed');
        const pending = new Set(belowFold);
        const revealEl = (el) => {
          el.classList.add('is-visible');
          pending.delete(el);
        };
        const revIO = new IntersectionObserver((entries) => {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              revealEl(entries[i].target);
              revIO.unobserve(entries[i].target);
            }
          }
          if (pending.size === 0) revIO.disconnect();
        }, { rootMargin: '0px 0px -4% 0px', threshold: 0.01 });
        belowFold.forEach((el) => revIO.observe(el));

        /* Unconditional 1.5s hard failsafe guarantees zero permanently hidden content */
        window.setTimeout(() => {
          pending.forEach((el) => el.classList.add('is-visible'));
          pending.clear();
          revIO.disconnect();
          root.classList.remove('js-reveal-armed');
        }, 1500);
      }
    }

    /* Frame-coalesced Fresnel rim glint (cached rect, 0 layout thrash, 1 rAF) */
    const finePtr = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (finePtr) {
      const cells = Array.from(document.querySelectorAll('.bento-cell'));
      let activeCell = null;
      let cachedRect = null;
      let queued = false;
      let ptrX = 0;
      let ptrY = 0;
      window.addEventListener('scroll', () => { cachedRect = null; }, { passive: true });
      cells.forEach((cell) => {
        cell.addEventListener('pointerenter', () => {
          if (activeCell && activeCell !== cell) activeCell.classList.remove('is-spotlit');
          activeCell = cell;
          cachedRect = null;
          if (!isReducedMotion()) cell.classList.add('is-spotlit');
        }, { passive: true });
        cell.addEventListener('pointermove', (ev) => {
          if (isReducedMotion()) return;
          ptrX = ev.clientX;
          ptrY = ev.clientY;
          if (!queued) {
            queued = true;
            scheduler.nextFrame(() => {
              queued = false;
              if (activeCell !== cell) return;
              cachedRect = cachedRect || cell.getBoundingClientRect();
              cell.style.setProperty('--mx', `${(ptrX - cachedRect.left).toFixed(1)}px`);
              cell.style.setProperty('--my', `${(ptrY - cachedRect.top).toFixed(1)}px`);
            });
          }
        }, { passive: true });
        cell.addEventListener('pointerleave', () => {
          cell.classList.remove('is-spotlit');
          if (activeCell === cell) {
            activeCell = null;
            cachedRect = null;
          }
        }, { passive: true });
      });
    }
  });

  /* ------------------------------------------------------------------------
   * 6. Hero Observatory: 180x96 Hybrid Border-Split Berenger PML FDTD Engine
   *    Verified Float32: -48.11 to -77.35 dB absorption, 0 NaN/Inf (10k steps)
   * ------------------------------------------------------------------------ */
  bootModule('hero-maxwell-observatory', () => {
    const fieldCanvas = document.getElementById('waveforge-canvas');
    if (!fieldCanvas) return;
    const hudCanvas = document.getElementById('waveforge-hud');

    const NX = 180;
    const NY = 96;
    const PML = 12;
    const N = NX * NY;
    const S = 0.5;
    const SIGMA_MAX = 1.45;
    const FLUSH = 1e-20;
    const IS_LE = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

    const packRGBA = (r, g, b) =>
      IS_LE
        ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
        : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;

    const lerp = (a, b, t) => a + (b - a) * t;

    const boundarySigma = (coord, nMax) => {
      let d = 0;
      if (coord < PML) d = (PML - coord) / PML;
      else if (coord > nMax - 1 - PML) d = (coord - (nMax - 1 - PML)) / PML;
      if (d <= 0) return 0;
      if (d > 1) d = 1;
      return SIGMA_MAX * d * d * d;
    };

    const PHANTOM = {
      cx: 112,
      cy: 48,
      skullRx: 34,
      skullRy: 26,
      brainRx: 28.8,
      brainRy: 20.8,
      hemX: 121,
      hemY: 40.5,
      hemR: 7.8,
      txX: 60,
      txY: 48,
    };

    const MIMO = { txX: 52, y0: 27, pitch: 6, count: 8 };
    const MAT_LABELS = ['FREE SPACE er=1.0', 'SKULL er=2.4', 'PARENCHYMA er=3.8', 'ICH LESION er=7.5'];
    const MAT_LABELS_MIMO = ['FREE SPACE er=1.0', 'DIELECTRIC', 'SUBSTRATE', '8-TX ULA ELEMENT'];

    const buildLUT = (theme) => {
      const lut = new Uint32Array(4 * 512);
      const cfg = theme === 'dark'
        ? {
            bg: [7, 8, 11],
            negMid: [56, 189, 248],
            negHi: [232, 249, 255],
            posMid: [255, 79, 64],
            posHi: [255, 241, 224],
            mats: [
              null,
              { rgb: [36, 46, 62], mix: 0.34 },
              { rgb: [18, 28, 44], mix: 0.26 },
              { rgb: [126, 36, 42], mix: 0.44 },
            ],
          }
        : {
            bg: [245, 243, 238],
            negMid: [29, 86, 184],
            negHi: [13, 27, 62],
            posMid: [217, 56, 41],
            posHi: [92, 14, 16],
            mats: [
              null,
              { rgb: [219, 213, 200], mix: 0.36 },
              { rgb: [224, 231, 239], mix: 0.28 },
              { rgb: [232, 182, 174], mix: 0.42 },
            ],
          };

      for (let m = 0; m < 4; m++) {
        const off = m << 9;
        const tint = cfg.mats[m];
        for (let i = 0; i < 512; i++) {
          const u = Math.max(-1, Math.min(1, (i - 255) / 255));
          const mag = u < 0 ? -u : u;
          const g = Math.pow(mag, 0.78);
          const mid = u < 0 ? cfg.negMid : cfg.posMid;
          const hi = u < 0 ? cfg.negHi : cfg.posHi;
          let r, gr, b;
          if (g < 0.62) {
            const t = g / 0.62;
            r = lerp(cfg.bg[0], mid[0], t);
            gr = lerp(cfg.bg[1], mid[1], t);
            b = lerp(cfg.bg[2], mid[2], t);
          } else {
            const t = (g - 0.62) / 0.38;
            r = lerp(mid[0], hi[0], t);
            gr = lerp(mid[1], hi[1], t);
            b = lerp(mid[2], hi[2], t);
          }
          if (tint) {
            const w = tint.mix * (1 - 0.58 * g);
            r = lerp(r, tint.rgb[0], w);
            gr = lerp(gr, tint.rgb[1], w);
            b = lerp(b, tint.rgb[2], w);
          }
          lut[off | i] = packRGBA(Math.round(r) & 255, Math.round(gr) & 255, Math.round(b) & 255);
        }
      }
      return lut;
    };

    fieldCanvas.width = NX;
    fieldCanvas.height = NY;
    const ctx = fieldCanvas.getContext('2d', { alpha: false });
    const imgData = ctx.createImageData(NX, NY);
    const pix32 = new Uint32Array(imgData.data.buffer);
    const hudCtx = hudCanvas ? hudCanvas.getContext('2d', { alpha: true }) : null;

    const luts = { dark: buildLUT('dark'), light: buildLUT('light') };
    let activeTheme = getTheme();
    let activeLUT = luts[activeTheme];

    const Ez = new Float32Array(N);
    const Ezx = new Float32Array(N);
    const Ezy = new Float32Array(N);
    const Hx = new Float32Array(N);
    const Hy = new Float32Array(N);
    const caE = new Float32Array(N);
    const cbE = new Float32Array(N);
    const matMask = new Uint8Array(N);

    const caEx = new Float32Array(NX);
    const cbEx = new Float32Array(NX);
    const daHy = new Float32Array(NX);
    const dbHy = new Float32Array(NX);
    const caEy = new Float32Array(NY);
    const cbEy = new Float32Array(NY);
    const daHx = new Float32Array(NY);
    const dbHx = new Float32Array(NY);

    const halfS = 0.5 * S;
    for (let x = 0; x < NX; x++) {
      const sxE = boundarySigma(x, NX);
      const sxHy = boundarySigma(x + 0.5, NX);
      caEx[x] = (1 - halfS * sxE) / (1 + halfS * sxE);
      cbEx[x] = S / (1 + halfS * sxE);
      daHy[x] = (1 - halfS * sxHy) / (1 + halfS * sxHy);
      dbHy[x] = S / (1 + halfS * sxHy);
    }
    for (let y = 0; y < NY; y++) {
      const syE = boundarySigma(y, NY);
      const syHx = boundarySigma(y + 0.5, NY);
      caEy[y] = (1 - halfS * syE) / (1 + halfS * syE);
      cbEy[y] = S / (1 + halfS * syE);
      daHx[y] = (1 - halfS * syHx) / (1 + halfS * syHx);
      dbHx[y] = S / (1 + halfS * syHx);
    }

    const gaussKernel = new Float32Array(49);
    let gi = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        gaussKernel[gi++] = Math.exp(-(dx * dx + dy * dy) / (2 * 1.35 * 1.35));
      }
    }

    const MAX_PULSES = 24;
    let pulseCursor = 0;
    const pulseActive = new Uint8Array(MAX_PULSES);
    const pulseX = new Int16Array(MAX_PULSES);
    const pulseY = new Int16Array(MAX_PULSES);
    const pulseT0 = new Float32Array(MAX_PULSES);
    const pulseSig = new Float32Array(MAX_PULSES);
    const pulseAmp = new Float32Array(MAX_PULSES);
    const pulseOmega = new Float32Array(MAX_PULSES);

    let preset = 'brain-phantom';
    let stepCount = 0;
    let peakAbsEz = 0;
    let userPaused = false;
    let showHud = true;
    let currentTargetFps = 30;
    let burstUntil = 0;
    let fpsEma = 30;
    let stepMsEma = 0.35;
    let lastTelemetryMs = 0;

    let probeActive = false;
    let probeX = -1;
    let probeY = -1;
    let hudDirty = true;
    let hudW = 0;
    let hudH = 0;
    let hudDpr = 1;

    const fpsEl = document.getElementById('wf-fps');
    const peakEl = document.getElementById('wf-peak');
    const probeEl = document.getElementById('wf-probe');
    const toggleBtn = document.getElementById('wf-toggle');
    const clearBtn = document.getElementById('wf-clear');
    const hudBtn = document.getElementById('wf-hud-toggle');
    const presetBtns = Array.from(document.querySelectorAll('[data-wf-preset]'));

    const buildMedia = () => {
      caE.fill(1.0);
      cbE.fill(S);
      matMask.fill(0);
      if (preset === 'brain-phantom') {
        const invSkullRx2 = 1 / (PHANTOM.skullRx * PHANTOM.skullRx);
        const invSkullRy2 = 1 / (PHANTOM.skullRy * PHANTOM.skullRy);
        const invBrainRx2 = 1 / (PHANTOM.brainRx * PHANTOM.brainRx);
        const invBrainRy2 = 1 / (PHANTOM.brainRy * PHANTOM.brainRy);
        const hemR2 = PHANTOM.hemR * PHANTOM.hemR;
        for (let y = PML; y < NY - PML; y++) {
          const dy = y - PHANTOM.cy;
          const dy2 = dy * dy;
          const row = y * NX;
          for (let x = PML; x < NX - PML; x++) {
            const dx = x - PHANTOM.cx;
            const dx2 = dx * dx;
            if (dx2 * invSkullRx2 + dy2 * invSkullRy2 <= 1.0) {
              const k = row + x;
              let ie, sig, m;
              if (dx2 * invBrainRx2 + dy2 * invBrainRy2 <= 1.0) {
                const dhx = x - PHANTOM.hemX;
                const dhy = y - PHANTOM.hemY;
                if (dhx * dhx + dhy * dhy <= hemR2) {
                  ie = 1.0 / 7.5; sig = 0.014; m = 3;
                } else {
                  ie = 1.0 / 3.8; sig = 0.008; m = 2;
                }
              } else {
                ie = 1.0 / 2.4; sig = 0.004; m = 1;
              }
              const b = halfS * sig * ie;
              caE[k] = (1.0 - b) / (1.0 + b);
              cbE[k] = (S * ie) / (1.0 + b);
              matMask[k] = m;
            }
          }
        }
      } else if (preset === 'mimo-8tx') {
        for (let m = 0; m < MIMO.count; m++) {
          const ty = MIMO.y0 + m * MIMO.pitch;
          matMask[ty * NX + MIMO.txX] = 3;
          matMask[ty * NX + MIMO.txX - 1] = 3;
        }
      }
      hudDirty = true;
    };

    const injectGaussian = (cx, cy, amp) => {
      const ix = Math.max(PML + 3, Math.min(NX - PML - 4, cx | 0));
      const iy = Math.max(PML + 3, Math.min(NY - PML - 4, cy | 0));
      let kIdx = 0;
      for (let dy = -3; dy <= 3; dy++) {
        const row = (iy + dy) * NX + ix;
        for (let dx = -3; dx <= 3; dx++) {
          Ez[row + dx] += amp * gaussKernel[kIdx++];
        }
      }
    };

    const injectCompact3x3 = (cx, cy, amp) => {
      const r0 = (cy - 1) * NX + cx;
      const r1 = cy * NX + cx;
      const r2 = (cy + 1) * NX + cx;
      const a2 = amp * 0.45;
      const a3 = amp * 0.2;
      Ez[r0 - 1] += a3; Ez[r0] += a2; Ez[r0 + 1] += a3;
      Ez[r1 - 1] += a2; Ez[r1] += amp; Ez[r1 + 1] += a2;
      Ez[r2 - 1] += a3; Ez[r2] += a2; Ez[r2 + 1] += a3;
    };

    const applySources = () => {
      const n = stepCount;
      if (preset === 'brain-phantom') {
        const lt = n % 160;
        const dt = lt - 28;
        if (dt > -28 && dt < 28) {
          const env = Math.exp(-(dt * dt) / (2 * 7.5 * 7.5));
          injectGaussian(PHANTOM.txX, PHANTOM.txY, 0.85 * env * Math.sin((2 * Math.PI * lt) / 36));
        }
      } else if (preset === 'mimo-8tx') {
        const omega = (2 * Math.PI) / 22;
        const k0 = (2 * Math.PI) / 11;
        const steerSin = 0.53 * Math.sin((2 * Math.PI * n) / 720);
        for (let m = 0; m < MIMO.count; m++) {
          const age = n - m * 3;
          if (age < 0) continue;
          const ramp = age < 20 ? 0.5 - 0.5 * Math.cos((Math.PI * age) / 20) : 1.0;
          const taper = 0.55 + 0.45 * Math.sin((Math.PI * (m + 0.5)) / MIMO.count);
          const phase = k0 * MIMO.pitch * (m - 3.5) * steerSin;
          injectCompact3x3(MIMO.txX, MIMO.y0 + m * MIMO.pitch, 0.24 * ramp * taper * Math.sin(omega * n - phase));
        }
      } else {
        const lt = n % 130;
        const dt = lt - 24;
        if (dt > -24 && dt < 24) {
          const env = Math.exp(-(dt * dt) / (2 * 6.0 * 6.0));
          injectGaussian(112, 48, 0.9 * env * Math.sin((2 * Math.PI * lt) / 24));
        }
      }

      for (let i = 0; i < MAX_PULSES; i++) {
        if (!pulseActive[i]) continue;
        const dt = n - pulseT0[i];
        const sig = pulseSig[i];
        if (dt > 3.5 * sig) {
          pulseActive[i] = 0;
          continue;
        }
        if (dt >= -3.5 * sig) {
          const env = Math.exp(-(dt * dt) / (2 * sig * sig));
          injectGaussian(pulseX[i], pulseY[i], pulseAmp[i] * env * Math.sin(pulseOmega[i] * dt));
        }
      }
    };

    const updatePMLStrip = (y0, y1, x0, x1) => {
      for (let y = y0; y < y1; y++) {
        const row = y * NX;
        const pr = row - NX;
        const cay = caEy[y];
        const cby = cbEy[y];
        for (let x = x0; x < x1; x++) {
          const k = row + x;
          let vx = caEx[x] * Ezx[k] + cbEx[x] * (Hy[k] - Hy[k - 1]);
          let vy = cay * Ezy[k] - cby * (Hx[k] - Hx[pr + x]);
          if (vx > -FLUSH && vx < FLUSH) vx = 0;
          if (vy > -FLUSH && vy < FLUSH) vy = 0;
          Ezx[k] = vx;
          Ezy[k] = vy;
          Ez[k] = vx + vy;
        }
      }
    };

    const stepOnce = () => {
      for (let y = 0; y < NY - 1; y++) {
        const row = y * NX;
        const nr = row + NX;
        const da = daHx[y];
        const db = dbHx[y];
        for (let x = 0; x < NX; x++) {
          const k = row + x;
          let v = da * Hx[k] - db * (Ez[nr + x] - Ez[k]);
          if (v > -FLUSH && v < FLUSH) v = 0;
          Hx[k] = v;
        }
      }
      for (let y = 0; y < NY; y++) {
        const row = y * NX;
        for (let x = 0; x < NX - 1; x++) {
          const k = row + x;
          let v = daHy[x] * Hy[k] + dbHy[x] * (Ez[k + 1] - Ez[k]);
          if (v > -FLUSH && v < FLUSH) v = 0;
          Hy[k] = v;
        }
      }
      const yEnd = NY - PML;
      const xEnd = NX - PML;
      let peak = 0;
      for (let y = PML; y < yEnd; y++) {
        const row = y * NX;
        const pr = row - NX;
        for (let x = PML; x < xEnd; x++) {
          const k = row + x;
          const curlH = (Hy[k] - Hy[k - 1]) - (Hx[k] - Hx[pr + x]);
          let v = caE[k] * Ez[k] + cbE[k] * curlH;
          if (v > -FLUSH && v < FLUSH) v = 0;
          Ez[k] = v;
          const av = v < 0 ? -v : v;
          if (av > peak) peak = av;
        }
      }
      updatePMLStrip(1, PML, 1, NX - 1);
      updatePMLStrip(yEnd, NY - 1, 1, NX - 1);
      updatePMLStrip(PML, yEnd, 1, PML);
      updatePMLStrip(PML, yEnd, xEnd, NX - 1);
      applySources();
      peakAbsEz = peak;
      stepCount++;
    };

    const renderField = () => {
      for (let k = 0; k < N; k++) {
        const x = Ez[k] * 2.75;
        const s = x / (1 + (x < 0 ? -x : x));
        const bin = ((s * 255) + 255.5) | 0;
        pix32[k] = activeLUT[(matMask[k] << 9) | bin];
      }
      ctx.putImageData(imgData, 0, 0);
    };

    const syncHudSize = () => {
      if (!hudCanvas) return;
      const rect = fieldCanvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w !== hudW || h !== hudH || dpr !== hudDpr) {
        hudW = w;
        hudH = h;
        hudDpr = dpr;
        hudCanvas.width = Math.round(w * dpr);
        hudCanvas.height = Math.round(h * dpr);
        hudDirty = true;
      }
    };

    const renderHud = () => {
      if (!hudCtx || hudW <= 1 || hudH <= 1) return;
      hudCtx.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
      hudCtx.clearRect(0, 0, hudW, hudH);
      if (!showHud) {
        hudDirty = false;
        return;
      }
      const dark = activeTheme === 'dark';
      const sx = hudW / NX;
      const sy = hudH / NY;

      hudCtx.save();
      const px = PML * sx;
      const py = PML * sy;
      const pw = (NX - 2 * PML) * sx;
      const ph = (NY - 2 * PML) * sy;

      hudCtx.strokeStyle = dark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(17, 18, 22, 0.16)';
      hudCtx.lineWidth = 1;
      hudCtx.setLineDash([3, 5]);
      hudCtx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, Math.round(pw), Math.round(ph));
      hudCtx.setLineDash([]);

      if (preset === 'brain-phantom') {
        const cx = (PHANTOM.cx + 0.5) * sx;
        const cy = (PHANTOM.cy + 0.5) * sy;
        hudCtx.strokeStyle = dark ? 'rgba(237, 240, 245, 0.36)' : 'rgba(17, 18, 22, 0.34)';
        hudCtx.lineWidth = 1.1;
        hudCtx.beginPath();
        hudCtx.ellipse(cx, cy, PHANTOM.skullRx * sx, PHANTOM.skullRy * sy, 0, 0, Math.PI * 2);
        hudCtx.stroke();

        hudCtx.strokeStyle = dark ? 'rgba(78, 201, 255, 0.34)' : 'rgba(29, 78, 120, 0.36)';
        hudCtx.lineWidth = 1;
        hudCtx.setLineDash([4, 4]);
        hudCtx.beginPath();
        hudCtx.ellipse(cx, cy, PHANTOM.brainRx * sx, PHANTOM.brainRy * sy, 0, 0, Math.PI * 2);
        hudCtx.stroke();
        hudCtx.setLineDash([]);

        const hx = (PHANTOM.hemX + 0.5) * sx;
        const hy = (PHANTOM.hemY + 0.5) * sy;
        hudCtx.strokeStyle = dark ? 'rgba(255, 110, 94, 0.78)' : 'rgba(186, 41, 31, 0.78)';
        hudCtx.lineWidth = 1.3;
        hudCtx.beginPath();
        hudCtx.ellipse(hx, hy, PHANTOM.hemR * sx, PHANTOM.hemR * sy, 0, 0, Math.PI * 2);
        hudCtx.stroke();

        if (hudW >= 680) {
          hudCtx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace';
          hudCtx.textBaseline = 'middle';
          hudCtx.fillStyle = dark ? 'rgba(237, 240, 245, 0.62)' : 'rgba(17, 18, 22, 0.68)';
          hudCtx.fillText('SKULL er=2.4', cx + PHANTOM.skullRx * sx + 8, cy - PHANTOM.skullRy * sy * 0.58);
          hudCtx.fillStyle = dark ? 'rgba(255, 110, 94, 0.90)' : 'rgba(186, 41, 31, 0.90)';
          hudCtx.fillText('ICH er=7.5', hx + PHANTOM.hemR * sx + 8, hy);
        }
      } else if (preset === 'mimo-8tx') {
        hudCtx.strokeStyle = dark ? 'rgba(255, 110, 94, 0.75)' : 'rgba(186, 41, 31, 0.75)';
        hudCtx.lineWidth = 1.1;
        for (let m = 0; m < MIMO.count; m++) {
          const tx = (MIMO.txX + 0.5) * sx;
          const ty = (MIMO.y0 + m * MIMO.pitch + 0.5) * sy;
          hudCtx.strokeRect(tx - 3.5, ty - 2.5, 7, 5);
        }
      }

      if (probeActive && probeX >= 0 && probeX < NX && probeY >= 0 && probeY < NY) {
        const cx = (probeX + 0.5) * sx;
        const cy = (probeY + 0.5) * sy;
        const k = probeY * NX + probeX;
        const ezVal = Ez[k];
        const inPml = probeX < PML || probeX >= NX - PML || probeY < PML || probeY >= NY - PML;
        const matName = inPml ? 'BERENGER PML' : (preset === 'mimo-8tx' ? MAT_LABELS_MIMO[matMask[k]] : MAT_LABELS[matMask[k]]);

        hudCtx.strokeStyle = dark ? 'rgba(237, 240, 245, 0.16)' : 'rgba(17, 18, 22, 0.14)';
        hudCtx.lineWidth = 1;
        hudCtx.beginPath();
        hudCtx.moveTo(Math.round(cx) + 0.5, 0); hudCtx.lineTo(Math.round(cx) + 0.5, hudH);
        hudCtx.moveTo(0, Math.round(cy) + 0.5); hudCtx.lineTo(hudW, Math.round(cy) + 0.5);
        hudCtx.stroke();

        hudCtx.strokeStyle = ezVal >= 0 ? (dark ? '#ff6e5e' : '#ba291f') : (dark ? '#4ec9ff' : '#1d4e78');
        hudCtx.lineWidth = 1.5;
        hudCtx.beginPath();
        hudCtx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        hudCtx.stroke();

        const sign = ezVal >= 0 ? '+' : '';
        const line1 = `(${String(probeX).padStart(3, '0')}, ${String(probeY).padStart(2, '0')}) Ez ${sign}${ezVal.toFixed(3)}`;
        hudCtx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace';
        const tw = Math.max(hudCtx.measureText(line1).width, hudCtx.measureText(matName).width);
        const boxW = tw + 16;
        const boxH = 34;
        const bx = cx + 14 + boxW > hudW - 10 ? cx - 14 - boxW : cx + 14;
        const by = cy - boxH - 10 < 10 ? cy + 12 : cy - boxH - 10;

        hudCtx.fillStyle = dark ? 'rgba(7, 8, 11, 0.90)' : 'rgba(253, 252, 250, 0.94)';
        hudCtx.strokeStyle = dark ? 'rgba(105, 116, 138, 0.85)' : 'rgba(110, 114, 124, 0.85)';
        hudCtx.lineWidth = 1;
        hudCtx.fillRect(bx, by, boxW, boxH);
        hudCtx.strokeRect(bx, by, boxW, boxH);

        hudCtx.textBaseline = 'top';
        hudCtx.fillStyle = dark ? '#edf0f5' : '#111216';
        hudCtx.fillText(line1, bx + 8, by + 6);
        hudCtx.fillStyle = dark ? '#a4adbe' : '#424650';
        hudCtx.fillText(matName, bx + 8, by + 19);
      }
      hudCtx.restore();
      hudDirty = false;
    };

    const emitTelemetry = () => {
      const reduced = isReducedMotion();
      if (fpsEl) {
        if (reduced) fpsEl.textContent = 'STATIC 0 Hz';
        else if (userPaused) fpsEl.textContent = 'PAUSED 0 Hz';
        else fpsEl.textContent = `${Math.round(fpsEma)} FPS (${currentTargetFps >= 55 ? 'BURST' : 'AMB'}) ${stepMsEma.toFixed(2)} ms`;
      }
      if (peakEl) peakEl.textContent = `|Ez|max ${peakAbsEz.toFixed(2)}`;
      if (probeEl) {
        if (probeActive && probeX >= 0) {
          const v = Ez[probeY * NX + probeX];
          probeEl.textContent = `(${probeX},${probeY}) Ez=${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
        } else {
          probeEl.textContent = '180x96 Berenger PML S=0.50';
        }
      }
      if (toggleBtn) {
        toggleBtn.textContent = userPaused || reduced ? 'Play' : 'Pause';
        toggleBtn.setAttribute('aria-pressed', String(userPaused));
      }
    };

    const applyTargetFps = (fps) => {
      if (currentTargetFps === fps) return;
      currentTargetFps = fps;
      scheduler.setTargetFps('waveforge-observatory', fps);
    };

    const triggerBurst = () => {
      burstUntil = performance.now() + 1500;
      applyTargetFps(60);
    };

    const spawnPulse = (gx, gy, amp = 1.35, sig = 5.5) => {
      const idx = pulseCursor;
      pulseCursor = (pulseCursor + 1) % MAX_PULSES;
      pulseActive[idx] = 1;
      pulseX[idx] = gx;
      pulseY[idx] = gy;
      pulseT0[idx] = stepCount + 12;
      pulseSig[idx] = sig;
      pulseAmp[idx] = amp;
      pulseOmega[idx] = (2 * Math.PI) / 22;

      if (isReducedMotion() || userPaused) {
        for (let s = 0; s < 28; s++) stepOnce();
        renderField();
        renderHud();
        emitTelemetry();
      } else {
        triggerBurst();
      }
    };

    const renderStaticSnapshot = () => {
      if (stepCount === 0) {
        const nSteps = preset === 'brain-phantom' ? 210 : preset === 'mimo-8tx' ? 180 : 80;
        for (let s = 0; s < nSteps; s++) stepOnce();
      }
      renderField();
      syncHudSize();
      renderHud();
      emitTelemetry();
    };

    const clearTank = () => {
      Ez.fill(0); Ezx.fill(0); Ezy.fill(0); Hx.fill(0); Hy.fill(0); pulseActive.fill(0);
      stepCount = 0;
      peakAbsEz = 0;
      renderField();
      renderHud();
      emitTelemetry();
    };

    /* Pointer excitation with 8px touch-slop + pan-y guard */
    let pointerId = -1;
    let pointerType = '';
    let downX = 0;
    let downY = 0;
    let touchMode = 'idle';
    let mouseDragging = false;
    let lastDragMs = 0;
    let lastDragGx = -999;
    let lastDragGy = -999;

    const clientToGrid = (cx, cy) => {
      const r = fieldCanvas.getBoundingClientRect();
      const gx = Math.max(0, Math.min(NX - 1, Math.floor(((cx - r.left) / (r.width || 1)) * NX)));
      const gy = Math.max(0, Math.min(NY - 1, Math.floor(((cy - r.top) / (r.height || 1)) * NY)));
      return [gx, gy];
    };

    const maybeEmitDrag = (gx, gy, now) => {
      if (now - lastDragMs < 45) return;
      const dgx = gx - lastDragGx;
      const dgy = gy - lastDragGy;
      if (dgx * dgx + dgy * dgy < 6.25) return;
      lastDragMs = now;
      lastDragGx = gx;
      lastDragGy = gy;
      spawnPulse(gx, gy, 0.62, 4.2);
    };

    fieldCanvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      pointerId = ev.pointerId;
      pointerType = ev.pointerType || 'mouse';
      downX = ev.clientX;
      downY = ev.clientY;
      const [gx, gy] = clientToGrid(ev.clientX, ev.clientY);
      if (pointerType === 'touch') {
        touchMode = 'pending';
        mouseDragging = false;
      } else {
        mouseDragging = true;
        probeActive = true;
        probeX = gx;
        probeY = gy;
        lastDragMs = performance.now();
        lastDragGx = gx;
        lastDragGy = gy;
        spawnPulse(gx, gy, 1.35, 5.5);
      }
    }, { passive: true });

    fieldCanvas.addEventListener('pointermove', (ev) => {
      const [gx, gy] = clientToGrid(ev.clientX, ev.clientY);
      if (ev.pointerType !== 'touch') {
        probeActive = true;
        if (gx !== probeX || gy !== probeY) {
          probeX = gx;
          probeY = gy;
          hudDirty = true;
          if (userPaused || isReducedMotion()) {
            renderHud();
            emitTelemetry();
          }
        }
        if (mouseDragging && ev.pointerId === pointerId) {
          maybeEmitDrag(gx, gy, performance.now());
        }
        return;
      }
      if (ev.pointerId !== pointerId || touchMode === 'idle' || touchMode === 'scroll') return;
      const dx = Math.abs(ev.clientX - downX);
      const dy = Math.abs(ev.clientY - downY);
      if (touchMode === 'pending') {
        if (Math.hypot(dx, dy) < 8) return;
        if (dy >= dx * 0.8) { touchMode = 'scroll'; return; }
        touchMode = 'drag';
        lastDragMs = 0; lastDragGx = -999; lastDragGy = -999;
      }
      if (touchMode === 'drag') maybeEmitDrag(gx, gy, performance.now());
    }, { passive: true });

    fieldCanvas.addEventListener('pointerup', (ev) => {
      if (ev.pointerId !== pointerId) return;
      if (pointerType === 'touch' && touchMode === 'pending') {
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) <= 8) {
          const [gx, gy] = clientToGrid(ev.clientX, ev.clientY);
          spawnPulse(gx, gy, 1.35, 5.5);
        }
      }
      pointerId = -1; touchMode = 'idle'; mouseDragging = false;
    }, { passive: true });

    fieldCanvas.addEventListener('pointercancel', () => {
      pointerId = -1; touchMode = 'idle'; mouseDragging = false;
    }, { passive: true });

    fieldCanvas.addEventListener('pointerleave', () => {
      probeActive = false; probeX = -1; probeY = -1; mouseDragging = false; hudDirty = true;
      renderHud();
      emitTelemetry();
    }, { passive: true });

    if ('ResizeObserver' in window && hudCanvas) {
      new ResizeObserver(() => { syncHudSize(); renderHud(); }).observe(fieldCanvas);
    } else {
      window.addEventListener('resize', () => { syncHudSize(); renderHud(); }, { passive: true });
    }

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        preset = btn.dataset.wfPreset;
        presetBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        buildMedia();
        clearTank();
        if (isReducedMotion()) renderStaticSnapshot();
      });
    });

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        userPaused = !userPaused;
        if (userPaused) { burstUntil = 0; applyTargetFps(30); }
        scheduler.setPaused('waveforge-observatory', userPaused);
        emitTelemetry();
      });
    }

    if (clearBtn) clearBtn.addEventListener('click', clearTank);

    if (hudBtn) {
      hudBtn.addEventListener('click', () => {
        showHud = !showHud;
        hudBtn.setAttribute('aria-pressed', String(showHud));
        hudBtn.textContent = showHud ? 'HUD: On' : 'HUD: Off';
        hudDirty = true;
        renderHud();
      });
    }

    themeListeners.add((theme) => {
      activeTheme = theme;
      activeLUT = luts[theme];
      hudDirty = true;
      renderField();
      renderHud();
    });

    buildMedia();
    syncHudSize();
    renderStaticSnapshot();

    scheduler.register({
      id: 'waveforge-observatory',
      element: fieldCanvas,
      targetFps: 30,
      respectReducedMotion: true,
      renderStatic: renderStaticSnapshot,
      onVisibility: (vis) => {
        if (!vis) { burstUntil = 0; applyTargetFps(30); }
      },
      tick: (dt, now) => {
        if (burstUntil > 0 && now >= burstUntil) {
          burstUntil = 0;
          applyTargetFps(30);
        }
        const steps = currentTargetFps >= 55 ? 1 : 2;
        const t0 = performance.now();
        for (let s = 0; s < steps; s++) stepOnce();
        stepMsEma = stepMsEma * 0.88 + ((performance.now() - t0) / steps) * 0.12;
        renderField();
        if (hudCtx && (hudDirty || probeActive)) renderHud();
        if (dt > 0) fpsEma = fpsEma * 0.88 + (1000 / dt) * 0.12;
        if (now - lastTelemetryMs >= 140) {
          lastTelemetryMs = now;
          emitTelemetry();
        }
      },
    });
  });

  /* ------------------------------------------------------------------------
   * 7. Section 01A: WaveForge Interactive Log-Scale Throughput SVG Curve
   * ------------------------------------------------------------------------ */
  bootModule('waveforge-chart', () => {
    const svg = document.getElementById('wf-bench-svg');
    const readout = document.getElementById('wf-bench-readout');
    const modeBtns = Array.from(document.querySelectorAll('[data-wf-chart]'));
    if (!svg) return;

    const DATA = [
      { grid: '64^2',   t4: 7,    meep: 14, speedup: 0.5,  note: 'Small grid launch overhead' },
      { grid: '128^2',  t4: 24,   meep: 20, speedup: 1.2,  note: 'Crossover vs Meep CPU' },
      { grid: '256^2',  t4: 102,  meep: 15, speedup: 6.8,  note: '6.8x Tesla T4 speedup' },
      { grid: '512^2',  t4: 384,  meep: 16, speedup: 24.0, note: '24x Tesla T4 speedup' },
      { grid: '1024^2', t4: 1481, meep: 16, speedup: 92.0, note: '92x est. vs Meep CPU' },
      { grid: '2xT4',   t4: 2871, meep: 16, speedup: 179,  note: 'Kaggle 2xT4 multi-GPU peak' },
    ];

    let mode = 'mcells';
    let selectedIdx = 4;

    const W = 480;
    const H = 220;
    const PAD = { l: 52, r: 22, t: 22, b: 36 };
    const pw = W - PAD.l - PAD.r;
    const ph = H - PAD.t - PAD.b;

    const renderChart = () => {
      svg.innerHTML = '';
      const minV = mode === 'mcells' ? 5 : 0.4;
      const maxV = mode === 'mcells' ? 4000 : 250;
      const logMin = Math.log10(minV);
      const logMax = Math.log10(maxV);
      const yFor = (v) => PAD.t + ph * (1 - (Math.log10(Math.max(minV, v)) - logMin) / (logMax - logMin));
      const xFor = (i) => PAD.l + (i / (DATA.length - 1)) * pw;

      const ticks = mode === 'mcells' ? [10, 100, 1000, 3000] : [1, 10, 100, 200];
      ticks.forEach((tk) => {
        const y = yFor(tk);
        svg.appendChild(createSvgEl('line', { x1: PAD.l, y1: y.toFixed(1), x2: W - PAD.r, y2: y.toFixed(1), stroke: '#1f2636', 'stroke-width': 1 }));
        const lbl = createSvgEl('text', { x: PAD.l - 8, y: (y + 3.5).toFixed(1), fill: '#9aa5b8', 'font-size': 10, 'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'end' });
        lbl.textContent = mode === 'mcells' ? String(tk) : `${tk}x`;
        svg.appendChild(lbl);
      });

      const gpuPts = DATA.map((d, i) => `${xFor(i).toFixed(1)},${yFor(mode === 'mcells' ? d.t4 : d.speedup).toFixed(1)}`);
      const areaPts = `${xFor(0).toFixed(1)},${(PAD.t + ph).toFixed(1)} ${gpuPts.join(' ')} ${xFor(DATA.length - 1).toFixed(1)},${(PAD.t + ph).toFixed(1)}`;
      svg.appendChild(createSvgEl('polygon', { points: areaPts, fill: 'rgba(78, 201, 255, 0.14)' }));

      if (mode === 'mcells') {
        const cpuPts = DATA.map((d, i) => `${xFor(i).toFixed(1)},${yFor(d.meep).toFixed(1)}`).join(' ');
        svg.appendChild(createSvgEl('polyline', { points: cpuPts, fill: 'none', stroke: '#9aa5b8', 'stroke-width': 1.6, 'stroke-dasharray': '4 3' }));
      } else {
        const y1 = yFor(1);
        svg.appendChild(createSvgEl('line', { x1: PAD.l, y1: y1.toFixed(1), x2: W - PAD.r, y2: y1.toFixed(1), stroke: '#9aa5b8', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }));
      }

      svg.appendChild(createSvgEl('polyline', { points: gpuPts.join(' '), fill: 'none', stroke: '#4ec9ff', 'stroke-width': 2.2 }));

      const sel = DATA[selectedIdx];
      const sx = xFor(selectedIdx);
      const sy = yFor(mode === 'mcells' ? sel.t4 : sel.speedup);
      svg.appendChild(createSvgEl('line', { x1: sx.toFixed(1), y1: PAD.t, x2: sx.toFixed(1), y2: PAD.t + ph, stroke: '#ff6e5e', 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }));

      DATA.forEach((d, i) => {
        const x = xFor(i);
        const y = yFor(mode === 'mcells' ? d.t4 : d.speedup);
        const isSel = i === selectedIdx;
        svg.appendChild(createSvgEl('circle', {
          cx: x.toFixed(1), cy: y.toFixed(1), r: isSel ? 5.2 : 3.5,
          fill: isSel ? '#ff6e5e' : '#4ec9ff', stroke: '#0a0c11', 'stroke-width': 1.5,
        }));
        const xl = createSvgEl('text', {
          x: x.toFixed(1), y: H - 10, fill: isSel ? '#edf0f5' : '#9aa5b8',
          'font-size': 10, 'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle',
        });
        xl.textContent = d.grid;
        svg.appendChild(xl);

        const hit = createSvgEl('rect', {
          x: (x - pw / (DATA.length * 2)).toFixed(1), y: PAD.t, width: (pw / DATA.length).toFixed(1), height: ph + 24,
          fill: 'transparent', style: 'cursor:pointer',
        });
        hit.addEventListener('pointerenter', () => { selectedIdx = i; renderChart(); });
        hit.addEventListener('click', () => { selectedIdx = i; renderChart(); });
        svg.appendChild(hit);
      });

      if (readout) {
        readout.innerHTML = '';
        const a = document.createElement('span');
        a.className = 'wf-readout-hi';
        a.textContent = `${sel.grid}: ${sel.t4.toLocaleString()} Mcells/s`;
        const b = document.createElement('span');
        b.className = 'wf-readout-accent';
        b.textContent = `${sel.speedup}x vs Meep CPU (${sel.meep} Mcells/s)`;
        readout.appendChild(a);
        readout.appendChild(b);
      }
    };

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.wfChart;
        modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        renderChart();
      });
    });

    renderChart();
  });

  /* ------------------------------------------------------------------------
   * 8. Section 01B: PhysioMIMO-Net 8-UCA Radar + 4-Stream Raw RF Oscilloscope
   * ------------------------------------------------------------------------ */
  bootModule('physiomimo-instrument', () => {
    const ucaSvg = document.getElementById('mimo-uca-svg');
    const tracesHost = document.getElementById('mimo-traces');
    const classBtns = Array.from(document.querySelectorAll('[data-mimo-class]'));
    if (!ucaSvg || !tracesHost) return;

    const CLASSES = {
      normal:   { label: 'Normal',   lesion: null,                           echoAmp: [0.15, 0.14, 0.15, 0.14], delay: [0.46, 0.48, 0.47, 0.45] },
      epidural: { label: 'Epidural', lesion: { x: 103, y: 54, rx: 11, ry: 7 }, echoAmp: [0.85, 0.56, 0.34, 0.24], delay: [0.34, 0.40, 0.52, 0.58] },
      subdural: { label: 'Subdural', lesion: { x: 58,  y: 58, rx: 14, ry: 6 }, echoAmp: [0.32, 0.78, 0.64, 0.30], delay: [0.54, 0.36, 0.42, 0.56] },
      ich:      { label: 'ICH',      lesion: { x: 88,  y: 74, rx: 9,  ry: 9 }, echoAmp: [0.52, 0.68, 0.90, 0.60], delay: [0.48, 0.46, 0.44, 0.50] },
    };

    let activeClass = 'epidural';
    let phase = 0;
    let tracePolylines = [];

    const renderUca = () => {
      ucaSvg.innerHTML = '';
      const cx = 81;
      const cy = 71;
      ucaSvg.appendChild(createSvgEl('circle', { cx, cy, r: 54, fill: 'none', stroke: '#273145', 'stroke-width': 1, 'stroke-dasharray': '3 3' }));
      ucaSvg.appendChild(createSvgEl('ellipse', { cx, cy, rx: 38, ry: 31, fill: '#141b29', stroke: '#69748a', 'stroke-width': 1.2 }));
      ucaSvg.appendChild(createSvgEl('ellipse', { cx, cy, rx: 31, ry: 25, fill: '#101725', stroke: '#38bdf8', 'stroke-opacity': 0.35, 'stroke-width': 1 }));

      const cfg = CLASSES[activeClass];
      if (cfg.lesion) {
        ucaSvg.appendChild(createSvgEl('ellipse', {
          cx: cfg.lesion.x, cy: cfg.lesion.y, rx: cfg.lesion.rx, ry: cfg.lesion.ry,
          fill: 'rgba(255, 110, 94, 0.42)', stroke: '#ff6e5e', 'stroke-width': 1.3,
        }));
      }

      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const ax = cx + Math.cos(ang) * 54;
        const ay = cy + Math.sin(ang) * 54;
        ucaSvg.appendChild(createSvgEl('circle', { cx: ax.toFixed(1), cy: ay.toFixed(1), r: 3.4, fill: i % 2 === 0 ? '#4ec9ff' : '#34d399' }));
      }

      const tag = createSvgEl('text', { x: 8, y: 15, fill: '#e8edf5', 'font-size': 10, 'font-family': 'JetBrains Mono, monospace' });
      tag.textContent = `8-UCA ${cfg.label.toUpperCase()}`;
      ucaSvg.appendChild(tag);
    };

    const buildTraces = () => {
      tracesHost.innerHTML = '';
      tracePolylines = [];
      for (let ch = 0; ch < 4; ch++) {
        const row = document.createElement('div');
        row.className = 'mimo-trace-row tabular';
        const lbl = document.createElement('span');
        lbl.textContent = `RX-0${ch + 1}`;
        const svg = createSvgEl('svg', { class: 'mimo-trace-svg', width: 180, height: 24, viewBox: '0 0 180 24', 'aria-hidden': 'true' });
        svg.appendChild(createSvgEl('line', { x1: 0, y1: 12, x2: 180, y2: 12, stroke: '#1f2636', 'stroke-width': 0.8 }));
        const poly = createSvgEl('polyline', { fill: 'none', stroke: ch % 2 === 0 ? '#4ec9ff' : '#ff6e5e', 'stroke-width': 1.4 });
        svg.appendChild(poly);
        const val = document.createElement('span');
        val.className = 'mimo-ch-val';
        row.appendChild(lbl);
        row.appendChild(svg);
        row.appendChild(val);
        tracesHost.appendChild(row);
        tracePolylines.push({ poly, val, ch });
      }
    };

    const updateTraces = (ph) => {
      const cfg = CLASSES[activeClass];
      tracePolylines.forEach(({ poly, val, ch }) => {
        const amp = cfg.echoAmp[ch];
        const center = cfg.delay[ch];
        const pts = [];
        for (let i = 0; i <= 60; i++) {
          const u = i / 60;
          const base = 0.25 * Math.exp(-Math.pow((u - 0.14) / 0.045, 2)) * Math.sin(42 * u + ph);
          const echo = amp * Math.exp(-Math.pow((u - center) / 0.06, 2)) * Math.sin(54 * (u - center) - ph);
          const y = 12 - (base + echo) * 9.5;
          pts.push(`${(u * 180).toFixed(1)},${y.toFixed(1)}`);
        }
        poly.setAttribute('points', pts.join(' '));
        val.textContent = `${(amp * 100).toFixed(0)}%`;
      });
    };

    classBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeClass = btn.dataset.mimoClass;
        classBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        renderUca();
        updateTraces(phase);
      });
    });

    renderUca();
    buildTraces();
    updateTraces(0);

    scheduler.register({
      id: 'mimo-oscilloscope',
      element: ucaSvg,
      targetFps: 24,
      respectReducedMotion: true,
      renderStatic: () => updateTraces(0),
      tick: (dt) => {
        phase += dt * 0.0055;
        updateTraces(phase);
      },
    });
  });

  /* ------------------------------------------------------------------------
   * 9. Section 01C: Ferrite OS UART0 Console + 4-Core SMP + BCM2711 Map
   * ------------------------------------------------------------------------ */
  bootModule('ferrite-console', () => {
    const consoleEl = document.getElementById('ferrite-console');
    const replayBtn = document.getElementById('ferrite-replay');
    const detailEl = document.getElementById('ferrite-mem-detail');
    const segBtns = Array.from(document.querySelectorAll('.mem-seg'));
    const coreBars = Array.from(document.querySelectorAll('.smp-bar-fill'));
    if (!consoleEl) return;

    const BOOT_LINES = [
      { ts: '0.000', tag: 'BOOT', msg: 'AArch64 EL2->EL1 drop (Rust, zero C/C++)' },
      { ts: '0.014', tag: 'MMU ', msg: '4-level page tables enabled at 0x00080000' },
      { ts: '0.029', tag: 'SMP ', msg: '4 Cortex-A72 cores online (BCM2711)' },
      { ts: '0.048', tag: 'VFS ', msg: 'FAT32 & ext2 mounted (fsck verified)' },
      { ts: '0.066', tag: 'NET ', msg: 'smoltcp IPv4 stack initialized' },
      { ts: '0.089', tag: 'GFX ', msg: 'IBM Plex framebuffer desktop ready' },
    ];

    const MEM_NOTES = {
      kernel: '0x00080000 Kernel entry: Rust + AArch64 boot, EL2 to EL1 drop, MMU paging, ~190,000 LOC.',
      smp: '4-Core SMP stacks: per-core interrupt stacks and lock-free scheduler queues on Cortex-A72.',
      fs: 'FAT / ext2 VFS cache: native Rust block drivers with fsck-verified image tests.',
      mmio: 'BCM2711 MMIO / Net: UART0, GIC-400, framebuffer, and smoltcp network stack.',
    };

    let timers = [];

    const renderBoot = (instant) => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
      consoleEl.innerHTML = '';

      const appendLine = (line, idx) => {
        const div = document.createElement('div');
        div.className = 'uart-line';
        const s1 = document.createElement('span'); s1.className = 'uart-ts'; s1.textContent = `[${line.ts}]`;
        const s2 = document.createElement('span'); s2.className = 'uart-ok'; s2.textContent = line.tag;
        const s3 = document.createElement('span'); s3.className = 'uart-msg'; s3.textContent = line.msg;
        div.appendChild(s1); div.appendChild(s2); div.appendChild(s3);
        consoleEl.appendChild(div);
        if (idx >= 2) {
          const loads = [0.76, 0.58, 0.64, 0.52];
          coreBars.forEach((bar, bi) => {
            bar.style.transform = `scaleX(${loads[bi] || 0.5})`;
          });
        }
      };

      if (instant || isReducedMotion()) {
        BOOT_LINES.forEach((l, i) => appendLine(l, i));
        return;
      }
      coreBars.forEach((bar) => { bar.style.transform = 'scaleX(0.12)'; });
      BOOT_LINES.forEach((l, i) => {
        timers.push(window.setTimeout(() => appendLine(l, i), i * 160));
      });
    };

    if (replayBtn) replayBtn.addEventListener('click', () => renderBoot(false));

    segBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        segBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (detailEl) detailEl.textContent = MEM_NOTES[btn.dataset.mem] || '';
      });
    });

    renderBoot(true);
  });

  /* ------------------------------------------------------------------------
   * 10. Section 01D: Polymarket Paper Trail SHA-256 Avalanche Chain
   * ------------------------------------------------------------------------ */
  bootModule('polymarket-chain', () => {
    const blocksHost = document.getElementById('chain-blocks');
    const tamperBtn = document.getElementById('chain-tamper-btn');
    if (!blocksHost) return;

    const hexToBits = (hex) => {
      let bits = '';
      for (let i = 0; i < hex.length; i++) {
        bits += parseInt(hex[i], 16).toString(2).padStart(4, '0');
      }
      return bits;
    };

    const hammingHex = (a, b) => {
      const ba = hexToBits(a);
      const bb = hexToBits(b);
      let d = 0;
      for (let i = 0; i < Math.min(ba.length, bb.length); i++) {
        if (ba[i] !== bb[i]) d++;
      }
      return d;
    };

    const sha256Hex = async (msg) => {
      if (window.crypto && window.crypto.subtle && window.isSecureContext) {
        const buf = new TextEncoder().encode(msg);
        const hash = await window.crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      /* Deterministic 64-hex fallback for non-secure local preview */
      let h1 = 0x6a09e667 >>> 0;
      let h2 = 0xbb67ae85 >>> 0;
      for (let i = 0; i < msg.length; i++) {
        h1 = Math.imul(h1 ^ msg.charCodeAt(i), 2654435761) >>> 0;
        h2 = Math.imul(h2 ^ (msg.charCodeAt(i) + i), 2246822519) >>> 0;
      }
      return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).repeat(4);
    };

    let tampered = false;
    let baselineHashes = null;

    const computeChain = async (isTampered) => {
      const d1 = await sha256Hex('GENESIS|Day01|p=0.61');
      const d2Payload = isTampered ? 'Day02|p=0.62' : 'Day02|p=0.58';
      const d2 = await sha256Hex(`${d1}|${d2Payload}`);
      const d3 = await sha256Hex(`${d2}|Day03|p=0.74`);
      return [
        { day: 'Day 01', payload: 'p = 0.61', hash: d1, bad: false },
        { day: 'Day 02', payload: isTampered ? 'p = 0.62 (edited)' : 'p = 0.58', hash: d2, bad: isTampered },
        { day: 'Day 03', payload: 'p = 0.74', hash: d3, bad: isTampered },
      ];
    };

    const renderChain = async () => {
      if (!baselineHashes) {
        const clean = await computeChain(false);
        baselineHashes = clean.map((c) => c.hash);
      }
      const rows = await computeChain(tampered);
      blocksHost.innerHTML = '';
      rows.forEach((r, idx) => {
        const card = document.createElement('div');
        card.className = `chain-block ${r.bad ? 'chain-block--tampered' : 'chain-block--valid'}`;
        const flips = r.bad && baselineHashes ? hammingHex(baselineHashes[idx], r.hash) : 0;
        const head = document.createElement('div');
        head.textContent = r.bad ? `${r.day} (${flips}/256 bits)` : `${r.day} (valid)`;
        const pay = document.createElement('div');
        pay.textContent = r.payload;
        const hEl = document.createElement('span');
        hEl.className = 'chain-hash';
        hEl.textContent = `${r.hash.slice(0, 14)}...`;
        card.appendChild(head);
        card.appendChild(pay);
        card.appendChild(hEl);
        blocksHost.appendChild(card);
      });
    };

    if (tamperBtn) {
      tamperBtn.addEventListener('click', () => {
        tampered = !tampered;
        tamperBtn.setAttribute('aria-pressed', String(tampered));
        tamperBtn.textContent = tampered ? 'Restore Clean Chain' : 'Simulate Tamper';
        renderChain();
      });
    }

    renderChain();
  });

  /* ------------------------------------------------------------------------
   * 11. Section 01E: Bitplane RTX 16K to 1M Log2 Context Spectrum
   * ------------------------------------------------------------------------ */
  bootModule('bitplane-ladder', () => {
    const btns = Array.from(document.querySelectorAll('[data-bp-len]'));
    const readout = document.getElementById('bp-tokens-readout');
    if (!btns.length) return;

    const META = {
      '16K':  '16K tokens (2^14) baseline sweep',
      '32K':  '32K tokens (2^15) mid-context sweep',
      '64K':  '64K tokens (2^16) long-context sweep',
      '128K': '128K tokens (2^17) RTX 5070 Ti 16 GB target',
      '256K': '256K tokens (2^18) KV compression regime',
      '512K': '512K tokens (2^19) sparse & quantized KV',
      '1M':   '1M tokens (2^20) upper ceiling (OOM logged)',
    };

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const len = btn.dataset.bpLen;
        btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        if (readout) readout.textContent = META[len] || len;
      });
    });
  });

  /* ------------------------------------------------------------------------
   * 12. Section 02: Editorial Publications Ledger (Spring Tabs, "/" & FLIP)
   * ------------------------------------------------------------------------ */
  let pubRecordsRef = [];
  let pubApplySearchFromMatrix = null;

  bootModule('publications-ledger', () => {
    const pubRoot = document.getElementById('publications');
    if (!pubRoot) return;
    const tabsBox = pubRoot.querySelector('.pub-tabs');
    const tabs = Array.from(pubRoot.querySelectorAll('.pub-tab'));
    const indicator = pubRoot.querySelector('.pub-tab-indicator');
    const searchWrap = pubRoot.querySelector('.pub-search-wrap');
    const searchInput = document.getElementById('pub-search');
    const clearBtn = document.getElementById('pub-search-clear');
    const listEl = document.getElementById('pub-list');
    const emptyEl = document.getElementById('pub-empty');
    const resetBtn = document.getElementById('pub-reset-btn');
    const liveCount = document.getElementById('pub-live-count');
    const liveAction = document.getElementById('pub-live-action');

    const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const readField = (el, f) => {
      const n = el.querySelector(`[data-bib-field="${f}"]`);
      if (!n) return '';
      return (n.dataset.bibValue ?? n.textContent ?? '').replace(/\s+/g, ' ').trim();
    };
    const readAuthors = (el) => {
      const box = el.querySelector('[data-bib-field="authors"]');
      if (!box) return [];
      const list = Array.from(box.querySelectorAll('.pub-author')).map((s) => s.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (box.textContent.includes('et al.')) list.push('others');
      return list;
    };
    const escBib = (v, acronyms = false) => {
      let out = v.replace(/\\/g, '\\textbackslash{}').replace(/([&%_$#{}])/g, '\\$1');
      if (acronyms) out = out.replace(/\b([A-Z0-9]*[A-Z]{2,}[A-Z0-9]*)\b/g, '{$1}');
      return out;
    };
    const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const STOP = new Set(['a', 'an', 'the', 'of', 'on', 'in', 'for', 'to', 'via', 'with', 'using', 'and']);
    const usedKeys = new Set();

    const makeKey = (fields) => {
      const surname = (fold(fields.authors[0] || 'rehman').split(/[\s,]+/).pop() || 'ref').replace(/[^a-z0-9]/g, '');
      const yr = (fields.year.match(/\d{4}/) || ['2025'])[0];
      const w = fold(fields.title).split(/[^a-z0-9]+/).find((t) => t.length > 2 && !STOP.has(t)) || 'paper';
      let k = `${surname}${yr}${w}`;
      let sfx = 0;
      while (usedKeys.has(k)) k = `${surname}${yr}${w}${String.fromCharCode(97 + sfx++)}`;
      usedKeys.add(k);
      return k;
    };

    const buildBib = (rec) => {
      const f = rec.fields;
      const type = rec.category === 'journal' ? 'article' : rec.category === 'conference' ? 'inproceedings' : 'unpublished';
      const lines = [];
      const add = (name, val) => { if (val) lines.push(`  ${name.padEnd(9)} = {${val}}`); };
      if (f.authors.length) add('author', f.authors.map((a) => escBib(a)).join(' and '));
      if (f.title) add('title', escBib(f.title, true));
      if (rec.category === 'journal') add('journal', escBib(f.venue, true));
      else if (rec.category === 'conference') add('booktitle', escBib(f.venue, true));
      else add('note', f.venue ? `Under review at ${escBib(f.venue, true)}` : 'Under review');
      if (f.year) add('year', f.year);
      if (f.volume) add('volume', escBib(f.volume));
      if (f.number) add('number', escBib(f.number));
      if (f.doi) add('doi', f.doi);
      return `@${type}{${rec.key},\n${lines.join(',\n')}\n}`;
    };

    const highlightBib = (raw) =>
      escHtml(raw)
        .replace(/^(@\w+)\{([^,]+),/m, '<span class="bib-type">$1</span>{<span class="bib-key">$2</span>,')
        .replace(/^(\s+\w+)(\s*=\s*)(\{.*\})(,?)$/gm, '<span class="bib-key">$1</span>$2<span class="bib-val">$3</span>$4');

    const records = Array.from(listEl.querySelectorAll('.pub-item')).map((el, i) => {
      const category = el.dataset.category || 'other';
      const idxLabel = String(i + 1).padStart(2, '0');
      const rail = el.querySelector('.pub-rail');
      const yearEl = el.querySelector('.pub-year');
      if (rail && yearEl && !rail.querySelector('.pub-rail-meta')) {
        const meta = document.createElement('div');
        meta.className = 'pub-rail-meta tabular';
        const idxSpan = document.createElement('span');
        idxSpan.className = 'pub-index';
        idxSpan.setAttribute('aria-hidden', 'true');
        idxSpan.textContent = idxLabel;
        meta.appendChild(idxSpan);
        yearEl.parentNode.insertBefore(meta, yearEl);
        meta.appendChild(yearEl);
      }
      const fields = {
        title: readField(el, 'title'),
        authors: readAuthors(el),
        venue: readField(el, 'venue'),
        year: readField(el, 'year'),
        volume: readField(el, 'volume'),
        number: readField(el, 'number'),
        doi: readField(el, 'doi'),
      };
      return {
        el,
        category,
        fields,
        key: makeKey(fields),
        bib: null,
        haystack: fold([fields.title, fields.authors.join(' '), fields.venue, fields.year, fields.doi, category].join(' ')),
        toggle: el.querySelector('.pub-bibtex-toggle'),
        drawer: el.querySelector('.pub-bibtex-drawer'),
        code: el.querySelector('.pub-bibtex-output'),
      };
    });

    pubRecordsRef = records;
    const recMap = new Map(records.map((r) => [r.el, r]));
    let activeFilter = 'all';
    let activeQuery = '';
    let minHeightTimer = 0;

    const moveInd = (tab) => {
      if (!tab || !indicator) return;
      indicator.style.setProperty('--ind-x', `${tab.offsetLeft}px`);
      indicator.style.setProperty('--ind-w', `${tab.offsetWidth}px`);
    };

    const setDrawer = (rec, open) => {
      if (!rec.drawer || !rec.toggle) return;
      if (open && rec.bib === null) {
        rec.bib = buildBib(rec);
        if (rec.code) rec.code.innerHTML = highlightBib(rec.bib);
      }
      rec.toggle.setAttribute('aria-expanded', String(open));
      rec.drawer.dataset.open = String(open);
      rec.drawer.inert = !open;
      rec.el.classList.toggle('is-drawer-open', open);
    };

    const applyFilter = (animate = true) => {
      const reduced = isReducedMotion() || !animate;
      const tokens = fold(activeQuery).split(' ').filter(Boolean);
      const prevTops = new Map();
      const prevHeight = listEl.getBoundingClientRect().height;

      if (!reduced) {
        records.forEach((r) => {
          r.el.classList.remove('is-entering', 'is-flipping');
          r.el.style.transform = '';
          if (!r.el.hidden) prevTops.set(r.el, r.el.getBoundingClientRect().top);
        });
        if (prevHeight > 0) {
          listEl.style.minHeight = `${Math.round(prevHeight)}px`;
          window.clearTimeout(minHeightTimer);
          minHeightTimer = window.setTimeout(() => { listEl.style.minHeight = ''; }, 280);
        }
      }

      const counts = { all: 0, journal: 0, review: 0, conference: 0 };
      let shown = 0;
      const entering = [];
      const surviving = [];

      records.forEach((r) => {
        const matchQ = tokens.length === 0 || tokens.every((t) => r.haystack.includes(t));
        if (matchQ) {
          counts.all++;
          if (r.category in counts) counts[r.category]++;
        }
        const show = matchQ && (activeFilter === 'all' || r.category === activeFilter);
        const wasHidden = r.el.hidden;
        r.el.hidden = !show;
        if (!show && r.drawer && r.drawer.dataset.open === 'true') setDrawer(r, false);
        if (show) {
          shown++;
          if (wasHidden) entering.push(r.el);
          else surviving.push(r.el);
        }
      });

      tabs.forEach((t) => {
        const cEl = t.querySelector('.pub-tab-count');
        if (cEl && t.dataset.filter in counts) cEl.textContent = String(counts[t.dataset.filter]);
      });

      if (emptyEl) emptyEl.hidden = shown > 0;
      if (clearBtn) clearBtn.hidden = activeQuery.length === 0;
      if (searchWrap) searchWrap.classList.toggle('has-query', activeQuery.length > 0);

      if (!reduced) {
        const flips = [];
        surviving.forEach((el) => {
          const prev = prevTops.get(el);
          if (prev === undefined) return;
          const dy = prev - el.getBoundingClientRect().top;
          if (Math.abs(dy) > 1) flips.push({ el, dy });
        });
        if (flips.length) {
          flips.forEach(({ el, dy }) => { el.style.transform = `translate3d(0,${dy}px,0)`; });
          scheduler.nextFrame(() => {
            flips.forEach(({ el }) => {
              el.classList.add('is-flipping');
              el.style.transform = 'translate3d(0,0,0)';
              const clean = (ev) => {
                if (ev && ev.propertyName && ev.propertyName !== 'transform') return;
                el.classList.remove('is-flipping');
                el.style.transform = '';
                el.removeEventListener('transitionend', clean);
              };
              el.addEventListener('transitionend', clean);
              window.setTimeout(() => clean(), 300);
            });
          });
        }
        entering.forEach((el, idx) => {
          el.style.setProperty('--stagger-i', String(Math.min(idx, 6)));
          el.classList.add('is-entering');
        });
      }

      if (liveCount) {
        liveCount.textContent = activeQuery.trim()
          ? `Showing ${shown} of ${records.length} papers matching "${activeQuery.trim()}"`
          : `Showing ${shown} of ${records.length} papers`;
      }
      moveInd(tabs.find((t) => t.dataset.filter === activeFilter) || tabs[0]);
    };

    const selectTab = (tab, focus = false) => {
      activeFilter = tab.dataset.filter || 'all';
      tabs.forEach((t) => {
        const sel = t === tab;
        t.setAttribute('aria-selected', String(sel));
        t.tabIndex = sel ? 0 : -1;
      });
      listEl.setAttribute('aria-labelledby', tab.id);
      if (focus) tab.focus();
      applyFilter(true);
    };

    pubApplySearchFromMatrix = (query) => {
      if (!searchInput) return;
      activeFilter = 'all';
      tabs.forEach((t, idx) => {
        t.setAttribute('aria-selected', String(idx === 0));
        t.tabIndex = idx === 0 ? 0 : -1;
      });
      searchInput.value = query;
      activeQuery = query;
      applyFilter(true);
      pubRoot.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    };

    tabsBox.addEventListener('click', (e) => {
      const tab = e.target.closest('.pub-tab');
      if (tab) selectTab(tab);
    });

    tabsBox.addEventListener('keydown', (e) => {
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      else return;
      e.preventDefault();
      selectTab(tabs[next], true);
    });

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        activeQuery = searchInput.value;
        applyFilter(true);
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (searchInput.value) { searchInput.value = ''; activeQuery = ''; applyFilter(true); }
          else searchInput.blur();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
        if (document.querySelector('dialog[open]')) return;
        e.preventDefault();
        searchInput.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        searchInput.focus({ preventScroll: true });
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        searchInput.value = ''; activeQuery = ''; applyFilter(true); searchInput.focus();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        searchInput.value = ''; activeQuery = ''; selectTab(tabs[0]);
      });
    }

    listEl.addEventListener('click', async (e) => {
      const toggle = e.target.closest('.pub-bibtex-toggle');
      if (toggle) {
        const rec = recMap.get(toggle.closest('.pub-item'));
        if (rec) setDrawer(rec, rec.drawer.dataset.open !== 'true');
        return;
      }
      const copyBtn = e.target.closest('.pub-copy-btn');
      if (copyBtn) {
        const rec = recMap.get(copyBtn.closest('.pub-item'));
        if (!rec) return;
        if (rec.bib === null) rec.bib = buildBib(rec);
        try {
          await copyTextSafe(rec.bib);
          copyBtn.textContent = 'Copied';
          showToast(`Copied BibTeX for ${rec.key}`);
          if (liveAction) liveAction.textContent = `Copied BibTeX for ${rec.fields.title}`;
          window.setTimeout(() => { copyBtn.textContent = 'Copy BibTeX'; }, 1600);
        } catch (_) {
          copyBtn.textContent = 'Select text';
          showToast('Clipboard blocked. Select and copy manually.');
        }
      }
    });

    applyFilter(false);
    window.setTimeout(() => { tabsBox.dataset.ready = 'true'; }, 24);
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => moveInd(tabs.find((t) => t.dataset.filter === activeFilter))).observe(tabsBox);
    }
  });

  /* ------------------------------------------------------------------------
   * 13. Section 03: Scroll-Lit Career Spine, Gantt Cross-Highlight & 35 Skills
   * ------------------------------------------------------------------------ */
  bootModule('background-ledger-matrix', () => {
    const bgSection = document.getElementById('background');
    if (bgSection) {
      const spines = Array.from(bgSection.querySelectorAll('.ledger-list'));
      let spineQueued = false;

      const updateSpines = () => {
        spineQueued = false;
        const reduced = isReducedMotion();
        const vh = window.innerHeight || 800;
        spines.forEach((list) => {
          if (reduced) { list.style.setProperty('--spine-progress', '1'); return; }
          const rect = list.getBoundingClientRect();
          const p = Math.max(0, Math.min(1, (vh * 0.82 - rect.top) / Math.max(1, rect.height)));
          list.style.setProperty('--spine-progress', p.toFixed(4));
        });
      };

      const scheduleSpines = () => {
        if (spineQueued) return;
        spineQueued = true;
        scheduler.nextFrame(updateSpines);
      };

      window.addEventListener('scroll', scheduleSpines, { passive: true });
      window.addEventListener('resize', scheduleSpines, { passive: true });
      motionListeners.add(updateSpines);
      updateSpines();

      const ganttRows = Array.from(bgSection.querySelectorAll('[data-role-target]'));
      const ledgerRows = Array.from(bgSection.querySelectorAll('[data-role-id]'));
      const linkRole = (id) => {
        ganttRows.forEach((g) => g.classList.toggle('is-linked', Boolean(id) && g.dataset.roleTarget === id));
        ledgerRows.forEach((l) => l.classList.toggle('is-linked', Boolean(id) && l.dataset.roleId === id));
      };

      ganttRows.forEach((btn) => {
        const id = btn.dataset.roleTarget;
        btn.addEventListener('mouseenter', () => linkRole(id));
        btn.addEventListener('focus', () => linkRole(id));
        btn.addEventListener('mouseleave', () => linkRole(null));
        btn.addEventListener('blur', () => linkRole(null));
        btn.addEventListener('click', () => {
          const target = ledgerRows.find((r) => r.dataset.roleId === id);
          if (target) {
            linkRole(id);
            target.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          }
        });
      });

      ledgerRows.forEach((row) => {
        const id = row.dataset.roleId;
        row.addEventListener('mouseenter', () => linkRole(id));
        row.addEventListener('mouseleave', () => linkRole(null));
      });
    }

    const matrixHost = document.getElementById('skill-matrix');
    const matrixFilters = Array.from(document.querySelectorAll('[data-matrix-filter]'));
    const matrixReadout = document.getElementById('matrix-readout');
    if (!matrixHost) return;

    const groups = Array.from(matrixHost.querySelectorAll('.skill-group'));
    groups.forEach((g) => {
      const title = g.querySelector('.skill-group-title');
      const count = g.querySelectorAll('.skill-pill').length;
      if (title && !title.querySelector('.skill-group-count')) {
        const c = document.createElement('span');
        c.className = 'skill-group-count tabular';
        c.textContent = String(count).padStart(2, '0');
        title.appendChild(c);
      }
    });

    const pills = Array.from(matrixHost.querySelectorAll('.skill-pill'));
    const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    let activeDomain = 'all';
    let pinnedPill = null;

    const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const findMatchingPapers = (skillName, projectsText) => {
      const terms = [];
      const cleaned = skillName.split('(')[0].trim();
      if (cleaned.length >= 3) terms.push(cleaned);
      (projectsText || '').split(',').forEach((chunk) => {
        const c = chunk.trim().split('(')[0].trim();
        if (c.length >= 4) terms.push(c);
      });
      const uniq = Array.from(new Set(terms.filter((t) => t.length >= 3)));
      const matches = pubRecordsRef.filter((rec) =>
        uniq.some((term) => new RegExp(`\\b${escapeRx(term.toLowerCase())}\\b`, 'i').test(rec.haystack))
      );
      const bestQuery = uniq.find((term) =>
        pubRecordsRef.some((rec) => new RegExp(`\\b${escapeRx(term.toLowerCase())}\\b`, 'i').test(rec.haystack))
      ) || '';
      return { count: matches.length, query: bestQuery };
    };

    const renderReadout = (pill) => {
      if (!matrixReadout) return;
      matrixReadout.innerHTML = '';
      if (!pill) {
        const activeBtn = matrixFilters.find((b) => b.dataset.matrixFilter === activeDomain);
        const visibleCount = pills.filter((p) => !p.classList.contains('is-dim')).length;
        const msg = document.createElement('span');
        msg.textContent = activeDomain === 'all'
          ? `Showing all ${pills.length} verified skills across 5 groups. Hover or select a skill to trace linked systems and papers.`
          : `Illuminated ${visibleCount} of ${pills.length} verified skills in ${activeBtn ? activeBtn.textContent : activeDomain}. Hover or select a skill to trace linked work.`;
        matrixReadout.appendChild(msg);
        return;
      }

      const main = document.createElement('div');
      main.className = 'readout-main';
      const badge = document.createElement('span');
      badge.className = 'readout-badge';
      badge.textContent = pill.textContent.trim();
      main.appendChild(badge);

      (pill.dataset.projects || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((proj) => {
        const chip = document.createElement('span');
        chip.className = 'readout-chip';
        chip.textContent = proj;
        main.appendChild(chip);
      });
      matrixReadout.appendChild(main);

      const { count, query } = findMatchingPapers(pill.textContent.trim(), pill.dataset.projects || '');
      if (count > 0 && query && pubApplySearchFromMatrix) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'readout-jump';
        jumpBtn.textContent = `Filter ${count} linked ${count === 1 ? 'paper' : 'papers'}`;
        jumpBtn.addEventListener('click', () => pubApplySearchFromMatrix(query));
        matrixReadout.appendChild(jumpBtn);
      }
    };

    matrixFilters.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDomain = btn.dataset.matrixFilter || 'all';
        pinnedPill = null;
        matrixFilters.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        pills.forEach((p) => {
          p.setAttribute('aria-pressed', 'false');
          p.classList.remove('is-illuminated');
          p.classList.toggle('is-dim', !(activeDomain === 'all' || (p.dataset.domains || '').split(',').includes(activeDomain)));
        });
        renderReadout(null);
      });
    });

    pills.forEach((p) => {
      p.addEventListener('click', () => {
        const wasOn = pinnedPill === p;
        pills.forEach((x) => { x.setAttribute('aria-pressed', 'false'); x.classList.remove('is-illuminated'); });
        if (!wasOn) { pinnedPill = p; p.setAttribute('aria-pressed', 'true'); renderReadout(p); }
        else { pinnedPill = null; renderReadout(null); }
      });
      if (canHover) {
        p.addEventListener('mouseenter', () => { if (!pinnedPill) { p.classList.add('is-illuminated'); renderReadout(p); } });
        p.addEventListener('mouseleave', () => { p.classList.remove('is-illuminated'); renderReadout(pinnedPill); });
      }
      p.addEventListener('focus', () => { if (!pinnedPill) renderReadout(p); });
    });

    renderReadout(null);
  });

  /* ------------------------------------------------------------------------
   * 14. Section 04: Studio Hardware Android Stages (CSS Compositor + IO Gated)
   * ------------------------------------------------------------------------ */
  bootModule('android-studio-stages', () => {
    const apStages = Array.from(document.querySelectorAll('.ap-stage'));
    const visibleStages = new Set();

    const syncAndroidPlayback = () => {
      const canPlay = !isReducedMotion() && !document.hidden;
      apStages.forEach((stage) => {
        stage.classList.toggle('is-playing', canPlay && visibleStages.has(stage));
      });
    };

    if ('IntersectionObserver' in window && apStages.length) {
      const apIO = new IntersectionObserver((entries) => {
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) visibleStages.add(entries[i].target);
          else visibleStages.delete(entries[i].target);
        }
        syncAndroidPlayback();
      }, { threshold: 0.08 });
      apStages.forEach((s) => apIO.observe(s));
    } else {
      apStages.forEach((s) => visibleStages.add(s));
      syncAndroidPlayback();
    }

    motionListeners.add(syncAndroidPlayback);
    document.addEventListener('visibilitychange', syncAndroidPlayback, { passive: true });
    const hasFineHover = Boolean(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

    /* 14A. ScanGrove 8 Optical Filter Presets */
    const sgCard = document.getElementById('app-scangrove');
    const sgStage = document.querySelector('[data-sg-stage]');
    if (sgStage) {
      const FILTERS = ['ORIGINAL', 'MAGIC COLOR', 'B&W CRISP', 'DOCS CLEAN', 'GRAYSCALE', 'LIGHTEN', 'WARM SEPIA', 'INVERT NIGHT'];
      const numEl = sgStage.querySelector('[data-sg-filter-num]');
      const nameEl = sgStage.querySelector('[data-sg-filter-name]');
      const stateEl = sgStage.querySelector('[data-sg-state]');
      const hudBadgeText = sgStage.querySelector('[data-sg-hud-badge] span:last-child');
      const pauseBtn = sgStage.querySelector('[data-sg-pause]');
      const presetBtns = sgCard ? Array.from(sgCard.querySelectorAll('[data-sg-preset]')) : [];
      let activeIdx = 0;
      let paused = false;

      const selectSgFilter = (idx) => {
        activeIdx = ((idx % FILTERS.length) + FILTERS.length) % FILTERS.length;
        const code = `0${activeIdx + 1}/08`;
        const name = FILTERS[activeIdx];
        sgStage.setAttribute('data-filter-idx', String(activeIdx));
        sgStage.classList.toggle('is-rectified', activeIdx !== 0);
        if (numEl) numEl.textContent = code;
        if (nameEl) nameEl.textContent = name;
        if (stateEl) stateEl.textContent = activeIdx === 0 ? 'AUTO QUAD' : 'QUAD LOCKED';
        if (hudBadgeText) hudBadgeText.textContent = `${code} ${name}`;
        presetBtns.forEach((btn) => btn.setAttribute('aria-pressed', String(Number(btn.dataset.sgPreset) === activeIdx)));
      };

      sgStage.addEventListener('click', (e) => { if (!e.target.closest('[data-sg-pause]')) selectSgFilter(activeIdx + 1); });
      sgStage.addEventListener('keydown', (e) => {
        if (e.target.closest('[data-sg-pause]')) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); selectSgFilter(activeIdx + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); selectSgFilter(activeIdx - 1); }
      });
      presetBtns.forEach((btn) => btn.addEventListener('click', () => selectSgFilter(Number(btn.dataset.sgPreset))));
      if (pauseBtn) {
        pauseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          paused = !paused;
          sgStage.classList.toggle('is-paused', paused);
          pauseBtn.setAttribute('aria-pressed', String(paused));
          pauseBtn.textContent = paused ? 'Resume' : 'Pause';
        });
      }
      selectSgFilter(0);
    }

    /* 14B. Blade Swarm 2x Surge Radar */
    const bsStage = document.querySelector('[data-bs-stage]');
    if (bsStage) {
      const waveEl = bsStage.querySelector('[data-bs-wave]');
      const tempoEl = bsStage.querySelector('[data-bs-tempo]');
      const surgeBtn = bsStage.querySelector('[data-bs-surge-btn]');
      let surgeLocked = false;

      const renderSurgeHud = (active) => {
        if (waveEl) waveEl.textContent = active ? 'WAVE 08' : 'WAVE 04';
        if (tempoEl) tempoEl.textContent = active ? '2.0x SURGE' : '1.0x TEMPO';
      };

      const setSurge = (next) => {
        surgeLocked = Boolean(next);
        bsStage.classList.toggle('is-surge', surgeLocked);
        bsStage.setAttribute('aria-pressed', String(surgeLocked));
        if (surgeBtn) {
          surgeBtn.setAttribute('aria-pressed', String(surgeLocked));
          surgeBtn.textContent = surgeLocked ? '2x Surge: On' : '2x Surge';
        }
        renderSurgeHud(surgeLocked);
      };

      bsStage.addEventListener('click', (e) => { if (!e.target.closest('[data-bs-surge-btn]')) setSurge(!surgeLocked); });
      if (surgeBtn) surgeBtn.addEventListener('click', (e) => { e.stopPropagation(); setSurge(!surgeLocked); });
      bsStage.addEventListener('keydown', (e) => {
        if (!e.target.closest('[data-bs-surge-btn]') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault(); setSurge(!surgeLocked);
        }
      });
      if (hasFineHover) {
        bsStage.addEventListener('pointerenter', () => renderSurgeHud(true));
        bsStage.addEventListener('pointerleave', () => renderSurgeHud(surgeLocked));
      }
    }

    /* 14C. Block Burst 8x8 Walnut Board */
    const bbStage = document.querySelector('[data-bb-stage]');
    if (bbStage) {
      const rowsHost = bbStage.querySelector('[data-bb-rows]');
      const flashHost = bbStage.querySelector('[data-bb-flashes]');
      const clearsEl = bbStage.querySelector('[data-bb-clears]');
      const comboEl = bbStage.querySelector('[data-bb-combo]');
      const rowReadoutEl = bbStage.querySelector('[data-bb-row-readout]');

      const X0 = 97.1, Y0 = 21.1, PITCH = 16.0, SIZE = 13.8;
      const WOOD = ['var(--bb-wood-1)', 'var(--bb-wood-2)', 'var(--bb-wood-3)', 'var(--bb-wood-4)'];
      const INIT = [
        [1, 1, 0, 2, 2, 2, 0, 4], [1, 0, 3, 3, 2, 0, 4, 4],
        [4, 4, 3, 0, 1, 1, 1, 2], [2, 3, 3, 1, 1, 0, 2, 2],
        [0, 1, 4, 4, 4, 3, 3, 0], [3, 3, 2, 2, 0, 1, 4, 1],
        [4, 1, 1, 3, 3, 2, 2, 0], [2, 2, 0, 4, 4, 1, 1, 3],
      ];
      const REFILL = [
        [1, 2, 2, 0, 4, 4, 3, 0], [0, 3, 3, 1, 1, 2, 0, 4],
        [4, 0, 1, 1, 2, 2, 3, 3], [2, 2, 4, 0, 3, 1, 1, 0],
      ];

      const state = INIT.map((r) => r.slice());
      const clearing = new Set();
      const rowGroups = [];
      const flashBars = [];
      let clears = 0, combo = 1, refillIdx = 0, lastClearAt = 0, keyRow = 0;

      const renderRow = (r, spawn = false) => {
        const g = rowGroups[r];
        g.querySelectorAll('.bb-tile').forEach((n) => n.remove());
        for (let c = 0; c < 8; c++) {
          const tone = state[r][c];
          if (!tone) continue;
          const x = X0 + c * PITCH;
          const y = Y0 + r * PITCH;
          const tile = createSvgEl('g', { class: spawn ? 'bb-tile is-spawning' : 'bb-tile', style: `--col:${c}` });
          tile.appendChild(createSvgEl('rect', {
            x: x.toFixed(1), y: y.toFixed(1), width: SIZE.toFixed(1), height: SIZE.toFixed(1),
            rx: 2.3, fill: WOOD[(tone - 1) % 4], stroke: 'rgba(255,244,224,0.34)', 'stroke-width': 0.7,
          }));
          tile.appendChild(createSvgEl('line', {
            x1: (x + 2).toFixed(1), y1: (y + 1.4).toFixed(1), x2: (x + SIZE - 2).toFixed(1), y2: (y + 1.4).toFixed(1),
            stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 0.75,
          }));
          g.appendChild(tile);
        }
      };

      const clearRow = (r) => {
        if (clearing.has(r)) return;
        clearing.add(r);
        for (let c = 0; c < 8; c++) if (!state[r][c]) state[r][c] = ((r + c) % 4) + 1;
        renderRow(r, false);
        const reduced = isReducedMotion();
        const tiles = rowGroups[r].querySelectorAll('.bb-tile');
        const bar = flashBars[r];
        if (!reduced) {
          void rowGroups[r].getBoundingClientRect();
          tiles.forEach((t) => t.classList.add('is-popping'));
          bar.classList.remove('is-flashing');
          void bar.getBoundingClientRect();
          bar.classList.add('is-flashing');
        }
        const now = performance.now();
        combo = now - lastClearAt < 2600 ? Math.min(combo + 1, 9) : 1;
        lastClearAt = now;
        clears++;
        if (clearsEl) clearsEl.textContent = `CLEARS ${String(clears).padStart(2, '0')}`;
        if (comboEl) comboEl.textContent = `COMBO \u00d7${combo}`;
        if (rowReadoutEl) rowReadoutEl.textContent = `ROW 0${r + 1} CLEAR`;
        window.setTimeout(() => {
          state[r] = REFILL[refillIdx++ % REFILL.length].slice();
          renderRow(r, !reduced);
          bar.classList.remove('is-flashing');
          clearing.delete(r);
        }, reduced ? 80 : 620);
      };

      for (let r = 0; r < 8; r++) {
        const g = createSvgEl('g', { class: 'bb-row-group' });
        g.appendChild(createSvgEl('rect', {
          class: 'bb-row-hit', x: (X0 - 1.2).toFixed(1), y: (Y0 + r * PITCH - 1.1).toFixed(1),
          width: '128.2', height: PITCH.toFixed(1), rx: 2.5,
        }));
        g.addEventListener('click', () => clearRow(r));
        rowsHost.appendChild(g);
        rowGroups.push(g);
        const f = createSvgEl('rect', {
          class: 'bb-flash-bar', x: X0.toFixed(1), y: (Y0 + r * PITCH).toFixed(1),
          width: '125.8', height: SIZE.toFixed(1), rx: 2.3, fill: 'url(#bb-gold-flash)',
        });
        flashHost.appendChild(f);
        flashBars.push(f);
        renderRow(r, false);
      }

      const highlightKeyRow = (next) => {
        keyRow = (next + 8) % 8;
        rowGroups.forEach((g, idx) => g.classList.toggle('is-key-focus', idx === keyRow));
        if (rowReadoutEl) rowReadoutEl.textContent = `ROW 0${keyRow + 1} ARMED`;
      };

      bbStage.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); highlightKeyRow(keyRow + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); highlightKeyRow(keyRow - 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clearRow(keyRow); }
      });
      bbStage.addEventListener('blur', () => rowGroups.forEach((g) => g.classList.remove('is-key-focus')));
    }
  });

  /* ------------------------------------------------------------------------
   * 15. Section 05: 1 Hz Drift-Corrected PKT Clock, Copy Rows & Command Palette
   * ------------------------------------------------------------------------ */
  bootModule('contact-and-palette', () => {
    const barClock = document.getElementById('pkt-clock-bar');
    const digitalClock = document.getElementById('pkt-clock-digital');
    const deltaClock = document.getElementById('pkt-clock-delta');
    let clockTimer = null;

    const formatPktDelta = (now) => {
      const deltaMin = 300 + now.getTimezoneOffset();
      if (deltaMin === 0) return 'Same timezone as you';
      const ahead = deltaMin > 0;
      const absMin = Math.abs(deltaMin);
      const h = Math.floor(absMin / 60);
      const m = absMin % 60;
      const span = h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
      return `${span} ${ahead ? 'ahead of' : 'behind'} you`;
    };

    const renderPktClock = () => {
      const now = new Date();
      let hhmmss = '';
      try {
        hhmmss = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).format(now);
      } catch (_) {
        const pkt = new Date(now.getTime() + now.getTimezoneOffset() * 60000 + 5 * 3600000);
        hhmmss = [pkt.getHours(), pkt.getMinutes(), pkt.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
      }
      if (barClock) barClock.textContent = `PKT ${hhmmss.slice(0, 5)}`;
      if (digitalClock) digitalClock.textContent = `${hhmmss} PKT`;
      if (deltaClock) deltaClock.textContent = formatPktDelta(now);
    };

    const schedulePktTick = () => {
      if (clockTimer !== null) { window.clearTimeout(clockTimer); clockTimer = null; }
      if (document.hidden) return;
      renderPktClock();
      clockTimer = window.setTimeout(schedulePktTick, 1000 - (Date.now() % 1000) + 12);
    };

    schedulePktTick();
    document.addEventListener('visibilitychange', schedulePktTick, { passive: true });

    document.querySelectorAll('[data-copy-text]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const txt = btn.dataset.copyText || '';
        const label = btn.dataset.copyLabel || 'Address';
        try {
          await copyTextSafe(txt);
          btn.dataset.copied = 'true';
          btn.textContent = 'Copied';
          showToast(`Copied ${label} (${txt})`);
          window.setTimeout(() => { btn.dataset.copied = 'false'; btn.textContent = 'Copy'; }, 1600);
        } catch (_) {
          btn.textContent = 'Select text';
          showToast('Clipboard blocked. Select and copy address manually.');
        }
      });
    });

    /* Raycast-Grade Native <dialog> Command Palette */
    const cmdDialog = document.getElementById('cmd-dialog');
    const cmdInput = document.getElementById('cmd-input');
    const cmdList = document.getElementById('cmd-list');
    const cmdCount = document.getElementById('cmd-count');
    const cmdOpenBtn = document.getElementById('cmd-open-btn');
    const cmdCloseBtn = document.getElementById('cmd-close-btn');

    if (cmdDialog && cmdInput && cmdList) {
      const scrollTarget = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        if (el.hasAttribute('tabindex')) el.focus({ preventScroll: true });
      };

      const getCommands = () => [
        { id: 'sec-hero', label: 'WaveForge Live 2D FDTD Observatory', sub: 'Full-bleed 180x96 Berenger PML wave tank', cat: 'Section', keys: 'hero top wave tank fdtd home', run: () => scrollTarget('#content') },
        { id: 'sec-work', label: '01 Selected Systems and Research', sub: 'Open-source engines and doctoral pipelines', cat: 'Section', keys: 'work projects systems research bento', run: () => scrollTarget('#work') },
        { id: 'sec-pubs', label: '02 Publications and BibTeX Ledger', sub: '10 IEEE and Springer papers', cat: 'Section', keys: 'papers publications bibtex doi ieee springer', run: () => scrollTarget('#publications') },
        { id: 'sec-bg', label: '03 Background, Gantt and 35-Skill Matrix', sub: '2019 to 2026 concurrency and capability index', cat: 'Section', keys: 'experience education timeline skills stack gantt', run: () => scrollTarget('#background') },
        { id: 'sec-apps', label: '04 Android Studio Showcase', sub: 'ScanGrove, Blade Swarm, Block Burst', cat: 'Section', keys: 'android mobile apps google play', run: () => scrollTarget('#apps') },
        { id: 'sec-contact', label: '05 Executive Contact Console and PKT Clock', sub: 'Direct email, academic email, verified profiles', cat: 'Section', keys: 'contact email clock islamabad pkt', run: () => scrollTarget('#contact') },

        { id: 'prj-waveforge', label: 'WaveForge: GPU-Native 3D Electromagnetic FDTD Solver', sub: 'PyTorch, CUDA, 567 Mcells/s', cat: 'Project', keys: 'waveforge gpu maxwell fdtd cuda meep', run: () => scrollTarget('[data-project-id="waveforge"]') },
        { id: 'prj-physiomimo', label: 'PhysioMIMO-Net', sub: 'MIMO radar hemorrhage classification, 87.37% acc', cat: 'Project', keys: 'physiomimo radar brain bleed pinn uca', run: () => scrollTarget('[data-project-id="physiomimo"]') },
        { id: 'prj-ferrite', label: 'Ferrite OS', sub: 'Bare-metal Rust and AArch64 OS for Raspberry Pi 4', cat: 'Project', keys: 'ferrite os rust arm64 kernel raspberry pi', run: () => scrollTarget('[data-project-id="ferrite"]') },
        { id: 'prj-polymarket', label: 'Polymarket Paper Trail', sub: 'Tamper-evident SHA-256 forecasting ledger', cat: 'Project', keys: 'polymarket brier forecasting sha256', run: () => scrollTarget('[data-project-id="polymarket"]') },
        { id: 'prj-bitplane', label: 'Bitplane RTX Run Kit (16K to 1M Context)', sub: 'Single-GPU KV-cache long-context benchmark', cat: 'Project', keys: 'bitplane rtx llm kv cache flashattention 1m', run: () => scrollTarget('[data-project-id="bitplane"]') },
        { id: 'prj-atlas', label: 'ATLAS-Edge', sub: 'Backprop-free MCU edge computer vision', cat: 'Project', keys: 'atlas edge mcu c continual learning', run: () => scrollTarget('[data-project-id="atlas-edge"]') },
        { id: 'prj-rinpo', label: 'RIN-PO and Hybrid Quantum-Classical Clinical ML', sub: 'Springer KAIS and QMI publications', cat: 'Project', keys: 'rinpo quantum pcos springer imputation', run: () => scrollTarget('[data-project-id="rinpo"]') },
        { id: 'app-sg', label: 'ScanGrove: PDF Scanner and Tools', sub: 'com.scangrove.pdfscanner', cat: 'Android', keys: 'scangrove ocr pdf scanner filters', run: () => scrollTarget('#app-scangrove') },
        { id: 'app-bs', label: 'Blade Swarm', sub: 'com.bladeswarm.survivor', cat: 'Android', keys: 'blade swarm radar survivor surge game', run: () => scrollTarget('#app-bladeswarm') },
        { id: 'app-bb', label: 'Block Burst', sub: 'com.timberblock.woodpuzzle', cat: 'Android', keys: 'block burst wood puzzle 8x8 game', run: () => scrollTarget('#app-blockburst') },

        {
          id: 'act-theme',
          label: `Switch Theme (Current: ${getTheme() === 'dark' ? 'Smoked Sapphire' : 'Alabaster Quartz'})`,
          sub: 'Toggle Smoked Sapphire Glass and Alabaster Frosted Quartz',
          cat: 'Display',
          keys: 'theme dark light sapphire quartz glass color mode',
          run: () => {
            const next = getTheme() === 'dark' ? 'light' : 'dark';
            setTheme(next);
            showToast(next === 'dark' ? 'Switched to Smoked Sapphire Glass' : 'Switched to Alabaster Frosted Quartz');
          },
        },
        {
          id: 'act-motion',
          label: `Toggle Motion (Current: ${isReducedMotion() ? 'Reduced' : 'On'})`,
          sub: 'Pause or resume continuous stage animations',
          cat: 'Motion',
          keys: 'motion animation reduce pause play accessibility',
          run: () => {
            const next = isReducedMotion() ? 'full' : 'reduced';
            setMotion(next);
            showToast(next === 'reduced' ? 'Motion set to Reduced' : 'Motion set to On');
          },
        },
        {
          id: 'act-copy-direct',
          label: 'Copy Direct Email (shahzaibelbert@gmail.com)',
          sub: 'Copies address to clipboard',
          cat: 'Copy',
          keys: 'copy email direct gmail shahzaibelbert mail',
          run: async () => {
            try { await copyTextSafe('shahzaibelbert@gmail.com'); showToast('Copied Direct email (shahzaibelbert@gmail.com)'); }
            catch (_) { showToast('Clipboard blocked. Copy shahzaibelbert@gmail.com from Contact.'); }
          },
        },
        {
          id: 'act-copy-acad',
          label: 'Copy Academic Email (09-213262-001@student.bahria.edu.pk)',
          sub: 'Copies Bahria University address to clipboard',
          cat: 'Copy',
          keys: 'copy email academic university bahria student',
          run: async () => {
            try { await copyTextSafe('09-213262-001@student.bahria.edu.pk'); showToast('Copied Academic email (09-213262-001@student.bahria.edu.pk)'); }
            catch (_) { showToast('Clipboard blocked. Copy university email from Contact.'); }
          },
        },

        { id: 'ext-gh', label: 'Open GitHub Profile', sub: 'github.com/shahzaibshazoo', cat: 'Profile', keys: 'github code repositories', run: () => window.open('https://github.com/shahzaibshazoo', '_blank', 'noopener,noreferrer') },
        { id: 'ext-gs', label: 'Open Google Scholar Profile', sub: 'Verified publication citations', cat: 'Profile', keys: 'google scholar citations papers', run: () => window.open('https://scholar.google.com/citations?user=-8eqch4AAAAJ&hl=en', '_blank', 'noopener,noreferrer') },
        { id: 'ext-li', label: 'Open LinkedIn Profile', sub: 'linkedin.com/in/shahzaib-ur-rehman', cat: 'Profile', keys: 'linkedin career profile', run: () => window.open('https://www.linkedin.com/in/shahzaib-ur-rehman', '_blank', 'noopener,noreferrer') },
        { id: 'ext-or', label: 'Open ORCID Record', sub: '0009-0004-2662-1013', cat: 'Profile', keys: 'orcid researcher id', run: () => window.open('https://orcid.org/0009-0004-2662-1013', '_blank', 'noopener,noreferrer') },
      ];

      const fuzzyMatch = (query, text) => {
        const q = query.toLowerCase();
        const t = text.toLowerCase();
        if (!q) return { score: 1, hits: [] };
        let qi = 0, score = 0, streak = 0;
        const hits = [];
        for (let ti = 0; ti < t.length && qi < q.length; ti++) {
          if (t[ti] === q[qi]) {
            hits.push(ti);
            streak++;
            score += 10 + streak * 6;
            if (ti === 0 || /[\s\-_/:(]/.test(t[ti - 1])) score += 14;
            qi++;
          } else {
            streak = 0;
          }
        }
        if (qi !== q.length) return null;
        return { score: score - (t.length - q.length) * 0.15, hits };
      };

      const buildHighlightedLabel = (label, hits) => {
        const frag = document.createDocumentFragment();
        if (!hits || !hits.length) { frag.appendChild(document.createTextNode(label)); return frag; }
        const hitSet = new Set(hits);
        let buf = '', inHit = false;
        const flush = () => {
          if (!buf) return;
          if (inHit) { const m = document.createElement('mark'); m.className = 'cmd-match'; m.textContent = buf; frag.appendChild(m); }
          else frag.appendChild(document.createTextNode(buf));
          buf = '';
        };
        for (let i = 0; i < label.length; i++) {
          const isHit = hitSet.has(i);
          if (isHit !== inHit) { flush(); inHit = isHit; }
          buf += label[i];
        }
        flush();
        return frag;
      };

      let activeIdx = 0;
      let filtered = [];

      const syncActiveOption = () => {
        const buttons = cmdList.querySelectorAll('.cmd-item');
        buttons.forEach((btn, idx) => {
          const isSel = idx === activeIdx;
          btn.setAttribute('aria-selected', String(isSel));
          if (isSel) {
            cmdInput.setAttribute('aria-activedescendant', btn.id);
            btn.scrollIntoView({ block: 'nearest' });
          }
        });
        if (!buttons.length) cmdInput.removeAttribute('aria-activedescendant');
      };

      const executeItem = (entry) => {
        if (!entry) return;
        cmdDialog.close();
        entry.cmd.run();
      };

      const renderCmds = () => {
        cmdList.innerHTML = '';
        if (cmdCount) cmdCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'command' : 'commands'}`;
        if (!filtered.length) {
          const li = document.createElement('li');
          li.className = 'cmd-empty';
          li.textContent = 'No matching commands. Try WaveForge, ScanGrove, theme, motion, or email.';
          cmdList.appendChild(li);
          cmdInput.removeAttribute('aria-activedescendant');
          return;
        }
        const frag = document.createDocumentFragment();
        filtered.forEach((entry, i) => {
          const li = document.createElement('li');
          li.setAttribute('role', 'presentation');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.id = `cmd-opt-${entry.cmd.id}`;
          btn.className = 'cmd-item';
          btn.setAttribute('role', 'option');
          btn.setAttribute('aria-selected', String(i === activeIdx));

          const main = document.createElement('span');
          main.className = 'cmd-item-main';
          const title = document.createElement('span');
          title.className = 'cmd-item-title';
          title.appendChild(buildHighlightedLabel(entry.cmd.label, entry.hits));
          const sub = document.createElement('span');
          sub.className = 'cmd-item-sub';
          sub.textContent = entry.cmd.sub;
          main.appendChild(title); main.appendChild(sub);

          const cat = document.createElement('span');
          cat.className = 'cmd-cat';
          cat.textContent = entry.cmd.cat;

          btn.appendChild(main); btn.appendChild(cat);
          btn.addEventListener('pointerenter', () => { if (activeIdx !== i) { activeIdx = i; syncActiveOption(); } });
          btn.addEventListener('click', () => executeItem(entry));
          li.appendChild(btn);
          frag.appendChild(li);
        });
        cmdList.appendChild(frag);
        syncActiveOption();
      };

      const runFiltered = () => {
        const q = cmdInput.value.trim();
        const cmds = getCommands();
        if (!q) {
          filtered = cmds.map((cmd) => ({ cmd, score: 1, hits: [] }));
        } else {
          const scored = [];
          for (let i = 0; i < cmds.length; i++) {
            const cmd = cmds[i];
            const labelHit = fuzzyMatch(q, cmd.label);
            const metaHit = fuzzyMatch(q, `${cmd.cat} ${cmd.sub} ${cmd.keys}`);
            if (!labelHit && !metaHit) continue;
            scored.push({ cmd, score: (labelHit ? labelHit.score * 1.4 : 0) + (metaHit ? metaHit.score * 0.7 : 0), hits: labelHit ? labelHit.hits : [] });
          }
          scored.sort((a, b) => b.score - a.score);
          filtered = scored;
        }
        activeIdx = 0;
        renderCmds();
      };

      const openPalette = () => {
        cmdInput.value = '';
        runFiltered();
        if (typeof cmdDialog.showModal === 'function') cmdDialog.showModal();
        else cmdDialog.setAttribute('open', '');
        cmdInput.focus();
      };

      if (cmdOpenBtn) cmdOpenBtn.addEventListener('click', openPalette);
      document.querySelectorAll('[data-open-cmd]').forEach((b) => b.addEventListener('click', openPalette));
      if (cmdCloseBtn) cmdCloseBtn.addEventListener('click', () => cmdDialog.close());
      cmdInput.addEventListener('input', runFiltered);
      cmdInput.addEventListener('keydown', (e) => {
        if (!filtered.length) { if (e.key === 'Escape') cmdDialog.close(); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % filtered.length; syncActiveOption(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + filtered.length) % filtered.length; syncActiveOption(); }
        else if (e.key === 'Home') { e.preventDefault(); activeIdx = 0; syncActiveOption(); }
        else if (e.key === 'End') { e.preventDefault(); activeIdx = filtered.length - 1; syncActiveOption(); }
        else if (e.key === 'Enter') { e.preventDefault(); executeItem(filtered[activeIdx]); }
        else if (e.key === 'Escape') { e.preventDefault(); cmdDialog.close(); }
      });
      cmdDialog.addEventListener('click', (e) => { if (e.target === cmdDialog) cmdDialog.close(); });
      document.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (cmdDialog.open) cmdDialog.close();
          else openPalette();
        }
      });
    }

    const yearEl = document.getElementById('year');
    if (yearEl) {
      const y = new Date().getFullYear();
      if (y > 2026) yearEl.textContent = String(y);
    }
  });
})();
