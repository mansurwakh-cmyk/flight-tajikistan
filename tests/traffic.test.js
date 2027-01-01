/* Computer traffic flies sensible paths; ATC instructions and traffic information. */
'use strict';
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/data.js'); require('../web/js/airlines.js'); require('../web/js/atc.js'); require('../web/js/traffic.js');
const F = globalThis.FST, geo = F.geo;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dyu = geo.airports.find(a => a.id === 'DYU');
const tr = F.traffic.create({ geo, airports: () => geo.airports, aircraft: F.aircraft, airlines: F.airlines, rnd });
const own = { lat: dyu.lat, lon: dyu.lon, alt: dyu.elev + 1000 };
const seen = {}; let most = 0, under = 0, runway = 0, speedBad = 0;
for (let i = 0; i < 12000; i++) {
  tr.step(0.25, own, 'high'); most = Math.max(most, tr.list.length);
  for (const p of tr.list) {
    const s = seen[p.id] || (seen[p.id] = { kind: p.kind, first: p.alt, port: p.port, spec: p.spec, minAlt: 1e9, maxAlt: -1e9 });
    s.last = p.alt; s.minAlt = Math.min(s.minAlt, p.alt); s.maxAlt = Math.max(s.maxAlt, p.alt);
    if (p.kind === 'cruise' && p.alt < geo.height(p.lat, p.lon) + 500) under++;
    if (p.port && p.spec.minRwy > p.port.len) runway++;
    if (p.speed < 0 || p.speed > 300) speedBad++;
  }
}
const all = Object.values(seen), of = k => all.filter(s => s.kind === k);
ok(most <= 9 && most >= 4, 'up to nine aircraft at the high setting (' + most + ')');
ok(of('departure').length && of('arrival').length && of('cruise').length, 'departures, arrivals and overflights');
ok(of('departure').some(s => s.maxAlt > s.port.elev + 300), 'departures climb away');
ok(of('arrival').some(s => s.first > s.port.elev + 300 && Math.abs(s.last - s.port.elev - 3) < 1), 'arrivals descend and land');
ok(all.every(s => s.port == null || s.minAlt >= s.port.elev), 'nothing goes below the runway');
ok(!under && !runway && !speedBad, 'cruising traffic clears the terrain, runways fit, speeds are sane');
for (let i = 0; i < 10; i++) tr.step(0.25, own, 'off'); ok(!tr.list.length, 'traffic can be switched off');

const up = F.atc.altitude(1000, 9000, 900, 500), down = F.atc.altitude(9000, 9000, 60, 500);
ok(up.how === 'climb' && down.how === 'descend' && down.feet < up.feet, 'altitude instructions: climb after take-off, descend near the destination');
const t = F.atc.traffic({ lat: 38.5, lon: 68.8, hdg: 0 }, [{ lat: 38.5, lon: 68.9, alt: 3000 }], geo);
ok(t.clock === 3 && t.nm === 5 && t.feet === 9800, 'traffic information: 3 o\'clock, 5 miles (' + JSON.stringify(t) + ')');
ok(F.atc.traffic({ lat: 38.5, lon: 68.8, hdg: 0 }, [], geo) === null, 'no traffic, no information');
ok(!F.atc.frequencies(dyu).real && /\(sim\)/.test(F.atc.freqText(dyu)), 'made-up frequencies are marked');
ok(F.atc.freqText({ freqs: { TWR: 118.5 } }) === 'TWR 118.500', 'database frequencies are shown as they are');
ok(Object.values(F.atcText).every(x => x.tj && x.ru && x.en), 'every ATC phrase in three languages');
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
