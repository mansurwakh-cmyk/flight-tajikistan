/* photo.js — version 5.00: photo mode. The flight stands still, the HUD is hidden, and the player chooses camera,
   time of day, weather and zoom, turns the view by dragging and takes a picture. */
(function () {
  'use strict';
  const F = window.FST, $ = id => document.getElementById(id);
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    photoB: T('Реҷаи аксгирӣ', 'Фоторежим', 'Photo mode'), shoot: T('Акс гирифтан', 'Снимок', 'Take picture'), share: T('Фиристодан / нигоҳ доштан', 'Поделиться / сохранить', 'Share / save'),
    holdSave: T('Барои нигоҳ доштан аксро дароз пахш кунед', 'Чтобы сохранить, удерживайте снимок', 'Touch and hold the picture to save it'), closeB: T('Пӯшидан', 'Закрыть', 'Close'), zoomL: T('Наздик', 'Зум', 'Zoom')
  });
  const CAMS = ['orbit', 'chase', 'wing', 'engine', 'tail', 'cockpit', 'cabin', 'cinema', 'tower'];
  const P = F.photo = { active: false };
  let before = null, env = null, shot = null;

  P.open = function (o) { // o: { world, done() }
    const fl = F.flight; if (!fl.active) return;
    env = o; P.active = true; fl.paused = true;
    const w = o.world;
    before = { cam: fl.cam, hour: w.env.hour, mode: w.env.mode };
    $('hud').classList.add('hidden'); $('photo').classList.remove('hidden'); $('photoShot').classList.add('hidden');
    fl.setCamera('orbit', true);
    const sel = (el, list, value, on) => { el.textContent = ''; for (const [v, label] of list) { const x = document.createElement('option'); x.value = v; x.textContent = label; el.appendChild(x); } el.value = value; el.onchange = () => on(el.value); };
    sel($('phCam'), CAMS.map(c => [c, F.t('cam_' + c)]), 'orbit', v => { fl.setCamera(v, true); $('phZoom').value = 0; });
    const apply = () => { w.setEnvironment($('phWx').value, +$('phHour').value); w.snapWeather(); };
    sel($('phWx'), ['clear', 'cloudy', 'rain', 'snow', 'fog', 'storm'].map(k => [k, F.t(k)]), w.env.weather, apply);
    $('phHour').value = w.env.hour; $('phHour').oninput = apply;
    let last = 0; $('phZoom').value = 0; $('phZoom').oninput = () => { const v = +$('phZoom').value; fl.zoom(Math.pow(1.25, last - v)); last = v; };
    $('phShoot').textContent = '📸 ' + F.t('shoot'); $('phClose').textContent = '✕';
    $('phShoot').onclick = take; $('phClose').onclick = close;
  };
  /* the picture of the 3D view, without any buttons; returns a data: URL */
  P.capture = function (world, canvas) {
    world.scene.render();
    return canvas.toDataURL('image/jpeg', 0.92);
  };
  async function take() {
    shot = P.capture(env.world, $('view'));
    F.audio.click();
    $('phImg').src = shot; $('photoShot').classList.remove('hidden');
    let file = null;
    try { file = new window.File([await (await fetch(shot)).blob()], 'flight-' + Date.now() + '.jpg', { type: 'image/jpeg' }); } catch (e) { /* no File support */ }
    const canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    $('phShare').classList.toggle('hidden', !canShare);
    $('phShare').textContent = F.t('share'); $('phHint').textContent = canShare ? '' : F.t('holdSave'); $('phBack').textContent = F.t('closeB');
    $('phShare').onclick = () => navigator.share({ files: [file] }).catch(() => {});
    $('phBack').onclick = () => $('photoShot').classList.add('hidden');
  }
  function close() {
    const fl = F.flight, w = env.world;
    P.active = false; $('photo').classList.add('hidden'); $('photoShot').classList.add('hidden');
    w.setEnvironment(before.mode === 'auto' ? 'auto' : before.mode, before.hour); w.snapWeather();
    if (fl.active) { $('hud').classList.remove('hidden'); fl.setCamera(before.cam, true); env.done(); }
  }
})();
