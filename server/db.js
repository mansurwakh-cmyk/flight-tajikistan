/* SQLite access (node:sqlite, built into Node 22+): schema, small query helpers and the facts several modules share. */
'use strict';
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');

module.exports = function open(dataDir, tzMinutes) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'fst.sqlite'), sql = new DatabaseSync(file);
  sql.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  try { fs.chmodSync(file, 0o600); } catch (e) { /* not supported on this file system */ }

  const cache = new Map();
  const stmt = q => { let s = cache.get(q); if (!s) cache.set(q, s = sql.prepare(q)); return s; };
  const db = {
    file,
    run: (q, ...a) => stmt(q).run(...a),
    get: (q, ...a) => stmt(q).get(...a),
    all: (q, ...a) => stmt(q).all(...a),
    value: (q, ...a) => { const r = stmt(q).get(...a); return r ? Object.values(r)[0] : null; },
    tx(fn) { sql.exec('BEGIN'); try { const r = fn(); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } },
    close: () => sql.close(),
    day: (t = Date.now()) => Math.floor((t + tzMinutes * 60000) / 864e5),
    dayStart: day => day * 864e5 - tzMinutes * 60000,
    event(type, accountId, detail) { this.run('INSERT INTO events (at,type,account_id,detail) VALUES (?,?,?,?)', Date.now(), type, accountId || null, detail || null); },
    audit(adminId, action, target, detail, ip) { this.run('INSERT INTO audit (at,admin_id,action,target,detail,ip) VALUES (?,?,?,?,?,?)', Date.now(), adminId, action, target || null, detail || null, ip || null); }
  };
  return db;
};
