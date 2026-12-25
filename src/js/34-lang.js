// ===================== Языки на этом устройстве =====================
// Язык интерфейса и язык заданий выбираются отдельно, выбор общий для устройства (не для профиля):
//   neg:langUi, neg:langTask — выбранные языки; neg:setup — 'new' → 'done' (экраны первого запуска пройдены).
// Тренажёр без языков (APP.langs = false в 29-app.js): всё по-русски, задания — English (UK), ключей не заводим, выбора нет.
// U(ключ) — фраза на языке интерфейса, T(ключ) — на языке заданий, RU(ключ) — всегда по-русски (отчёт для репетитора).
//
// Задание внутри приложения всегда записано одинаково, как в версии 8: по-английски, с «×» и «÷», «°C» и «m». В таком виде оно лежит
// в хранилище и в appScreen, его же проверяет tests/gen.js. На язык заданий переводится только показ:
// taskQ — формулировка, taskX — выражение, taskX2 — «when x = −3», taskStory — текст задачи, taskOpt — вариант ответа.
const LANG = (() => {
  if (!APP.langs) return { device: 'ru', first: false, ui: 'ru', task: 'en-GB', choose() {}, save() {}, done() {} };
  const L = window.L10N, nav = typeof navigator === 'undefined' ? {} : navigator;
  const dev = L.detect(nav.languages && nav.languages.length ? nav.languages : [nav.language || '']);
  let setup = store.get('setup', null);
  if (setup === null) {
    // До версии 9 этих ключей не было. Есть любой другой ключ приложения или страница открылась после обновления в фоне —
    // человек уже занимался: интерфейс русский, задания English (UK), экранов первого запуска нет.
    // Проверяется до заставки: она сама пишет ключи.
    let old = false;
    try { for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i).startsWith(APP.key)) old = true; } catch (e) { /* нет хранилища */ }
    if (old || window.appUpdated) { setup = 'done'; store.set('langUi', 'ru'); store.set('langTask', 'en-GB'); } else setup = 'new';
    store.set('setup', setup);
  }
  const saved = (k) => { const id = store.get(k, null); return L.has(id) ? id : dev; };
  const S = {
    device: dev, first: setup !== 'done', ui: saved('langUi'), task: saved('langTask'),
    choose(which, id) { S[which] = id; if (!S.first) S.save(); },
    save() { store.set('langUi', S.ui); store.set('langTask', S.task); },
    done() { S.first = false; S.save(); store.set('setup', 'done'); },
  };
  return S;
})();

const sayIn = (ui, task, key, p) => window.L10N.say(ui, task, key, Object.assign({ app: APP.name, code: CODE_PREFIX, m: MASTER_N }, p));
const U = (key, p) => sayIn(LANG.ui, LANG.task, key, p);
const T = (key, p) => sayIn(LANG.task, LANG.task, key, p);
const RU = (key, p) => sayIn('ru', 'en-GB', key, p);
const taskLang = () => window.L10N.html(LANG.task);

// ---------- уровни и темы ----------
// знаки в примерах — те же, что в заданиях
const taskSigns = (s) => { const r = window.L10N.rules[LANG.task]; return r.mul === '×' ? s : s.replace(/ × /g, ' ' + r.mul + ' ').replace(/ ÷ /g, ' ' + r.div + ' '); };
const topicName = (id) => U('t' + id);
const topicSub = (id) => taskSigns(U('d' + id));
const topicRu = (id) => RU('t' + id);
const levelTitle = (lv) => U('levelLine', { n: lv, t: U('lv' + lv) });

// ---------- задание на языке заданий ----------
const TASK_Q = { 'Work out': 'qWork', 'Find the value of': 'qValue', 'Which calculation gives a negative answer?': 'qNeg', 'Which calculation gives a positive answer?': 'qPos' };
const taskQ = (q) => (TASK_Q[q] ? T(TASK_Q[q]) : q); // незнакомое (задание сохранила другая версия) — как есть
const taskX = (x) => taskSigns(String(x));
function taskX2(x2) { // «when x = −3 and y = 2»
  const v = String(x2).replace(/^when /, '').split(' and ');
  return v.length > 1 ? T('when2', { a: v[0], b: v[1] }) : T('when1', { a: v[0] });
}
// Задача: образец и что стоит на местах чисел. Образец — фраза en-GB, она совпадает с текстом из 10-gen.js буква в букву:
// по ней узнаём задачу (и ту, что сохранила прежняя версия) и берём из неё числа.
const STORY = {
  stRise: { a: 'uDeg', r: 'uDeg' }, stFall: { a: 'uDeg', f: 'uDeg' }, stDiff: { a: 'uDeg', b: 'uDeg', A: 'city', B: 'city' },
  stUp: { d: 'uMet', p: 'uMet', u: 'uMet' }, stDown: { d: 'uMet', p: 'uMet', u: 'uMet' }, stBird: { h: 'uMet', d: 'uMet' },
  stLift: { f: 'num', g: 'uFloors' }, stHour: { t: 'uDeg', r: 'uDeg', h: 'uHours' }, stQuiz: { p: 'uPoints', m: 'uPoints', c: 'uRight', w: 'uWrong' },
};
const CITIES = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'c' + i);
function storyParse(text) { // → [ключ, { место: то, что в нём написано }]
  for (const key in STORY) {
    const names = [], rx = window.L10N.dict['en-GB'][key].replace(/[.?]/g, '\\$&').replace(/\{(\w)\}/g, (m, k) => { names.push(k); return '(.+?)'; });
    const m = text.match(new RegExp('^' + rx + '$'));
    if (m) return [key, Object.fromEntries(names.map((k, i) => [k, m[i + 1]]))];
  }
  return null;
}
const withUnit = (key, v) => T(key, { v, n: Math.abs(+v.replace(MINUS, '-')) }); // «−8», «2 очка», «5 очков»
function taskStory(text) {
  const s = LANG.task === 'en-GB' ? null : storyParse(text);
  if (!s) return text;
  const p = {};
  for (const k in s[1]) {
    const kind = STORY[s[0]][k], v = s[1][k];
    p[k] = kind === 'city' ? T(CITIES.find((c) => window.L10N.dict['en-GB'][c] === v)) : kind === 'num' ? v : withUnit(kind, v.match(/^−?\d+/)[0]);
  }
  return T(s[0], p);
}
const taskText = (q) => (TASK_Q[q] ? taskQ(q) : taskStory(q)); // в ошибках микса формулировка и текст задачи — в одном поле
function taskOpt(h) { // «8», «−8 °C», «−12 m» или целое выражение
  const m = String(h).match(/^(.*\d(?:<\/span>)?) (°C|m)$/);
  return m ? T(m[2] === 'm' ? 'uMet' : 'uDeg', { v: m[1], n: 0 }) : taskX(h);
}

// ---------- даты и проценты ----------
const dateText = (d, opt) => new Date(d).toLocaleString(LANG.ui === 'ru' ? 'ru-RU' : window.L10N.html(LANG.ui), opt);
const whenText = (ms) => dateText(ms, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const pctText = (a, b) => U('pct', { n: pct(a, b) });
const sentences = (...a) => a.filter(Boolean).join(LANG.ui === 'zh' ? '' : ' ');
