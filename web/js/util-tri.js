/* triangulate a simple polygon [[x, z], ...] by ear clipping; returns vertex indices */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  F.triangulate = function (p) {
    const n = p.length, out = [];
    if (n < 3) return out;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const idx = [...Array(n).keys()]; if (area < 0) idx.reverse(); // counter-clockwise from here on
    const cross = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
    const inTri = (q, a, b, c) => cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0;
    let i = 0, misses = 0;
    while (idx.length > 3 && misses <= idx.length) {
      const m = idx.length, a = idx[(i + m - 1) % m], b = idx[i % m], c = idx[(i + 1) % m];
      let ear = cross(a, b, c) > 0;
      if (ear) for (const q of idx) if (q !== a && q !== b && q !== c && inTri(q, a, b, c)) { ear = false; break; }
      if (ear) { out.push(a, b, c); idx.splice(i % m, 1); misses = 0; } else { i++; misses++; }
      i %= idx.length;
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return out;
  };
  if (typeof module !== 'undefined') module.exports = F.triangulate;
})(typeof window !== 'undefined' ? window : globalThis);
