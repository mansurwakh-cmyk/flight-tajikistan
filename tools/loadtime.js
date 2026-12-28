// How long the game takes to load in headless Chromium when parts of the map data are left out.
// node tools/loadtime.js   (after `npm run web`, with web/data present)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve('www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.bin': 'application/octet-stream' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
});
const without = edit => async page => page.route('**/data/world.json', async route => { const w = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/world.json'))); edit(w); await route.fulfill({ contentType: 'application/json', body: JSON.stringify(w) }); });
const VARIANTS = {
  'full': () => {},
  'no-map-data': page => page.route('**/data/world.json', r => r.fulfill({ status: 404 })),
  'no-land': without(w => { w.land = []; }),
  'no-roads-rivers': without(w => { w.roads = []; w.rivers = []; }),
  'no-elevation': without(w => { w.dem = null; }),
  'software-canvas': page => page.addInitScript(() => { for (const C of [HTMLCanvasElement, OffscreenCanvas]) { const get = C.prototype.getContext; C.prototype.getContext = function (type, a) { return get.call(this, type, type === '2d' ? Object.assign({ willReadFrequently: true }, a) : a); }; } })
};
(async () => {
  srv.listen(8099);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const name of (process.argv[2] || Object.keys(VARIANTS).join()).split(',')) {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } }), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await VARIANTS[name](page);
    const t0 = Date.now();
    try { await page.goto('http://localhost:8099/'); await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 120000 }); console.log(`${name}: loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`); }
    catch (e) { console.log(`${name}: not loaded after ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
    if (errors.length) console.log(`${name}: errors ${errors.slice(0, 3).join(' | ')}`);
    await page.close({ runBeforeUnload: false }).catch(() => {});
  }
  await browser.close(); srv.close();
})();
