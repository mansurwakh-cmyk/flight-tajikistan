/* The airports of the rest of the world, so the server accepts flights to them. Read once at start from OurAirports
   (public domain). Until it is loaded only the built-in airports are known. */
'use strict';
const BASE = 'https://davidmegginson.github.io/ourairports-data/';
const map = new Map();

/* one CSV table to objects; handles quoted fields */
function csv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
function parse(airportsCsv, runwaysCsv) {
  const len = new Map();
  for (const r of csv(runwaysCsv)) if (r.closed !== '1') len.set(r.airport_ident, Math.max(len.get(r.airport_ident) || 0, Math.round((+r.length_ft || 0) * 0.3048)));
  const out = new Map();
  for (const a of csv(airportsCsv)) {
    const lat = parseFloat(a.latitude_deg), lon = parseFloat(a.longitude_deg), l = len.get(a.ident) || 0;
    if (!/airport$/.test(a.type || '') || !isFinite(lat) || !isFinite(lon) || l < 500) continue;
    out.set(a.ident, { id: a.ident, lat, lon, len: l, elev: Math.round((+a.elevation_ft || 0) * 0.3048), type: a.type === 'large_airport' ? 'intl' : 'regional', cc: a.iso_country, global: true });
  }
  return out;
}
async function load(log = console) {
  try {
    const get = async name => { const r = await fetch(BASE + name); if (!r.ok) throw new Error(name + ': ' + r.status); return r.text(); };
    const [a, r] = await Promise.all([get('airports.csv'), get('runways.csv')]);
    for (const [k, v] of parse(a, r)) map.set(k, v);
    log.log('World airports: ' + map.size);
  } catch (e) { log.warn('World airports not loaded (' + e.message + '); only built-in airports are accepted. Trying again in 10 minutes.'); setTimeout(() => load(log), 600000).unref(); }
}
module.exports = { csv, parse, load, get: id => map.get(id) || null };
