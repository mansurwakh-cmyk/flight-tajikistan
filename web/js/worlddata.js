/* worlddata.js — loads the surveyed data shipped with the app (web/data, built by tools/geodata.js). */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const cache = new Map();
  /* 9 bytes a building: metres east and north of the cell centre, width, depth, angle, height, type */
  function parse(buf) {
    const n = buf.byteLength / 9 | 0, v = new DataView(buf.buffer || buf, buf.byteOffset || 0, buf.byteLength), b = { n, x: new Int16Array(n), z: new Int16Array(n), w: new Uint8Array(n), d: new Uint8Array(n), a: new Uint8Array(n), h: new Uint8Array(n), k: new Uint8Array(n) };
    for (let i = 0; i < n; i++) { const o = i * 9; b.x[i] = v.getInt16(o, true); b.z[i] = v.getInt16(o + 2, true); b.w[i] = v.getUint8(o + 4); b.d[i] = v.getUint8(o + 5); b.a[i] = v.getUint8(o + 6); b.h[i] = v.getUint8(o + 7); b.k[i] = v.getUint8(o + 8); }
    return b;
  }
  /* the website also carries gzip copies of the big files (name + .z): less than half the download */
  const get = async url => {
    if (F.config && F.config.packed && typeof DecompressionStream === 'function') {
      const z = await fetch(url + '.z').catch(() => null);
      if (z && z.ok) { let bytes = new Uint8Array(await z.arrayBuffer()); if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await F.packsCore.gunzip(bytes); return new Response(bytes); }
    }
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r;
  };
  F.fetchData = get;

  F.worlddata = {
    loaded: false,
    ATTRIBUTION: '© OpenStreetMap contributors (ODbL) · Terrain Tiles (AWS / Mapzen: SRTM, GMTED and others) · Weather: Open-Meteo.com (CC BY 4.0)',
    async load() {
      try {
        const dem = get('data/dem.bin').then(r => r.arrayBuffer()).catch(e => e); // both at once
        const w = await (await get('data/world.json')).json();
        const buf = w.dem ? await dem : null; if (buf instanceof Error) throw buf;
        const heights = buf ? new Int16Array(buf) : null;
        geo.build(); geo.applyWorld(w, heights);
        this.loaded = true;
      } catch (e) { console.warn('Surveyed world data not available: ' + e.message); this.loaded = false; }
      return this.loaded;
    },
    /* buildings of one city (shipped with the app) or one cell of a downloaded pack, as parallel arrays */
    city(c) {
      if (c.data) return Promise.resolve(parse(c.data));
      if (!cache.has(c.id)) cache.set(c.id, get('data/buildings/' + c.id + '.bin').then(r => r.arrayBuffer()).then(parse)
        .catch(e => { console.warn(e.message); cache.delete(c.id); return null; }));
      return cache.get(c.id);
    }
  };
})();
