// Проверка заданий: каждая тема, тысячи случайных заданий. Ответ пересчитывается независимо от генератора:
// запись условия (как её видит ученик) разбирается заново своим разборщиком с порядком действий
// (−3² = −9, (−3)² = 9, скобки, × и ÷ раньше + и −) и считается. Проверяется:
//   ровно один верный вариант, он равен пересчитанному ответу, остальные — другие числа и не повторяются;
//   все числа целые, ответ по модулю не больше 100, деление нацело;
//   запись: отрицательное число после знака действия — в скобках, нет «+ −», «undefined» и т. п.;
//   «знак ответа» — ровно у одного варианта нужный знак, ни один не равен нулю;
//   задачи — числа задачи есть в тексте, у всех вариантов одна единица измерения;
//   решения от 24.12.2026: отрицательные числа есть в каждом примере тем 5, 10, 12; лифт не уезжает ниже этажей из текста;
//   верный ответ не угадать по величине (место среди шести по возрастанию), в умножении неверные — только типичные ошибки.
// Запуск: node tests/gen.js [число заданий на тему, по умолчанию 3000]   --show — показать примеры
const { load } = require('./load');
const G = load();
const N = +(process.argv.filter((a) => /^\d+$/.test(a))[0] || 3000);
let fails = 0, total = 0;
const bad = (msg) => { fails++; if (fails <= 40) console.log('  ✗ ' + msg); };

// ---------- независимый разбор записи ----------
function calc(text, vals) {
  const s = text.replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const err = (m) => { throw new Error(m + ' в «' + text + '» на ' + i); };
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '−') { const op = s[i++]; const b = term(); v = op === '+' ? v + b : v - b; }
    return v;
  }
  function term() {
    let v = unary();
    for (;;) {
      if (peek() === '×') { i++; v *= unary(); }
      else if (peek() === '÷') { i++; const b = unary(); if (b === 0 || v % b !== 0) err('деление не нацело'); v /= b; }
      else if (peek() && /[a-z]/.test(peek())) v *= power(); // 2x, xy
      else return v;
    }
  }
  function unary() { if (peek() === '−') { i++; return -unary(); } return power(); }
  function power() {
    let v = primary();
    if (peek() === '²') { i++; v = v * v; } else if (peek() === '³') { i++; v = v * v * v; }
    return v;
  }
  function primary() {
    const c = peek();
    if (c === '(') { i++; const v = expr(); if (s[i++] !== ')') err('нет «)»'); return v; }
    if (/\d/.test(c)) { let j = i; while (/\d/.test(s[j])) j++; const v = +s.slice(i, j); i = j; return v; }
    if (c && /[a-z]/.test(c)) { i++; if (!vals || !(c in vals)) err('неизвестная буква ' + c); return vals[c]; }
    return err('непонятный знак «' + c + '»');
  }
  const v = expr();
  if (i !== s.length) err('лишнее');
  return v;
}
const numsIn = (t) => (t.match(/\d+/g) || []).map(Number);
const optNum = (h) => { const m = G.plain(h).match(/^(−?)(\d+)(.*)$/); return m ? { v: (m[1] ? -1 : 1) * +m[2], unit: m[3] } : null; };

function checkText(t, where) {
  if (/undefined|NaN|null|object|Infinity/.test(t)) return where + ': мусор в записи «' + t + '»';
  if (/[+−×÷]\s*[+−×÷]/.test(t)) return where + ': два знака подряд (нет скобок) «' + t + '»';
  if (/-/.test(t)) return where + ': дефис вместо минуса «' + t + '»';
  if (/\(\s*\)/.test(t)) return where + ': пустые скобки';
  if (/[.,\/]\d/.test(t)) return where + ': дробь «' + t + '»';
  return null;
}

function verify(task, label, topic) {
  const o = task.opts;
  if (!o || o.length !== 6) return bad(label + ': вариантов ' + (o && o.length));
  if (o.filter((x) => x.ok).length !== 1) return bad(label + ': верных вариантов ' + o.filter((x) => x.ok).length);
  if (new Set(o.map((x) => G.plain(x.h))).size !== 6) return bad(label + ': одинаковая запись вариантов');
  const xt = G.plain(task.x || '');
  const show = () => (task.story || task.q) + ' ' + xt + ' ' + G.plain(task.x2 || '') + ' → ' + o.map((x) => (x.ok ? '[' : '') + G.plain(x.h) + (x.ok ? ']' : '')).join(' ; ');
  for (const h of [xt, G.plain(task.x2 || '')].concat(o.map((x) => G.plain(x.h)))) { const e = checkText(h, label); if (e) return bad(e + ' | ' + show()); }
  const c = task.chk;
  try {
    if (c.t === 'sign') {
      if (!/^Which calculation gives a (negative|positive) answer\?$/.test(task.q)) return bad(label + ': формулировка ' + task.q);
      const want = /negative/.test(task.q) ? -1 : 1;
      for (const x of o) {
        const v = calc(G.plain(x.h));
        if (v === 0) return bad(label + ': вариант равен нулю: ' + show());
        if ((Math.sign(v) === want) !== x.ok) return bad(label + ': знак варианта не тот: ' + G.plain(x.h) + ' = ' + v + ' | ' + show());
        if (numsIn(G.plain(x.h)).some((n) => n > 100)) return bad(label + ': число больше 100: ' + show());
      }
      total++; return;
    }
    let right;
    if (c.t === 'num') {
      if (task.q !== 'Work out') return bad(label + ': формулировка ' + task.q);
      right = calc(xt);
      if (numsIn(xt).some((n) => n > 100)) return bad(label + ': число больше 100: ' + show());
    } else if (c.t === 'sub') {
      if (task.q !== 'Find the value of') return bad(label + ': формулировка ' + task.q);
      const when = G.plain(task.x2);
      for (const k of Object.keys(c.vals)) if (!when.includes(k + ' = ' + (c.vals[k] < 0 ? '−' + -c.vals[k] : c.vals[k]))) return bad(label + ': в «when» нет ' + k + ': ' + show());
      if (!Object.values(c.vals).some((v) => v < 0)) return bad(label + ': нет отрицательного значения: ' + show());
      right = calc(xt, c.vals);
    } else if (c.t === 'word') {
      right = calc(c.e);
      const words = numsIn(task.story);
      for (const n of numsIn(c.e)) if (!words.includes(n)) return bad(label + ': числа ' + n + ' нет в тексте задачи: ' + show());
      if (!/\?$/.test(task.story)) return bad(label + ': задача без вопроса');
    } else return bad(label + ': неизвестный тип проверки ' + c.t);
    if (!Number.isInteger(right) || Math.abs(right) > 100) return bad(label + ': ответ ' + right + ' не целый или больше 100: ' + show());
    const nums = o.map((x) => optNum(x.h));
    if (nums.some((x) => !x)) return bad(label + ': вариант не число: ' + show());
    if (new Set(nums.map((x) => x.unit)).size !== 1) return bad(label + ': разные единицы: ' + show());
    if (new Set(nums.map((x) => x.v)).size !== 6) return bad(label + ': два варианта равны: ' + show());
    o.forEach((x, k) => { if ((nums[k].v === right) !== x.ok) throw new Error('верный вариант не тот (ответ ' + right + ')'); });
    if (nums.some((x) => Math.abs(x.v) > 200)) return bad(label + ': вариант больше 200: ' + show());
  } catch (e) { return bad(label + ': ' + e.message + ' | ' + show()); }
  total++;
}

let seed = 1;
const examples = [];
for (const t of G.TOPICS) {
  const n0 = total;
  for (let i = 0; i < N; i++) {
    G.seedRnd(seed++);
    let task;
    try { task = G.genTask(t.id, null, null); } catch (e) { bad(`тема ${t.id}: ${e.message}`); continue; }
    verify(task, `тема ${t.id}`, t);
    if (i < 4) examples.push(`${t.id}. ${task.story || task.q} ${G.plain(task.x || '')} ${G.plain(task.x2 || '')} → ${task.opts.map((x) => (x.ok ? '[' : '') + G.plain(x.h) + (x.ok ? ']' : '')).join(' ; ')}`);
  }
  console.log(`  тема ${String(t.id).padStart(2)} ${G.L10N.dict.ru['t' + t.id]}: ${total - n0} заданий`);
}
// решения от 24.12.2026: считаем по записи, которую видит ученик, — по 4000 заданий темы
const val = (o) => optNum(o.h).v;
const share = (x, n) => (x / n * 100).toFixed(1) + ' %';
for (const t of G.TOPICS) {
  const M = 4000, place = [0, 0, 0, 0, 0, 0], wrong = [];
  let pos = 0, neg = 0, lifts = 0;
  G.seedRnd(5000 + t.id);
  for (let i = 0; i < M; i++) {
    const k = G.genTask(t.id, null, null);
    if (k.chk.t === 'sign') continue; // там варианты — выражения, и нужный знак по условию один
    const right = val(k.opts.find((o) => o.ok)), x = G.plain(k.x || ''), note = (x || k.story) + ' → ' + right;
    place[k.opts.map(val).sort((a, b) => a - b).indexOf(right)]++;
    if (right > 0) pos++; else if (right < 0) neg++;
    if (t.id === 5) { // суммы по ходу счёта: первое число, первые два, …
      const parts = x.split(/ (?=[+−] )/);
      if (!parts.some((_, j) => calc(parts.slice(0, j + 1).join(' ')) < 0)) wrong.push('нигде нет отрицательного числа: ' + note);
    }
    if ((t.id === 10 || t.id === 12) && !/(^|\()−\d/.test(x)) wrong.push('нет отрицательного числа: ' + note);
    if (t.id === 3) {
      const [a, b] = x.split(' × ').map((s) => calc(s)), s = Math.sign(right), A = Math.abs(a), B = Math.abs(b);
      const typical = new Set([-right, a + b, A + B, -(A + B)]);
      for (const [p, q] of [[1, 0], [0, 1], [1, 1], [2, 0], [0, 2]]) { typical.add(s * (A + p) * (B + q)); if (p < 2 && q < 2) typical.add(s * (A - p) * (B - q)); }
      const odd = k.opts.filter((o) => !o.ok && !typical.has(val(o)));
      if (odd.length) wrong.push('вариант — не типичная ошибка: ' + odd.map(val) + ' | ' + note);
      if (!k.opts.some((o) => val(o) === -right)) wrong.push('нет варианта с ошибкой в знаке: ' + note);
    }
    const warm = (k.story || '').match(/^At midday .* and in \w+ it is (−?\d+) °C\./);
    if (warm && !(calc(warm[1]) >= 20 && calc(warm[1]) <= 35)) wrong.push('тёплый город — не 20–35 °C: ' + note);
    const lift = (k.story || '').match(/below it: (.*?)\. A lift is on floor (\d+)\. It goes down (\d+) floors/);
    if (lift) {
      lifts++;
      const low = Math.min(...lift[1].split(', ').map((s) => calc(s)));
      if (+lift[2] - +lift[3] !== right || right < low || right >= 0) wrong.push('такого этажа в доме нет: ' + note);
    }
  }
  if (wrong.length) bad(`тема ${t.id}: ${wrong.length} из ${M} — ${wrong[0]}`);
  if (t.id === 7 || t.id === 11) continue;
  const max = Math.max(...place), lim = t.id === 3 ? 25 : 35;
  if (max / M * 100 > lim) bad(`тема ${t.id}: верный ответ слишком часто на одном месте по величине — ${place.map((x) => share(x, M)).join(' / ')} (не больше ${lim} %)`);
  if (t.id === 5 && Math.abs(pos - neg) / M > 0.1) bad(`тема 5: ответы перекошены — положительных ${share(pos, M)}, отрицательных ${share(neg, M)}`);
  if (t.id === 15 && !lifts) bad('тема 15: задачи про лифт не встретились или текст изменился');
}
// разнообразие: в каждой теме мало повторов
for (const t of G.TOPICS) {
  const keys = new Set();
  G.seedRnd(777 + t.id);
  for (let i = 0; i < 200; i++) keys.add(G.genTask(t.id, null, null).key);
  if (keys.size < 70) bad(`тема ${t.id}: мало разных заданий (${keys.size} из 200)`);
}
// сам разборщик: порядок действий и степени
const selfTest = [['−3²', -9], ['(−3)²', 9], ['−2³', -8], ['(−2)³', -8], ['5 − (−3)', 8], ['2 + 3 × (−4)', -10], ['−12 ÷ 4 × (−2)', 6], ['−2 × (5 − 8)', 6], ['10 − 4 − 3', 3]];
for (const [e, v] of selfTest) if (calc(e) !== v) bad(`разборщик: ${e} = ${calc(e)}, а не ${v}`);
if (calc('2x − 5', { x: -3 }) !== -11 || calc('x² − 3x', { x: -2 }) !== 10 || calc('xy + 4', { x: -2, y: 3 }) !== -2) bad('разборщик: подстановка');
// темы: номера не повторяются, у каждой — уровень и раздел
const ids = G.TOPICS.map((t) => t.id);
if (new Set(ids).size !== ids.length) bad('номера тем повторяются');
for (const t of G.TOPICS) if (![1, 2, 3, 4].includes(t.lv) || !G.KINDS.some((K) => K.k === t.k)) bad(`тема ${t.id}: уровень или раздел`);
if (process.argv.includes('--show')) console.log(examples.join('\n'));
console.log(fails ? `\nНе прошло: ${fails} (проверено ${total})` : `\nВсё прошло: проверено ${total} заданий`);
process.exit(fails ? 1 : 0);
