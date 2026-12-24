// ===================== Хранение прогресса =====================
// Всё на устройстве, в localStorage под ключами neg:… (на github.io у всех приложений владельца один адрес).
// db = { v, cur, profiles: { id: профиль } }
// профиль = { id, name, created (день), mix: {k: разделы, lv: уровни, n},
//             topics: { id темы: {n, ok, st, m, t} }, days: { 'ГГГГ-ММ-ДД': {n, ok, s, m: [темы], tp: [темы]} },
//             mixes: [{d, n, ok, k, lv}], run: незаконченный микс или null,
//             cloud: подключение к облаку (36-cloud.js; нет — не подключён), left: номер аккаунта, из которого прогресс (34-accounts.js;
//             есть, только если сейчас не подключён), off: отключённое подключение (счёт устройства продолжается), imp: правда, если вставляли код NEG1 или подключались раньше }
//   n — ответов, ok — верных, st — верных подряд, m — день освоения (номер дня, 0 — не освоена), t — время последнего ответа (минуты)
const APP = { key: 'neg:', master: 7, dbv: 1 };
const MASTER_N = APP.master;
const EPOCH = Date.UTC(2026, 0, 1);

const store = {
  get(k, def) { try { const v = localStorage.getItem(APP.key + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(APP.key + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(APP.key + k); } catch (e) { /* нет хранилища */ } },
};

// ---------- даты: день ученика по часам его устройства ----------
const pad2 = (n) => String(n).padStart(2, '0');
function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dayNum(key) { const [y, m, d] = key.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5); }
function dayFromNum(n) { const d = new Date(EPOCH + n * 864e5); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
const nowMin = () => Math.max(0, Math.floor((Date.now() - EPOCH) / 60000));

// ---------- профили ----------
const DEF_MIX = () => ({ k: KIND_IDS.slice(), lv: [1, 2, 3, 4], n: 20 });
function newProfile(name) {
  return { id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: String(name || '').trim().slice(0, 40) || 'Ученик', created: dayNum(dayKey()), mix: DEF_MIX(), topics: {}, days: {}, mixes: [], run: null };
}
function sanitizeProfile(p) {
  const out = newProfile(p && p.name);
  if (!p || typeof p !== 'object') return out;
  if (typeof p.id === 'string') out.id = p.id;
  if (Number.isInteger(p.created)) out.created = p.created;
  const m = p.mix || {};
  out.mix = {
    k: Array.isArray(m.k) ? m.k.filter((x) => KIND_IDS.includes(x)) : KIND_IDS.slice(),
    lv: Array.isArray(m.lv) ? m.lv.filter((x) => [1, 2, 3, 4].includes(x)) : [1, 2, 3, 4],
    n: Math.min(100, Math.max(5, Math.round((+m.n || 20) / 5) * 5)),
  };
  const int = (x) => (Number.isFinite(+x) && +x > 0 ? Math.floor(+x) : 0);
  for (const id of Object.keys(p.topics || {})) {
    if (!TOPIC[id]) continue;
    const r = p.topics[id] || {};
    const n = int(r.n), ok = Math.min(int(r.ok), n);
    out.topics[id] = { n, ok, st: Math.min(int(r.st), ok), m: int(r.m), t: int(r.t) };
  }
  for (const k of Object.keys(p.days || {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(k)) continue;
    const r = p.days[k] || {};
    const n = int(r.n);
    out.days[k] = { n, ok: Math.min(int(r.ok), n), s: int(r.s), m: (r.m || []).filter((x) => TOPIC[x]).map(Number), tp: (r.tp || []).filter((x) => TOPIC[x]).map(Number) };
  }
  out.mixes = (Array.isArray(p.mixes) ? p.mixes : []).filter((x) => x && x.n > 0).slice(-12).map((x) => ({ d: int(x.d), n: int(x.n), ok: Math.min(int(x.ok), int(x.n)), k: Array.isArray(x.k) ? x.k.filter((y) => KIND_IDS.includes(y)) : [], lv: Array.isArray(x.lv) ? x.lv.filter((y) => [1, 2, 3, 4].includes(y)) : [] }));
  out.run = p.run && typeof p.run === 'object' && p.run.n > 0 ? p.run : null;
  if (out.run) { if (!Array.isArray(out.run.k)) out.run.k = KIND_IDS.slice(); if (!Array.isArray(out.run.lv)) out.run.lv = [1, 2, 3, 4]; if (!Array.isArray(out.run.wrong)) out.run.wrong = []; }
  const cloud = sanitizeCloud(p.cloud);
  if (cloud) out.cloud = cloud;
  else if (ACCS.includes(p.left)) out.left = p.left;
  const off = cloud ? null : sanitizeOff(p.off);
  if (off) out.off = off;
  if (p.imp) out.imp = true;
  return out;
}

let DB = null;
function loadDb() {
  const raw = store.get('db', null);
  const db = { v: APP.dbv, cur: null, profiles: {} };
  if (raw && raw.profiles) {
    for (const id of Object.keys(raw.profiles)) { const p = sanitizeProfile(raw.profiles[id]); db.profiles[p.id] = p; }
    db.cur = db.profiles[raw.cur] ? raw.cur : (Object.keys(db.profiles)[0] || null);
  }
  DB = db;
  return db;
}
let saveFail = false;
function saveDb() { saveFail = !store.set('db', DB); }
const me = () => (DB && DB.cur ? DB.profiles[DB.cur] : null);
function addProfile(name) { const p = newProfile(name); DB.profiles[p.id] = p; DB.cur = p.id; saveDb(); return p; }
const profileList = () => Object.values(DB.profiles).sort((a, b) => a.name.localeCompare(b.name, 'ru'));

// ---------- копии на устройстве: раз в день и перед загрузкой кода (хранятся 3 последние) ----------
function backup(why) {
  const list = store.get('bak', []);
  list.push({ at: Date.now(), why, db: DB });
  while (list.length > 3) list.shift();
  store.set('bak', list);
}
function dailyBackup() {
  const list = store.get('bak', []);
  const last = list.length ? list[list.length - 1].at : 0;
  if (dayKey(new Date(last)) !== dayKey() && me()) backup('копия за день');
}

// ---------- ответы ----------
function topicRec(p, id) { return p.topics[id] || (p.topics[id] = { n: 0, ok: 0, st: 0, m: 0, t: 0 }); }
function dayRec(p, key) { key = key || dayKey(); return p.days[key] || (p.days[key] = { n: 0, ok: 0, s: 0, m: [], tp: [] }); }
// записать ответ; secs — время на задание (ограничено 3 минутами, чтобы паузы не считались занятием)
// возвращает { mastered: true, если тема только что освоена }
function recordAnswer(p, topicId, correct, secs) {
  const r = topicRec(p, topicId), d = dayRec(p);
  r.n++; d.n++;
  if (correct) { r.ok++; d.ok++; r.st++; } else r.st = 0;
  r.t = nowMin();
  const sec = Math.max(0, Math.min(180, Math.round(secs || 0)));
  d.s += sec;
  if (!d.tp.includes(topicId)) d.tp.push(topicId);
  let mastered = false;
  if (!r.m && r.st >= MASTER_N) { r.m = dayNum(dayKey()); mastered = true; if (!d.m.includes(topicId)) d.m.push(topicId); }
  cloudAnswer(p, topicId, correct, sec, mastered);
  saveDb();
  if (p.cloud) cloudLater();
  return { mastered };
}
const isMastered = (p, id) => !!(p.topics[id] && p.topics[id].m);
function totals(p) {
  let n = 0, ok = 0, m = 0;
  for (const id of Object.keys(p.topics)) { n += p.topics[id].n; ok += p.topics[id].ok; if (p.topics[id].m) m++; }
  return { n, ok, m };
}
