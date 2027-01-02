/* sw.js — the website only: keeps the game on the device, so the next visit starts quickly and works without
   internet. The build number is written in by prepare.js; a new build gets a new cache. */
const BUILD = 'dev', CACHE = 'fst-web-' + BUILD;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('fst-web-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url), root = new URL('./', self.location).pathname;
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(root)) return;
  const path = url.pathname.slice(root.length);
  const keep = res => { if (res.status === 200) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})); } return res; };
  const stored = () => caches.open(CACHE).then(c => c.match(req, { ignoreSearch: path === '' || path === 'index.html' }));
  /* big files never change within a build: from the device first. Code and pages: the newest, unless offline. */
  if (/^(data|vendor|img)\//.test(path)) e.respondWith(stored().then(hit => hit || fetch(req).then(keep)));
  else if (path === '' || /^(index\.html|js\/|css\/)/.test(path)) e.respondWith(fetch(req, { cache: 'no-cache' }).then(keep).catch(() => stored().then(hit => hit || Response.error())));
});
