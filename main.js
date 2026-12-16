(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ----------------------------------------------------------------
     Reveal on scroll
     ---------------------------------------------------------------- */
  const revealEls = Array.from(document.querySelectorAll('.reveal'));
  if (revealEls.length) {
    if (reduceMotion.matches || !('IntersectionObserver' in window)) {
      revealEls.forEach((el) => el.classList.add('is-visible'));
    } else {
      document.documentElement.classList.add('reveal-ready');
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
      revealEls.forEach((el) => revealObserver.observe(el));
    }
  }

  /* ----------------------------------------------------------------
     Header state
     ---------------------------------------------------------------- */
  const header = document.getElementById('site-header');
  if (header) {
    const setHeaderState = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    window.addEventListener('scroll', setHeaderState, { passive: true });
    setHeaderState();
  }

  /* ----------------------------------------------------------------
     Flock — a small boids simulation on a canvas
     ---------------------------------------------------------------- */
  class Flock {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.isHero = Boolean(options.isHero);
      this.maxSpeed = options.maxSpeed ?? 2.4;
      this.minSpeed = options.minSpeed ?? 0.9;
      this.maxForce = options.maxForce ?? 0.055;
      this.perception = options.perception ?? 62;
      this.separationRadius = options.separationRadius ?? 22;
      this.repelRadius = options.repelRadius ?? 120;
      this.repelForce = options.repelForce ?? 0.45;
      this.showRing = Boolean(options.showRing);
      this.onCount = typeof options.onCount === 'function' ? options.onCount : null;
      this.weights = { separation: 1.4, alignment: 1.0, cohesion: 0.85 };
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.boids = [];
      this.pointer = { x: 0, y: 0, active: false };
      this.time = rand(0, 20);
      this.running = false;
      this.raf = 0;
      this.lastTime = 0;
      this.loop = this.loop.bind(this);
      if ('ResizeObserver' in window) {
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.canvas);
      } else {
        window.addEventListener('resize', () => this.resize());
      }
      this.resize();
    }

    setWeights({ separation, alignment, cohesion }) {
      this.weights.separation = separation;
      this.weights.alignment = alignment;
      this.weights.cohesion = cohesion;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const oldW = this.width;
      const oldH = this.height;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.max(1, Math.round(rect.width * this.dpr));
      const pixelH = Math.max(1, Math.round(rect.height * this.dpr));
      if (this.boids.length && this.width === rect.width && this.height === rect.height && this.canvas.width === pixelW && this.canvas.height === pixelH) return;
      this.width = rect.width;
      this.height = rect.height;
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (!this.boids.length) {
        this.spawn();
      } else if (oldW > 0 && oldH > 0) {
        const sx = this.width / oldW;
        const sy = this.height / oldH;
        for (const b of this.boids) { b.x *= sx; b.y *= sy; }
        this.draw();
      }
    }

    spawn() {
      const w = this.width;
      const h = this.height;
      if (w < 2 || h < 2) return;
      const area = w * h;
      const count = this.isHero
        ? Math.round(clamp(area / 5100, 85, 260))
        : Math.round(clamp(area / 2400, 90, 190));
      const small = w < 700;
      this.boids = [];
      for (let i = 0; i < count; i++) {
        let x;
        let y;
        let angle;
        if (this.isHero) {
          const t = Math.random();
          x = w * (0.14 + 0.84 * t);
          const wave = Math.sin(t * Math.PI * 2.15 + 0.5) * (small ? h * 0.075 : h * 0.115);
          const baseY = (small ? 0.29 : 0.34) * h;
          const spread = gauss() * (small ? h * 0.2 : h * 0.3);
          y = clamp(baseY + wave + spread, h * (small ? 0.12 : 0.15), small ? h * 0.42 : h * 0.5);
          const slope = Math.cos(t * Math.PI * 2.15 + 0.5) * 0.7;
          angle = Math.atan2(slope, 1) + gauss() * 0.25;
        } else {
          x = Math.random() * w;
          y = Math.random() * h;
          angle = Math.random() * TAU;
        }
        const speed = rand(0.9, 1.9);
        this.boids.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: this.isHero ? rand(2.1, 4.1) : rand(2.1, 3.8),
          width: this.isHero ? rand(1.05, 1.65) : rand(1.1, 1.55),
          tone: Math.random(),
          alpha: rand(0.72, 0.96),
        });
      }
      if (this.onCount) this.onCount(this.boids.length);
      this.draw();
    }

    attachPointer(target, { onTap } = {}) {
      const updateFromEvent = (event) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        if (x < 0 || y < 0 || x > rect.width || y > rect.height) return false;
        this.pointer.x = x;
        this.pointer.y = y;
        this.pointer.active = true;
        return true;
      };
      const refresh = () => {
        if (!this.running && this.showRing) this.draw();
      };
      target.addEventListener('pointermove', (event) => {
        if (updateFromEvent(event)) refresh();
      }, { passive: true });
      target.addEventListener('pointerdown', (event) => {
        if (event.target instanceof Element && event.target.closest('a, button, input, label')) return;
        if (!updateFromEvent(event)) return;
        if (typeof onTap === 'function') onTap(this.pointer);
        refresh();
      }, { passive: true });
      const clear = () => {
        if (!this.pointer.active) return;
        this.pointer.active = false;
        refresh();
      };
      target.addEventListener('pointerleave', clear);
      target.addEventListener('pointercancel', clear);
      window.addEventListener('pointerup', (event) => {
        if (event.pointerType !== 'mouse') clear();
      }, { passive: true });
    }

    scatter(x = null, y = null, power = 1) {
      if (!this.boids.length) return;
      const cx = x === null ? this.width / 2 : x;
      const cy = y === null ? this.height / 2 : y;
      const radius = Math.max(this.width, this.height) * 0.62;
      for (const b of this.boids) {
        let dx = b.x - cx;
        let dy = b.y - cy;
        let d = Math.hypot(dx, dy);
        if (d < 1) {
          const a = Math.random() * TAU;
          dx = Math.cos(a);
          dy = Math.sin(a);
          d = 1;
        }
        const falloff = Math.max(0.2, 1 - d / radius);
        const boost = this.maxSpeed * 1.3 * falloff * power;
        b.vx = b.vx * 0.2 + (dx / d) * boost;
        b.vy = b.vy * 0.2 + (dy / d) * boost;
      }
      this.draw();
    }

    step(f) {
      const w = this.width;
      const h = this.height;
      const { boids, perception, separationRadius, maxForce, maxSpeed, weights } = this;
      const perception2 = perception * perception;
      const sep2 = separationRadius * separationRadius;
      const small = w < 760;
      const time = this.time;
      const targetX = w * (small ? 0.55 : 0.66) + Math.cos(time * 0.23) * w * (small ? 0.18 : 0.1);
      const targetY = h * (small ? 0.27 : 0.34) + Math.sin(time * 0.31) * h * 0.07;
      const homeX = w * 0.5 + Math.cos(time * 0.21) * w * 0.2;
      const homeY = h * 0.5 + Math.sin(time * 0.27) * h * 0.16;

      for (let i = 0; i < boids.length; i++) {
        const b = boids[i];
        let aliX = 0, aliY = 0, cohX = 0, cohY = 0, sepX = 0, sepY = 0, count = 0;
        for (let j = 0; j < boids.length; j++) {
          if (i === j) continue;
          const o = boids[j];
          const dx = o.x - b.x;
          const dy = o.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > perception2 || d2 === 0) continue;
          count++;
          cohX += dx;
          cohY += dy;
          aliX += o.vx;
          aliY += o.vy;
          if (d2 < sep2) {
            const inv = 1 / d2;
            sepX -= dx * inv;
            sepY -= dy * inv;
          }
        }

        let ax = 0;
        let ay = 0;
        if (count > 0) {
          const sepMag = Math.hypot(sepX, sepY);
          if (sepMag > 0) {
            let sx = (sepX / sepMag) * maxSpeed - b.vx;
            let sy = (sepY / sepMag) * maxSpeed - b.vy;
            const m = Math.hypot(sx, sy);
            if (m > maxForce) { sx = (sx / m) * maxForce; sy = (sy / m) * maxForce; }
            ax += sx * weights.separation;
            ay += sy * weights.separation;
          }
          const aliMag = Math.hypot(aliX, aliY);
          if (aliMag > 0) {
            let sx = (aliX / aliMag) * maxSpeed - b.vx;
            let sy = (aliY / aliMag) * maxSpeed - b.vy;
            const m = Math.hypot(sx, sy);
            if (m > maxForce) { sx = (sx / m) * maxForce; sy = (sy / m) * maxForce; }
            ax += sx * weights.alignment;
            ay += sy * weights.alignment;
          }
          const cohMag = Math.hypot(cohX, cohY);
          if (cohMag > 0) {
            let sx = (cohX / cohMag) * maxSpeed - b.vx;
            let sy = (cohY / cohMag) * maxSpeed - b.vy;
            const m = Math.hypot(sx, sy);
            if (m > maxForce) { sx = (sx / m) * maxForce; sy = (sy / m) * maxForce; }
            ax += sx * weights.cohesion;
            ay += sy * weights.cohesion;
          }
        }

        // A soft, slowly wandering attractor keeps the hero flock in the sky.
        if (this.isHero) {
          const dx = targetX - b.x;
          const dy = targetY - b.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d > 70) {
            const pull = 0.018 * Math.min(1, (d - 70) / 220);
            ax += (dx / d) * pull * maxSpeed;
            ay += (dy / d) * pull * maxSpeed;
          }
          const topLimit = h * (small ? 0.11 : 0.14);
          const bottomLimit = h * (small ? 0.44 : 0.5);
          const sideLimit = small ? 34 : 60;
          if (b.y < topLimit) ay += clamp(1 - b.y / topLimit, 0, 1) * 0.16;
          else if (b.y > bottomLimit) ay -= clamp((b.y - bottomLimit) / (h - bottomLimit), 0, 1) * 0.16;
          if (b.x < sideLimit) ax += clamp(1 - b.x / sideLimit, 0, 1) * 0.16;
          else if (b.x > w - sideLimit) ax -= clamp((w - b.x) / sideLimit, 0, 1) * 0.16;
        } else {
          // A wandering home keeps the demo flock in view; soft walls turn it back.
          const minDim = Math.min(w, h);
          const dxHome = homeX - b.x;
          const dyHome = homeY - b.y;
          const dHome = Math.hypot(dxHome, dyHome) || 1;
          const inner = minDim * 0.14;
          if (dHome > inner) {
            const pull = 0.026 * Math.min(1, (dHome - inner) / (minDim * 0.28));
            ax += (dxHome / dHome) * pull * maxSpeed;
            ay += (dyHome / dHome) * pull * maxSpeed;
          }
          const edge = Math.min(64, w * 0.1);
          const wall = 0.18;
          if (b.x < edge) ax += clamp(1 - b.x / edge, 0, 1) * wall;
          else if (b.x > w - edge) ax -= clamp((w - b.x) / edge, 0, 1) * wall;
          if (b.y < edge) ay += clamp(1 - b.y / edge, 0, 1) * wall;
          else if (b.y > h - edge) ay -= clamp((h - b.y) / edge, 0, 1) * wall;
        }

        // The pointer acts as a passing predator.
        if (this.pointer.active) {
          const dx = b.x - this.pointer.x;
          const dy = b.y - this.pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < this.repelRadius && d > 0.001) {
            const falloff = 1 - d / this.repelRadius;
            b.vx += (dx / d) * falloff * this.repelForce * f;
            b.vy += (dy / d) * falloff * this.repelForce * f;
          }
        }

        b.vx += ax * f;
        b.vy += ay * f;
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > maxSpeed) {
          b.vx = (b.vx / speed) * maxSpeed;
          b.vy = (b.vy / speed) * maxSpeed;
        } else if (speed > 0 && speed < this.minSpeed) {
          b.vx = (b.vx / speed) * this.minSpeed;
          b.vy = (b.vy / speed) * this.minSpeed;
        }
        b.x += b.vx * f;
        b.y += b.vy * f;
        if (b.x < 0) { b.x = 0; b.vx = Math.abs(b.vx) * 0.7; }
        else if (b.x > w) { b.x = w; b.vx = -Math.abs(b.vx) * 0.7; }
        if (b.y < 0) { b.y = 0; b.vy = Math.abs(b.vy) * 0.7; }
        else if (b.y > h) { b.y = h; b.vy = -Math.abs(b.vy) * 0.7; }
      }
      this.time += f / 60;
    }

    draw() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      if (w < 2 || h < 2) return;
      ctx.clearRect(0, 0, w, h);
      const small = w < 760;
      const glowX = w * (small ? 0.58 : 0.73);
      const glowY = h * (small ? 0.34 : 0.55);
      const glowRX = w * (small ? 0.45 : 0.23);
      const glowRY = h * (small ? 0.21 : 0.3);

      for (const b of this.boids) {
        const speed = Math.hypot(b.vx, b.vy) || 1;
        const angle = Math.atan2(b.vy, b.vx);
        const s = b.size;
        let color;
        let alpha = b.alpha;
        if (this.isHero) {
          const gx = (b.x - glowX) / glowRX;
          const gy = (b.y - glowY) / glowRY;
          const inGlow = gx * gx + gy * gy < 0.8;
          color = inGlow ? '#07131b' : '#f7ecd8';
          alpha *= inGlow ? 0.86 : 0.95;
        } else if (b.tone < 0.68) {
          color = '#f4ecd9';
        } else if (b.tone < 0.82) {
          color = '#ffc857';
        } else if (b.tone < 0.93) {
          color = '#ff854f';
        } else {
          color = '#8ad8ba';
        }

        const stretch = clamp(speed / this.maxSpeed, 0.7, 1.25);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(angle);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = b.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-s * 1.9 * stretch, -s * 0.85);
        ctx.quadraticCurveTo(-s * 0.5, -s * 0.22, s * 1.55, 0);
        ctx.quadraticCurveTo(-s * 0.5, s * 0.22, -s * 1.9 * stretch, s * 0.85);
        ctx.stroke();
        ctx.restore();
      }

      if (!this.isHero && this.pointer.active) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 122, 79, 0.42)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.arc(this.pointer.x, this.pointer.y, this.repelRadius, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 122, 79, 0.9)';
        ctx.beginPath();
        ctx.arc(this.pointer.x, this.pointer.y, 2.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    stop() {
      this.running = false;
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }

    loop(now) {
      if (!this.running) return;
      const dt = Math.min(now - this.lastTime, 50);
      this.lastTime = now;
      const f = clamp(dt / 16.667, 0.25, 2.2);
      this.step(f);
      this.draw();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  /* ----------------------------------------------------------------
     Hero flock
     ---------------------------------------------------------------- */
  const hero = document.querySelector('.hero');
  const heroCanvas = document.getElementById('hero-canvas');
  if (hero && heroCanvas) {
    const heroFlock = new Flock(heroCanvas, {
      isHero: true,
      maxSpeed: 2.35,
      minSpeed: 0.85,
      maxForce: 0.052,
      perception: 64,
      separationRadius: 19,
      repelRadius: 132,
      repelForce: 0.42,
    });
    heroFlock.setWeights({ separation: 1.55, alignment: 1.05, cohesion: 0.82 });
    heroFlock.attachPointer(hero, {
      onTap: (pointer) => heroFlock.scatter(pointer.x, pointer.y, 0.7),
    });
    let heroVisible = true;
    const syncHero = () => {
      if (heroVisible && !reduceMotion.matches) {
        heroFlock.start();
      } else {
        heroFlock.stop();
        heroFlock.draw();
      }
    };
    if ('IntersectionObserver' in window) {
      const heroObserver = new IntersectionObserver((entries) => {
        heroVisible = entries[0].isIntersecting;
        syncHero();
      }, { threshold: 0.02 });
      heroObserver.observe(hero);
    }
    if (typeof reduceMotion.addEventListener === 'function') {
      reduceMotion.addEventListener('change', syncHero);
    }
    syncHero();
  }

  /* ----------------------------------------------------------------
     Interactive simulation
     ---------------------------------------------------------------- */
  const simCanvas = document.getElementById('boids-canvas');
  const simStage = document.getElementById('sim-stage');
  if (simCanvas && simStage) {
    const countEl = document.getElementById('boid-count');
    const hintEl = document.getElementById('sim-hint');
    const pauseBtn = document.getElementById('pause-btn');
    const scatterBtn = document.getElementById('scatter-btn');
    const resetBtn = document.getElementById('reset-btn');
    const presetBtns = Array.from(document.querySelectorAll('.preset'));
    const sliders = {
      separation: document.getElementById('rule-separation'),
      alignment: document.getElementById('rule-alignment'),
      cohesion: document.getElementById('rule-cohesion'),
    };
    const outputs = {
      separation: document.getElementById('val-separation'),
      alignment: document.getElementById('val-alignment'),
      cohesion: document.getElementById('val-cohesion'),
    };
    const PRESETS = {
      starling: { separation: 62, alignment: 68, cohesion: 58 },
      school: { separation: 42, alignment: 88, cohesion: 78 },
      drift: { separation: 54, alignment: 22, cohesion: 12 },
    };
    const WEIGHT_SCALE = { separation: 2.25, alignment: 1.45, cohesion: 1.05 };
    let userPaused = false;
    let inView = false;

    const sim = new Flock(simCanvas, {
      isHero: false,
      maxSpeed: 2.45,
      minSpeed: 0.9,
      maxForce: 0.06,
      perception: 58,
      separationRadius: 23,
      repelRadius: 118,
      repelForce: 0.55,
      showRing: true,
      onCount: (count) => {
        if (countEl) countEl.textContent = `${count} boids`;
      },
    });

    const sync = () => {
      if (inView && !userPaused) {
        sim.start();
      } else {
        sim.stop();
        sim.draw();
      }
    };
    const updateSliderUI = (key) => {
      const input = sliders[key];
      const value = Number(input.value);
      outputs[key].textContent = String(value);
      input.style.setProperty('--fill', `${value}%`);
      input.setAttribute('aria-valuetext', `${value} out of 100`);
    };
    const applyWeights = () => {
      sim.setWeights({
        separation: (Number(sliders.separation.value) / 100) * WEIGHT_SCALE.separation,
        alignment: (Number(sliders.alignment.value) / 100) * WEIGHT_SCALE.alignment,
        cohesion: (Number(sliders.cohesion.value) / 100) * WEIGHT_SCALE.cohesion,
      });
    };
    const applyValues = (values) => {
      Object.keys(sliders).forEach((key) => {
        sliders[key].value = values[key];
        updateSliderUI(key);
      });
      applyWeights();
    };
    const setPresetUI = (name) => {
      presetBtns.forEach((btn) => {
        const active = btn.dataset.preset === name;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    };
    const applyPreset = (name) => {
      if (!PRESETS[name]) return;
      applyValues(PRESETS[name]);
      setPresetUI(name);
    };
    const setPaused = (paused) => {
      userPaused = paused;
      if (pauseBtn) {
        pauseBtn.classList.toggle('is-play', paused);
        pauseBtn.setAttribute('aria-pressed', String(paused));
        const label = pauseBtn.querySelector('span');
        if (label) label.textContent = paused ? 'Play' : 'Pause';
      }
      simStage.classList.toggle('is-paused', paused);
      sync();
    };
    const resume = () => {
      if (userPaused) setPaused(false);
    };

    if (hintEl && window.matchMedia('(hover: none)').matches) {
      hintEl.textContent = 'Drag through the flock to scatter it.';
    }
    applyPreset('starling');
    sim.attachPointer(simStage, {
      onTap: (pointer) => {
        sim.scatter(pointer.x, pointer.y, 0.85);
        resume();
      },
    });
    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPreset(btn.dataset.preset);
        resume();
      });
    });
    Object.keys(sliders).forEach((key) => {
      sliders[key].addEventListener('input', () => {
        updateSliderUI(key);
        applyWeights();
        setPresetUI(null);
        resume();
      });
    });
    if (scatterBtn) {
      scatterBtn.addEventListener('click', () => {
        sim.scatter(null, null, 1);
        resume();
        sim.draw();
      });
    }
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => setPaused(!userPaused));
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        sim.pointer.active = false;
        applyPreset('starling');
        sim.spawn();
        resume();
        sim.draw();
      });
    }
    if (reduceMotion.matches) setPaused(true);
    if ('IntersectionObserver' in window) {
      const simObserver = new IntersectionObserver((entries) => {
        inView = entries[0].isIntersecting;
        sync();
      }, { threshold: 0.05 });
      simObserver.observe(simStage);
    } else {
      inView = true;
      sync();
    }
    if (typeof reduceMotion.addEventListener === 'function') {
      reduceMotion.addEventListener('change', () => {
        if (reduceMotion.matches) setPaused(true);
      });
    }
  }
})();
