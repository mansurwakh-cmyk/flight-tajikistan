/* Minimal stand-in for Babylon.js so UI and game logic can be smoke-tested without network access.
   It draws nothing: 3D rendering is NOT covered by this test. */
(function () {
  function stub() {
    const cache = {};
    return new Proxy(function () {}, {
      get(t, k) { if (k === Symbol.toPrimitive) return () => 1; if (k === Symbol.iterator) return function* () {}; if (k === 'then') return undefined; if (!(k in cache)) cache[k] = stub(); return cache[k]; },
      set(t, k, v) { cache[k] = v; return true; }, apply() { return stub(); }, construct() { return stub(); }
    });
  }
  const base = stub();
  const special = {
    DynamicTexture: function (n, size) { const c = document.createElement('canvas'); c.width = size.width; c.height = size.height; const g = c.getContext('2d'); return { getContext: () => g, update() {}, dispose() {} }; },
    Engine: function () { const e = stub(); e.runRenderLoop = fn => { const loop = () => { fn(); window.__frames = (window.__frames || 0) + 1; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }; return e; }
  };
  window.BABYLON = new Proxy({}, { get: (t, k) => special[k] || base[k] });
})();
