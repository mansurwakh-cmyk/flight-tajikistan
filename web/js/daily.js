/* daily.js — the flight of the day: one mission chosen by the date, the same for every player, with a bonus once a day. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const day = now => new Date(now == null ? Date.now() : now).toISOString().slice(0, 10); // the UTC date
  function pick(date, missions) {
    const pool = missions.filter(m => m.cat && m.from !== m.to && m.lvl <= 3 && !m.em);
    if (!pool.length) return null;
    let h = 2166136261; for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return pool[h % pool.length];
  }
  F.daily = { day, pick, XP: 150, MONEY: 60000 };
  if (typeof module !== 'undefined') module.exports = F.daily;
})(typeof window !== 'undefined' ? window : globalThis);
