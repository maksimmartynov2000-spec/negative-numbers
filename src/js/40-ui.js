// ===================== Экраны =====================
// Два раздела: «Программа» (сегодня, темы по уровням → тренировка) и «Микс» (настройка → N заданий → итог).
// Интерфейс по-русски, формулировки заданий — по-английски (Work out, Find the value of, задачи).
// Кнопка «Ученик» в шапке — имя, отправить и вставить код, ученики, тема, копии.
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const UI = { tab: 'prog', view: null, topic: null, task: null, answered: null, shownAt: 0, recent: [], sheet: null, mixRes: null, sharing: false, linking: false, sample: {} };

const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
// Короткая анимация уже нарисованного: ничего не ждёт и нажатиям не мешает. При «уменьшении движения» — ничего.
function anim(el, frames, ms) { if (el && el.animate && !calm()) el.animate(frames, { duration: ms || 160, easing: 'cubic-bezier(.2,.7,.3,1)' }); }
const RISE = [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }];
const enter = () => anim($('#app'), [{ opacity: 0.35 }, { opacity: 1 }]); // новый экран
let toastTm = 0;
function toast(text, ms) {
  const el = $('#toast');
  el.textContent = text; el.hidden = false;
  anim(el, [{ opacity: 0 }, { opacity: 1 }]);
  clearTimeout(toastTm);
  toastTm = setTimeout(() => { el.hidden = true; }, ms || 2600);
}
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const tasksWord = (n) => n + ' ' + plural(n, 'задание', 'задания', 'заданий');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const dayText = (k) => { const [, m, d] = k.split('-').map(Number); return d + ' ' + MONTHS[m - 1]; };

const optsFor = (p, k) => ({ k: k || KIND_IDS });
const levelName = (lv) => LEVELS.find((x) => x.lv === lv).name;

// пример задания для списка тем (одинаковый при каждом открытии)
function sampleOf(t) {
  if (UI.sample[t.id] !== undefined) return UI.sample[t.id];
  const keep = RND;
  let h = '';
  try {
    seedRnd(1000 + t.id * 7);
    const task = genTask(t.id, null, null);
    h = task.story ? '<span class="en">' + esc(task.story) + '</span>'
      : task.x ? '<span class="en">' + task.q + ':</span> ' + task.x + (task.x2 ? ' <span class="en">' + task.x2 + '</span>' : '')
        : '<span class="en">' + task.q + '</span>';
  } catch (e) { h = ''; }
  RND = keep;
  return (UI.sample[t.id] = h);
}
const dots = (n, big) => '<span class="dots' + (big ? ' big' : '') + '" aria-label="' + n + ' из ' + MASTER_N + ' подряд">' + Array.from({ length: MASTER_N }, (_, i) => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '</span>';

// ---------- шапка и вкладки ----------
function setBar() {
  const root = !UI.view;
  document.documentElement.classList.toggle('isroot', root && !!me());
  document.documentElement.classList.toggle('notab', !root || !me());
  $('#abBack').hidden = root;
  $('#tMe').hidden = !root || !me();
  let title = 'Negative Numbers';
  if (me()) {
    if (UI.view === 'topic') title = TOPIC[UI.topic].t;
    else if (UI.view === 'mixrun') title = 'Микс';
    else if (UI.view === 'mixres') title = 'Итог микса';
    else title = UI.tab === 'mix' ? 'Микс' : 'Программа';
  }
  $('#abTitle').textContent = title;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === UI.tab));
}
function show() {
  UI.day = dayKey();
  setBar();
  const p = me();
  const app = $('#app');
  document.documentElement.classList.toggle('train', !!p && (UI.view === 'topic' || UI.view === 'mixrun'));
  if (!p) app.innerHTML = viewStart();
  else if (UI.view === 'topic' || UI.view === 'mixrun') app.innerHTML = viewTrain();
  else if (UI.view === 'mixres') app.innerHTML = viewMixRes();
  else app.innerHTML = UI.tab === 'mix' ? viewMix() : viewProg();
  fitTask();
}
// Длинное условие видно целиком: шрифт меньше ровно настолько, чтобы пример вошёл в строку, но не мельче 21 px;
// не вошёл и так (узкий телефон) — перенос на вторую строку. Раньше хвост примера уходил за край карточки.
const MX_MIN = 21;
function fitExpr() {
  const box = $('.qcard .mxwrap'), m = box && box.firstElementChild;
  if (!m) return;
  m.style.fontSize = ''; m.classList.remove('two');
  if (box.scrollWidth <= box.clientWidth) return;
  const full = parseFloat(getComputedStyle(m).fontSize);
  let px = Math.min(full - 1, Math.ceil(full * box.clientWidth / box.scrollWidth));
  for (; px >= MX_MIN; px--) { m.style.fontSize = px + 'px'; if (box.scrollWidth <= box.clientWidth) return; }
  m.style.fontSize = MX_MIN + 'px'; m.classList.add('two');
}
const fitTask = () => { fitExpr(); fitOptions(); };
// варианты ответа в две (три) колонки, но если хоть один не помещается — в одну (две)
function fitOptions() {
  const box = $('.opts');
  if (!box || box.classList.contains('wide')) return;
  if ([...box.querySelectorAll('.opt')].some((b) => b.scrollWidth > b.clientWidth + 1)) { box.classList.add('wide'); if (UI.task) UI.task.wide = true; }
}
// приложение не закрывали, а день сменился: «Сегодня» — уже за новый день (вызывает boot)
function dayTurn() {
  if (document.visibilityState !== 'visible' || UI.day === dayKey() || !me() || UI.view || UI.tab !== 'prog') return;
  const y = window.scrollY; show(); window.scrollTo(0, y);
}
function go(patch) { Object.assign(UI, patch); show(); window.scrollTo(0, 0); enter(); }

// ---------- первое открытие ----------
function viewStart() {
  return '<div class="start">'
    + '<div class="logo">Negative Numbers</div>'
    + '<p class="lead">Тренажёр: примеры с отрицательными числами — от двух чисел до порядка действий и задач</p>'
    + '<div class="card"><div class="exs">' + START_EX.map(([q, x]) => '<div><span class="label">' + q + '</span><span class="mx">' + render(x) + '</span></div>').join('') + '</div></div>'
    + '<div class="card"><h3>Как вас зовут?</h3><p>Имя увидит репетитор, когда вы отправите ему прогресс.</p>'
    + '<div style="margin-top:12px"><input class="text" id="inName" type="text" autocomplete="given-name" maxlength="40" placeholder="Имя" enterkeyhint="go"></div>'
    + '<div class="row" style="margin-top:12px"><button type="button" class="btn primary big wide" data-act="start">Начать</button></div></div>'
    + '<button type="button" class="btn ghost" data-act="paste">У меня есть код прогресса</button>'
    + '</div>';
}

// аккаунт профиля (34-accounts.js); без облака — ничего
const accPill = (p) => (accOf(p) ? '<span class="pill a' + accOf(p) + '">' + accName(p) + '</span>' : '');

// ---------- «Программа» ----------
function todayCard(p) {
  const d = p.days[dayKey()] || { n: 0, ok: 0, s: 0, m: [], tp: [] };
  const mins = Math.round(d.s / 60);
  let h = '<section class="card today"><div class="row" style="justify-content:space-between"><h2>Сегодня</h2><span class="small">' + (accOf(p) ? '' : esc(p.name) + ' · ') + dayText(dayKey()) + '</span></div>';
  if (accOf(p)) h += '<div class="who"><b>' + esc(p.name) + '</b>' + accPill(p) + '</div>';
  h += '<div class="stats"><div class="stat"><b>' + d.n + '</b><span>' + plural(d.n, 'задание', 'задания', 'заданий') + '</span></div>'
    + '<div class="stat"><b>' + (d.n ? pct(d.ok, d.n) + '%' : '—') + '</b><span>верно</span></div>'
    + '<div class="stat"><b>' + mins + '</b><span>мин</span></div></div>';
  if (d.m.length) h += '<div><span class="pill g">Освоено сегодня</span> ' + d.m.map((id) => esc(TOPIC[id].t)).join(', ') + '</div>';
  h += '<button type="button" class="btn primary wide" data-act="share">Отправить прогресс репетитору</button></section>';
  return h;
}
const START_EX = [
  ['Work out', B('-', N(5), N(-3))],
  ['Work out', B('*', B('*', N(-2), N(4)), N(-3))],
  ['Work out', B('+', N(-12), B('/', N(20), N(-4)))],
];
function viewProg() {
  const p = me();
  let h = todayCard(p);
  for (const L of LEVELS) {
    const ts = TOPICS.filter((t) => t.lv === L.lv);
    const done = ts.filter((t) => isMastered(p, t.id)).length;
    h += '<div class="lvhead"><h2>' + L.name + ' <span class="pill ' + (done === ts.length ? 'g' : 'b') + '">' + done + ' из ' + ts.length + '</span></h2><p>' + L.sub + '</p></div><div class="topics">';
    for (const t of ts) {
      const r = p.topics[t.id] || { n: 0, ok: 0, st: 0, m: 0 };
      const pr = r.m ? '<span class="pill g">освоено</span>' + (r.n ? '<span>' + r.ok + ' из ' + r.n + '</span>' : '')
          : dots(r.st) + (r.n ? '<span>' + r.ok + ' из ' + r.n + '</span>' : '');
      const smp = sampleOf(t);
      h += '<button type="button" class="trow' + (r.m ? ' done' : '') + '" data-topic="' + t.id + '">'
        + '<span class="nm"><b>' + esc(t.t) + '</b><span>' + esc(t.d) + '</span>' + (smp ? '<span class="mxs">' + smp + '</span>' : '') + '</span>'
        + '<span class="pr">' + pr + '</span></button>';
    }
    h += '</div>';
  }
  h += '<p class="small" style="text-align:center;margin:6px 0 0">Тема освоена после ' + MASTER_N + ' верных ответов подряд.</p>';
  return h;
}

// ---------- тренировка (тема и микс) ----------
function newTask() {
  const p = me();
  let id = UI.topic;
  if (UI.view === 'mixrun') {
    const pool = mixPool(p, p.run);
    if (!pool.length) { p.run = null; saveDb(); go({ view: null, tab: 'mix' }); return; }
    const choice = pool.filter((t) => t.id !== p.run.last);
    id = (choice.length ? pick(choice) : pick(pool)).id;
    p.run.last = id; saveDb();
  }
  const o = optsFor(p, UI.view === 'mixrun' ? p.run.k : null);
  UI.task = genTask(id, o, UI.recent);
  UI.recent.push(UI.task.key); if (UI.recent.length > 12) UI.recent.shift();
  UI.answered = null; UI.shownAt = Date.now();
}
function viewTrain() {
  const p = me(), t = UI.task, mix = UI.view === 'mixrun';
  const topic = TOPIC[t.topic];
  // два блока: условие (.tq) и ответы (.ta) — телефон боком показывает их рядом; порядок в разметке — порядок чтения
  let h = '<div class="tq">';
  if (mix) {
    const run = p.run;
    const i = Math.min(run.i + (UI.answered ? 0 : 1), run.n);
    h += '<div class="tmeta mixm"><span>Задание ' + i + ' из ' + run.n + '</span><span>' + esc(levelName(topic.lv)) + ' · ' + esc(topic.t) + '</span></div><div class="bar"><i style="width:' + pct(run.i, run.n) + '%"></i></div>';
  } else {
    const r = p.topics[t.topic] || { st: 0, m: 0 };
    h += '<div class="tmeta"><span>' + esc(levelName(topic.lv)) + '</span>' + (r.m ? '<span class="pill g">освоено · подряд ' + r.st + '</span>' : dots(Math.min(r.st, MASTER_N), true)) + '</div>';
  }
  h += '<section class="card qcard">' + (t.story ? '<div class="story" lang="en">' + esc(t.story) + '</div>' : '<div class="qtext" lang="en">' + esc(t.q) + '</div>')
    + (t.x ? '<div class="mxwrap"><div class="mx">' + t.x + '</div></div>' : '')
    + (t.x2 ? '<div class="qx2" lang="en">' + t.x2 + '</div>' : '') + '</section></div>';
  h += '<div class="ta"><div class="opts' + (t.wide ? ' wide' : '') + '">' + t.opts.map((x, i) => {
    let cls = 'opt';
    if (UI.answered) { if (x.ok) cls += ' right'; else if (UI.answered.i === i) cls += ' wrong'; }
    return '<button type="button" class="' + cls + '" data-opt="' + i + '"' + (UI.answered ? ' disabled' : '') + '><span class="k">' + (i + 1) + '</span><span class="ov">' + x.h + '</span></button>';
  }).join('') + '</div>';
  if (UI.answered) {
    const a = UI.answered;
    if (a.mastered) h += '<div class="fb star"><b>Тема освоена!</b> ' + MASTER_N + ' верных ответов подряд.</div>';
    else if (a.ok) h += '<div class="fb ok"><b>Верно!</b>' + (!mix && !a.wasMastered ? ' Подряд: ' + Math.min(a.st, MASTER_N) + ' из ' + MASTER_N + '.' : '') + '</div>';
    else h += '<div class="fb no"><b>Неверно.</b> Правильный ответ отмечен зелёным.' + (!mix && !a.wasMastered && a.prevSt ? ' Серия начинается заново.' : '') + '</div>';
    h += '<div class="next">';
    if (mix) h += '<button type="button" class="btn primary big wide" data-act="next" id="bNext">' + (mixDone(p.run) ? 'Итог' : 'Дальше') + '</button>';
    else if (a.mastered) {
      const nx = nextTopic(UI.topic);
      if (nx) h += '<button type="button" class="btn primary big wide" data-act="goto" data-id="' + nx.id + '" id="bNext">Следующая тема: ' + esc(nx.t) + '</button>';
      h += '<button type="button" class="btn big wide" data-act="next"' + (nx ? '' : ' id="bNext"') + '>Ещё задание</button>';
      if (!nx) h += '<button type="button" class="btn ghost wide" data-act="back">К программе</button>';
    } else h += '<button type="button" class="btn primary big wide" data-act="next" id="bNext">Дальше</button>';
    h += '</div>';
  }
  return h + '</div>';
}
// следующая неосвоенная тема по порядку программы (сначала после текущей, потом с начала)
function nextTopic(id) {
  const p = me();
  const i = TOPICS.findIndex((t) => t.id === id);
  const order = TOPICS.slice(i + 1).concat(TOPICS.slice(0, i));
  return order.find((t) => !isMastered(p, t.id)) || null;
}
function answer(i) {
  if (UI.answered || !UI.task) return;
  const p = me(), t = UI.task, x = t.opts[i];
  const secs = (Date.now() - UI.shownAt) / 1000;
  const before = p.topics[t.topic] || { st: 0, m: 0 };
  const prevSt = before.st, wasMastered = !!before.m;
  const res = recordAnswer(p, t.topic, x.ok, secs);
  if (UI.view === 'mixrun' && p.run) {
    p.run.i++;
    if (x.ok) p.run.ok++;
    else p.run.wrong.push({ q: t.story || t.q, x: t.x, x2: t.x2 || '', your: x.h, right: t.opts.find((y) => y.ok).h, topic: t.topic });
    saveDb();
  }
  TAP.answer = performance.now();
  UI.answered = { i, ok: x.ok, mastered: res.mastered && UI.view === 'topic', st: p.topics[t.topic].st, prevSt, wasMastered };
  show();
  const nb = $('#bNext'); if (nb) nb.focus({ preventScroll: true });
  // результат мягко появляется, новая точка серии заполняется, полоса микса доезжает
  document.querySelectorAll('.ta .fb, .ta .next').forEach((el) => anim(el, RISE));
  document.querySelectorAll('.opt.right, .opt.wrong').forEach((el) => anim(el, [{ opacity: 0.5 }, { opacity: 1 }]));
  if (x.ok) anim([...document.querySelectorAll('.tmeta .dots i.on')].pop(), [{ transform: 'scale(.3)' }, { transform: 'scale(1.35)', offset: 0.6 }, { transform: 'none' }], 200);
  const run = UI.view === 'mixrun' && p.run;
  if (run) anim($('.bar>i'), [{ transform: 'scaleX(' + (run.i - 1) / run.i + ')' }, { transform: 'none' }], 200);
  // «Дальше» — на экране целиком: прокрутить ровно настолько, сколько не хватает (отступ — scroll-margin у .next)
  const nx = $('.next'); if (nx) nx.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
}
function nextStep() {
  const p = me();
  if (UI.view === 'mixrun') {
    if (!p.run || mixDone(p.run)) { finishMix(); return; }
  }
  newTask(); go();
}

// ---------- «Микс» ----------
// Все ответы даны, итог ещё не открыт. До версии 5 «Продолжить» здесь давало лишнее задание: решено 6 из 5 — такой микс тоже закончен.
const mixDone = (run) => !!run && run.i >= run.n;
function mixPool(p, cfg) {
  const o = optsFor(p, cfg.k);
  return TOPICS.filter((t) => cfg.lv.includes(t.lv) && topicOn(t, o));
}
function viewMix() {
  const p = me(), m = p.mix;
  let h = '';
  if (p.run) {
    h += '<section class="card"><h2>Незаконченный микс</h2><p>Решено ' + p.run.i + ' из ' + Math.max(p.run.n, p.run.i) + ', верно ' + p.run.ok + '.</p>'
      + '<div class="next" style="margin-top:12px"><button type="button" class="btn primary big wide" data-act="mixgo">Продолжить</button>'
      + '<button type="button" class="btn ghost wide danger" data-act="mixdrop">Закончить и посмотреть итог</button></div></section>';
  }
  const chk = (attr, val, on, title, sub) => '<button type="button" class="chk" data-' + attr + '="' + val + '" aria-pressed="' + on + '"><span class="bxc"></span><span class="nm"><b>' + title + '</b>' + sub + '</span></button>';
  h += '<section class="card"><h3>Разделы</h3><div class="chks">'
    + KINDS.map((K) => chk('mk', K.k, m.k.includes(K.k), K.name, '<span class="en">' + K.en + '</span>')).join('') + '</div></section>';
  h += '<section class="card"><h3>Уровни</h3><div class="chks">'
    + LEVELS.map((L) => chk('ml', L.lv, m.lv.includes(L.lv), L.name, '<span>' + L.sub + '</span>')).join('') + '</div></section>';
  h += '<section class="card"><h3>Сколько заданий</h3><div class="stepper"><button type="button" class="btn" data-act="mixn" data-d="-5" aria-label="Меньше"' + (m.n <= 5 ? ' disabled' : '') + '>−</button><output>' + m.n + '</output><button type="button" class="btn" data-act="mixn" data-d="5" aria-label="Больше"' + (m.n >= 100 ? ' disabled' : '') + '>+</button></div></section>';
  const pool = mixPool(p, m);
  if (!pool.length) h += '<div class="warn">' + (!m.k.length || !m.lv.length ? 'Выберите хотя бы один раздел и один уровень.' : 'Для такого выбора нет заданий: включите ещё раздел или уровень.') + '</div>';
  else h += '<p class="small" style="margin:0 4px">В миксе ' + pool.length + ' ' + plural(pool.length, 'тема', 'темы', 'тем') + ' — задания вперемешку.</p>';
  // «Начать» закреплена над нижней панелью; есть незаконченный микс — на виду «Продолжить», а эта — на своём месте
  h += '<div' + (p.run ? '' : ' class="dock"') + '><button type="button" class="btn primary big wide" data-act="mixstart"' + (pool.length ? '' : ' disabled') + '>' + (p.run ? 'Начать новый микс' : 'Начать') + '</button></div>';
  if (p.mixes.length) {
    h += '<section class="card"><h3>Прошлые миксы</h3><div class="mixlist">' + p.mixes.slice().reverse().map((x) => '<div><span>' + dayText(dayFromNum(x.d)) + ' · ' + tasksWord(x.n) + '</span><b>' + x.ok + ' из ' + x.n + '</b></div>').join('') + '</div></section>';
  }
  return h;
}
function startMix() {
  const p = me();
  p.run = { n: p.mix.n, i: 0, ok: 0, k: p.mix.k.slice(), lv: p.mix.lv.slice(), wrong: [], last: 0 };
  saveDb();
  UI.view = 'mixrun'; newTask(); go();
}
function finishMix() {
  const p = me(), run = p.run;
  if (!run) { go({ view: null, tab: 'mix' }); return; }
  closeRun(p); saveDb();
  if (p.cloud) cloudSync(p);
  go({ view: 'mixres', mixRes: run, task: null });
}
function viewMixRes() {
  const r = UI.mixRes;
  let h = '<section class="card" style="text-align:center"><div class="score">' + r.ok + ' из ' + r.i + '</div><p style="text-align:center">' + (r.i ? pct(r.ok, r.i) + '% верно' : 'Нет ответов') + (r.i < r.n ? ' · решено ' + r.i + ' из ' + r.n : '') + '</p></section>';
  if (r.wrong.length) {
    h += '<h2 style="margin:6px 2px 0">Ошибки</h2><div class="mist">' + r.wrong.map((w) => '<section class="card"><div class="q">' + esc(TOPIC[w.topic].t) + ' · ' + esc(w.q) + '</div>'
      + (w.x ? '<div class="mxwrap"><div class="mx">' + w.x + '</div></div>' : '') + (w.x2 ? '<div class="qx2" style="text-align:left">' + w.x2 + '</div>' : '')
      + '<div class="ans"><small>Ваш ответ</small><span class="w">' + w.your + '</span></div><div class="ans"><small>Верно</small><span class="r">' + w.right + '</span></div></section>').join('') + '</div>';
  } else if (r.i) h += '<div class="fb ok"><b>Без ошибок!</b></div>';
  h += '<div class="next"><button type="button" class="btn primary big wide" data-act="mixstart">Ещё микс</button><button type="button" class="btn wide" data-act="back">К настройкам микса</button></div>';
  return h;
}

// ---------- окна ----------
function openSheet(kind, data) {
  const opened = !UI.sheet; // окно поверх окна только меняет содержимое
  UI.sheet = { kind, data: data || {} };
  $('#veil').hidden = false;
  const root = document.documentElement;
  if (!root.classList.contains('lock')) root.style.setProperty('--sbw', window.innerWidth - root.clientWidth + 'px');
  root.classList.add('lock');
  const el = $('#sheet');
  el.hidden = false;
  el.innerHTML = sheetHtml();
  el.scrollTop = 0;
  if (!opened) return;
  anim($('#veil'), [{ opacity: 0 }, { opacity: 1 }]);
  if (kind !== 'paste') anim(el, [{ transform: 'translate(-50%,100%)' }, { transform: 'translate(-50%,0)' }], 200); // в «Вставить код» сразу поле ввода: под клавиатурой окно не двигаем
}
// Окно закрывается сразу, а уезжает его снимок: он без номеров и кнопок для программы, нажатия проходят сквозь него
function sheetGhost() {
  const el = $('#sheet'), veil = $('#veil');
  if (el.hidden || calm() || !el.animate) return;
  for (const [src, to] of [[veil, { opacity: 0 }], [el, { transform: 'translate(-50%,100%)' }]]) {
    const g = src.cloneNode(true), y = src.scrollTop;
    [g, ...g.querySelectorAll('[id]')].forEach((x) => x.removeAttribute('id'));
    g.inert = true; g.setAttribute('aria-hidden', 'true'); g.classList.add('sheet-out');
    document.body.appendChild(g); g.scrollTop = y;
    g.animate([{}, to], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => g.remove(), 160);
  }
}
function closeSheet() { UI.sheet = null; document.documentElement.classList.remove('lock'); sheetGhost(); $('#veil').hidden = true; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; }
function refreshSheet() { if (UI.sheet) $('#sheet').innerHTML = sheetHtml(); }
const sheetHead = (title) => '<div class="sh-head"><h2>' + title + '</h2><button type="button" class="sh-x" data-act="close" aria-label="Закрыть">✕</button></div>';
function sheetHtml() {
  const s = UI.sheet, p = me();
  if (s.kind === 'me') {
    const t = totals(p);
    const theme = store.get('theme', 'auto');
    let h = sheetHead(esc(p.name) + (accOf(p) ? ' ' + accPill(p) : ''));
    h += '<div class="card"><div class="stats"><div class="stat"><b>' + t.n + '</b><span>всего заданий</span></div><div class="stat"><b>' + (t.n ? pct(t.ok, t.n) + '%' : '—') + '</b><span>верно</span></div><div class="stat"><b>' + t.m + '</b><span>из ' + TOPICS.length + ' тем освоено</span></div></div></div>';
    const btns = '<div class="next" style="margin-top:12px"><button type="button" class="btn primary wide" data-act="share">Отправить прогресс</button><button type="button" class="btn wide" data-act="paste">Вставить код</button></div></div>';
    // подключённому к облаку код нужен редко — он внизу окна, под заголовком «Запасной код»
    if (!p.cloud) h += '<div class="card"><h3>Прогресс</h3><p>Прогресс хранится только на этом устройстве. Отправляйте его репетитору — код можно вставить на другом устройстве и продолжить.</p>' + btns;
    h += cloudCard(p, s.data);
    const list = profileList();
    h += '<div class="card"><h3>Ученики на этом устройстве</h3><div class="plist" style="margin-top:10px">' + list.map((x) => '<button type="button" class="btn wide" data-act="switch" data-id="' + x.id + '"><span class="who">' + esc(x.name) + accPill(x) + '</span>' + (x.id === p.id ? '<span class="pill g">сейчас</span>' : '<span class="small">' + tasksWord(totals(x).n) + '</span>') + '</button>').join('') + '</div>'
      + (s.data.add ? '<div class="row" style="margin-top:10px"><input class="text" id="inNew" type="text" maxlength="40" placeholder="Имя ученика" style="flex:1"><button type="button" class="btn primary" data-act="addok">Добавить</button></div>'
        : s.data.rename ? '<div class="row" style="margin-top:10px"><input class="text" id="inRen" type="text" maxlength="40" value="' + esc(p.name) + '" style="flex:1"><button type="button" class="btn primary" data-act="renok">Сохранить</button></div>'
          : '<div class="row" style="margin-top:8px"><button type="button" class="btn ghost" data-act="add">+ Добавить ученика</button><button type="button" class="btn ghost" data-act="rename">Изменить имя</button></div>') + '</div>';
    h += '<div class="card"><h3>Тема оформления</h3><div class="seg" style="margin-top:10px" role="group">' + [['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, n]) => '<button type="button" data-theme-set="' + k + '" aria-pressed="' + (theme === k) + '">' + n + '</button>').join('') + '</div></div>';
    const bak = store.get('bak', []);
    h += '<div class="card"><h3>Копии на устройстве</h3><p>Приложение раз в день и перед загрузкой кода сохраняет копию всех учеников.</p>'
      + (bak.length ? '<div class="plist" style="margin-top:10px">' + bak.slice().reverse().map((b, i) => '<button type="button" class="btn wide" data-act="restore" data-i="' + (bak.length - 1 - i) + '"><span>' + new Date(b.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '</span><span class="small">' + esc(b.why) + '</span></button>').join('') + '</div>' : '<p>Копий пока нет.</p>') + '</div>';
    if (p.cloud) h += '<div class="card" id="spare"><h3>Запасной код</h3><p>Прогресс и так сохраняется в облаке. Код пригодится, если облако недоступно или репетитор попросил отчёт.</p>' + btns;
    h += '<p class="small" style="text-align:center">Версия ' + esc(VERSION) + ' · <button type="button" class="btn ghost" data-act="upd" style="min-height:44px;font-size:14px">проверить обновление</button></p>';
    return h;
  }
  if (s.kind === 'paste') {
    let h = sheetHead('Вставить код') + '<p class="small" style="margin:0">Вставьте сообщение с кодом прогресса целиком — приложение само найдёт код (он начинается с NEG1.).</p>'
      + '<textarea class="text" id="inCode" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="NEG1.…">' + esc(s.data.text || '') + '</textarea>'
      + '<button type="button" class="btn primary wide" data-act="readcode">Прочитать код</button>';
    if (s.data.err) h += '<div class="fb no">' + esc(s.data.err) + '</div>';
    const c = s.data.prof;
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
  }
  if (s.kind === 'acc') return accSheet(s.data);
  if (s.kind === 'copy') {
    return sheetHead('Отправить прогресс') + '<p class="small" style="margin:0">Скопируйте текст и отправьте репетитору (Telegram, WhatsApp).</p><textarea class="text" id="outCode" readonly>' + esc(s.data.text) + '</textarea><button type="button" class="btn primary wide" data-act="copy">Скопировать</button>';
  }
  return '';
}

// ---------- облако ----------
function cloudCard(p, data) {
  const c = p.cloud;
  let h = '<div class="card" id="cloud"><h3>Облако' + (c ? ' <span class="pill ' + (c.err ? 'b' : 'g') + '">' + (c.err ? 'не сохранено' : 'подключено') + '</span>' : '') + '</h3>';
  if (data.cloud) {
    h += '<p>Введите личный код — его даёт репетитор. У каждого ученика свой код.</p>'
      + '<div class="row" style="margin-top:10px"><input class="text" id="inCloud" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="ABCD-2345" value="' + esc(data.text || '') + '"' + (UI.linking ? ' disabled' : '') + ' style="flex:1">'
      + '<button type="button" class="btn primary" data-act="cloudok"' + (UI.linking ? ' disabled' : '') + '>' + (UI.linking ? 'Проверяю…' : 'Подключить') + '</button></div>'
      + (data.err ? '<div class="fb no" style="margin-top:10px">' + esc(data.err) + '</div>' : '');
  } else if (c) {
    h += '<p class="who">' + ACC_T.line + ' ' + accPill(p) + '</p><p>' + (c.at ? 'Сохранено ' + new Date(c.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '.' : 'Ещё не сохранено.')
      + (c.dirty && !c.err ? ' Новые ответы отправятся сами.' : '') + ' Чтобы продолжить на другом устройстве, введите там тот же код.</p>'
      + (c.err ? '<div class="warn" style="margin-top:10px">' + esc(cloudErr(c.err)) + '</div>' : '')
      + (data.showCode ? '<p style="margin-top:10px">Личный код: <b id="myCode">' + showCloudCode(c.code) + '</b></p>' : '')
      + '<div class="next" style="margin-top:12px"><button type="button" class="btn wide" data-act="cloudnow">Сохранить сейчас</button>'
      + '<button type="button" class="btn wide" data-act="acclist"' + (UI.linking ? ' disabled' : '') + '>' + (UI.linking ? ACC_T.wait : ACC_T.change) + '</button></div>'
      + (data.err ? '<div class="fb no" style="margin-top:10px">' + esc(data.err) + '</div>' : '')
      + '<div class="row" style="margin-top:8px;gap:0 10px">' + (data.showCode ? '' : '<button type="button" class="btn ghost" data-act="cloudshow">Показать код</button>')
      + '<button type="button" class="btn ghost" data-act="cloudin">Другой код</button><button type="button" class="btn ghost danger" data-act="cloudoff">Отключить</button></div>';
  } else {
    h += '<p>По желанию. С личным кодом от репетитора прогресс сохраняется сам и складывается со всех ваших устройств. Имя в облако не отправляется.</p>'
      + '<div class="next" style="margin-top:12px"><button type="button" class="btn wide" data-act="cloudin">Ввести личный код</button></div>';
  }
  return h + '</div>';
}
// окно «Ученик» открыто, и в нём ничего не вводят
const meSheetIdle = () => !!UI.sheet && UI.sheet.kind === 'me' && !UI.sheet.data.add && !UI.sheet.data.rename && !UI.sheet.data.cloud;
// пришёл ответ облака: обновить то, что на экране, но задание под пальцами не трогать
cloudShown = (changed) => {
  if (meSheetIdle()) refreshSheet();
  if (changed && me() && !UI.view) { const y = window.scrollY; show(); window.scrollTo(0, y); }
};
// Код введён: какие на нём есть аккаунты. Сервер ещё без аккаунтов — подключаем сразу, как раньше
async function cloudConnect() {
  const p = me(), data = UI.sheet.data;
  if (UI.linking) return;
  data.text = $('#inCloud').value; data.err = '';
  UI.linking = true; refreshSheet();
  let err = '', list = null;
  const code = normCloudCode(data.text);
  try {
    const r = code ? await cloudAccounts(code) : { ok: 1, list: null };
    if (!r.ok) err = linkErr(r.error);
    else if (r.list) list = r.list;
    else err = await cloudLink(p, data.text, ACC_OLD);
  } finally { UI.linking = false; }
  const here = UI.sheet && UI.sheet.data === data; // окно могли закрыть, пока шёл запрос
  if (list) { if (here) openSheet('acc', { pid: p.id, code, list, step: 'pick' }); return; }
  if (err) { if (here) { data.err = err; refreshSheet(); } else toast(err, 5000); return; }
  if (here) { UI.sheet.data = {}; refreshSheet(); }
  if (me() === p) cloudShown(true);
  toast('Подключено: прогресс сохраняется в облаке', 3500);
}

// ---------- выбор аккаунта ----------
async function accList() { // «Сменить аккаунт»: код уже есть
  const p = me(), data = UI.sheet.data;
  if (UI.linking || !p.cloud) return;
  const code = p.cloud.code;
  data.err = ''; UI.linking = true; refreshSheet();
  let r;
  try { r = await cloudAccounts(code); } finally { UI.linking = false; }
  if (!UI.sheet || UI.sheet.data !== data) return;
  if (r.ok && r.list) { openSheet('acc', { pid: p.id, code, list: r.list, step: 'pick' }); return; }
  data.err = r.ok ? ACC_T.errOld : r.error === 'net' ? ACC_T.errNet : CLOUD_ERR[r.error] || ACC_T.errBusy;
  refreshSheet();
}
const accInfo = (r) => (r ? tasksWord(r.n) + ', ' + ACC_T.right(pct(r.ok, r.n)) + (r.day === null ? '' : ' · ' + (dayFromNum(r.day) === dayKey() ? ACC_T.today : dayText(dayFromNum(r.day)))) : ACC_T.empty);
// непустые аккаунты кода, которых на этом устройстве ещё нет
const accFree = (d) => ACCS.filter((a) => d.list[a] && !cloudTwin(d.code, a));
function accSheet(d) {
  const p = DB.profiles[d.pid], off = UI.linking ? ' disabled' : '';
  const btn = (act, text, cls) => '<button type="button" class="btn wide ' + (cls || '') + '" data-act="' + act + '"' + off + '>' + text + '</button>';
  let h = sheetHead(d.step === 'sure' ? ACC_T.sure(d.acc) : ACC_T.title);
  const say = (lines) => '<div class="card">' + lines.filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('') + '</div>';
  if (d.step === 'pick') {
    h += '<p class="small" style="margin:0">' + esc(p.cloud ? ACC_T.pickOther(p.name, p.cloud.acc) : ACC_T.pick(p.name)) + '</p><div class="accs">';
    for (const a of ACCS) {
      const twin = cloudTwin(d.code, a), mine = twin === p;
      h += '<button type="button" class="btn wide acc" data-act="accpick" data-acc="' + a + '"' + (mine ? ' disabled' : off) + '><b>' + ACC_NAMES[a] + '</b><span class="small">' + esc(accInfo(d.list[a])) + '</span>'
        + (twin ? '<span class="small">' + esc(mine ? ACC_T.here : ACC_T.taken(twin.name)) + '</span>' : '') + '</button>';
    }
    h += '</div>';
    const free = accFree(d);
    if (!p.cloud && !hasWork(p) && free.length > 1) h += '<div class="next">' + btn('accall', ACC_T.all(free.length), 'primary') + '<p class="small" style="margin:0;text-align:center">' + ACC_T.allHint + '</p></div>';
  } else if (d.step === 'sure') {
    const plan = cloudPlan(p, d.code, d.acc), there = d.list[d.acc], n = tasksWord(totals(p).n);
    if (plan === 'move') h += say([ACC_T.move(p.name, p.cloud.acc, d.acc), (p.cloud.code === d.code ? ACC_T.moveOld : ACC_T.moveOldCode)(n, p.cloud.acc), there ? ACC_T.moveNew(tasksWord(there.n)) : ACC_T.moveNewEmpty, p.run ? ACC_T.moveRun : '']);
    else if (plan === 'apart') h += say([ACC_T.apart(p.name, p.left, d.acc)]);
    else h += say([ACC_T.join(p.name, n, d.acc), there ? ACC_T.joinThere(tasksWord(there.n)) : '']);
    h += '<div class="next">' + (plan === 'apart' ? '' : btn('accgo', plan === 'move' ? ACC_T.goMove : ACC_T.goJoin, 'primary')) + btn('accapart', ACC_T.goApart, plan === 'apart' ? 'primary' : '') + btn('accback', ACC_T.back, 'ghost') + '</div>';
  } else {
    h += '<p class="small" style="margin:0">' + ACC_T.more(accOf(p)) + '</p><div class="card"><div class="mixlist" style="margin:0">' + accFree(d).map((a) => '<div><b>' + ACC_NAMES[a] + '</b><span>' + esc(accInfo(d.list[a])) + '</span></div>').join('') + '</div></div>'
      + '<div class="next">' + btn('accmore', ACC_T.goMore, 'primary') + '<button type="button" class="btn ghost wide" data-act="close"' + off + '>' + ACC_T.noMore + '</button></div>';
  }
  if (UI.linking) h += '<p class="small" style="text-align:center;margin:0">' + ACC_T.wait + '</p>';
  if (d.err) h += '<div class="fb no">' + esc(d.err) + '</div>';
  return h;
}
function accPick(a) {
  const d = UI.sheet.data, p = DB.profiles[d.pid], twin = cloudTwin(d.code, a, p);
  d.err = twin ? ACC_T.errTaken(twin.name, a) : '';
  d.acc = a;
  if (twin) { refreshSheet(); return; }
  if (cloudPlan(p, d.code, a) === 'join' && !hasWork(p)) { accRun([a], true); return; } // в профиле пусто — объяснять нечего
  d.step = 'sure'; refreshSheet(); $('#sheet').scrollTop = 0;
}
// accs — что открыть; into — первый из них в самом профиле, остальные — отдельными профилями с тем же именем
async function accRun(accs, into) {
  const d = UI.sheet.data, p = DB.profiles[d.pid];
  if (UI.linking || !p || !accs.length) return;
  const more = d.step === 'more', moved = !!p.cloud && into;
  UI.linking = true; d.err = ''; refreshSheet();
  let err = '', done = 0, last = p;
  try {
    for (const a of accs) {
      if (into && !done) err = await cloudLink(p, d.code, a);
      else { const r = await cloudOpen(p.name, d.code, a); err = r.err || ''; if (r.p) last = r.p; }
      if (err) break;
      done++;
    }
  } finally { UI.linking = false; }
  const here = !!UI.sheet && UI.sheet.data === d;
  if (done && !into && !more && DB.profiles[last.id]) { DB.cur = last.id; saveDb(); }
  // экран с прежним прогрессом больше не нужен; открытое тем временем задание без ответа — тоже: оно из прежнего аккаунта
  if (done && (moved || me() !== p || !UI.view)) go({ view: null, task: null, answered: null, mixRes: null, tab: UI.view ? 'prog' : UI.tab });
  if (err) { if (here) { d.err = err; refreshSheet(); } else toast(err, 5000); return; }
  if (here) {
    if (!moved && into && !more && accs.length === 1 && accFree(d).length) { d.step = 'more'; refreshSheet(); return; } // без всплывающего сообщения: оно закрыло бы кнопки
    closeSheet();
  }
  toast(accs.length > 1 || more ? ACC_T.doneMany(done) : ACC_T.doneMove(last.name, accOf(last)), 3500);
}

// ---------- отправить прогресс ----------
function reportText(p) {
  const k = dayKey(), d = p.days[k];
  const t = totals(p);
  const lines = ['Negative Numbers — ' + p.name];
  if (accOf(p)) lines.push(ACC_T.report(accOf(p)));
  if (d && d.n) {
    lines.push('Сегодня, ' + dayText(k) + ': ' + tasksWord(d.n) + ', верно ' + d.ok + ' (' + pct(d.ok, d.n) + '%), ' + Math.round(d.s / 60) + ' мин.');
    if (d.tp.length) lines.push('Темы: ' + d.tp.map((id) => TOPIC[id].t + (d.m.includes(id) ? ' (освоена)' : '')).join('; ') + '.');
  } else {
    const last = Object.keys(p.days).filter((x) => p.days[x].n).sort().pop();
    lines.push('Сегодня заданий не было' + (last ? '; последнее занятие — ' + dayText(last) : '') + '.');
  }
  lines.push('Всего освоено тем: ' + t.m + ' из ' + TOPICS.length + '.');
  lines.push('', 'Код прогресса (вставить в приложении: кнопка «Ученик» → «Вставить код»):', packProfile(p));
  return lines.join('\n');
}
async function shareProgress() {
  const text = reportText(me());
  if (navigator.share) {
    UI.sharing = true; // пока открыто «Поделиться», обновление не включаем
    try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } finally { UI.sharing = false; }
  }
  openSheet('copy', { text });
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const ta = $('#outCode'); if (ta) { ta.focus(); ta.select(); try { return document.execCommand('copy'); } catch (e2) { return false; } }
    return false;
  }
}

// ---------- события ----------
// Второе касание того же места сразу после первого: экран уже сменился, и под пальцем другая кнопка (ответ → «Дальше», «Дальше» → вариант).
// Такое касание пропускаем. Касание в другом месте работает сразу. С клавиатуры «Дальше» ждёт столько же после ответа.
const ECHO_MS = 350, ECHO_PX = 48;
const TAP = { t: -1e9, x: 0, y: 0, answer: -1e9 };
function tapEcho(e, b) {
  const next = UI.answered && !UI.sheet && !!b.closest('.next');
  if (e.detail === 0) return next && e.timeStamp - TAP.answer < ECHO_MS;
  if ((next || b.dataset.opt !== undefined) && e.timeStamp - TAP.t < ECHO_MS && Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < ECHO_PX) return true;
  TAP.t = e.timeStamp; TAP.x = e.clientX; TAP.y = e.clientY;
  return false;
}
function onClick(e) {
  const b = e.target.closest('button, [data-act]');
  if (!b || b.disabled || tapEcho(e, b)) return;
  const act = b.dataset.act;
  const p = me();
  if (b.id === 'abBack') {
    if (UI.view === 'mixres') go({ view: null, tab: 'mix', mixRes: null });
    else go({ view: null, task: null, answered: null });
    return;
  }
  if (b.id === 'tMe') { openSheet('me'); return; }
  if (b.dataset.tab) { if (UI.tab !== b.dataset.tab) go({ tab: b.dataset.tab, view: null }); return; }
  if (b.dataset.opt !== undefined) { answer(+b.dataset.opt); return; }
  if (b.dataset.topic) {
    UI.topic = +b.dataset.topic; UI.view = 'topic'; UI.recent = []; newTask(); go(); return;
  }
  if (b.dataset.mk) { const k = b.dataset.mk; p.mix.k = p.mix.k.includes(k) ? p.mix.k.filter((x) => x !== k) : p.mix.k.concat(k); saveDb(); const y = window.scrollY; show(); window.scrollTo(0, y); return; }
  if (b.dataset.ml) { const l = +b.dataset.ml; p.mix.lv = p.mix.lv.includes(l) ? p.mix.lv.filter((x) => x !== l) : p.mix.lv.concat(l).sort(); saveDb(); const y = window.scrollY; show(); window.scrollTo(0, y); return; }
  if (b.dataset.themeSet) { store.set('theme', b.dataset.themeSet); applyTheme(b.dataset.themeSet); refreshSheet(); return; }
  switch (act) {
    case 'start': {
      const name = ($('#inName').value || '').trim();
      if (!name) { toast('Напишите имя'); $('#inName').focus(); return; }
      addProfile(name); go({ tab: 'prog', view: null }); return;
    }
    case 'next': nextStep(); return;
    case 'goto': UI.topic = +b.dataset.id; UI.recent = []; newTask(); go(); return;
    case 'back': go({ view: null, task: null, answered: null, mixRes: null }); return;
    case 'mixn': p.mix.n = Math.min(100, Math.max(5, p.mix.n + +b.dataset.d)); saveDb(); { const y = window.scrollY; show(); window.scrollTo(0, y); } return;
    case 'mixstart': startMix(); return;
    case 'mixgo': if (mixDone(p.run)) { finishMix(); return; } UI.view = 'mixrun'; newTask(); go(); return;
    case 'mixdrop': finishMix(); return;
    case 'share': shareProgress(); return;
    case 'paste': openSheet('paste'); setTimeout(() => { const t = $('#inCode'); if (t) t.focus(); }, 50); return;
    case 'close': closeSheet(); return;
    case 'copy': copyText(UI.sheet.data.text).then((ok) => toast(ok ? 'Скопировано — вставьте в сообщение' : 'Выделите текст и скопируйте вручную')); return;
    case 'readcode': {
      const text = $('#inCode').value;
      try { UI.sheet.data = { text, prof: unpackCode(text) }; } catch (err) { UI.sheet.data = { text, err: err.message }; }
      refreshSheet(); return;
    }
    case 'addcode': {
      const c = UI.sheet.data.prof;
      if (me()) backup('перед загрузкой кода');
      c.id = newProfile(c.name).id; c.imp = true;
      DB.profiles[c.id] = c; DB.cur = c.id; saveDb();
      closeSheet(); go({ view: null, tab: 'prog' }); toast('Добавлен ученик ' + c.name); return;
    }
    case 'merge': {
      const c = UI.sheet.data.prof, dst = DB.profiles[b.dataset.id];
      backup('перед загрузкой кода');
      mergeProfile(dst, c); cloudPaste(dst, c); DB.cur = dst.id; saveDb();
      if (dst.cloud) cloudSync(dst);
      closeSheet(); go({ view: null, tab: 'prog' }); toast('Прогресс объединён'); return;
    }
    case 'switch': if (b.dataset.id !== DB.cur) { DB.cur = b.dataset.id; saveDb(); closeSheet(); go({ view: null, tab: 'prog' }); toast(accOf(me()) ? ACC_T.doneMove(me().name, accOf(me())) : 'Сейчас: ' + me().name); cloudSync(me()); } return;
    case 'add': UI.sheet.data = { add: true }; refreshSheet(); setTimeout(() => $('#inNew') && $('#inNew').focus(), 30); return;
    case 'addok': { const n = ($('#inNew').value || '').trim(); if (!n) return; addProfile(n); closeSheet(); go({ view: null, tab: 'prog' }); toast('Добавлен ученик ' + n); return; }
    case 'rename': UI.sheet.data = { rename: true }; refreshSheet(); setTimeout(() => $('#inRen') && $('#inRen').focus(), 30); return;
    case 'renok': { const n = ($('#inRen').value || '').trim(); if (!n) return; p.name = n.slice(0, 40); saveDb(); UI.sheet.data = {}; refreshSheet(); show(); return; }
    case 'restore': {
      const bak = store.get('bak', [])[+b.dataset.i];
      if (!bak || !confirm('Вернуть копию от ' + new Date(bak.at).toLocaleString('ru-RU') + '? Текущее состояние сохранится отдельной копией.' + (Object.values(DB.profiles).some((x) => x.cloud) ? ' То, что уже сохранено в облаке, добавится снова.' : ''))) return;
      backup('перед возвратом копии');
      const was = DB.profiles;
      store.set('db', bak.db); loadDb(); cloudAfterRestore(was); saveDb(); cloudAll('force'); closeSheet(); go({ view: null, tab: 'prog' }); toast('Копия возвращена'); return;
    }
    case 'cloudin': UI.sheet.data = { cloud: true }; refreshSheet(); setTimeout(() => $('#inCloud') && $('#inCloud').focus(), 30); return;
    case 'cloudok': cloudConnect(); return;
    case 'acclist': accList(); return;
    case 'accpick': accPick(+b.dataset.acc); return;
    case 'accback': UI.sheet.data.step = 'pick'; UI.sheet.data.err = ''; refreshSheet(); return;
    case 'accgo': accRun([UI.sheet.data.acc], true); return;
    case 'accapart': accRun([UI.sheet.data.acc], false); return;
    case 'accall': accRun(accFree(UI.sheet.data), true); return;
    case 'accmore': accRun(accFree(UI.sheet.data), false); return;
    case 'cloudshow': UI.sheet.data = { showCode: true }; refreshSheet(); return;
    case 'cloudnow': cloudSync(p, 'force').then(() => { if (p.cloud) toast(p.cloud.err ? cloudErr(p.cloud.err) : p.cloud.dirty ? 'Отправляю…' : 'Сохранено в облаке', p.cloud.err ? 5000 : 2600); }); return;
    case 'cloudoff':
      if (!confirm('Отключить облако для «' + p.name + '»? Прогресс останется и на устройстве, и в облаке. Подключиться снова можно тем же кодом.')) return;
      cloudDrop(p); saveDb(); refreshSheet(); return;
    case 'upd': updManual(); return;
  }
}
function onKey(e) {
  if (UI.sheet) {
    if (e.key === 'Escape') closeSheet();
    else if (e.key === 'Enter' && e.target.id === 'inCloud') { e.preventDefault(); cloudConnect(); }
    return;
  }
  const a = document.activeElement;
  if (a && a.matches('input, textarea')) { if (e.key === 'Enter' && a.id === 'inName') { e.preventDefault(); $('[data-act="start"]').click(); } return; }
  if (UI.view === 'topic' || UI.view === 'mixrun') {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; } // клавишу держат: ответ и «Дальше» — разные нажатия
    if (!UI.answered && /^[1-6]$/.test(e.key)) { answer(+e.key - 1); e.preventDefault(); }
    else if (UI.answered && e.key === 'Enter' && a === document.body) { const nb = $('#bNext'); if (nb) { nb.click(); e.preventDefault(); } }
  }
}
