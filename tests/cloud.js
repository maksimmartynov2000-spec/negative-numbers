// Прогресс в облаке: сложение устройств, повторы и потерянные ответы, копии, коды NEG1, личный код.
// Запуск: node tests/cloud.js
const { webcrypto } = require('crypto');
const { load } = require('./load');
const { fakeSync } = require('./fake-sync');
const NAMES = ['newProfile', 'sanitizeProfile', 'recordAnswer', 'mergeProfile', 'packProfile', 'unpackCode', 'totals', 'dayKey', 'dayNum', 'newCloud', 'cloudBody', 'cloudMark', 'cloudApply', 'cloudPaste', 'cloudDrop', 'cloudMix', 'normCloudCode', 'showCloudCode', 'sliceOf', 'CLOUD_MAX', 'cloudAfterRestore', 'kBits', 'KIND_IDS'];
const G = load(NAMES, true, { crypto: webcrypto, setTimeout: () => 0, clearTimeout() {} });
let fails = 0;
const ok = (c, what) => { if (!c || process.argv.includes('-v')) console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; return c; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const int = (n) => Math.floor(rnd() * n);
const CODE = 'ABCD2345';
const plain = (x) => JSON.parse(JSON.stringify(x));
const n = (p) => G.totals(p).n;
const solve = (p, k, id) => { for (let i = 0; i < k; i++) G.recordAnswer(p, id || 1 + int(15), rnd() < 0.8, 20); };
// отправить; lost — ответ потерялся в пути; mid — что ученик сделал, пока запрос шёл
const send = (S, p, { lost, mid } = {}) => { const c = p.cloud, sent = G.cloudMark(c), r = S.handle(G.cloudBody(c)); if (mid) mid(); if (!lost && r.json.ok) G.cloudApply(p, c, sent, r.json); return r; };
const link = (S, p) => { p.cloud = G.newCloud(p, CODE); return send(S, p); };
const reload = (p) => G.sanitizeProfile(plain(p));
const dayN = (p) => Object.values(p.days).reduce((a, d) => a + d.n, 0);

// личный код
ok(G.normCloudCode(' abcd-2345 ') === CODE && G.normCloudCode('авсd 2345') === CODE && G.normCloudCode('КМНР-2345') === 'KMHP2345', 'личный код: дефис, пробелы, русские буквы');
ok(['', 'ABCD', 'ABCD0345', 'ABCDO345', 'ABCD23456', null, 5].every((x) => G.normCloudCode(x) === null), 'неверный личный код не проходит');
ok(G.showCloudCode(CODE) === 'ABCD-2345', 'вид личного кода');

{ // два устройства
  const S = fakeSync([CODE]), a = G.newProfile('Аня'), b = G.newProfile('Аня');
  solve(a, 10); link(S, a); ok(n(a) === 10, 'подключение: прогресс до него на месте');
  link(S, b); ok(n(b) === 10, 'второе устройство получило прогресс');
  solve(a, 5); solve(b, 7); send(S, a); send(S, b); send(S, a);
  ok(n(a) === 22 && n(b) === 22 && dayN(a) === 22, `10 + 5 + 7 = 22 на обоих (${n(a)}, ${n(b)})`);
  for (let i = 0; i < 3; i++) { send(S, a); send(S, b); }
  ok(n(a) === 22 && n(b) === 22, 'повторы ничего не прибавляют');
  ok(S.requests.every((t) => !t.includes('Аня') && !t.includes('name')), 'имя на сервер не уходит');
  ok(!Buffer.from(G.packProfile(a).slice(5), 'base64url').toString('latin1').includes(CODE), 'в коде NEG1 нет личного кода');
}
{ // серия и освоение на двух устройствах: 4 верных на одном, 3 на другом
  const S = fakeSync([CODE]), a = G.newProfile('A'), b = G.newProfile('A');
  link(S, a); for (let i = 0; i < 4; i++) G.recordAnswer(a, 3, true, 5);
  send(S, a); link(S, b);
  let m = false; for (let i = 0; i < 3; i++) m = G.recordAnswer(b, 3, true, 5).mastered;
  ok(m, 'серия продолжается на другом устройстве, тема освоена');
  send(S, b); send(S, a); ok(a.topics[3].m > 0 && a.topics[3].n === 7, 'освоение дошло до первого');
  G.recordAnswer(a, 3, false, 5); send(S, a); ok(a.topics[3].st === 0 && a.topics[3].m > 0, 'ошибка сбрасывает серию, освоение остаётся');
}
{ // ответ, пока запрос идёт
  const S = fakeSync([CODE]), a = G.newProfile('A'); solve(a, 3); link(S, a); solve(a, 2);
  send(S, a, { mid: () => solve(a, 4) });
  ok(n(a) === 9 && a.cloud.dirty, 'ответы во время запроса не пропали и ждут отправки');
  send(S, a); ok(n(a) === 9 && !a.cloud.dirty, 'и отправлены');
}
{ // отключился, порешал, подключился снова — без удвоения; потом другой код
  const S = fakeSync([CODE]), a = G.newProfile('A'); solve(a, 20); link(S, a); solve(a, 10); send(S, a);
  G.cloudDrop(a); solve(a, 5); a.cloud = undefined; delete a.cloud; link(S, a); send(S, a);
  ok(n(a) === 35, `переподключение: 35 (${n(a)})`);
  solve(a, 4); link(S, a); ok(n(a) === 39, `подключение поверх, с неотправленным: 39 (${n(a)})`);
}
{ // NEG1: ученик на втором устройстве вставил код с первого, потом подключился
  const S = fakeSync([CODE]), a = G.newProfile('A'); solve(a, 20); link(S, a); solve(a, 10); send(S, a);
  const b = G.newProfile('A'); const c = G.unpackCode(G.packProfile(a)); G.mergeProfile(b, c); G.cloudPaste(b, c);
  link(S, b); ok(n(b) === 30, `код NEG1, потом облако: 30, не удвоилось (${n(b)})`);
  solve(b, 5); send(S, b); send(S, a);
  G.mergeProfile(a, G.unpackCode(G.packProfile(b))); G.cloudPaste(a, G.unpackCode(G.packProfile(b))); send(S, a); send(S, b);
  ok(n(a) === 35 && n(b) === 35, `код NEG1 в подключённый профиль: 35 (${n(a)}, ${n(b)})`);
}
{ // отказ сервера ничего не меняет
  const S = fakeSync([CODE]), a = G.newProfile('A'); solve(a, 5); link(S, a); solve(a, 5);
  S.users.get(CODE).off = true; const was = JSON.stringify(a); send(S, a); ok(JSON.stringify(a) === was, 'код отключён — прогресс на устройстве тот же');
  S.users.get(CODE).off = false; send(S, a); ok(n(a) === 10, 'включили — дошло');
}
{ // мусор в ответе
  const a = G.newProfile('A'); solve(a, 5); a.cloud = G.newCloud(a, CODE); solve(a, 5);
  const t = JSON.stringify(a.topics);
  for (const x of [{}, { t: 5 }, { t: { 1: 'x', 99: [5, 5, 5, 5, 5] }, d: { q: [1] }, x: [1, null] }, { t: { 1: [NaN, -5] } }]) G.cloudApply(a, a.cloud, G.cloudMark(a.cloud), { ok: 1, own: x, rest: x });
  ok(JSON.stringify(a.topics) === t, 'непонятный ответ сервера не портит прогресс');
}
{ // миксы: четвёртое число — уровни + 16 × разделы; любой набор возвращается тем же
  const S = fakeSync([CODE]), a = G.newProfile('A'), b = G.newProfile('A'); link(S, a);
  let good = 0;
  for (let k = 0; k < 16; k++) for (let l = 0; l < 16; l++) {
    const x = { d: 300, n: 10, ok: 5, k: G.KIND_IDS.filter((_, i) => k & (1 << i)), lv: [1, 2, 3, 4].filter((_, i) => l & (1 << i)) };
    a.mixes = []; a.cloud.own.x = []; S.users.get(CODE).dev.clear(); a.mixes.push(x); G.cloudMix(a, x);
    send(S, a); b.mixes = []; link(S, b);
    const num = JSON.parse(S.requests[S.requests.length - 2]).own.x[0][3];
    if (num === l + 16 * k && JSON.stringify(b.mixes) === JSON.stringify([x]) && a.mixes.length === 1) good++;
    b.cloud = undefined; S.users.get(CODE).base = { t: {}, d: {}, x: [], c: null };
  }
  ok(good === 256, `миксы: разделы и уровни без потерь (${good} из 256)`);
}
{ // размер запроса
  const a = G.newProfile('A');
  for (let d = 0; d < 500; d++) a.days[G.dayKey(new Date(Date.now() - d * 864e5))] = { n: 80, ok: 70, s: 3000, m: [1, 2, 3], tp: Array.from({ length: 15 }, (_, i) => i + 1) };
  for (let i = 1; i <= 15; i++) a.topics[i] = { n: 5000, ok: 4500, st: 7, m: 300, t: 500000 };
  a.cloud = G.newCloud(a, CODE); a.cloud.own = G.sliceOf(a); a.cloud.paste = G.sliceOf(a);
  const t = G.cloudBody(a.cloud), j = JSON.parse(t);
  ok(t.length <= G.CLOUD_MAX && Object.keys(j.base.t).length === 15 && Object.keys(j.own.d).length > 30, `большой запрос помещается (${t.length}), темы и последние дни на месте`);
}
// случайная жизнь: 3 устройства, потерянные запросы и ответы, перезагрузки, миксы, переподключения
let runs = 0;
for (let k = 0; k < 300; k++) {
  const S = fakeSync([CODE]), dev = [0, 1, 2].map(() => G.newProfile('A'));
  let total = 0;
  const pre = int(30); solve(dev[0], pre); total += pre;
  for (const i of [0, 1, 2]) link(S, dev[i]);
  for (let step = 0; step < 25; step++) {
    const i = int(3), a = dev[i], what = int(10);
    if (what < 5) { const q = 1 + int(6); solve(a, q); total += q; }
    else if (what < 7) send(S, a, { lost: rnd() < 0.4 });
    else if (what === 7) { const q = int(3); send(S, a, { mid: () => solve(a, q) }); total += q; }
    else if (what === 8) dev[i] = reload(a);
    else { send(S, a); link(S, a); }
  }
  for (let r = 0; r < 2; r++) dev.forEach((a) => send(S, a));
  if (dev.every((a) => n(a) === total && dayN(a) === total && !a.cloud.dirty)) runs++;
  else if (fails < 3) ok(false, `случай ${k}: должно быть ${total}, а на устройствах ${dev.map(n).join(', ')}`);
}
ok(runs === 300, `300 случайных историй на трёх устройствах: сошлось ${runs}`);
console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло');
process.exit(fails ? 1 : 0);
