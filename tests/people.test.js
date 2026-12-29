// Characters and terminal life: pure logic only, nothing is drawn.
'use strict';
const people = require('../web/js/people.js'), sim = require('../web/js/terminalsim.js');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

/* characters */
const many = Array.from({ length: 200 }, (_, i) => people.describe({ seed: i + 1 }));
ok(new Set(many.map(d => [d.female, d.child, d.skin, d.top, d.legs, d.style, d.luggage].join())).size > 150, 'passengers are not copies of one another');
ok(many.some(d => d.female) && many.some(d => !d.female) && many.some(d => d.child) && many.some(d => d.luggage === 'suitcase'), 'men, women, children and luggage all occur');
ok(JSON.stringify(people.describe({ seed: 5 })) === JSON.stringify(people.describe({ seed: 5 })), 'the same seed gives the same person');
ok(people.describe({ role: 'captain', seed: 3 }).stripes === 4 && people.describe({ role: 'fo', seed: 3 }).stripes === 3, 'captain wears four stripes, first officer three');
for (const action of ['stand', 'walk', 'run', 'sit', 'talk', 'carry', 'work', 'wave']) {
  const poses = [0, 0.4, 1.3, 2.9].map(t => people.pose(action, t, 0.2));
  ok(poses.every(p => [p.hipY, p.lean, p.head, p.nod, ...p.hip, ...p.knee, ...p.arm, ...p.elbow, ...p.out].every(Number.isFinite)), 'pose "' + action + '" has finite joint angles');
}

/* terminal */
const make = () => sim.create({ seed: 11, max: 48, hour: 11, places: [{ id: 'LBD', name: 'Khujand' }, { id: 'TJU', name: 'Kulob' }], airlines: [{ code: 'SZ', name: 'Somon Air', c1: '#1457a8', c2: '#d9a441' }, { code: 'MA', name: 'Mansur Air', c1: '#0f7a5a', c2: '#e8b93c' }] });
const s = make();
const states = new Set(), passed = new Map();
let maxCount = 0, bad = 0, jumps = 0, out = 0, gotBags = 0;
const before = new Map();
for (let i = 0; i < 4 * 900; i++) { // fifteen minutes of airport life
  s.step(0.25);
  maxCount = Math.max(maxCount, s.count());
  for (const a of s.agents) {
    states.add(a.state);
    if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(a.h)) bad++;
    const b = before.get(a.id); if (b && Math.hypot(a.x - b[0], a.z - b[1]) > 0.6) jumps++;
    before.set(a.id, [a.x, a.z]);
    if (!a.fixed && !a.staff && !a.inbound) { let p = passed.get(a.id); if (!p) passed.set(a.id, p = new Set()); p.add(a.state); }
    if (a.state === 'leave') gotBags++;
  }
}
ok(bad === 0, 'every position stays a number');
ok(jumps === 0, 'nobody jumps from place to place');
ok(maxCount > 15 && maxCount <= 48 + 4 * 3, 'the hall is busy but bounded (' + maxCount + ' people)');
for (const st of ['deskQueue', 'desk', 'secQueue', 'screen', 'seated', 'table', 'shop', 'boardQueue', 'out', 'atBelt', 'leave']) ok(states.has(st), 'someone reaches "' + st + '"');
const through = [...passed.values()].filter(p => p.has('desk') && p.has('screen') && p.has('out')).length;
ok(through > 40, 'passengers go from check-in through security onto a flight (' + through + ')');
ok(gotBags > 0, 'arriving passengers collect their bags and leave');
const board = s.board();
ok(board.length >= 2 && board.every(f => /^\d\d:\d\d$/.test(f.time) && f.code && f.to && /^A[12]$/.test(f.gate)), 'the departures board lists flights with time, number, destination and gate');
ok(s.arrivals().length > 0, 'the arrivals board lists flights');
ok(s.agents.length < 100, 'finished people are removed (' + s.agents.length + ' left)');
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exit(failed ? 1 : 0);
