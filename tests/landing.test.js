/* node tests/landing.test.js — autopilot take-off, flight and landing for every aircraft, clear and windy */
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/physics.js'); require('../web/js/ops.js');
const F = globalThis.FST, geo = F.geo, O = F.ops, P = F.physics, D = Math.PI / 180;
geo.build();
let failed = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failed++; };
const run = (s, sec, fn, env) => { for (let i = 0; i < sec * 30 && !s.crashed; i++) { if (fn && fn(s) === false) break; P.advance(s, 1 / 30, env); } };
const ap = id => geo.airports.find(a => a.id === id);
for (const [label, env] of [['calm', undefined], ['crosswind + gusts', { wind: [0, 6], gust: 1.5 }]]) {
  for (const sp of F.aircraft) {
    const a = ap('DYU'), dest = sp.minRwy > ap('KQT').len ? ap('LBD') : ap('KQT'), end = geo.bestRunway(a, 0, 0);
    const p = geo.offset(a.lat, a.lon, end.hdg + 180, a.len / 2 - 60);
    const s = P.create(sp, { lat: p.lat, lon: p.lon, hdg: end.hdg, fuel: sp.fuelMax * 0.35, payload: sp.seats * 70 });
    s.parking = false; s.flaps = 1; s.throttle = 1;
    run(s, 120, s => { s.stick.y = s.ias >= P.vRotate(s) && s.theta < 10 * D ? 0.8 : 0; if (!s.onGround) return false; }, env);
    s.stick.y = 0; run(s, 8, null, env); s.gearDown = false; run(s, 15, null, env); s.flaps = 0;
    Object.assign(s.ap, { on: true, lat: 'NAV', dest, appr: null, alt: 3000, spd: sp.prop ? 72 : 130 });
    let td = null; run(s, 4000, s => { const e = s.events.find(e => e.type === 'touchdown'); if (e) td = e; return !(td && s.gs < 1); }, env);
    const sc = td && O.scoreLanding(Object.assign({ bounces: s.bounces }, td));
    ok(td && !s.crashed && td.runway === dest.id && s.gs < 2, `${label}: ${sp.id} → ${dest.id} ${s.crashed || ''} ${td ? (td.runway || 'off runway') + ' ' + td.fpm + ' fpm, ' + sc.grade + ', gs ' + s.gs.toFixed(1) : 'no touchdown'}`);
  }
}
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
