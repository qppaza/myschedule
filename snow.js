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
  canvas.hidden = true;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });

  let width = 0, height = 0, dpr = 1, flakes = [], sprites = [], frame = 0, lastTime = 0, resizeTimer = 0;

  function themeIsLight() {
    return document.documentElement.dataset.theme === 'light';
  }

  function buildDotSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2, grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    if (light) {
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.45, 'rgba(122,162,204,0.82)');
      grad.addColorStop(0.75, 'rgba(132,172,212,0.30)');
      grad.addColorStop(1, 'rgba(132,172,212,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.45, 'rgba(224,240,255,0.62)');
      grad.addColorStop(1, 'rgba(218,238,255,0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function buildCrystalSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2, arm = size * 0.42;
    g.translate(mid, mid);
    g.lineCap = 'round';
    g.lineWidth = Math.max(1.2, size * 0.065);
    g.strokeStyle = light ? 'rgba(98,142,188,0.84)' : 'rgba(240,249,255,0.92)';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -arm);
      const b1 = arm * 0.52, twig = arm * 0.24;
      g.moveTo(0, -b1); g.lineTo(-twig, -b1 - twig * 0.8);
      g.moveTo(0, -b1); g.lineTo(twig, -b1 - twig * 0.8);
      g.stroke();
      g.rotate(Math.PI / 3);
    }
    g.fillStyle = light ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.98)';
    g.beginPath();
    g.arc(0, 0, Math.max(1.2, size * 0.08), 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function rebuildSprites() {
    const light = themeIsLight();
    sprites = [
      buildDotSprite(18, light),
      buildDotSprite(28, light),
      buildCrystalSprite(26, light),
      buildCrystalSprite(36, light),
    ];
  }

  function makeFlake(randomY) {
    const layer = Math.random();
    const crystal = layer > 0.72;
    const spriteIndex = crystal ? (layer > 0.88 ? 3 : 2) : (layer > 0.4 ? 1 : 0);
    const size = crystal ? (11 + layer * 10) : (5 + layer * 9);
    return {
      x: Math.random() * (width || 400),
      y: randomY ? Math.random() * (height || 800) : -size - Math.random() * 40,
      size,
      spriteIndex,
      vy: 18 + layer * 34,
      vx: -6 + Math.random() * 12,
      swayAmp: 10 + Math.random() * 18,
      swaySpeed: 0.55 + Math.random() * 0.85,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: crystal ? ((Math.random() - 0.5) * 0.75) : 0,
      alpha: 0.55 + layer * 0.4,
    };
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = width < 700 ? 34 : 54;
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

    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += f.swaySpeed * dt;
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(f.phase) * f.swayAmp) * dt;
      if (f.y > height + f.size) {
        flakes[i] = makeFlake(false);
        continue;
      }
      if (f.x < -f.size) f.x = width + f.size;
      else if (f.x > width + f.size) f.x = -f.size;

      const sprite = sprites[f.spriteIndex];
      ctx.globalAlpha = f.alpha;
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
    if (!ctx) { canvas.hidden = true; stopLoop(); return; }
    if (!enabled) {
      stopLoop();
      canvas.hidden = true;
      ctx.clearRect(0, 0, width, height);
      return;
    }
    canvas.hidden = false;
    if (!sprites.length) rebuildSprites();
    if (!width || !height) resize();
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

  function init() {
    const button = document.getElementById('snowToggle');
    button?.addEventListener('click', () => setEnabled(!enabled, true));
    document.addEventListener('schedule-theme-change', () => {
      if (ctx) { rebuildSprites(); }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else syncPlayback();
    });
    window.addEventListener('pagehide', stopLoop);
    window.addEventListener('pageshow', syncPlayback);
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (enabled) resize(); }, 150);
    }, { passive: true });
    window.AmiaSnow = Object.freeze({
      get enabled() { return enabled; },
      set: value => setEnabled(value, false),
      toggle: () => setEnabled(!enabled, true),
    });
    syncPlayback();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
