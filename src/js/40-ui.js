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
  $('#tMe').hidden = $('#tSet').hidden = !root || !me();
  let title = APP.name;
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
  if (!p) app.innerHTML = viewEntry(); // вход — 42-entry.js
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
function viewProg() {
  const p = me();
  let h = todayCard(p) + hintCard();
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
// окна: вид → содержимое; ACTS — что делают кнопки (data-act), ENTER — какую кнопку нажимает Enter в поле. Дополняют 42, 44 и 46
const SHEETS = {
  copy: (p, d) => sheetHead('Отправить прогресс') + '<p class="small" style="margin:0">Скопируйте текст и отправьте репетитору (Telegram, WhatsApp).</p><textarea class="text" id="outCode" readonly>' + esc(d.text) + '</textarea><button type="button" class="btn primary wide" data-act="copy">Скопировать</button>',
};
const ACTS = {}, ENTER = {};
// back — кнопка «Назад» (data-act)
const sheetHead = (title, back) => '<div class="sh-head">' + (back ? '<button type="button" class="sh-x" data-act="' + back + '" aria-label="Назад">‹</button>' : '') + '<h2>' + title + '</h2><button type="button" class="sh-x" data-act="close" aria-label="Закрыть">✕</button></div>';
function sheetHtml() {
  const s = UI.sheet, p = me();
  return SHEETS[s.kind] ? SHEETS[s.kind](p, s.data) : '';
}

// ---------- отправить прогресс ----------
function reportText(p) {
  const k = dayKey(), d = p.days[k];
  const t = totals(p);
  const lines = [APP.name + ' — ' + p.name];
  if (accOf(p)) lines.push(ACC_T.report(accOf(p)));
  if (d && d.n) {
    lines.push('Сегодня, ' + dayText(k) + ': ' + tasksWord(d.n) + ', верно ' + d.ok + ' (' + pct(d.ok, d.n) + '%), ' + Math.round(d.s / 60) + ' мин.');
    if (d.tp.length) lines.push('Темы: ' + d.tp.map((id) => TOPIC[id].t + (d.m.includes(id) ? ' (освоена)' : '')).join('; ') + '.');
  } else {
    const last = Object.keys(p.days).filter((x) => p.days[x].n).sort().pop();
    lines.push('Сегодня заданий не было' + (last ? '; последнее занятие — ' + dayText(last) : '') + '.');
  }
  lines.push('Всего освоено тем: ' + t.m + ' из ' + TOPICS.length + '.');
  lines.push('', 'Код прогресса (вставить в приложении: кнопка «Настройки» → «Перенести прогресс без интернета»):', packProfile(p));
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
  if (b.id === 'tMe') { meOpen(); return; }
  if (b.id === 'tSet') { openSheet('settings'); return; }
  if (b.dataset.tab) { if (UI.tab !== b.dataset.tab) go({ tab: b.dataset.tab, view: null }); return; }
  if (b.dataset.opt !== undefined) { answer(+b.dataset.opt); return; }
  if (b.dataset.topic) {
    UI.topic = +b.dataset.topic; UI.view = 'topic'; UI.recent = []; newTask(); go(); return;
  }
  if (b.dataset.mk) { const k = b.dataset.mk; p.mix.k = p.mix.k.includes(k) ? p.mix.k.filter((x) => x !== k) : p.mix.k.concat(k); saveDb(); const y = window.scrollY; show(); window.scrollTo(0, y); return; }
  if (b.dataset.ml) { const l = +b.dataset.ml; p.mix.lv = p.mix.lv.includes(l) ? p.mix.lv.filter((x) => x !== l) : p.mix.lv.concat(l).sort(); saveDb(); const y = window.scrollY; show(); window.scrollTo(0, y); return; }
  if (b.dataset.themeSet) { store.set('theme', b.dataset.themeSet); applyTheme(b.dataset.themeSet); refreshSheet(); return; }
  if (ACTS[act]) { ACTS[act](b, p); return; }
  switch (act) {
    case 'next': nextStep(); return;
    case 'goto': UI.topic = +b.dataset.id; UI.recent = []; newTask(); go(); return;
    case 'back': go({ view: null, task: null, answered: null, mixRes: null }); return;
    case 'mixn': p.mix.n = Math.min(100, Math.max(5, p.mix.n + +b.dataset.d)); saveDb(); { const y = window.scrollY; show(); window.scrollTo(0, y); } return;
    case 'mixstart': startMix(); return;
    case 'mixgo': if (mixDone(p.run)) { finishMix(); return; } UI.view = 'mixrun'; newTask(); go(); return;
    case 'mixdrop': finishMix(); return;
    case 'share': shareProgress(); return;
    case 'close': closeSheet(); return;
    case 'copy': copyText(UI.sheet.data.text).then((ok) => toast(ok ? 'Скопировано — вставьте в сообщение' : 'Выделите текст и скопируйте вручную')); return;
  }
}
function onKey(e) {
  if (UI.sheet) {
    if (e.key === 'Escape') closeSheet();
    else if (e.key === 'Enter' && ENTER[e.target.id]) { e.preventDefault(); $('#sheet [data-act="' + ENTER[e.target.id] + '"]').click(); }
    return;
  }
  const a = document.activeElement;
  if (a && a.matches('input, textarea')) { if (e.key === 'Enter' && ENTER[a.id]) { e.preventDefault(); $('[data-act="' + ENTER[a.id] + '"]').click(); } return; }
  if (UI.view === 'topic' || UI.view === 'mixrun') {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; } // клавишу держат: ответ и «Дальше» — разные нажатия
    if (!UI.answered && /^[1-6]$/.test(e.key)) { answer(+e.key - 1); e.preventDefault(); }
    else if (UI.answered && e.key === 'Enter' && a === document.body) { const nb = $('#bNext'); if (nb) { nb.click(); e.preventDefault(); } }
  }
}
