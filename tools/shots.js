// Renders the game with real Babylon.js in headless Chromium (software WebGL) and saves screenshots + a log.
// Run after `npm run web`:  node tools/shots.js [name-filter]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve('www'), OUT = path.resolve('shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.bin': 'application/octet-stream' };
const log = [], say = m => { console.log(m); log.push(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
    fs.readFile(f, (e, d) => { if (e || !f.startsWith(ROOT)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  }).listen(8099);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const scenarios = require('./scenarios.js');
  const filter = process.argv[2] || '';
  for (const sc of scenarios) {
    if (filter && !sc.name.includes(filter)) continue;
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); page.setDefaultTimeout(120000);
    page.on('pageerror', e => say(`[${sc.name}] pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') say(`[${sc.name}] console ${m.type()}: ${m.text().slice(0, 300)}`); });
    await page.route('**/s3.amazonaws.com/**', r => r.abort());
    try {
      if (sc.save) await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('fst-save-v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(sc.save));
      const t0 = Date.now();
      await page.goto('http://localhost:8099/');
      if (sc.name === 'menu') { await page.waitForFunction(() => document.querySelector('#loadArt img').complete); await page.screenshot({ path: path.join(OUT, 'loading.jpg'), type: 'jpeg', quality: 80 }); }
      await page.waitForSelector('#loading.hidden', { state: 'attached', timeout: 150000 });
      say(`[${sc.name}] loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      let n = 0;
      const shot = async label => { await page.screenshot({ path: path.join(OUT, `${sc.name}-${String(++n).padStart(2, '0')}-${label}.jpg`), quality: 72, type: 'jpeg' }); };
      await sc.run(page, shot, sleep);
      const info = await page.evaluate(() => { const e = document.querySelector('#errors'); const sc = window.BABYLON && BABYLON.EngineStore.LastCreatedScene; return { err: e && e.textContent, meshes: sc && sc.getActiveMeshes().length, total: sc && sc.meshes.length, fps: sc && +sc.getEngine().getFps().toFixed(1) }; });
      say(`[${sc.name}] active meshes ${info.meshes}/${info.total}, fps(swiftshader) ${info.fps}` + (info.err ? `\n[${sc.name}] IN-GAME ERRORS: ${info.err}` : ''));
    } catch (e) { say(`[${sc.name}] FAILED: ${e.message.split('\n')[0]}`); try { await page.screenshot({ path: path.join(OUT, `${sc.name}-failed.jpg`), type: 'jpeg' }); } catch (x) { /* page gone */ } }
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'log.txt'), log.join('\n') + '\n');
  await browser.close(); srv.close();
})();
