// Renders the game with real Babylon.js in headless Chromium (software WebGL) and saves screenshots + a log.
// Run after `npm run web`:  node tools/shots.js [name,name…]     DIAG=1 also profiles the loading of the first one
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve('www'), OUT = path.resolve('shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.bin': 'application/octet-stream' };
const log = [], say = m => { console.log(m); log.push(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* where the time goes while the game loads: the loading percentage every few seconds and a CPU profile */
async function diagnose(ctx, page, name) {
  const cdp = await ctx.newCDPSession(page), t0 = Date.now();
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 2000 }); await cdp.send('Profiler.start');
  for (let i = 0; i < 12; i++) {
    await sleep(8000);
    const state = await Promise.race([page.evaluate(() => ({ pct: (document.querySelector('#loadPct') || {}).textContent, done: !!document.querySelector('#loading.hidden'), err: (document.querySelector('#errors') || {}).textContent })), sleep(5000).then(() => 'main thread busy')]);
    say(`[${name}] ${((Date.now() - t0) / 1000).toFixed(0)} s: ${JSON.stringify(state)}`);
    if (state.done) break;
  }
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const label = n => `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  const total = new Map();
  profile.samples.forEach((id, i) => { const dt = (profile.timeDeltas[i] || 0) / 1e6; const own = label(byId.get(id)); self.set(own, (self.get(own) || 0) + dt);
    const seen = new Set(); for (let at = id; at; at = parent.get(at)) { const n = byId.get(at); if (!/babylon/.test(n.callFrame.url) && n.callFrame.url) { const k = label(n); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) || 0) + dt); } } } });
  const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `  ${v.toFixed(1)} s  ${k}`).join('\n');
  say(`[${name}] self time:\n${top(self)}\n[${name}] game functions, including what they call:\n${top(total)}`);
  /* the heaviest call stacks, with the source text at each frame of the minified library */
  const stacks = new Map();
  profile.samples.forEach((id, i) => { if (byId.get(id).callFrame.functionName === '(idle)') return; const chain = []; for (let at = id; at && chain.length < 14; at = parent.get(at)) chain.push(at); const k = chain.join(); stacks.set(k, (stacks.get(k) || 0) + (profile.timeDeltas[i] || 0) / 1e6); });
  const lib = fs.readFileSync(path.join(ROOT, 'vendor/babylon.js'), 'utf8').split('\n');
  for (const [k, v] of [...stacks].sort((a, b) => b[1] - a[1]).slice(0, 4)) say(`[${name}] stack, ${v.toFixed(1)} s:\n` + k.split(',').map(at => { const f = byId.get(+at).callFrame; return `  ${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}:${f.columnNumber}` + (/babylon/.test(f.url) ? '  «' + lib[f.lineNumber].slice(f.columnNumber, f.columnNumber + 110) + '»' : ''); }).join('\n'));
}
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
    fs.readFile(f, (e, d) => { if (e || !f.startsWith(ROOT)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  }).listen(8099);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const scenarios = require('./scenarios.js');
  const filters = (process.argv[2] || '').split(',').filter(Boolean);
  const order = filters.length ? filters.flatMap(f => scenarios.filter(s => s.name === f)) : scenarios; // in the order asked for
  for (const sc of order) {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); page.setDefaultTimeout(120000);
    page.on('pageerror', e => say(`[${sc.name}] pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') say(`[${sc.name}] console ${m.type()}: ${m.text().slice(0, 1400)}`); });
    await page.route('**/s3.amazonaws.com/**', r => r.abort());
    try {
      if (sc.save) await page.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('fst-save-v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(sc.save));
      if (process.env.DIAG) await page.addInitScript(() => { // which shader programs are slow to link
        const P = WebGL2RenderingContext.prototype, src = new WeakMap(), parts = new WeakMap(), done = new WeakSet(), source = P.shaderSource, attach = P.attachShader, get = P.getProgramParameter;
        let n = 0;
        P.shaderSource = function (s, t) { src.set(s, t); return source.call(this, s, t); };
        P.attachShader = function (p, s) { if (!parts.has(p)) parts.set(p, []); parts.get(p).push(src.get(s) || ''); return attach.call(this, p, s); };
        P.getProgramParameter = function (p, what) {
          const t = performance.now(), r = get.call(this, p, what), ms = performance.now() - t;
          if (what === this.LINK_STATUS && !done.has(p)) { done.add(p); n++; const [v, f] = parts.get(p) || ['', ''], defs = x => x.split('\n').filter(l => l.startsWith('#define')).map(l => l.slice(8)).join(' ').slice(0, 500);
            if (ms > 700) console.warn(`link #${n} took ${(ms / 1000).toFixed(1)} s, vertex ${v.length}, fragment ${f.length} chars; uniforms ${(f.match(/uniform [^;]+;/g) || []).slice(0, 12).join(' ')} | ${defs(f)}`); }
          return r;
        };
      });
      const t0 = Date.now();
      await page.goto('http://localhost:8099/');
      if (process.env.DIAG) await diagnose(ctx, page, sc.name);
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
