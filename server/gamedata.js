/* The game's own tables (aircraft, airports, missions) plus what administrators added or changed. */
'use strict';
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/data.js'); require('../web/js/career.js'); require('../web/js/daily.js');
const F = globalThis.FST;

const world = require('./world-airports.js');
const KINDS = ['aircraft', 'airline', 'airport', 'mission', 'pack'];
const bad = why => { throw Object.assign(new Error(why), { code: 'badData', why }); };
const str = (v, n, what) => { const s = String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim(); if (!s || s.length > n) bad(what); return s; };
const opt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const num = (v, lo, hi, what) => { const x = +v; if (!(x >= lo && x <= hi)) bad(what); return x; };
const names = (v, what) => { const o = typeof v === 'string' ? { en: v } : v || {}; const en = str(o.en || o.tj || o.ru, 80, what); return { tj: opt(o.tj, 80) || en, ru: opt(o.ru, 80) || en, en }; };
const ID = /^[A-Za-z0-9_-]{2,20}$/;
const colour = v => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : bad('colour'));

/* each validator returns a clean copy; unknown fields are dropped */
const VALID = {
  aircraft(d, id) {
    const exists = F.aircraft.some(a => a.id === id), out = {};
    if (!exists) { if (!F.aircraft.some(a => a.id === d.base)) bad('base: an existing aircraft whose model and handling are reused'); out.base = d.base; out.name = str(d.name, 40, 'name'); out.price = num(d.price, 1e4, 2e9, 'price'); }
    if (d.name != null) out.name = str(d.name, 40, 'name');
    if (d.price != null) out.price = num(d.price, 1e4, 2e9, 'price');
    if (d.seats != null) out.seats = Math.round(num(d.seats, 2, 700, 'seats'));
    if (d.range != null) out.range = num(d.range, 100, 20000, 'range');
    if (d.minRwy != null) out.minRwy = num(d.minRwy, 100, 5000, 'minRwy');
    if (d.hidden) out.hidden = true;
    return out;
  },
  airline(d) {
    const out = { name: str(d.name, 30, 'name'), code: str(d.code, 3, 'code').toUpperCase(), cc: str(d.cc || 'TJ', 2, 'country').toUpperCase(), c1: colour(d.c1), c2: colour(d.c2) };
    for (const k of ['shape', 'style', 'tail']) if (d[k]) out[k] = str(d[k], 12, k);
    if (d.hidden) out.hidden = true;
    return out;
  },
  airport(d, id) {
    if (F.geo.airports.some(a => a.id === id)) bad('this airport is built into the game');
    if (!/^[A-TV-Z0-9][A-Z0-9]{2,6}$/.test(id)) bad('id: 3–7 capital letters or digits, not starting with U');
    return { name: names(d.name, 'name'), lat: num(d.lat, 36.5, 41.2, 'lat (Tajikistan)'), lon: num(d.lon, 67, 75.3, 'lon (Tajikistan)'), elev: num(d.elev || 0, 0, 6000, 'elev'), hdg: num(d.hdg, 0, 359, 'runway heading'), len: num(d.len, 300, 5000, 'runway length'), type: ['field', 'real', 'fiction'].includes(d.type) ? d.type : 'field', city: opt(d.city, 40) };
  },
  mission(d) {
    const out = { name: names(d.name, 'name'), desc: d.desc ? names(d.desc, 'desc') : null, from: str(d.from, 7, 'from'), to: str(d.to, 7, 'to'), ac: str(d.ac, 8, 'aircraft'), reward: Math.round(num(d.reward, 0, 5e6, 'reward')), xp: Math.round(num(d.xp, 0, 5000, 'xp')) };
    if (d.climb) out.climb = num(d.climb, 50, 10000, 'climb');
    if (d.endsAt) out.endsAt = num(d.endsAt, 0, 4e12, 'end date');
    return out;
  },
  pack(d) {
    if (!Array.isArray(d.files) || !d.files.length || d.files.length > 40) bad('files');
    return { name: names(d.name, 'name'), description: names(d.description || d.name, 'description'), version: Math.round(num(d.version || 1, 1, 1e6, 'version')),
      files: d.files.map(f => { const url = str(f.url, 300, 'file url'); if (!/^https:\/\/[^\s"']+\.(bin|json|jpg|png)$/.test(url)) bad('file url: https and .bin/.json/.jpg/.png only'); if (!/^[0-9a-f]{64}$/.test(f.sha256 || '')) bad('file sha256'); return { url, sha256: f.sha256, size: Math.round(num(f.size, 1, 5e8, 'file size')), name: str(f.name, 60, 'file name') }; }) };
  }
};

module.exports = function (db) {
  const rows = (kind, all) => db.all('SELECT * FROM catalog WHERE kind = ?' + (all ? '' : ' AND published = 1') + ' ORDER BY id', kind).map(r => ({ id: r.id, data: JSON.parse(r.data), published: !!r.published, updated: r.updated }));
  const aircraft = () => {
    const list = new Map(F.aircraft.map(a => [a.id, a]));
    for (const r of rows('aircraft')) { const base = list.get(r.id) || list.get(r.data.base); if (base) list.set(r.id, Object.assign({}, base, r.data, { id: r.id })); }
    return list;
  };
  function env() {
    const craft = aircraft(), ports = new Map(F.geo.airports.map(a => [a.id, a]));
    for (const r of rows('airport')) ports.set(r.id, Object.assign({ id: r.id }, r.data));
    const missions = [...F.missions, ...rows('mission').filter(r => !r.data.endsAt || r.data.endsAt > Date.now()).map(r => Object.assign({ id: r.id }, r.data))];
    return { aircraft: id => craft.get(id) || null, airport: id => ports.get(id) || world.get(id), missions, stages: F.stages, daily: F.daily, achievements: F.achievements, haversine: F.geo.haversine };
  }
  function put(kind, id, data, published) {
    if (!KINDS.includes(kind) || !ID.test(id)) bad('kind or id');
    const clean = VALID[kind](data || {}, id);
    db.run('INSERT INTO catalog (kind,id,data,published,updated) VALUES (?,?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data = excluded.data, published = excluded.published, updated = excluded.updated', kind, id, JSON.stringify(clean), published ? 1 : 0, Date.now());
    return clean;
  }
  const news = all => db.all('SELECT id, kind, title, body, active, created FROM news' + (all ? '' : ' WHERE active = 1') + ' ORDER BY id DESC LIMIT 50');
  const publicCatalog = () => Object.assign({ news: news(false) }, ...KINDS.map(k => ({ [k]: rows(k).map(r => Object.assign({ id: r.id }, r.data)) })));
  return { KINDS, env, put, rows, news, publicCatalog, remove: (kind, id) => db.run('DELETE FROM catalog WHERE kind = ? AND id = ?', kind, id).changes,
    builtin: () => ({ aircraft: F.aircraft.map(a => ({ id: a.id, name: a.name, price: a.price, seats: a.seats })), airport: F.geo.airports.map(a => ({ id: a.id, name: a.name.en, len: a.len })), mission: F.missions.map(m => ({ id: m.id, name: m.name.en, reward: m.reward })) }) };
};
