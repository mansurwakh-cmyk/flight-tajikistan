/* node tests/emergency.test.js — failures, the fire brigade's timetable, and landing with one engine out. */
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/physics.js');
const E = require('../web/js/emergency.js'), F = globalThis.FST, geo = F.geo, P = F.physics;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
let n = 0; const seq = list => () => list[n++ % list.length];
ok(E.plan(() => 0.9, 'rare', false) === null && E.plan(() => 0, 'off', false) === null, 'no failure when switched off or not drawn');
n = 0; let p = E.plan(seq([0, 0, 0, 0.5, 0.7]), 'often', false); ok(p && p.type === 'engfire' && p.phase === 'climb' && p.side === 1, 'planned engine fire in the climb');
ok(!E.due(p, { agl: 5000, took: false, onGround: false }) && !E.due(p, { agl: 50, took: true, onGround: false, airTime: 5, dist: 9e5 }) && E.due(p, { agl: 700, took: true, onGround: false, airTime: 60, dist: 9e5 }), 'it happens after take-off, at height');
{ const em = E.start('engfire', -1); ok(em.fire && E.smoke(em) === 1, 'fire burns and smokes'); ok(E.extinguish(em), 'bottle fired'); for (let i = 0; i < 40; i++) E.step(em, 0.1); ok(!em.fire && E.smoke(em) > 0, 'flames out, some smoke remains');
  const g = E.start('smoke', 1); g.rescue = { t: 0 }; for (let i = 0; i < 320; i++) E.step(g, 0.1); ok(!g.fire && E.smoke(g) === 0, 'the fire brigade puts everything out'); }
{ const a = E.truck(0, 0, 1), b = E.truck(0, 12, 1), c = E.truck(0, E.DONE, 1);
  ok(a.right > 200 && Math.abs(b.right) < 40 && b.spraying && !b.moving && c.right > 200 && !c.spraying, 'trucks drive in, spray and drive away');
  ok(E.truck(1, 12, -1).right < 0, 'they come to the burning side'); }
{ const ap = [{ type: 'intl', len: 700, lat: 38.5, lon: 68.8 }, { type: 'intl', len: 3000, lat: 38.7, lon: 68.8 }, { type: 'fiction', len: 3000, lat: 38.5, lon: 68.8 }];
  ok(E.nearest(ap, 38.5, 68.8, F.getAircraft('a320'), geo.haversine) === ap[1], 'nearest airport long enough for the aircraft'); }
/* every aircraft must still be able to climb a little and be landed by the autopilot with one engine out */
geo.build();
const to = geo.airports.find(a => a.id === 'DYU');
for (const id of ['dhc6', 'atr72', 'a320', 'b738', 'a388']) {
  const spec = F.getAircraft(id); if (!spec) continue;
  const end = geo.bestRunway(to, 0, 0), start = geo.offset(to.lat, to.lon, (end.hdg + 180) % 360, 30000);
  const s = P.create(spec, { lat: start.lat, lon: start.lon, hdg: end.hdg, airborne: true, alt: to.elev + 1500, speed: spec.prop ? 70 : 130, fuel: spec.fuelMax * 0.3, payload: 0 });
  E.apply(E.start('engfail', 1), s, spec);
  Object.assign(s.ap, { dest: to, appr: end, lat: 'APPR', on: true, thrI: 0.6, alt: to.elev + 1500, spd: spec.prop ? 65 : 110 });
  const env = { wind: [0, 0], turb: 0, gust: 0, shear: 0, surface: 'dry' };
  let t = 0; while (t < 1500 && !s.crashed && !(s.onGround && s.gs < 1 && t > 60)) { P.advance(s, 0.1, env); t += 0.1; }
  ok(!s.crashed && s.onGround && s.gs < 1 && !!P.runwayAt(s.lat, s.lon), `${id}: autoland with one engine out (${s.crashed || (s.onGround ? 'on ground' : 'still flying')} after ${t.toFixed(0)} s)`);
}
console.log(failed ? failed + ' FAILED' : 'ALL EMERGENCY TESTS PASSED'); process.exit(failed ? 1 : 0);
