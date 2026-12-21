/* Lightweight 60-120 FPS lens optics shim (v88).
   Removes heavy per-frame SVG feDisplacementMap, path clip-path writes, and
   pointerdown DOM/layout thrash while preserving the crisp CSS Liquid Glass rail lens. */
(() => {
  'use strict';
  const noop = () => {};
  window.AmiaRailOptics = Object.freeze({ begin: noop, move: noop, end: noop });
})();
