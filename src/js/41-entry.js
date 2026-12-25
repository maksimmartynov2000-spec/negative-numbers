// ===================== Первое открытие: языки → установка → личный код → аккаунт → имя =====================
// Пока на устройстве нет ни одного профиля, вместо приложения идёт эта цепочка. Введённое сохраняется сразу (ключ entry):
// закрыли посреди входа или приложение обновилось — продолжится с того же места.
// Без правок для всех тренажёров. Новый экран — ещё одна строка в ENTRY_STEPS в нужном месте: { id, skip, then, view }.
// Экраны языков и установки рисует 42-setup.js; в тренажёре без языков (APP.langs = false) их нет. Установка — до кода:
// на iPhone данные Safari и значка раздельны, и введённое в Safari со значка не видно.
// skip — когда экран не нужен; then — на нём не начинают, только приходят с предыдущего.
// Кнопки переходят через entryGo(±1) и ничего не знают о соседях.
const ENTRY_STEPS = [
  { id: 'lang', skip: () => !LANG.first, view: entryLang },
  { id: 'install', then: true, skip: () => !APP.langs || myDevice().steps === 'installed', view: entryInstall },
  { id: 'code', skip: () => false, view: entryCode },
  { id: 'acc', then: true, skip: (e) => !e.code || !e.list, view: entryAcc }, // без кода и на прежнем сервере выбирать нечего
  { id: 'name', then: true, skip: () => false, view: entryName },
];
// text — что набрано в поле кода; code — принятый сервером код; list — его аккаунты; accs — выбранные; name — имя
let ENTRY = null;
let entryAsk = 0;    // номер запроса: ушли с экрана — ответ уже не нужен
let entryWait = false, entryErr = ''; // entryErr — ключ фразы: язык могут сменить и на экране с ошибкой
function entryState() {
  if (ENTRY) return ENTRY;
  const s = store.get('entry', null) || {}, str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const e = { step: s.step, text: str(s.text, 200), code: normCloudCode(s.code), list: null, accs: [], name: str(s.name, 40) };
  if (e.code && s.list && typeof s.list === 'object') { e.list = {}; for (const a of ACCS) { const r = s.list[a]; e.list[a] = r && r.n > 0 && r.ok >= 0 ? { n: r.n, ok: r.ok, day: Number.isInteger(r.day) ? r.day : null } : null; } }
  if (Array.isArray(s.accs)) e.accs = ACCS.filter((a) => s.accs.includes(a));
  const st = ENTRY_STEPS.find((x) => x.id === e.step);
  if (LANG.first || !st || st.skip(e) || (e.step === 'name' && e.code && !e.accs.length)) e.step = ENTRY_STEPS.find((x) => !x.then && !x.skip(e)).id;
  return (ENTRY = e);
}
const entrySave = () => store.set('entry', ENTRY);
function entryGo(d) {
  const e = entryState();
  let i = ENTRY_STEPS.findIndex((x) => x.id === e.step) + d;
  while (ENTRY_STEPS[i] && ENTRY_STEPS[i].skip(e)) i += d;
  if (i >= ENTRY_STEPS.length) { entryDone(); return; }
  if (i < 0) return;
  e.step = ENTRY_STEPS[i].id; entryErr = ''; entrySave(); go();
}
function viewEntry() {
  const e = entryState();
  return '<div class="start" data-step="' + e.step + '">' + ENTRY_STEPS.find((x) => x.id === e.step).view(e) + '</div>';
}
const entryErrHtml = () => (entryErr ? '<div class="fb no" role="alert">' + esc(U(entryErr)) + '</div>' : '');

function entryCode(e) {
  return '<div class="logo">' + APP.name + '</div>'
    + '<p class="lead">' + APP.lead() + '</p>'
    + '<div class="card entry"><h3>' + U('enCodeTitle') + '</h3><p>' + U('enCodeHint') + '</p>'
    + '<input class="text" id="inLogin" type="text" aria-label="' + U('enCodeTitle') + '" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="ABCD-2345" value="' + esc(e.text) + '"' + (entryWait ? ' disabled' : '') + '>'
    + entryErrHtml()
    + '<button type="button" class="btn primary big wide" data-act="login"' + (entryWait ? ' disabled' : '') + '>' + U(entryWait ? 'checking' : 'enLogin') + '</button>'
    + '<button type="button" class="btn ghost" data-act="nocode">' + U('enNoCode') + '</button></div>'
    + '<div class="card">' + APP.demo() + '</div>';
}
function entryAcc(e) {
  const full = ACCS.filter((a) => e.list[a]);
  return '<div class="card entry"><h3>' + U('enAccTitle') + '</h3><p>' + U('enAccHint') + '</p><div class="accs">'
    + ACCS.map((a) => '<button type="button" class="btn wide acc" data-act="loginacc" data-acc="' + a + '"><b>' + accTitle(a) + '</b><span class="small">' + esc(accInfo(e.list[a])) + '</span></button>').join('') + '</div>'
    + (full.length > 1 ? '<button type="button" class="btn primary wide" data-act="loginall">' + U('accAll', { k: full.length }) + '</button><p class="small">' + U('accAllHint') + '</p>' : '')
    + '<button type="button" class="btn ghost" data-act="loginback">' + U('otherCode') + '</button></div>';
}
function entryName(e) {
  return '<div class="card entry"><h3>' + U('whoName') + '</h3>'
    + (e.code ? '<p class="who">' + U(e.accs.length > 1 ? 'enAccMany' : 'accLine') + ' ' + e.accs.map((a) => '<span class="pill a' + a + '">' + accTitle(a) + '</span>').join('') + '</p>' : '')
    + '<p>' + U(e.code ? 'enNameCloud' : 'whoNote') + '</p>'
    + '<input class="text" id="inName" type="text" aria-label="' + U('whoName') + '" autocomplete="given-name" maxlength="40" placeholder="' + U('name') + '" enterkeyhint="go" value="' + esc(e.name) + '">'
    + '<button type="button" class="btn primary big wide" data-act="start">' + U('start') + '</button>'
    + (e.code ? '' : '<p class="small">' + U('enLocal') + '</p>')
    + '<button type="button" class="btn ghost" data-act="loginback">' + U('back') + '</button></div>'
    // код прогресса — не личный код: он на экране «без кода», со своим объяснением
    + (e.code ? '' : '<div class="card entry"><p>' + U('enProgHint') + '</p><button type="button" class="btn wide" data-act="paste">' + U('haveCode') + '</button></div>');
}

// Набранное сохраняется с каждой буквой
function entryInput(el) {
  if (me() || !ENTRY) return;
  if (el.id === 'inLogin') ENTRY.text = el.value.slice(0, 200); else if (el.id === 'inName') ENTRY.name = el.value.slice(0, 40); else return;
  entrySave();
  // исправляют — прежняя ошибка уже не о том, а место под клавиатурой дорого
  if (entryErr) { entryErr = ''; const x = $('.entry .fb.no'); if (x) x.remove(); }
}
// Другой код — другой выбор: прежний не должен остаться от прошлой попытки
const entryDrop = (e) => { e.code = null; e.list = null; e.accs = []; };
async function entryLogin() {
  const e = entryState(), raw = $('#inLogin').value;
  if (entryWait) return;
  if (isProgressCode(raw)) { openSheet('paste', { text: raw }); readCode(raw); return; } // вставили код прогресса — открываем его
  e.text = raw.slice(0, 200); entryDrop(e); entrySave();
  const code = normCloudCode(raw), ask = ++entryAsk;
  entryErr = raw.trim() ? 'clBad' : 'enEmpty';
  if (!code) { show(); return; }
  entryErr = ''; entryWait = true; show();
  const r = await cloudAccounts(code);
  if (ask !== entryAsk || me()) return; // пока ждали, выбрали «У меня нет кода»
  entryWait = false;
  if (!r.ok) { entryErr = r.error === 'net' ? 'enNet' : CLOUD_ERR[r.error] || 'enBusy'; show(); return; }
  e.code = code; e.list = r.list;
  if (!r.list) e.accs = [ACC_OLD]; // сервер ещё без аккаунтов
  entryGo(1);
}
function entryNoCode() { const e = entryState(); entryAsk++; entryWait = false; entryDrop(e); entryGo(1); }
function entryPick(accs) { entryState().accs = accs; entryGo(1); }
// Приложение закрыли на выборе аккаунта — цифры могли устареть
async function entryFresh() {
  const e = me() ? null : entryState();
  if (!e || e.step !== 'acc') return;
  const r = await cloudAccounts(e.code);
  if (r.ok && r.list && ENTRY === e && e.list && e.step === 'acc') { e.list = r.list; entrySave(); show(); }
}
function entryEnd() {
  const e = ENTRY;
  // подсказка «Есть личный код?» — для тех, кто пользовался приложением раньше, и для тех, у кого код есть, но войти с ним не вышло
  if (!(e && !e.code && normCloudCode(e.text))) store.set('codeHint', 0);
  ENTRY = null; entryErr = ''; store.del('entry');
}
// Последний шаг. Связь здесь не нужна: код уже принят, аккаунт выбран — прогресс придёт, когда сможет.
function entryDone() {
  const e = entryState(), name = e.name.trim();
  if (!name) { toast(U('typeName')); $('#inName').focus(); return; }
  const made = (e.code ? e.accs : [0]).map((acc) => {
    const p = newProfile(name);
    if (acc) p.cloud = Object.assign(newCloud(p, e.code, acc), { base: null, paste: null }); // dirty остаётся: не вышло — повторит само
    DB.profiles[p.id] = p;
    return p;
  });
  DB.cur = made[0].id; saveDb();
  const waits = !!e.list && e.accs.some((a) => e.list[a]);
  entryEnd(); go({ tab: 'prog', view: null });
  if (!made[0].cloud) return;
  if (waits) toast(U('enLoading'), 12000);
  Promise.all(made.map((p) => cloudSync(p, 'force'))).then(() => {
    const bad = made.find((p) => p.cloud && p.cloud.err);
    if (bad) toast(CLOUD_STOP.includes(bad.cloud.err) ? cloudErr(bad.cloud.err) : U('enLater'), 6000);
    else if (waits) toast(made.length > 1 ? U('accDoneMany', { k: made.length }) : accSay('accDoneMove', { name: made[0].name, a: e.accs[0] }), 3500);
  });
}

// ---------- подсказка на главном экране: тем, кто пользовался приложением до входа по коду ----------
const hintOn = () => store.get('codeHint', 1) !== 0 && !Object.values(DB.profiles).some((p) => p.cloud || p.left);
const hintCard = () => (hintOn() ? '<section class="hint" id="codeHint"><button type="button" class="btn ghost" data-act="hintgo">' + U('enHint') + '</button><button type="button" class="sh-x" data-act="hintoff" aria-label="' + U('enHintOff') + '">✕</button></section>' : '');

ENTER.inName = 'start'; ENTER.inLogin = 'login';
Object.assign(ACTS, {
  start: () => {
    const name = ($('#inName').value || '').trim();
    if (!name) { toast(U('typeName')); $('#inName').focus(); return; }
    entryState().name = name.slice(0, 40); entryGo(1);
  },
  login: () => entryLogin(),
  nocode: () => entryNoCode(),
  loginacc: (b) => entryPick([+b.dataset.acc]),
  loginall: () => entryPick(ACCS.filter((a) => entryState().list[a])),
  loginback: () => entryGo(-1),
  hintgo: () => { meOpen(); const i = $('#inCloud'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus({ preventScroll: true }); } },
  hintoff: () => { store.set('codeHint', 0); const y = window.scrollY; show(); window.scrollTo(0, y); },
});
