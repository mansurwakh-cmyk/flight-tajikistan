/* people.js — the human characters: pilots, cabin crew, passengers, ground and terminal staff.
   Jointed figures built from a few shared shapes drawn as coloured instances, so a whole hall of
   people costs only a handful of draw calls. Faces +z; feet at y = 0. Actions: stand, walk, run,
   sit, talk, carry, work, wave. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const PI = Math.PI;
  const SKIN = ['#e8bd99', '#d9a57c', '#c68c62', '#b0774f', '#8d5a3b'];
  const HAIR = ['#15100d', '#241710', '#3b2414', '#5a3a1e', '#8a8680'];
  const TOPS = ['#c2483a', '#2f7d6b', '#d9c9a0', '#5a4a8a', '#27468c', '#e8e4da', '#3c3f46', '#b36a2e', '#7a2f4f', '#4f86c6', '#5f7d3a', '#d9a93a'];
  const LEGS = ['#1f2329', '#2b3550', '#4a4038', '#6b6f76', '#31425a', '#20242c'];
  const BAGS = ['#1b1d22', '#8a2f2a', '#27468c', '#3f5f3a', '#7a5a2e', '#5a5e68', '#0f6b73'];
  const NAVY = '#141c33', GOLD = '#d9ae3c', WHITE = '#f2f2ee', HIVIS = '#d6ee1c', SILVER = '#c9ced4', DARK = '#15161a';

  /* a repeatable random stream, so the same person looks the same every time */
  const stream = seed => { let s = (seed * 2654435761 + 12345) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  /* what a character wears and carries; pure data, used by the builder and testable without 3D */
  function describe(opts) {
    opts = opts || {};
    const r = stream(opts.seed || 1), role = opts.role || 'passenger';
    const d = { role, female: opts.female != null ? !!opts.female : r() < 0.48, child: !!opts.child || (role === 'passenger' && r() < 0.08), skin: pick(r, SKIN), hair: pick(r, HAIR.slice(0, 4)), height: 1, top: pick(r, TOPS), legs: pick(r, LEGS), shoes: DARK, style: 'short', luggage: null, bag: pick(r, BAGS), accent: opts.accent || GOLD, stripes: 0 };
    d.height = d.child ? 0.64 + r() * 0.1 : (d.female ? 0.93 : 0.99) + r() * 0.08;
    const old = !d.child && r() < 0.12; if (old) d.hair = HAIR[4];
    if (d.female) d.style = d.child ? 'long' : pick(r, ['long', 'bun', 'scarf', 'short', 'long', 'scarf']);
    else d.style = d.child ? 'short' : pick(r, ['short', 'short', 'short', 'bald', 'tubeteika']);
    d.skirt = d.female && r() < 0.4;
    d.scarf = pick(r, TOPS);
    if (role === 'passenger') d.luggage = opts.luggage !== undefined ? opts.luggage : d.child ? (r() < 0.5 ? 'backpack' : null) : pick(r, ['suitcase', 'suitcase', 'backpack', 'handbag', 'suitcase', null]);
    if (role === 'captain' || role === 'fo') Object.assign(d, { top: NAVY, legs: NAVY, skirt: false, style: d.female ? 'bun' : 'short', hat: 'peaked', stripes: role === 'captain' ? 4 : 3, height: 0.99 + r() * 0.05, child: false, luggage: opts.luggage || null });
    if (role === 'crew') Object.assign(d, { luggage: opts.luggage || null, top: opts.colour || '#0f7a5a', legs: d.female ? d.skin : NAVY, skirt: d.female, style: d.female ? 'bun' : 'short', hat: d.female ? 'pillbox' : null, child: false, height: d.female ? 0.97 : 1.01 });
    if (role === 'ground') Object.assign(d, { top: '#1d2a4d', legs: '#1d2a4d', skirt: false, style: 'short', hat: 'helmet', vest: HIVIS, child: false, height: 1 + r() * 0.05 });
    if (role === 'security') Object.assign(d, { top: '#2a4a7a', legs: NAVY, skirt: false, style: d.female ? 'bun' : 'short', hat: 'cap', child: false });
    if (role === 'vendor') Object.assign(d, { apron: pick(r, ['#7a2f4f', '#2f7d6b', '#b36a2e']), style: d.female ? 'scarf' : 'tubeteika', child: false });
    if (role === 'desk') Object.assign(d, { top: opts.colour || '#1457a8', legs: NAVY, style: d.female ? 'bun' : 'short', child: false });
    return d;
  }

  /* joint angles for an action at time t; negative x turns a limb forwards */
  function pose(action, t, phase) {
    const p = { hipY: 0, lean: 0, head: 0, nod: 0, hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [-0.12, -0.12], out: [0.08, -0.08] };
    const s = t + (phase || 0);
    if (action === 'walk' || action === 'carry') {
      const w = s * 5.6, a = Math.sin(w);
      p.hip = [-a * 0.45, a * 0.45]; p.knee = [Math.max(0, Math.cos(w)) * 0.75, Math.max(0, -Math.cos(w)) * 0.75]; p.hipY = Math.abs(Math.cos(w)) * 0.03 - 0.01; p.lean = 0.05;
      if (action === 'carry') { p.arm = [-0.45, -0.45]; p.elbow = [-1.15, -1.15]; } else { p.arm = [a * 0.34, -a * 0.34]; p.elbow = [-0.25, -0.25]; }
    } else if (action === 'run') {
      const w = s * 9, a = Math.sin(w);
      p.hip = [-a * 0.85 - 0.15, a * 0.85 - 0.15]; p.knee = [0.35 + Math.max(0, Math.cos(w)) * 1.3, 0.35 + Math.max(0, -Math.cos(w)) * 1.3]; p.arm = [a * 0.9, -a * 0.9]; p.elbow = [-1.4, -1.4]; p.lean = 0.24; p.hipY = Math.abs(Math.cos(w)) * 0.08 - 0.04;
    } else if (action === 'sit') {
      p.hip = [-PI / 2, -PI / 2]; p.knee = [PI / 2, PI / 2]; p.arm = [-0.3, -0.3]; p.elbow = [-0.95, -0.95]; p.head = Math.sin(s * 0.37) * 0.5; p.nod = Math.max(0, Math.sin(s * 0.21)) * 0.28; p.lean = -0.06; p.hipY = -0.36;
    } else if (action === 'talk') {
      p.arm = [0, -0.45 + Math.sin(s * 2.7) * 0.16]; p.elbow = [-0.15, -1.25 + Math.sin(s * 4.1) * 0.35]; p.nod = Math.sin(s * 3.3) * 0.08; p.head = Math.sin(s * 0.9) * 0.22;
    } else if (action === 'work') {
      p.lean = 0.3 + Math.sin(s * 1.7) * 0.08; p.arm = [-0.85 + Math.sin(s * 4) * 0.22, -0.85 - Math.sin(s * 4) * 0.22]; p.elbow = [-0.7, -0.7]; p.knee = [0.18, 0.18]; p.hip = [-0.12, -0.12]; p.nod = 0.2;
    } else if (action === 'wave') {
      const w = Math.sin(s * 3); p.arm = [-2.5 - w * 0.35, -2.5 - w * 0.35]; p.elbow = [-0.35 - w * 0.45, -0.35 - w * 0.45]; p.out = [0.35, -0.35];
    } else { // stand: breathe, shift, look around
      p.lean = Math.sin(s * 1.6) * 0.012; p.head = Math.sin(s * 0.43) * 0.45; p.arm = [Math.sin(s * 0.8) * 0.04, -Math.sin(s * 0.8) * 0.04];
    }
    return p;
  }

  function create(scene) {
    const B = G.BABYLON;
    const mat = new B.StandardMaterial('people', scene); mat.diffuseColor = new B.Color3(1, 1, 1); mat.specularColor = new B.Color3(0.05, 0.05, 0.05); mat.emissiveColor = new B.Color3(0, 0, 0);
    const colours = {}, colour = hex => colours[hex] || (colours[hex] = B.Color4.FromColor3(B.Color3.FromHexString(hex), 1));
    const sources = {};
    function source(kind) {
      if (sources[kind]) return sources[kind];
      const m = kind === 'capsule' ? B.MeshBuilder.CreateCapsule('pp_capsule', { height: 1, radius: 0.3, tessellation: 8, capSubdivisions: 3 }, scene)
        : kind === 'sphere' ? B.MeshBuilder.CreateSphere('pp_sphere', { diameter: 1, segments: 8 }, scene)
          : kind === 'cyl' ? B.MeshBuilder.CreateCylinder('pp_cyl', { height: 1, diameter: 1, tessellation: 10 }, scene)
            : kind === 'cone' ? B.MeshBuilder.CreateCylinder('pp_cone', { height: 1, diameterTop: 0.7, diameterBottom: 1, tessellation: 10 }, scene)
              : B.MeshBuilder.CreateBox('pp_box', { size: 1 }, scene);
      m.material = mat; m.registerInstancedBuffer('color', 4); m.instancedBuffers.color = colour('#ffffff'); m.isVisible = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
      return (sources[kind] = m);
    }
    const node = (parent, x, y, z) => { const n = new B.TransformNode('pj', scene); n.parent = parent; n.position.set(x, y, z); return n; };

    function make(opts) {
      const d = describe(opts), parts = [];
      const root = new B.TransformNode('person', scene); if (opts && opts.parent) root.parent = opts.parent;
      /* sx, sy, sz are the finished sizes in metres */
      const part = (kind, parent, col, sx, sy, sz, x, y, z) => {
        const i = source(kind).createInstance('p'); i.parent = parent; i.position.set(x || 0, y || 0, z || 0);
        i.scaling.set(kind === 'capsule' ? sx / 0.6 : sx, sy, kind === 'capsule' ? sz / 0.6 : sz); i.instancedBuffers.color = colour(col); i.isPickable = false; parts.push(i); return i;
      };
      const body = node(root, 0, 0, 0); body.scaling.setAll(d.height);
      const hips = node(body, 0, 0.9, 0), torso = node(hips, 0, 0.02, 0), head = node(torso, 0, 0.62, 0);
      const wide = d.female ? 0.32 : 0.39;
      part('capsule', torso, d.top, wide, 0.62, 0.23, 0, 0.29, 0);
      part('box', hips, d.legs === d.skin ? d.top : d.legs, wide * 0.84, 0.16, 0.2, 0, 0.0, 0);
      if (d.skirt) part('cone', hips, d.role === 'crew' ? d.top : d.legs === d.skin ? d.top : d.legs, wide * 1.08, 0.46, 0.3, 0, -0.2, 0);
      part('cyl', torso, d.skin, 0.09, 0.09, 0.09, 0, 0.58, 0);
      part('sphere', head, d.skin, 0.2, 0.25, 0.22, 0, 0.08, 0);
      part('sphere', head, DARK, 0.028, 0.022, 0.02, -0.042, 0.1, 0.105); part('sphere', head, DARK, 0.028, 0.022, 0.02, 0.042, 0.1, 0.105);
      part('sphere', head, d.skin, 0.035, 0.05, 0.045, 0, 0.065, 0.112);
      if (d.style === 'scarf') { part('sphere', head, d.scarf, 0.25, 0.25, 0.25, 0, 0.12, -0.028); part('box', head, d.scarf, 0.2, 0.2, 0.06, 0, -0.01, -0.1); }
      else if (d.style !== 'bald') {
        part('sphere', head, d.hair, 0.215, 0.18, 0.23, 0, 0.145, -0.022);
        if (d.style === 'long') part('box', head, d.hair, 0.2, 0.28, 0.08, 0, 0.0, -0.095);
        if (d.style === 'bun') part('sphere', head, d.hair, 0.11, 0.11, 0.11, 0, 0.09, -0.135);
        if (d.style === 'tubeteika') { part('cyl', head, DARK, 0.19, 0.06, 0.2, 0, 0.225, -0.01); part('cyl', head, WHITE, 0.194, 0.012, 0.204, 0, 0.21, -0.01); }
      }
      if (d.hat === 'peaked') { part('cyl', head, NAVY, 0.25, 0.07, 0.26, 0, 0.235, -0.005); part('cyl', head, d.accent, 0.235, 0.022, 0.245, 0, 0.205, -0.005); part('box', head, DARK, 0.18, 0.016, 0.09, 0, 0.19, 0.125); part('box', head, d.accent, 0.045, 0.03, 0.01, 0, 0.215, 0.122); }
      if (d.hat === 'pillbox') { part('cyl', head, d.top, 0.15, 0.065, 0.15, 0.03, 0.225, -0.01); part('cyl', head, d.accent, 0.153, 0.015, 0.153, 0.03, 0.205, -0.01); }
      if (d.hat === 'cap') { part('cyl', head, NAVY, 0.22, 0.07, 0.23, 0, 0.215, -0.005); part('box', head, NAVY, 0.15, 0.015, 0.09, 0, 0.19, 0.12); }
      if (d.hat === 'helmet') { part('sphere', head, WHITE, 0.25, 0.16, 0.27, 0, 0.2, 0); part('box', head, DARK, 0.05, 0.1, 0.08, -0.115, 0.08, 0); part('box', head, DARK, 0.05, 0.1, 0.08, 0.115, 0.08, 0); }
      /* collar, tie and details of uniforms */
      if (d.role === 'captain' || d.role === 'fo' || d.role === 'desk' || d.role === 'security') {
        part('box', torso, WHITE, 0.11, 0.18, 0.02, 0, 0.45, 0.112); part('box', torso, DARK, 0.035, 0.2, 0.022, 0, 0.42, 0.116);
      }
      if (d.role === 'captain' || d.role === 'fo') {
        part('box', torso, d.accent, 0.08, 0.03, 0.014, -0.09, 0.42, 0.116); // wings
        for (const sx of [-1, 1]) { part('box', torso, DARK, 0.11, 0.03, 0.1, sx * 0.15, 0.55, 0); for (let k = 0; k < d.stripes; k++) part('box', torso, d.accent, 0.014, 0.034, 0.102, sx * (0.11 + k * 0.025), 0.551, 0); }
      }
      if (d.role === 'crew') { part('box', torso, d.accent, 0.13, 0.05, 0.02, 0, 0.53, 0.108); part('box', torso, d.accent, 0.05, 0.12, 0.02, 0.03, 0.46, 0.115); part('box', torso, GOLD, 0.045, 0.02, 0.012, -0.08, 0.42, 0.115); }
      if (d.vest) { part('box', torso, d.vest, wide * 1.02, 0.42, 0.25, 0, 0.3, 0); part('box', torso, SILVER, wide * 1.04, 0.045, 0.254, 0, 0.19, 0); part('box', torso, SILVER, wide * 1.04, 0.045, 0.254, 0, 0.36, 0); }
      if (d.apron) part('box', torso, d.apron, wide * 0.8, 0.55, 0.02, 0, 0.16, 0.125);

      const arm = [-1, 1].map(sx => {
        const sh = node(torso, sx * (wide / 2 + 0.045), 0.5, 0), el = node(sh, 0, -0.29, 0);
        part('capsule', sh, d.top, 0.095, 0.34, 0.095, 0, -0.14, 0);
        part('capsule', el, d.role === 'passenger' && d.female ? d.top : d.role === 'ground' ? '#1d2a4d' : d.top, 0.08, 0.3, 0.08, 0, -0.12, 0);
        part('sphere', el, d.skin, 0.075, 0.09, 0.06, 0, -0.3, 0);
        /* marshalling wands */
        if (opts && opts.wands) part('cyl', el, '#ff7a10', 0.05, 0.36, 0.05, 0, -0.47, 0);
        return { sh, el };
      });
      const leg = [-1, 1].map(sx => {
        const hip = node(hips, sx * 0.095, -0.03, 0), knee = node(hip, 0, -0.43, 0);
        part('capsule', hip, d.skirt ? d.skin : d.legs, d.female ? 0.125 : 0.14, 0.48, 0.14, 0, -0.21, 0);
        part('capsule', knee, d.skirt ? d.skin : d.legs, 0.11, 0.46, 0.11, 0, -0.2, 0);
        part('box', knee, d.shoes, 0.11, 0.075, 0.24, 0, -0.405, 0.045);
        return { hip, knee };
      });

      /* a soft patch on the floor where there are no real shadows */
      if (opts && opts.shadow) part('cyl', root, opts.shadow, 0.5 * d.height, 0.004, 0.42 * d.height, 0, 0.006, 0);

      /* luggage */
      let trolley = null, hasBag = !!d.luggage;
      const carried = parts.length;
      if (d.luggage === 'suitcase') {
        trolley = node(body, 0.34, 0, -0.3);
        part('box', trolley, d.bag, 0.34, 0.5, 0.2, 0, 0.33, 0); part('box', trolley, SILVER, 0.02, 0.42, 0.02, -0.08, 0.76, 0.03); part('box', trolley, SILVER, 0.02, 0.42, 0.02, 0.08, 0.76, 0.03); part('box', trolley, DARK, 0.19, 0.03, 0.04, 0, 0.96, 0.03);
        for (const sx of [-0.13, 0.13]) part('sphere', trolley, DARK, 0.07, 0.07, 0.07, sx, 0.04, 0);
      } else if (d.luggage === 'backpack') { part('box', torso, d.bag, 0.27, 0.36, 0.15, 0, 0.32, -0.175); part('box', torso, DARK, 0.2, 0.12, 0.16, 0, 0.22, -0.19); }
      else if (d.luggage === 'handbag') { part('box', arm[0].el, d.bag, 0.1, 0.2, 0.26, -0.03, -0.45, 0); part('box', arm[0].el, DARK, 0.02, 0.1, 0.12, -0.03, -0.32, 0); }

      const bags = parts.slice(carried);
      let shown = -1;
      const person = {
        root, desc: d, parts, action: 'stand', phase: (opts && opts.seed || 1) % 97 * 0.37, box: null,
        /* t in seconds; the action can be given each time */
        animate(t, action) {
          const a = action || person.action; person.action = a;
          const p = pose(a, t, person.phase);
          hips.position.y = 0.9 + p.hipY; torso.rotation.x = p.lean; head.rotation.y = p.head; head.rotation.x = p.nod;
          leg.forEach((l, i) => { l.hip.rotation.x = p.hip[i]; l.knee.rotation.x = p.knee[i]; });
          arm.forEach((m, i) => { m.sh.rotation.x = p.arm[i]; m.sh.rotation.z = -p.out[i]; m.el.rotation.x = p.elbow[i]; });
          if (trolley && hasBag) { const rolling = a === 'walk' || a === 'run'; if (rolling) { arm[1].sh.rotation.x = 0.45; arm[1].el.rotation.x = -0.1; } trolley.position.z = rolling ? -0.34 : -0.1; trolley.rotation.x = rolling ? 0.22 : 0; }
          if (a === 'carry') { if (!person.box) person.box = part('box', torso, '#8a5a2b', 0.42, 0.26, 0.32, 0, 0.16, 0.36); person.box.setEnabled(true); } else if (person.box) person.box.setEnabled(false);
        },
        /* turn smoothly towards a heading (radians, 0 = +z) */
        face(heading, dt) { let diff = ((heading - root.rotation.y + PI * 3) % (PI * 2)) - PI; root.rotation.y += dt == null ? diff : Math.max(-dt * 7, Math.min(dt * 7, diff)); },
        /* luggage can be checked in, put on a belt or picked up again */
        luggage(on) { if (on === undefined) return hasBag; if (on === hasBag || !d.luggage) return hasBag; hasBag = on; for (const i of bags) i.setEnabled(on); return hasBag; },
        show(on) { if (shown !== (on ? 1 : 0)) { shown = on ? 1 : 0; root.setEnabled(on); } },
        dispose() { for (const i of parts) i.dispose(); root.dispose(); }
      };
      person.animate(0);
      return person;
    }
    return { make, dispose() { for (const k in sources) sources[k].dispose(); mat.dispose(); } };
  }

  /* one set of shared shapes per 3D scene */
  const made = new Map();
  function of(scene) { let f = made.get(scene); if (!f) { f = create(scene); made.set(scene, f); } return f; }

  F.people = { create, of, describe, pose };
  if (typeof module !== 'undefined') module.exports = F.people;
})(typeof window !== 'undefined' ? window : globalThis);
