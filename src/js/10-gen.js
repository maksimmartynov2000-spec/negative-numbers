// ===================== Генераторы заданий =====================
// Тема — тип задания одного уровня и одного раздела (kind: 'a' — сложение и вычитание, 'm' — умножение и деление,
// 'o' — порядок действий и подстановка, 'w' — задачи). Генератор возвращает задание:
//   { q: формулировка (по-английски), x: выражение (html), x2: строка под выражением, story: текст задачи,
//     opts: [6 вариантов {h, ok}], chk: данные для независимой проверки в tests/gen.js }
// Решения владельца (11.12.2026): только целые числа, по модулю не больше 100 (и в условии, и в ответе);
// запись как в британских учебниках; неверные варианты — типичные ошибки, потом правдоподобные соседние числа.

// ---------- случайные числа ----------
let RND = Math.random;
function seedRnd(seed) { // mulberry32 — для тестов и для примеров в списке тем
  let a = seed >>> 0;
  RND = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ri = (a, b) => a + Math.floor(RND() * (b - a + 1));
const pick = (arr) => arr[Math.floor(RND() * arr.length)];
const chance = (p) => RND() < p;
function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(RND() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const sgn = () => (chance(0.5) ? 1 : -1);
const LIM = 100;
const okNum = (v) => Number.isInteger(v) && Math.abs(v) <= LIM;
const fail = (why) => { throw new Error(why); };

// ---------- шесть вариантов-чисел ----------
// cands — значения «с типичными ошибками» (берутся первыми, в случайном порядке), потом — соседние числа
function sixNums(correct, cands, unit) {
  const vals = [correct];
  const add = (v) => { if (vals.length < 6 && Number.isInteger(v) && Math.abs(v) <= 2 * LIM && !vals.includes(v)) vals.push(v); };
  shuffle(cands).forEach(add);
  add(-correct);
  const step = Math.abs(correct) > 20 ? 10 : 2;
  for (let i = 0; vals.length < 6 && i < 300; i++) add(pick([correct, -correct]) + pick([-1, 1]) * ri(1, step));
  if (vals.length < 6) fail('не набралось шести вариантов');
  return shuffle(vals).map((v) => ({ h: numH(v) + (unit || ''), v, ok: v === correct }));
}
// Шесть вариантов, где верный стоит на заданном месте по величине: weights — веса мест от самого маленького до самого большого.
// Иначе верный ответ можно угадать, не считая: «всегда самый маленький» (решение владельца от 24.12.2026).
// errs — типичные ошибки по важности: сначала берутся первые. Не хватает с нужной стороны — место ближайшее возможное.
function placedNums(correct, errs, weights) {
  const uniq = errs.filter((v, i) => v !== correct && v !== 0 && Math.abs(v) <= 2 * LIM && errs.indexOf(v) === i);
  const lo = uniq.filter((v) => v < correct), hi = uniq.filter((v) => v > correct);
  if (uniq.length < 5) fail('не набралось шести вариантов');
  let x = RND() * weights.reduce((a, b) => a + b, 0), place = 0;
  while (place < 5 && (x -= weights[place]) >= 0) place++;
  place = Math.max(5 - hi.length, Math.min(lo.length, place));
  const vals = [correct].concat(lo.slice(0, place), hi.slice(0, 5 - place));
  return shuffle(vals).map((v) => ({ h: numH(v), v, ok: v === correct }));
}
// есть ли в выражении отрицательное число: −4, (−3)², −3²
const hasNeg = (n) => (n.k === 'b' ? hasNeg(n.a) || hasNeg(n.b) : n.k === 'par' ? hasNeg(n.a) : n.k === 'negpow' || n.v < 0);

// значение выражения со всеми ошибками из списка (те, что дают целое число)
const errVals = (node, modes, vals) => modes.map((m) => ev(node, m, vals)).filter((v) => Number.isInteger(v));

// задание «Work out» по выражению
function workOut(node, extra, modes) {
  const v = ev(node);
  if (!okNum(v)) fail('ответ вне диапазона');
  const cands = errVals(node, modes || ['dbl', 'mm', 'lr', 'sq'], {}).concat(extra || []);
  return { q: 'Work out', x: render(node), opts: sixNums(v, cands), chk: { t: 'num' } };
}

// ---------- суммы: термы {op: '+'|'-', v} ----------
// первый терм — op '+'; v < 0 после знака действия пишется в скобках
function chain(terms, firstPar) {
  let node = N(terms[0].v, firstPar);
  for (let i = 1; i < terms.length; i++) node = B(terms[i].op, node, N(terms[i].v));
  return node;
}
const contrib = (t) => (t.op === '-' ? -t.v : t.v);
// ошибки в сумме: знак одного слагаемого перепутан (каждое по очереди), все числа сложены без знаков
function sumErrs(terms) {
  const c = terms.map(contrib), s = c.reduce((a, b) => a + b, 0);
  const out = c.map((x) => s - 2 * x);
  const abs = c.reduce((a, b) => a + Math.abs(b), 0);
  out.push(abs, -abs);
  return out;
}

// ---------- 1. Сложение и вычитание: −7 + 12, 3 − 8, −5 − 9 ----------
function genAdd1() {
  const big = chance(0.3);
  const a = ri(2, big ? 45 : 20), b = ri(2, big ? 45 : 20);
  const form = pick(['-a+b', '-a+b', 'a-b', 'a-b', '-a-b']);
  let terms;
  if (form === '-a+b') terms = [{ op: '+', v: -a }, { op: '+', v: b }];
  else if (form === 'a-b') terms = [{ op: '+', v: Math.min(a, b) }, { op: '-', v: Math.max(a, b) + (a === b ? 3 : 0) }];
  else terms = [{ op: '+', v: -a }, { op: '-', v: b }];
  // к ошибкам в знаке — ошибки счёта рядом с ответом, с обеих сторон
  const v = terms.reduce((s, t) => s + contrib(t), 0), step = Math.abs(v) > 20 ? 10 : 2;
  const errs = shuffle(sumErrs(terms).concat(-v)).concat(shuffle(Array.from({ length: 2 * step }, (_, i) => v + (i < step ? i - step : i - step + 1))));
  const node = chain(terms);
  return { q: 'Work out', x: render(node), opts: placedNums(v, errs, v > 0 ? [0, 0, 20, 25, 55, 0] : form === '-a-b' ? [50, 30, 20, 0, 0, 0] : [0, 40, 25, 35, 0, 0]), chk: { t: 'num' } };
}

// ---------- 2. Плюс и минус отрицательного числа: 6 − (−4), (−3) − (−9), 5 + (−9), (−4) + (−7) ----------
function genAdd2() {
  const big = chance(0.25);
  const a = ri(2, big ? 40 : 20), b = ri(2, big ? 40 : 20);
  const terms = [{ op: '+', v: sgn() * a }, { op: pick(['+', '-', '-']), v: -b }];
  return workOut(chain(terms, terms[0].v < 0 && chance(0.5)), sumErrs(terms), ['dbl']);
}

// ---------- 3. Умножение: −6 × 4, (−7) × (−3), 5 × (−8) ----------
function genMul1() {
  let a, b;
  do { a = ri(2, 12); b = ri(2, 12); } while (a * b > LIM);
  const sa = sgn(), sb = sa > 0 ? -1 : sgn();
  const node = B('*', N(sa * a, chance(0.4)), N(sb * b));
  const s = sa * sb, p = s * a * b;
  // знак; соседняя строка таблицы, сложили вместо умножения; соседняя строка и столбец, через строку
  const errs = [-p].concat(
    shuffle([s * (a - 1) * b, s * a * (b - 1), s * (a + 1) * b, s * a * (b + 1), sa * a + sb * b, a + b, -(a + b)]),
    shuffle([s * (a - 1) * (b - 1), s * (a + 1) * (b + 1)]), shuffle([s * (a + 2) * b, s * a * (b + 2)]));
  return { q: 'Work out', x: render(node), opts: placedNums(p, errs, p > 0 ? [0, 0, 15, 15, 20, 50] : [20, 20, 20, 20, 20, 0]), chk: { t: 'num' } };
}

// ---------- 4. Деление: −24 ÷ 6, (−36) ÷ (−9), 45 ÷ (−5) ----------
function genDiv1() {
  let q, b;
  do { q = ri(2, 12); b = ri(2, 12); } while (q * b > LIM);
  const sq = sgn(), sb = sgn();
  const qq = sq * q, bb = sb * b, a = qq * bb;
  if (a > 0 && bb > 0) return genDiv1(); // хотя бы одно отрицательное
  const node = B('/', N(a, chance(0.4)), N(bb));
  return workOut(node, [qq + 1, qq - 1, -qq + 1, -qq - 1, a + bb, a - bb], ['mm']);
}

// ---------- 5. Цепочка без скобок: −7 + 12 − 5 − 9 + 4 ----------
function genChain1() {
  const n = pick([4, 4, 5]);
  const want = sgn(); // положительных и отрицательных ответов поровну
  for (let k = 0; k < 200; k++) {
    const terms = [{ op: '+', v: sgn() * ri(1, 20) }];
    for (let i = 1; i < n; i++) terms.push({ op: pick(['+', '-']), v: ri(1, 20) });
    if (!terms.some((t, i) => i > 0 && t.op === '-')) terms[ri(1, n - 1)].op = '-';
    // отрицательное число есть всегда: первое, по ходу счёта или в ответе; 18 + 10 − 17 + 10 не подходит
    let sum = 0, below = false;
    for (const t of terms) { sum += contrib(t); if (sum < 0) below = true; }
    if (!below || sum * want < 0) continue;
    return workOut(chain(terms), sumErrs(terms), []);
  }
  fail('не подобралось');
}

// ---------- 6. Цепочка со скобками: −6 − (−8) + (−3) − 5 ----------
function genChain2() {
  const n = pick([4, 4, 5]);
  const terms = [{ op: '+', v: sgn() * ri(1, 20) }];
  for (let i = 1; i < n; i++) terms.push({ op: pick(['+', '-']), v: sgn() * ri(1, 20) });
  const negs = terms.slice(1).filter((t) => t.v < 0);
  if (negs.length < 2) { terms[1].v = -Math.abs(terms[1].v); terms[2].v = -Math.abs(terms[2].v); }
  if (!terms.slice(1).some((t) => t.op === '-' && t.v < 0)) terms[pick([1, 2])].op = '-';
  return workOut(chain(terms, terms[0].v < 0 && chance(0.3)), sumErrs(terms), ['dbl']);
}

// ---------- знак ответа: шесть выражений, у одного знак не такой, как у остальных ----------
function signTask(make, kind) {
  const want = chance(0.65) ? -1 : 1; // чаще ищем отрицательный
  const opts = [];
  const seen = new Set();
  for (let i = 0; opts.length < 6 && i < 500; i++) {
    const s = opts.length === 0 ? want : -want;
    const node = make(s);
    const v = ev(node);
    if (!Number.isInteger(v) || v === 0 || Math.sign(v) !== s) continue;
    const h = render(node);
    if (seen.has(h)) continue;
    seen.add(h);
    opts.push({ h, ok: opts.length === 0 });
  }
  if (opts.length < 6) fail('не набралось шести вариантов');
  const q = want < 0 ? 'Which calculation gives a negative answer?' : 'Which calculation gives a positive answer?';
  return { q, x: '', opts: shuffle(opts), chk: { t: 'sign', want, kind } };
}

// ---------- 7. Знак суммы: какое выражение даёт отрицательный ответ? ----------
function genSign1() {
  return signTask((s) => {
    const a = ri(11, 99), b = ri(11, 99);
    if (Math.abs(a - b) < 4) return N(0);
    const form = pick(['-a+b', 'a-b', '-a-b', 'a-(-b)', '-a-(-b)', 'a+(-b)']);
    switch (form) {
      case '-a+b': return B('+', N(-a), N(b));
      case 'a-b': return B('-', N(a), N(b));
      case '-a-b': return B('-', N(-a), N(b));
      case 'a-(-b)': return B('-', N(a), N(-b));
      case '-a-(-b)': return B('-', N(-a, chance(0.4)), N(-b));
      default: return B('+', N(a), N(-b));
    }
  }, 'sum');
}

// ---------- 8. Умножение нескольких чисел: (−2) × 5 × (−3) ----------
function factors(n, maxP) {
  for (let k = 0; k < 200; k++) {
    const f = [];
    for (let i = 0; i < n; i++) f.push(ri(1, 6) === 1 ? 1 : ri(2, 6));
    const p = f.reduce((a, b) => a * b, 1);
    if (p > maxP || f.filter((x) => x === 1).length > 1) continue;
    const s = f.map(() => sgn());
    if (!s.some((x) => x < 0)) s[ri(0, n - 1)] = -1;
    return f.map((x, i) => s[i] * x);
  }
  fail('не подобрались множители');
}
function genMul2() {
  const f = factors(pick([3, 3, 4]), LIM);
  let node = N(f[0], f[0] < 0 && chance(0.4));
  for (let i = 1; i < f.length; i++) node = B('*', node, N(f[i]));
  const p = f.reduce((a, b) => a * b, 1);
  return workOut(node, [f.reduce((a, b) => a + b, 0), p / f[0] + f[0]], ['mm']);
}

// ---------- 9. Умножение и деление: (−48) ÷ 6 × (−2), −6 × 8 ÷ (−4) ----------
function genMulDiv() {
  for (let k = 0; k < 200; k++) {
    const kind = pick(['md', 'dm', 'dd']);
    const s = () => sgn();
    let a, b, c;
    if (kind === 'md') { b = ri(2, 12); c = ri(2, 10); a = c * ri(1, 6); if (Math.abs(a * b) > LIM) continue; a = s() * a; b = s() * b; c = s() * c; }
    else if (kind === 'dm') { b = ri(2, 10); const q = ri(2, 10); a = b * q; c = ri(2, 6); if (a > LIM || q * c > LIM) continue; a = s() * a; b = s() * b; c = s() * c; }
    else { c = ri(2, 5); b = ri(2, 6); const q = ri(1, 6); a = q * b * c; if (a > LIM) continue; a = s() * a; b = s() * b; c = s() * c; }
    if ([a, b, c].filter((x) => x < 0).length === 0) continue;
    const op1 = kind === 'md' ? '*' : '/', op2 = kind === 'dm' ? '*' : '/';
    const node = B(op2, B(op1, N(a, a < 0 && chance(0.4)), N(b)), N(c));
    const v = ev(node);
    if (!okNum(v) || v === 0) continue;
    const wrongOrder = op1 === '*' && op2 === '/' ? null : ev(B(op1, N(a), Par(B(op2, N(b), N(c)))));
    return workOut(node, [wrongOrder, v + 1, v - 1, -v + 2].filter((x) => x !== null), ['mm']);
  }
  fail('не подобралось');
}

// ---------- 10. Степени: (−3)², −3², (−2)³, (−4)² − 3² ----------
function genPow() {
  const form = pick(['sq', 'negsq', 'cube', 'negcube', 'sum', 'sum', 'mul']);
  let node, extra = [];
  if (form === 'sq') { const a = ri(2, 10); node = Pow(-a, 2); extra = [-2 * a, 2 * a]; }
  else if (form === 'negsq') { const a = ri(2, 10); node = NegPow(a, 2); extra = [-2 * a, 2 * a]; }
  else if (form === 'cube') { const a = ri(2, 4); node = Pow(-a, 3); extra = [-3 * a, 3 * a, a * a * a]; }
  else if (form === 'negcube') { const a = ri(2, 4); node = NegPow(a, 3); extra = [-3 * a, 3 * a]; }
  else if (form === 'mul') { // 2 × (−3)², −2 × 3²
    const a = ri(2, 6), c = sgn() * ri(2, 5);
    if (Math.abs(c) * a * a > LIM) return genPow();
    node = B('*', N(c, c < 0 && chance(0.3)), c > 0 || chance(0.6) ? Pow(-a, 2) : Pow(a, 2)); // без минусов (3 × 4²) не бывает
    extra = [c * a * 2, (c * a) * (c * a), -c * a * a];
  } else {
    const a = ri(2, 7), b = ri(2, 7);
    const first = chance(0.5) ? Pow(-a, 2) : NegPow(a, 2);
    const second = chance(0.5) ? Pow(-b, 2) : chance(0.5) ? Pow(b, 2) : Pow(-ri(2, 3), 3);
    node = B(pick(['+', '-']), first, second);
    if (second.k === 'pow' && second.v < 0 && second.e === 2 && first.k === 'negpow' && node.op === '+' && a === b) return genPow();
  }
  return workOut(node, extra, ['sq']);
}

// ---------- 11. Знак произведения: какое выражение даёт отрицательный ответ? ----------
function genSign2() {
  return signTask(() => {
    const n = pick([2, 3, 3, 4]);
    let node = null;
    for (let i = 0; i < n; i++) {
      const v = sgn() * ri(2, 19);
      if (!node) node = N(v, v < 0 && chance(0.4));
      else {
        const op = i === n - 1 && chance(0.25) && ev(node) % Math.abs(v) === 0 ? '/' : '*';
        node = B(op, node, N(v));
      }
    }
    return node;
  }, 'prod');
}

// ---------- 12. Порядок действий: −3 × 4 + 5, 12 ÷ (−4) − 2 × (−3) ----------
function mulTerm(maxP) { // произведение или частное двух чисел, хотя бы одно бывает отрицательным
  let a, b;
  do { a = ri(2, 10); b = ri(2, 10); } while (a * b > maxP);
  const sa = sgn(), sb = sgn();
  if (chance(0.35)) return B('/', N(sa * a * b, sa < 0 && chance(0.3)), N(sb * b));
  return B('*', N(sa * a, sa < 0 && chance(0.3)), N(sb * b));
}
function genOrder() {
  for (let k = 0; k < 200; k++) {
    const form = pick(['m+c', 'c+m', 'm+m']);
    let node;
    const c = sgn() * ri(1, 20);
    const op = pick(['+', '-']);
    if (form === 'm+c') node = B(op, mulTerm(60), N(c));
    else if (form === 'c+m') { const m = mulTerm(60); node = B(op, N(c), m); }
    else node = B(op, mulTerm(40), mulTerm(40));
    // число после знака действия в начале произведения — со скобками, если отрицательное (rd делает это сам)
    const v = ev(node);
    if (!okNum(v) || !hasNeg(node)) continue; // хотя бы одно число отрицательное
    return workOut(node, [], ['lr', 'dbl', 'mm']);
  }
  fail('не подобралось');
}

// ---------- 13. Скобки: −2 × (5 − 8), (−3 − 4) × (−2), −20 ÷ (6 − 10) ----------
function genBrackets() {
  for (let k = 0; k < 200; k++) {
    const inner = () => { // в скобке есть отрицательное число или получается отрицательный результат
      for (;;) {
        const a = sgn() * ri(1, 12), b = ri(1, 12);
        const n = B(pick(['+', '-', '-']), N(a), N(chance(0.3) ? -b : b));
        const v = ev(n);
        if (v !== 0 && Math.abs(v) !== 1 && (a < 0 || n.b.v < 0 || v < 0)) return Par(n);
      }
    };
    const form = pick(['k*(..)', '(..)*k', '(..)*(..)', 'k/(..)', 'c-k*(..)']);
    let node;
    const kk = sgn() * ri(2, 9);
    if (form === 'k*(..)') node = B('*', N(kk), inner());
    else if (form === '(..)*k') node = B('*', inner(), N(kk));
    else if (form === '(..)*(..)') node = B('*', inner(), inner());
    else if (form === 'k/(..)') { const d = inner(); const dv = ev(d); if (!dv || Math.abs(dv) > 10) continue; node = B('/', N(dv * sgn() * ri(2, 9)), d); }
    else node = B(pick(['+', '-']), N(sgn() * ri(1, 20)), B('*', N(kk), inner()));
    const v = ev(node);
    if (!okNum(v) || v === 0) continue;
    // ошибка в скобке: знак результата скобки перепутан
    const flip = (n) => (n.k === 'par' ? Par(B('*', N(-1), n.a)) : n.k === 'b' ? B(n.op, flip(n.a), flip(n.b)) : n);
    return workOut(node, [ev(flip(node))], ['lr', 'dbl', 'mm']);
  }
  fail('не подобралось');
}

// ---------- 14. Подстановка: find the value of 2x − 5 when x = −3 ----------
function genSubst() {
  for (let k = 0; k < 200; k++) {
    const x = -ri(1, 6), y = sgn() * ri(1, 6);
    const c = ri(2, 6), d = ri(1, 12);
    const form = pick(['cx+d', 'cx-d', 'd-cx', 'x2+d', 'x2-cx', 'cx2', 'x-y', 'xy', 'cx+y']);
    let node, vals = { x };
    switch (form) {
      case 'cx+d': node = B('+', T(c, 'x'), N(d)); break;
      case 'cx-d': node = B('-', T(c, 'x'), N(d)); break;
      case 'd-cx': node = B('-', N(d), T(c, 'x')); break;
      case 'x2+d': node = B('+', T(1, 'x2'), N(d)); break;
      case 'x2-cx': node = B('-', T(1, 'x2'), T(c, 'x')); break;
      case 'cx2': node = T(c, 'x2'); break;
      case 'x-y': node = B('-', T(1, 'x'), T(1, 'y')); vals = { x, y }; break;
      case 'xy': node = B('+', T(1, 'xy'), N(d)); vals = { x, y }; break;
      default: node = B('+', T(c, 'x'), T(ri(2, 4), 'y')); vals = { x, y }; break;
    }
    const v = ev(node, '', vals);
    if (!okNum(v)) continue;
    const cands = errVals(node, ['xs', 'sq', 'cat'], vals);
    const when = 'when ' + Object.keys(vals).map((n) => '<i>' + n + '</i> = ' + numH(vals[n])).join(' and ');
    return { q: 'Find the value of', x: render(node), x2: when, opts: sixNums(v, cands), chk: { t: 'sub', vals } };
  }
  fail('не подобралось');
}

// ---------- 15. Задачи: температура, уровень моря, лифт, очки ----------
// e — та же задача выражением (по нему тест проверяет ответ), все числа задачи есть в тексте
function genWord() {
  const form = pick(['rise', 'fall', 'diff', 'diver', 'lift', 'hourly', 'quiz', 'bird']);
  const deg = ' °C';
  let story, node, unit = '', cands = [];
  if (form === 'rise') {
    const a = ri(2, 15), r = ri(3, 20);
    story = 'At 6 am the temperature was ' + MINUS + a + deg + '. By noon it had risen by ' + r + deg + '. What was the temperature at noon?';
    node = B('+', N(-a), N(r)); unit = deg; cands = [-a - r, a + r, a - r];
  } else if (form === 'fall') {
    const a = ri(1, 12), f = a + ri(1, 12);
    story = 'The temperature in the evening was ' + a + deg + '. During the night it fell by ' + f + deg + '. What was the temperature in the morning?';
    node = B('-', N(a), N(f)); unit = deg; cands = [a + f, f - a, -a - f];
  } else if (form === 'diff') {
    const city = pick([['Oslo', 'Dubai'], ['Moscow', 'Singapore'], ['Toronto', 'Sydney'], ['Helsinki', 'Bali']]);
    const a = ri(2, 25), b = ri(5, 35);
    story = 'At midday the temperature in ' + city[0] + ' is ' + MINUS + a + deg + ' and in ' + city[1] + ' it is ' + b + deg + '. What is the difference between the two temperatures?';
    node = B('-', N(b), N(-a)); unit = deg; cands = [b - a, a - b, -a - b];
  } else if (form === 'diver') {
    const d = ri(10, 40), u = ri(2, d - 1);
    const down = chance(0.4);
    story = 'A diver is ' + d + ' m below sea level, so her position is ' + MINUS + d + ' m. She swims ' + (down ? 'down' : 'up') + ' ' + u + ' m. What is her new position?';
    node = B(down ? '-' : '+', N(-d), N(u)); unit = ' m'; cands = down ? [-d + u, d + u, d - u] : [-d - u, d - u, d + u];
  } else if (form === 'bird') {
    const h = ri(5, 30), d = ri(3, 20);
    story = 'A bird is flying ' + h + ' m above sea level. A fish is swimming ' + d + ' m below sea level. How many metres higher is the bird than the fish?';
    node = B('-', N(h), N(-d)); unit = ' m'; cands = [h - d, d - h, -h - d];
  } else if (form === 'lift') {
    const f = ri(1, 6), g = f + ri(1, 3); // под землёй только этажи −1, −2, −3
    story = 'Floor 0 is the ground floor and the car park is on the floors below it: ' + MINUS + '1, ' + MINUS + '2, ' + MINUS + '3. A lift is on floor ' + f + '. It goes down ' + g + ' floors. Which floor is it on now?';
    node = B('-', N(f), N(g)); unit = ''; cands = [f + g, g - f, -(f + g), g - f + 1, f - g + 1, f - g - 1];
  } else if (form === 'hourly') {
    const t = ri(0, 8), r = ri(2, 5), h = ri(2, 6);
    story = 'At 8 pm the temperature was ' + t + deg + '. It fell by ' + r + deg + ' every hour. What was the temperature ' + h + ' hours later?';
    node = B('-', N(t), B('*', N(r), N(h))); unit = deg; cands = [t - r - h, (t - r) * h, r * h - t, t + r * h];
  } else if (form === 'quiz') {
    const p = ri(2, 5), m = ri(1, 3), c = ri(1, 8), w = ri(2, 10);
    story = 'In a quiz you get ' + p + ' points for a correct answer and ' + MINUS + m + ' points for a wrong answer. Lena has ' + c + ' correct and ' + w + ' wrong answers. What is her score?';
    node = B('+', B('*', N(p), N(c)), B('*', N(-m), N(w))); unit = ''; cands = [p * c + m * w, -(p * c) - m * w, m * w - p * c, p * c - w, c - w];
  }
  const v = ev(node);
  if (!okNum(v)) return genWord();
  return { q: '', story, x: '', opts: sixNums(v, cands, unit), chk: { t: 'word', e: plain(render(node)) } };
}

// ---------- темы ----------
// id — постоянный номер (по нему в коде прогресса узнаётся тема): только дописывать, не менять.
const LEVELS = [
  { lv: 1, name: 'Уровень 1 · Два числа', sub: 'Сложение, вычитание, умножение и деление двух чисел' },
  { lv: 2, name: 'Уровень 2 · Цепочки', sub: 'Сложение и вычитание нескольких чисел, знак ответа' },
  { lv: 3, name: 'Уровень 3 · Умножение и степени', sub: 'Несколько множителей, деление, степени, знак ответа' },
  { lv: 4, name: 'Уровень 4 · Всё вместе', sub: 'Порядок действий, скобки, подстановка, задачи' },
];
const KINDS = [
  { k: 'a', name: 'Сложение и вычитание', en: 'Add and subtract' },
  { k: 'm', name: 'Умножение, деление, степени', en: 'Multiply and divide' },
  { k: 'o', name: 'Порядок действий и подстановка', en: 'Order of operations' },
  { k: 'w', name: 'Задачи', en: 'Word problems' },
];
const KIND_IDS = KINDS.map((K) => K.k);
const TOPICS = [
  { id: 1, lv: 1, k: 'a', t: 'Сложение и вычитание', d: '−7 + 12, 3 − 8, −5 − 9', g: genAdd1 },
  { id: 2, lv: 1, k: 'a', t: 'Плюс и минус отрицательного', d: 'Две скобки: 6 − (−4), (−4) + (−7)', g: genAdd2 },
  { id: 3, lv: 1, k: 'm', t: 'Умножение', d: 'Два числа: −4 × 3, (−7) × (−3)', g: genMul1 },
  { id: 4, lv: 1, k: 'm', t: 'Деление', d: 'Два числа: −24 ÷ 6, (−36) ÷ (−9)', g: genDiv1 },
  { id: 5, lv: 2, k: 'a', t: 'Несколько чисел', d: 'Цепочка сложений и вычитаний без скобок', g: genChain1 },
  { id: 6, lv: 2, k: 'a', t: 'Несколько чисел со скобками', d: 'Плюс и минус отрицательных в одной цепочке', g: genChain2 },
  { id: 7, lv: 2, k: 'a', t: 'Знак суммы', d: 'Не считая: какой ответ отрицательный', g: genSign1 },
  { id: 8, lv: 3, k: 'm', t: 'Несколько множителей', d: 'Сколько минусов — такой и знак', g: genMul2 },
  { id: 9, lv: 3, k: 'm', t: 'Умножение и деление', d: 'Слева направо, со знаками', g: genMulDiv },
  { id: 10, lv: 3, k: 'm', t: 'Степени', d: '(−3)² и −3², куб отрицательного', g: genPow },
  { id: 11, lv: 3, k: 'm', t: 'Знак произведения', d: 'Не считая: какой ответ отрицательный', g: genSign2 },
  { id: 12, lv: 4, k: 'o', t: 'Порядок действий', d: 'Сначала умножение и деление', g: genOrder },
  { id: 13, lv: 4, k: 'o', t: 'Скобки', d: 'Сначала действие в скобках', g: genBrackets },
  { id: 14, lv: 4, k: 'o', t: 'Подстановка', d: 'Значение выражения при x < 0', g: genSubst },
  { id: 15, lv: 4, k: 'w', t: 'Задачи', d: 'Температура, уровень моря, лифт, очки', g: genWord },
];
const TOPIC = {}; TOPICS.forEach((t) => { TOPIC[t.id] = t; });

// какие темы доступны при выборе разделов o = {k: ['a','m',…]}
const topicOn = (topic, o) => !o || !o.k || o.k.includes(topic.k);

// одно задание по теме; recent — ключи последних заданий, чтобы не повторяться
function genTask(topicId, o, recent) {
  const topic = TOPIC[topicId];
  let task = null;
  for (let i = 0; i < 40; i++) {
    try { task = topic.g(); } catch (e) { if (i === 39) throw e; continue; }
    task.key = task.q + '|' + task.x + '|' + (task.x2 || '') + '|' + (task.story || '') + '|' + (task.x ? '' : task.opts.map((x) => x.h).join());
    if (!recent || !recent.includes(task.key)) break;
  }
  task.topic = topicId;
  task.wide = task.opts.some((x) => plain(x.h).length > 12);
  return task;
}
