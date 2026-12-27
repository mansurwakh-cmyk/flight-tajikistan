const settle = async (page, sleep, ms) => { await sleep(ms || 2500); };
const launch = (page, o) => page.evaluate(o => { const g = id => FST.geo.airports.find(a => a.id === id); FST.app.launch(Object.assign({ pax: 100, payload: 9000 }, o, { from: g(o.from), to: g(o.to) })); }, o);
const cam = (page, c) => page.evaluate(c => FST.flight.setCamera(c, true), c);
const room = async (p, sleep, ac, view, airline) => { await p.evaluate(([ac, view, airline]) => { if (!FST.showroom.active || ac) FST.app.show('aircraft', { ac, airline }); if (view) FST.showroom.view(view); }, [ac, view, airline]); await sleep(5000); };
module.exports = [
  { name: 'menu', async run(p, shot, sleep) { await settle(p, sleep, 9000); await shot('home');
    for (let i = 1; i < 5; i++) { await p.evaluate(i => FST.menuScene.jump(i), i); await settle(p, sleep, 4000); await shot('shot' + i); } } },
  { name: 'showroom', async run(p, shot, sleep) {
    await room(p, sleep, 'b738', 'orbit', 'somon'); await shot('b738');
    for (const v of ['engine', 'gear', 'cockpit', 'cabin']) { await room(p, sleep, null, v); await shot('b738-' + v); }
    for (const [ac, al] of [['a388', 'uae'], ['b744', 'dlh'], ['b789', 'uzb'], ['a359', 'qtr'], ['atr72', 'mansur'], ['dhc6', 'tajik'], ['q400', 'mansur'], ['e195', 'klm'], ['b77w', 'thy'], ['a319', 's7']]) { await room(p, sleep, ac, 'orbit', al); await shot(ac); }
    await room(p, sleep, 'b38m', 'left', 'fdb'); await shot('b38m-side'); await room(p, sleep, 'a321', 'front', 'kzr'); await shot('a321-front'); } },
  { name: 'airport', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a320', start: 'gate' }); await settle(p, sleep, 12000); await shot('gate-chase');
    for (const c of ['orbit', 'tower', 'cockpit', 'cabin']) { await cam(p, c); await settle(p, sleep, 4000); await shot(c); } } },
  { name: 'runway', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'LBD', ac: 'b738', start: 'runway' }); await settle(p, sleep, 9000); await shot('chase');
    for (const c of ['wing', 'cockpit']) { await cam(p, c); await settle(p, sleep, 4000); await shot(c); } } },
  { name: 'night', save: { v: 1, money: 12000000, xp: 0, owned: ['dhc6'], rented: [], selected: 'dhc6', airline: 'mansur', settings: { hour: 23, lang: 'en', quality: 'medium', weather: 'clear' } },
    async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a321', start: 'gate' }); await settle(p, sleep, 12000); await shot('gate'); await cam(p, 'tower'); await settle(p, sleep, 4000); await shot('tower'); } }
];
