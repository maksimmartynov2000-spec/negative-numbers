// ===================== Прогресс в облаке =====================
// По желанию: ученик вводит личный код в окне «Ученик» — прогресс этого профиля сохраняется на сервере и складывается
// с другими его устройствами. Без кода, без связи и при любой ошибке сервера всё работает на устройстве, как раньше.
// На сервер уходят только личный код, случайный номер устройства и счётчики: ни имени, ни заданий.
//
// p.topics, p.days, p.mixes — всегда общий итог, который видит ученик. Рядом — p.cloud:
//   { code, dev, own, base, paste, at, err, dirty }
//   own   — всё, что сделано на этом устройстве после подключения (весь счёт, а не прибавка: повторять запрос безопасно)
//   base  — прогресс до подключения, paste — прогресс из вставленного кода NEG1; уходят, пока сервер не ответит «ok»
//   at — когда сохранено (мс), err — последняя ошибка, dirty — есть неотправленное
// Ответ сервера { own, rest } только поднимает итог (mergeProfile — по максимуму), уменьшить его он не может.
// Срез: { t: {тема: [n, ok, st, m, t]}, d: {номер дня: [n, ok, s, [освоены], [темы]]}, x: [[d, n, ok, уровни + 16 × разделы]], c }
const CLOUD_URL = 'https://trainer-sync.math-trainers.workers.dev/v1/sync';
const CLOUD_APP = 'neg';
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
function newCloud(p, code) {
  const all = sliceOf(p), c = { code, dev: newDevice(), own: emptySlice(), base: null, paste: null, at: 0, err: '', dirty: true };
  c[p.imp || p.cloud ? 'paste' : 'base'] = all;
  return c;
}
function sanitizeCloud(c) {
  if (!c || typeof c !== 'object' || !normCloudCode(c.code) || !/^[a-z0-9]{8,32}$/.test(c.dev)) return null;
  return {
    code: normCloudCode(c.code), dev: c.dev, own: cleanSlice(c.own), base: c.base ? cleanSlice(c.base) : null, paste: c.paste ? cleanSlice(c.paste) : null,
    at: Number.isFinite(c.at) ? c.at : 0, err: typeof c.err === 'string' ? c.err : '', dirty: !!c.dirty,
  };
}
function cloudDrop(p) { delete p.cloud; p.imp = true; }
// Копию вернули: счёт устройства в ней старее, чем на сервере, и новые ответы потерялись бы. Поэтому — как новое устройство.
// was — профили до возврата: подключение берём оттуда (копия могла быть сделана раньше него).
function cloudAfterRestore(was) {
  for (const id of Object.keys(DB.profiles)) {
    const p = DB.profiles[id], cloud = was[id] ? was[id].cloud : p.cloud;
    if (p.cloud || (was[id] && was[id].imp)) p.imp = true;
    if (!cloud) { delete p.cloud; continue; }
    p.imp = true;
    p.cloud = newCloud(p, cloud.code);
  }
}

// ---------- счёт этого устройства (вызывают recordAnswer и finishMix, когда общий итог уже обновлён) ----------
function cloudAnswer(p, id, correct, secs, mastered) {
  const c = p.cloud;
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
function cloudMix(p, mix) { if (p.cloud) { p.cloud.own.x.push(mixRow(mix)); p.cloud.own.x = p.cloud.own.x.slice(-12); p.cloud.dirty = true; } }
function cloudPaste(p, src) { // в профиль вставили код NEG1
  p.imp = true;
  if (p.cloud) { p.cloud.paste = maxSlices(p.cloud.paste, sliceOf(src)); p.cloud.dirty = true; }
}

// ---------- запрос и ответ ----------
function cloudBody(c) {
  const today = dayNum(dayKey());
  for (let days = 400; ; days -= 20) { // не помещается — без самых старых дней (итоги по темам уходят всегда)
    const cut = (s) => Object.assign({}, s, { d: Object.fromEntries(Object.entries(s.d).filter(([k]) => today - k < days)) });
    const b = { code: c.code, app: CLOUD_APP, device: c.dev, own: cut(c.own) };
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
async function cloudPost(text, leaving) {
  const res = await cloudOnce(text, leaving, 10000);
  // запрос иногда зависает в пути — пробуем ещё раз, дольше; повтор безопасен: сервер ничего не удваивает
  return res.error === 'net' && !leaving && navigator.onLine !== false ? cloudOnce(text, false, 20000) : res;
}
async function cloudOnce(text, leaving, ms) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const tm = setTimeout(() => ctl && ctl.abort(), ms);
  try {
    const r = await fetch(CLOUD_URL, { method: 'POST', body: text, headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', referrerPolicy: 'origin', cache: 'no-store', keepalive: !!leaving, signal: ctl ? ctl.signal : undefined });
    const j = await r.json();
    if (j && j.ok && j.own && j.rest) return j;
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
const cloudGoing = new Set();  // номера устройств, чьи запросы сейчас идут
let cloudTm = 0, cloudFails = 0;
let cloudShown = () => {};     // экран обновит 40-ui.js
async function cloudSync(p, how) { // how: 'force' — по кнопке и при запуске; 'leave' — приложение сворачивают
  const c = p && p.cloud;
  if (!c || (how !== 'force' && CLOUD_STOP.includes(c.err)) || (cloudGoing.has(c.dev) && how !== 'leave')) return;
  cloudGoing.add(c.dev);
  const sent = cloudMark(c), before = JSON.stringify([p.topics, p.days, p.mixes]);
  const res = await cloudPost(cloudBody(c), how === 'leave');
  cloudGoing.delete(c.dev);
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
// Подключить профиль к коду. Код сохраняется, только когда сервер его принял. → '' или текст ошибки
async function cloudLink(p, text) {
  const code = normCloudCode(text);
  if (!code) return 'В личном коде 8 букв и цифр, например ABCD-2345. Букв O, I, L и цифр 0, 1 в нём не бывает.';
  const twin = Object.values(DB.profiles).find((x) => x !== p && x.cloud && x.cloud.code === code);
  if (twin) return 'Этот код уже у ученика «' + twin.name + '» на этом устройстве. У каждого ученика свой код.';
  if (p.cloud && p.cloud.code === code) { await cloudSync(p, 'force'); return p.cloud && p.cloud.err ? cloudErr(p.cloud.err) : ''; }
  const c = newCloud(p, code), sent = cloudMark(c), was = JSON.stringify(sliceOf(p));
  const res = await cloudPost(cloudBody(c));
  if (DB.profiles[p.id] !== p) return 'Не получилось подключить. Попробуйте ещё раз.';
  if (!res.ok) return res.error === 'net' ? 'Нет связи с облаком. Код не сохранён — попробуйте, когда будет интернет.' : CLOUD_ERR[res.error] || 'Облако сейчас не отвечает. Попробуйте позже.';
  backup('перед подключением облака');
  const now = sliceOf(p);
  p.cloud = c;
  cloudApply(p, c, sent, res);
  if (JSON.stringify(now) !== was) { c.paste = now; c.dirty = true; cloudLater(); } // ответы, данные, пока шёл запрос
  saveDb();
  return '';
}
