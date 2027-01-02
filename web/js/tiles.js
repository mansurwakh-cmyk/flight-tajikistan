/* tiles.js — finer ground (about 150 m) around the aircraft outside Tajikistan, fetched when online from the open
   Terrain Tiles data set and kept on the device, so a place flown over once stays sharp without internet.
   No DOM and no Babylon in the logic: the loader is passed in, so it is tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const Z = 10, N = 1 << Z, SIZE = 256, MAX = 36, FADE = 0.15; // FADE: share of a tile over which it joins the coarse ground
  const URL_ = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + Z + '/';
  const D = Math.PI / 180;
  const tileX = lon => ((((lon + 180) / 360) % 1) + 1) % 1 * N;
  const tileY = lat => (1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2 * N;
  /* Tajikistan has its own surveyed grid and region packs, which stay in charge there */
  const surveyed = (lat, lon) => lat > 35.8 && lat < 42.2 && lon > 64.8 && lon < 76.2;

  /* terrarium picture pixels (RGBA) -> heights in metres; the sea is level */
  function decode(rgba) {
    const H = new Int16Array(SIZE * SIZE);
    for (let i = 0; i < H.length; i++) H[i] = Math.max(0, Math.round(rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768));
    return H;
  }

  /* env: { load(url) -> Promise<Int16Array>, coarse(lat, lon) -> metres or null } */
  function create(env) {
    const tiles = new Map(), pending = new Map(), failed = new Map();
    let stamp = 0;
    const api = { enabled: true, decode };
    const get = (x, y) => tiles.get(x * N + y);

    api.height = function (lat, lon) {
      if (!api.enabled || !tiles.size || lat > 84 || lat < -84 || surveyed(lat, lon)) return null;
      const fx = tileX(lon), fy = tileY(lat), x = Math.floor(fx), y = Math.floor(fy), t = get(x, y);
      if (!t) return null;
      const px = Math.max(0, Math.min(SIZE - 1.001, (fx - x) * SIZE - 0.5)), py = Math.max(0, Math.min(SIZE - 1.001, (fy - y) * SIZE - 0.5));
      const i = px | 0, j = py | 0, ax = px - i, ay = py - j, k = j * SIZE + i, H = t.H;
      const h = (H[k] * (1 - ax) + H[k + 1] * ax) * (1 - ay) + (H[k + SIZE] * (1 - ax) + H[k + SIZE + 1] * ax) * ay;
      /* next to a tile that is not there, fade into the coarse ground instead of making a step */
      let w = 1; const u = fx - x, v = fy - y;
      if (u < FADE && !get((x + N - 1) % N, y)) w = Math.min(w, u / FADE);
      if (u > 1 - FADE && !get((x + 1) % N, y)) w = Math.min(w, (1 - u) / FADE);
      if (v < FADE && !get(x, y - 1)) w = Math.min(w, v / FADE);
      if (v > 1 - FADE && !get(x, y + 1)) w = Math.min(w, (1 - v) / FADE);
      if (w >= 1) return h;
      const c = env.coarse(lat, lon);
      return c == null ? h : c + (h - c) * w;
    };

    function loadOne(x, y, now) {
      const key = x * N + y;
      if (tiles.has(key)) { tiles.get(key).used = ++stamp; return Promise.resolve(false); }
      if (failed.get(key) > now) return Promise.resolve(false);
      if (!pending.has(key)) pending.set(key, env.load(URL_ + x + '/' + y + '.png').then(H => {
        tiles.set(key, { H, used: ++stamp });
        while (tiles.size > MAX) { let old = null; for (const e of tiles) if (!old || e[1].used < old[1].used) old = e; tiles.delete(old[0]); }
        return true;
      }).catch(() => { failed.set(key, now + 60000); return false; }).finally(() => pending.delete(key)));
      return pending.get(key);
    }
    /* the tile under a point and its neighbours; resolves true if something new arrived */
    api.ensure = async function (lat, lon) {
      if (!api.enabled || lat > 84 || lat < -84) return false;
      const x = Math.floor(tileX(lon)), y = Math.floor(tileY(lat)), want = [], now = Date.now();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const tx = (x + dx + N) % N, ty = y + dy;
        const midLon = (tx + 0.5) / N * 360 - 180, midLat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + 0.5) / N))) / D;
        if (ty >= 0 && ty < N && !surveyed(midLat, midLon)) want.push(loadOne(tx, ty, now));
      }
      return (await Promise.all(want)).some(Boolean);
    };
    api.count = () => tiles.size;
    return api;
  }

  /* the browser's loader: the device's cache first, then the internet */
  async function browserLoad(url) {
    let store = null, res = null;
    try { store = await G.caches.open('fst-tiles'); res = await store.match(url); } catch (e) { /* no cache here */ }
    if (!res) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
      try { res = await fetch(url, { signal: stop.signal }); } finally { clearTimeout(timer); }
      if (!res.ok) throw new Error(url + ' ' + res.status);
      if (store) store.put(url, res.clone()).catch(() => {});
    }
    const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const H = decode(g.getImageData(0, 0, SIZE, SIZE).data);
    cv.width = cv.height = 1;
    return H;
  }

  F.tilesCore = { create, decode, tileX, tileY };
  if (typeof document !== 'undefined') F.tiles = create({ load: browserLoad, coarse: (lat, lon) => (F.earth && F.earth.loaded ? F.earth.height(lat, lon) : null) });
  if (typeof module !== 'undefined') module.exports = F.tilesCore;
})(typeof window !== 'undefined' ? window : globalThis);
