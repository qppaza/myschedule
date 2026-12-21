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

  let width = 0, height = 0, dpr = 1, flakes = [], sprites = [], frame = 0, lastTime = 0, elapsed = 0, resizeTimer = 0, promoteRaf = 0, garlandSeq = 0, busyCount = 0, busyTimer = 0, needsPromote = true;
  const decodedIce = [];
  function preloadIceAssets(version = '89') {
    const theme = themeIsLight() ? 'light' : 'dark';
    for (const corner of ['tl', 'tr', 'br']) {
      const url = `./ice-${corner}-${theme}.png?v=${version}`;
      if (decodedIce.some(img => img.dataset?.src === url)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.dataset.src = url;
      img.src = url;
      if (typeof img.decode === 'function') img.decode().catch(() => {});
      decodedIce.push(img);
    }
  }

  function buildGarlandSvg(cls, w, h, arches, sag, bulbsPerArch = 5) {
    const id = 'wg' + (++garlandSeq);
    const span = w / arches;
    let d = 'M0 2';
    for (let k = 0; k < arches; k++) {
      const cx = +(k * span + span / 2).toFixed(1);
      const ex = +((k + 1) * span).toFixed(1);
      d += ` Q${cx} ${2 + sag} ${ex} 2`;
    }
    const ts = bulbsPerArch === 4 ? [0.18, 0.39, 0.61, 0.82] : [0.16, 0.33, 0.5, 0.67, 0.84];
    let groupA = '', groupB = '', idx = 0;
    for (let k = 0; k < arches; k++) {
      const x0 = k * span;
      for (const t of ts) {
        const x = +(x0 + span * t).toFixed(1);
        const wy = +(2 + 2 * sag * t * (1 - t)).toFixed(1);
        const cy = +(wy + 3.2).toFixed(1);
        const bulb = `<rect class="g-cap" x="${+(x - 0.9).toFixed(1)}" y="${+(wy - 0.2).toFixed(1)}" width="1.8" height="2.3" rx="0.6"/>` +
          `<circle class="g-halo" cx="${x}" cy="${cy}" r="9.5" fill="url(#${id}H)"/>` +
          `<circle class="g-bulb" cx="${x}" cy="${cy}" r="2.35" fill="url(#${id}B)"/>` +
          `<circle class="g-core" cx="${x}" cy="${+(cy - 0.35).toFixed(1)}" r="0.85"/>`;
        if (idx++ % 2 === 0) groupA += bulb; else groupB += bulb;
      }
    }
    return `<svg class="winter-garland-svg ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">` +
      `<defs><radialGradient id="${id}H"><stop offset="0%" stop-color="var(--garland-glow)" stop-opacity="0.78"/><stop offset="46%" stop-color="var(--garland-glow)" stop-opacity="0.24"/><stop offset="100%" stop-color="var(--garland-glow)" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}B" cx="42%" cy="35%" r="65%"><stop offset="0%" stop-color="var(--garland-core)"/><stop offset="56%" stop-color="var(--garland-bulb)"/><stop offset="100%" stop-color="var(--garland-rim)"/></radialGradient></defs>` +
      `<path class="g-wire" d="${d}" fill="none"/><g class="g-a">${groupA}</g><g class="g-b">${groupB}</g></svg>`;
  }

  function mountGarlands() {
    const header = document.querySelector('.shell > header');
    if (header && !header.querySelector('.winter-garland')) {
      const wrap = document.createElement('div');
      wrap.className = 'winter-garland';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.innerHTML = buildGarlandSvg('garland-desktop', 1120, 32, 4, 21, 5) +
        buildGarlandSvg('garland-mobile', 390, 29, 2, 18, 5);
      header.appendChild(wrap);
    }
    const footer = document.querySelector('.shell footer');
    if (footer && !footer.querySelector('.winter-garland-foot')) {
      const wrap = document.createElement('div');
      wrap.className = 'winter-garland-foot';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.innerHTML = buildGarlandSvg('garland-footer', 760, 26, 3, 15, 4);
      footer.prepend(wrap);
    }
  }

  function decorateDialogGarland(dialog) {
    const top = dialog?.querySelector?.('.study-dialog-top');
    if (!top || top.querySelector('.winter-garland-modal')) return;
    const wrap = document.createElement('div');
    wrap.className = 'winter-garland-modal';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = buildGarlandSvg('garland-modal', 480, 26, 2, 14, 4);
    top.appendChild(wrap);
  }

  function themeIsLight() {
    return document.documentElement.dataset.theme === 'light';
  }

  function promoteTopLayer(force = false) {
    if (!supportsPopover) return;
    try {
      if (!enabled || document.hidden) {
        if (canvas.matches(':popover-open')) canvas.hidePopover();
        needsPromote = true;
        return;
      }
      const alreadyOpen = canvas.matches(':popover-open');
      if (alreadyOpen && !force && !needsPromote) return;
      if (alreadyOpen) canvas.hidePopover();
      canvas.showPopover();
      needsPromote = false;
    } catch {}
  }

  function schedulePromote(force = false) {
    if (force) needsPromote = true;
    if (!supportsPopover || !enabled || busyCount > 0 || promoteRaf) return;
    promoteRaf = requestAnimationFrame(() => {
      promoteRaf = 0;
      if (busyCount === 0) promoteTopLayer(false);
    });
  }

  function buildDustSprite(size, light) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const mid = size / 2;
    const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    if (light) {
      grad.addColorStop(0, 'rgba(72,126,184,0.92)');
      grad.addColorStop(0.52, 'rgba(110,160,212,0.54)');
      grad.addColorStop(1, 'rgba(130,178,224,0)');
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
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
      grad.addColorStop(0, 'rgba(255,255,255,0.98)');
      grad.addColorStop(0.32, 'rgba(186,216,244,0.90)');
      grad.addColorStop(0.64, 'rgba(104,154,206,0.58)');
      grad.addColorStop(0.86, 'rgba(116,164,212,0.16)');
      grad.addColorStop(1, 'rgba(116,164,212,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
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
    if (light) {
      g.shadowColor = 'rgba(255,255,255,0.85)';
      g.shadowBlur = 1.5;
    }
    g.lineWidth = Math.max(light ? 1.05 : 0.75, size * (light ? 0.048 : 0.038));
    g.strokeStyle = light ? 'rgba(46,102,162,0.88)' : 'rgba(242,250,255,0.88)';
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
    g.shadowBlur = 0;
    const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.17);
    if (light) {
      core.addColorStop(0, 'rgba(255,255,255,0.96)');
      core.addColorStop(0.55, 'rgba(130,178,226,0.72)');
      core.addColorStop(1, 'rgba(130,178,226,0)');
    } else {
      core.addColorStop(0, 'rgba(255,255,255,0.96)');
      core.addColorStop(0.55, 'rgba(230,244,255,0.38)');
      core.addColorStop(1, 'rgba(230,244,255,0)');
    }
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, size * 0.17, 0, Math.PI * 2);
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
    dpr = width < 700 ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = width < 700 ? 34 : 58;
    if (flakes.length > count) flakes.length = count;
    while (flakes.length < count) flakes.push(makeFlake(true));
  }

  function stopLoop() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    lastTime = 0;
  }

  function setBusy(active) {
    clearTimeout(busyTimer);
    if (active) {
      busyCount++;
      stopLoop();
      busyTimer = setTimeout(() => { busyCount = 0; syncPlayback(); }, 650);
    } else {
      busyCount = Math.max(0, busyCount - 1);
      if (busyCount === 0 && enabled && !document.hidden) {
        if (needsPromote) promoteTopLayer(false);
        if (!frame) {
          lastTime = 0;
          frame = requestAnimationFrame(tick);
        }
      }
    }
  }

  function tick(now) {
    frame = 0;
    if (!enabled || busyCount > 0 || document.hidden || !ctx) return;
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    const breeze = Math.sin(elapsed * 0.24) * 11 + Math.cos(elapsed * 0.11) * 5;
    const lightBoost = themeIsLight() ? 1.32 : 1;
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
      ctx.globalAlpha = Math.min(1, f.alpha * lightBoost * (0.86 + 0.14 * Math.sin(f.phase * 1.4)));
      if (f.spin) {
        f.angle += f.spin * dt;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(sprite, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, (f.x - f.size * 0.5) | 0, (f.y - f.size * 0.5) | 0, f.size, f.size);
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
      button.title = enabled ? 'Выключить новогодний режим' : 'Включить новогодний режим';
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
    if (!document.hidden && busyCount === 0 && !frame) {
      lastTime = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  function setEnabled(next, notify = false) {
    enabled = !!next;
    writeSaved(enabled ? 'on' : 'off');
    syncPlayback();
    if (notify) {
      window.GlassUI?.toast?.(enabled ? 'Новогодний режим включён' : 'Новогодний режим выключен', { duration: 1800 });
    }
  }

  function watchDialogs() {
    if (!supportsPopover || !window.MutationObserver) return;
    const dialogObserver = new MutationObserver(records => {
      if (!enabled) return;
      for (const rec of records) {
        if (rec.target?.open) { schedulePromote(true); return; }
      }
    });
    const observeDialog = node => {
      if (node?.nodeType === 1 && node.tagName === 'DIALOG') {
        decorateDialogGarland(node);
        dialogObserver.observe(node, { attributes: true, attributeFilter: ['open'] });
        if (node.open) schedulePromote(true);
      }
    };
    document.querySelectorAll('body > dialog').forEach(observeDialog);
    const bodyObserver = new MutationObserver(records => {
      for (const rec of records) {
        for (const node of rec.addedNodes) observeDialog(node);
      }
    });
    bodyObserver.observe(document.body, { childList: true });
  }

  function init() {
    mountGarlands();
    const button = document.getElementById('snowToggle');
    button?.addEventListener('click', () => {
      window.AmiaHaptics?.pulse?.();
      setEnabled(!enabled, false);
    });
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => preloadIceAssets(), { timeout: 600 });
    else setTimeout(() => preloadIceAssets(), 180);
    document.addEventListener('schedule-theme-change', () => {
      if (ctx) rebuildSprites();
      if (enabled) preloadIceAssets();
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
      toggle: () => setEnabled(!enabled, false),
      promote: () => schedulePromote(false),
      setBusy,
    });
    syncPlayback();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
