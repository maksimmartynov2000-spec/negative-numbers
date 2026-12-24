// Упрощённый сервер прогресса для проверок: те же правила сложения, что описаны в 36-cloud.js. Коды — вымышленные.
// const S = fakeSync(['ABCD2345']); S.handle(текст запроса) → { status, json }; S.handle(текст, true) — какие есть аккаунты (/v1/accounts).
// S.old = true — прежний сервер, без аккаунтов: на /v1/accounts отвечает 404, поле acc не замечает.
// users.get(код): dev, base — аккаунт 3, more[1], more[2] — остальные.
function fakeSync(codes) {
  const users = new Map(codes.map((c) => [c, { dev: new Map(), base: empty(), off: false, more: { 1: { dev: new Map(), base: empty() }, 2: { dev: new Map(), base: empty() } } }]));
  function empty() { return { t: {}, d: {}, x: [], c: null }; }
  const copy = (s) => JSON.parse(JSON.stringify(Object.assign(empty(), s)));
  const join = (a, b, num, later) => {
    const s = copy(a);
    for (const id in b.t) { const p = a.t[id], q = b.t[id]; s.t[id] = p ? [num(p[0], q[0]), num(p[1], q[1]), (later(p, q) ? q : p)[2], Math.min(p[3] || 1e9, q[3] || 1e9) % 1e9, Math.max(p[4], q[4])] : q; }
    for (const k in b.d) { const p = a.d[k], q = b.d[k]; s.d[k] = p ? [0, 1, 2].map((i) => num(p[i], q[i])).concat([[...new Set(p[3].concat(q[3]))], [...new Set(p[4].concat(q[4]))]]) : q; }
    const seen = new Set(s.x.map(String)); for (const r of b.x) if (!seen.has(String(r))) s.x.push(r);
    s.x = s.x.sort((p, q) => p[0] - q[0]).slice(-12);
    s.c = a.c === null ? b.c : b.c === null ? a.c : Math.min(a.c, b.c);
    return s;
  };
  const time = (p, q) => q[4] > p[4] || (q[4] === p[4] && q[2] > p[2]), count = (p, q) => q[0] > p[0] || (q[0] === p[0] && q[4] > p[4]);
  const add = (a, b) => join(a, b, (x, y) => x + y, time);
  return {
    users, requests: [], old: false,
    handle(text, list) {
      this.requests.push(text);
      const b = JSON.parse(text), user = users.get(b.code);
      if (list && this.old) return { status: 404, json: { ok: 0, error: 'path' } };
      const acc = this.old || b.acc === undefined ? 3 : b.acc;
      if (![1, 2, 3].includes(acc)) return { status: 400, json: { ok: 0, error: 'acc' } };
      const slot = (a) => (a === 3 ? user : user.more[a]);
      if (list) {
        if (!user) return { status: 404, json: { ok: 0, error: 'code' } };
        if (user.off) return { status: 403, json: { ok: 0, error: 'off' } };
        const out = {};
        for (const a of [1, 2, 3]) {
          const x = slot(a), s = [...x.dev.values()].reduce((p, q) => add(p, q), x.base), t = Object.values(s.t), days = Object.keys(s.d).map(Number);
          out[a] = t.length || s.x.length || s.c !== null ? { n: t.reduce((k, r) => k + r[0], 0), ok: t.reduce((k, r) => k + Math.min(r[0], r[1]), 0), day: days.length ? Math.max(...days) : null } : null;
        }
        return { status: 200, json: { ok: 1, acc: out } };
      }
      if (text.length > 32768) return { status: 413, json: { ok: 0, error: 'size' } };
      if (b.app !== 'neg' || !/^[a-z0-9]{8,32}$/.test(b.device)) return { status: 400, json: { ok: 0, error: 'device' } };
      if (!user) return { status: 404, json: { ok: 0, error: 'code' } };
      if (user.off) return { status: 403, json: { ok: 0, error: 'off' } };
      const u = slot(acc);
      const own = join(u.dev.get(b.device) || empty(), copy(b.own), Math.max, count);
      if (u.dev.has(b.device) || JSON.stringify(own) !== JSON.stringify(empty())) u.dev.set(b.device, own); // пустое не записывается
      if (b.base) u.base = join(u.base, copy(b.base), Math.max, time);
      const rest = () => [...u.dev].filter(([d]) => d !== b.device).reduce((s, [, x]) => add(s, x), u.base);
      if (b.paste) {
        const tot = add(rest(), own), up = copy(b.paste);
        for (const id in up.t) for (const i of [0, 1]) up.t[id][i] = Math.max(0, up.t[id][i] - (tot.t[id] ? tot.t[id][i] : 0));
        for (const k in up.d) for (const i of [0, 1, 2]) up.d[k][i] = Math.max(0, up.d[k][i] - (tot.d[k] ? tot.d[k][i] : 0));
        u.base = add(u.base, up);
      }
      return { status: 200, json: JSON.parse(JSON.stringify({ ok: 1, own, rest: rest() })) };
    },
  };
}
module.exports = { fakeSync };
