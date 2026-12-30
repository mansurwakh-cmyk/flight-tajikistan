/* packsui.js — the download screen for region packs (packs.js does the work). */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    downloads: T('БОРГИРӢ', 'ЗАГРУЗКИ', 'DOWNLOADS'),
    pkIntro: T('Бастаҳои минтақавӣ релефи дақиқтар ва биноҳои воқеии деҳаҳоро илова мекунанд. Пас аз боргирӣ бе интернет кор мекунанд. Онҳо танҳо маълумотанд ва бо SHA-256 санҷида мешаванд.', 'Региональные пакеты добавляют более точный рельеф и настоящие здания сёл. После загрузки работают без интернета. Это только данные, они проверяются по SHA-256.', 'Region packs add finer terrain and the real buildings of villages. Once downloaded they work offline. They are data only and are checked against SHA-256.'),
    pkGet: T('Боргирӣ', 'Скачать', 'Download'), pkPause: T('Таваққуф', 'Пауза', 'Pause'), pkResume: T('Идома', 'Продолжить', 'Resume'), pkCancel: T('Бекор', 'Отмена', 'Cancel'), pkDelete: T('Нест кардан', 'Удалить', 'Delete'), pkUpdate: T('Навсозӣ', 'Обновить', 'Update'), pkAgain: T('Аз нав кӯшиш кардан', 'Повторить', 'Try again'),
    pkNone: T('Боргирӣ нашудааст', 'Не установлен', 'Not installed'), pkOn: T('Насб шудааст', 'Установлен', 'Installed'), pkOld: T('Навсозӣ ҳаст', 'Есть обновление', 'Update available'), pkPaused: T('Таваққуф шудааст', 'На паузе', 'Paused'), pkLoading: T('Боргирӣ меравад', 'Загружается', 'Downloading'),
    pkBld: T('бино', 'зданий', 'buildings'), pkUsed: T('Бастаҳо ҷой гирифтаанд', 'Пакеты занимают', 'Packs use'), pkFree: T('Ҷои холӣ барои барнома', 'Свободно для приложения', 'Free for the app'), pkUnknown: T('номаълум', 'неизвестно', 'unknown'),
    pkRefresh: T('Рӯйхатро нав кардан', 'Обновить список', 'Refresh the list'), pkNoList: T('Рӯйхати бастаҳо дастрас нест. Интернетро санҷед.', 'Список пакетов недоступен. Проверьте интернет.', 'The pack list cannot be reached. Check the internet connection.'),
    pkSure: T('Боз ламс кунед', 'Нажмите ещё раз', 'Tap again'), pkVolatile: T('Ин дастгоҳ захираи доимӣ намедиҳад: бастаҳо то пӯшидани барнома мемонанд.', 'Это устройство не даёт постоянного хранилища: пакеты останутся до закрытия приложения.', 'This device gives no permanent storage: packs last until the app is closed.'),
    pk_network: T('Хатои шабака', 'Ошибка сети', 'Network error'), pk_checksum: T('Файл вайрон расид (санҷиш нагузашт)', 'Файл повреждён (не прошёл проверку)', 'Damaged file (checksum failed)'), pk_storage: T('Ҷой намерасад', 'Не хватает места', 'Not enough space'), pk_oldSystem: T('Ин версияи система бастаҳоро кушода наметавонад (iOS 16.4+ лозим)', 'Эта версия системы не распакует пакеты (нужна iOS 16.4+)', 'This system version cannot unpack packs (iOS 16.4+ needed)'), pk_broken: T('Баста хонда намешавад', 'Пакет не читается', 'The pack cannot be read')
  });
  const MB = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';

  /* ctx: { h, btn, header, rerender, toast, t, isOpen(), worldChanged() } */
  F.packsScreen = function (ctx) {
    const { h, btn, header, rerender, t } = ctx, core = F.packsCore;
    let manager = null, latest = [], dirty = false, volatile = false, listError = false, shownKey = '', nodes = new Map(), sure = null, free = null;

    function applyNow() {
      if (F.flight.active) { dirty = true; return; } // the ground must not move under a flying aircraft
      dirty = false; geo.setPacks(latest); ctx.worldChanged();
    }
    async function boot() {
      let store = null;
      try { store = core.idbStore(); await store.get('index'); } catch (e) { store = core.memoryStore(); volatile = true; }
      manager = core.create({ store, fetch: (u, o) => fetch(u, o), base: F.config.packs, apply: list => { latest = list; applyNow(); }, changed: update });
      await manager.init();
    }
    async function refresh() {
      if (!manager) return;
      listError = false;
      try { await manager.refresh(); } catch (e) { listError = !manager.list().length; }
      await manager.addPublished(F.online.catalog && F.online.catalog.pack);
      if (ctx.isOpen()) rerender();
    }
    const measure = () => { const s = navigator.storage; if (!s || !s.estimate) return; s.estimate().then(e => { if (e.quota) { free = Math.max(0, e.quota - (e.usage || 0)); update(); } }).catch(() => {}); };

    /* the parts of a card that change while a download runs are rewritten in place, so the list does not jump */
    const stateKey = () => manager.list().map(p => { const s = manager.status(p.id); return p.id + s.state + s.installed + s.update; }).join();
    function lines(p) {
      const s = manager.status(p.id), pct = s.total ? Math.round(s.got / s.total * 100) : 0;
      const what = s.state === 'downloading' ? t('pkLoading') + ' ' + pct + '% · ' + MB(s.got) + ' / ' + MB(s.total) + ' · ' + MB(s.speed) + '/s'
        : s.state === 'paused' ? t('pkPaused') + ' ' + pct + '% · ' + MB(s.got) + ' / ' + MB(s.total)
          : s.state === 'error' ? '⚠︎ ' + t('pk_' + (s.error || 'broken')) : s.state === 'installed' ? '✓ ' + t('pkOn') : s.state === 'update' ? '↑ ' + t('pkOld') : t('pkNone');
      return { s, pct: s.state === 'installed' ? 100 : pct, what };
    }
    function update() {
      if (!manager || !ctx.isOpen()) return;
      if (stateKey() !== shownKey) return rerender();
      for (const [id, n] of nodes) { const p = manager.entry(id); if (!p) continue; const l = lines(p); n.what.textContent = l.what; n.bar.style.width = l.pct + '%'; }
      const used = document.getElementById('pkUsed'); if (used) used.textContent = storageLine();
    }
    const storageLine = () => t('pkUsed') + ': ' + MB(manager.installedBytes()) + ' · ' + t('pkFree') + ': ' + (free == null ? t('pkUnknown') : MB(free));
    function twice(key, label, action) { return btn(sure === key ? t('pkSure') : label, () => { if (sure !== key) { sure = key; return rerender(); } sure = null; action(); }, 'small'); }
    const start = id => { manager.download(id).then(() => { measure(); if (manager.status(id).state === 'error') ctx.toast('⚠︎ ' + t('pk_' + manager.status(id).error)); }); };

    function card(p) {
      const l = lines(p), s = l.s, bar = h('i'); bar.style.width = l.pct + '%';
      const what = h('p', { class: 'pkState' }, l.what);
      nodes.set(p.id, { what, bar });
      const actions = [];
      if (s.state === 'none') actions.push(btn('⬇︎ ' + t('pkGet'), () => start(p.id), 'gold'));
      if (s.state === 'downloading') actions.push(btn('⏸ ' + t('pkPause'), () => manager.pause(p.id)), btn('✕ ' + t('pkCancel'), () => manager.cancel(p.id), 'small'));
      if (s.state === 'paused') actions.push(btn('▶︎ ' + t('pkResume'), () => start(p.id), 'gold'), btn('✕ ' + t('pkCancel'), () => manager.cancel(p.id), 'small'));
      if (s.state === 'error') actions.push(btn('↻ ' + t('pkAgain'), () => start(p.id), 'gold'), btn('✕ ' + t('pkCancel'), () => manager.cancel(p.id), 'small'));
      if (s.state === 'update') actions.push(btn('↑ ' + t('pkUpdate'), () => start(p.id), 'gold'));
      if (s.installed && s.state !== 'downloading') actions.push(twice('del:' + p.id, '🗑 ' + t('pkDelete'), () => manager.remove(p.id).then(measure)));
      return h('div', { class: 'card pack' + (s.installed ? ' sel' : ''), 'data-pack': p.id }, h('h3', {}, F.L(p.name)),
        h('p', {}, p.desc ? F.L(p.desc) : ''), h('p', {}, MB(p.size) + ' · ' + (p.buildings || 0).toLocaleString('en-US') + ' ' + t('pkBld')),
        h('div', { class: 'prog' }, bar), what, h('div', { class: 'row' }, actions));
    }
    let asked = false;
    function view() {
      if (!manager) return [header(t('downloads')), h('div', { class: 'card' }, t('loading'))];
      if (!asked) { asked = true; refresh(); measure(); }
      nodes = new Map(); shownKey = stateKey();
      return [header(t('downloads')),
        h('div', { class: 'card' }, h('p', {}, t('pkIntro')), h('p', { id: 'pkUsed' }, storageLine()), volatile ? h('p', { class: 'tag' }, t('pkVolatile')) : null, listError ? h('p', { class: 'tag' }, t('pkNoList')) : null,
          h('div', { class: 'row' }, btn('↻ ' + t('pkRefresh'), () => { refresh(); measure(); }, 'small'))),
        h('div', { class: 'cards' }, manager.list().map(card))];
    }
    return { boot, view, flush: () => { if (dirty) applyNow(); }, leave: () => { asked = false; sure = null; }, manager: () => manager };
  };
})();
