// ===================== Прогресс в облаке =====================
// По желанию: ученик вводит личный код в окне «Ученик» — прогресс этого профиля сохраняется на сервере и складывается
// с другими его устройствами. Без кода, без связи и при любой ошибке сервера всё работает на устройстве, как раньше.
// На сервер уходят только личный код, случайный номер устройства и счётчики: ни имени, ни заданий.
//
// p.topics, p.days, p.mixes — всегда общий итог, который видит ученик. Рядом — p.cloud:
//   { code, acc, dev, own, base, paste, at, err, dirty, home }
//   acc   — аккаунт (34-accounts.js); home — аккаунт, куда ушёл прогресс, сделанный до подключения (для возврата копий), 0 — неизвестно
//   own   — всё, что сделано на этом устройстве после подключения (весь счёт, а не прибавка: повторять запрос безопасно)
//   base  — прогресс до подключения, paste — прогресс из вставленного кода NEG1; уходят, пока сервер не ответит «ok»
//   at — когда сохранено (мс), err — последняя ошибка, dirty — есть неотправленное
// Ответ сервера { own, rest } только поднимает итог (mergeProfile — по максимуму), уменьшить его он не может.
// Срез: { t: {тема: [n, ok, st, m, t]}, d: {номер дня: [n, ok, s, [освоены], [темы]]}, x: [[d, n, ok, уровни + 16 × разделы]], c }
const CLOUD_URL = 'https://trainer-sync.math-trainers.workers.dev/v1/sync';
const CLOUD_ACC_URL = CLOUD_URL.replace(/sync$/, 'accounts');
const CLOUD_APP = APP.id;
const CLOUD_MAX = 30000; // знаков в запросе (сервер принимает до 32 КБ)

const emptySlice = () => ({ t: {}, d: {}, x: [], c: null });
// Уровни — младшие 4 бита (1–15), разделы — следующие 4: сервер хранит одно число
const mixRow = (x) => [x.d, x.n, x.ok, lvBits(x.lv) + 16 * kBits(x.k)];
function sliceOf(p) {
  const s = emptySlice();
  for (const id of Object.keys(p.topics)) { const r = p.topics[id]; if (r.n > 0) s.t[id] = [r.n, r.ok, r.st, r.m, r.t]; }
  for (const k of Object.keys(p.days)) { const r = p.days[k]; if (r.n > 0) s.d[dayNum(k)] = [r.n, r.ok, r.s, r.m.slice(), r.tp.slice()]; }
  s.x = p.mixes.slice(-12).map(mixRow);
  s.c = p.created;
  return s;
}
// срез из хранилища или от сервера: оставить только понятное
function cleanSlice(raw) {
  const s = emptySlice();
  if (!raw || typeof raw !== 'object') return s;
  const int = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const ids = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => TOPIC[x]).map(Number))];
  for (const id of Object.keys(raw.t || {})) { const r = raw.t[id]; if (TOPIC[id] && Array.isArray(r) && int(r[0])) s.t[id] = [int(r[0]), Math.min(int(r[1]), int(r[0])), int(r[2]), int(r[3]), int(r[4])]; }
  for (const k of Object.keys(raw.d || {})) { const r = raw.d[k]; if (/^\d{1,5}$/.test(k) && Array.isArray(r) && int(r[0])) s.d[k] = [int(r[0]), Math.min(int(r[1]), int(r[0])), int(r[2]), ids(r[3]), ids(r[4])]; }
  s.x = (Array.isArray(raw.x) ? raw.x : []).filter((r) => Array.isArray(r) && int(r[1])).map((r) => [int(r[0]), int(r[1]), Math.min(int(r[2]), int(r[1])), int(r[3])]).slice(-12);
  if (Number.isInteger(raw.c) && raw.c >= 0) s.c = raw.c;
  return s;
}
// соединить два среза: num — как соединять счётчики; later(a, b) — правда, если серию брать из b
function joinSlices(a, b, num, later) {
  const s = { t: Object.assign({}, a.t), d: Object.assign({}, a.d), x: a.x.slice(), c: a.c === null ? b.c : b.c === null ? a.c : Math.min(a.c, b.c) };
  const uni = (p, q) => [...new Set(p.concat(q))];
  for (const id of Object.keys(b.t)) {
    const p = a.t[id], q = b.t[id];
    s.t[id] = p ? [num(p[0], q[0]), num(p[1], q[1]), (later(p, q) ? q : p)[2], p[3] && q[3] ? Math.min(p[3], q[3]) : p[3] || q[3], Math.max(p[4], q[4])] : q;
  }
  for (const k of Object.keys(b.d)) {
    const p = a.d[k], q = b.d[k];
    s.d[k] = p ? [num(p[0], q[0]), num(p[1], q[1]), num(p[2], q[2]), uni(p[3], q[3]), uni(p[4], q[4])] : q;
  }
  const seen = new Set(s.x.map(String));
  for (const r of b.x) if (!seen.has(String(r))) s.x.push(r);
  s.x = s.x.sort((p, q) => p[0] - q[0]).slice(-12);
  return s;
}
const newer = (p, q) => q[4] > p[4];                                    // при равном времени верим первому — этому устройству
const moreAnswers = (p, q) => q[0] > p[0] || (q[0] === p[0] && q[4] > p[4]); // счёт устройства только растёт
const maxSlices = (a, b) => (a && b ? joinSlices(a, b, Math.max, newer) : a || b);
const addSlices = (a, b) => joinSlices(a, b, (x, y) => x + y, newer);
function sliceProfile(s) { // вид профиля — для mergeProfile
  const p = { topics: {}, days: {}, mixes: s.x.map((r) => ({ d: r[0], n: r[1], ok: r[2], k: bitsK(r[3] >> 4), lv: bitsLv(r[3]) })), created: s.c === null ? Infinity : s.c };
  for (const id of Object.keys(s.t)) { const [n, ok, st, m, t] = s.t[id]; p.topics[id] = { n, ok, st, m, t }; }
  for (const k of Object.keys(s.d)) { const [n, ok, sec, m, tp] = s.d[k]; p.days[dayFromNum(+k)] = { n, ok, s: sec, m, tp }; }
  return p;
}

// ---------- личный код: 8 знаков, без похожих 0/O, 1/I/L ----------
const CLOUD_CYR = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X' };
function normCloudCode(text) {
  const s = [...String(text || '').toUpperCase().replace(/[\s\-–—]/g, '')].map((c) => CLOUD_CYR[c] || c).join('');
  return /^[2-9A-HJKMNP-Z]{8}$/.test(s) ? s : null;
}
const showCloudCode = (s) => s.slice(0, 4) + '-' + s.slice(4);
function newDevice() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return [...crypto.getRandomValues(new Uint8Array(20))].map((x) => abc[x % 36]).join('');
}

// ---------- подключение ----------
// Если в профиле уже есть прогресс из чужого кода NEG1 или из прежнего подключения (p.imp), часть его могла уже попасть
// на сервер. Тогда он уходит как paste: сервер поднимет итог до него, но не удвоит.
function newCloud(p, code, acc) {
  acc = acc || ACC_OLD;
  // прежние копии профиля без подключения — из этого же аккаунта, если до сих пор прогресс уходил только в него
  const home = p.cloud ? (p.cloud.home === acc ? acc : 0) : p.left ? 0 : acc;
  const all = sliceOf(p), c = { code, acc, home, dev: newDevice(), own: emptySlice(), base: null, paste: null, at: 0, err: '', dirty: true };
  c[p.imp || p.cloud ? 'paste' : 'base'] = all;
  return c;
}
function sanitizeCloud(c) {
  if (!c || typeof c !== 'object' || !normCloudCode(c.code) || !/^[a-z0-9]{8,32}$/.test(c.dev)) return null;
  const acc = c.acc === undefined ? ACC_OLD : c.acc; // до версии 7 аккаунтов не было
  if (!ACCS.includes(acc)) return null;
  return {
    code: normCloudCode(c.code), acc, home: c.home === undefined ? acc : ACCS.includes(c.home) ? c.home : 0, dev: c.dev, own: cleanSlice(c.own), base: c.base ? cleanSlice(c.base) : null, paste: c.paste ? cleanSlice(c.paste) : null,
    at: Number.isFinite(c.at) ? c.at : 0, err: typeof c.err === 'string' ? c.err : '', dirty: !!c.dirty,
  };
}
// Отключили. Счёт устройства продолжается в p.off: подключат тем же кодом к тому же аккаунту — отправится ровно то, чего на сервере нет.
// Самого кода в p.off нет, только метка, чтобы узнать его.
const codeTag = (code) => { let h = 2166136261; for (const x of APP.id + code) h = Math.imul(h ^ x.charCodeAt(0), 16777619) >>> 0; return h % 65536; };
function cloudDrop(p) {
  const c = Object.assign({}, p.cloud, { tag: codeTag(p.cloud.code), err: '', dirty: true });
  delete c.code; delete p.cloud;
  p.off = c; p.left = c.acc; p.imp = true;
}
function sanitizeOff(o) {
  const c = o && Number.isInteger(o.tag) ? sanitizeCloud(Object.assign({}, o, { code: 'ABCD2345' })) : null; // код здесь — заглушка для проверки вида
  if (c) { delete c.code; c.tag = o.tag; }
  return c;
}
// подключение для профиля: прежнее, если вернулись к тому же коду и аккаунту, иначе новое
const linkTo = (p, code, acc) => (!p.cloud && p.off && p.off.tag === codeTag(code) && p.off.acc === acc
  ? sanitizeCloud(Object.assign({}, p.off, { code })) : newCloud(p, code, acc));
// Копию вернули: счёт устройства в ней старее, чем на сервере, и новые ответы потерялись бы. Поэтому — как новое устройство.
// was — профили до возврата: подключение берём оттуда (копия могла быть сделана раньше него). Но прогресс из копии возвращается
// только в свой аккаунт: если с тех пор аккаунт сменили, профиль снова подключается к тому, из которого копия.
function cloudAfterRestore(was) {
  const used = new Set();
  for (const id of Object.keys(DB.profiles)) {
    const p = DB.profiles[id], mine = p.cloud, now = was[id] ? was[id].cloud : mine;
    if (mine || (was[id] && was[id].imp)) p.imp = true;
    const acc = mine ? mine.acc : p.left || (now ? now.home : 0); // чей прогресс в копии
    const code = now && (mine && mine.acc !== now.acc ? mine.code : now.code);
    delete p.cloud; delete p.off; // счёт устройства в копии старый
    if (acc) p.left = acc;
    if (!now) continue;
    p.imp = true;
    if (!acc || used.has(code + acc)) continue; // чей — неизвестно или аккаунт уже занят: остаётся на устройстве, подключить можно вручную
    used.add(code + acc);
    p.cloud = Object.assign(newCloud(p, code, acc), { home: now.code === code ? now.home : 0 });
    delete p.left;
  }
}

// ---------- счёт этого устройства (вызывают recordAnswer и finishMix, когда общий итог уже обновлён) ----------
function cloudAnswer(p, id, correct, secs, mastered) {
  const c = p.cloud || p.off;
  if (!c) return;
  const r = p.topics[id], k = dayNum(dayKey());
  const t = c.own.t[id] || (c.own.t[id] = [0, 0, 0, 0, 0]);
  const d = c.own.d[k] || (c.own.d[k] = [0, 0, 0, [], []]);
  t[0]++; d[0]++;
  if (correct) { t[1]++; d[1]++; }
  t[2] = r.st; t[4] = r.t; // серия — та, что видит ученик
  d[2] += secs;
  if (mastered) { t[3] = r.m; d[3].push(id); }
  if (!d[4].includes(id)) d[4].push(id);
  c.dirty = true;
}
function cloudMix(p, mix) { const c = p.cloud || p.off; if (c) { c.own.x.push(mixRow(mix)); c.own.x = c.own.x.slice(-12); c.dirty = true; } }
// незаконченный микс — в итог, как по кнопке «Закончить»
function closeRun(p) {
  const run = p.run;
  if (run && run.i > 0) { const x = { d: dayNum(dayKey()), n: run.i, ok: run.ok, k: run.k || [], lv: run.lv }; p.mixes.push(x); p.mixes = p.mixes.slice(-12); cloudMix(p, x); }
  p.run = null;
}
function cloudPaste(p, src) { // в профиль вставили код NEG1
  p.imp = true;
  if (!p.cloud && !p.left && src.left) p.left = src.left;
  const c = p.cloud || p.off;
  if (c) { c.paste = maxSlices(c.paste, sliceOf(src)); c.dirty = true; }
}

// ---------- запрос и ответ ----------
function cloudBody(c) {
  const today = dayNum(dayKey());
  for (let days = 400; ; days -= 20) { // не помещается — без самых старых дней (итоги по темам уходят всегда)
    const cut = (s) => Object.assign({}, s, { d: Object.fromEntries(Object.entries(s.d).filter(([k]) => today - k < days)) });
    const b = { code: c.code, app: CLOUD_APP, device: c.dev, own: cut(c.own) };
    if (c.acc !== ACC_OLD) b.acc = c.acc; // без поля — «Самостоятельно»: так запрос понимает и прежний сервер
    if (c.base) b.base = cut(c.base);
    if (c.paste) b.paste = cut(c.paste);
    const text = JSON.stringify(b);
    if (text.length <= CLOUD_MAX || days <= 0) return text;
  }
}
// sent — что было в c, когда запрос уходил: пока он шёл, ученик мог ответить ещё или вставить код
const cloudMark = (c) => ({ own: JSON.stringify(c.own), base: JSON.stringify(c.base), paste: JSON.stringify(c.paste) });
function cloudApply(p, c, sent, res) {
  const same = JSON.stringify(c.own) === sent.own;
  if (JSON.stringify(c.base) === sent.base) c.base = null;
  if (JSON.stringify(c.paste) === sent.paste) c.paste = null;
  c.own = joinSlices(c.own, cleanSlice(res.own), Math.max, moreAnswers);
  mergeProfile(p, sliceProfile(addSlices(c.own, cleanSlice(res.rest))));
  c.at = Date.now(); c.err = ''; c.dirty = !same || !!c.base || !!c.paste;
}
// → { ok, own, rest } или { ok: 0, error }: ошибка сервера или 'net' — нет связи
async function cloudPost(text, leaving, list) {
  const res = await cloudOnce(text, leaving, 10000, list);
  // запрос иногда зависает в пути — пробуем ещё раз, дольше; повтор безопасен: сервер ничего не удваивает
  return res.error === 'net' && !leaving && navigator.onLine !== false ? cloudOnce(text, false, 20000, list) : res;
}
async function cloudOnce(text, leaving, ms, list) { // list — спросить, какие есть аккаунты
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const tm = setTimeout(() => ctl && ctl.abort(), ms);
  try {
    const r = await fetch(list ? CLOUD_ACC_URL : CLOUD_URL, { method: 'POST', body: text, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', referrerPolicy: 'origin', cache: 'no-store', keepalive: !!leaving, signal: ctl ? ctl.signal : undefined });
    const j = await r.json();
    if (j && j.ok && (list ? j.acc : j.own && j.rest)) return j;
    return { ok: 0, error: j && typeof j.error === 'string' ? j.error : 'busy' };
  } catch (e) { return { ok: 0, error: 'net' }; } finally { clearTimeout(tm); }
}

const CLOUD_ERR = {
  net: 'Нет связи с облаком. Прогресс сохранён на устройстве и отправится сам.',
  code: 'Такого личного кода нет. Проверьте код или спросите новый у репетитора.',
  off: 'Этот личный код отключён. Спросите у репетитора.',
  devices: 'К этому коду подключено слишком много устройств. Напишите репетитору.',
  often: 'Слишком много попыток подряд. Подождите минуту.',
};
const cloudErr = (e) => CLOUD_ERR[e] || 'Облако сейчас не отвечает. Прогресс сохранён на устройстве и отправится сам.';
const CLOUD_STOP = ['code', 'off', 'devices']; // само не пройдёт: пробуем только при запуске и по кнопке

// ---------- когда отправлять ----------
const cloudGoing = new Set();  // подключения (p.cloud), чьи запросы сейчас идут
let cloudTm = 0, cloudFails = 0;
let cloudShown = () => {};     // экран обновит 40-ui.js
async function cloudSync(p, how) { // how: 'force' — по кнопке и при запуске; 'leave' — приложение сворачивают
  const c = p && p.cloud;
  if (!c || (how !== 'force' && CLOUD_STOP.includes(c.err)) || (cloudGoing.has(c) && how !== 'leave')) return;
  cloudGoing.add(c);
  const sent = cloudMark(c), before = JSON.stringify([p.topics, p.days, p.mixes]);
  const res = await cloudPost(cloudBody(c), how === 'leave');
  cloudGoing.delete(c);
  if (DB.profiles[p.id] !== p || p.cloud !== c) return; // пока ждали, код сменили или вернули копию
  if (res.ok) { cloudFails = 0; cloudApply(p, c, sent, res); } else { cloudFails++; c.err = res.error; }
  saveDb();
  cloudShown(before !== JSON.stringify([p.topics, p.days, p.mixes]));
  if (c.dirty) cloudLater();
}
// после ответа — через 10 секунд; не вышло — всё реже, до 10 минут
function cloudLater() {
  if (cloudTm) return;
  cloudTm = setTimeout(() => { cloudTm = 0; cloudAll(); }, Math.min(600000, 10000 * 2 ** Math.min(cloudFails, 6)));
}
const cloudAll = (how) => { for (const p of Object.values(DB.profiles)) if (p.cloud && (how === 'force' || p.cloud.dirty || (how === 'open' && p.id === DB.cur))) cloudSync(p, how); };
function cloudStart() {
  cloudAll('force');
  document.addEventListener('visibilitychange', () => cloudAll(document.visibilityState === 'visible' ? 'open' : 'leave'));
  window.addEventListener('pagehide', () => cloudAll('leave'));
  window.addEventListener('online', () => { cloudFails = 0; cloudAll('open'); });
}
// ---------- аккаунты ----------
// Какие аккаунты есть на коде → { ok: 1, list: { 1: null | {n, ok, day}, 2, 3 } }; list: null — сервер ещё без аккаунтов
// (всё, что ему пришлют, он молча запишет в 3, поэтому 1 и 2 тогда не предлагаем); { ok: 0, error }
async function cloudAccounts(code) {
  const j = await cloudPost(JSON.stringify({ code, app: CLOUD_APP }), false, true);
  if (!j.ok) return j.error === 'path' ? { ok: 1, list: null } : j;
  const list = {}, int = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  for (const a of ACCS) { const r = j.acc[a]; list[a] = r && int(r.n) ? { n: int(r.n), ok: Math.min(int(r.ok), int(r.n)), day: Number.isInteger(r.day) && r.day >= 0 ? r.day : null } : null; }
  return { ok: 1, list };
}
const hasWork = (p) => Object.values(p.topics).some((r) => r.n > 0) || p.mixes.length > 0;
// отключённый профиль с прогрессом этого аккаунта: его счёт продолжится, поэтому открываем его, а не новый
const cloudBack = (code, acc) => Object.values(DB.profiles).find((x) => !x.cloud && x.off && x.off.acc === acc && x.off.tag === codeTag(code));
const cloudTwin = (code, acc, but) => Object.values(DB.profiles).find((x) => x !== but && x.cloud && x.cloud.code === code && x.cloud.acc === acc);
// Что будет, если подключить профиль к аккаунту acc кода code:
//   taken — он уже открыт в другом профиле; same — и так подключён; join — прогресс профиля добавится в аккаунт;
//   move — смена аккаунта: прежний прогресс остаётся в облаке, на устройстве появляется прогресс нового, ничего не складывается;
//   apart — отключённый профиль с прогрессом другого аккаунта: не смешиваем, acc можно открыть только отдельным профилем
function cloudPlan(p, code, acc) {
  if (cloudTwin(code, acc, p)) return 'taken';
  if (p.cloud) return p.cloud.acc !== acc ? 'move' : p.cloud.code === code ? 'same' : 'join';
  return p.left && p.left !== acc && hasWork(p) ? 'apart' : 'join';
}
// Прочитать аккаунт, ничего в него не записывая
const cloudRead = (c) => cloudPost(cloudBody(Object.assign({}, c, { own: emptySlice(), base: null, paste: null })));
const linkErr = (e) => (e === 'net' ? 'Нет связи с облаком. Код не сохранён — попробуйте, когда будет интернет.' : CLOUD_ERR[e] || 'Облако сейчас не отвечает. Попробуйте позже.');
const CODE_BAD = 'В личном коде 8 букв и цифр, например ABCD-2345. Букв O, I, L и цифр 0, 1 в нём не бывает.';
const isProgressCode = (text) => String(text || '').toUpperCase().includes(APP.code);
const LINK_FAIL = 'Не получилось подключить. Попробуйте ещё раз.';

// Подключить профиль к аккаунту кода. Код сохраняется, только когда сервер его принял. → '' или текст ошибки
async function cloudLink(p, text, acc) {
  const code = normCloudCode(text);
  if (!code) return isProgressCode(text) ? ENTRY_T.isProgress : CODE_BAD;
  acc = acc || ACC_OLD;
  const plan = cloudPlan(p, code, acc), was = p.cloud;
  if (plan === 'taken') return ACC_T.errTaken(cloudTwin(code, acc, p).name, acc);
  if (plan === 'apart') return ACC_T.apart(p.name, p.left, acc);
  if (plan === 'same') { await cloudSync(p, 'force'); return p.cloud && p.cloud.err ? cloudErr(p.cloud.err) : ''; }
  if (plan === 'move') return cloudMove(p, code, acc);
  // Сначала только чтение. Прогресс уходит, когда выбор уже записан на устройстве: оборвалась связь — отправится в тот же аккаунт,
  // а не останется там навсегда, пока ученик выбирает другой.
  const res = await cloudRead(newCloud(p, code, acc));
  if (!res.ok) return linkErr(res.error);
  if (DB.profiles[p.id] !== p || p.cloud !== was || cloudTwin(code, acc, p)) return LINK_FAIL;
  backup('перед подключением облака');
  const c = linkTo(p, code, acc); // сейчас, а не до запроса: пока ждали, ученик мог ответить ещё
  p.cloud = c; delete p.left; delete p.off;
  if (hasWork(p)) { saveDb(); await cloudSync(p, 'force'); } else { c.base = c.paste = null; cloudApply(p, c, cloudMark(c), res); saveDb(); }
  return '';
}
// Сменить аккаунт. Прежний прогресс уходит с экрана, только когда сервер подтвердил, что он сохранён целиком.
async function cloudMove(p, code, acc) {
  const was = p.cloud, old = was.acc;
  for (let i = 0; cloudGoing.has(was) && i < 350; i++) await new Promise((r) => setTimeout(r, 100));
  await cloudSync(p, 'force');
  const saved = () => p.cloud === was && !was.dirty && !was.err && !was.base && !was.paste;
  if (!saved()) return CLOUD_STOP.includes(was.err) ? CLOUD_ERR[was.err] : ACC_T.errUnsaved(old);
  // Номер устройства прежний: счёт у каждого аккаунта на сервере свой, а вернёмся — продолжится тот же, без новых устройств
  const c = Object.assign(newCloud(p, code, acc), { dev: was.dev, base: null, paste: null, dirty: false, home: was.code === code ? was.home : 0 });
  const res = await cloudRead(c);
  if (!res.ok) return res.error === 'net' ? ACC_T.errNet : CLOUD_ERR[res.error] || ACC_T.errBusy;
  if (p.run && DB.profiles[p.id] === p && p.cloud === was) { closeRun(p); saveDb(); if (was.dirty) await cloudSync(p, 'force'); } // микс остаётся в прежнем аккаунте
  if (DB.profiles[p.id] !== p || !saved() || cloudTwin(code, acc, p)) return ACC_T.errUnsaved(old);
  backup('перед сменой аккаунта');
  p.topics = {}; p.days = {}; p.mixes = []; p.run = null; p.created = dayNum(dayKey());
  delete p.imp; delete p.left; delete p.off;
  p.cloud = c;
  cloudApply(p, c, cloudMark(c), res);
  saveDb();
  return '';
}
// Открыть аккаунт отдельным профилем → { p } или { err }. still — нужен ли ещё ответ: нет — {} и ничего не добавлено
async function cloudOpen(name, code, acc, still) {
  if (cloudTwin(code, acc)) return { err: ACC_T.errTaken(cloudTwin(code, acc).name, acc) };
  const back = cloudBack(code, acc);
  if (back) { const err = await cloudLink(back, code, acc); return err ? { err: err === linkErr('net') ? ACC_T.errNet : err } : { p: back }; }
  const p = newProfile(name), c = newCloud(p, code, acc);
  c.base = null; c.dirty = false;
  const res = await cloudRead(c);
  if (still && !still()) return {};
  if (!res.ok) return { err: res.error === 'net' ? ACC_T.errNet : CLOUD_ERR[res.error] || ACC_T.errBusy };
  if (cloudTwin(code, acc)) return { err: ACC_T.errTaken(cloudTwin(code, acc).name, acc) };
  p.cloud = c;
  cloudApply(p, c, cloudMark(c), res);
  DB.profiles[p.id] = p; saveDb();
  return { p };
}
