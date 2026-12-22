/* Shared motion, transient feedback and draggable glass sheets. */
(() => {
  'use strict';
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const mobile = () => window.matchMedia?.('(max-width: 700px)').matches;
  const jobs = new WeakMap(), viewJobs = new WeakMap(), sheets = new WeakMap(), rails = new Map();
  const now = () => window.performance?.now() ?? Date.now();
  const byId = id => document.getElementById(id);

  // Toggleable tactile haptic feedback (Android navigator.vibrate + iOS Safari Taptic switch fallback).
  const HAPTIC_KEY = 'sched_haptics';
  const readHapticPref = () => { try { return localStorage.getItem(HAPTIC_KEY); } catch { return null; } };
  const writeHapticPref = value => { try { localStorage.setItem(HAPTIC_KEY, value); } catch {} };
  let hapticsEnabled = readHapticPref() !== 'off';
  let lastHapticAt = 0;
  let iosHapticLabel = null;
  const isTouchDevice = () => window.matchMedia?.('(any-pointer: coarse)').matches || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  const HAPTIC_PATTERNS = Object.freeze({
    tick: 6,
    tap: 10,
    toggle: [10, 22, 12],
    success: [10, 32, 16],
    error: [22, 28, 22],
  });
  function fireIosTaptic() {
    if (!document.body || !isTouchDevice()) return false;
    try {
      if (!iosHapticLabel || !iosHapticLabel.isConnected) {
        const label = document.createElement('label');
        label.setAttribute('aria-hidden', 'true');
        label.style.cssText = 'position:fixed;top:-999px;left:-999px;width:1px;height:1px;opacity:.001;pointer-events:none;overflow:hidden';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        input.tabIndex = -1;
        input.setAttribute('aria-hidden', 'true');
        label.appendChild(input);
        label.addEventListener('click', event => event.stopPropagation());
        document.body.appendChild(label);
        iosHapticLabel = label;
      }
      iosHapticLabel.click();
      return true;
    } catch { return false; }
  }
  function triggerHaptic(kind = 'tap', force = false) {
    if (!hapticsEnabled) return false;
    const t = now();
    if (!force) {
      if (kind === 'tick' && t - lastHapticAt < 28) return false;
      if (t - lastHapticAt < 18) return false;
    }
    lastHapticAt = t;
    const pattern = HAPTIC_PATTERNS[kind] ?? HAPTIC_PATTERNS.tap;
    const activeGesture = !navigator.userActivation || navigator.userActivation.hasBeenActive || navigator.userActivation.isActive;
    if (!activeGesture) return false;
    try {
      if (typeof navigator.vibrate === 'function') {
        const ok = navigator.vibrate(pattern);
        if (ok !== false) return true;
      }
    } catch {}
    return fireIosTaptic();
  }
  function syncHapticUI() {
    document.documentElement.dataset.haptics = hapticsEnabled ? 'on' : 'off';
    const button = byId('hapticToggle');
    if (button) {
      button.setAttribute('aria-pressed', String(hapticsEnabled));
      button.title = hapticsEnabled ? 'Выключить виброотклик' : 'Включить виброотклик';
      button.setAttribute('aria-label', hapticsEnabled ? 'Виброотклик включён. Нажмите, чтобы выключить' : 'Виброотклик выключен. Нажмите, чтобы включить');
    }
  }
  function setHapticsEnabled(next, notify = false) {
    hapticsEnabled = !!next;
    writeHapticPref(hapticsEnabled ? 'on' : 'off');
    syncHapticUI();
    if (hapticsEnabled) triggerHaptic('toggle', true);
    if (notify) toast(hapticsEnabled ? 'Виброотклик включён' : 'Виброотклик выключен', { duration: 1700 });
  }
  const hapticsApi = Object.freeze({
    get enabled() { return hapticsEnabled; },
    set: value => setHapticsEnabled(value, false),
    toggle: () => setHapticsEnabled(!hapticsEnabled, true),
    trigger: triggerHaptic,
    tick: () => triggerHaptic('tick'),
    tap: () => triggerHaptic('tap'),
    pulse: () => triggerHaptic('toggle'),
    success: () => triggerHaptic('success'),
    error: () => triggerHaptic('error'),
  });
  window.AmiaHaptics = hapticsApi;
  document.documentElement.dataset.haptics = hapticsEnabled ? 'on' : 'off';
  const historyKey = '__amiaPanelV35', historyOwner = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const panelStack = [], closedPanelTokens = new Set();
  let historySerial = 0, pendingHistoryCleanup = false, historyCleanupTimer = 0;
  let toastElement, toastTimer = 0, toastAnimation, toastDrag = null, toastEpoch = 0;
  const checkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
  const copyIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/><path d="m12.2 14.6 1.7 1.7 3.2-3.4"/></svg>';
  const infoIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11.5v4.5M12 8h.01"/></svg>';
  const errorIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.8M12 16h.01"/></svg>';
  const toastIcons = { success: checkIcon, copy: copyIcon, info: infoIcon, error: errorIcon };
  const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';

  function cleanHistoryState(state) {
    if (!state || typeof state !== 'object') return state;
    const clean = { ...state }; delete clean[historyKey]; return clean;
  }
  // A reload starts with closed panels; remove a stale marker without navigation.
  try { if (history.state?.[historyKey]) history.replaceState(cleanHistoryState(history.state), '', location.href); } catch (_) {}
  function markerFor(record) {
    return { owner: historyOwner, token: record.token, panel: record.panel.id,
      ...(record.kind === 'step' ? { step: record.key } : {}) };
  }
  function pushPanelHistory(record) {
    try {
      const previous = history.state;
      history.pushState({ ...(previous && typeof previous === 'object' ? previous : {}), [historyKey]: markerFor(record) }, '', location.href);
      record.historyOwned = true;
    } catch (_) { record.historyOwned = false; }
  }
  function reuseClosingPanelHistory(record) {
    if (!pendingHistoryCleanup || !historyCleanupTimer) return false;
    clearTimeout(historyCleanupTimer); historyCleanupTimer = 0; pendingHistoryCleanup = false;
    const current = history.state?.[historyKey];
    if (current?.owner !== historyOwner) return false;
    try {
      history.replaceState({ ...history.state, [historyKey]: markerFor(record) }, '', location.href);
      closedPanelTokens.delete(current.token);
      record.historyOwned = true;
      return true;
    } catch (_) { return false; }
  }
  function registerNavigation(record) {
    record.serial = ++historySerial;
    record.token = historyOwner + ':' + record.serial;
    record.historyOwned = false;
    panelStack.push(record);
    // A same-action handoff can reuse a closing marker until traversal starts.
    // Later openings wait for the cleanup popstate before acquiring markers.
    if (!reuseClosingPanelHistory(record) && !pendingHistoryCleanup) pushPanelHistory(record);
    return record.token;
  }
  function panelOpened(panel, { close }) {
    if (!panel) return;
    const existing = panelStack.find(record => record.kind === 'panel' && record.panel === panel);
    if (existing) { existing.close = close; return existing.token; }
    return registerNavigation({ kind: 'panel', panel, close });
  }
  // Virtual child screens share their parent panel, but own one Back entry.
  // Consumers render the previous view in back(); they never traverse history.
  function navigationStep(panel, key, { back } = {}) {
    if (!panel || key == null || typeof back !== 'function') return;
    const parent = panelStack.find(record => record.kind === 'panel' && record.panel === panel);
    if (!parent) return;
    const existing = panelStack.find(record => record.kind === 'step' && record.panel === panel && record.key === key);
    if (existing) { existing.close = back; return existing.token; }
    return registerNavigation({ kind: 'step', panel, key, close: back });
  }
  function removeNavigation(records, fromBack = false) {
    const removed = new Set(records);
    for (let index = panelStack.length - 1; index >= 0; index--) {
      const record = panelStack[index];
      if (!removed.has(record)) continue;
      panelStack.splice(index, 1);
      if (!fromBack && record.historyOwned) closedPanelTokens.add(record.token);
    }
  }
  function navigationStepClosed(panel, key) {
    const index = panelStack.findIndex(record => record.kind === 'step' && record.panel === panel && record.key === key);
    if (index < 0) return;
    // A manual jump to an earlier view removes its later children as well.
    removeNavigation(panelStack.filter((record, position) => position >= index && record.kind === 'step' && record.panel === panel));
    consumeClosedPanelEntry();
  }
  function panelClosed(panel) {
    // A parent close clears its virtual children, including markers underneath
    // another still-open panel. Those markers are consumed when reached.
    removeNavigation(panelStack.filter(record => record.panel === panel));
    consumeClosedPanelEntry();
  }
  function consumeClosedPanelEntry() {
    if (pendingHistoryCleanup) return true;
    const marker = history.state?.[historyKey];
    const staleOwner = marker && marker.owner !== historyOwner;
    if (!staleOwner && (marker?.owner !== historyOwner || !closedPanelTokens.has(marker.token))) return false;
    if (staleOwner) {
      // Older entries can outlive a reload. Strip and skip them when reached.
      try { history.replaceState(cleanHistoryState(history.state), '', location.href); } catch (_) {}
    } else closedPanelTokens.delete(marker.token);
    pendingHistoryCleanup = true;
    historyCleanupTimer = setTimeout(() => {
      historyCleanupTimer = 0;
      if (!pendingHistoryCleanup) return;
      try { history.back(); } catch (_) { pendingHistoryCleanup = false; }
    }, 0);
    return true;
  }
  window.addEventListener('popstate', () => {
    if (pendingHistoryCleanup) {
      clearTimeout(historyCleanupTimer); historyCleanupTimer = 0;
      pendingHistoryCleanup = false;
      if (consumeClosedPanelEntry()) return;
      for (const record of panelStack) if (!record.historyOwned) pushPanelHistory(record);
      return;
    }
    const current = history.state?.[historyKey];
    const owned = current?.owner === historyOwner;
    const targetIndex = owned ? panelStack.findIndex(record => record.token === current.token) : -1;
    const serial = owned ? Number(String(current.token).split(':').at(-1)) : 0;
    const top = panelStack.at(-1);
    if (owned && targetIndex < 0 && (!top || Number.isFinite(serial) && serial > top.serial)) {
      // Forward can revisit a child that already closed. Skip that obsolete
      // marker; do not reopen a view or spend the user's next Back on it.
      closedPanelTokens.add(current.token);
      consumeClosedPanelEntry();
      return;
    }
    const removed = targetIndex >= 0 ? panelStack.slice(targetIndex + 1) :
      panelStack.filter(record => !owned || !Number.isFinite(serial) || record.serial > serial);
    // Detach before callbacks: animations can finalize later, while another
    // Back press must already target the previous screen or underlying panel.
    removeNavigation(removed, true);
    for (const record of removed.reverse()) record.close?.();
    consumeClosedPanelEntry();
  });

  function cancelJob(panel) {
    const job = jobs.get(panel);
    if (!job) return;
    clearTimeout(job.timer);
    if (job.raf) cancelAnimationFrame(job.raf);
    if (job.raf2) cancelAnimationFrame(job.raf2);
    if (job.onEnd) panel.removeEventListener('transitionend', job.onEnd);
    job.animation?.cancel();
    jobs.delete(panel);
  }
  function syncModalOpenState() {
    const group = byId('groupOverlay');
    const open = Boolean(document.querySelector('dialog[open]') || (group && !group.hidden));
    document.querySelector('.ambient')?.classList.toggle('is-modal-paused', open);
  }
  function clearSheetStyle(panel, keepState = false) {
    panel.style.removeProperty('transform');
    panel.style.removeProperty('opacity');
    panel.style.removeProperty('transition');
    panel.removeAttribute('data-sheet-dragging');
    panel.removeAttribute('data-sheet-animating');
    panel.removeAttribute('data-sheet-closing');
    if (!keepState) panel.removeAttribute('data-sheet-state');
  }
  const rest = 'translate3d(0,0,0)';
  const easeOut = 'cubic-bezier(.22,1,.36,1)';
  const easeIn = 'cubic-bezier(.4,0,.6,1)';
  function settleSheet(panel, frames, duration, easing = easeOut, onDone = null) {
    panel.setAttribute('data-sheet-animating', '');
    window.AmiaSnow?.setBusy?.(true);
    const animation = panel.animate(frames, { duration, easing, fill: 'both' });
    const job = { animation };
    jobs.set(panel, job);
    const done = () => {
      if (jobs.get(panel) !== job) return;
      clearSheetStyle(panel, true); jobs.delete(panel); animation.cancel();
      window.AmiaSnow?.setBusy?.(false);
      onDone?.();
    };
    animation.finished?.then(done, done);
  }
  function animateView(element, direction = 0) {
    if (!element || reduced() || typeof element.animate !== 'function') return;
    viewJobs.get(element)?.cancel();
    const dx = direction > 0 ? 14 : direction < 0 ? -14 : 0;
    const dy = direction === 0 ? 6 : 0;
    const animation = element.animate([
      { opacity: direction === 0 ? .28 : 0, transform: `translate3d(${dx}px,${dy}px,0)` },
      { opacity: 1, transform: 'translate3d(0,0,0)' }
    ], { duration: direction === 0 ? 200 : 230, easing: easeOut });
    viewJobs.set(element, animation);
    animation.finished?.then(() => { if (viewJobs.get(element) === animation) viewJobs.delete(element); }, () => {});
  }
  function closePopover(popover, finalize) {
    if (!popover || popover.hidden) { finalize?.(); return; }
    if (reduced() || typeof popover.animate !== 'function') { finalize?.(); return; }
    cancelJob(popover);
    let done = false, job;
    const finish = () => {
      if (done || jobs.get(popover) !== job) return;
      done = true; clearTimeout(job?.timer); jobs.delete(popover);
      finalize?.(); job?.animation?.cancel();
    };
    const animation = popover.animate([
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' },
      { opacity: 0, transform: 'translate3d(0,-5px,0) scale(.975)' }
    ], { duration: 145, easing: easeIn, fill: 'both' });
    job = { animation, timer: setTimeout(finish, 185) };
    jobs.set(popover, job);
    animation.finished?.then(finish, finish);
  }
  function openSheet(panel) {
    if (!panel) return;
    cancelJob(panel); clearSheetStyle(panel);
    syncModalOpenState();
    if (reduced()) {
      panel.dataset.sheetState = 'open';
      window.AmiaSnow?.promote?.();
      return;
    }
    // Commit hidden starting pose & full dialog layout/paint on frame 1 while invisible,
    // then glide both dialog and ::backdrop smoothly on the GPU compositor from frame 2.
    window.AmiaSnow?.setBusy?.(true);
    panel.setAttribute('data-sheet-animating', '');
    panel.dataset.sheetState = 'entering';
    const duration = panel.hasAttribute('data-cab-steady') ? 190 : (mobile() ? 290 : 240);
    const job = { raf: 0, raf2: 0, timer: 0, onEnd: null };
    jobs.set(panel, job);
    const done = () => {
      if (jobs.get(panel) !== job) return;
      clearTimeout(job.timer);
      if (job.onEnd) panel.removeEventListener('transitionend', job.onEnd);
      panel.removeAttribute('data-sheet-animating');
      jobs.delete(panel);
      window.AmiaSnow?.setBusy?.(false);
    };
    job.raf = requestAnimationFrame(() => {
      job.raf = 0;
      if (jobs.get(panel) !== job || !panel.isConnected || panel.hasAttribute('data-sheet-closing')) {
        if (jobs.get(panel) === job) { clearSheetStyle(panel); jobs.delete(panel); window.AmiaSnow?.setBusy?.(false); }
        return;
      }
      // Force one clean initial style flush before opening transition begins.
      void panel.offsetHeight;
      job.raf2 = requestAnimationFrame(() => {
        job.raf2 = 0;
        if (jobs.get(panel) !== job || !panel.isConnected || panel.hasAttribute('data-sheet-closing')) {
          if (jobs.get(panel) === job) { clearSheetStyle(panel); jobs.delete(panel); window.AmiaSnow?.setBusy?.(false); }
          return;
        }
        job.onEnd = event => {
          if (event.target === panel && (event.propertyName === 'transform' || event.propertyName === 'opacity')) done();
        };
        panel.addEventListener('transitionend', job.onEnd);
        panel.dataset.sheetState = 'open';
        job.timer = setTimeout(done, duration + 90);
      });
    });
  }
  function closeSheet(panel, finalize) {
    if (!panel || panel.hasAttribute('data-sheet-closing')) return;
    if (reduced()) {
      cancelJob(panel); clearSheetStyle(panel); finalize(); syncModalOpenState(); return;
    }
    const draggedTransform = panel.style.transform || '';
    const bottomSheet = mobile();
    cancelJob(panel);
    panel.setAttribute('data-sheet-closing', '');
    panel.setAttribute('data-sheet-animating', '');
    window.AmiaSnow?.setBusy?.(true);
    const duration = panel.hasAttribute('data-cab-steady') ? 155 : (bottomSheet ? 210 : 175);
    let done = false, job;
    const finish = () => {
      if (done || jobs.get(panel) !== job) return;
      done = true;
      clearTimeout(job?.timer);
      if (job?.onEnd) panel.removeEventListener('transitionend', job.onEnd);
      jobs.delete(panel); clearSheetStyle(panel);
      finalize();
      syncModalOpenState();
      window.AmiaSnow?.setBusy?.(false);
      job?.animation?.cancel();
    };
    if (draggedTransform && typeof panel.animate === 'function') {
      // Closing right from a user drag gesture: continue smoothly from the current dragged Y offset.
      panel.dataset.sheetState = 'closing';
      const distance = bottomSheet ? Math.min(Math.max(window.innerHeight - panel.getBoundingClientRect().top + 24, 180), window.innerHeight) : 14;
      const animation = panel.animate([
        { opacity: 1, transform: draggedTransform },
        { opacity: 0, transform: `translate3d(0,${distance}px,0)` }
      ], { duration, easing: easeIn, fill: 'both' });
      panel.style.removeProperty('transform');
      job = { animation, timer: setTimeout(finish, duration + 70) };
      jobs.set(panel, job);
      animation.finished?.then(finish, finish);
      return;
    }
    panel.style.removeProperty('transform');
    panel.style.removeProperty('opacity');
    const onEnd = event => {
      if (event.target === panel && (event.propertyName === 'transform' || event.propertyName === 'opacity')) finish();
    };
    job = { onEnd, timer: setTimeout(finish, duration + 70) };
    jobs.set(panel, job);
    panel.addEventListener('transitionend', onEnd);
    panel.dataset.sheetState = 'closing';
  }
  function springBack(panel) {
    panel.removeAttribute('data-sheet-dragging');
    const from = panel.style.transform || rest;
    cancelJob(panel);
    if (reduced() || typeof panel.animate !== 'function') { clearSheetStyle(panel); return; }
    settleSheet(panel, [
      { transform: from },
      { transform: rest }
    ], 260);
  }

  // Some WebViews lose capture when the moving panel changes position. Keep
  // one capture-phase dispatcher for both persistent and short-lived sheets.
  let sheetDrag = null;
  window.addEventListener('pointermove', event => sheetDrag?.move(event), { passive: false, capture: true });
  window.addEventListener('pointerup', event => sheetDrag?.finish(event), { capture: true });
  window.addEventListener('pointercancel', event => sheetDrag?.finish(event, true), { capture: true });
  window.addEventListener('blur', () => sheetDrag?.cancel());
  function touchPoint(event, touch) {
    return {
      pointerId: touch.identifier, pointerType: 'touch', button: 0,
      clientX: touch.clientX, clientY: touch.clientY, preventDefault: () => event.preventDefault()
    };
  }
  if (!window.PointerEvent) {
    window.addEventListener('touchmove', event => {
      const touch = Array.from(event.changedTouches).find(item => item.identifier === sheetDrag?.id);
      if (touch) sheetDrag.move(touchPoint(event, touch));
    }, { passive: false, capture: true });
    for (const type of ['touchend', 'touchcancel']) window.addEventListener(type, event => {
      const touch = Array.from(event.changedTouches).find(item => item.identifier === sheetDrag?.id);
      if (touch) sheetDrag.finish(touchPoint(event, touch), type === 'touchcancel');
    }, { capture: true });
  }
  function mountSheet(panel, { handle, close }) {
    if (!panel || sheets.has(panel)) return sheets.get(panel);
    const grab = typeof handle === 'string' ? panel.querySelector(handle) : handle;
    if (!grab) return;
    grab.setAttribute('data-sheet-grab', '');
    grab.setAttribute('role', 'button'); grab.tabIndex = 0;
    grab.setAttribute('aria-label', 'Закрыть панель. Можно потянуть вниз');
    grab.removeAttribute('aria-hidden');
    panel.classList.add('shared-sheet');
    let drag = null, frame = 0, suppressClickUntil = 0;
    const release = id => { try { if (grab.hasPointerCapture?.(id)) grab.releasePointerCapture(id); } catch (_) {} };
    grab.style.touchAction = 'none';
    // Some legacy decorative handles opt out of hit testing. Once mounted,
    // the whole enlarged grab area must receive the same events as a button.
    grab.style.pointerEvents = 'auto';
    function begin(event) {
      if (event.isPrimary === false || event.pointerType !== 'touch' && event.button !== 0 || panel.hasAttribute('data-sheet-closing')) return;
      sheetDrag?.cancel();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: now(), dy: 0, active: false, move, finish, cancel };
      sheetDrag = drag;
      try { grab.setPointerCapture(event.pointerId); } catch (_) {}
    }
    function setOffset(dy) {
      const offset = dy > 76 ? 76 + (dy - 76) * .84 : dy;
      panel.style.transform = `translate3d(0,${offset}px,0)`;
    }
    function move(event) {
      if (!drag || drag.id !== event.pointerId) return;
      const dy = Math.max(0, event.clientY - drag.y), dx = event.clientX - drag.x;
      if (!drag.active && Math.abs(dx) > dy + 8) { cancel(); return; }
      if (!drag.active && dy < 4) return;
      event.preventDefault();
      if (!drag.active) {
        cancelJob(panel); clearSheetStyle(panel);
        drag.active = true;
        panel.setAttribute('data-sheet-dragging', '');
        window.AmiaSnow?.setBusy?.(true);
      }
      drag.dy = dy;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (drag) setOffset(drag.dy); });
    }
    function endDrag() {
      const ended = drag;
      if (sheetDrag === ended) sheetDrag = null;
      drag = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0; release(ended.id);
      if (ended.active) window.AmiaSnow?.setBusy?.(false);
      return ended;
    }
    function finish(event, cancelled = false) {
      if (!drag || drag.id !== event.pointerId) return;
      const ended = endDrag();
      if (!ended.active) return;
      const dy = cancelled ? ended.dy : Math.max(0, event.clientY - ended.y);
      event.preventDefault(); suppressClickUntil = Date.now() + 450;
      setOffset(dy);
      const velocity = dy / Math.max(1, now() - ended.time);
      const threshold = Math.min(120, Math.max(64, panel.offsetHeight * .2));
      if (!cancelled && (dy >= threshold || dy > 36 && velocity > .55)) { hapticsApi.tap(); close(); }
      else springBack(panel);
    }
    function cancel() {
      if (!drag) return;
      const { active } = endDrag();
      if (active && panel.isConnected && !panel.hasAttribute('data-sheet-closing')) springBack(panel);
    }
    grab.addEventListener('pointerdown', begin);
    if (!window.PointerEvent) {
      grab.addEventListener('touchstart', event => { if (event.touches.length === 1) begin(touchPoint(event, event.touches[0])); }, { passive: true });
    }
    grab.addEventListener('click', event => {
      if (event.detail !== 0 && Date.now() < suppressClickUntil) { event.preventDefault(); event.stopPropagation(); return; }
      close();
    });
    grab.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); close(); }
    });
    const api = { cancel };
    sheets.set(panel, api); return api;
  }

  let railObserverActive = false, railCleanupFrame = 0;
  const railObserver = new MutationObserver(() => {
    if (railCleanupFrame) return;
    railCleanupFrame = requestAnimationFrame(() => {
      railCleanupFrame = 0;
      for (const [container, rail] of rails) if (!container.isConnected) { rail.destroy?.(); rails.delete(container); }
      if (!rails.size && railObserverActive) { railObserver.disconnect(); railObserverActive = false; }
    });
  });
  function syncRailObserver() {
    if (rails.size && !railObserverActive && document.body) {
      railObserver.observe(document.body, { childList: true, subtree: true });
      railObserverActive = true;
    } else if (!rails.size && railObserverActive) {
      railObserver.disconnect();
      railObserverActive = false;
    }
  }
  function mountSegmented(container, { onSelect }) {
    if (!container || rails.has(container) || typeof window.mountDragRail !== 'function') return;
    container.classList.add('glass-segmented');
    const rail = window.mountDragRail(container, {
      thumbSelector: '.glass-choice-thumb', thumbClass: 'glass-choice-thumb',
      commit: button => { hapticsApi.tap(); onSelect(button); }
    });
    rails.set(container, rail);
    syncRailObserver();
    requestAnimationFrame(() => { if (container.isConnected) rail.reflow(); });
    return rail;
  }

  function hideToast({ immediate = false, swipeX = 0, swipeY = 0 } = {}) {
    if (!toastElement || toastElement.hidden) return;
    const element = toastElement, epoch = ++toastEpoch;
    clearTimeout(toastTimer); toastAnimation?.cancel(); toastAnimation = null; toastDrag = null;
    const finish = () => {
      if (epoch !== toastEpoch) return;
      element.hidden = true; element.style.removeProperty('transform'); element.style.removeProperty('opacity');
      toastAnimation?.cancel(); toastAnimation = null;
    };
    if (immediate || reduced() || typeof element.animate !== 'function') { finish(); return; }
    const from = element.style.transform || 'translate(-50%,0) scale(1)';
    toastAnimation = element.animate([
      { opacity: 1, transform: from },
      { opacity: 0, transform: `translate(calc(-50% + ${swipeX}px),${swipeY || 14}px) scale(.96)` }
    ], { duration: 150, easing: 'cubic-bezier(.3,0,.7,.3)', fill: 'both' });
    toastAnimation.finished?.then(finish, () => {});
    setTimeout(finish, 190);
  }
  function ensureToast() {
    if (toastElement) return toastElement;
    const element = document.createElement('div'); element.id = 'glassToast'; element.className = 'glass-toast'; element.hidden = true;
    element.setAttribute('role', 'status'); element.setAttribute('aria-live', 'polite'); element.setAttribute('aria-atomic', 'true');
    element.innerHTML = `<span class="glass-toast-mark">${checkIcon}</span><span class="glass-toast-text"></span><button type="button" class="glass-toast-close" aria-label="Скрыть уведомление">${closeIcon}</button>`;
    element.querySelector('button').addEventListener('click', () => hideToast());
    element.addEventListener('pointerdown', event => {
      if (event.isPrimary === false || event.button !== 0 || event.target.closest('button')) return;
      toastDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: now(), dx: 0, dy: 0 };
      toastAnimation?.cancel(); toastAnimation = null;
      clearTimeout(toastTimer);
      try { element.setPointerCapture(event.pointerId); } catch (_) {}
    });
    element.addEventListener('pointermove', event => {
      if (toastDrag?.id !== event.pointerId) return;
      event.preventDefault(); toastDrag.dx = event.clientX - toastDrag.x; toastDrag.dy = event.clientY - toastDrag.y;
      element.style.transform = `translate(calc(-50% + ${toastDrag.dx}px),${toastDrag.dy}px) scale(1)`;
      element.style.opacity = String(Math.max(.3, 1 - Math.hypot(toastDrag.dx, toastDrag.dy) / 260));
    }, { passive: false });
    function finish(event, cancelled = false) {
      if (toastDrag?.id !== event.pointerId) return;
      const ended = toastDrag; toastDrag = null;
      try { if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId); } catch (_) {}
      const distance = Math.hypot(ended.dx, ended.dy), velocity = distance / Math.max(1, now() - ended.time);
      if (!cancelled && (distance > 60 || distance > 25 && velocity > .6)) {
        hideToast({ swipeX: ended.dx * 2, swipeY: ended.dy * 2 }); return;
      }
      const from = element.style.transform || 'translate(-50%,0) scale(1)';
      element.style.removeProperty('transform'); element.style.removeProperty('opacity');
      if (!reduced() && typeof element.animate === 'function') {
        toastAnimation = element.animate([{ transform: from }, { transform: 'translate(-50%,0) scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,1.2,.3,1)' });
        toastAnimation.finished?.catch(() => {});
      }
      toastTimer = setTimeout(() => hideToast(), 1400);
    }
    element.addEventListener('pointerup', event => finish(event));
    element.addEventListener('pointercancel', event => finish(event, true));
    element.addEventListener('lostpointercapture', event => finish(event, true));
    window.addEventListener('blur', () => { if (toastDrag) finish({ pointerId: toastDrag.id }, true); });
    toastElement = element; return element;
  }
  function inferToastTone(text, explicitTone) {
    if (explicitTone && toastIcons[explicitTone]) return explicitTone;
    const lower = String(text || '').toLowerCase();
    if (/скопир/.test(lower)) return 'copy';
    if (/не удалось|нет интернета|нет подключения|ошибк|уже изменили|доступны старосте|нет занятий|не найден/.test(lower)) return 'error';
    if (/обновляем|выключ|отмен|выйти|пауза/.test(lower)) return 'info';
    return 'success';
  }
  function toast(text, { duration = 2000, tone } = {}) {
    if (!text) return;
    const element = ensureToast(); ++toastEpoch;
    clearTimeout(toastTimer); toastAnimation?.cancel(); toastAnimation = null; toastDrag = null;
    // An ordinary z-index cannot cover a native modal. Keep feedback in its top layer.
    const modals = [...document.querySelectorAll('dialog[open]')];
    const group = byId('groupOverlay');
    const host = modals.at(-1) || (group && !group.hidden ? byId('groupDialog') : document.body);
    const resolvedTone = inferToastTone(text, tone);
    element.dataset.tone = resolvedTone;
    element.querySelector('.glass-toast-mark').innerHTML = toastIcons[resolvedTone] || checkIcon;
    host.append(element); element.querySelector('.glass-toast-text').textContent = text;
    element.hidden = false; element.style.removeProperty('transform'); element.style.removeProperty('opacity');
    if (!reduced() && typeof element.animate === 'function') {
      toastAnimation = element.animate([
        { opacity: 0, transform: 'translate3d(-50%,14px,0) scale(.94)' },
        { opacity: 1, transform: 'translate3d(-50%,0,0) scale(1)' }
      ], { duration: 240, easing: 'cubic-bezier(.22,1.12,.36,1)' });
      toastAnimation.finished?.catch(() => {});
    }
    toastTimer = setTimeout(() => hideToast(), Math.max(900, Math.min(3400, duration)));
  }

  // All ordinary controls use one press/release response; rails keep stable geometry.
  let pressed = null;
  const actionSelector='button,a[href],summary,[role="button"],[role="option"],[role="link"]';
  function actionTarget(target){
    const element=target?.closest?.(actionSelector);
    if(!element||element.closest(':disabled,[aria-disabled="true"],[inert],[data-sheet-grab]'))return null;
    return element;
  }
  const clearPress = () => { pressed?.element.removeAttribute('data-ui-pressed'); pressed?.rail?.classList.remove('is-touching'); pressed = null; };
  const root = document.documentElement;
  document.addEventListener('pointerdown', event => {
    if (event.isPrimary === false || event.button !== 0) return;
    root.dataset.inputMethod = event.pointerType === 'touch' ? 'touch' : 'pointer';
    clearPress(); const element = actionTarget(event.target); if (!element) return;
    const rail = element.closest('.days,.segmented,.glass-segmented,#dateGrid,.cab-date-grid');
    pressed = { element, rail, id: event.pointerId, x: event.clientX, y: event.clientY }; element.setAttribute('data-ui-pressed', 'true'); rail?.classList.add('is-touching');
  }, { capture: true, passive: true });
  document.addEventListener('pointermove', event => {
    if (pressed?.id === event.pointerId && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 9) clearPress();
  }, { capture: true, passive: true });
  for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, clearPress, { capture: true, passive: true });
  document.addEventListener('keydown', event => {
    root.dataset.inputMethod = 'keyboard';
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
      const element = actionTarget(event.target); if (element) { clearPress(); const rail = element.closest('.days,.segmented,.glass-segmented,#dateGrid,.cab-date-grid'); pressed = { element, rail }; element.setAttribute('data-ui-pressed', 'true'); rail?.classList.add('is-touching'); }
    }
  }, true);
  document.addEventListener('keyup', clearPress, true);
  window.addEventListener('blur', clearPress);
  document.addEventListener('close', event => {
    if (toastElement && !toastElement.hidden && event.target.contains?.(toastElement)) document.body.append(toastElement);
    syncModalOpenState();
  }, true);

  function setupGroupSheet() {
    const panel = byId('groupDialog'), overlay = byId('groupOverlay');
    if (!panel || !overlay || typeof window.closeGroups !== 'function') return;
    let overlayAnim = null;
    const originalClose = window.closeGroups;
    window.closeGroups = function(...args) {
      if (overlay.hidden) return originalClose(...args);
      overlayAnim?.cancel();
      if (!reduced() && typeof overlay.animate === 'function') {
        overlayAnim = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: mobile() ? 225 : 165, easing: easeIn, fill: 'both' });
      }
      closeSheet(panel, () => {
        overlayAnim?.cancel(); overlayAnim = null;
        originalClose(...args);
        panelClosed(panel);
        if (args[0] === false) byId('groupBtn')?.focus();
      });
    };
    mountSheet(panel, { handle: '.handle', close: () => window.closeGroups() });
    new MutationObserver(() => {
      if (!overlay.hidden) {
        overlayAnim?.cancel();
        if (!reduced() && typeof overlay.animate === 'function') {
          overlayAnim = overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: easeOut });
        }
        panelOpened(panel, { close: () => window.closeGroups() }); openSheet(panel);
      }
      else panelClosed(panel);
    }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  }

  function setupAcademyLink() {
    const trigger = document.querySelector('[data-academy-link]');
    if (!trigger || typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function') return;
    const dialog = document.createElement('dialog');
    dialog.id = 'academyDialog'; dialog.className = 'academy-dialog';
    dialog.setAttribute('aria-labelledby', 'academyTitle');
    dialog.setAttribute('aria-describedby', 'academyDescription');
    dialog.innerHTML = `<div class="academy-handle"></div><div class="academy-dialog-head"><span class="academy-mark"><img class="logo-dark" src="./icon-192.png?v=7" width="44" height="44" alt=""><img class="logo-light" src="./icon-light.png?v=23" width="44" height="44" alt=""></span><button type="button" class="academy-close" aria-label="Закрыть">${closeIcon}</button></div><h2 id="academyTitle">Сайт академии</h2><p id="academyDescription">Перейти на официальный сайт Академии МВД Республики Беларусь?</p><div class="academy-actions"><button type="button" data-academy-stay>Остаться</button><a href="https://www.amia.by/" target="_blank" rel="noopener noreferrer" data-academy-go aria-label="Перейти на сайт академии — откроется новая вкладка">Перейти <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg></a></div>`;
    document.body.append(dialog);
    let active = false, closing = false, restoreFocus = true, oldOverflow = '';
    function restore() {
      if (!active) return;
      active = false; closing = false;
      document.body.style.overflow = oldOverflow;
      panelClosed(dialog);
      if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
    }
    function close(focus = true) {
      if (!dialog.open || closing) return;
      closing = true; restoreFocus = focus;
      closeSheet(dialog, () => { dialog.close(); });
    }
    mountSheet(dialog, { handle: '.academy-handle', close: () => close() });
    dialog.addEventListener('close', restore);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.querySelector('.academy-close').addEventListener('click', () => close());
    dialog.querySelector('[data-academy-stay]').addEventListener('click', () => close());
    dialog.querySelector('[data-academy-go]').addEventListener('click', () => close(false));
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key !== 'Tab') return;
      const controls = [...dialog.querySelectorAll('button,a[href],[data-sheet-grab]')].filter(element => element.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    trigger.addEventListener('click', event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      if (dialog.open) return;
      restoreFocus = true; closing = false; oldOverflow = document.body.style.overflow;
      dialog.showModal(); active = true; document.body.style.overflow = 'hidden';
      panelOpened(dialog, { close: () => close() }); openSheet(dialog);
      dialog.querySelector('[data-academy-stay]').focus({ preventScroll: true });
    });
  }

  function setupHapticToggle() {
    syncHapticUI();
    byId('hapticToggle')?.addEventListener('click', () => setHapticsEnabled(!hapticsEnabled, true));
  }
  function initialize() { setupHapticToggle(); setupGroupSheet(); setupAcademyLink(); }
  window.GlassUI = { toast, hideToast, openSheet, closeSheet, animateView, closePopover, mountSheet, mountSegmented, actionTarget, panelOpened, panelClosed, navigationStep, navigationStepClosed };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
