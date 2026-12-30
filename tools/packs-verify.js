// Downloads the published packs the way the game does and checks every part. node tools/packs-verify.js <url>/ <built dir>
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
require('../web/js/geo.js'); const core = require('../web/js/packs.js');
const [base, built] = process.argv.slice(2), sleep = ms => new Promise(r => setTimeout(r, ms));
const want = JSON.parse(fs.readFileSync(path.join(built, 'index.json')));
(async () => {
  let index = null;
  for (let i = 0; i < 20 && !index; i++) { // the file host caches for a few minutes
    const r = await fetch(base + 'index.json', { cache: 'no-store' });
    if (r.ok) { if (r.headers.get('access-control-allow-origin') !== '*') throw new Error('the host does not allow the game to read the files'); const j = await r.json(); if (j.packs.map(p => p.version).join() === want.packs.map(p => p.version).join()) index = j; }
    if (!index) await sleep(30000);
  }
  if (!index) throw new Error('the new list did not appear');
  for (const p of index.packs) {
    if (!core.valid(p)) throw new Error(p.id + ': the game would refuse this pack');
    const parts = [];
    for (const part of p.parts) {
      const r = await fetch(base + part.file); if (!r.ok) throw new Error(part.file + ': ' + r.status);
      const b = new Uint8Array(await r.arrayBuffer());
      if (crypto.createHash('sha256').update(b).digest('hex') !== part.sha256) throw new Error(part.file + ': checksum');
      parts.push(b);
    }
    const d = await core.decode(p, parts);
    console.log(`ok   ${p.id}: downloaded, verified and unpacked (${(p.size / 1e6).toFixed(1)} MB, ${d.cells.length} cells)`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
