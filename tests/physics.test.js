/* node tests/physics.test.js — takeoff, turn, stall, gear, route and landing checks */
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/physics.js'); require('../web/js/ops.js');
const F = globalThis.FST, geo = F.geo, O = F.ops, P = F.physics, D = Math.PI / 180;
geo.build();
let failed = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failed++; };
const run = (s, sec, fn, env) => { for (let i = 0; i < sec * 30 && !s.crashed; i++) { if (fn && fn(s) === false) break; P.advance(s, 1 / 30, env); } };
const ap = id => geo.airports.find(a => a.id === id);

function takeoff(s) {
  s.parking = false; s.flaps = 1; s.throttle = 1;
  const x0 = s.lat, y0 = s.lon; let roll = null;
  run(s, 90, s => { s.stick.y = s.ias >= P.vRotate(s) && s.theta < 10 * D ? 0.8 : 0; if (!s.onGround) { roll = geo.haversine(x0, y0, s.lat, s.lon); return false; } });
  s.stick.y = 0;
  return roll;
}
function start(acId, from, to, payloadFrac) {
  const a = ap(from), sp = F.getAircraft(acId), end = geo.bestRunway(a, 0, 0);
  const p = geo.offset(a.lat, a.lon, end.hdg + 180, a.len / 2 - 60);
  const s = P.create(sp, { lat: p.lat, lon: p.lon, hdg: end.hdg, fuel: sp.fuelMax * 0.35, payload: sp.seats * 100 * (payloadFrac == null ? 0.7 : payloadFrac) });
  return s;
}

/* takeoff, climb, turn, level */
for (const id of F.aircraft.map(a => a.id)) {
  const s = start(id, 'DYU'), roll = takeoff(s);
  ok(roll !== null && roll < ap('DYU').len && !s.crashed, `${id} takeoff roll ${roll && roll | 0} m, lift-off ${(s.ias * 1.944) | 0} kt ${s.crashed || ''}`);
  run(s, 10); s.gearDown = false; const a0 = s.alt; run(s, 30);
  ok(s.alt > a0 + 100 && !s.crashed, `${id} climbs ${(s.alt - a0) | 0} m in 30 s, IAS ${(s.ias * 1.944) | 0} kt`);
  s.flaps = 0; const h0 = s.psi; s.stick.x = 0.7; run(s, 2.5); s.stick.x = 0; const bank = s.phi / D; run(s, 20);
  const turned = ((s.psi - h0) / D + 360) % 360;
  ok(bank > 10 && turned > 15 && turned < 270 && !s.crashed, `${id} banks ${bank | 0}° and turns right ${turned | 0}°`);
}

/* low-altitude full-deflection turn then hands off must not dive into the ground */
{ const s = start('dhc6', 'DYU'); takeoff(s); run(s, 6); s.stick.x = 1; run(s, 4); s.stick.x = 0; run(s, 40);
  ok(!s.crashed && Math.abs(s.phi) < 35 * D && s.agl > 30, `hands-off recovery after hard turn: bank ${(s.phi / D) | 0}°, agl ${s.agl | 0} m ${s.crashed || ''}`); }

/* stall with idle thrust and full aft stick */
{ const s = P.create(F.getAircraft('b738'), { lat: 38, lon: 68.8, airborne: true, alt: 5000, speed: 110, hdg: 180 });
  s.throttle = 0; let stalled = false; run(s, 60, s => { s.stick.y = 1; if (s.stall) stalled = true; }); ok(stalled, 'stall warning triggers at idle + full aft stick');
  s.stick.y = -0.5; s.throttle = 1; run(s, 6); s.stick.y = 0; run(s, 25); ok(!s.stall && !s.crashed, `recovers from stall (IAS ${(s.ias * 1.944) | 0} kt)`); }

/* gear-up touchdown is a crash */
{ const a = ap('KQT'), s = P.create(F.getAircraft('a320'), { lat: a.lat, lon: a.lon, hdg: a.hdg, airborne: true, alt: a.elev + 40, speed: 75 });
  s.throttle = 0; run(s, 40); ok(!!s.crashed, 'gear-up landing detected: ' + s.crashed); }

/* complete route: manual takeoff, autopilot NAV + approach + landing */
function route(acId, from, to, cruise) {
  const s = start(acId, from, to), sp = s.spec; takeoff(s); run(s, 8); s.gearDown = false; run(s, 15); s.flaps = 0;
  const b = ap(to); Object.assign(s.ap, { on: true, lat: 'NAV', dest: b, appr: null, alt: cruise, spd: sp.prop ? 72 : 130 });
  let td = null; run(s, 3600, s => { const e = s.events.find(e => e.type === 'touchdown'); if (e) td = e; return !(td && s.gs < 1); });
  const c = geo.rwyCoords(b, s.lat, s.lon);
  ok(td && !s.crashed && td.runway === to && s.gs < 1, `${acId} ${from}->${to}: ${s.crashed ? 'CRASH ' + s.crashed : td ? td.fpm + ' fpm on ' + td.runway : 'no touchdown'}; stop along ${c.along | 0} across ${c.across | 0}, ${(s.time / 60) | 0} min, mode ${s.ap.lat} alt ${s.alt | 0}`);
}
route('b738', 'DYU', 'KQT', 3000);
route('a320', 'DYU', 'LBD', 6500);
route('dhc6', 'DYU', 'LZVA', 2600);
route('dhc6', 'DYU', 'LZNO', 3000);
route('b738', 'KQT', 'TJU', 3500);
route('b738', 'LBD', 'TAS', 3000);
/* ---------- phase 2 ---------- */
{ // parking brake holds; engines off give no thrust; start sequence
  const a = ap('DYU'), s = P.create(F.getAircraft('b738'), { lat: a.lat, lon: a.lon, hdg: a.hdg, cold: true });
  s.throttle = 1; s.parking = false; run(s, 10); ok(s.gs < 0.1 && s.engine === 0, 'cold engines give no thrust');
  s.throttle = 0; P.setEngines(s, true); run(s, 16); ok(s.engState === 'running' && Math.abs(s.engine - P.IDLE) < 0.02, 'engine start sequence reaches idle');
  s.parking = true; s.throttle = 0.3; run(s, 10); ok(s.gs < 0.1, 'parking brake holds');
  P.setEngines(s, false); run(s, 15); ok(s.engine === 0, 'engine shutdown'); }
{ // wheel brakes and runway surface
  const stop = surface => { const a = ap('DYU'), p = geo.offset(a.lat, a.lon, a.hdg + 180, 1400), s = P.create(F.getAircraft('a320'), { lat: p.lat, lon: p.lon, hdg: a.hdg });
    s.parking = false; s.vel = [Math.sin(s.psi) * 60, 0, Math.cos(s.psi) * 60]; const d0 = s.distance; s.brakeAxis = 1; run(s, 120, s => s.gs > 0.3 || s.time < 1, { surface }); return s.distance - d0; };
  const dry = stop('dry'), wet = stop('wet'), snow = stop('snow'); ok(dry < wet && wet < snow, `braking distance dry ${dry | 0} < wet ${wet | 0} < snow ${snow | 0} m`); }
{ // handling differs between aircraft
  const roll = id => { const s = P.create(F.getAircraft(id), { lat: 38, lon: 68.8, airborne: true, alt: 4000, speed: id === 'dhc6' ? 70 : 140 }); s.stick.x = 1; run(s, 1); return s.phi / D; };
  const a = roll('dhc6'), b = roll('a320'), c = roll('a388'); ok(a > b && b > c, `roll after 1 s: Twin Otter ${a.toFixed(0)}° > A320 ${b.toFixed(0)}° > A380 ${c.toFixed(0)}°`); }
{ // rudder yaws; wind shear and gusts
  const s = P.create(F.getAircraft('b738'), { lat: 38, lon: 68.8, airborne: true, alt: 4000, speed: 140, hdg: 0 }); s.rudder = 1; run(s, 4); ok(s.psi / D > 3 && s.psi / D < 90, `right rudder yaws right ${(s.psi / D).toFixed(1)}°`);
  const a = ap('DYU'), q = geo.offset(a.lat, a.lon, a.hdg + 180, 4000), t = P.create(F.getAircraft('b738'), { lat: q.lat, lon: q.lon, airborne: true, alt: a.elev + 200, speed: 80, hdg: a.hdg });
  let seen = false; t.throttle = 0.6; run(t, 12, t => { if (P.warnings(t).includes('windshear')) seen = true; }, { shear: 1, wind: [3, 0], gust: 4 }); ok(seen, 'wind shear is detected close to the ground'); }
{ // crosswind autoland still lands on the runway and is scored
  const s = start('b738', 'DYU'), env = { wind: [0, 8], gust: 1.5 }; takeoff(s); run(s, 8, null, env); s.gearDown = false; run(s, 15, null, env); s.flaps = 0;
  Object.assign(s.ap, { on: true, lat: 'NAV', dest: ap('KQT'), appr: null, alt: 3000, spd: 130 });
  let td = null; run(s, 3600, s => { const e = s.events.find(e => e.type === 'touchdown'); if (e) td = e; return !(td && s.gs < 1); }, env);
  const sc = td && O.scoreLanding(Object.assign({ bounces: s.bounces }, td));
  ok(td && !s.crashed && td.runway === 'KQT' && sc.score > 40, `crosswind autoland: ${s.crashed || (td && td.runway)} ${td ? td.fpm + ' fpm, xwind ' + td.xwind.toFixed(1) + ' m/s, crab ' + td.crab.toFixed(1) + '°, score ' + sc.score + ' ' + sc.grade : ''}`);
  const bad = O.scoreLanding({ runway: 'KQT', fromThreshold: 1500, offset: 18, fpm: 850, crab: 9, xwind: 2, g: 2.4, bank: 8, ias: 90, vref: 70, bounces: 2 });
  ok(sc && sc.score > bad.score && ['D', 'F'].includes(bad.grade), 'bad landing scores lower: ' + bad.score + ' ' + bad.grade); }
{ // gate start: pushback then taxi ends on the taxiway facing the departure threshold
  const a = ap('DYU'), sp = F.getAircraft('b738'), gate = O.gateFor(a, sp, 1), pose = O.parkedPose(a, gate), s = P.create(sp, Object.assign({ cold: true }, pose));
  ok(P.pavedAt(s.lat, s.lon) && O.phaseOf(s) === 'parked', 'starts parked on the apron');
  O.startPushback(s, a, gate, a.hdg); for (let i = 0; i < 30 * 30 && s.push; i++) { O.stepPushback(s, 1 / 30); P.advance(s, 1 / 30); }
  const c = geo.rwyCoords(a, s.lat, s.lon), rel = ((s.psi / D - a.hdg) + 360) % 360;
  ok(!s.push && Math.abs(c.across - 142) < 2 && Math.abs(rel - 180) < 3, `pushback ends on taxiway (x ${c.across | 0}, heading offset ${rel | 0}°)`);
  P.setEngines(s, true); run(s, 16); s.parking = false; const route = O.taxiRoute(a, gate, a.hdg); let wp = 1;
  run(s, 600, s => { const d = geo.haversine(s.lat, s.lon, route[wp][0], route[wp][1]); if (d < 14) wp++; if (wp >= route.length) return false;
    const err = Math.atan2(Math.sin(geo.bearing(s.lat, s.lon, route[wp][0], route[wp][1]) * D - s.psi), Math.cos(geo.bearing(s.lat, s.lon, route[wp][0], route[wp][1]) * D - s.psi));
    s.rudder = Math.max(-1, Math.min(1, err * 3)); const want = Math.abs(err) > 0.3 || d < 60 ? 4 : 10; s.throttle = s.gs < want ? 0.22 : 0; s.brakeAxis = s.gs > want + 1 ? 0.4 : 0; });
  ok(wp >= route.length && P.runwayAt(s.lat, s.lon) === a, 'taxi route reaches the runway (waypoint ' + wp + '/' + route.length + ')'); }
{ // services: arrive, work, leave; fuel delivered fully
  const sv = O.createServices(); let fuel = 0; O.request(sv, 'fuel'); O.request(sv, 'bridge');
  for (let i = 0; i < 60 * 60; i++) O.stepServices(sv, 1 / 60, (k, f) => { if (k === 'fuel') fuel += f; });
  ok(Math.abs(fuel - 1) < 1e-6 && sv.fuel.state === 'idle' && sv.bridge.state === 'ready' && !O.servicesClear(sv), 'fuel truck completes and leaves, jet bridge stays');
  O.request(sv, 'bridge'); for (let i = 0; i < 600; i++) O.stepServices(sv, 1 / 30); ok(O.servicesClear(sv), 'jet bridge retracts'); }
{ // version 3.00 bug: the surveyed map's lakes have an outline but no water level, and every number became NaN over them
  const enc = pts => { const out = []; let a = 0, b = 0; for (const q of pts) { const x = Math.round(q[0] * 1e5), y = Math.round(q[1] * 1e5); out.push(x - a, y - b); a = x; b = y; } return out; };
  geo.applyWorld({ rivers: [], roads: [], land: [], regions: [], districts: [], places: [], cities: [], airports: [], border: [], water: [{ r: [enc([[38.0, 68.7], [38.0, 68.9], [38.2, 68.9], [38.2, 68.7]])] }] });
  const finite = s => Number.isFinite(s.lat + s.lon + s.alt + s.psi + s.ias + s.agl + s.fuel + s.engine + s.vel[0] + s.vel[1] + s.vel[2]);
  const s = P.create(F.getAircraft('dhc6'), { lat: 37.95, lon: 68.8, hdg: 0, airborne: true, alt: 2000, speed: 70 });
  let over = false, sound = true;
  run(s, 200, s => { over = over || !!geo.waterAt(s.lat, s.lon); sound = sound && finite(s); });
  ok(over && sound && finite(s) && !s.faults, 'flying over a surveyed reservoir keeps every number finite');
  const low = P.create(F.getAircraft('dhc6'), { lat: 38.1, lon: 68.8, hdg: 0, airborne: true, alt: geo.height(38.1, 68.8) + 30, speed: 50 });
  low.stick.y = -0.6; run(low, 60);
  ok(low.crashed === 'water' && finite(low), 'descending onto surveyed water is a water landing, not a broken game');
  const t = P.create(F.getAircraft('dhc6'), { lat: 37.6, lon: 68.8, hdg: 0, airborne: true, alt: 2000, speed: 70 });
  run(t, 2); t.rudder = NaN; t.stick.x = NaN; run(t, 2);
  ok(finite(t) && t.rudder === 0, 'a broken control input is ignored');
  run(t, 1, null, { wind: [NaN, 0] });
  ok(finite(t) && t.faults > 0 && t.events.some(e => e.type === 'fault'), 'a broken calculation keeps the last good state and is noted');
  const alt = t.alt; run(t, 5); ok(finite(t) && t.alt !== alt, 'and the flight carries on'); }
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exitCode = failed ? 1 : 0;
