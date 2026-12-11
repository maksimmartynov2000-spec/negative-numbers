// Код прогресса: запись и чтение, объединение, испорченные коды, размер (< 4096 знаков — одно сообщение Telegram).
// Запуск: node tests/code.js
const { load } = require('./load');
const G = load(['packProfile', 'unpackCode', 'mergeProfile', 'newProfile', 'sanitizeProfile', 'recordAnswer', 'dayKey', 'dayNum', 'totals', 'TOPICS'], true);
let fails = 0;
const ok = (c, what) => { console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; };
const plain = (p) => JSON.parse(JSON.stringify(p));
// в Node нет localStorage — saveDb молча ничего не сохраняет
global.localStorage = undefined;

const p = G.newProfile('Аня Иванова');
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < 500; i++) G.recordAnswer(p, G.TOPICS[Math.floor(rnd() * G.TOPICS.length)].id, rnd() < 0.8, 20);
p.mixes.push({ d: G.dayNum(G.dayKey()), n: 20, ok: 17, k: ['a', 'w'], lv: [2, 4] });
const code = G.packProfile(p);
ok(/^NEG1\.[A-Za-z0-9_-]+$/.test(code), 'код вида NEG1.…');
ok(code.length < 1500, `код короткий (${code.length} знаков)`);
const back = G.unpackCode('Вот код: ' + code + '\nспасибо');
ok(back.name === 'Аня Иванова', 'имя (кириллица) читается');
ok(JSON.stringify(back.topics) === JSON.stringify(p.topics), 'темы совпадают');
ok(JSON.stringify(back.days) === JSON.stringify(plain(p.days)), 'дни совпадают');
ok(JSON.stringify(back.mixes) === JSON.stringify(p.mixes), 'миксы совпадают');

// год занятий: 35 последних дней в коде, остальное — в счётчиках тем
const big = G.newProfile('Очень-очень длинное имя ученика для проверки');
for (let d = 0; d < 365; d++) { const k = new Date(Date.now() - d * 864e5); const key = G.dayKey(k); big.days[key] = { n: 80, ok: 70, s: 3000, m: [1, 2, 3], tp: G.TOPICS.map((t) => t.id) }; }
for (const t of G.TOPICS) big.topics[t.id] = { n: 5000, ok: 4500, st: 7, m: 300, t: 500000 };
for (let i = 0; i < 12; i++) big.mixes.push({ d: 300 + i, n: 100, ok: 90, k: ['a', 'm', 'o', 'w'], lv: [1, 2, 3, 4] });
const bigCode = G.packProfile(big);
ok(bigCode.length < 3000, `год занятий — код ${bigCode.length} знаков (с отчётом меньше 4096)`);

// испорченные коды
const bad = (c) => { try { G.unpackCode(c); return false; } catch (e) { return true; } };
ok(bad(code.slice(0, -4)), 'обрезанный код не читается');
ok(bad(code.slice(0, 20) + (code[20] === 'A' ? 'B' : 'A') + code.slice(21)), 'код с изменённой буквой не читается');
ok(bad('привет'), 'текст без кода — понятная ошибка');

// объединение: ничего не теряется и не задваивается
const a = G.sanitizeProfile(plain(p));
const b = G.unpackCode(code);
G.recordAnswer(b, 1, true, 10); G.recordAnswer(b, 1, true, 10);
const n1 = b.topics[1].n;
G.mergeProfile(a, b);
ok(a.topics[1].n === n1, 'объединение: по теме берётся максимум, без задвоения');
ok(G.totals(a).n >= G.totals(p).n, 'объединение: общий счёт не уменьшился');
const a2 = G.sanitizeProfile(plain(a)); G.mergeProfile(a2, G.unpackCode(G.packProfile(a)));
ok(JSON.stringify(a2.topics) === JSON.stringify(a.topics), 'повторное объединение того же кода ничего не меняет');
const m = G.newProfile('X'); m.topics[5] = { n: 10, ok: 9, st: 7, m: 340, t: 100 };
const m2 = G.newProfile('X'); m2.topics[5] = { n: 12, ok: 9, st: 0, m: 0, t: 200 };
G.mergeProfile(m, m2);
ok(m.topics[5].m === 340 && m.topics[5].n === 12 && m.topics[5].st === 0, 'освоение не теряется, серия — из более нового состояния');

console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло');
process.exit(fails ? 1 : 0);
