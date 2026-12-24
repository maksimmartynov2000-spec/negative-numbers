// ===================== Окно «Настройки» =====================
// Сверху — SET_TOP (здесь появятся языки: функция → готовая карточка), тема, «Дополнительно» и версия.
// Строка «Дополнительно» открывает свой экран: SET_PAGES = { страница: { title, view } }, «Назад» возвращает в список.
const SET_TOP = [];
const setCard = (html) => '<div class="card meacc">' + html + '</div>';
const setBtn = (act, text, cls) => '<button type="button" class="btn wide ' + (cls || '') + '" data-act="' + act + '">' + text + '</button>';
const SET_PAGES = {
  code: { title: SET_T.code, view: (p, d) => {
    if (!p.cloud) return setCard('<p>' + SET_T.codeNone + '</p>' + setBtn('hintgo', SET_T.codeEnter, 'primary'));
    const code = showCloudCode(p.cloud.code);
    return setCard('<p>' + SET_T.codeWhat + '</p>' + (d.show ? '<p><b id="myCode">' + code + '</b></p>' : setBtn('codeshow', SET_T.codeShow)))
      + setCard('<p>' + SET_T.otherWhat + '</p>' + (d.other ? codeField(d) : setBtn('codeother', SET_T.other)))
      + setCard('<p>' + SET_T.offWhat + '</p>' + (d.off ? '<p>' + SET_T.offAgain(code) + '</p><div class="next">' + setBtn('codeoff', SET_T.offYes, 'danger') + setBtn('codekeep', SET_T.offNo) + '</div>' : setBtn('codeoffask', SET_T.off, 'danger')));
  } },
  move: { title: SET_T.move, view: () => setCard('<p>' + SET_T.moveOut + '</p>' + setBtn('share', SET_T.moveSend))
    + setCard('<p>' + SET_T.moveIn(APP.code) + '</p>' + setBtn('paste', SET_T.movePaste)) },
  copies: { title: SET_T.copies, view: () => {
    const bak = store.get('bak', []);
    return setCard('<p>' + SET_T.copiesWhat + '</p>' + (bak.length ? '<div class="plist">' + bak.slice().reverse().map((b, i) => '<button type="button" class="btn wide" data-act="restore" data-i="' + (bak.length - 1 - i) + '"><span>' + new Date(b.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '</span><span class="small">' + esc(b.why) + '</span></button>').join('') + '</div>' : '<p>Копий пока нет.</p>'));
  } },
  add: { title: SET_T.add, view: (p, d) => setCard('<p>' + SET_T.addWhat + '</p><div class="row"><input class="text" id="inNew" type="text" aria-label="Имя ученика" maxlength="40" enterkeyhint="done" placeholder="Имя ученика" value="' + esc(d.name || '') + '" style="flex:1"><button type="button" class="btn primary" data-act="addok">Добавить</button></div>') },
};
SHEETS.settings = (p, d) => {
  const page = SET_PAGES[d.page];
  if (page) return sheetHead(page.title, 'setback') + page.view(p, d);
  const theme = store.get('theme', 'auto');
  return sheetHead(SET_T.title) + SET_TOP.map((f) => f(p)).join('')
    + setCard('<h3>Тема оформления</h3><div><div class="seg" role="group">' + [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, n]) => '<button type="button" data-theme-set="' + k + '" aria-pressed="' + (theme === k) + '">' + n + '</button>').join('') + '</div></div>')
    + setCard('<h3>' + SET_T.more + '</h3><div class="plist">' + Object.keys(SET_PAGES).map((k) => '<button type="button" class="btn wide" data-act="setpage" data-page="' + k + '"><span>' + SET_PAGES[k].title + '</span><span class="small" aria-hidden="true">›</span></button>').join('') + '</div>')
    + '<p class="small" style="text-align:center;margin:0">Версия ' + esc(VERSION) + ' · <button type="button" class="btn ghost" data-act="upd" style="min-height:44px;font-size:14px">проверить обновление</button></p>';
};
function setPage(page) { openSheet('settings', page ? { page } : {}); }

// ---------- код прогресса: вставить ----------
SHEETS.paste = (p, d) => {
  let h = sheetHead('Вставить код', p ? 'pasteback' : '') + '<p class="small" style="margin:0">Вставьте сообщение с кодом прогресса целиком — приложение само найдёт код (он начинается с ' + APP.code + ').</p>'
    + '<textarea class="text" id="inCode" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="' + APP.code + '…">' + esc(d.text || '') + '</textarea>'
    + '<button type="button" class="btn primary wide" data-act="readcode">Прочитать код</button>';
  if (d.err) h += '<div class="fb no">' + esc(d.err) + '</div>';
  const c = d.prof;
  if (c) {
    const ct = totals(c);
    // тот же ученик — то же имя; прогресс разных аккаунтов не смешиваем, поэтому чужой аккаунт не предлагаем
    const fits = (x) => !accOf(x) || !accOf(c) || accOf(x) === accOf(c);
    const all = profileList().filter((x) => x.name.toLowerCase() === c.name.toLowerCase() && fits(x));
    const exact = accOf(c) ? all.filter((x) => accOf(x) === accOf(c)) : [];
    const twins = exact.length ? exact : all;
    const full = (x) => esc(x.name) + (accOf(x) ? ' · ' + accName(x) : '');
    const last = Object.keys(c.days).sort().pop();
    h += '<div class="card"><h3>В коде: ' + full(c) + '</h3><p>' + tasksWord(ct.n) + ', верно ' + ct.ok + ', освоено тем: ' + ct.m + (last ? '. Последнее занятие — ' + dayText(last) : '') + '.</p></div>';
    for (const same of twins) {
      const st = totals(same);
      h += '<div class="card"><h3>Сейчас на устройстве: ' + full(same) + '</h3><p>' + tasksWord(st.n) + ', верно ' + st.ok + ', освоено тем: ' + st.m + '. Прогресс объединится: по каждой теме останется более новое состояние, ничего не пропадёт. Перед этим приложение сохранит копию.</p></div>'
        + '<button type="button" class="btn primary big wide" data-act="merge" data-id="' + same.id + '">Объединить с «' + full(same) + '»</button>';
    }
    if (!twins.length) {
      h += '<button type="button" class="btn primary big wide" data-act="addcode">Добавить ученика «' + esc(c.name) + '»</button>';
      if (p && fits(p)) h += '<button type="button" class="btn wide" data-act="merge" data-id="' + p.id + '">Объединить с текущим — «' + full(p) + '»</button>';
    }
  }
  return h;
};
function readCode(text) {
  try { UI.sheet.data = { text, prof: unpackCode(text) }; } catch (err) { UI.sheet.data = { text, err: normCloudCode(text) ? ENTRY_T.isPersonal : err.message }; }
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
  codeoff: (b, p) => { sameCode(p).forEach(cloudDrop); saveDb(); setPage('code'); show(); toast(SET_T.offDone, 3500); },
  addok: () => { const n = ($('#inNew').value || '').trim(); if (!n) return; addProfile(n); closeSheet(); go({ view: null, tab: 'prog' }); toast('Добавлен ученик ' + n); },
  restore: (b) => {
    const bak = store.get('bak', [])[+b.dataset.i];
    if (!bak || !confirm('Вернуть копию от ' + new Date(bak.at).toLocaleString('ru-RU') + '? Текущее состояние сохранится отдельной копией.' + (Object.values(DB.profiles).some((x) => x.cloud) ? ' То, что уже сохранено в облаке, добавится снова.' : ''))) return;
    backup('перед возвратом копии');
    const was = DB.profiles;
    store.set('db', bak.db); loadDb(); cloudAfterRestore(was); saveDb(); cloudAll('force'); closeSheet(); go({ view: null, tab: 'prog' }); toast('Копия возвращена');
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
    closeSheet(); go({ view: null, tab: 'prog' }); toast('Добавлен ученик ' + c.name);
  },
  merge: (b) => {
    const c = UI.sheet.data.prof, dst = DB.profiles[b.dataset.id];
    backup('перед загрузкой кода');
    mergeProfile(dst, c); cloudPaste(dst, c); DB.cur = dst.id; saveDb();
    if (dst.cloud) cloudSync(dst);
    closeSheet(); go({ view: null, tab: 'prog' }); toast('Прогресс объединён');
  },
});
