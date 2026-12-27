/* menuscene.js — what is behind the menus: Dushanbe airport at work, seen by a slowly moving camera. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const V = (x, y, z) => new BABYLON.Vector3(x, y, z);
  /* camera shots in the airport frame: camera from → to, looking from → to; 'runway' follows the departing aircraft */
  const SHOTS = [
    { dur: 16, from: [196, 26, -330], to: [200, 20, -170], look: [330, 6, -120], lookTo: [330, 6, 40] },
    { dur: 17, from: [-105, 7, 150], to: [-75, 16, 40], look: 'runway' }, // camera flies alongside the departing aircraft
    { dur: 15, from: [-260, 190, -620], to: [-40, 150, -380], look: [340, 0, -40], lookTo: [330, 0, 140] },
    { dur: 14, from: [266, 10, 250], to: [252, 7, 268], look: [204, 4, 305], lookTo: [208, 4, 302] },
    { dur: 15, from: [640, 90, 520], to: [610, 70, 250], look: [360, 20, 240], lookTo: [350, 20, 90] }
  ];
  let world, terrain, settings, time = 0, shot = 0, shotT = 0;

  F.menuScene = {
    init(w, tr, s) { world = w; terrain = tr; settings = s; },
    jump(i) { shot = i % SHOTS.length; shotT = SHOTS[shot].dur * 0.5; }, // used by the screenshot check
    frame(dt, loaded) {
      time += dt; shotT += dt;
      const a = geo.airports[0], o = F.ops.toGeo(a, 200, 0), sh = SHOTS[shot];
      if (shotT > sh.dur) { shot = (shot + 1) % SHOTS.length; shotT = 0; }
      world.menuMode = true; world.reserved = null;
      /* the sun travels across the day, slowly */
      world.env.hour = 7 + ((8.6 + time * 0.012) % 11.6);
      const alt = a.elev + 30;
      terrain.update(o.lat, o.lon, alt, loaded ? 6 : 40);
      world.update(o.lat, o.lon, alt, 30, dt, time, [2, 0]);
      const h = a.hdg * geo.D2R, place = p => { const dx = p[0] - 200, dz = p[2]; return V(dx * Math.cos(h) + dz * Math.sin(h), a.elev + p[1], -dx * Math.sin(h) + dz * Math.cos(h)); };
      const k = Math.min(1, shotT / sh.dur), e = k * k * (3 - 2 * k), mix = (p, q) => p.map((v, i) => v + ((q || p)[i] - v) * e);
      let look = sh.look;
      let from = mix(sh.from, sh.to);
      if (look === 'runway') { const ap = world.airportObject(a.id); look = (ap && ap.runway) || [0, 6, -a.len / 2 + 60]; from = [look[0] + from[0], look[1] * 0.75 + from[1], look[2] + from[2]]; }
      else look = mix(sh.look, sh.lookTo);
      const cam = world.camera; cam.rotationQuaternion = null; cam.updateUpVectorFromRotation = false; cam.upVector = V(0, 1, 0); cam.minZ = 1.5; cam.fov = 0.85;
      cam.position.copyFrom(place(from)); cam.setTarget(place(look));
      cam.rotation.y -= 0.24; // keep the subject clear of the menu on the left
    }
  };
})();
