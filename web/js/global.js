/* global.js — the whole Earth (version 5.00): terrain blocks, coasts, airports, cities and countries shipped
   with the app (built by tools/world.py), and generated neighbourhoods for cities outside Tajikistan.
   No DOM, no Babylon. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const geo = F.geo || require('./geo.js');
  const D = Math.PI / 180, SEA = -32768;
  const wrap = lon => ((lon % 360) + 540) % 360 - 180;
  const E = F.earth = { loaded: false, index: null, airports: [], cities: [], countries: {}, borders: [] };

  /* ---------- loading ---------- */
  let base = 'data/global/', fetcher = null;
  const blocks = new Map(), pending = new Map(), has = new Set(), extra = new Set();
  const grid = new Map(), key = (i, j) => i * 1000 + j;
  let stamp = 0;

  const getRaw = async path => { if (fetcher) return fetcher(path); const r = await (F.fetchData && path.endsWith('.json') ? F.fetchData(base + path) : fetch(base + path)); if (!r.ok) throw new Error(path + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
  const getJSON = async path => JSON.parse(new TextDecoder().decode(await getRaw(path)));

  /* o: { base, fetch(path) -> Uint8Array, gunzip(bytes) } — the options are for tests */
  E.load = async function (o) {
    o = o || {};
    base = o.base || base; fetcher = o.fetch || null; E.gunzip = o.gunzip || (F.packsCore && F.packsCore.gunzip);
    const [index, airports, p, borders] = await Promise.all(['index.json', 'airports.json', 'places.json'].map(getJSON).concat(getJSON('borders.json').catch(() => [])));
    E.index = index;
    has.clear(); for (const k of E.index.blocks) has.add(k);
    E.setAirports(airports);
    E.countries = p.countries;
    E.cities = p.cities.map((c, i) => ({ id: 'c' + i, en: c[0], ru: c[1], cc: c[2], lat: c[3], lon: c[4], pop: c[5], capital: !!c[6] }));
    E.borders = borders;
    cityGrid.clear(); for (const c of E.cities) cellAdd(cityGrid, c);
    E.loaded = true;
    return true;
  };

  /* ---------- terrain blocks ---------- */
  const blockKey = (lat, lon) => { const n = E.index.block; return Math.floor((wrap(lon) + 180) / n) % (360 / n) + '_' + Math.min(180 / n - 1, Math.max(0, Math.floor((lat + 90) / n))); };
  function decodeBlock(id, raw) {
    const I = E.index, [bx, by] = id.split('_').map(Number), n = Math.round(I.block / I.step) + 1, nc = Math.round(I.block / I.cstep) + 1;
    const len = raw[0] | raw[1] << 8 | raw[2] << 16 | raw[3] << 24;
    const vec = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + len)));
    const H = new Int16Array(raw.slice(4 + len, 4 + len + n * n * 2).buffer);
    for (let j = 0; j < n; j++) for (let i = 1, k = j * n + 1; i < n; i++, k++) H[k] += H[k - 1]; // row deltas (16-bit, wrapping)
    const lat0 = by * I.block - 90, lon0 = bx * I.block - 180;
    const b = { id, lat0, lon0, n, nc, H, rgb: raw.slice(4 + len + n * n * 2, 4 + len + n * n * 2 + nc * nc * 3), used: ++stamp, vec: {} };
    /* integer deltas of 0.001 degrees -> { pts: [[lat, lon]], box: [latMin, latMax, lonMin, lonMax] } */
    for (const kind in vec) b.vec[kind] = vec[kind].map(a => {
      const pts = []; let x = 0, y = 0, s = 90, t = -90, u = 360, v = -360;
      for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; const la = lat0 + y / 1000, lo = lon0 + x / 1000; pts.push([la, lo]); if (la < s) s = la; if (la > t) t = la; if (lo < u) u = lo; if (lo > v) v = lo; }
      return { pts, box: [s, t, u, v] };
    });
    return b;
  }
  E.decodeBlock = decodeBlock;
  E.hasBlock = id => has.has(id);
  /* a downloaded continent pack offers the same block at full detail */
  E.blockSource = null;
  function loadBlock(id) {
    if (blocks.has(id) || !has.has(id)) return Promise.resolve(false);
    if (!pending.has(id)) pending.set(id, (async () => {
      try {
        let bytes = E.blockSource ? await E.blockSource(id) : null;
        if (!bytes) bytes = await getRaw('t/' + id + '.bin');
        const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? await E.gunzip(bytes) : bytes;
        blocks.set(id, decodeBlock(id, raw));
        trim();
        return true;
      } catch (e) { console.warn('Terrain block ' + id + ': ' + e.message); return false; } finally { pending.delete(id); }
    })());
    return pending.get(id);
  }
  function trim() {
    const max = 10;
    if (blocks.size <= max) return;
    const old = [...blocks.values()].filter(b => !extra.has(b.id)).sort((a, b) => a.used - b.used);
    for (let i = 0; i < old.length && blocks.size > max; i++) blocks.delete(old[i].id);
  }
  E.drop = () => { blocks.clear(); };
  const around = (lat, lon, km) => {
    const out = new Set(), dLat = km / 111, dLon = km / (111 * Math.max(0.1, Math.cos(lat * D)));
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) out.add(blockKey(Math.max(-89.9, Math.min(89.9, lat + a * dLat)), lon + b * Math.min(dLon, E.index.block - 1)));
    return [...out].filter(id => has.has(id));
  };
  /* load everything within km of a point; resolves true if something new arrived */
  E.ensure = async function (lat, lon, km) {
    if (!E.loaded) return false;
    const ids = around(lat, lon, km || 250);
    extra.clear(); for (const id of ids) { extra.add(id); const b = blocks.get(id); if (b) b.used = ++stamp; }
    const res = await Promise.all(ids.map(loadBlock));
    return res.some(Boolean);
  };
  E.ready = (lat, lon, km) => !E.loaded || around(lat, lon, km || 250).every(id => blocks.has(id));

  let last = null;
  function blockAt(lat, lon) {
    const id = blockKey(lat, lon);
    if (last && last.id === id && blocks.get(id) === last) return last;
    const b = blocks.get(id); if (b) last = b;
    return b || (has.has(id) ? undefined : null); // undefined: not loaded yet, null: open ocean
  }
  /* metres; 0 at sea; null if the block is not in memory */
  E.height = function (lat, lon) {
    if (!E.loaded) return null;
    const b = blockAt(lat, lon); if (b === undefined) return null; if (b === null) return 0;
    const n = b.n, s = E.index.step, x = Math.max(0, Math.min(n - 1.001, (wrap(lon) - b.lon0) / s)), y = Math.max(0, Math.min(n - 1.001, (lat - b.lat0) / s));
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * n + i, H = b.H, q = E.index.quant;
    const v = k => (H[k] === SEA ? 0 : H[k] * q);
    return (v(k) * (1 - fx) + v(k + 1) * fx) * (1 - fy) + (v(k + n) * (1 - fx) + v(k + n + 1) * fx) * fy;
  };
  function inRing(lat, lon, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[0] > lat) !== (b[0] > lat) && lon < (b[1] - a[1]) * (lat - a[0]) / (b[0] - a[0]) + a[1]) c = !c; } return c; }
  const inAny = (list, lat, lon) => !!list && list.some(f => lat >= f.box[0] && lat <= f.box[1] && lon >= f.box[2] && lon <= f.box[3] && inRing(lat, lon, f.pts));
  /* sea or lake, from the coast polygons */
  E.water = function (lat, lon) {
    if (!E.loaded) return false;
    const b = blockAt(lat, lon); if (b === null) return true; if (!b) return false;
    lon = wrap(lon);
    if (!inAny(b.vec.land, lat, lon) || inAny(b.vec.land_hole, lat, lon)) return true;
    return inAny(b.vec.lake, lat, lon) && !inAny(b.vec.lake_hole, lat, lon);
  };
  E.isIce = (lat, lon) => { const b = E.loaded && blockAt(lat, lon); return !!b && inAny(b.vec.ice, lat, wrap(lon)); };
  E.isUrban = (lat, lon) => { const b = E.loaded && blockAt(lat, lon); return !!b && inAny(b.vec.urban, lat, wrap(lon)); };
  /* ground colour from the satellite picture, or null */
  E.color = function (lat, lon) {
    const b = E.loaded && blockAt(lat, lon); if (!b) return null;
    const n = b.nc, s = E.index.cstep, x = Math.max(0, Math.min(n - 1.001, (wrap(lon) - b.lon0) / s)), y = Math.max(0, Math.min(n - 1.001, (lat - b.lat0) / s));
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, c = b.rgb, a = (j * n + i) * 3, d = a + n * 3, out = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = (c[a + k] * (1 - fx) + c[a + 3 + k] * fx) * (1 - fy) + (c[d + k] * (1 - fx) + c[d + 3 + k] * fx) * fy;
    return out;
  };
  /* coast, lake, river, city and ice outlines touching a box (longitudes of the box may run past 180) */
  E.vectors = function (lat0, lat1, lon0, lon1) {
    const out = { land: [], land_hole: [], lake: [], lake_hole: [], river: [], urban: [], urban_hole: [], ice: [], ice_hole: [], sea: false, missing: false };
    if (!E.loaded) return out;
    const n = E.index.block;
    for (let la = Math.floor((lat0 + 90) / n); la <= Math.floor((lat1 + 90) / n); la++) for (let lo = Math.floor((lon0 + 180) / n); lo <= Math.floor((lon1 + 180) / n); lo++) {
      if (la < 0 || la >= 180 / n) continue;
      const m = 360 / n, id = ((lo % m) + m) % m + '_' + la, b = blocks.get(id), shift = (lo - ((lo % m) + m) % m) * n;
      if (!b) { if (has.has(id)) out.missing = true; else out.sea = true; continue; }
      for (const kind in b.vec) {
        const list = out[kind]; if (!list) continue;
        for (const f of b.vec[kind]) if (!(f.box[1] < lat0 || f.box[0] > lat1 || f.box[3] + shift < lon0 || f.box[2] + shift > lon1))
          list.push(shift ? { pts: f.pts.map(p => [p[0], p[1] + shift]), box: [f.box[0], f.box[1], f.box[2] + shift, f.box[3] + shift] } : f);
      }
    }
    return out;
  };

  /* before a flight: the ground at both ends, and the highest point along the great circle between them */
  E.prepare = async function (a, b) {
    if (!E.loaded) return null;
    const d = geo.haversine(a.lat, a.lon, b.lat, b.lon), n = Math.max(1, Math.min(400, Math.round(d / 25000)));
    let top = 0;
    for (let i = 0; i <= n; i++) {
      const p = geo.along(a.lat, a.lon, b.lat, b.lon, i / n);
      await loadBlock(blockKey(p.lat, p.lon));
      top = Math.max(top, geo.height(p.lat, p.lon));
    }
    await E.ensure(b.lat, b.lon, 150); await E.ensure(a.lat, a.lon, 350); // the departure last: it must stay in memory
    E.pinned = [a, b];
    E.activate(a.lat, a.lon);
    return top;
  };

  /* ---------- airports ---------- */
  const apGrid = new Map(), cityGrid = new Map(), byId = new Map(), byIcao = new Map();
  function cellAdd(map, o) { const k = key(Math.floor(o.lat), Math.floor(wrap(o.lon))); let l = map.get(k); if (!l) map.set(k, l = []); l.push(o); }
  function inCells(map, lat, lon, km, fn) {
    const dLat = Math.ceil(km / 111), dLon = Math.min(180, Math.ceil(km / (111 * Math.max(0.05, Math.cos(lat * D)))));
    for (let i = Math.floor(lat) - dLat; i <= Math.floor(lat) + dLat; i++) for (let j = Math.floor(wrap(lon)) - dLon; j <= Math.floor(wrap(lon)) + dLon; j++) {
      const l = map.get(key(i, Math.floor(wrap(j + 0.5)))); if (l) for (const o of l) { const d = geo.haversine(lat, lon, o.lat, o.lon); if (d <= km * 1000) fn(o, d); }
    }
  }
  /* a row of airports.json -> the airport format of the game */
  function toAirport(a) {
    const [ident, icao, iata, name, city, cc, , , elev, size, sched, rws, freqs] = a;
    const rw = rws.map(r => ({ a: [r[0], r[1]], b: [r[2], r[3]], lat: (r[0] + r[2]) / 2, lon: wrap(r[1] + wrap(r[3] - r[1]) / 2), hdg: geo.bearing(r[0], r[1], r[2], r[3]), len: r[4], width: Math.max(18, Math.min(75, r[5])), paved: !!r[6], lit: !!r[7] }));
    const main = rw[0];
    let hdg = main.hdg;
    /* the terminals stand to the right of the main runway: pick the direction with fewer runways there */
    const side = rw.slice(1).reduce((s, r) => { const e = wrap(r.lon - main.lon) * geo.MLON * Math.cos(main.lat * D), n = (r.lat - main.lat) * geo.MLAT, x = e * Math.cos(hdg * D) - n * Math.sin(hdg * D); return s + (x > 80 && x < 900 ? 1 : x < -80 && x > -900 ? -1 : 0); }, 0);
    if (side > 0) hdg = (hdg + 180) % 360;
    const type = size === 2 && main.paved && main.len >= 2000 ? 'intl' : main.paved && size > 0 ? 'regional' : 'field';
    const label = { tj: name, ru: name, en: name };
    return { id: ident, icao, iata: iata || '—', lat: main.lat, lon: main.lon, elev: elev == null ? 0 : elev, noElev: elev == null, hdg: Math.round(hdg * 10) / 10, len: main.len, width: main.width,
      type, size, sched: !!sched, cc, city, name: label, freqs, extra: rw.slice(1), global: true };
  }
  E.setAirports = function (rows) {
    E.airports = rows.map(toAirport);
    apGrid.clear(); byId.clear(); byIcao.clear();
    const builtin = new Map(geo.airports.filter(a => a.icao && a.icao !== '—' && a.icao !== 'LZ').map(a => [a.icao, a]));
    E.airports = E.airports.map(a => {
      const own = builtin.get(a.icao);
      if (!own) return a;
      /* an airport the game already has keeps its id and names; its figures come from the database */
      if (own.type === 'intl') Object.assign(own, { lat: a.lat, lon: a.lon, hdg: a.hdg, len: a.len, width: a.width, elev: a.noElev ? own.elev : a.elev, extra: a.extra, _p: null, _ends: null });
      Object.assign(own, { freqs: a.freqs, cc: a.cc, size: a.size, sched: a.sched });
      return own;
    });
    for (const a of geo.airports) if (a.type !== 'fiction' && !E.airports.includes(a)) E.airports.push(a); // Tajik airfields the database does not list
    for (const a of E.airports) if (a.extra) for (const r of a.extra) Object.assign(r, { id: a.id, elev: a.elev });
    geo.refreshPads();
    for (const a of E.airports) { cellAdd(apGrid, a); byId.set(a.id, a); if (a.icao && a.icao !== '—') byIcao.set(a.icao, a); }
  };
  E.airport = id => byId.get(id) || byIcao.get(id) || null;
  E.airportsNear = (lat, lon, km) => { const out = []; inCells(apGrid, lat, lon, km, (a, d) => out.push({ a, d })); return out.sort((x, y) => x.d - y.d); };
  E.citiesNear = (lat, lon, km) => { const out = []; inCells(cityGrid, lat, lon, km, (c, d) => out.push({ c, d })); return out.sort((x, y) => x.d - y.d); };
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  E.countryName = (cc, lang) => { const c = E.countries[cc]; return c ? (lang === 'en' ? c[0] : c[1]) : cc || ''; };
  /* airports, cities and countries by name or code */
  E.search = function (q, lang, max) {
    const s = fold(q).trim(); if (s.length < 2) return [];
    const out = [], score = (text, bonus) => { const t = fold(text), i = t.indexOf(s); return i < 0 ? -1 : (t === s ? 100 : i === 0 ? 50 : 10) + bonus; };
    const add = (kind, o, v) => { if (v >= 0) out.push({ kind, o, v }); };
    for (const a of E.airports) add('airport', a, Math.max(score(a.iata, 20), score(a.icao, 15), score(a.name[lang] || a.name.en, a.size || 0), score(a.name.en, a.size || 0), score(a.city, 5 + (a.size || 0))));
    for (const c of E.cities) add('city', c, Math.max(score(c.en, Math.min(9, c.pop / 1e6)), score(c.ru, Math.min(9, c.pop / 1e6))));
    for (const cc in E.countries) { const c = E.countries[cc]; add('country', { cc, en: c[0], ru: c[1], lat: c[2], lon: c[3] }, Math.max(score(c[0], 8), score(c[1], 8))); }
    return out.sort((a, b) => b.v - a.v).slice(0, max || 20);
  };

  /* keep in geo.airports the built-in ones and those of the surroundings (physics and drawing look there) */
  E.pinned = [];
  E.activate = function (lat, lon) {
    if (!E.loaded) return false;
    const want = new Set(E.airportsNear(lat, lon, 90).slice(0, 40).map(x => x.a));
    for (const a of E.pinned) if (a) want.add(E.airport(a.id) || a);
    let changed = false;
    for (let i = geo.airports.length - 1; i >= 0; i--) { const a = geo.airports[i]; if (a.global && !want.has(a)) { geo.removeAirport(a.id); changed = true; } }
    for (const a of want) if (a.global && !geo.airports.includes(a)) {
      if (a.noElev) { const h = E.height(a.lat, a.lon); if (h != null) { a.elev = Math.round(h); a.noElev = false; for (const r of a.extra || []) r.elev = a.elev; } }
      geo.addAirport(a); changed = true;
    }
    return changed;
  };

  /* ---------- generated neighbourhoods ----------
     Outside Tajikistan no surveyed buildings are shipped: streets of houses are generated where the satellite
     outlines show built-up land, in the manner of the region. They are not real buildings. */
  const REGION = {
    europe: { tall: 0.02, towers: 1, mid: 0.55, h: [9, 20], house: [6, 10] },
    america: { tall: 0.12, towers: 4, mid: 0.2, h: [30, 120], house: [4, 8] },
    gulf: { tall: 0.14, towers: 5, mid: 0.25, h: [40, 180], house: [6, 9] },
    eastasia: { tall: 0.14, towers: 4, mid: 0.45, h: [25, 110], house: [6, 10] },
    southasia: { tall: 0.03, towers: 1.5, mid: 0.4, h: [8, 25], house: [4, 8] },
    africa: { tall: 0.02, towers: 1.5, mid: 0.25, h: [7, 18], house: [3, 6] },
    oceania: { tall: 0.06, towers: 3, mid: 0.15, h: [20, 90], house: [4, 7] },
    arctic: { tall: 0, towers: 0, mid: 0.15, h: [7, 14], house: [5, 8] },
    central: { tall: 0.03, towers: 1.5, mid: 0.45, h: [12, 28], house: [4, 8] }
  };
  E.regionOf = function (lat, lon) {
    if (lat > 62 || lat < -55) return 'arctic';
    if (lon < -30) return 'america';
    if (lat > 12 && lat < 34 && lon > 34 && lon < 60) return 'gulf';
    if (lat < -8 && lon > 110) return 'oceania';
    if (lon > 100 && lat > -10) return 'eastasia';
    if (lon > 65 && lon <= 100 && lat < 34) return 'southasia';
    if (lat < 37 && lon > -20 && lon < 52) return 'africa';
    if (lat > 36 && lon > -12 && lon < 45) return 'europe';
    return 'central';
  };
  /* one city cell in the 9-byte format of the surveyed buildings */
  E.neighbourhood = function (city) {
    const style = REGION[E.regionOf(city.lat, city.lon)], cos = Math.cos(city.lat * D);
    const radius = Math.max(350, Math.min(5200, Math.sqrt(Math.max(1000, city.pop)) * 3.2)), step = radius > 2500 ? 74 : 58;
    const rec = [], seed = Math.round(city.lat * 1000) * 31 + Math.round(city.lon * 1000);
    const rnd = (a, b) => geo.hash(seed + a, b);
    for (let gx = -Math.floor(radius / step); gx <= radius / step; gx++) for (let gz = -Math.floor(radius / step); gz <= radius / step; gz++) {
      const x = gx * step + (rnd(gx, gz * 3 + 1) - 0.5) * 16, z = gz * step + (rnd(gx * 5 + 2, gz) - 0.5) * 16, r = Math.hypot(x, z) / radius;
      if (r > 1 || (gx % 6 === 0) || (gz % 5 === 0)) continue; // streets
      const lat = city.lat + z / geo.MLAT, lon = city.lon + x / (geo.MLON * cos);
      if (E.loaded && (E.water(lat, lon) || (r > 0.4 && !E.isUrban(lat, lon) && rnd(gx + 9, gz + 9) > 0.3))) continue;
      if (rnd(gx + 3, gz + 7) < 0.12 + r * 0.35) continue; // gardens and squares
      if (geo.airports.some(a => Math.abs(a.lat - lat) < 0.04 && Math.abs(wrap(a.lon - lon)) < 0.06 && (c => Math.abs(c.along) < a.len / 2 + 250 && Math.abs(c.across) < 520)(geo.rwyCoords(a, lat, lon)))) continue;
      const big = city.pop > 700000, pick = rnd(gx * 7, gz * 11);
      let w = 10 + rnd(gx, gz) * 10, d = 8 + rnd(gz, gx) * 8, h, kind;
      if (big && r < 0.22 && pick < style.tall * style.towers) { h = style.h[0] + rnd(gx + 1, gz + 1) * (style.h[1] - style.h[0]); w = 22 + rnd(gx, 3) * 18; d = 20 + rnd(3, gz) * 16; kind = 2; }
      else if (pick < style.mid * (1.2 - r)) { h = style.h[0] * (0.8 + rnd(gx + 2, gz) * 0.8); h = Math.min(h, 36); w = 18 + rnd(gx, 5) * 26; d = 12 + rnd(5, gz) * 10; kind = 1; }
      else if (r > 0.6 && pick > 0.93) { h = 6 + rnd(gx, 8) * 4; w = 30 + rnd(8, gz) * 40; d = 20 + rnd(gx, gz + 8) * 20; kind = 3; }
      else if (pick > 0.985) { h = 14; w = 22; d = 30; kind = 5; }
      else { h = style.house[0] + rnd(gx + 4, gz + 4) * (style.house[1] - style.house[0]); kind = 0; }
      rec.push([Math.round(x), Math.round(z), Math.min(255, w | 0), Math.min(255, d | 0), Math.round(rnd(1, Math.floor(gx / 6) + Math.floor(gz / 5) * 40) * 40) & 255, Math.min(255, Math.round(h)), kind]);
    }
    const data = new Uint8Array(rec.length * 9), v = new DataView(data.buffer);
    rec.forEach((r, i) => { const o = i * 9; v.setInt16(o, r[0], true); v.setInt16(o + 2, r[1], true); for (let j = 2; j < 7; j++) data[o + 2 + j] = r[j]; });
    return { id: 'g' + city.id, lat: city.lat, lon: city.lon, km: radius / 1000, count: rec.length, data, generated: true };
  };

  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
