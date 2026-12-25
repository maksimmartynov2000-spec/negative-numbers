// ===================== Окно «Настройки» =====================
// Сверху языки, тема, установка на экран (42-setup.js; в тренажёре без языков их нет), «Дополнительно» и версия.
// Строка открывает свой экран: SET_PAGES = { страница: { title: ключ фразы, view } }, «Назад» возвращает в список. apart — экрана нет
// в «Дополнительно», на него ведёт своя кнопка. Без правок для всех тренажёров.
// Пока профиля нет (идёт вход), «Дополнительно» не показывается: языки и тему сменить уже можно.
// Причина копии хранится по-русски, как в прежних версиях; на экране — на языке интерфейса
const WHY = { 'копия за день': 'whyDay', 'перед загрузкой кода': 'whyCode', 'перед подключением облака': 'whyCloud', 'перед сменой аккаунта': 'whyMove', 'перед возвратом копии': 'whyBack' };
const setCard = (html) => '<div class="card meacc">' + html + '</div>';
const setBtn = (act, text, cls) => '<button type="button" class="btn wide ' + (cls || '') + '" data-act="' + act + '">' + text + '</button>';
const SET_PAGES = {
  code: { title: 'meCode', view: (p, d) => {
    if (!p.cloud) return setCard('<p>' + U('setCodeNone') + '</p>' + setBtn('hintgo', U('enterCode'), 'primary'));
    const code = showCloudCode(p.cloud.code);
    return setCard('<p>' + U('setCodeWhat') + '</p>' + (d.show ? '<p><b id="myCode">' + code + '</b></p>' : setBtn('codeshow', U('showCode'))))
      + setCard('<p>' + U('setOtherWhat') + '</p>' + (d.other ? codeField(d) : setBtn('codeother', U('setOther'))))
      + setCard('<p>' + U('setOffWhat') + '</p>' + (d.off ? '<p>' + U('setOffAgain', { mine: code }) + '</p><div class="next">' + setBtn('codeoff', U('disconnect'), 'danger') + setBtn('codekeep', U('setOffNo')) + '</div>' : setBtn('codeoffask', U('setOff'), 'danger')));
  } },
  move: { title: 'setMove', view: () => setCard('<p>' + U('setMoveOut') + '</p>' + setBtn('share', U('setMoveSend')))
    + setCard('<p>' + U('setMoveIn') + '</p>' + setBtn('paste', U('setMovePaste'))) },
  copies: { title: 'setCopies', view: () => {
    const bak = store.get('bak', []);
    return setCard('<p>' + U('setCopiesWhat') + '</p>' + (bak.length ? '<div class="plist">' + bak.slice().reverse().map((b, i) => '<button type="button" class="btn wide" data-act="restore" data-i="' + (bak.length - 1 - i) + '"><span>' + whenText(b.at) + '</span><span class="small">' + esc(WHY[b.why] ? U(WHY[b.why]) : b.why) + '</span></button>').join('') + '</div>' : '<p>' + U('noCopies') + '</p>'));
  } },
  add: { title: 'setAdd', view: (p, d) => setCard('<p>' + U('setAddWhat') + '</p><div class="row"><input class="text" id="inNew" type="text" aria-label="' + U('studentName') + '" maxlength="40" enterkeyhint="done" placeholder="' + U('studentName') + '" value="' + esc(d.name || '') + '" style="flex:1"><button type="button" class="btn primary" data-act="addok">' + U('add') + '</button></div>') },
  install: { title: 'instTitle', apart: true, view: () => installHtml(myDevice()) },
};
SHEETS.settings = (p, d) => {
  const page = SET_PAGES[d.page];
  if (page) return sheetHead(U(page.title), 'setback') + page.view(p, d);
  const theme = store.get('theme', 'auto');
  return sheetHead(U('settings')) + (APP.langs ? langCards() : '')
    + setCard('<h3>' + U('theme') + '</h3><div><div class="seg" role="group">' + [['auto', U('themeAuto')], ['light', U('themeLight')], ['dark', U('themeDark')]].map(([k, n]) => '<button type="button" data-theme-set="' + k + '" aria-pressed="' + (theme === k) + '">' + n + '</button>').join('') + '</div></div>')
    + (APP.langs ? installRow() : '')
    + (p ? setCard('<h3>' + U('setMore') + '</h3><div class="plist">' + Object.keys(SET_PAGES).filter((k) => !SET_PAGES[k].apart).map((k) => '<button type="button" class="btn wide" data-act="setpage" data-page="' + k + '"><span>' + U(SET_PAGES[k].title) + '</span><span class="small" aria-hidden="true">›</span></button>').join('') + '</div>') : '')
    + '<p class="small" style="text-align:center;margin:0">' + U('version', { n: esc(VERSION) }) + ' · <button type="button" class="btn ghost" data-act="upd" style="min-height:44px;font-size:14px">' + U('checkUpd') + '</button></p>';
};
function setPage(page) { openSheet('settings', page ? { page } : {}); }

// ---------- код прогресса: вставить ----------
SHEETS.paste = (p, d) => {
  let h = sheetHead(U('paste'), p ? 'pasteback' : '') + '<p class="small" style="margin:0">' + U('pasteNote') + '</p>'
    + '<textarea class="text" id="inCode" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="' + APP.code + '…">' + esc(d.text || '') + '</textarea>'
    + '<button type="button" class="btn primary wide" data-act="readcode">' + U('readCode') + '</button>';
  if (d.err) h += '<div class="fb no">' + esc(d.err) + '</div>';
  const c = d.prof;
  if (c) {
    const ct = totals(c), stat = (x) => U('codeStat', { tasks: tasksWord(x.n), ok: x.ok, n: x.m });
    // тот же ученик — то же имя; прогресс разных аккаунтов не смешиваем, поэтому чужой аккаунт не предлагаем
    const fits = (x) => !accOf(x) || !accOf(c) || accOf(x) === accOf(c);
    const all = profileList().filter((x) => x.name.toLowerCase() === c.name.toLowerCase() && fits(x));
    const exact = accOf(c) ? all.filter((x) => accOf(x) === accOf(c)) : [];
    const twins = exact.length ? exact : all;
    const full = (x) => esc(x.name) + (accOf(x) ? ' · ' + accName(x) : '');
    const last = Object.keys(c.days).sort().pop();
    h += '<div class="card"><h3>' + U('inCode', { name: full(c) }) + '</h3><p>' + sentences(stat(ct), last && U('codeLast', { d: dayText(last) })) + '</p></div>';
    for (const same of twins) {
      h += '<div class="card"><h3>' + U('onDevice', { name: full(same) }) + '</h3><p>' + sentences(stat(totals(same)), U('mergeNote')) + '</p></div>'
        + '<button type="button" class="btn primary big wide" data-act="merge" data-id="' + same.id + '">' + U('mergeWith', { name: full(same) }) + '</button>';
    }
    if (!twins.length) {
      h += '<button type="button" class="btn primary big wide" data-act="addcode">' + U('addFrom', { name: esc(c.name) }) + '</button>';
      if (p && fits(p)) h += '<button type="button" class="btn wide" data-act="merge" data-id="' + p.id + '">' + U('mergeCur', { name: full(p) }) + '</button>';
    }
  }
  return h;
};
function readCode(text) {
  try { UI.sheet.data = { text, prof: unpackCode(text) }; } catch (err) { UI.sheet.data = { text, err: normCloudCode(text) ? U('enIsPersonal') : err.message }; }
  refreshSheet();
}

ENTER.inNew = 'addok';
Object.assign(ACTS, {
  setpage: (b) => setPage(b.dataset.page),
  setback: () => setPage(''),
  codeshow: () => { UI.sheet.data = { page: 'code', show: true }; refreshSheet(); },
  codeother: () => { UI.sheet.data = { page: 'code', other: true }; refreshSheet(); $('#inCloud').focus(); },
  codeoffask: () => { UI.sheet.data = { page: 'code', off: true }; refreshSheet(); },
  codekeep: () => setPage('code'),
  // код — у ученика, а не у аккаунта: отключаются все его аккаунты на этом устройстве, прогресс каждого остаётся в своём профиле
  codeoff: (b, p) => { sameCode(p).forEach(cloudDrop); saveDb(); setPage('code'); show(); toast(U('setOffDone'), 3500); },
  addok: () => { const n = ($('#inNew').value || '').trim(); if (!n) return; addProfile(n); closeSheet(); go({ view: null, tab: 'prog' }); toast(U('added', { name: n })); },
  restore: (b) => {
    const bak = store.get('bak', [])[+b.dataset.i];
    if (!bak || !confirm(sentences(U('confirmRestore', { d: dateText(bak.at) }), Object.values(DB.profiles).some((x) => x.cloud) && U('confirmRestoreCloud')))) return;
    backup('перед возвратом копии');
    const was = DB.profiles;
    store.set('db', bak.db); loadDb(); cloudAfterRestore(was); saveDb(); cloudAll('force'); closeSheet(); go({ view: null, tab: 'prog' }); toast(U('restored'));
  },
  upd: () => updManual(),
  paste: () => { openSheet('paste'); setTimeout(() => { const t = $('#inCode'); if (t) t.focus(); }, 50); },
  pasteback: () => setPage('move'),
  readcode: () => readCode($('#inCode').value),
  addcode: () => {
    const c = UI.sheet.data.prof;
    if (me()) backup('перед загрузкой кода'); else entryEnd();
    c.id = newProfile(c.name).id; c.imp = true;
    DB.profiles[c.id] = c; DB.cur = c.id; saveDb();
    closeSheet(); go({ view: null, tab: 'prog' }); toast(U('added', { name: c.name }));
  },
  merge: (b) => {
    const c = UI.sheet.data.prof, dst = DB.profiles[b.dataset.id];
    backup('перед загрузкой кода');
    mergeProfile(dst, c); cloudPaste(dst, c); DB.cur = dst.id; saveDb();
    if (dst.cloud) cloudSync(dst);
    closeSheet(); go({ view: null, tab: 'prog' }); toast(U('merged'));
  },
});
