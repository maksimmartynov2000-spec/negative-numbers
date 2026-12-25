'use strict';
// ===================== Выражения с целыми числами =====================
// Условие задания — дерево выражения. Из одного дерева получаются и запись на экране (rd), и значение (ev).
// Запись как в британских учебниках: минус «−», умножение «×», деление «÷»;
// отрицательное число в начале выражения (или в начале скобки) — без скобок: −5 + 8,
// после знака действия — в скобках: 5 − (−3), −4 × (−3).
// ev(node, mode) умеет считать «с ошибкой ученика» — из этого получаются неверные варианты ответа.

const MINUS = '−';
const N = (v, p) => ({ k: 'n', v, p: !!p }); // p — в скобках, даже если стоит первым: (−4) + (−7)
const B = (op, a, b) => ({ k: 'b', op, a, b }); // op: '+', '-', '*', '/'
const Par = (a) => ({ k: 'par', a }); // скобки: −2 × (5 − 8)
const Pow = (v, e) => ({ k: 'pow', v, e }); // (−3)², 4³
const NegPow = (v, e) => ({ k: 'negpow', v, e }); // −3² = −(3²); v > 0
const Tm = (c, vars) => ({ k: 't', c, vars }); // одночлен для подстановки: 2x, −3y, x², xy

const OPH = { '+': '+', '-': MINUS, '*': '×', '/': '÷' };
const SUP = { 2: '²', 3: '³' };
// число на экране: минус не отрывается от числа при переносе строки
const numH = (v) => (v < 0 ? '<span class="nb">' + MINUS + -v + '</span>' : String(v));

function rd(n, first) {
  switch (n.k) {
    case 'n': return n.v < 0 && (!first || n.p) ? '(' + numH(n.v) + ')' : numH(n.v);
    case 'b': return rd(n.a, first) + ' ' + OPH[n.op] + ' ' + rd(n.b, false);
    case 'par': return '(' + rd(n.a, true) + ')';
    case 'pow': return (n.v < 0 ? '(' + numH(n.v) + ')' : String(n.v)) + SUP[n.e];
    case 'negpow': return (first ? '' : '(') + '<span class="nb">' + MINUS + n.v + SUP[n.e] + '</span>' + (first ? '' : ')');
    case 't': {
      const c = n.c === 1 ? '' : n.c === -1 ? MINUS : n.c < 0 ? MINUS + -n.c : String(n.c);
      const v = n.vars.replace(/x2/, 'x²').replace(/([a-z])/g, '<i>$1</i>');
      return (n.c < 0 && !first ? '(' : '') + '<span class="nb">' + c + v + '</span>' + (n.c < 0 && !first ? ')' : '');
    }
  }
  throw new Error('неизвестный узел');
}
const render = (n) => rd(n, true);
function plain(html) {
  return String(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

// ---------- значение ----------
// mode (ошибки ученика):
//   dbl — «два знака»: 5 − (−3) = 5 − 3, 5 + (−3) = 5 + 3
//   mm  — «минус на минус — минус»: (−4) × (−3) = −12
//   lr  — без порядка действий, слева направо: 2 + 3 × (−4) = (2 + 3) × (−4)
//   sq  — знак у степени: (−3)² = −9, −3² = 9
//   xs  — при подстановке потерян минус: x = −3 считают как 3
//   cat — 2x при x = −3 считают как 2 − 3
function ev(n, mode, vals) {
  mode = mode || '';
  switch (n.k) {
    case 'n': return n.v;
    case 'par': return ev(n.a, mode, vals);
    case 'pow': { const r = Math.pow(n.v, n.e); return mode === 'sq' && n.v < 0 ? -Math.abs(r) : r; }
    case 'negpow': { const r = Math.pow(n.v, n.e); return mode === 'sq' && n.e % 2 === 0 ? r : -r; }
    case 't': {
      let v = n.c;
      const xv = (name) => { const x = vals[name]; return mode === 'xs' ? Math.abs(x) : x; };
      if (n.vars === 'x2') { const x = xv('x'); return mode === 'sq' && x < 0 ? -n.c * x * x : n.c * x * x; }
      if (mode === 'cat' && n.vars.length === 1 && Math.abs(n.c) !== 1) return n.c + xv(n.vars);
      for (const ch of n.vars) v *= xv(ch);
      return v;
    }
    case 'b': {
      if (mode === 'lr' && hasMul(n)) { // слева направо по всей цепочке (скобки считаются отдельно)
        const flat = [];
        const walk = (x) => { if (x.k === 'b') { walk(x.a); flat.push(x.op, x.b); } else flat.push(x); };
        walk(n);
        let acc = ev(flat[0], mode, vals);
        for (let i = 1; i < flat.length; i += 2) acc = op2(flat[i], acc, ev(flat[i + 1], mode, vals), mode, flat[i + 1]);
        return acc;
      }
      return op2(n.op, ev(n.a, mode, vals), ev(n.b, mode, vals), mode, n.b);
    }
  }
  throw new Error('неизвестный узел');
}
const hasMul = (n) => n.k === 'b' && (n.op === '*' || n.op === '/' || hasMul(n.a) || hasMul(n.b));
function op2(op, a, b, mode, bn) {
  if (mode === 'dbl' && (op === '+' || op === '-') && bn && bn.k === 'n' && bn.v < 0) b = -b;
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  let r = op === '*' ? a * b : a / b;
  if (mode === 'mm' && a < 0 && b < 0) r = -Math.abs(r);
  return r;
}
