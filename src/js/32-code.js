// ===================== Код прогресса =====================
// Короткий текст «NEG1.…» со всем прогрессом одного ученика: ученик отправляет его репетитору (Telegram и т. п.),
// репетитор вставляет у себя — появляется профиль ученика (или объединяется с уже имеющимся), и наоборот.
// Двоичная запись (числа переменной длины) → base64url. Порядок полей не менять; новое — только в конец,
// и читать его, только если байты остались (r.left() > 0): так старые коды читаются новой версией.
// Поля: версия, имя, день создания, темы, последние 35 дней, последние 12 миксов, номер аккаунта (с версии 7; нет — неизвестен), контрольная сумма.
const CODE_PREFIX = APP.code;
const CODE_DAYS = 35;

function writer() {
  const b = [];
  const w = {
    u(n) { n = Math.max(0, Math.floor(n)); while (n >= 128) { b.push((n % 128) | 128); n = Math.floor(n / 128); } b.push(n); return w; },
    str(s) { const bytes = typeof TextEncoder === 'function' ? [...new TextEncoder().encode(s)] : [...unescape(encodeURIComponent(s))].map((c) => c.charCodeAt(0)); w.u(bytes.length); b.push(...bytes); return w; },
    list(a) { w.u(a.length); a.forEach((x) => w.u(x)); return w; },
    bytes: () => b,
  };
  return w;
}
function reader(b) {
  let i = 0;
  const r = {
    u() { let n = 0, mul = 1; for (;;) { if (i >= b.length) throw new Error('код оборван'); const x = b[i++]; n += (x & 127) * mul; if (x < 128) break; mul *= 128; if (mul > 2 ** 49) throw new Error('код испорчен'); } return n; },
    str() { const n = r.u(); if (i + n > b.length) throw new Error('код оборван'); const s = b.slice(i, i + n); i += n; return typeof TextDecoder === 'function' ? new TextDecoder().decode(new Uint8Array(s)) : decodeURIComponent(escape(String.fromCharCode(...s))); },
    list() { const n = r.u(); if (n > 1000) throw new Error('код испорчен'); const a = []; for (let k = 0; k < n; k++) a.push(r.u()); return a; },
    left: () => b.length - i,
  };
  return r;
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '') + (i + 2 < bytes.length ? B64[n & 63] : '');
  }
  return s;
}
function fromB64(s) {
  const out = [];
  let buf = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('в коде лишние знаки');
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}
const sum16 = (b) => b.reduce((a, x, i) => (a + x * ((i % 7) + 1)) % 65521, 0);
const K_BITS = { a: 1, m: 2, o: 4, w: 8 };
const kBits = (k) => k.reduce((a, x) => a | (K_BITS[x] || 0), 0);
const bitsK = (n) => KIND_IDS.filter((x) => n & K_BITS[x]);
const lvBits = (lv) => lv.reduce((a, x) => a | (1 << (x - 1)), 0);
const bitsLv = (n) => [1, 2, 3, 4].filter((x) => n & (1 << (x - 1)));

function packProfile(p) {
  const w = writer();
  w.u(1).str(p.name).u(p.created);
  const ids = Object.keys(p.topics).map(Number).filter((id) => p.topics[id].n > 0).sort((a, b) => a - b);
  w.u(ids.length);
  for (const id of ids) { const r = p.topics[id]; w.u(id).u(r.n).u(r.ok).u(r.st).u(r.m).u(r.t); }
  const today = dayNum(dayKey());
  const days = Object.keys(p.days).filter((k) => today - dayNum(k) < CODE_DAYS && p.days[k].n > 0).sort();
  w.u(days.length);
  for (const k of days) { const d = p.days[k]; w.u(dayNum(k)).u(d.n).u(d.ok).u(d.s).list(d.m).list(d.tp); }
  const mixes = p.mixes.slice(-12);
  w.u(mixes.length);
  for (const x of mixes) w.u(x.d).u(x.n).u(x.ok).u(kBits(x.k)).u(lvBits(x.lv));
  if (accOf(p)) w.u(accOf(p));
  const b = w.bytes();
  const c = sum16(b);
  return CODE_PREFIX + toB64(b.concat([c >> 8, c & 255]));
}
// найти код в тексте (его могут прислать вместе с сообщением) и прочитать
function unpackCode(text) {
  const m = String(text || '').replace(/\s+/g, '').match(new RegExp(APP.code.replace('.', '\\.') + '([A-Za-z0-9_-]+)'));
  if (!m) throw new Error('Код не найден: он начинается с ' + APP.code);
  const all = fromB64(m[1]);
  if (all.length < 4) throw new Error('Код слишком короткий — скопирован не целиком?');
  const b = all.slice(0, -2), c = sum16(b);
  if (all[all.length - 2] !== c >> 8 || all[all.length - 1] !== (c & 255)) throw new Error('Код испорчен или скопирован не целиком');
  const r = reader(b);
  const ver = r.u();
  if (ver !== 1) throw new Error('Код от более новой версии приложения — обновите приложение');
  const p = newProfile(r.str());
  p.created = r.u();
  const nt = r.u();
  for (let i = 0; i < nt; i++) { const id = r.u(); const rec = { n: r.u(), ok: r.u(), st: r.u(), m: r.u(), t: r.u() }; if (TOPIC[id]) p.topics[id] = rec; }
  const nd = r.u();
  for (let i = 0; i < nd; i++) { const k = dayFromNum(r.u()); p.days[k] = { n: r.u(), ok: r.u(), s: r.u(), m: r.list(), tp: r.list() }; }
  const nm = r.u();
  for (let i = 0; i < nm; i++) p.mixes.push({ d: r.u(), n: r.u(), ok: r.u(), k: bitsK(r.u()), lv: bitsLv(r.u()) });
  if (r.left() > 0) p.left = r.u();
  return sanitizeProfile(p);
}

// объединить прогресс src в профиль dst (dst меняется): по теме побеждает более новое состояние,
// счётчики — по максимуму, освоение не теряется; дни — по максимуму; миксы — объединяются
function mergeProfile(dst, src) {
  for (const id of Object.keys(src.topics)) {
    const a = dst.topics[id], b = src.topics[id];
    if (!a) { dst.topics[id] = Object.assign({}, b); continue; }
    const win = b.t > a.t ? b : a;
    const ms = [a.m, b.m].filter(Boolean);
    const n = Math.max(a.n, b.n);
    dst.topics[id] = { n, ok: Math.min(n, Math.max(a.ok, b.ok)), st: win.st, m: ms.length ? Math.min(...ms) : 0, t: Math.max(a.t, b.t) };
  }
  for (const k of Object.keys(src.days)) {
    const a = dst.days[k], b = src.days[k];
    if (!a) { dst.days[k] = { n: b.n, ok: b.ok, s: b.s, m: b.m.slice(), tp: b.tp.slice() }; continue; }
    const n = Math.max(a.n, b.n);
    dst.days[k] = { n, ok: Math.min(n, Math.max(a.ok, b.ok)), s: Math.max(a.s, b.s), m: [...new Set(a.m.concat(b.m))], tp: [...new Set(a.tp.concat(b.tp))] };
  }
  const key = (x) => [x.d, x.n, x.ok, kBits(x.k), lvBits(x.lv)].join('.');
  const seen = new Set(dst.mixes.map(key));
  for (const x of src.mixes) if (!seen.has(key(x))) { dst.mixes.push(x); seen.add(key(x)); }
  dst.mixes.sort((a, b) => a.d - b.d);
  dst.mixes = dst.mixes.slice(-12);
  dst.created = Math.min(dst.created, src.created);
  return dst;
}
