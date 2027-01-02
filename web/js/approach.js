/* approach.js — help with landing: where the gates of a 3° glide path stand, and what to tell the pilot.
   No DOM and no Babylon, so it is tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const SLOPE = Math.tan(3 * Math.PI / 180), AIM = 300; // touchdown aim point, metres past the threshold
  const COUNT = 9, FIRST = 600, STEP = 800;

  /* gates for a landing on heading hdg at airport dest: out = metres before the aim point, y = height above sea */
  function gates(geo, dest, hdg) {
    const back = (hdg + 180) % 360;
    return Array.from({ length: COUNT }, (_, i) => {
      const out = FIRST + i * STEP, p = geo.offset(dest.lat, dest.lon, back, dest.len / 2 - AIM + out);
      return { out, lat: p.lat, lon: p.lon, y: dest.elev + out * SLOPE };
    });
  }
  /* x: metres to the aim point, h: height of the wheels above the runway, across: metres right of the centre line,
     ias and vref in m/s, vs in m/s. -> up to two things to do, most urgent first; ['good'] when on the path */
  function advice(a) {
    const out = [];
    if (a.x < 250 && a.h < 20) return a.vs < -2.5 ? ['flare'] : ['good'];
    if (!a.gear && a.x < 7000) out.push('gear');
    if (a.h < 200 && a.vs < -6) out.push('sink');
    const high = a.h - Math.max(0, a.x) * SLOPE, tolH = Math.max(15, a.x * 0.009);
    if (high < -tolH) out.push('up'); else if (high > tolH) out.push('down');
    if (a.flaps < 15 && a.x < 5000) out.push('flaps');
    const tol = Math.max(10, a.x * 0.015);
    if (a.across > tol) out.push('left'); else if (a.across < -tol) out.push('right');
    if (a.ias > a.vref + 9) out.push('slow'); else if (a.ias < a.vref - 4) out.push('fast');
    return out.length ? out.slice(0, 2) : ['good'];
  }

  F.approach = { gates, advice, SLOPE, AIM };
  if (typeof module !== 'undefined') module.exports = F.approach;
})(typeof window !== 'undefined' ? window : globalThis);
