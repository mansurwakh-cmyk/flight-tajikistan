// Copies the game into www/ and bundles Babylon.js so the app works without internet.
const fs = require('fs');
fs.rmSync('www', { recursive: true, force: true });
fs.cpSync('web', 'www', { recursive: true });
fs.mkdirSync('www/vendor', { recursive: true });
fs.copyFileSync('node_modules/babylonjs/babylon.js', 'www/vendor/babylon.js');
const html = fs.readFileSync('www/index.html', 'utf8');
const out = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/babylonjs@[^"]+"[^>]*><\/script>/, '<script src="vendor/babylon.js"></script>');
if (out === html) throw new Error('Babylon.js script tag not found in index.html');
fs.writeFileSync('www/index.html', out);
/* the game server's public address, given to the build (a repository variable, not a secret) */
const server = (process.env.FST_SERVER_URL || '').trim().replace(/\/+$/, '');
if (server) {
  if (!/^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(server)) throw new Error('FST_SERVER_URL must be an https:// address');
  const cfg = fs.readFileSync('www/js/config.js', 'utf8'), filled = cfg.replace("server: ''", "server: '" + server + "'");
  if (filled === cfg) throw new Error('config.js: server setting not found');
  fs.writeFileSync('www/js/config.js', filled);
}
/* the website (FST_WEB=1): gzip copies of the big data files, and a worker that keeps the game on the device.
   The apps carry their files already and do neither. */
if (process.env.FST_WEB === '1') {
  const zlib = require('zlib'), path = require('path');
  let count = 0, before = 0, after = 0;
  const pack = dir => { for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 't') pack(f); } // terrain blocks are gzip already
    else if (/\.(json|bin)$/.test(e.name)) { const raw = fs.readFileSync(f), z = zlib.gzipSync(raw, { level: 9 }); fs.writeFileSync(f + '.z', z); count++; before += raw.length; after += z.length; }
  } };
  pack('www/data');
  const cfg = fs.readFileSync('www/js/config.js', 'utf8'), packed = cfg.replace('packed: false', 'packed: true');
  if (packed === cfg) throw new Error('config.js: packed setting not found');
  fs.writeFileSync('www/js/config.js', packed);
  const sw = fs.readFileSync('www/sw.js', 'utf8'), stamped = sw.replace("BUILD = 'dev'", "BUILD = '" + Date.now() + "'");
  if (stamped === sw) throw new Error('sw.js: build placeholder not found');
  fs.writeFileSync('www/sw.js', stamped);
  console.log('packed ' + count + ' data files: ' + (before / 1e6).toFixed(1) + ' MB -> ' + (after / 1e6).toFixed(1) + ' MB');
}
/* the installed apps have no website beside them: they use the accounts of the published one */
if (process.env.FST_WEB !== '1') {
  fs.rmSync('www/api', { recursive: true, force: true });
  const url = (process.env.FST_CLOUD_URL || 'https://dcn816.dcn.tj/api/account.php').trim();
  if (!/^https:\/\/[\w./-]+$/.test(url)) throw new Error('FST_CLOUD_URL must be an https:// address');
  const cfg = fs.readFileSync('www/js/config.js', 'utf8'), filled = cfg.replace("cloud: 'api/account.php'", "cloud: '" + url + "'");
  if (filled === cfg) throw new Error('config.js: cloud setting not found');
  fs.writeFileSync('www/js/config.js', filled);
}
console.log('www/ ready');
