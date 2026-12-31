/* planner.js — can this aircraft fly this route, where must it refuel, and which aircraft could fly it direct.
   Plain functions, tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const P = F.planner = {};
  /* from the catalogue range; climbing costs about as much as 120 km of cruise */
  P.fuelFor = (spec, km) => spec.fuelMax * (km + 120) / spec.range;
  /* the longest leg, km, with a tenth of the fuel kept in reserve */
  P.maxLeg = spec => Math.max(0, spec.range / 1.1 - 120);

  /* airportsNear(lat, lon, km) -> [{a, d}]. Returns the intermediate airports, [] for a direct flight,
     or null when no chain of suitable airports exists (an ocean too wide for this aircraft). */
  P.stops = function (a, b, spec, geo, airportsNear) {
    const km = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000, max = P.maxLeg(spec);
    if (km <= max) return [];
    if (!airportsNear || max <= 0) return null;
    const out = [], fits = x => x.len >= spec.minRwy && x.type !== 'field' && x.type !== 'fiction';
    let at = a;
    while (geo.haversine(at.lat, at.lon, b.lat, b.lon) / 1000 > max) {
      if (out.length >= 9) return null;
      const left = geo.haversine(at.lat, at.lon, b.lat, b.lon) / 1000;
      let best = null, score = -Infinity;
      /* look around points further and further back along the way until an airport that gets us closer is found */
      for (const share of [0.9, 0.75, 0.6, 0.45, 0.3]) {
        const p = geo.along(at.lat, at.lon, b.lat, b.lon, Math.min(1, max * share / left));
        for (const { a: x } of airportsNear(p.lat, p.lon, Math.min(900, max * 0.35))) {
          if (!fits(x) || x === at || out.includes(x)) continue;
          const leg = geo.haversine(at.lat, at.lon, x.lat, x.lon) / 1000, rest = geo.haversine(x.lat, x.lon, b.lat, b.lon) / 1000;
          if (leg > max || rest > left - max * 0.15) continue;
          const s = left - rest - leg * 0.15 + (x.size || 0) * 150 + (x.sched ? 100 : 0); // progress, preferring big airports with airline service
          if (s > score) { score = s; best = x; }
        }
        if (best) break;
      }
      if (!best) return null;
      out.push(best); at = best;
    }
    return out;
  };

  /* aircraft that can do the whole route without landing, cheapest first */
  P.direct = (aircraft, a, b, km) => aircraft.filter(s => !s.hidden && km <= P.maxLeg(s) && Math.min(a.len, b.len) >= s.minRwy).sort((x, y) => x.price - y.price);

  if (typeof module !== 'undefined') module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
