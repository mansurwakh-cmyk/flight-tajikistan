/* packs.js — downloadable region packs: data only (heights and building footprints), checked against SHA-256,
   stored on the device so that installed regions work without internet. No downloaded file is ever run as code.
   The storage and the network are passed in, so the same code is tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};

  /* SHA-256 for web views that only offer crypto.subtle to https pages */
  function sha256js(bytes) {
    const K = [], H = [], frac = x => ((x - Math.floor(x)) * 4294967296) | 0;
    for (let n = 2, i = 0; i < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (!prime) continue; if (i < 8) H[i] = frac(Math.sqrt(n)); K[i] = frac(Math.cbrt(n)); i++; }
    const len = bytes.length, total = ((len + 8 >> 6) + 1) * 64, m = new Uint8Array(total); m.set(bytes); m[len] = 0x80;
    const v = new DataView(m.buffer); v.setUint32(total - 8, Math.floor(len / 536870912)); v.setUint32(total - 4, (len << 3) >>> 0);
    const w = new Int32Array(64), r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((x, i) => H[i] = (H[i] + x) | 0);
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  async function sha256(bytes) {
    if (G.crypto && G.crypto.subtle) return [...new Uint8Array(await G.crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
    return sha256js(bytes);
  }
  async function gunzip(bytes) {
    if (typeof G.DecompressionStream !== 'function') throw Object.assign(new Error('this system cannot unpack region packs'), { code: 'oldSystem' });
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new G.DecompressionStream('gzip'))).arrayBuffer());
  }

  const HEX = /^[0-9a-f]{64}$/, between = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  /* a pack description from the internet is used only if every number in it is within sane bounds */
  function valid(p) {
    const d = p && p.dem;
    return !!d && /^[a-z0-9_-]{2,30}$/.test(p.id) && /^[A-Za-z0-9._-]{1,30}$/.test(p.version) && !!p.name && !!p.name.en &&
      between(d.lat0, 30, 45) && between(d.lon0, 60, 80) && between(d.step, 0.0002, 0.01) && Number.isInteger(d.nx) && Number.isInteger(d.ny) && between(d.nx, 2, 6000) && between(d.ny, 2, 6000) &&
      Array.isArray(p.cells) && p.cells.length <= 20000 && p.cells.every(c => /^pk\d+_\d+$/.test(c[0]) && between(c[1], 30, 45) && between(c[2], 60, 80) && Number.isInteger(c[3]) && c[3] >= 0) &&
      p.raw === d.nx * d.ny * 2 + p.cells.reduce((t, c) => t + c[3] * 9, 0) && between(p.raw, 8, 80e6) && between(p.size, 1, 80e6) &&
      Array.isArray(p.parts) && p.parts.length > 0 && p.parts.length <= 200 && p.parts.every(x => HEX.test(x.sha256) && between(x.size, 1, 30e6) && (x.url ? /^https:\/\//.test(x.url) : /^[A-Za-z0-9._-]+$/.test(x.file))) &&
      p.parts.reduce((t, x) => t + x.size, 0) === p.size;
  }
  /* the downloaded parts -> heights and building cells */
  async function decode(p, parts) {
    const packed = new Uint8Array(p.size); let o = 0; for (const x of parts) { packed.set(x, o); o += x.length; }
    const raw = await gunzip(packed);
    if (raw.length !== p.raw) throw Object.assign(new Error('unexpected size'), { code: 'checksum' });
    const d = p.dem, n = d.nx * d.ny, H = new Int16Array(raw.buffer.slice(0, n * 2));
    for (let j = 0; j < d.ny; j++) for (let i = 1, k = j * d.nx + 1; i < d.nx; i++, k++) H[k] += H[k - 1];
    let at = n * 2;
    const cells = p.cells.map(([id, lat, lon, count]) => { const data = raw.subarray(at, at + count * 9); at += count * 9; return { id, lat, lon, count, data }; });
    return { dem: Object.assign({ H }, d), cells };
  }

  /* env: { store: {get, put, del, keys}, fetch, base, apply(list of decoded packs), changed(), now() } */
  function create(env) {
    const installed = new Map(), pending = new Map(), jobs = new Map(), decoded = new Map(), errors = new Map();
    let index = [], extra = [];
    const changed = () => env.changed && env.changed();
    const now = () => (env.now ? env.now() : Date.now());
    const partKey = (p, n) => `part:${p.id}@${p.version}#${n}`;
    const dropParts = async p => { for (const k of await env.store.keys(`part:${p.id}@${p.version}#`)) await env.store.del(k); };
    const entry = id => index.find(x => x.id === id) || extra.find(x => x.id === id) || (installed.get(id) || pending.get(id));

    async function apply() {
      const list = [];
      for (const [id, p] of installed) {
        try {
          if (!decoded.has(id) || decoded.get(id).version !== p.version) {
            const parts = []; for (let n = 0; n < p.parts.length; n++) { const b = await env.store.get(partKey(p, n)); if (!b) throw Object.assign(new Error('missing data'), { code: 'checksum' }); parts.push(new Uint8Array(b)); }
            decoded.set(id, Object.assign({ version: p.version }, await decode(p, parts)));
          }
          list.push(decoded.get(id));
        } catch (e) { errors.set(id, e.code || 'broken'); }
      }
      for (const id of [...decoded.keys()]) if (!installed.has(id)) decoded.delete(id);
      env.apply(list);
    }

    async function init() {
      const cached = await env.store.get('index'); if (cached) index = cached.filter(valid);
      for (const k of await env.store.keys('meta:')) { const p = await env.store.get(k); if (valid(p)) installed.set(p.id, p); }
      for (const k of await env.store.keys('dl:')) { const p = await env.store.get(k); if (valid(p)) pending.set(p.id, p); }
      await apply(); changed();
    }

    /* the list of packs that can be downloaded now */
    async function refresh() {
      const r = await env.fetch(env.base + 'index.json', { cache: 'no-store' });
      if (!r.ok) throw Object.assign(new Error('list unavailable: ' + r.status), { code: 'network' });
      const list = (await r.json()).packs;
      index = (Array.isArray(list) ? list : []).filter(valid);
      await env.store.put('index', index); changed();
      return index.length;
    }
    /* packs published by the game server's administrators: a region.json file describes the data files after it */
    async function addPublished(published) {
      const out = [];
      for (const c of published || []) {
        const files = c.files || [], meta = files.find(f => f.name === 'region.json');
        if (!meta || !/^https:\/\//.test(meta.url)) continue;
        try {
          const bytes = new Uint8Array(await (await env.fetch(meta.url)).arrayBuffer());
          if (await sha256(bytes) !== String(meta.sha256).toLowerCase()) continue;
          const m = JSON.parse(new TextDecoder().decode(bytes));
          const p = { id: String(c.id).toLowerCase(), version: String(c.version), name: c.name, desc: c.description ? { tj: c.description, ru: c.description, en: c.description } : null, dem: m.dem, cells: m.cells, raw: m.raw,
            buildings: (m.cells || []).reduce((t, x) => t + x[3], 0), parts: files.filter(f => f !== meta).map(f => ({ url: f.url, size: f.size, sha256: String(f.sha256).toLowerCase() })) };
          p.size = p.parts.reduce((t, x) => t + x.size, 0);
          if (valid(p) && !index.some(x => x.id === p.id)) out.push(p);
        } catch (e) { /* an unreachable or broken entry is not offered */ }
      }
      extra = out; changed();
    }

    function status(id) {
      const have = installed.get(id), job = jobs.get(id), part = pending.get(id), latest = index.find(x => x.id === id) || extra.find(x => x.id === id);
      const s = { installed: !!have, update: !!(have && latest && latest.version !== have.version), error: errors.get(id) || null, got: 0, total: 0, speed: 0 };
      if (job) Object.assign(s, { state: 'downloading', got: job.got, total: job.total, speed: job.speed });
      else if (part) Object.assign(s, { state: errors.has(id) ? 'error' : 'paused', got: part.got || 0, total: part.size });
      else s.state = have ? (s.update ? 'update' : 'installed') : errors.has(id) ? 'error' : 'none';
      return s;
    }
    const list = () => { const ids = new Map(); for (const p of [...index, ...extra, ...pending.values(), ...installed.values()]) if (!ids.has(p.id)) ids.set(p.id, p); return [...ids.values()]; };

    /* one part, reporting bytes as they arrive */
    async function fetchPart(url, job) {
      const r = await env.fetch(url, { signal: job.abort.signal });
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { code: 'network' });
      const count = n => {
        job.got += n; job.window += n;
        const t = now(); if (t - job.since >= 500) { const v = job.window / (t - job.since) * 1000; job.speed = job.speed ? job.speed * 0.6 + v * 0.4 : v; job.window = 0; job.since = t; changed(); }
      };
      if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); count(b.length); return b; }
      const reader = r.body.getReader(), chunks = []; let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); size += value.length; count(value.length); if (size > 30e6) throw Object.assign(new Error('part too large'), { code: 'checksum' }); }
      const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
      return out;
    }

    /* starts or resumes; parts already stored are not fetched again */
    async function download(id) {
      if (jobs.has(id)) return jobs.get(id).promise;
      const latest = index.find(x => x.id === id) || extra.find(x => x.id === id) || pending.get(id);
      if (!latest) return;
      const p = Object.assign({}, latest, { got: 0 });
      const job = { abort: new AbortController(), got: 0, total: p.size, speed: 0, window: 0, since: now() };
      jobs.set(id, job); errors.delete(id);
      job.promise = (async () => {
        try {
          const old = pending.get(id);
          if (old && old.version !== p.version) await dropParts(old);
          pending.set(id, p); await env.store.put('dl:' + id, p); changed();
          for (let n = 0; n < p.parts.length; n++) {
            if (job.abort.signal.aborted) return;
            const part = p.parts[n], stored = await env.store.get(partKey(p, n));
            if (stored && await sha256(new Uint8Array(stored)) === part.sha256) { job.got += part.size; p.got = job.got; continue; }
            const bytes = await fetchPart(part.url || env.base + part.file, job);
            if (bytes.length !== part.size || await sha256(bytes) !== part.sha256) throw Object.assign(new Error('checksum mismatch'), { code: 'checksum' });
            if (job.abort.signal.aborted) return;
            await env.store.put(partKey(p, n), bytes.buffer);
            p.got = job.got; changed();
          }
          const before = installed.get(id), record = Object.assign({}, p); delete record.got;
          await env.store.put('meta:' + id, record); await env.store.del('dl:' + id);
          installed.set(id, record); pending.delete(id);
          if (before && before.version !== record.version) await dropParts(before);
          await apply();
        } catch (e) {
          if (!job.abort.signal.aborted) errors.set(id, e.code || (e.name === 'QuotaExceededError' ? 'storage' : 'network'));
        } finally {
          if (jobs.get(id) === job) jobs.delete(id);
          changed();
        }
      })();
      return job.promise;
    }
    function pause(id) { const job = jobs.get(id); if (job) { job.abort.abort(); jobs.delete(id); changed(); } }
    async function cancel(id) {
      const job = jobs.get(id); pause(id); if (job) await job.promise;
      const p = pending.get(id), have = installed.get(id);
      if (p && !(have && have.version === p.version)) await dropParts(p);
      pending.delete(id); errors.delete(id); await env.store.del('dl:' + id); changed();
    }
    async function remove(id) {
      await cancel(id);
      const have = installed.get(id); if (!have) return;
      installed.delete(id); await env.store.del('meta:' + id); await dropParts(have); await apply(); changed();
    }
    const installedBytes = () => [...installed.values()].reduce((t, p) => t + p.size, 0);
    return { init, refresh, addPublished, list, entry, status, download, pause, cancel, remove, installedBytes };
  }

  function memoryStore() {
    const m = new Map();
    return { get: async k => m.get(k), put: async (k, v) => { m.set(k, v); }, del: async k => { m.delete(k); }, keys: async prefix => [...m.keys()].filter(k => k.startsWith(prefix)), size: () => m.size };
  }
  function idbStore() {
    let db = null;
    const open = () => db || (db = new Promise((done, fail) => { const r = G.indexedDB.open('fst-packs', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => done(r.result); r.onerror = () => { db = null; fail(r.error); }; }));
    const run = async (mode, fn) => { const d = await open(); return new Promise((done, fail) => { const t = d.transaction('kv', mode), req = fn(t.objectStore('kv')); t.oncomplete = () => done(req.result); t.onerror = t.onabort = () => fail(t.error || req.error); }); };
    return { get: k => run('readonly', s => s.get(k)), put: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)), keys: prefix => run('readonly', s => s.getAllKeys(G.IDBKeyRange.bound(prefix, prefix + '\uffff'))) };
  }

  F.packsCore = { create, decode, valid, sha256, sha256js, gunzip, memoryStore, idbStore };
  if (typeof module !== 'undefined') module.exports = F.packsCore;
})(typeof window !== 'undefined' ? window : globalThis);
