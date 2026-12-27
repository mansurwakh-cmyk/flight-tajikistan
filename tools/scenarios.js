const settle = async (page, sleep, ms) => { await sleep(ms || 2500); };
const launch = (page, o) => page.evaluate(o => { const g = id => FST.geo.airports.find(a => a.id === id); FST.app.launch(Object.assign({ from: g(o.from), to: g(o.to), pax: 100, payload: 9000 }, o, { from: g(o.from), to: g(o.to) })); }, o);
const cam = (page, c) => page.evaluate(c => FST.flight.setCamera(c, true), c);
module.exports = [
  { name: 'menu', async run(p, shot, sleep) { await settle(p, sleep, 4000); await shot('home'); await p.evaluate(() => FST.app.show('aircraft')); await settle(p, sleep, 4000); await shot('aircraft'); } },
  { name: 'runway', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'LBD', ac: 'b738', start: 'runway' }); await settle(p, sleep, 6000); await shot('chase');
    for (const c of ['cockpit', 'wing', 'cabin']) { await cam(p, c); await settle(p, sleep, 4000); await shot(c); } } },
  { name: 'gate', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a320', start: 'gate' }); await settle(p, sleep, 6000); await shot('chase'); await cam(p, 'orbit'); await settle(p, sleep, 4000); await shot('orbit'); } }
];
