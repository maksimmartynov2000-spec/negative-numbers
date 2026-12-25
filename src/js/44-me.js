// ===================== Окно «Ученик» =====================
// Имя, три числа, аккаунты кода (или поле для личного кода), другие ученики. Остальное — в «Настройках» (46-settings.js). Без правок для всех тренажёров.
// Переключение только меняет, какой профиль на экране: прогресс не переносится и не смешивается.
const sameCode = (p) => (p.cloud ? Object.values(DB.profiles).filter((x) => x.cloud && x.cloud.code === p.cloud.code) : [p]);
const accLists = {};  // код → его аккаунты на сервере (null — сервер ещё без аккаунтов); только на время работы приложения
let accFail = false;  // список спросить не вышло
let meAsk = 0, meWait = false; // открываем аккаунт: номер запроса — выбрали другое или закрыли окно, ответ уже не нужен
// профиль аккаунта a на этом устройстве: подключённый или отключённый
const accHere = (code, a) => cloudTwin(code, a) || cloudBack(code, a);

function meOpen() {
  openSheet('me');
  const p = me();
  if (!p.cloud) return;
  for (const x of sameCode(p)) if (x === p || x.cloud.dirty || x.cloud.err) cloudSync(x, 'force'); // вместо кнопки «Сохранить сейчас»
  if (ACCS.some((a) => !accHere(p.cloud.code, a))) accAsk(p.cloud.code);
}
async function accAsk(code) {
  accFail = false;
  const r = await cloudAccounts(code);
  if (r.ok) accLists[code] = r.list; else accFail = true;
  if (sheetIdle()) refreshSheet();
}
// в окне ничего не вводят: его можно перерисовать и закрыть на обновление
const sheetTyping = () => { const a = document.activeElement; return !!a && a.matches('input, textarea') && $('#sheet').contains(a); };
const sheetIdle = () => {
  const s = UI.sheet;
  return !!s && (s.kind === 'me' || s.kind === 'settings') && !s.data.rename && !s.data.other && !s.data.text && !s.data.name && !sheetTyping();
};
// пришёл ответ облака: обновить то, что на экране, но задание под пальцами не трогать
cloudShown = (changed) => {
  if (sheetIdle()) refreshSheet();
  if (changed && me() && !UI.view) { const y = window.scrollY; show(); window.scrollTo(0, y); }
};

const codeField = (d) => '<div class="row"><input class="text" id="inCloud" type="text" aria-label="' + U('meCode') + '" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="ABCD-2345" value="' + esc(d.text || '') + '"' + (UI.linking ? ' disabled' : '') + ' style="flex:1">'
  + '<button type="button" class="btn primary" data-act="cloudok"' + (UI.linking ? ' disabled' : '') + '>' + (U(UI.linking ? 'checking' : 'enLogin')) + '</button></div>'
  + (d.err ? '<div class="fb no" role="alert">' + esc(d.err) + '</div>' : '');
function cloudLine(c) {
  if (c.err && c.err !== 'net') return '<p class="small bad" id="cloudLine">' + esc(cloudErr(c.err)) + '</p>';
  const later = c.err === 'net' || (c.dirty && navigator.onLine === false);
  return '<p class="small" id="cloudLine">' + U(later ? 'meLater' : c.dirty || !c.at ? 'meSaving' : 'savedCloud') + '</p>';
}
function accRows(p, d) {
  const code = p.cloud.code, list = accLists[code];
  return ACCS.map((a) => {
    const x = accHere(code, a), n = x ? totals(x).n : list && list[a] ? list[a].n : 0;
    const right = x === p ? '<span class="pill g">' + U('now') + '</span>'
      : '<span class="small">' + (d.wait === a && meWait ? U('meOpening') : n ? tasksWord(n) : x || list ? U('meEmpty') : list === null ? '' : accFail ? U('meUnknown') : '…') + '</span>';
    return '<button type="button" class="btn wide" data-act="meacc" data-acc="' + a + '"' + (x === p ? ' aria-current="true"' : '') + '><span>' + accTitle(a) + '</span>' + right + '</button>';
  }).join('');
}
// другие ученики: другой код или без кода. Аккаунты одного кода и имени — одной строкой, открывается тот, где занимались последним
function otherRows(p) {
  const code = p.cloud && p.cloud.code, groups = new Map();
  for (const x of profileList()) {
    if (x === p || (code && ACCS.some((a) => accHere(code, a) === x))) continue;
    const key = x.cloud ? x.cloud.code + x.name : x.id;
    groups.set(key, (groups.get(key) || []).concat(x));
  }
  const last = (x) => Math.max(0, ...Object.values(x.topics).map((r) => r.t));
  return [...groups.values()].map((g) => {
    const top = g.reduce((a, b) => (last(b) > last(a) ? b : a));
    return '<button type="button" class="btn wide" data-act="switch" data-id="' + top.id + '"><span class="who">' + esc(top.name) + g.map((x) => (accOf(x) ? '<span class="pill a' + accOf(x) + '">' + accName(x) + '</span>' : '')).join('') + '</span>'
      + (g.length > 1 ? '' : '<span class="small">' + tasksWord(totals(top).n) + '</span>') + '</button>';
  }).join('');
}
SHEETS.me = (p, d) => {
  const t = totals(p), others = otherRows(p);
  const stat = (v, text) => '<div class="stat"><b>' + v + '</b><span>' + text + '</span></div>';
  return '<div class="sh-head"><h2>' + esc(p.name) + (!p.cloud && p.left ? ' ' + accPill(p) : '')
    + (d.rename ? '' : ' <button type="button" class="btn ghost" data-act="rename" aria-label="' + U('rename') + '">' + U('meRename') + '</button>') + '</h2>'
    + '<button type="button" class="sh-x" data-act="close" aria-label="' + U('closeX') + '">✕</button></div>'
    + (d.rename ? '<div class="row"><input class="text" id="inRen" type="text" aria-label="' + U('name') + '" maxlength="40" enterkeyhint="done" value="' + esc(d.name === undefined ? p.name : d.name) + '" style="flex:1"><button type="button" class="btn primary" data-act="renok">' + U('save') + '</button></div>' : '')
    + '<div class="stats">' + stat(t.n, U('tasksW', { n: t.n })) + stat(t.n ? pctText(t.ok, t.n) : '—', U('statRight')) + stat(t.m, U('topicsDone', { n: APP.topics() })) + '</div>'
    + (p.cloud ? '<div class="card meacc" id="cloud"><h3>' + U('accTitle') + '</h3><div class="plist">' + accRows(p, d) + '</div>' + (d.err ? '<div class="fb no" role="alert">' + esc(d.err) + '</div>' : '') + cloudLine(p.cloud) + '</div>'
      : '<div class="card meacc" id="cloud"><h3>' + U('meCode') + '</h3><p>' + U('meWhy') + '</p>' + codeField(d) + '</div>')
    + (others ? '<div class="card meacc" id="others"><h3>' + U('meOthers') + '</h3><div class="plist">' + others + '</div></div>' : '');
};
function meGo(x) {
  meAsk++; meWait = false;
  DB.cur = x.id; saveDb(); closeSheet(); go({ view: null, tab: 'prog', task: null, answered: null, mixRes: null });
  toast(accOf(x) ? accSay('accDoneMove', { name: x.name, a: accOf(x) }) : U('nowIs', { name: x.name }), 3500);
  cloudSync(x);
}
// Касание аккаунта: есть на устройстве — сразу он; нет — открываем по тому же коду отдельным профилем с тем же именем
async function meSwitch(a) {
  const d = UI.sheet.data, p = me(), code = p.cloud.code, twin = cloudTwin(code, a);
  d.err = '';
  if (twin === p) return;
  if (twin) { meGo(twin); return; }
  if (meWait && d.wait === a) return;
  const ask = ++meAsk, still = () => ask === meAsk && !!UI.sheet && UI.sheet.data === d && me() === p && !!p.cloud && p.cloud.code === code;
  d.wait = a; meWait = true; refreshSheet();
  let r = {};
  if (!accLists[code]) { // сервер без аккаунтов молча отдал бы «Самостоятельно» — сначала убедиться, что они есть
    const l = await cloudAccounts(code);
    if (l.ok) accLists[code] = l.list;
    if (!l.ok) r = { err: sameErr(l.error) }; else if (!l.list) r = { err: U('accErrOld') };
  }
  if (!r.err && still()) r = await cloudOpen(p.name, code, a, still);
  if (ask !== meAsk) return;
  meWait = false;
  if (!still()) return;
  if (r.p) { meGo(r.p); return; }
  d.err = r.err || U('accErrBusy'); refreshSheet();
}

ENTER.inRen = 'renok';
Object.assign(ACTS, {
  meacc: (b) => meSwitch(+b.dataset.acc),
  switch: (b) => { if (b.dataset.id !== DB.cur) meGo(DB.profiles[b.dataset.id]); },
  rename: () => { UI.sheet.data = { rename: true }; refreshSheet(); $('#inRen').focus(); },
  renok: (b, p) => {
    const n = ($('#inRen').value || '').trim().slice(0, 40);
    if (!n) return;
    const all = new Set(sameCode(p));
    if (p.cloud) for (const a of ACCS) { const x = accHere(p.cloud.code, a); if (x) all.add(x); }
    all.forEach((x) => { x.name = n; }); // аккаунты одного кода — один ученик
    saveDb(); UI.sheet.data = {}; refreshSheet(); show();
  },
});
// набранное в окнах не теряется, когда окно перерисовывается
function sheetInput(el) {
  if (!UI.sheet) return;
  if (el.id === 'inCloud') UI.sheet.data.text = el.value; else if (el.id === 'inRen' || el.id === 'inNew') UI.sheet.data.name = el.value;
}
