/* ==========================================================================
   Shahzaib ur Rehman Portfolio — Unified Zero-Dependency Runtime (app.js)
   Single AnimationScheduler (1 rAF site) | 2D TMz Yee-Grid FDTD (S=0.5)
   MIMO Schematic | Ferrite Boot | Polymarket SHA-256 | Bitplane Ladder
   Publications Search + Verified BibTeX | Capability Matrix | Android Previews
   ========================================================================== */

(() => {
  'use strict';

  const root = document.documentElement;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  /* ------------------------------------------------------------------------
   * 0. Theme & Motion Governance
   * ------------------------------------------------------------------------ */
  const osReducedMql = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  const isReducedMotion = () =>
    root.getAttribute('data-motion') === 'reduced' ||
    Boolean(osReducedMql && osReducedMql.matches && root.getAttribute('data-motion') !== 'full');

  const getTheme = () => (root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  const motionListeners = new Set();
  const themeListeners = new Set();

  const themeBtn = document.getElementById('theme-toggle');
  const motionBtn = document.getElementById('motion-toggle');

  const syncControlButtons = () => {
    const dark = getTheme() === 'dark';
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', String(dark));
      themeBtn.textContent = dark ? 'Scope' : 'Paper';
      themeBtn.setAttribute('aria-label', dark ? 'Switch to Light Paper theme' : 'Switch to Dark Scope theme');
    }
    const reduced = isReducedMotion();
    if (motionBtn) {
      motionBtn.setAttribute('aria-pressed', String(reduced));
      motionBtn.textContent = reduced ? 'Motion: Reduced' : 'Motion: On';
      motionBtn.setAttribute('aria-label', reduced ? 'Enable full animations' : 'Enable reduced motion');
    }
  };

  const setTheme = (nextTheme, persist = true) => {
    const val = nextTheme === 'dark' ? 'dark' : 'light';
    root.classList.add('theme-no-transitions');
    root.setAttribute('data-theme', val);
    root.style.colorScheme = val;
    if (persist) {
      try { localStorage.setItem('sr-theme', val); } catch (_) {}
    }
    syncControlButtons();
    themeListeners.forEach((fn) => fn(val));
    void root.offsetHeight;
    window.setTimeout(() => root.classList.remove('theme-no-transitions'), 0);
  };

  const setMotion = (nextMotion, persist = true) => {
    const val = nextMotion === 'reduced' ? 'reduced' : 'full';
    root.setAttribute('data-motion', val);
    if (persist) {
      try { localStorage.setItem('sr-motion', val); } catch (_) {}
    }
    syncControlButtons();
    motionListeners.forEach((fn) => fn(isReducedMotion()));
  };

  if (themeBtn) {
    themeBtn.addEventListener('click', () => setTheme(getTheme() === 'dark' ? 'light' : 'dark'));
  }
  if (motionBtn) {
    motionBtn.addEventListener('click', () => setMotion(isReducedMotion() ? 'full' : 'reduced'));
  }
  if (osReducedMql) {
    const onMotionChange = () => {
      syncControlButtons();
      motionListeners.forEach((fn) => fn(isReducedMotion()));
    };
    if (typeof osReducedMql.addEventListener === 'function') {
      osReducedMql.addEventListener('change', onMotionChange);
    } else if (typeof osReducedMql.addListener === 'function') {
      osReducedMql.addListener(onMotionChange);
    }
  }
  syncControlButtons();

  /* ------------------------------------------------------------------------
   * 1. Single Unified AnimationScheduler (Exactly 1 requestAnimationFrame site)
   *    Enforces <= 1 active continuous physics canvas per viewport + 0 Hz idle
   * ------------------------------------------------------------------------ */
  class AnimationScheduler {
    constructor({ softBudgetMs = 3.5, maxDtMs = 50 } = {}) {
      this._softBudgetMs = softBudgetMs;
      this._maxDtMs = maxDtMs;
      this._widgets = new Map();
      this._elToWidget = new Map();
      this._ordered = [];
      this._rafId = null;
      this._docHidden = document.hidden;
      this._loop = this._loop.bind(this);
      this._onVisibility = this._onVisibility.bind(this);

      this._io = typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            for (let i = 0; i < entries.length; i++) {
              const e = entries[i];
              const w = this._elToWidget.get(e.target);
              if (!w) continue;
              w.visible = e.isIntersecting;
              w.ratio = e.intersectionRatio;
              if (!w.visible) w.lastTickNow = 0;
              if (w.onVisibility) w.onVisibility(w.visible);
              this._maybeRenderStatic(w);
            }
            this._syncLoop();
          }, { rootMargin: '40px 0px', threshold: [0, 0.05, 0.25, 0.5] })
        : null;

      document.addEventListener('visibilitychange', this._onVisibility, { passive: true });
      motionListeners.add(() => {
        for (let i = 0; i < this._ordered.length; i++) {
          const w = this._ordered[i];
          w.staticDone = false;
          this._maybeRenderStatic(w);
        }
        this._syncLoop();
      });
    }

    register(cfg) {
      const targetFps = cfg.targetFps ?? 60;
      const w = {
        id: cfg.id,
        element: cfg.element ?? null,
        tick: cfg.tick,
        renderStatic: cfg.renderStatic ?? null,
        onVisibility: cfg.onVisibility ?? null,
        mode: cfg.mode ?? 'continuous',
        isPhysicsCanvas: Boolean(cfg.isPhysicsCanvas),
        targetFps,
        minIntervalMs: targetFps >= 60 ? 0 : Math.max(0, 1000 / targetFps - 1.5),
        priority: cfg.priority ?? 10,
        respectReducedMotion: cfg.respectReducedMotion ?? true,
        paused: false,
        visible: cfg.element == null,
        ratio: cfg.element == null ? 1 : 0,
        dirty: cfg.mode === 'on-demand',
        staticDone: false,
        lastTickNow: 0,
      };
      this._widgets.set(w.id, w);
      this._ordered = Array.from(this._widgets.values()).sort((a, b) => b.priority - a.priority);
      if (w.element && this._io) {
        const rect = w.element.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        if (rect.bottom > 0 && rect.top < vh + 40) {
          w.visible = true;
          w.ratio = 1;
        }
        this._elToWidget.set(w.element, w);
        this._io.observe(w.element);
        this._maybeRenderStatic(w);
      } else {
        this._maybeRenderStatic(w);
      }
      this._syncLoop();
      return w;
    }

    setPaused(id, paused) {
      const w = this._widgets.get(id);
      if (!w) return;
      w.paused = Boolean(paused);
      if (w.paused) w.lastTickNow = 0;
      this._syncLoop();
    }

    invalidate(id) {
      const w = this._widgets.get(id);
      if (!w) return;
      w.dirty = true;
      this._syncLoop();
    }

    _maybeRenderStatic(w) {
      if (w.visible && w.respectReducedMotion && isReducedMotion() && !w.staticDone && w.renderStatic) {
        w.renderStatic();
        w.staticDone = true;
      }
    }

    _isRunnable(w) {
      if (this._docHidden || !w.visible || w.paused) return false;
      if (w.respectReducedMotion && isReducedMotion()) return false;
      return w.mode === 'continuous' || w.dirty;
    }

    _activePhysicsWinner() {
      let winner = null;
      for (let i = 0; i < this._ordered.length; i++) {
        const w = this._ordered[i];
        if (!w.isPhysicsCanvas || !this._isRunnable(w)) continue;
        if (!winner || w.ratio > winner.ratio) winner = w;
      }
      return winner;
    }

    _hasWork() {
      if (this._docHidden) return false;
      for (let i = 0; i < this._ordered.length; i++) {
        if (this._isRunnable(this._ordered[i])) return true;
      }
      return false;
    }

    _onVisibility() {
      this._docHidden = document.hidden;
      if (this._docHidden) {
        for (let i = 0; i < this._ordered.length; i++) this._ordered[i].lastTickNow = 0;
      }
      this._syncLoop();
    }

    _syncLoop() {
      if (this._hasWork()) {
        if (this._rafId === null) {
          this._rafId = requestAnimationFrame(this._loop);
        }
      } else if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    _loop(now) {
      this._rafId = null;
      if (this._docHidden) return;
      const frameStart = performance.now();
      const physicsWinner = this._activePhysicsWinner();
      let keepGoing = false;

      for (let i = 0; i < this._ordered.length; i++) {
        const w = this._ordered[i];
        if (!this._isRunnable(w)) continue;
        if (w.isPhysicsCanvas && w !== physicsWinner) continue;
        if (w.mode === 'continuous') keepGoing = true;
        if (w.minIntervalMs > 0 && w.lastTickNow > 0 && (now - w.lastTickNow) < w.minIntervalMs) {
          continue;
        }
        if (w.priority < 50 && (performance.now() - frameStart) >= this._softBudgetMs) {
          continue;
        }
        const rawDt = w.lastTickNow > 0 ? (now - w.lastTickNow) : (w.minIntervalMs || 16.67);
        const dt = rawDt > this._maxDtMs ? this._maxDtMs : (rawDt < 0 ? 0 : rawDt);
        w.lastTickNow = now;
        if (w.mode === 'on-demand') w.dirty = false;
        w.tick(dt, now);
      }

      if (keepGoing || this._hasWork()) {
        this._rafId = requestAnimationFrame(this._loop);
      }
    }
  }

  const scheduler = new AnimationScheduler();

  /* ------------------------------------------------------------------------
   * 2. Scroll Progress Rail Fallback (for browsers without scroll-timeline)
   * ------------------------------------------------------------------------ */
  const supportsScrollTimeline =
    typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline: scroll(root)');
  const railFill = document.getElementById('scroll-rail-fill');
  if (railFill && !supportsScrollTimeline) {
    let maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const updateMax = () => {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    };
    window.addEventListener('resize', updateMax, { passive: true });
    scheduler.register({
      id: 'scroll-rail',
      element: null,
      mode: 'on-demand',
      priority: 80,
      respectReducedMotion: false,
      tick: () => {
        const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
        railFill.style.setProperty('--scroll-progress', p.toFixed(4));
      },
    });
    window.addEventListener('scroll', () => scheduler.invalidate('scroll-rail'), { passive: true });
    scheduler.invalidate('scroll-rail');
  }

  /* ------------------------------------------------------------------------
   * 3. One-Shot Kinetic Reveals & Sliding Nav Indicator
   * ------------------------------------------------------------------------ */
  const reveals = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && !isReducedMotion()) {
    const vh = window.innerHeight || 800;
    const pending = [];
    reveals.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < vh * 0.96) {
        el.classList.add('is-revealed');
      } else {
        pending.push(el);
      }
    });
    if (pending.length > 0) {
      root.classList.add('js-reveal-armed');
      const revIO = new IntersectionObserver((entries, obs) => {
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            entries[i].target.classList.add('is-revealed');
            obs.unobserve(entries[i].target);
          }
        }
      }, { rootMargin: '80px 0px 80px 0px', threshold: 0 });
      pending.forEach((el) => revIO.observe(el));

      // Fail-safe: ensure no revealed element can ever remain invisible after scroll or delay
      const sweepVisible = () => {
        const curH = window.innerHeight || 800;
        pending.forEach((el) => {
          if (!el.classList.contains('is-revealed') && el.getBoundingClientRect().top < curH + 100) {
            el.classList.add('is-revealed');
            revIO.unobserve(el);
          }
        });
      };
      window.addEventListener('scroll', sweepVisible, { passive: true });
    }
  } else {
    reveals.forEach((el) => el.classList.add('is-revealed'));
  }

  const navLinks = Array.from(document.querySelectorAll('.nav-links a[data-nav-target]'));
  const navIndicator = document.getElementById('nav-indicator');
  const navList = document.getElementById('primary-nav-list');

  const moveNavIndicator = (link) => {
    if (!navIndicator || !navList) return;
    if (!link) {
      navIndicator.style.setProperty('--nav-o', '0');
      return;
    }
    const left = link.offsetLeft + 8;
    const width = Math.max(0, link.offsetWidth - 16);
    navIndicator.style.setProperty('--nav-x', `${left}px`);
    navIndicator.style.setProperty('--nav-w', String(width));
    navIndicator.style.setProperty('--nav-o', '1');
  };

  if (navLinks.length > 0 && 'IntersectionObserver' in window) {
    const secMap = new Map();
    navLinks.forEach((a) => {
      const target = document.getElementById(a.dataset.navTarget);
      if (target) secMap.set(target, a);
    });
    let activeNav = null;
    const spyIO = new IntersectionObserver((entries) => {
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          const link = secMap.get(entries[i].target);
          if (link && link !== activeNav) {
            navLinks.forEach((l) => l.removeAttribute('aria-current'));
            link.setAttribute('aria-current', 'true');
            activeNav = link;
            moveNavIndicator(link);
          }
        }
      }
    }, { rootMargin: '-25% 0px -60% 0px', threshold: 0 });
    secMap.forEach((_, sec) => spyIO.observe(sec));
    window.addEventListener('resize', () => moveNavIndicator(activeNav), { passive: true });
  }

  // Close mobile popover when clicking any nav link inside it (+ fallback when Popover API absent)
  const mobileMenu = document.getElementById('site-menu');
  const menuBtn = document.querySelector('.menu-button');
  if (mobileMenu) {
    const hasNativePopover = typeof mobileMenu.showPopover === 'function';
    if (!hasNativePopover && menuBtn) {
      menuBtn.addEventListener('click', () => {
        mobileMenu.classList.toggle('is-open');
      });
    }
    mobileMenu.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        if (hasNativePopover && typeof mobileMenu.hidePopover === 'function') {
          try { mobileMenu.hidePopover(); } catch (_) {}
        } else {
          mobileMenu.classList.remove('is-open');
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
   * 4. WaveForge 2D TMz Yee-Grid FDTD Engine (120x64 Float32Array, S = 0.5)
   *    Matched staggered cubic absorber + 4x512 endian-safe Uint32 LUT
   * ------------------------------------------------------------------------ */
  const fdtdCanvas = document.getElementById('waveforge-canvas');
  if (fdtdCanvas) {
    const NX = 120;
    const NY = 64;
    const PML = 10;
    const N = NX * NY;
    const S = 0.5;
    const SIGMA_MAX = 1.4;
    const IS_LE = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;

    const packRGBA = (r, g, b) =>
      IS_LE
        ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
        : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
    const lerp = (a, b, t) => a + (b - a) * t;

    const buildLUT = (theme) => {
      const lut = new Uint32Array(4 * 512);
      const cfg = theme === 'dark'
        ? {
            bg: [13, 15, 18],
            negMid: [58, 134, 188],
            negHi: [180, 224, 248],
            posMid: [220, 74, 68],
            posHi: [252, 212, 188],
            mats: [
              null,
              { rgb: [42, 50, 62], mix: 0.36 },
              { rgb: [24, 34, 48], mix: 0.28 },
              { rgb: [110, 38, 40], mix: 0.44 },
            ],
          }
        : {
            bg: [243, 242, 240],
            negMid: [46, 78, 106],
            negHi: [23, 22, 20],
            posMid: [186, 43, 40],
            posHi: [116, 22, 20],
            mats: [
              null,
              { rgb: [214, 208, 196], mix: 0.34 },
              { rgb: [220, 228, 236], mix: 0.26 },
              { rgb: [224, 172, 166], mix: 0.38 },
            ],
          };

      for (let m = 0; m < 4; m++) {
        const off = m << 9;
        const tint = cfg.mats[m];
        for (let i = 0; i < 512; i++) {
          const u = Math.max(-1, Math.min(1, (i - 255) / 255));
          const mag = Math.abs(u);
          const g = Math.pow(mag, 0.82);
          let r, gr, b;
          const mid = u < 0 ? cfg.negMid : cfg.posMid;
          const hi = u < 0 ? cfg.negHi : cfg.posHi;
          if (g < 0.65) {
            const t = g / 0.65;
            r = lerp(cfg.bg[0], mid[0], t);
            gr = lerp(cfg.bg[1], mid[1], t);
            b = lerp(cfg.bg[2], mid[2], t);
          } else {
            const t = (g - 0.65) / 0.35;
            r = lerp(mid[0], hi[0], t);
            gr = lerp(mid[1], hi[1], t);
            b = lerp(mid[2], hi[2], t);
          }
          if (tint) {
            const w = tint.mix * (1 - 0.55 * g);
            r = lerp(r, tint.rgb[0], w);
            gr = lerp(gr, tint.rgb[1], w);
            b = lerp(b, tint.rgb[2], w);
          }
          lut[off | i] = packRGBA(Math.round(r) & 255, Math.round(gr) & 255, Math.round(b) & 255);
        }
      }
      return lut;
    };

    const luts = { light: buildLUT('light'), dark: buildLUT('dark') };
    let activeLUT = luts[getTheme()];

    const ctx = fdtdCanvas.getContext('2d', { alpha: false });
    const imgData = ctx.createImageData(NX, NY);
    const pix32 = new Uint32Array(imgData.data.buffer);

    const Ez = new Float32Array(N);
    const Hx = new Float32Array(N);
    const Hy = new Float32Array(N);
    const invEps = new Float32Array(N);
    const sigT = new Float32Array(N);
    const caE = new Float32Array(N);
    const cbE = new Float32Array(N);
    const daHx = new Float32Array(N);
    const dbHx = new Float32Array(N);
    const daHy = new Float32Array(N);
    const dbHy = new Float32Array(N);
    const matMask = new Uint8Array(N);

    const gaussR = 3;
    const gaussKernel = new Float32Array(49);
    let gi = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        gaussKernel[gi++] = Math.exp(-(dx * dx + dy * dy) / (2 * 1.35 * 1.35));
      }
    }

    const maxPulses = 16;
    let pulseCursor = 0;
    const pulseActive = new Uint8Array(maxPulses);
    const pulseX = new Int16Array(maxPulses);
    const pulseY = new Int16Array(maxPulses);
    const pulseT0 = new Float32Array(maxPulses);
    const pulseSig = new Float32Array(maxPulses);
    const pulseAmp = new Float32Array(maxPulses);
    const pulseOmega = new Float32Array(maxPulses);

    let preset = 'brain-phantom';
    let stepCount = 0;
    let peakAbsEz = 0;
    let userPaused = false;
    let fpsEma = 30;
    let computeMsEma = 0.25;
    let lastEmit = 0;

    const fpsEl = document.getElementById('wf-fps');
    const peakEl = document.getElementById('wf-peak');
    const toggleBtn = document.getElementById('wf-toggle');
    const clearBtn = document.getElementById('wf-clear');
    const presetBtns = Array.from(document.querySelectorAll('[data-wf-preset]'));

    const boundarySigma = (coord, nMax) => {
      let d = 0;
      if (coord < PML) d = (PML - coord) / PML;
      else if (coord > nMax - 1 - PML) d = (coord - (nMax - 1 - PML)) / PML;
      if (d <= 0) return 0;
      if (d > 1) d = 1;
      return SIGMA_MAX * d * d * d;
    };

    const buildMedia = () => {
      invEps.fill(1.0);
      sigT.fill(0.0);
      matMask.fill(0);

      if (preset === 'brain-phantom') {
        const cx = 66, cy = 32;
        for (let y = PML; y < NY - PML; y++) {
          const dy = y - cy;
          const row = y * NX;
          for (let x = PML; x < NX - PML; x++) {
            const dx = x - cx;
            if ((dx * dx) / 576 + (dy * dy) / 324 <= 1.0) {
              const k = row + x;
              if ((dx * dx) / 420.25 + (dy * dy) / 210.25 <= 1.0) {
                const dhx = x - 72, dhy = y - 27;
                if (dhx * dhx + dhy * dhy <= 30.25) {
                  invEps[k] = 1.0 / 7.5;
                  sigT[k] = 0.014;
                  matMask[k] = 3;
                } else {
                  invEps[k] = 1.0 / 3.8;
                  sigT[k] = 0.008;
                  matMask[k] = 2;
                }
              } else {
                invEps[k] = 1.0 / 2.4;
                sigT[k] = 0.004;
                matMask[k] = 1;
              }
            }
          }
        }
      } else if (preset === 'mimo-8tx') {
        for (let m = 0; m < 8; m++) {
          const ty = 18 + m * 4;
          matMask[ty * NX + 20] = 3;
          matMask[ty * NX + 19] = 3;
        }
      }

      const halfS = 0.5 * S;
      for (let y = 0; y < NY; y++) {
        const syE = boundarySigma(y, NY);
        const syHx = boundarySigma(y + 0.5, NY);
        const row = y * NX;
        for (let x = 0; x < NX; x++) {
          const k = row + x;
          const sxE = boundarySigma(x, NX);
          const sxHy = boundarySigma(x + 0.5, NX);
          const ie = Math.max(1e-3, Math.min(1.0, invEps[k]));
          invEps[k] = ie;

          const bE = halfS * (sxE + syE + sigT[k]) * ie;
          caE[k] = (1.0 - bE) / (1.0 + bE);
          cbE[k] = (S * ie) / (1.0 + bE);

          const bMx = halfS * (sxE + syHx);
          daHx[k] = (1.0 - bMx) / (1.0 + bMx);
          dbHx[k] = S / (1.0 + bMx);

          const bMy = halfS * (sxHy + syE);
          daHy[k] = (1.0 - bMy) / (1.0 + bMy);
          dbHy[k] = S / (1.0 + bMy);
        }
      }
    };

    const injectGaussian = (cx, cy, amp) => {
      const ix = Math.max(PML + gaussR, Math.min(NX - PML - 1 - gaussR, cx));
      const iy = Math.max(PML + gaussR, Math.min(NY - PML - 1 - gaussR, cy));
      let kIdx = 0;
      for (let dy = -gaussR; dy <= gaussR; dy++) {
        const row = (iy + dy) * NX + ix;
        for (let dx = -gaussR; dx <= gaussR; dx++) {
          Ez[row + dx] += amp * gaussKernel[kIdx++];
        }
      }
    };

    const injectCompact3x3 = (cx, cy, amp) => {
      const r0 = (cy - 1) * NX + cx, r1 = cy * NX + cx, r2 = (cy + 1) * NX + cx;
      const a2 = amp * 0.45, a3 = amp * 0.2;
      Ez[r0 - 1] += a3; Ez[r0] += a2; Ez[r0 + 1] += a3;
      Ez[r1 - 1] += a2; Ez[r1] += amp; Ez[r1 + 1] += a2;
      Ez[r2 - 1] += a3; Ez[r2] += a2; Ez[r2 + 1] += a3;
    };

    const applySources = () => {
      const n = stepCount;
      if (preset === 'brain-phantom') {
        const lt = n % 130;
        const dt = lt - 24;
        if (dt > -24 && dt < 24) {
          const env = Math.exp(-(dt * dt) / (2 * 6.5 * 6.5));
          injectGaussian(24, 32, 0.85 * env * Math.sin((2 * Math.PI * lt) / 32));
        }
      } else if (preset === 'mimo-8tx') {
        const omega = (2 * Math.PI) / 20;
        const k0 = (2 * Math.PI) / 10;
        const steerSin = 0.53 * Math.sin((2 * Math.PI * n) / 680);
        for (let m = 0; m < 8; m++) {
          const age = n - m * 3;
          if (age < 0) continue;
          const ramp = age < 20 ? 0.5 - 0.5 * Math.cos((Math.PI * age) / 20) : 1.0;
          const taper = 0.55 + 0.45 * Math.sin((Math.PI * (m + 0.5)) / 8);
          const phase = k0 * 4 * (m - 3.5) * steerSin;
          injectCompact3x3(20, 18 + m * 4, 0.24 * ramp * taper * Math.sin(omega * n - phase));
        }
      } else {
        const lt = n % 105;
        const dt = lt - 20;
        if (dt > -20 && dt < 20) {
          const env = Math.exp(-(dt * dt) / (2 * 5.5 * 5.5));
          injectGaussian(60, 32, 0.9 * env * Math.sin((2 * Math.PI * lt) / 22));
        }
      }

      for (let i = 0; i < maxPulses; i++) {
        if (!pulseActive[i]) continue;
        const dt = n - pulseT0[i];
        const sig = pulseSig[i];
        if (dt > 3.5 * sig) { pulseActive[i] = 0; continue; }
        if (dt >= -3.5 * sig) {
          const env = Math.exp(-(dt * dt) / (2 * sig * sig));
          injectGaussian(pulseX[i], pulseY[i], pulseAmp[i] * env * Math.sin(pulseOmega[i] * dt));
        }
      }
    };

    const stepOnce = () => {
      const FLUSH = 1e-20;
      for (let y = 0; y < NY - 1; y++) {
        const row = y * NX, nr = row + NX;
        for (let x = 0; x < NX; x++) {
          const k = row + x;
          let v = daHx[k] * Hx[k] - dbHx[k] * (Ez[nr + x] - Ez[k]);
          if (v > -FLUSH && v < FLUSH) v = 0;
          Hx[k] = v;
        }
      }
      for (let y = 0; y < NY; y++) {
        const row = y * NX;
        for (let x = 0; x < NX - 1; x++) {
          const k = row + x;
          let v = daHy[k] * Hy[k] + dbHy[k] * (Ez[k + 1] - Ez[k]);
          if (v > -FLUSH && v < FLUSH) v = 0;
          Hy[k] = v;
        }
      }
      let peak = 0;
      for (let y = 1; y < NY - 1; y++) {
        const row = y * NX, pr = row - NX;
        for (let x = 1; x < NX - 1; x++) {
          const k = row + x;
          const curlH = (Hy[k] - Hy[k - 1]) - (Hx[k] - Hx[pr + x]);
          let v = caE[k] * Ez[k] + cbE[k] * curlH;
          if (v > -FLUSH && v < FLUSH) v = 0;
          Ez[k] = v;
          const av = v < 0 ? -v : v;
          if (av > peak) peak = av;
        }
      }
      applySources();
      peakAbsEz = peak;
      stepCount++;
    };

    const renderFdtd = () => {
      for (let k = 0; k < N; k++) {
        const x = Ez[k] * 2.6;
        const s = x / (1 + (x < 0 ? -x : x));
        const bin = ((s * 255) + 255.5) | 0;
        pix32[k] = activeLUT[(matMask[k] << 9) | bin];
      }
      ctx.putImageData(imgData, 0, 0);
    };

    const emitTelemetry = () => {
      const reduced = isReducedMotion();
      if (fpsEl) {
        fpsEl.textContent = reduced
          ? 'STATIC (reduced motion)'
          : userPaused
            ? 'PAUSED'
            : `${Math.round(fpsEma)} FPS \u00b7 ${computeMsEma.toFixed(2)} ms`;
      }
      if (peakEl) peakEl.textContent = `|Ez|max ${peakAbsEz.toFixed(2)}`;
      if (toggleBtn) {
        toggleBtn.textContent = userPaused || reduced ? 'Play' : 'Pause';
        toggleBtn.setAttribute('aria-pressed', String(userPaused));
      }
    };

    const renderStaticSnapshot = () => {
      if (stepCount === 0) {
        const nSteps = preset === 'brain-phantom' ? 180 : preset === 'mimo-8tx' ? 150 : 64;
        for (let s = 0; s < nSteps; s++) stepOnce();
      }
      renderFdtd();
      emitTelemetry();
    };

    const clearField = () => {
      Ez.fill(0); Hx.fill(0); Hy.fill(0); pulseActive.fill(0);
      stepCount = 0; peakAbsEz = 0;
      renderFdtd();
      emitTelemetry();
    };

    const selectPreset = (nextPreset) => {
      preset = nextPreset;
      presetBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wfPreset === preset)));
      buildMedia();
      clearField();
      if (isReducedMotion()) renderStaticSnapshot();
    };

    const spawnPulse = (gx, gy, amp) => {
      const idx = pulseCursor;
      pulseCursor = (pulseCursor + 1) % maxPulses;
      pulseActive[idx] = 1;
      pulseX[idx] = gx;
      pulseY[idx] = gy;
      pulseT0[idx] = stepCount + 14;
      pulseSig[idx] = 5.5;
      pulseAmp[idx] = amp;
      pulseOmega[idx] = (2 * Math.PI) / 20;
    };

    // Touch-slop guard (8px) so vertical mobile scrolling never misfires wave pulses
    let downX = 0, downY = 0;
    fdtdCanvas.addEventListener('pointerdown', (ev) => {
      downX = ev.clientX;
      downY = ev.clientY;
    }, { passive: true });

    fdtdCanvas.addEventListener('pointerup', (ev) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 8) return;
      const rect = fdtdCanvas.getBoundingClientRect();
      const gx = Math.round(((ev.clientX - rect.left) / (rect.width || 1)) * (NX - 1));
      const gy = Math.round(((ev.clientY - rect.top) / (rect.height || 1)) * (NY - 1));
      spawnPulse(gx, gy, 1.35);
      if (isReducedMotion() || userPaused) {
        for (let s = 0; s < 28; s++) stepOnce();
        renderFdtd();
        emitTelemetry();
      }
    }, { passive: true });

    presetBtns.forEach((btn) =>
      btn.addEventListener('click', () => selectPreset(btn.dataset.wfPreset))
    );
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        userPaused = !userPaused;
        scheduler.setPaused('waveforge-fdtd', userPaused);
        emitTelemetry();
      });
    }
    if (clearBtn) clearBtn.addEventListener('click', clearField);

    themeListeners.add((theme) => {
      activeLUT = luts[theme];
      renderFdtd();
    });

    buildMedia();
    renderStaticSnapshot();

    scheduler.register({
      id: 'waveforge-fdtd',
      element: fdtdCanvas,
      mode: 'continuous',
      isPhysicsCanvas: true,
      targetFps: 30,
      priority: 30,
      respectReducedMotion: true,
      renderStatic: renderStaticSnapshot,
      tick: (dt, now) => {
        const t0 = performance.now();
        stepOnce();
        stepOnce();
        renderFdtd();
        const cMs = performance.now() - t0;
        computeMsEma = computeMsEma * 0.88 + cMs * 0.12;
        if (dt > 0) fpsEma = fpsEma * 0.88 + (1000 / dt) * 0.12;
        if (now - lastEmit >= 160) {
          lastEmit = now;
          emitTelemetry();
        }
      },
    });
  }

  /* ------------------------------------------------------------------------
   * 5. WaveForge Verified README Benchmark Chart
   * ------------------------------------------------------------------------ */
  const wfBarsHost = document.getElementById('wf-bench-bars');
  const wfChartBtns = Array.from(document.querySelectorAll('[data-wf-chart]'));
  if (wfBarsHost) {
    const BENCH_DATA = [
      { grid: '64\u00b2', speedup: 0.5, speedupLabel: '0.5x', mcells: 7, mcellsLabel: '7 Mcells/s', peak: false },
      { grid: '128\u00b2', speedup: 1.2, speedupLabel: '1.2x', mcells: 24, mcellsLabel: '24 Mcells/s', peak: false },
      { grid: '256\u00b2', speedup: 6.8, speedupLabel: '6.8x', mcells: 102, mcellsLabel: '102 Mcells/s', peak: false },
      { grid: '512\u00b2', speedup: 24.0, speedupLabel: '24x', mcells: 384, mcellsLabel: '384 Mcells/s', peak: false },
      { grid: '1024\u00b2', speedup: 92.0, speedupLabel: '92x (est.)', mcells: 1481, mcellsLabel: '1,481 Mcells/s', peak: true },
      { grid: '2\u00d7T4', speedup: 179.0, speedupLabel: '179x', mcells: 2871, mcellsLabel: '2,871 Mcells/s', peak: true },
    ];

    const renderBench = (mode) => {
      wfChartBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wfChart === mode)));
      const maxVal = mode === 'speedup' ? 179 : 2871;
      wfBarsHost.innerHTML = '';
      BENCH_DATA.forEach((row) => {
        const val = mode === 'speedup' ? row.speedup : row.mcells;
        const pct = Math.max(0.04, Math.log10(1 + val) / Math.log10(1 + maxVal));
        const div = document.createElement('div');
        div.className = 'bench-row';
        div.innerHTML = `
          <span>${row.grid}</span>
          <div class="bench-track"><div class="bench-fill ${row.peak ? 'bench-fill--peak' : ''}" style="--bar-pct:${pct.toFixed(3)}"></div></div>
          <span class="bench-val tabular">${mode === 'speedup' ? row.speedupLabel : row.mcellsLabel}</span>
        `;
        wfBarsHost.appendChild(div);
      });
    };

    wfChartBtns.forEach((b) => b.addEventListener('click', () => renderBench(b.dataset.wfChart)));
    renderBench('speedup');
  }

  /* ------------------------------------------------------------------------
   * 6. PhysioMIMO-Net 8-Antenna UCA & 4-Stream Raw RF Schematic
   * ------------------------------------------------------------------------ */
  const mimoSvg = document.getElementById('mimo-uca-svg');
  const mimoTraces = document.getElementById('mimo-traces');
  const mimoBtns = Array.from(document.querySelectorAll('[data-mimo-class]'));
  if (mimoSvg && mimoTraces) {
    const MIMO_CLASSES = {
      normal:   { lx: 0,  ly: 0,  lr: 0,  amp: [0.18, 0.16, 0.17, 0.15], delay: [0, 0, 0, 0] },
      epidural: { lx: 22, ly: -14, lr: 9, amp: [0.92, 0.55, 0.28, 0.42], delay: [12, 24, 42, 30] },
      subdural: { lx: -20, ly: -10, lr: 11, amp: [0.35, 0.88, 0.62, 0.26], delay: [38, 10, 22, 45] },
      ich:      { lx: 6,  ly: 8,  lr: 10, amp: [0.64, 0.68, 0.72, 0.66], delay: [26, 28, 24, 25] },
    };

    const drawMimo = (clsKey) => {
      mimoBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mimoClass === clsKey)));
      const spec = MIMO_CLASSES[clsKey] || MIMO_CLASSES.normal;
      const cx = 75, cy = 65, rArray = 50;

      let ants = '';
      for (let i = 0; i < 8; i++) {
        const th = (i * Math.PI) / 4;
        const ax = cx + Math.cos(th) * rArray;
        const ay = cy + Math.sin(th) * rArray;
        ants += `<circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="3.4" fill="var(--support)" stroke="var(--surface)" stroke-width="1"/>`;
        if (spec.lr > 0 && i % 2 === 0) {
          ants += `<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${(cx + spec.lx).toFixed(1)}" y2="${(cy + spec.ly).toFixed(1)}" stroke="var(--accent)" stroke-width="0.8" stroke-dasharray="2.5 2" opacity="0.65"/>`;
        }
      }

      const lesion = spec.lr > 0
        ? `<circle cx="${cx + spec.lx}" cy="${cy + spec.ly}" r="${spec.lr}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.4"/>`
        : '';

      mimoSvg.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="${rArray}" fill="none" stroke="var(--line-ui)" stroke-width="0.9" stroke-dasharray="3 3"/>
        <ellipse cx="${cx}" cy="${cy}" rx="34" ry="27" fill="var(--surface)" stroke="var(--line-ui)" stroke-width="1.2"/>
        <ellipse cx="${cx}" cy="${cy}" rx="28" ry="21" fill="var(--sunken)" stroke="var(--line)" stroke-width="0.9"/>
        ${lesion}
        ${ants}
      `;

      mimoTraces.innerHTML = '';
      const labels = ['Ch 01', 'Ch 03', 'Ch 05', 'Ch 07'];
      for (let c = 0; c < 4; c++) {
        let d = 'M 0 11';
        const peakX = 28 + spec.delay[c];
        const amp = spec.amp[c] * 8.5;
        for (let x = 0; x <= 140; x += 3) {
          const dx = x - peakX;
          const env = Math.exp(-(dx * dx) / 140);
          const y = 11 - amp * env * Math.sin(dx * 0.42);
          d += ` L ${x} ${y.toFixed(1)}`;
        }
        const row = document.createElement('div');
        row.className = 'mimo-trace-row';
        row.innerHTML = `
          <span>${labels[c]}</span>
          <svg class="mimo-trace-svg" viewBox="0 0 140 22" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="11" x2="140" y2="11" stroke="var(--line)" stroke-width="0.7"/>
            <path d="${d}" fill="none" stroke="${c === 0 && spec.lr > 0 ? 'var(--accent)' : 'var(--support)'}" stroke-width="1.3"/>
          </svg>
        `;
        mimoTraces.appendChild(row);
      }
    };

    mimoBtns.forEach((b) => b.addEventListener('click', () => drawMimo(b.dataset.mimoClass)));
    drawMimo('epidural');
  }

  /* ------------------------------------------------------------------------
   * 7. Ferrite OS Bare-Metal AArch64 Boot Pipeline & BCM2711 Memory Map
   * ------------------------------------------------------------------------ */
  const ferriteConsole = document.getElementById('ferrite-console');
  const ferriteReplay = document.getElementById('ferrite-replay');
  const ferriteMemBtns = Array.from(document.querySelectorAll('[data-mem]'));
  const ferriteMemDetail = document.getElementById('ferrite-mem-detail');
  if (ferriteConsole) {
    const BOOT_STAGES = [
      ['[0.00] EL2 -> EL1 AArch64 entry', 'OK'],
      ['[0.04] MMU paging & 4-core SMP bring-up', 'OK'],
      ['[0.11] BCM2711 drivers: Ethernet, SD, Display, PCIe', 'OK'],
      ['[0.18] VFS mount: FAT & ext2 (fsck verified)', 'OK'],
      ['[0.24] smoltcp TCP/UDP/DHCP + IBM Plex gfx', 'EMU PASS'],
    ];
    const MEM_NOTES = {
      kernel: '0x00080000: Pure Rust & AArch64 kernel (~190k workspace lines, zero C/C++).',
      smp: '4-Core SMP: Preemptive scheduler, processes, threads, signals, pipes, terminals.',
      fs: 'Storage VFS: Native FAT and ext2 drivers validated against fsck.vfat and e2fsck.',
      mmio: 'BCM2711 Peripherals: Gigabit Ethernet (smoltcp), SD card, display, GPIO, PCIe, USB 3.',
    };

    let bootStep = BOOT_STAGES.length;
    let bootTimer = null;

    const renderBoot = () => {
      ferriteConsole.innerHTML = BOOT_STAGES.map((s, idx) => {
        const cls = idx < bootStep ? 'boot-line is-done' : idx === bootStep ? 'boot-line is-active' : 'boot-line';
        return `<div class="${cls}"><span>${s[0]}</span><span>${idx <= bootStep ? s[1] : '...'}</span></div>`;
      }).join('');
    };

    const runBoot = () => {
      if (bootTimer) window.clearInterval(bootTimer);
      if (isReducedMotion()) {
        bootStep = BOOT_STAGES.length;
        renderBoot();
        return;
      }
      bootStep = 0;
      renderBoot();
      bootTimer = window.setInterval(() => {
        bootStep += 1;
        renderBoot();
        if (bootStep >= BOOT_STAGES.length) {
          window.clearInterval(bootTimer);
          bootTimer = null;
        }
      }, 240);
    };

    if (ferriteReplay) ferriteReplay.addEventListener('click', runBoot);
    ferriteMemBtns.forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.mem;
        ferriteMemBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (ferriteMemDetail && MEM_NOTES[k]) ferriteMemDetail.textContent = MEM_NOTES[k];
      })
    );
    renderBoot();
  }

  /* ------------------------------------------------------------------------
   * 8. Polymarket Paper Trail — Live Web Crypto SHA-256 Chain Verifier
   * ------------------------------------------------------------------------ */
  const chainHost = document.getElementById('chain-blocks');
  const tamperBtn = document.getElementById('chain-tamper-btn');
  if (chainHost) {
    let tampered = false;
    const shortHash = async (text) => {
      if (window.crypto && window.crypto.subtle) {
        const data = new TextEncoder().encode(text);
        const digest = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(digest).slice(0, 4))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }
      // Deterministic FNV-1a fallback if subtle crypto is unavailable in insecure context
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    };

    const renderChain = async () => {
      const p1 = tampered ? 'p=0.69 (edited)' : 'p=0.62';
      const h0 = await shortHash('genesis|2026-04-01|p=0.41');
      const h1Orig = await shortHash(`${h0}|2026-04-02|p=0.62`);
      const h1Now = await shortHash(`${h0}|2026-04-02|${p1}`);
      const h2 = await shortHash(`${h1Now}|2026-04-03|p=0.58`);
      const broken = h1Now !== h1Orig;

      chainHost.innerHTML = `
        <div class="chain-node is-valid"><strong>Day 01</strong><br>p=0.41<br>sha:${h0}</div>
        <div class="chain-node ${broken ? 'is-tampered' : 'is-valid'}"><strong>Day 02</strong><br>${p1}<br>sha:${h1Now}</div>
        <div class="chain-node ${broken ? 'is-tampered' : 'is-valid'}"><strong>Day 03</strong><br>${broken ? 'LINK BROKEN' : 'VERIFIED'}<br>sha:${h2}</div>
      `;
      if (tamperBtn) {
        tamperBtn.setAttribute('aria-pressed', String(tampered));
        tamperBtn.textContent = tampered ? 'Restore Ledger' : 'Simulate Tamper';
      }
    };

    if (tamperBtn) {
      tamperBtn.addEventListener('click', () => {
        tampered = !tampered;
        renderChain();
      });
    }
    renderChain();
  }

  /* ------------------------------------------------------------------------
   * 9. Bitplane RTX Run Kit — Log2 16K to 1M Context Ladder
   * ------------------------------------------------------------------------ */
  const bpBtns = Array.from(document.querySelectorAll('[data-bp-len]'));
  const bpReadout = document.getElementById('bp-tokens-readout');
  const bpNote = document.getElementById('bp-method-note');
  if (bpBtns.length > 0) {
    const BP_MAP = {
      '16K':  ['16,384 tokens (2^14)', 'Baseline short-context anchor across all 5 models (71 GB cached weights) on RTX 5070 Ti 16 GB.'],
      '32K':  ['32,768 tokens (2^15)', '2x KV-cache footprint vs 16K. Evaluates FA2 exact alongside Quest, KIVI 2-bit, ShadowKV, SnapKV, StreamingLLM, PopKV, OURS, SparQ, FIER.'],
      '64K':  ['65,536 tokens (2^16)', '4x KV-cache footprint. Isolates attention throughput divergence between exact FA2 and sparse/quantized selectors.'],
      '128K': ['131,072 tokens (2^17)', '8x KV-cache footprint. Key inflection zone for 16 GB VRAM where exact KV budgets begin pressuring host offloading.'],
      '256K': ['262,144 tokens (2^18)', '16x KV-cache footprint. Tests sustained long-context accuracy retention under aggressive KV compression.'],
      '512K': ['524,288 tokens (2^19)', '32x KV-cache footprint. Any model/method exceeding GPU VRAM or host RAM is explicitly recorded as not runnable.'],
      '1M':   ['1,048,576 tokens (2^20)', '64x KV-cache ceiling (1M tokens). Full suite runs 3 to 5 hours end-to-end with resumable cell checkpoints.'],
    };
    bpBtns.forEach((b) =>
      b.addEventListener('click', () => {
        const len = b.dataset.bpLen;
        bpBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (bpReadout && BP_MAP[len]) bpReadout.textContent = BP_MAP[len][0];
        if (bpNote && BP_MAP[len]) bpNote.textContent = BP_MAP[len][1];
      })
    );
  }

  /* ------------------------------------------------------------------------
   * 10. Publications Search, Sliding Tab Indicator, FLIP & Verified BibTeX
   * ------------------------------------------------------------------------ */
  const pubRoot = document.getElementById('publications');
  if (pubRoot) {
    const tabsBox = pubRoot.querySelector('.pub-tabs');
    const tabs = Array.from(pubRoot.querySelectorAll('.pub-tab'));
    const indicator = pubRoot.querySelector('.pub-tab-indicator');
    const searchInput = document.getElementById('pub-search');
    const clearBtn = document.getElementById('pub-search-clear');
    const listEl = document.getElementById('pub-list');
    const emptyEl = document.getElementById('pub-empty');
    const resetBtn = document.getElementById('pub-reset-btn');
    const liveCount = document.getElementById('pub-live-count');
    const liveAction = document.getElementById('pub-live-action');

    const fold = (s) =>
      (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

    const readField = (el, f) => {
      const n = el.querySelector(`[data-bib-field="${f}"]`);
      if (!n) return '';
      return (n.dataset.bibValue ?? n.textContent ?? '').replace(/\s+/g, ' ').trim();
    };

    const readAuthors = (el) => {
      const box = el.querySelector('[data-bib-field="authors"]');
      if (!box) return [];
      const spans = Array.from(box.querySelectorAll('.pub-author'));
      const list = spans.map((s) => s.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (box.textContent.includes('et al.')) list.push('others');
      return list;
    };

    const escBib = (v, protectAcronyms = false) => {
      let out = v.replace(/\\/g, '\\textbackslash{}').replace(/([&%_$#{}])/g, '\\$1');
      if (protectAcronyms) out = out.replace(/\b([A-Z0-9]*[A-Z]{2,}[A-Z0-9]*)\b/g, '{$1}');
      return out;
    };

    const STOP = new Set(['a', 'an', 'the', 'of', 'on', 'in', 'for', 'to', 'via', 'with', 'using', 'and']);
    const usedKeys = new Set();

    const makeKey = (fields) => {
      const surname = (fold(fields.authors[0] || 'rehman').split(/[\s,]+/).pop() || 'ref').replace(/[^a-z0-9]/g, '');
      const yr = (fields.year.match(/\d{4}/) || ['2025'])[0];
      const w = fold(fields.title).split(/[^a-z0-9]+/).find((t) => t.length > 2 && !STOP.has(t)) || 'paper';
      let k = `${surname}${yr}${w}`, sfx = 0;
      while (usedKeys.has(k)) { k = `${surname}${yr}${w}${String.fromCharCode(97 + sfx++)}`; }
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

    const records = Array.from(listEl.querySelectorAll('.pub-item')).map((el) => {
      const category = el.dataset.category || 'other';
      const fields = {
        title: readField(el, 'title'),
        authors: readAuthors(el),
        venue: readField(el, 'venue'),
        year: readField(el, 'year'),
        volume: readField(el, 'volume'),
        number: readField(el, 'number'),
        doi: readField(el, 'doi'),
      };
      const key = makeKey(fields);
      return {
        el,
        category,
        fields,
        key,
        bib: null,
        haystack: fold([fields.title, fields.authors.join(' '), fields.venue, fields.year, fields.doi, category].join(' ')),
        toggle: el.querySelector('.pub-bibtex-toggle'),
        drawer: el.querySelector('.pub-bibtex-drawer'),
        code: el.querySelector('.pub-bibtex-output'),
      };
    });
    const recMap = new Map(records.map((r) => [r.el, r]));
    let activeFilter = 'all';
    let activeQuery = '';

    const moveInd = (tab) => {
      if (!tab || !indicator) return;
      indicator.style.setProperty('--ind-x', `${tab.offsetLeft}px`);
      indicator.style.setProperty('--ind-w', `${tab.offsetWidth}px`);
    };

    const setDrawer = (rec, open) => {
      if (!rec.drawer || !rec.toggle) return;
      if (open && rec.bib === null) {
        rec.bib = buildBib(rec);
        if (rec.code) rec.code.textContent = rec.bib;
      }
      rec.toggle.setAttribute('aria-expanded', String(open));
      rec.drawer.dataset.open = String(open);
      rec.drawer.inert = !open;
    };

    const applyFilter = (animate = true) => {
      const reduced = isReducedMotion() || !animate;
      const tokens = fold(activeQuery).split(' ').filter(Boolean);
      const prevTops = new Map();
      if (!reduced) {
        records.forEach((r) => {
          r.el.classList.remove('is-entering', 'is-flipping');
          r.el.style.transform = '';
          if (!r.el.hidden) prevTops.set(r.el, r.el.getBoundingClientRect().top);
        });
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
          void listEl.offsetHeight;
          flips.forEach(({ el }) => {
            el.classList.add('is-flipping');
            el.style.transform = 'translate3d(0,0,0)';
            el.addEventListener('transitionend', () => {
              el.classList.remove('is-flipping');
              el.style.transform = '';
            }, { once: true });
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
      searchInput.addEventListener('input', () => { activeQuery = searchInput.value; applyFilter(true); });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && searchInput.value) {
          e.preventDefault();
          searchInput.value = '';
          activeQuery = '';
          applyFilter(true);
        }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        searchInput.value = '';
        activeQuery = '';
        applyFilter(true);
        searchInput.focus();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        searchInput.value = '';
        activeQuery = '';
        selectTab(tabs[0]);
      });
    }

    const copyText = async (txt) => {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(txt);
        return;
      }
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    };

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
          await copyText(rec.bib);
          copyBtn.textContent = 'Copied';
          if (liveAction) liveAction.textContent = `Copied BibTeX for ${rec.fields.title}`;
          window.setTimeout(() => { copyBtn.textContent = 'Copy BibTeX'; }, 1600);
        } catch (_) {
          copyBtn.textContent = 'Select text';
        }
      }
    });

    applyFilter(false);
    window.setTimeout(() => { tabsBox.dataset.ready = 'true'; }, 20);
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => moveInd(tabs.find((t) => t.dataset.filter === activeFilter))).observe(tabsBox);
    }
  }

  /* ------------------------------------------------------------------------
   * 11. Interactive Capability Matrix (37 Skills)
   * ------------------------------------------------------------------------ */
  const matrixHost = document.getElementById('skill-matrix');
  const matrixFilters = Array.from(document.querySelectorAll('[data-matrix-filter]'));
  const matrixReadout = document.getElementById('matrix-readout');
  if (matrixHost) {
    const pills = Array.from(matrixHost.querySelectorAll('.skill-pill'));
    matrixFilters.forEach((btn) =>
      btn.addEventListener('click', () => {
        const dom = btn.dataset.matrixFilter;
        matrixFilters.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        let activeCount = 0;
        pills.forEach((p) => {
          p.setAttribute('aria-pressed', 'false');
          const match = dom === 'all' || (p.dataset.domains || '').split(',').includes(dom);
          p.classList.toggle('is-dim', !match);
          if (match) activeCount++;
        });
        if (matrixReadout) {
          matrixReadout.textContent = dom === 'all'
            ? `Showing all ${pills.length} verified skills across 5 groups. Select a skill pill to trace connected systems.`
            : `Highlighted ${activeCount} verified skills in ${btn.textContent}. Select any pill to view linked projects.`;
        }
      })
    );

    pills.forEach((p) =>
      p.addEventListener('click', () => {
        const wasOn = p.getAttribute('aria-pressed') === 'true';
        pills.forEach((x) => x.setAttribute('aria-pressed', 'false'));
        if (!wasOn) {
          p.setAttribute('aria-pressed', 'true');
          if (matrixReadout) {
            matrixReadout.textContent = `${p.textContent}: used in ${p.dataset.projects || 'core research workflows'}.`;
          }
        } else if (matrixReadout) {
          matrixReadout.textContent = 'Select a skill pill to trace connected systems and publications.';
        }
      })
    );
  }

  /* ------------------------------------------------------------------------
   * 12. Section 04 Android Micro-Previews (Visibility-Gated CSS + Block Burst)
   * ------------------------------------------------------------------------ */
  const apStages = Array.from(document.querySelectorAll('.ap-stage'));
  if ('IntersectionObserver' in window && apStages.length) {
    const apIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        e.target.classList.toggle('is-playing', e.isIntersecting && !isReducedMotion());
      });
    }, { threshold: 0.05 });
    apStages.forEach((s) => apIO.observe(s));
    motionListeners.add((reduced) => {
      if (reduced) apStages.forEach((s) => s.classList.remove('is-playing'));
    });
  }

  const hasFineHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ScanGrove 8 Enhancement Filters
  const sgStage = document.querySelector('[data-sg-stage]');
  if (sgStage) {
    const FILTERS = ['ORIGINAL', 'MAGIC COLOR', 'B&W CRISP', 'DOCS CLEAN', 'GRAYSCALE', 'LIGHTEN', 'WARM SEPIA', 'INVERT NIGHT'];
    const numEl = sgStage.querySelector('[data-sg-filter-num]');
    const nameEl = sgStage.querySelector('[data-sg-filter-name]');
    const stateEl = sgStage.querySelector('[data-sg-state]');
    const pauseBtn = sgStage.querySelector('[data-sg-pause]');
    let lockedIdx = 0;
    let paused = false;

    const applySg = (idx, st) => {
      const i = ((idx % FILTERS.length) + FILTERS.length) % FILTERS.length;
      sgStage.setAttribute('data-filter-idx', String(i));
      if (numEl) numEl.textContent = `FILTER 0${i + 1}/08`;
      if (nameEl) nameEl.textContent = FILTERS[i];
      if (stateEl && st) stateEl.textContent = st;
    };

    const cycleSg = () => {
      lockedIdx = (lockedIdx + 1) % FILTERS.length;
      sgStage.classList.toggle('is-rectified', lockedIdx !== 0);
      applySg(lockedIdx, lockedIdx === 0 ? 'AUTO QUAD' : 'QUAD LOCKED');
    };

    sgStage.addEventListener('click', (e) => { if (e.target !== pauseBtn) cycleSg(); });
    sgStage.addEventListener('keydown', (e) => {
      if (e.target !== pauseBtn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); cycleSg(); }
    });
    if (pauseBtn) {
      pauseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        paused = !paused;
        sgStage.classList.toggle('is-paused', paused);
        pauseBtn.setAttribute('aria-pressed', String(paused));
        pauseBtn.textContent = paused ? 'Play' : 'Pause';
      });
    }
  }

  // Blade Swarm Surge Toggle
  const bsStage = document.querySelector('[data-bs-stage]');
  if (bsStage) {
    const waveEl = bsStage.querySelector('[data-bs-wave]');
    const tempoEl = bsStage.querySelector('[data-bs-tempo]');
    let surge = false;
    const setSurgeCopy = (on) => {
      if (waveEl) waveEl.textContent = on ? 'WAVE 08' : 'WAVE 04';
      if (tempoEl) tempoEl.textContent = on ? 'SURGE 2x' : 'STD TEMPO';
    };
    const toggleSurge = () => {
      surge = !surge;
      bsStage.classList.toggle('is-surge', surge);
      bsStage.setAttribute('aria-pressed', String(surge));
      setSurgeCopy(surge);
    };
    bsStage.addEventListener('click', toggleSurge);
    bsStage.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSurge(); }
    });
    if (hasFineHover) {
      bsStage.addEventListener('pointerenter', () => setSurgeCopy(true));
      bsStage.addEventListener('pointerleave', () => setSurgeCopy(surge));
    }
  }

  // Block Burst 8x8 Interactive Row Clear
  const bbStage = document.querySelector('[data-bb-stage]');
  if (bbStage) {
    const rowsHost = bbStage.querySelector('[data-bb-rows]');
    const flashHost = bbStage.querySelector('[data-bb-flashes]');
    const clearsEl = bbStage.querySelector('[data-bb-clears]');
    const comboEl = bbStage.querySelector('[data-bb-combo]');
    const X0 = 108.9, Y0 = 13.9, PITCH = 13, SIZE = 11.2;
    const WOOD = ['var(--bb-wood-1)', 'var(--bb-wood-2)', 'var(--bb-wood-3)', 'var(--bb-wood-4)'];
    const INIT = [
      [1, 1, 0, 2, 2, 2, 0, 4],
      [1, 0, 3, 3, 2, 0, 4, 4],
      [4, 4, 3, 0, 1, 1, 1, 2],
      [2, 3, 3, 1, 1, 0, 2, 2],
      [0, 1, 4, 4, 4, 3, 3, 0],
      [3, 3, 2, 2, 0, 1, 4, 1],
      [4, 1, 1, 3, 3, 2, 2, 0],
      [2, 2, 0, 4, 4, 1, 1, 3],
    ];
    const REFILL = [
      [1, 2, 2, 0, 4, 4, 3, 0],
      [0, 3, 3, 1, 1, 2, 0, 4],
      [4, 0, 1, 1, 2, 2, 3, 3],
      [2, 2, 4, 0, 3, 1, 1, 0],
    ];
    const state = INIT.map((r) => r.slice());
    const clearing = new Set();
    const rowGroups = [];
    const flashBars = [];
    let clears = 0, combo = 1, refillIdx = 0, lastClear = 0;

    const svgEl = (tag, attrs) => {
      const n = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };

    const renderRow = (r, spawn = false) => {
      const g = rowGroups[r];
      g.querySelectorAll('.bb-tile').forEach((n) => n.remove());
      for (let c = 0; c < 8; c++) {
        const tone = state[r][c];
        if (!tone) continue;
        const x = (X0 + c * PITCH).toFixed(1);
        const y = (Y0 + r * PITCH).toFixed(1);
        const t = svgEl('g', { class: spawn ? 'bb-tile is-spawning' : 'bb-tile', style: `--col:${c}` });
        t.appendChild(svgEl('rect', { x, y, width: SIZE, height: SIZE, rx: 2, fill: WOOD[(tone - 1) % 4], stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 0.6 }));
        g.appendChild(t);
      }
    };

    const clearRow = (r) => {
      if (clearing.has(r)) return;
      clearing.add(r);
      for (let c = 0; c < 8; c++) if (!state[r][c]) state[r][c] = ((r + c) % 4) + 1;
      renderRow(r, false);
      const tiles = rowGroups[r].querySelectorAll('.bb-tile');
      void rowGroups[r].getBoundingClientRect();
      tiles.forEach((t) => t.classList.add('is-popping'));
      const bar = flashBars[r];
      bar.classList.remove('is-flashing');
      void bar.getBoundingClientRect();
      bar.classList.add('is-flashing');

      const now = performance.now();
      combo = now - lastClear < 2400 ? Math.min(combo + 1, 9) : 1;
      lastClear = now;
      clears++;
      if (clearsEl) clearsEl.textContent = `CLEARS ${String(clears).padStart(2, '0')}`;
      if (comboEl) comboEl.textContent = `COMBO \u00d7${combo}`;

      window.setTimeout(() => {
        state[r] = REFILL[refillIdx++ % REFILL.length].slice();
        renderRow(r, true);
        bar.classList.remove('is-flashing');
        clearing.delete(r);
      }, 600);
    };

    for (let r = 0; r < 8; r++) {
      const g = svgEl('g', { class: 'bb-row-group' });
      g.appendChild(svgEl('rect', { class: 'bb-row-hit', x: (X0 - 1).toFixed(1), y: (Y0 + r * PITCH - 0.9).toFixed(1), width: 104.2, height: PITCH, rx: 2 }));
      g.addEventListener('click', () => clearRow(r));
      rowsHost.appendChild(g);
      rowGroups.push(g);

      const f = svgEl('rect', { class: 'bb-flash-bar', x: X0.toFixed(1), y: (Y0 + r * PITCH).toFixed(1), width: 102.2, height: SIZE, rx: 2, fill: '#fde68a' });
      flashHost.appendChild(f);
      flashBars.push(f);
      renderRow(r, false);
    }

    bbStage.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clearRow(clears % 8); }
    });
  }

  /* ------------------------------------------------------------------------
   * 13. Contact Hub Live Islamabad PKT Clock & Copy Buttons
   * ------------------------------------------------------------------------ */
  const barClock = document.getElementById('pkt-clock-bar');
  const contactClock = document.getElementById('pkt-clock-contact');
  const contactLive = document.getElementById('contact-live');

  const updateClock = () => {
    const now = new Date();
    let pktStr = '';
    try {
      pktStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
    } catch (_) {
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const pkt = new Date(utcMs + 5 * 3600000);
      pktStr = `${String(pkt.getHours()).padStart(2, '0')}:${String(pkt.getMinutes()).padStart(2, '0')}`;
    }
    if (barClock) barClock.textContent = `PKT ${pktStr}`;
    if (contactClock) {
      const diffHours = Math.round((300 + now.getTimezoneOffset()) / 60);
      const offsetStr = diffHours === 0
        ? 'same timezone as you'
        : diffHours > 0
          ? `${diffHours}h ahead of you`
          : `${Math.abs(diffHours)}h behind you`;
      contactClock.textContent = `Islamabad time: ${pktStr} PKT (${offsetStr})`;
    }
  };
  updateClock();
  window.setInterval(updateClock, 30000);

  document.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const txt = btn.dataset.copyText;
      try {
        if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(txt);
        btn.dataset.copied = 'true';
        btn.textContent = 'Copied';
        if (contactLive) contactLive.textContent = `Copied ${txt} to clipboard`;
        window.setTimeout(() => {
          btn.dataset.copied = 'false';
          btn.textContent = 'Copy';
        }, 1600);
      } catch (_) {
        btn.textContent = 'Copy failed';
      }
    });
  });

  /* ------------------------------------------------------------------------
   * 14. Native <dialog> Command Palette (Ctrl/Cmd + K)
   * ------------------------------------------------------------------------ */
  const cmdDialog = document.getElementById('cmd-dialog');
  const cmdInput = document.getElementById('cmd-input');
  const cmdList = document.getElementById('cmd-list');
  const cmdOpenBtn = document.getElementById('cmd-open-btn');
  const cmdCloseBtn = document.getElementById('cmd-close-btn');

  if (cmdDialog && cmdInput && cmdList) {
    const COMMANDS = [
      { label: 'Jump to WaveForge 2D FDTD Hero', cat: 'Section', run: () => document.getElementById('content')?.scrollIntoView() },
      { label: 'Jump to Selected Systems & Research', cat: 'Section', run: () => document.getElementById('work')?.scrollIntoView() },
      { label: 'Jump to Publications (10 Papers & BibTeX)', cat: 'Section', run: () => document.getElementById('publications')?.scrollIntoView() },
      { label: 'Jump to Experience, Education & Stack', cat: 'Section', run: () => document.getElementById('background')?.scrollIntoView() },
      { label: 'Jump to Android Applications', cat: 'Section', run: () => document.getElementById('apps')?.scrollIntoView() },
      { label: 'Jump to Contact Hub', cat: 'Section', run: () => document.getElementById('contact')?.scrollIntoView() },
      { label: 'Toggle Light Paper / Dark Scope Theme', cat: 'Display', run: () => setTheme(getTheme() === 'dark' ? 'light' : 'dark') },
      { label: 'Toggle Full / Reduced Motion', cat: 'Motion', run: () => setMotion(isReducedMotion() ? 'full' : 'reduced') },
      { label: 'Copy Direct Email (shahzaibelbert@gmail.com)', cat: 'Action', run: () => navigator.clipboard?.writeText('shahzaibelbert@gmail.com') },
      { label: 'Open GitHub Profile (shahzaibshazoo)', cat: 'External', run: () => window.open('https://github.com/shahzaibshazoo', '_blank', 'noopener,noreferrer') },
    ];

    let activeIdx = 0;
    let filtered = COMMANDS.slice();

    const renderCmds = () => {
      cmdList.innerHTML = '';
      filtered.forEach((c, i) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cmd-item';
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(i === activeIdx));
        btn.innerHTML = `<span>${c.label}</span><span class="cmd-cat">${c.cat}</span>`;
        btn.addEventListener('click', () => { cmdDialog.close(); c.run(); });
        li.appendChild(btn);
        cmdList.appendChild(li);
      });
    };

    const openPalette = () => {
      cmdInput.value = '';
      filtered = COMMANDS.slice();
      activeIdx = 0;
      renderCmds();
      if (typeof cmdDialog.showModal === 'function') cmdDialog.showModal();
      cmdInput.focus();
    };

    if (cmdOpenBtn) cmdOpenBtn.addEventListener('click', openPalette);
    if (cmdCloseBtn) cmdCloseBtn.addEventListener('click', () => cmdDialog.close());

    cmdInput.addEventListener('input', () => {
      const q = cmdInput.value.toLowerCase().trim();
      filtered = COMMANDS.filter((c) => (c.label + ' ' + c.cat).toLowerCase().includes(q));
      activeIdx = 0;
      renderCmds();
    });

    cmdInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIdx = Math.min(filtered.length - 1, activeIdx + 1);
        renderCmds();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIdx = Math.max(0, activeIdx - 1);
        renderCmds();
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        cmdDialog.close();
        filtered[activeIdx].run();
      }
    });

    cmdDialog.addEventListener('click', (e) => {
      if (e.target === cmdDialog) cmdDialog.close();
    });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (cmdDialog.open) cmdDialog.close();
        else openPalette();
      }
    });
  }

  // Dynamic footer year floor
  const yearEl = document.getElementById('year');
  if (yearEl) {
    const y = new Date().getFullYear();
    if (y > 2026) yearEl.textContent = String(y);
  }
})();
