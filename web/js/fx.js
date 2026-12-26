/* fx.js — screen-space weather: rain, snow, water droplets on the windscreen with wipers, and lightning. */
(function () {
  'use strict';
  const F = window.FST;
  const TAU = Math.PI * 2;

  F.fx = {
    create(canvas) {
      const g = canvas.getContext('2d');
      const fall = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() }));
      const glass = []; // droplets sitting on the windscreen
      let bolt = null, boltT = 0, wipe = 0, lastFlash = 0;

      function clear() { g.clearRect(0, 0, canvas.width, canvas.height); }
      function reset() { glass.length = 0; bolt = null; clear(); }

      function makeBolt(W, H) {
        const pts = [[W * (0.15 + Math.random() * 0.7), 0]];
        while (pts[pts.length - 1][1] < H * (0.35 + Math.random() * 0.2)) { const p = pts[pts.length - 1]; pts.push([p[0] + (Math.random() - 0.5) * 46, p[1] + 12 + Math.random() * 22]); }
        return pts;
      }

      /* e: { weather, tas, alt, deck (seen from the flight deck), inside, wiper, flash, onThunder(delay), time } */
      function frame(dt, e) {
        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; }
        const W = canvas.width, H = canvas.height;
        clear();
        const rain = e.weather === 'rain' || e.weather === 'storm', snow = e.weather === 'snow', below = e.alt < 6500;

        /* lightning */
        if (e.flash > 1.5 && lastFlash <= 1.5) { bolt = makeBolt(W, H); boltT = 0.22; if (e.onThunder) e.onThunder(0.4 + Math.random() * 3); }
        lastFlash = e.flash;
        if (boltT > 0) {
          boltT -= dt;
          g.fillStyle = `rgba(215,228,255,${Math.max(0, boltT)})`; g.fillRect(0, 0, W, H);
          if (bolt) for (const [w, a] of [[7, 0.25], [2, 0.95]]) { g.strokeStyle = `rgba(235,240,255,${a})`; g.lineWidth = w; g.beginPath(); bolt.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }
        }

        /* falling rain and snow, seen outside (and through the windscreen) */
        if ((rain || snow) && below && e.inside !== 'cabin') {
          const fast = Math.min(1, e.tas / 140);
          if (e.deck && fast > 0.2) { // at speed, precipitation streams out of the point you are flying towards
            const cx = W / 2, cy = H * 0.34;
            g.strokeStyle = snow ? 'rgba(255,255,255,0.75)' : 'rgba(190,210,240,0.5)'; g.lineWidth = snow ? 2 : 1.2; g.beginPath();
            for (let i = 0; i < (snow ? 150 : 110); i++) {
              const d = fall[i]; d.y += dt * (0.5 + fast * 1.8) * d.z; if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
              const a = d.x * TAU, r = d.y * d.y * W * 0.7, len = 4 + d.y * fast * (snow ? 14 : 42);
              g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7); g.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len) * 0.7);
            }
            g.stroke();
          } else {
            g.strokeStyle = 'rgba(190,210,240,0.45)'; g.fillStyle = 'rgba(255,255,255,0.82)'; g.lineWidth = 1;
            const speed = rain ? 2.2 : 0.3, slant = rain ? 0.06 + e.tas / 1500 : Math.sin(e.time * 0.7) * 0.03 + e.tas / 900;
            if (rain) g.beginPath();
            for (let i = 0; i < (rain ? 230 : 200); i++) {
              const d = fall[i];
              d.y += dt * speed * d.z; d.x += dt * slant * d.z; if (d.y > 1) { d.y = 0; d.x = Math.random(); } if (d.x > 1) d.x -= 1; if (d.x < 0) d.x += 1;
              const x = d.x * W, y = d.y * H;
              if (rain) { g.moveTo(x, y); g.lineTo(x - slant * 90, y - 17 * d.z); }
              else { g.beginPath(); g.arc(x, y, 1.6 * d.z, 0, TAU); g.fill(); }
            }
            if (rain) g.stroke();
          }
        }

        /* water on the glass: only from inside */
        const wet = below && (rain || snow) && (e.deck || e.inside === 'cabin');
        if (wet && glass.length < (e.weather === 'storm' ? 150 : 90) && Math.random() < dt * (e.weather === 'storm' ? 90 : snow ? 18 : 40))
          glass.push({ x: Math.random(), y: Math.random() * (e.deck ? 0.56 : 0.8), r: 1.5 + Math.random() * (snow ? 2.5 : 4.5), v: 0, life: 6 + Math.random() * 10, snow });
        if (e.wiper && e.deck) wipe = (e.time * 3.4) % Math.PI; // same rhythm as the 3D wiper arms
        for (let i = glass.length - 1; i >= 0; i--) {
          const d = glass[i];
          d.life -= dt * (wet ? 1 : 5);
          const speed = e.tas > 45 ? -(e.tas - 45) / 600 : d.r > 3.8 ? 0.06 : 0; // airflow pushes drops up and back
          d.v += (speed - d.v) * Math.min(1, dt * 2); d.y += d.v * dt; d.x += d.v * dt * (d.x - 0.5) * -0.8;
          let gone = d.life <= 0 || d.y < -0.02 || d.y > 1;
          if (e.wiper && e.deck && !gone) for (const [px, dir] of [[0.27, -1], [0.73, 1]]) {
            const dx = (d.x - px) * W, dy = (0.62 - d.y) * H, r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx * -dir);
            if (r < H * 0.6 && Math.abs(ang - (0.2 + Math.abs(Math.sin(e.time * 3.4)) * 2.4)) < 0.28) gone = true;
          }
          if (gone) { glass.splice(i, 1); continue; }
          const x = d.x * W, y = d.y * H, a = Math.min(1, d.life / 2);
          if (d.snow) { g.fillStyle = `rgba(245,250,255,${0.6 * a})`; g.beginPath(); g.arc(x, y, d.r, 0, TAU); g.fill(); continue; }
          g.fillStyle = `rgba(175,205,235,${0.22 * a})`; g.beginPath(); g.ellipse(x, y, d.r, d.r * 1.25, 0, 0, TAU); g.fill();
          g.fillStyle = `rgba(255,255,255,${0.75 * a})`; g.beginPath(); g.arc(x - d.r * 0.3, y - d.r * 0.4, Math.max(0.7, d.r * 0.28), 0, TAU); g.fill();
          g.strokeStyle = `rgba(10,25,45,${0.3 * a})`; g.lineWidth = 0.8; g.beginPath(); g.arc(x, y + d.r * 0.15, d.r, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        }
        return wipe;
      }
      return { frame, reset, droplets: () => glass.length };
    }
  };
})();
