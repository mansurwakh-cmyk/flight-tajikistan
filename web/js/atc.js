/* atc.js — version 5.00: radio frequencies, the ATC language (English unless the player chooses another), altitude
   instructions and traffic information. Plain functions. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const T = (tj, ru, en) => ({ tj, ru, en });
  const A = F.atc = {};
  Object.assign(F.atcText, {
    alt: T('{cs}, ба баландии {alt} фут {how}, самт {hdg}.', '{cs}, {how} {alt} футов, курс {hdg}.', '{cs}, {how} and maintain {alt} feet, heading {hdg}.'),
    traffic: T('{cs}, ҳавопаймои дигар: соати {clock}, {nm} мил, {alt} фут.', '{cs}, борт по курсу на {clock} часов, {nm} миль, {alt} футов.', '{cs}, traffic {clock} o\'clock, {nm} miles, {alt} feet.'),
    clear: T('{cs}, дар наздикӣ ҳавопаймои дигар нест.', '{cs}, других бортов рядом нет.', '{cs}, no traffic reported.'),
    bAlt: T('Баландӣ', 'Высота', 'Altitude'), bTraffic: T('Трафик', 'Трафик', 'Traffic')
  });
  A.how = { climb: T('бароед', 'набирайте', 'climb'), descend: T('фароед', 'снижайтесь до', 'descend'), hold: T('нигоҳ доред', 'сохраняйте', 'hold') };
  A.say = (key, lang) => { const o = F.atcText[key]; return o[lang] || o.en; };

  /* the frequencies of an airport: those of the airport database, else the usual ones marked as the game's own */
  A.frequencies = function (port) {
    const real = port && port.freqs && Object.keys(port.freqs).length ? port.freqs : null;
    if (real) return { list: real, real: true };
    return { list: { TWR: 118.1, GND: 121.9, APP: 119.3 }, real: false };
  };
  A.freqText = function (port) {
    const f = A.frequencies(port);
    return ['TWR', 'GND', 'APP', 'DEP', 'ATIS', 'CLD'].filter(k => f.list[k]).map(k => k + ' ' + Number(f.list[k]).toFixed(3)).join(' · ') + (f.real ? '' : ' (sim)');
  };
  /* the altitude instruction: towards the cruise level, or down when the destination is near */
  A.altitude = function (altM, cruiseM, distKm, elevM) {
    const descent = elevM + Math.max(450, distKm * 52), target = Math.min(cruiseM, descent);
    const feet = Math.round(target * 3.28084 / 500) * 500;
    return { feet, how: Math.abs(altM - target) < 150 ? 'hold' : altM < target ? 'climb' : 'descend' };
  };
  /* "2 o'clock, 5 miles": own {lat, lon, hdg (degrees)}, list of traffic; nearest within 40 km or null */
  A.traffic = function (own, list, geo) {
    let best = null, d = 40000;
    for (const p of list) { const k = geo.haversine(own.lat, own.lon, p.lat, p.lon); if (k < d) { d = k; best = p; } }
    if (!best) return null;
    const rel = ((geo.bearing(own.lat, own.lon, best.lat, best.lon) - own.hdg) % 360 + 360) % 360;
    return { clock: Math.round(rel / 30) % 12 || 12, nm: Math.max(1, Math.round(d / 1852)), feet: Math.round(best.alt * 3.28084 / 100) * 100 };
  };
  if (typeof module !== 'undefined') module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
