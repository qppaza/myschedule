'use strict';
(() => {
  const STORAGE_KEY = 'sched_snow';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const readSaved = () => { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } };
  const writeSaved = value => { try { localStorage.setItem(STORAGE_KEY, value); } catch {} };
  const currentMonth = () => {
    try {
      const month = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Minsk', month: '2-digit' }).format(new Date()));
      return Number.isFinite(month) ? month : new Date().getMonth() + 1;
    } catch { return new Date().getMonth() + 1; }
  };
  const saved = readSaved();
  let enabled = saved === 'on' ? true : saved === 'off' ? false : ([12, 1].includes(currentMonth()) && !reducedMotion?.matches);

  const canvas = document.createElement('canvas');
  canvas.id = 'snowCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  const supportsPopover = typeof canvas.showPopover === 'function';
  if (supportsPopover) canvas.setAttribute('popover', 'manual');
  canvas.hidden = true;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });

  let width = 0, height = 0, dpr = 1, flakes = [], sprites = [], frame = 0, lastTime = 0, elapsed = 0, resizeTimer = 0, promoteRaf = 0;

  function themeIsLight() {
    return document.documentElement.dataset.theme === 'light';
  }

  function promoteTopLayer() {
    if (!supportsPopover) return;
    try {
      if (!enabled || document.hidden) {
        if (canvas.matches(':popover-open')) canvas.hidePopover();
        return;
      }
      if (canvas.matches(':popover-open')) canvas.hidePopover();
      canvas.showPopover();
    } catch {}
  }

  function schedulePromote() {
    if (!supportsPopover || !enabled || promoteRaf) return;
    promoteRaf = requestAnimationFrame(() => {
      promoteRaf = 0;
      promoteTopLayer();
    });
  }

  function buildDustSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2;
    const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    if (light) {
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.55, 'rgba(176,204,232,0.52)');
      grad.addColorStop(1, 'rgba(176,204,232,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.94)');
      grad.addColorStop(0.5, 'rgba(232,244,255,0.42)');
      grad.addColorStop(1, 'rgba(220,238,255,0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function buildBokehSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2;
    if (light) {
      const r = size * 0.28;
      g.save();
      g.shadowColor = 'rgba(72,112,154,0.38)';
      g.shadowBlur = Math.max(2, size * 0.16);
      const grad = g.createRadialGradient(mid - r * 0.18, mid - r * 0.18, r * 0.08, mid, mid, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(0.65, 'rgba(244,249,255,0.92)');
      grad.addColorStop(1, 'rgba(221,235,248,0.82)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(mid, mid, r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    } else {
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.42, 'rgba(236,246,255,0.55)');
      grad.addColorStop(0.75, 'rgba(218,236,252,0.14)');
      grad.addColorStop(1, 'rgba(218,236,252,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    return c;
  }

  function buildCrystalSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2, arm = size * 0.42;
    g.translate(mid, mid);
    g.lineCap = 'round';
    g.lineWidth = Math.max(0.75, size * 0.038);
    g.strokeStyle = light ? 'rgba(96,138,182,0.68)' : 'rgba(242,250,255,0.88)';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -arm);
      const b1 = arm * 0.48, t1 = arm * 0.22;
      const b2 = arm * 0.72, t2 = arm * 0.14;
      g.moveTo(0, -b1); g.lineTo(-t1, -b1 - t1 * 0.75);
      g.moveTo(0, -b1); g.lineTo(t1, -b1 - t1 * 0.75);
      g.moveTo(0, -b2); g.lineTo(-t2, -b2 - t2 * 0.72);
      g.moveTo(0, -b2); g.lineTo(t2, -b2 - t2 * 0.72);
      g.stroke();
      g.rotate(Math.PI / 3);
    }
    const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.16);
    if (light) {
      core.addColorStop(0, 'rgba(255,255,255,0.95)');
      core.addColorStop(0.55, 'rgba(232,243,254,0.65)');
      core.addColorStop(1, 'rgba(232,243,254,0)');
    } else {
      core.addColorStop(0, 'rgba(255,255,255,0.96)');
      core.addColorStop(0.55, 'rgba(230,244,255,0.38)');
      core.addColorStop(1, 'rgba(230,244,255,0)');
    }
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, size * 0.16, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function rebuildSprites() {
    const light = themeIsLight();
    sprites = [
      buildDustSprite(12, light),
      buildBokehSprite(20, light),
      buildBokehSprite(28, light),
      buildCrystalSprite(22, light),
      buildCrystalSprite(30, light),
    ];
  }

  function makeFlake(randomY) {
    const roll = Math.random();
    let spriteIndex, size, vy, alpha, depth, swayAmp, spin;
    if (roll < 0.55) {
      // Far powdery snow dust
      const t = Math.random();
      spriteIndex = 0;
      size = 2.4 + t * 2.0;
      vy = 13 + t * 10;
      alpha = 0.28 + t * 0.24;
      depth = 0.35 + t * 0.25;
      swayAmp = 3 + t * 4;
      spin = 0;
    } else if (roll < 0.89) {
      // Mid soft bokeh snowballs
      const t = Math.random();
      spriteIndex = t > 0.52 ? 2 : 1;
      size = 4.8 + t * 3.4;
      vy = 23 + t * 13;
      alpha = 0.46 + t * 0.30;
      depth = 0.65 + t * 0.27;
      swayAmp = 6 + t * 7;
      spin = 0;
    } else {
      // Rare delicate foreground crystals
      const t = Math.random();
      spriteIndex = t > 0.48 ? 4 : 3;
      size = 8.5 + t * 5.0;
      vy = 28 + t * 14;
      alpha = 0.36 + t * 0.26;
      depth = 0.90 + t * 0.25;
      swayAmp = 8 + t * 8;
      spin = (Math.random() - 0.5) * 0.84;
    }
    return {
      x: Math.random() * (width || 400),
      y: randomY ? Math.random() * (height || 800) : -size - Math.random() * 28,
      size,
      spriteIndex,
      vy,
      swayAmp,
      swaySpeed: 0.48 + Math.random() * 0.72,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin,
      alpha,
      depth,
    };
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = width < 700 ? 44 : 72;
    if (flakes.length > count) flakes.length = count;
    while (flakes.length < count) flakes.push(makeFlake(true));
  }

  function stopLoop() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    lastTime = 0;
  }

  function tick(now) {
    frame = 0;
    if (!enabled || document.hidden || !ctx) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    const breeze = Math.sin(elapsed * 0.24) * 11 + Math.cos(elapsed * 0.11) * 5;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += f.swaySpeed * dt;
      f.y += f.vy * dt;
      f.x += (breeze * f.depth + Math.sin(f.phase) * f.swayAmp) * dt;
      if (f.y > height + f.size + 4) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x < -f.size - 4) f.x = width + f.size + 4;
      else if (f.x > width + f.size + 4) f.x = -f.size - 4;

      const sprite = sprites[f.spriteIndex];
      ctx.globalAlpha = f.alpha * (0.86 + 0.14 * Math.sin(f.phase * 1.4));
      if (f.spin) {
        f.angle += f.spin * dt;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(sprite, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
      }
    }
    ctx.globalAlpha = 1;
    frame = requestAnimationFrame(tick);
  }

  function syncUI() {
    document.documentElement.dataset.winter = enabled ? 'on' : 'off';
    const button = document.getElementById('snowToggle');
    if (button) {
      button.setAttribute('aria-pressed', String(enabled));
      button.title = enabled ? 'Выключить снег и иней' : 'Включить снег и иней';
    }
  }

  function syncPlayback() {
    syncUI();
    if (!ctx) { canvas.hidden = true; stopLoop(); promoteTopLayer(); return; }
    if (!enabled) {
      stopLoop();
      canvas.hidden = true;
      promoteTopLayer();
      ctx.clearRect(0, 0, width, height);
      return;
    }
    canvas.hidden = false;
    if (!sprites.length) rebuildSprites();
    if (!width || !height) resize();
    promoteTopLayer();
    if (!document.hidden && !frame) {
      lastTime = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  function setEnabled(next, notify = false) {
    enabled = !!next;
    writeSaved(enabled ? 'on' : 'off');
    syncPlayback();
    if (notify) {
      window.GlassUI?.toast?.(enabled ? 'Снег и иней включены' : 'Снег и иней выключены', { duration: 1800 });
    }
  }

  function watchDialogs() {
    if (!supportsPopover || !window.MutationObserver) return;
    const observer = new MutationObserver(records => {
      if (!enabled) return;
      for (const rec of records) {
        if (rec.type === 'attributes' && rec.target?.tagName === 'DIALOG' && rec.target.open) {
          schedulePromote();
          return;
        }
        if (rec.type === 'childList') {
          for (const node of rec.addedNodes) {
            if (node.nodeType === 1 && node.tagName === 'DIALOG' && node.open) {
              schedulePromote();
              return;
            }
          }
        }
      }
    });
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['open'], childList: true });
  }

  function init() {
    const button = document.getElementById('snowToggle');
    button?.addEventListener('click', () => setEnabled(!enabled, true));
    document.addEventListener('schedule-theme-change', () => {
      if (ctx) rebuildSprites();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { stopLoop(); promoteTopLayer(); }
      else syncPlayback();
    });
    window.addEventListener('pagehide', stopLoop);
    window.addEventListener('pageshow', syncPlayback);
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (enabled) resize(); }, 150);
    }, { passive: true });
    watchDialogs();
    window.AmiaSnow = Object.freeze({
      get enabled() { return enabled; },
      set: value => setEnabled(value, false),
      toggle: () => setEnabled(!enabled, true),
      promote: promoteTopLayer,
    });
    syncPlayback();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
