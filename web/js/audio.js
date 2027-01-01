/* audio.js — synthesized sound (WebAudio): engines following N2 and thrust, air, rain, rolling and brakes,
   gear, flap and wiper motors, warnings, thunder, radio; spoken call-outs through the browser's voices. */
(function () {
  'use strict';
  const F = window.FST;
  let ctx = null, master = null, N = null, lastWarn = 0, noise = null, prev = null, spoken = false;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function noiseBuffer() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * 0.08) * 0.985; d[i] = last * 2.5 + (Math.random() * 2 - 1) * 0.12; }
    return b;
  }
  function voice(source, filterType, freq, q) {
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; source.connect(f); f.connect(g); g.connect(master);
    return { f: f.frequency, g: g.gain, src: source };
  }
  const loop = () => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(0, Math.random()); return s; };
  const osc = (type, freq) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.start(); return o; };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination); noise = noiseBuffer();
    N = {
      roar: voice(loop(), 'lowpass', 300), whine: voice(osc('sawtooth', 100), 'lowpass', 2200), fan: voice(osc('triangle', 60), 'lowpass', 600),
      wind: voice(loop(), 'bandpass', 900), rain: voice(loop(), 'highpass', 3000), roll: voice(loop(), 'lowpass', 140), brake: voice(osc('sawtooth', 1900), 'bandpass', 2100, 9),
      motor: voice(osc('sawtooth', 120), 'bandpass', 600, 3), wiper: voice(loop(), 'bandpass', 500, 2)
    };
  }
  function tone(freq, dur, vol, when, type, slide) {
    if (!ctx) return; const t = ctx.currentTime + (when || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.linearRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
  }
  function burst(dur, vol, type, freq, when) {
    if (!ctx) return; const t = ctx.currentTime + (when || 0), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.08, dur / 4)); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur);
  }

  /* spoken text. There is no Tajik system voice, so Tajik is read by a Russian voice with its letters mapped. */
  function speak(text, radio, say) {
    if (!F.audio.enabled || !F.audio.voice || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const own = say || F.lang, lang = own === 'en' ? 'en-US' : 'ru-RU';
    const said = own === 'tj' ? text.replace(/[ӣӯҳқғҷӢӮҲҚҒҶ]/g, c => ({ 'ӣ': 'и', 'ӯ': 'у', 'ҳ': 'х', 'қ': 'к', 'ғ': 'г', 'ҷ': 'дж', 'Ӣ': 'И', 'Ӯ': 'У', 'Ҳ': 'Х', 'Қ': 'К', 'Ғ': 'Г', 'Ҷ': 'Дж' })[c]) : text;
    const u = new window.SpeechSynthesisUtterance(said); u.lang = lang; u.rate = radio ? 1.12 : 1; u.pitch = radio ? 0.85 : 1.05; u.volume = 0.9;
    window.speechSynthesis.speak(u);
  }
  const CALL = { stall: 'Stall', pullup: 'Pull up', windshear: 'Wind shear', sink: 'Sink rate', gearW: 'Too low, gear', flapsW: 'Too low, flaps', bankW: 'Bank angle', configW: 'Configuration' };
  function callout(text) {
    if (!F.audio.enabled || !F.audio.voice || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const u = new window.SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 1.25; u.pitch = 0.9; window.speechSynthesis.speak(u);
  }

  F.audio = {
    init() {
      init();
      if (!spoken && window.speechSynthesis && window.SpeechSynthesisUtterance) { spoken = true; const u = new window.SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } // iOS needs a first utterance from a touch
    },
    enabled: true, voice: true,
    /* state: { s, rain, inside: 'deck' | 'cabin' | null, wiper, braking } or null for silence */
    update(state) {
      if (!ctx) return;
      const t = ctx.currentTime, set = (p, v) => { if (Number.isFinite(v)) p.setTargetAtTime(v, t, 0.1); };
      if (!state || !F.audio.enabled) { for (const k in N) set(N[k].g, 0); prev = null; return; }
      const s = state.s, prop = !!s.spec.prop, e = s.engine, n2 = s.n2, four = s.spec.engines === 4;
      const damp = state.inside === 'deck' ? 0.5 : state.inside === 'cabin' ? 0.65 : 1;
      set(N.roar.f, 110 + e * 950); set(N.roar.g, (n2 * 0.1 + e * 0.55) * damp * (four ? 1.2 : 1));
      set(N.whine.f, prop ? 45 + n2 * 60 + e * 70 : n2 * n2 * 900 + e * 500); set(N.whine.g, (prop ? 0.14 : 0.012 + e * 0.022) * Math.min(1, n2 * 2.2) * damp);
      set(N.fan.f, prop ? 20 + n2 * 70 + e * 30 : 30 + e * 160); set(N.fan.g, n2 * (prop ? 0.22 : 0.07) * damp);
      set(N.wind.f, 420 + s.tas * 5); set(N.wind.g, Math.min(0.36, (s.tas / 250) ** 2 * (1 + s.gearPos * 0.6 + s.spoilerPos * 0.7 + s.flapPos / 60)) * damp);
      set(N.rain.g, state.rain * (state.inside ? 0.16 : 0.1));
      set(N.roll.f, 70 + s.gs * 3); set(N.roll.g, s.onGround ? clamp(s.gs / 45, 0, 1) * 0.55 * (F.physics.pavedAt(s.lat, s.lon) ? 1 : 2) : 0);
      set(N.brake.g, state.braking ? clamp(s.gs / 60, 0, 1) * 0.03 : 0);
      const gearMoving = s.gearPos > 0.005 && s.gearPos < 0.995, flapMoving = Math.abs(s.flapPos - F.physics.FLAPS[s.flaps].deg) > 0.2;
      set(N.motor.f, gearMoving ? 190 : 135); set(N.motor.g, (gearMoving ? 0.13 : flapMoving ? 0.075 : 0) * (state.inside ? 1 : 0.7));
      set(N.wiper.g, state.wiper && state.inside === 'deck' ? Math.abs(Math.cos(t * 3.4)) * 0.12 : 0);
      if (prev) {
        if (prev.gear && !gearMoving) { tone(70, 0.25, 0.5); burst(0.2, 0.2, 'lowpass', 400); } // gear locks
        if (prev.flap && !flapMoving) tone(120, 0.1, 0.18);
      }
      prev = { gear: gearMoving, flap: flapMoving };
    },
    gear() { if (ctx && F.audio.enabled) { burst(0.5, 0.25, 'lowpass', 700); tone(90, 0.3, 0.35); } },
    lever() { if (ctx && F.audio.enabled) { tone(230, 0.06, 0.18, 0, 'square'); tone(140, 0.08, 0.14, 0.05, 'square'); } },
    warn(id) {
      if (!ctx || !F.audio.enabled || ctx.currentTime - lastWarn < 1.6) return;
      lastWarn = ctx.currentTime;
      if (id === 'stall') for (let i = 0; i < 8; i++) burst(0.07, 0.5, 'bandpass', 260, i * 0.1); // stick shaker
      else if (id === 'overspeed') for (let i = 0; i < 6; i++) burst(0.05, 0.4, 'highpass', 2500, i * 0.09); // clacker
      else if (id === 'pullup' || id === 'windshear') { tone(500, 0.35, 0.3, 0, 'sawtooth', 900); tone(500, 0.35, 0.3, 0.4, 'sawtooth', 900); }
      else { tone(880, 0.18, 0.2, 0, 'square'); tone(660, 0.18, 0.2, 0.2, 'square'); }
      if (CALL[id]) callout(CALL[id]);
    },
    callout, speak,
    chime() { if (F.audio.enabled) { tone(988, 0.6, 0.18); tone(784, 0.9, 0.18, 0.35); } },
    radio() { if (F.audio.enabled) { burst(0.18, 0.2, 'bandpass', 2200); tone(1500, 0.06, 0.1, 0.02, 'square'); tone(1200, 0.06, 0.08, 0.1, 'square'); } },
    click() { if (F.audio.enabled) tone(520, 0.05, 0.08, 0, 'triangle'); },
    thud(hard) { if (F.audio.enabled) { tone(hard ? 55 : 90, hard ? 0.7 : 0.25, hard ? 0.9 : 0.4); burst(hard ? 0.6 : 0.22, hard ? 0.5 : 0.22, 'lowpass', 500); } },
    screech() { if (F.audio.enabled) { burst(0.28, 0.2, 'bandpass', 2600); burst(0.22, 0.14, 'bandpass', 1900, 0.06); } },
    thunder(delay) { if (F.audio.enabled) { burst(2.8, 0.7, 'lowpass', 150, delay); burst(1.2, 0.3, 'lowpass', 420, delay); burst(2.2, 0.35, 'lowpass', 90, delay + 0.9); } },
    stopSpeech() { if (window.speechSynthesis) window.speechSynthesis.cancel(); }
  };
})();
