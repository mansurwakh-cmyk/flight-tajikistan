/* node tests/approach.test.js — landing help: where the gates stand and what the pilot is told. */
'use strict';
require('../web/js/geo.js');
const A = require('../web/js/approach.js'), geo = globalThis.FST.geo;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const dest = { lat: 38.5433, lon: 68.825, elev: 785, len: 3100 };
const g = A.gates(geo, dest, 90);
ok(g.length === 9 && g.every(q => q.lon < dest.lon), 'landing eastwards, the gates stand to the west');
ok(Math.abs(g[0].y - (785 + 600 * Math.tan(3 * Math.PI / 180))) < 0.01 && g[8].y > g[0].y, 'on a three degree path');
ok(Math.abs(geo.haversine(dest.lat, dest.lon, g[0].lat, g[0].lon) - (1550 - 300 + 600)) < 5, 'measured from the touchdown point');
const on = { x: 3000, h: 3000 * A.SLOPE, across: 0, ias: 70, vref: 68, vs: -3.5, gear: true, flaps: 30 };
const tips = change => A.advice(Object.assign({}, on, change)).join();
ok(tips({}) === 'good', 'on the path');
ok(tips({ h: 60 }) === 'up' && tips({ h: 300 }) === 'down', 'high and low');
ok(tips({ across: 200 }) === 'left' && tips({ across: -200 }) === 'right', 'left and right');
ok(tips({ ias: 95 }) === 'slow' && tips({ ias: 55 }) === 'fast', 'speed');
ok(tips({ gear: false, flaps: 0, h: 20, across: 300 }) === 'gear,up', 'at most two, the most urgent first');
ok(tips({ x: 100, h: 8, vs: -4 }) === 'flare', 'flare over the runway');
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
