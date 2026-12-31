/* node tests/planner.test.js — fuel stops, alternative aircraft, and the globe's projection. */
require('../web/js/geo.js'); require('../web/js/aircraft-data.js');
const P = require('../web/js/planner.js'), M = require('../web/js/globe.js'), F = globalThis.FST, geo = F.geo;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const ap = (id, lat, lon, len, size) => ({ id, iata: id, lat, lon, len: len || 3500, type: 'intl', size: size == null ? 2 : size, sched: true });
const DYU = ap('DYU', 38.54, 68.82), JFK = ap('JFK', 40.64, -73.78), SVO = ap('SVO', 55.97, 37.41), LHR = ap('LHR', 51.47, -0.46), KEF = ap('KEF', 63.98, -22.6, 3000), GOH = ap('GOH', 64.19, -51.68, 1800, 1), IST = ap('IST', 41.26, 28.74);
const all = [DYU, JFK, SVO, LHR, KEF, GOH, IST];
const near = (lat, lon, km) => all.map(a => ({ a, d: geo.haversine(lat, lon, a.lat, a.lon) })).filter(x => x.d <= km * 1000);
const a320 = F.getAircraft('a320'), a359 = F.getAircraft('a359'), twin = F.getAircraft('dhc6');
ok(P.maxLeg(a320) > 4000 && P.maxLeg(a320) < 7000 && P.maxLeg(a359) > 11000 && P.maxLeg(twin) > 900 && P.maxLeg(twin) < 1500, `ranges: DHC-6 ${P.maxLeg(twin) | 0}, A320 ${P.maxLeg(a320) | 0}, A350 ${P.maxLeg(a359) | 0} km`);
ok(P.fuelFor(a320, P.maxLeg(a320)) * 1.1 <= a320.fuelMax * 1.001, 'the longest leg keeps a tenth in reserve');
ok(P.stops(DYU, IST, a359, geo, near).length === 0, 'direct when the tank is enough');
{ const s = P.stops(DYU, JFK, a320, geo, near); ok(s && s.length >= 1, 'A320 Dushanbe → New York needs stops: ' + (s && s.map(x => x.id).join(', ')));
  if (s) { const chain = [DYU, ...s, JFK]; ok(chain.slice(1).every((b, i) => geo.haversine(chain[i].lat, chain[i].lon, b.lat, b.lon) / 1000 <= P.maxLeg(a320)), 'every leg is within range'); } }
ok(P.stops(DYU, GOH, twin, geo, near) === null, 'no chain of airports for a Twin Otter to Nuuk with these airports only');
ok(P.direct(F.aircraft, DYU, JFK, 10800).every(s => P.maxLeg(s) >= 10800) && P.direct(F.aircraft, DYU, JFK, 10800).length > 0, 'aircraft that fly it direct are listed');
{ const v = { lat: 38, lon: 69, cx: 400, cy: 200, r: 180 };
  const q = M.project(38, 69, v); ok(Math.abs(q.x - 400) < 1e-6 && Math.abs(q.y - 200) < 1e-6 && q.front, 'globe: the centre is in the middle');
  ok(!M.project(-38, -111, v).front, 'globe: the far side is hidden');
  let worst = 0; for (const [lat, lon] of [[51.5, -0.1], [10, 100], [70, 30], [-10, 45]]) { const p = M.project(lat, lon, v), u = M.unproject(p.x, p.y, v); if (p.front) worst = Math.max(worst, Math.abs(u.lat - lat), Math.abs(u.lon - lon)); }
  ok(worst < 1e-6 && M.unproject(0, 0, v) === null, 'globe: tapping finds the same place again'); }
/* the planner and the flight model agree: cruising, each aircraft gets at least the range the planner relies on */
require('../web/js/physics.js'); geo.build();
for (const spec of F.aircraft) {
  const Ph = F.physics, s = Ph.create(spec, { lat: 38.5, lon: 68.8, hdg: 90, airborne: true, alt: Math.min(spec.ceil * 0.85, 10500), speed: spec.prop ? spec.cruise * 0.8 : 150, fuel: spec.fuelMax * 0.7, payload: spec.seats * 50 });
  Object.assign(s.ap, { on: true, lat: 'HDG', hdg: 90, alt: s.alt, spd: spec.prop ? 72 : Math.min(150, spec.cruise), thrI: 0.6 });
  const env = { wind: [0, 0], turb: 0, gust: 0, shear: 0, surface: 'dry' };
  for (let t = 0; t < 600; t += 0.1) Ph.advance(s, 0.1, env); const f0 = s.fuel, d0 = s.distance; for (let t = 0; t < 600; t += 0.1) Ph.advance(s, 0.1, env);
  const range = spec.fuelMax / ((f0 - s.fuel) / ((s.distance - d0) / 1000));
  ok(range > P.maxLeg(spec) * 1.02, `${spec.id}: flies ${range | 0} km on full tanks, planner allows legs of ${P.maxLeg(spec) | 0} km`);
}
console.log(failed ? failed + ' FAILED' : 'ALL PLANNER TESTS PASSED'); process.exit(failed ? 1 : 0);
