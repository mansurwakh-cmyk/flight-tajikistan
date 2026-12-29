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
console.log('www/ ready');
