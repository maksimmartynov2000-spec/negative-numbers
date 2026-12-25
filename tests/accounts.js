// Аккаунты: до трёх на один личный код. Настоящие функции приложения (cloudLink, cloudOpen, cloudSync, возврат копии, NEG1)
// против упрощённого сервера; связь обрывается до сервера и после него. Запуск: node tests/accounts.js [-v]
const { webcrypto } = require('crypto');
const { load } = require('./load');
const { fakeSync } = require('./fake-sync');
const NAMES = ['newProfile', 'recordAnswer', 'mergeProfile', 'packProfile', 'unpackCode', 'totals', 'loadDb', 'saveDb', 'backup', 'store', 'closeRun', 'dayNum', 'dayKey',
  'cloudAccounts', 'cloudPlan', 'cloudLink', 'cloudOpen', 'cloudSync', 'cloudDrop', 'cloudPaste', 'cloudAfterRestore', 'cloudTwin', 'accOf'];
let fails = 0;
const ok = (c, what) => { if (!c || process.argv.includes('-v')) console.log((c ? '  ✓ ' : '  ✗ ') + what); if (!c) fails++; return c; };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const int = (n) => Math.floor(rnd() * n);
const CODE = 'ABCD2345', CODE2 = 'EFGH6789';

// устройство: своё хранилище, своя связь. net: 'ok' | 'no' — не дошло | 'lost' — дошло, но ответ потерялся
function device(S, saved) {
  const mem = new Map(Object.entries({ setup: 'done', langUi: 'ru', langTask: 'en-GB', ...saved }).map(([k, v]) => ['neg:' + k, JSON.stringify(v)]));
  const D = { net: () => 'ok', sent: [], mid: null };
  const fetch = async (url, o) => {
    const how = D.net(); D.sent.push({ url, how, text: o.body });
    if (how === 'no') throw new Error('нет связи');
    const r = S.handle(o.body, /\/accounts$/.test(url));
    if (D.mid) { const f = D.mid; D.mid = null; f(); }
    if (how === 'lost') throw new Error('ответ потерялся');
    return { status: r.status, json: async () => r.json };
  };
  const localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const G = load(NAMES, true, { crypto: webcrypto, setTimeout: (f, ms) => (ms === 100 ? setImmediate(f) : 0), clearTimeout() {}, fetch, navigator: { onLine: false }, localStorage, TextEncoder, TextDecoder });
  D.G = G; D.db = G.loadDb(); D.mem = mem;
  D.reload = () => { G.saveDb(); D.db = G.loadDb(); };
  D.add = (name) => { const p = G.newProfile(name); p.id += D.db.n = (D.db.n || 0) + 1; D.db.profiles[p.id] = p; D.db.cur = D.db.cur || p.id; G.saveDb(); return p; };
  D.list = () => Object.values(D.db.profiles);
  D.restore = (i) => { const was = D.db.profiles, b = G.store.get('bak', [])[i]; G.backup('перед возвратом копии'); G.store.set('db', b.db); D.db = G.loadDb(); G.cloudAfterRestore(was); G.saveDb(); };
  D.n = (p) => G.totals(p).n;
  D.solve = (p, k) => { for (let i = 0; i < k; i++) G.recordAnswer(p, 1 + int(15), rnd() < 0.8, 20); };
  D.sync = async () => { for (const p of D.list()) if (p.cloud) await G.cloudSync(p, 'force'); };
  return D;
}
const server = (S, code) => S.handle(JSON.stringify({ code: code || CODE, app: 'neg' }), true).json.acc;
const N = (S, a, code) => { const r = server(S, code)[a]; return r ? r.n : 0; };

(async () => {
  { // три аккаунта на одном коде, два устройства
    const S = fakeSync([CODE]), A = device(S), B = device(S), p = A.add('Аня'), G = A.G;
    A.solve(p, 5);
    ok(JSON.stringify(Object.values((await G.cloudAccounts(CODE)).list)) === '[null,null,null]', 'новый код: все три аккаунта пусты');
    ok(await G.cloudLink(p, CODE, 1) === '' && p.cloud.acc === 1 && N(S, 1) === 5 && N(S, 2) === 0 && N(S, 3) === 0, 'прогресс профиля ушёл в выбранный аккаунт и только в него');
    const q = (await G.cloudOpen('Аня', CODE, 2)).p, r = (await G.cloudOpen('Аня', CODE, 3)).p;
    A.solve(q, 7); A.solve(r, 2); await A.sync();
    ok(N(S, 1) === 5 && N(S, 2) === 7 && N(S, 3) === 2 && A.n(p) === 5 && A.n(q) === 7 && A.n(r) === 2, 'три профиля на одном коде не складываются');
    ok(/«Домашка».*«Аня»/.test(await G.cloudLink(p, CODE, 2)) && p.cloud.acc === 1 && A.n(p) === 5, 'тот же код и тот же аккаунт второй раз — отказ, ничего не изменилось');
    ok(/уже открыт/.test((await G.cloudOpen('Аня', CODE, 2)).err) && A.list().length === 3, 'отдельным профилем второй раз — тоже отказ');
    // второе устройство: код один раз — все аккаунты
    const { list } = await B.G.cloudAccounts(CODE), b = B.add('Аня');
    ok(list[1].n === 5 && list[2].n === 7 && list[3].n === 2 && list[1].day === G.dayNum(G.dayKey()), 'список аккаунтов: сколько сделано и когда');
    await B.G.cloudLink(b, CODE, 1); for (const a of [2, 3]) await B.G.cloudOpen('Аня', CODE, a);
    ok(B.list().map(B.n).join() === '5,7,2' && B.list().map(B.G.accOf).join() === '1,2,3', 'новое устройство: все аккаунты, каждый своим профилем');
    B.solve(B.list()[1], 4); await B.sync(); await A.sync();
    ok(A.n(q) === 11 && A.n(p) === 5 && A.n(r) === 2, 'два устройства складываются внутри аккаунта');
    ok(A.sent.concat(B.sent).every((x) => !/Аня|уроке|Домашка|Самост/.test(x.text)), 'имени и названия аккаунта на сервере нет');
  }
  { // смена аккаунта
    const S = fakeSync([CODE]), A = device(S), p = A.add('Аня'), G = A.G;
    A.solve(p, 10); await G.cloudLink(p, CODE, 1); A.solve(p, 3);
    p.run = { n: 10, i: 2, ok: 1, k: ['a'], lv: [1], wrong: [], last: 1 };
    ok(await G.cloudLink(p, CODE, 2) === '' && p.cloud.acc === 2 && A.n(p) === 0 && !p.run, 'сменили: на экране новый, пустой аккаунт');
    ok(N(S, 1) === 13 && N(S, 2) === 0, 'прежний сохранён целиком, неотправленное тоже');
    A.solve(p, 4); await G.cloudLink(p, CODE, 1);
    ok(A.n(p) === 13 && p.mixes.length === 1 && N(S, 2) === 4, 'вернулись: всё на месте, вместе с миксом');
    for (let i = 0; i < 60; i++) { A.solve(p, 1); await G.cloudLink(p, CODE, 1 + (i % 2 === 0)); }
    ok(N(S, 1) === 43 && N(S, 2) === 34 && S.users.get(CODE).more[1].dev.size + S.users.get(CODE).more[2].dev.size === 2, `60 смен: счёт точный, новых устройств нет (${N(S, 1)}, ${N(S, 2)})`);
    // обрыв связи
    A.solve(p, 2); const was = JSON.stringify(p.topics);
    A.net = () => 'no'; const e = await G.cloudLink(p, CODE, 2);
    ok(/ещё не сохранён/.test(e) && p.cloud.acc === 1 && JSON.stringify(p.topics) === was, 'нет связи — аккаунт прежний, прогресс на месте');
    let k = 0; A.net = () => (k++ ? 'no' : 'ok');
    ok(/Нет связи/.test(await G.cloudLink(p, CODE, 2)) && p.cloud.acc === 1 && JSON.stringify(p.topics) === was, 'связь пропала после сохранения — аккаунт прежний');
    A.net = () => 'ok'; A.mid = () => A.solve(p, 1);
    ok(/ещё не сохранён/.test(await G.cloudLink(p, CODE, 2)) && p.cloud.acc === 1, 'ответил, пока меняли, — аккаунт не сменился'); await A.sync();
    ok(N(S, 1) === 46, 'и ответ не потерялся');
    S.users.get(CODE).off = true; ok(/отключён/.test(await G.cloudLink(p, CODE, 2)) && p.cloud.acc === 1, 'код отключён — понятный отказ');
  }
  { // обрыв посреди первого подключения: прогресс не остаётся в двух аккаунтах
    for (const [how, at] of [['no', 0], ['lost', 0], ['no', 1], ['lost', 1]]) {
      const S = fakeSync([CODE]), A = device(S), p = A.add('Аня'); A.solve(p, 6);
      let k = 0; A.net = () => (k++ === at ? how : 'ok');
      const e = await A.G.cloudLink(p, CODE, 1); A.net = () => 'ok';
      if (at === 0) { ok(/Нет связи/.test(e) && !p.cloud && N(S, 1) === 0, `обрыв до выбора (${how}): не подключён, на сервере пусто`); await A.G.cloudLink(p, CODE, 2); ok(N(S, 1) === 0 && N(S, 2) === 6, 'выбрали другой — прогресс только в нём'); } else { ok(e === '' && p.cloud.acc === 1, `обрыв при отправке (${how}): выбор записан`); await A.sync(); ok(N(S, 1) === 6 && A.n(p) === 6, 'прогресс дошёл в тот же аккаунт, один раз'); }
    }
    const S = fakeSync([CODE]), A = device(S), p = A.add('Аня'); A.solve(p, 6); A.mid = () => A.solve(p, 2);
    await A.G.cloudLink(p, CODE, 1); ok(A.n(p) === 8 && N(S, 1) === 8, 'ответы, данные во время подключения, не пропали');
  }
  { // отключение
    const S = fakeSync([CODE, CODE2]), A = device(S), B = device(S), p = A.add('Аня'), b = B.add('Аня'), G = A.G;
    A.solve(p, 10); await G.cloudLink(p, CODE, 1); await B.G.cloudLink(b, CODE, 1);
    G.cloudDrop(p); A.solve(p, 5); B.solve(b, 9); await B.sync(); A.reload(); const q = A.list()[0];
    ok(!JSON.stringify(q).includes(CODE), 'после отключения кода в профиле нет');
    ok(G.cloudPlan(q, CODE, 2) === 'apart' && /отдельным профилем/.test(await G.cloudLink(q, CODE, 2)) && A.n(q) === 15 && N(S, 2) === 0, 'отключённый профиль «На уроке» в «Домашку» не попадает');
    await G.cloudLink(q, CODE, 1); await B.sync();
    ok(A.n(q) === 24 && B.n(b) === 24, `подключили снова: 10 + 5 + 9 = 24 (${A.n(q)}, ${B.n(b)})`);
    await G.cloudLink(q, CODE2, 1); ok(A.n(q) === 24 && N(S, 1, CODE2) === 24, 'другой код, тот же аккаунт — прогресс переходит, как раньше');
  }
  { // копии: каждая возвращается в свой аккаунт
    const S = fakeSync([CODE]), A = device(S), p = A.add('Аня'), G = A.G;
    A.solve(p, 10); await G.cloudLink(p, CODE, 1); A.solve(p, 2); await G.cloudLink(p, CODE, 2); A.solve(p, 3); await A.sync();
    const bak = G.store.get('bak', []); ok(bak.map((x) => x.why).join() === 'перед подключением облака,перед сменой аккаунта', 'копии перед подключением и перед сменой');
    for (const [i, what] of [[1, 'после подключения'], [0, 'до подключения']]) {
      const C = device(S, { db: A.db, bak }); C.restore(i); await C.sync(); const c = C.list()[0];
      ok(c.cloud && c.cloud.acc === 1 && C.n(c) === 12 && N(S, 1) === 12 && N(S, 2) === 3, `копия, сделанная ${what}: прогресс вернулся в «На уроке», «Домашка» не тронута`);
    }
    const C = device(S, { db: A.db, bak: [{ at: 1, why: '', db: { v: 1, cur: 'a', profiles: { a: { id: 'a', name: 'А', topics: {}, left: 1 }, [p.id]: A.db.profiles[p.id] } } }] });
    C.db.profiles.a = Object.assign(C.G.newProfile('А'), { id: 'a', cloud: JSON.parse(JSON.stringify(p.cloud)) }); C.db.profiles.a.cloud.acc = 1; C.db.profiles[p.id].cloud.acc = 2; C.restore(0);
    ok(new Set(C.list().filter((x) => x.cloud).map((x) => x.cloud.code + x.cloud.acc)).size === C.list().filter((x) => x.cloud).length, 'после возврата копии один аккаунт не открыт дважды');
  }
  { // NEG1
    const S = fakeSync([CODE]), A = device(S), p = A.add('Аня'), G = A.G;
    A.solve(p, 3); const plain = G.packProfile(p); ok(!G.unpackCode(plain).left, 'без облака в коде NEG1 аккаунта нет');
    await G.cloudLink(p, CODE, 1); const code = G.packProfile(p);
    ok(G.unpackCode(code).left === 1 && G.totals(G.unpackCode(code)).n === 3, 'код NEG1 знает аккаунт');
    G.mergeProfile(p, G.unpackCode(code)); G.cloudPaste(p, G.unpackCode(code)); await A.sync(); ok(A.n(p) === 3 && N(S, 1) === 3, 'свой код вставили обратно — не удвоилось');
    const T = device(S), t = T.G.unpackCode(code); t.imp = true; T.db.profiles[t.id] = t;
    ok(T.G.cloudPlan(t, CODE, 2) === 'apart' && T.G.cloudPlan(t, CODE, 1) === 'join', 'профиль из кода «На уроке» подключается только к «На уроке»');
    await T.G.cloudLink(t, CODE, 1); ok(T.n(t) === 3 && N(S, 1) === 3, 'и там не удваивается');
  }
  { // версия 6 с подключённым облаком
    const S = fakeSync([CODE]), A0 = device(S), p0 = A0.add('Аня'); A0.solve(p0, 8); await A0.G.cloudLink(p0, CODE, 3); A0.solve(p0, 2);
    const old = JSON.parse(JSON.stringify(A0.db)); delete old.profiles[p0.id].cloud.acc; delete old.profiles[p0.id].cloud.home;
    const A = device(S, { db: old }), p = A.list()[0];
    ok(p.cloud.acc === 3 && p.cloud.dev === p0.cloud.dev, 'версия 6 → 7: профиль в «Самостоятельно», устройство то же');
    await A.sync(); ok(A.n(p) === 10 && N(S, 3) === 10 && N(S, 1) === 0, 'неотправленное дошло, ничего не удвоилось');
    ok(!('acc' in JSON.parse(A.sent[0].text)), 'запрос для «Самостоятельно» — как в версии 6');
    old.profiles[p0.id].cloud.acc = 9; ok(!device(S, { db: old }).list()[0].cloud, 'неизвестный номер аккаунта — не подключён, а не «наверное, третий»');
  }
  { // прежний сервер
    const S = fakeSync([CODE]); S.old = true; const A = device(S), p = A.add('Аня'); A.solve(p, 4);
    const r = await A.G.cloudAccounts(CODE); ok(r.ok && r.list === null, 'прежний сервер (404) — выбора аккаунтов нет');
    ok(await A.G.cloudLink(p, CODE) === '' && p.cloud.acc === 3, 'и подключение работает, как раньше'); S.old = false; ok(N(S, 3) === 4, 'прогресс — в «Самостоятельно»');
    ok((await A.G.cloudAccounts('WXYZ2345')).error === 'code', 'неизвестный код — это не прежний сервер');
  }
  // случайная жизнь: 2 устройства, до трёх профилей, обрывы, смены, отключения, копии, NEG1. Счёт каждого аккаунта — ровно то, что решено в нём
  let good = 0; const RUNS = 1500;
  for (let k = 0; k < RUNS; k++) {
    const S = fakeSync([CODE]), truth = { 1: 0, 2: 0, 3: 0 }, dev = [device(S), device(S)], log = [];
    for (const D of dev) D.add('Аня');
    // Прогресс до подключения — только на одном устройстве: с двух сервер берёт по максимуму (это мог быть один и тот же, перенесённый кодом)
    const bad = () => (rnd() < 0.25 ? (rnd() < 0.5 ? 'no' : 'lost') : 'ok');
    const free = new Map(); // решено до первого подключения — чьё, решит подключение
    const solve = (D, p, q) => { D.solve(p, q); const a = D.G.accOf(p); if (a) truth[a] += q; else free.set(p, (free.get(p) || 0) + q); };
    if (rnd() < 0.7) solve(dev[0], dev[0].list()[0], 1 + int(8));
    const settle = (D, p) => { const a = D.G.accOf(p); if (a && free.has(p)) { truth[a] += free.get(p); free.delete(p); } };
    for (let step = 0; step < 30; step++) {
      const D = dev[int(2)], ps = D.list(), p = ps[int(ps.length)], what = int(12), a = 1 + int(3); D.net = bad;
      log.push(what + ':' + a);
      if (what < 4) { if (D.G.accOf(p)) solve(D, p, 1 + int(5)); }
      else if (what < 6) await D.G.cloudSync(p, 'force');
      else if (what < 9) { if (!p.cloud || rnd() < 0.5) { if (rnd() < 0.2 && p.cloud) D.mid = () => solve(D, p, 1); await D.G.cloudLink(p, CODE, a); D.mid = null; settle(D, p); } }
      else if (what === 9) { if (ps.length < 3) await D.G.cloudOpen('Аня', CODE, a); }
      else if (what === 10) { if (p.cloud) D.G.cloudDrop(p); }
      else if (rnd() < 0.5) { if (!D.G.accOf(p)) continue; D.net = () => 'ok'; const c = D.G.unpackCode(D.G.packProfile(p)); D.G.mergeProfile(p, c); D.G.cloudPaste(p, c); if (p.cloud) await D.G.cloudSync(p, 'force'); }
      else if (D.G.store.get('bak', []).length && ps.every((x) => x.cloud && !D.G.cloudPlan(x, CODE, x.cloud.acc).startsWith('t'))) { D.net = () => 'ok'; await D.sync(); const m = D.G.store.get('bak', []); D.restore(int(m.length)); ps.forEach((x) => free.delete(x)); await D.sync(); }
      const seen = D.list().filter((x) => x.cloud).map((x) => x.cloud.acc); if (new Set(seen).size !== seen.length) ok(false, `случай ${k}: один аккаунт открыт дважды`);
    }
    for (const D of dev) { D.net = () => 'ok'; for (const p of D.list()) if (!p.cloud && p.off) await D.G.cloudLink(p, CODE, p.off.acc); }
    for (let i = 0; i < 2; i++) for (const D of dev) await D.sync();
    const lost = dev.some((D) => D.list().some((p) => !p.cloud && (p.off || p.left))); // аккаунт занят другим профилем — недосланное ждёт на устройстве
    const now = [1, 2, 3].map((a) => N(S, a)), want = [1, 2, 3].map((a) => truth[a]);
    if (lost ? now.every((x, i) => x <= want[i]) : now.join() === want.join() && dev.every((D) => D.list().every((p) => !p.cloud || D.n(p) === truth[p.cloud.acc]))) good++;
    else if (fails < 4) ok(false, `случай ${k}: в аккаунтах ${now}, а решено ${want} · ${log.join(' ')}`);
  }
  ok(good === RUNS, `${RUNS} случайных историй с аккаунтами: сошлось ${good}`);
  console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло');
  process.exit(fails ? 1 : 0);
})();
