// Проверка приложения в браузере: вид на телефонах и планшетах (обе ориентации, светлая и тёмная тема),
// все экраны (первое открытие, программа, тема, ответ, освоение, микс, итог, окна), код прогресса, заставка;
// список файлов в sw.js, номер версии, старые сохранения, обновление в фоне, стёртая копия, переход с прежней версии, работа без интернета;
// языки (разделы v9): 49 пар, первый запуск, смена языка, установка, вид, переход с версии 8, тексты как в версии 8.
// Скриншоты — в .work/check/ (посмотреть глазами). Нужен Playwright.
// Запуск: node tools/check.js            всё (разделы идут одновременно, 2–3 минуты)
//         node tools/check.js quick      вид — только iPhone 15 и iPad Pro 11
//         node tools/check.js обновление только разделы, в названии которых есть это слово
//         BASE=origin/ветка node tools/check.js   номер версии сверить не с main, а с этой веткой (PR поверх другого PR)
//         -v — показать и то, что прошло
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const { fakeSync } = require('../tests/fake-sync');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.join(ROOT, '.work', 'check');
const ARGS = process.argv.slice(2);
const QUICK = ARGS.includes('quick'), VERBOSE = ARGS.includes('-v');
const ONLY = ARGS.filter((a) => a !== 'quick' && a !== '-v');
const PARALLEL = 14; // разделов одновременно: почти всё время уходит на ожидание заставки
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });

// Что лежит в репозитории, но самому приложению не нужно. Всё остальное должно быть в списке FILES в sw.js.
const NOT_SITE = [/^sw\.js$/, /^tools\//, /^tests\//, /^src\//, /(^|\/)\./, /\.md$/i, /^LICENSE/i, /^CNAME$/];
const V8 = 'fe1d917'; // версия 8 — последняя без выбора языков
const V7 = '6d5caa1'; // версия 7 — последняя с прежним окном «Ученик»
const V6 = '819af6a'; // версия 6 — последняя без аккаунтов
const V1 = 'ad05e38'; // последний коммит до версии 4 (номера ещё не было) — у учеников на устройствах стоит она

const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const RX_META = /(<meta name="app-build" content=")([^"]*)/, RX_BUILD = /^(const BUILD = ')([^']*)/m, RX_FILES = /^const FILES = \[([\s\S]*?)\];$/m;
const RX_VER = /<meta name="app-version" content="([^"]*)">/;
const FILES = [...((SW.match(RX_FILES) || [])[1] || '').matchAll(/(['"])(.+?)\1/g)].map((m) => m[2]);
const VER = Number((PAGE.match(RX_VER) || [])[1]) || 0;
const git = (...a) => { try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).trimEnd(); } catch (e) { return null; } };
const TYPES = { js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8' };
const V = (n) => `2026-01-0${n}·${String(n).repeat(8)}`;

// Сайт — в памяти, у каждого раздела свой: адрес → содержимое. Приложения лежат в папках, как на github.io.
async function newSite() {
  const files = new Map();
  const T = { files, down: false, slow: 0, noStore: false };
  T.putPage = (app, n) => files.set(app, PAGE.replace(RX_META, (_, a) => a + V(n)));
  T.putSw = (app, n, more = []) => files.set(app + 'sw.js', SW.replace(RX_BUILD, (_, a) => a + V(n)).replace(RX_FILES, () => 'const FILES = ' + JSON.stringify([...FILES, ...more]) + ';'));
  T.putRest = (app) => { for (const f of FILES) if (f !== './' && fs.existsSync(path.join(ROOT, f))) files.set(app + f, fs.readFileSync(path.join(ROOT, f))); };
  T.put = (app, n, more) => { T.putRest(app); T.putPage(app, n); T.putSw(app, n, more); };
  const server = http.createServer(async (req, res) => {
    if (T.slow && req.url.includes('?v=')) await new Promise((r) => setTimeout(r, T.slow)); // задержать то, что качает sw.js
    if (T.down) { req.socket.destroy(); return; }
    const p = decodeURIComponent(req.url.split('?')[0]).replace(/\/index\.html$/, '/');
    if (!files.has(p)) { res.writeHead(404); res.end(); return; }
    // как GitHub Pages: браузеру разрешено держать файл 10 минут
    res.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] || 'text/html; charset=utf-8', 'Cache-Control': T.noStore ? 'no-store' : 'max-age=600' });
    res.end(files.get(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  T.origin = `http://127.0.0.1:${server.address().port}`;
  T.close = () => { server.closeAllConnections(); server.close(); };
  T.put('/', 1);
  return T;
}

const DEVICES = [
  ['iphone15', 393, 852], ['ipadpro11', 834, 1194], ['ipadpro11-land', 1194, 834],
  ['iphone-se', 375, 667], ['small', 360, 640], ['iphone15-land', 852, 393], ['ipadmini', 744, 1133], ['desktop', 1440, 900],
];
const SYNC = process.env.SYNC, CODES = (process.env.CODES || 'ABCD2345,EFGH6789,WXYZ2345').split(','); // коды вымышленные
const SYNC_URL = (PAGE.match(/const CLOUD_URL = '([^']+)'/) || [])[1];
const SYNC_ANY = SYNC_URL.replace(/sync$/, '*'), isList = (u) => /\/accounts$/.test(u); // /v1/sync и /v1/accounts
const ask = async (sync, url, text) => { if (!SYNC) return sync.handle(text, isList(url)); const x = await fetch(isList(url) ? SYNC.replace(/sync$/, 'accounts') : SYNC, { method: 'POST', body: text, headers: { Origin: 'https://example.test', 'Content-Type': 'text/plain' } }); return { status: x.status, json: await x.json() }; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function splashOk(ok, page, L, w, h) {
  const r = await page.evaluate(([w, h]) => {
    const el = document.getElementById('splash');
    if (!el) return { has: false };
    const q = el.getBoundingClientRect();
    const corners = [[1, 1], [w - 2, h - 2], [1, h - 1], [w / 2, h - 1]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); });
    return { has: true, full: q.top <= 0 && q.left <= 0 && q.bottom >= h && q.right >= w, corners: corners.every(Boolean), bg: getComputedStyle(el).backgroundColor };
  }, [w, h]);
  ok(r.has, `${L}: заставка при запуске`);
  if (!r.has) return;
  ok(r.full && r.corners, `${L}: заставка на весь экран, до самого низа`);
  ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(r.bg), `${L}: у заставки сплошной фон`);
  const t = await page.evaluate(() => performance.now());
  ok(t < 9500 && await page.evaluate(() => !window.__app.splashGone()), `${L}: заставка ещё на экране (${Math.round(t)} мс)`);
  await page.waitForFunction(() => window.__app.splashGone(), null, { timeout: 20000 });
  const t2 = await page.evaluate(() => performance.now());
  ok(t2 >= 9990, `${L}: заставка держится 10 секунд (${Math.round(t2)} мс)`);
}

async function layoutOk(ok, page, label, w) {
  await page.evaluate(() => { const s = document.getElementById('sheet'); return s && Promise.all(s.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => {}); }); // окно выехало: на ходу размеры дробные
  const r = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const small = [...document.querySelectorAll('body *')].filter((el) => {
      if (!el.offsetParent || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      if (el.closest('.fr.s, sup, .bx, .k')) return false; // маленькие дроби-коэффициенты, степени, номера вариантов — часть записи
      return parseFloat(getComputedStyle(el).fontSize) < 12;
    }).map((el) => el.className || el.tagName);
    const btns = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.closest('.sheet-out')).filter((b) => { const q = b.getBoundingClientRect(); return q.height < 39.9 || q.width < 39.9; /* пока окно выезжает, 40 измеряется как 39,99994 */ }).map((b) => b.textContent.trim().slice(0, 20) || b.className);
    // варианты ответа: содержимое помещается в кнопку (или кнопка прокручивается — тогда это ошибка вёрстки)
    const over = [...document.querySelectorAll('.opt')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim());
    const inputs = [...document.querySelectorAll('input, textarea')].filter((x) => x.offsetParent && parseFloat(getComputedStyle(x).fontSize) < 16).length;
    return { sw, small, btns, over, inputs };
  });
  ok(r.sw <= w, `${label}: нет прокрутки вбок (${r.sw} ≤ ${w})`);
  ok(r.small.length === 0, `${label}: нет текста мельче 12px ${r.small.slice(0, 3).join(', ')}`);
  ok(r.btns.length === 0, `${label}: кнопки не меньше 40px ${r.btns.slice(0, 4).join(' | ')}`);
  ok(r.over.length === 0, `${label}: варианты ответа помещаются ${r.over.slice(0, 2).join(' | ')}`);
  ok(r.inputs === 0, `${label}: поля ввода не мельче 16px`);
}

// ---------- общее для проверок обновления ----------
const build = (page) => page.evaluate(() => window.__upd.build);
const found = (page) => page.evaluate(() => window.__upd.found);
const same = (page) => page.evaluate(() => window.__same === true);
const caches_ = (page) => page.evaluate(async () => (await caches.keys()).sort());
const check = (page) => page.evaluate(() => window.__upd.check());
const till = (page, key, v) => page.waitForFunction(([k, v]) => window.__upd && window.__upd[k] === v, [key, v], { timeout: 8000 }).then(() => true, () => false);
// «Настройки» → «Дополнительно» → страница: code, move, copies, add
const openSet = async (page, name) => { if (await page.isVisible('#sheet')) await page.click('#sheet [data-act="close"]'); await page.click('#tSet'); if (name) await page.click(`[data-act="setpage"][data-page="${name}"]`); };
const openPaste = async (page) => { await openSet(page, 'move'); await page.click('[data-act="paste"]'); };
const noSplash = (page) => page.waitForFunction(() => window.__app.splashGone() && !document.getElementById('splash'), null, { timeout: 20000 });
const setVis = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, state).catch(() => {}); // страница могла уже уйти на новую версию
// заставку пропускаем касанием, как при втором запуске за день (первый проверяют разделы «заставка» и «вид»)
const openFast = async (T, page) => {
  await page.addInitScript(() => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); localStorage.setItem('neg:splashDay', JSON.stringify(d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()))); });
  await page.goto(T.origin + '/'); await skipSplash(page);
};
const skipSplash = async (page) => { await page.waitForFunction(() => window.__app.splashGone() || document.getElementById('splash').classList.contains('tap'), null, { timeout: 15000 }); if (await page.evaluate(() => !window.__app.splashGone())) await page.mouse.click(100, 100); await page.waitForFunction(() => !document.getElementById('splash')); };
const vis = async (page, state) => { await setVis(page, state); await page.waitForTimeout(1000); };
const saved = (page) => page.evaluate(() => Object.keys(localStorage).sort());
const controlled = async (page) => {
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.__same = true; }); // пропадёт, если страница перезагрузится
};
// новая версия выложена, скачалась, приложение свернули — ждём, что включилась
const update = async (T, page, app, n) => {
  T.put(app, n);
  await check(page);
  if (!await till(page, 'found', V(n))) return false;
  await setVis(page, 'hidden');
  const r = await till(page, 'build', V(n));
  await page.waitForTimeout(300);
  return r;
};

// ---------- разделы ----------
const SECTIONS = [];
const section = (name, fn) => SECTIONS.push({ name, fn });

section('файлы и версия', async (T, browser, ok) => {
  const repo = (git('ls-files', '-co', '--exclude-standard', '-z') || '').split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f)) && !NOT_SITE.some((rx) => rx.test(f)));
  const lost = repo.filter((f) => !FILES.includes(f === 'index.html' ? './' : f));
  const extra = FILES.filter((f) => f !== './' && !repo.includes(f));
  ok(lost.length === 0, 'все файлы сайта есть в списке FILES в sw.js' + (lost.length ? ' — нет: ' + lost.join(', ') : ''));
  ok(extra.length === 0, 'в списке FILES нет лишнего' + (extra.length ? ' — лишние: ' + extra.join(', ') : ''));
  const mark = (PAGE.match(RX_META) || [])[2];
  ok(mark && mark === (SW.match(RX_BUILD) || [])[2], `метка в index.html и sw.js одна и та же (${mark})`);
  // номер версии: целое число, +1 в каждом PR, который меняет приложение
  const verOf = (html) => Number(((html || '').match(RX_VER) || [])[1]) || 0;
  const rawVer = (PAGE.match(RX_VER) || [])[1];
  ok(/^[1-9]\d*$/.test(rawVer || ''), `номер версии — целое число (${rawVer})`);
  const MAIN = process.env.BASE || 'origin/main'; // PR поверх ещё не смерженного PR: BASE=origin/его-ветка
  const base = git('merge-base', MAIN, 'HEAD');
  if (!base) { console.log('  – версия: сравнить с main не с чем (нет ' + MAIN + ')'); return; }
  const bare = (t) => (t || '').replace(RX_META, '$1').replace(RX_BUILD, '$1').replace(/<meta name="app-version"[^>]*>\n?/, '').trimEnd();
  const names = (git('diff', '--name-only', base) || '').split('\n').concat(repo.filter((f) => git('cat-file', '-e', base + ':' + f) === null));
  const changed = names.some((f) => f === 'index.html' || f === 'sw.js'
    ? bare(git('show', base + ':' + f)) !== bare(fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '')
    : f && !NOT_SITE.some((rx) => rx.test(f)));
  const was = verOf(git('show', base + ':index.html')), main = verOf(git('show', MAIN + ':index.html'));
  if (!main) ok(VER === 4, 'в main номера ещё нет: первая версия с номером — четвёртая');
  else if (!changed) ok(VER === was, `приложение не менялось — номер прежний (${was})`);
  else ok(VER === main + 1, `приложение изменилось — номер на 1 больше, чем в main (${main} → ${main + 1})`);
});

for (const [name, w, h] of QUICK ? DEVICES.slice(0, 2) : DEVICES) {
  for (const scheme of ['light', 'dark']) {
    section(`вид ${name} ${scheme}`, async (T, browser, ok) => {
      const url = T.origin + '/';
      const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 1400 });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      const L = `${name} ${scheme}`;
      const shot = async (s, full) => { if (scheme === 'light' || ['iphone15', 'ipadpro11'].includes(name)) await page.screenshot({ path: path.join(WORK, `${name}-${scheme}-${s}.png`), fullPage: !!full }); };
      await page.goto(url);
      await page.waitForTimeout(200);
      await splashOk(ok, page, L, w, h);
      await shot('0splash');
      await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 20000 });
      await layoutOk(ok, page, L + ' старт', w); await shot('0start');
      await page.click('[data-act="nocode"]'); await still(page); await layoutOk(ok, page, L + ' имя', w); await shot('0name');
      await page.fill('#inName', 'Аня');
      await page.click('[data-act="start"]');
      await page.waitForTimeout(100);
      await layoutOk(ok, page, L + ' программа', w); await shot('1prog', true);
      // все темы: открыть, ответить, проверить вид
      const ids = await page.evaluate(() => [...document.querySelectorAll('.trow:not(.off)')].map((b) => b.dataset.topic));
      ok(ids.length === 15, `${L}: доступно 15 тем (${ids.length})`);
      for (const id of (name === 'iphone15' || name === 'small' || name === 'ipadpro11') ? ids : ids.slice(0, 4)) {
        await page.evaluate((s) => window.__app.seed(s), +id * 31 + w);
        await page.click(`.trow[data-topic="${id}"]`);
        await page.waitForTimeout(30);
        await layoutOk(ok, page, `${L} тема ${id}`, w);
        if (scheme === 'light' && (name === 'iphone15' || name === 'small')) await shot('t' + String(id).padStart(2, '0'));
        await page.click('.opt[data-opt="0"]');
        await page.waitForTimeout(30);
        await layoutOk(ok, page, `${L} тема ${id} ответ`, w);
        if (id === '1') await shot('t01-answer');
        await page.click('#abBack');
      }
      // освоение темы: 7 верных подряд
      await page.evaluate(() => { delete window.__app.me().topics[2]; });
      await page.click('.trow[data-topic="2"]');
      await page.waitForTimeout(360); // второе касание того же места раньше 0,35 с приложение пропускает
      for (let i = 0; i < 7; i++) {
        const k = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok));
        await page.click(`.opt[data-opt="${k}"]`);
        if (i < 6) await page.click('#bNext');
      }
      ok(await page.isVisible('.fb.star'), `${L}: после 7 верных подряд — «Тема освоена»`);
      ok(await page.evaluate(() => !!window.__app.me().topics[2].m), `${L}: тема 2 отмечена освоенной`);
      await shot('2mastered');
      await layoutOk(ok, page, L + ' освоено', w);
      await page.click('#abBack');
      // окно ученика
      await page.click('#tMe'); await page.waitForTimeout(50);
      await layoutOk(ok, page, L + ' ученик', w); await shot('4me');
      await openSet(page); await layoutOk(ok, page, L + ' настройки', w); await shot('4set');
      for (const s of ['code', 'move', 'copies', 'add']) { await openSet(page, s); await layoutOk(ok, page, `${L} настройки ${s}`, w); await shot('4set-' + s); }
      await page.click('[data-act="close"]');
      // микс
      await page.click('.tab[data-tab="mix"]');
      await layoutOk(ok, page, L + ' микс', w); await shot('5mix', true);
      await page.click('[data-act="mixn"][data-d="-5"]'); await page.click('[data-act="mixn"][data-d="-5"]'); await page.click('[data-act="mixn"][data-d="-5"]');
      ok(await page.textContent('.stepper output') === '5', `${L}: в миксе 5 заданий`);
      await page.click('[data-act="mixstart"]');
      for (let i = 0; i < 5; i++) {
        await layoutOk(ok, page, `${L} микс ${i + 1}`, w);
        await page.click(`.opt[data-opt="${i % 3}"]`);
        if (i === 0) await shot('6mixrun');
        await page.click('#bNext');
        await page.waitForTimeout(360);
      }
      ok(await page.isVisible('.score'), `${L}: итог микса`);
      await layoutOk(ok, page, L + ' итог микса', w); await shot('7mixres', true);
      ok(errs.length === 0, `${L}: без ошибок JS ${errs.slice(0, 3).join('; ')}`);
      await ctx.close();
    });
  }
}

section('сохранение и код прогресса', async (T, browser, ok) => {
  const url = T.origin + '/';
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(url);
  await page.click('[data-act="nocode"]'); await page.fill('#inName', 'Петя'); await page.click('[data-act="start"]');
  await page.click('.trow[data-topic="1"]');
  for (let i = 0; i < 3; i++) { await page.click('.opt[data-opt="0"]'); await page.click('#bNext'); }
  await page.reload();
  ok(await page.evaluate(() => window.__app.me().topics[1].n === 3), 'после перезагрузки прогресс на месте');
  ok((await page.textContent('.today .stat b')) === '3', '«Сегодня»: 3 задания');
  // отправка: в браузере без navigator.share — окно с текстом
  await page.evaluate(() => { navigator.share = undefined; });
  await page.click('[data-act="share"]');
  const text = await page.inputValue('#outCode');
  ok(/Петя/.test(text) && /NEG1\.[A-Za-z0-9_-]+/.test(text), 'текст для отправки: имя и код');
  ok(text.length < 4096, `текст помещается в сообщение Telegram (${text.length} < 4096)`);
  await page.click('[data-act="close"]');
  // добавить ученика и вставить код Пети — объединение с тем же именем
  await openSet(page, 'add'); await page.fill('#inNew', 'Маша'); await page.click('[data-act="addok"]');
  ok(await page.evaluate(() => window.__app.me().name) === 'Маша', 'добавлен второй ученик');
  await openPaste(page);
  await page.fill('#inCode', 'вот мой код: ' + text.match(/NEG1\.[A-Za-z0-9_-]+/)[0] + ' спасибо');
  await page.click('[data-act="readcode"]');
  ok(await page.isVisible('[data-act="merge"]'), 'код прочитан, предложено объединить с Петей');
  await page.screenshot({ path: path.join(WORK, 'paste.png') });
  await page.click('[data-act="merge"]');
  ok(await page.evaluate(() => window.__app.me().name === 'Петя' && window.__app.me().topics[1].n === 3), 'после объединения — Петя, прогресс не задвоился');
  ok(await page.evaluate(() => Object.keys(window.__app.db().profiles).length === 2), 'на устройстве два ученика');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('neg:bak')).length >= 1), 'перед загрузкой кода сделана копия');
  // испорченный код
  await openPaste(page);
  await page.fill('#inCode', text.match(/NEG1\.[A-Za-z0-9_-]+/)[0].slice(0, -3) + 'AAA');
  await page.click('[data-act="readcode"]');
  ok(await page.isVisible('.sheet .fb.no'), 'испорченный код — понятная ошибка');
  await page.click('[data-act="close"]');
  // незаконченный микс переживает перезагрузку
  await page.click('.tab[data-tab="mix"]'); await page.click('[data-act="mixstart"]');
  await page.click('.opt[data-opt="0"]'); await page.click('#bNext');
  await page.reload();
  ok(await page.isVisible('[data-act="mixgo"]'), 'незаконченный микс можно продолжить после перезагрузки');
  ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

section('старые сохранения', async (T, browser, ok) => {
  await Promise.all(JSON.parse(fs.readFileSync(path.join(__dirname, 'saves.json'), 'utf8')).map(async (s) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block', setup: false });
    // ключ — как APP.key в src/js/30-store.js; поменяли его в приложении — прогресс у людей пропадёт, и проверка это покажет
    await ctx.addInitScript((d) => { if (!localStorage.length) for (const k in d) localStorage.setItem('neg:' + k, JSON.stringify(d[k])); }, s['данные']);
    const page = await ctx.newPage(), bad = [];
    page.on('pageerror', (e) => bad.push(String(e)));
    await page.goto(T.origin + '/');
    await noSplash(page);
    for (const sel of s['нажать'] || []) await page.click(sel);
    for (const [sel, want] of Object.entries(s['видно'])) {
      const got = await page.evaluate((q) => { const el = document.querySelector(q); return el && ('value' in el && el.tagName !== 'BUTTON' && el.tagName !== 'OUTPUT' ? el.value : el.textContent.trim()); }, sel);
      if (got !== want) bad.push(`${sel}: «${got}» вместо «${want}»`);
    }
    // приложение сохранило прогресс заново — ни один счётчик не изменился
    const lost = await page.evaluate((was) => {
      const now = JSON.parse(localStorage.getItem('neg:db')), out = [];
      for (const id in was.profiles) for (const k of ['name', 'created', 'topics', 'days', 'mixes', 'run']) {
        const a = was.profiles[id][k], b = (now.profiles[id] || {})[k];
        const sort = (o) => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
        if (sort(a) !== sort(b)) out.push(id + '.' + k);
      }
      return out;
    }, s['данные'].db);
    if (lost.length) bad.push('изменилось: ' + lost.join(', '));
    ok(bad.length === 0, s['что'] + (bad.length ? ' — ' + bad.join('; ') : ''));
    await ctx.close();
  }));
});

// Обновление само по себе: busy и экран подменяем, страницу удлиняем, чтобы было что прокручивать
section('обновление в фоне', async (T, browser, ok) => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
  await ctx.addInitScript(() => {
    window.__busy = false; window.__screen = { tab: 'первая' }; window.__restored = null;
    const fix = (k, v) => Object.defineProperty(window, k, { get: () => v, set() {} });
    fix('appBusy', () => window.__busy);
    fix('appScreen', { save: () => window.__screen, restore: (s) => { window.__restored = s; } });
    new MutationObserver((_, o) => {
      if (!document.body) return;
      window.__early = window.appUpdated; // каким был признак, пока на экране ещё ничего нет
      document.body.style.minHeight = '4000px'; o.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  const open = async (addr) => { const page = await ctx.newPage(); await page.goto(T.origin + addr); await controlled(page); return page; };
  const updated = async (page, v) => eq(await page.evaluate(() => [window.__early, window.appUpdated]), [v, v]); // и до первого экрана, и потом

  T.put('/one/', 1);
  let page = await open('/one/?class=7#part');
  ok(eq([await page.evaluate(() => window.__upd.on), await found(page), await caches_(page)], [true, '', ['app:/one/:' + V(1)]]), 'первый запуск — копия на устройстве, имя из адреса приложения');
  ok(await updated(page, false), 'обычный запуск — appUpdated: false');
  await vis(page, 'hidden'); await vis(page, 'visible');
  ok(await same(page), 'та же версия — свернули и вернулись, ничего не происходит');
  await noSplash(page);
  await page.evaluate(() => { window.scrollTo(0, 777); window.__screen = { tab: 'третья' }; });
  await page.waitForTimeout(300);
  const keys = await saved(page), before = await page.screenshot();
  T.put('/one/', 2);
  await check(page);
  ok(await till(page, 'found', V(2)), 'новая версия скачалась');
  await page.waitForTimeout(500);
  ok(await same(page) && await build(page) === V(1) && before.equals(await page.screenshot()), 'на экране ничего не изменилось, перезагрузки нет');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(2)), 'свернули — включилась новая версия');
  ok(await page.evaluate(() => Math.round(window.scrollY)) === 777, 'прокрутка на месте');
  ok(eq(await page.evaluate(() => window.__restored), { tab: 'третья' }), 'свой экран вернулся (appScreen)');
  ok(await updated(page, true), 'appUpdated: true, и готов до первого экрана');
  const kept = await saved(page);
  ok(keys.every((k) => kept.includes(k)), 'сохранения на месте');
  ok(page.url() === T.origin + '/one/?class=7#part', 'адрес прежний, без служебной метки');
  ok(eq(await caches_(page), ['app:/one/:' + V(2)]), 'прежняя копия удалена');
  await page.reload();
  ok(await updated(page, false), 'страницу перезагрузили — appUpdated снова false');

  await page.evaluate(() => {
    window.__same = true;
    const t = document.createElement('textarea'); t.id = '__field'; document.body.prepend(t); t.focus();
  });
  T.put('/one/', 3);
  await check(page); await till(page, 'found', V(3));
  await vis(page, 'hidden');
  ok(await same(page), 'курсор в поле ввода — не обновляется, даже если свернули');
  await vis(page, 'visible');
  await page.evaluate(() => { document.activeElement.blur(); window.__busy = true; });
  await vis(page, 'hidden');
  ok(await same(page), 'appBusy вернула true — не обновляется');
  await vis(page, 'visible');
  await page.evaluate(() => { window.__busy = false; });
  await page.waitForTimeout(300);
  ok(await same(page), 'освободился, но приложение на экране — не перезагружается');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(3)), 'свернули свободным — обновилось');

  T.put('/one/', 4);
  await check(page); await till(page, 'found', V(4));
  await page.close(); page = await open('/one/');
  ok(await till(page, 'build', V(4)), 'закрыли и открыли заново — сразу новая версия');
  ok(await updated(page, false), 'и это обычный запуск — appUpdated: false');

  // только целиком и одной версии
  T.putSw('/one/', 5); // sw.js уже новый, а страницу сервер отдаёт прежнюю
  await check(page); await page.waitForTimeout(1000);
  ok(eq([await found(page), await caches_(page)], ['', ['app:/one/:' + V(4)]]), 'метки не совпали — работает прежняя версия');
  T.put('/one/', 5, ['img/проба 1.txt']); // файл из списка не скачивается
  await check(page); await page.waitForTimeout(1000);
  ok(eq([await found(page), await caches_(page)], ['', ['app:/one/:' + V(4)]]), 'один файл не скачался — работает прежняя версия');
  T.files.set('/one/img/проба 1.txt', 'картинка');
  await check(page);
  ok(await till(page, 'found', V(5)), 'всё на месте — новая версия принята');
  await vis(page, 'hidden');
  ok(await till(page, 'build', V(5)), 'и включилась');

  // два приложения на одном адресе
  T.put('/one-2/', 1); T.put('/', 1); // похожее имя и приложение в корне
  const two = await open('/one-2/'), root = await open('/');
  await page.evaluate(() => Promise.all([caches.open('чужая копия'), caches.open('frc-v1')]));
  const others = ['app:/:' + V(1), 'app:/one-2/:' + V(1), 'frc-v1', 'чужая копия'];
  T.put('/one/', 6);
  await check(page); await till(page, 'found', V(6)); await vis(page, 'hidden');
  ok(await till(page, 'build', V(6)), 'первое обновилось');
  ok(eq(await caches_(page), [...others, 'app:/one/:' + V(6)].sort()), 'чужие копии целы');
  T.put('/', 2);
  await check(root); await till(root, 'found', V(2)); await vis(root, 'hidden'); await till(root, 'build', V(2));
  ok(eq(await caches_(page), ['app:/:' + V(2), 'app:/one-2/:' + V(1), 'app:/one/:' + V(6), 'frc-v1', 'чужая копия'].sort()), 'приложение в корне тоже чужого не трогает');
  ok(await same(two) && await build(two) === V(1), 'второе не заметило');

  // без интернета
  T.put('/one-2/', 2, ['img/проба 1.txt']); T.files.set('/one-2/img/проба 1.txt', 'картинка');
  await check(two); await till(two, 'found', V(2));
  for (const p of [page, two, root]) await p.close();
  T.down = true; await ctx.setOffline(true);
  const errs = [];
  for (const [addr, n] of [['/one/', 6], ['/one/index.html', 6], ['/one-2/?class=7', 2], ['/', 2]]) {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('requestfailed', (r) => { if (r.url().startsWith(T.origin) && !/\/sw\.js$/.test(r.url())) errs.push(r.url()); });
    const opened = await p.goto(T.origin + addr).then(() => true, () => false);
    ok(opened && await till(p, 'build', V(n)), `без интернета: ${addr} открывается`);
    if (addr.startsWith('/one-2/') && opened) ok(await p.evaluate(() => fetch('img/проба 1.txt').then((r) => r.text(), () => '')) === 'картинка', 'файл из папки — тоже с устройства');
    if (opened) await check(p);
    await p.close();
  }
  ok(errs.length === 0, 'без интернета — без ошибок ' + errs.join('; '));
  await ctx.close();
});

// Обновление в самом приложении: каждый экран возвращается, заставки нет
section('обновление: свой экран', async (T, browser, ok) => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { // мелькала ли заставка
    window.__splashSeen = false;
    const look = () => { const el = document.getElementById('splash'); if (el && getComputedStyle(el).display !== 'none') window.__splashSeen = true; if (performance.now() < 3000) requestAnimationFrame(look); };
    look();
  });
  const text = () => page.evaluate(() => document.getElementById('app').innerHTML);
  let n = 1;
  const next = async (what, more) => { // экран до и после обновления одинаковый
    const before = await text(), y = await page.evaluate(() => Math.round(window.scrollY));
    const done = await update(T, page, '/', ++n);
    ok(done, `${what}: обновилось`);
    ok(await text() === before, `${what}: экран тот же`);
    ok(await page.evaluate(() => Math.round(window.scrollY)) === y, `${what}: прокрутка та же (${y})`);
    ok(await page.evaluate(() => !window.__splashSeen && window.__app.splashGone() && !document.getElementById('splash')), `${what}: без заставки`);
    ok(await page.evaluate(() => document.getElementById('toast').hidden && !document.getElementById('updbar')), `${what}: без сообщений`);
    if (more) await more();
    await page.evaluate(() => { window.__same = true; });
  };
  await page.goto(T.origin + '/');
  await controlled(page);
  T.put('/', ++n);
  await check(page); await till(page, 'found', V(n)); await vis(page, 'hidden');
  ok(await same(page) && await page.evaluate(() => window.__app.busy()), 'идёт заставка — не обновляется');
  await vis(page, 'visible'); await noSplash(page);
  await setVis(page, 'hidden');
  ok(await till(page, 'build', V(n)), 'заставка кончилась, свернули — обновилось');
  ok(await page.isVisible('#inLogin'), 'первый экран на месте'); await page.click('[data-act="nocode"]');
  await page.fill('#inName', 'Оля');
  await page.click('[data-act="start"]');
  await page.evaluate(() => window.scrollTo(0, 500));
  await next('программа');
  await page.click('.trow[data-topic="5"]');
  await next('задание без ответа', async () => {
    const k = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok));
    await page.click(`.opt[data-opt="${k}"]`);
    ok(await page.evaluate(() => window.__app.me().topics[5].ok === 1), 'на то же задание можно ответить');
  });
  await next('задание с ответом', async () => {
    await page.click('#bNext');
    ok(await page.evaluate(() => !window.__app.ui.answered && window.__app.me().topics[5].n === 1), '«Дальше» работает, ответ не засчитан дважды');
  });
  await page.click('#abBack');
  for (const [id, what] of [[7, 'выбор примера'], [14, 'подстановка'], [15, 'текстовая задача']]) { // у них другой вид задания
    await page.click(`.trow[data-topic="${id}"]`);
    await next(what);
    await page.click('#abBack');
  }
  await page.click('.tab[data-tab="mix"]');
  await page.click('[data-mk="w"]');
  await page.click('[data-ml="2"]');
  await next('настройка микса');
  for (let i = 0; i < 3; i++) await page.click('[data-act="mixn"][data-d="-5"]');
  await page.click('[data-act="mixstart"]');
  for (let i = 0; i < 2; i++) { await page.click('.opt[data-opt="0"]'); await page.click('#bNext'); }
  await next('середина микса');
  for (let i = 2; i < 5; i++) { await page.click('.opt[data-opt="1"]'); if (i < 4) await page.click('#bNext'); }
  await still(page); // «Дальше» подъезжает плавно — запоминаем прокрутку, когда она остановилась
  await next('последний ответ микса');
  await page.click('#bNext');
  await next('итог микса', async () => { ok(await page.isVisible('.score') && await page.evaluate(() => window.__app.me().mixes.length === 1), 'микс записан один раз'); });
  await page.click('[data-act="back"]');
  // окна
  await openSet(page);
  ok(new RegExp('Версия ' + VER + '(?![\\d·.-])').test(await page.textContent('#sheet')), `человек видит «Версия ${VER}»`);
  await page.click('[data-act="upd"]');
  await page.waitForFunction(() => !document.getElementById('toast').hidden);
  ok(await page.textContent('#toast') === 'Это последняя версия', '«проверить обновление»: последняя версия');
  await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 6000 });
  await next('настройки', async () => { ok(await page.isVisible('#sheet [data-act="upd"]'), '«Настройки» открыты снова'); });
  await openSet(page, 'copies'); await next('страница настроек', async () => { ok(await page.isVisible('#sheet [data-act="restore"], #sheet [data-act="setback"]') && /Вернуть копию/.test(await page.textContent('#sheet h2')), 'та же страница «Настроек» открыта снова'); });
  await page.click('[data-act="close"]'); await page.click('#tMe'); await next('окно «Ученик»', async () => { ok(await page.isVisible('#sheet [data-act="rename"]'), 'окно «Ученик» открыто снова'); });
  await openPaste(page);
  await page.waitForTimeout(100);
  await page.fill('#inCode', 'NEG1.начал');
  await page.evaluate(() => document.activeElement.blur());
  T.put('/', ++n);
  await check(page); await till(page, 'found', V(n)); await vis(page, 'hidden');
  ok(await same(page) && await page.inputValue('#inCode') === 'NEG1.начал', 'открыто окно с полем — не обновляется, введённое на месте');
  await vis(page, 'visible');
  await page.click('[data-act="close"]');
  await setVis(page, 'hidden'); ok(await till(page, 'build', V(n)), 'окно закрыли, свернули — обновилось');
  // экран, которого новая версия не знает
  const r = await page.evaluate(() => {
    const out = [];
    for (const s of [null, 5, {}, { who: window.__app.db().cur, tab: 'нет', view: 'нет', task: {}, recent: 5, mixRes: {} }, { who: window.__app.db().cur, view: 'topic', topic: 999 }, { who: window.__app.db().cur, view: 'mixrun' }, { who: window.__app.db().cur, view: 'mixres', mixRes: { n: 5 } }, { who: 'другой', view: 'topic', topic: 1 }]) {
      try { window.appScreen.restore(s); out.push(window.__app.ui.view); } catch (e) { out.push(String(e)); }
    }
    return out;
  });
  ok(r.every((x) => x === null), 'незнакомый экран пропускается ' + r.join(', '));
  // задание, составленное версией 5 (таких новая уже не даёт), открывается как было, с ответом и без
  const old = await page.evaluate(() => {
    const opts = [['−4', true], ['8', false], ['4', false], ['−8', false], ['5', false], ['−3', false]].map(([h, ok]) => ({ h, ok }));
    const lift = { topic: 15, q: '', x: '', story: 'A lift is on floor 2. It goes down 6 floors. Which floor is it on now?', opts, chk: { t: 'word' }, key: 'lift' };
    const chain = { topic: 5, q: 'Work out', x: '18 + 10 − 17 + 10', opts: [['21', true], ['1', false], ['55', false], ['−55', false], ['−21', false], ['19', false]].map(([h, ok]) => ({ h, ok })), chk: { t: 'num' }, key: 'chain' };
    return [[lift, null], [chain, { i: 0, ok: true, st: 1 }]].map(([task, answered]) => {
      window.appScreen.restore({ who: window.__app.db().cur, tab: 'prog', view: 'topic', topic: task.topic, task, answered, ago: 0, recent: [], mixRes: null, me: false });
      return document.querySelector('.qcard').textContent.includes(task.story || task.x) && document.querySelectorAll('.opt').length === 6 && !!document.querySelector('.opt.right') === !!answered;
    });
  });
  ok(old.every(Boolean), 'задания прежней версии открываются ' + old.join(', '));
  ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

// У учеников стоит версия без номера, с прежним самообновлением — она должна перейти на новую и ничего не потерять
section('обновление с прежней версии', async (T, browser, ok) => {
  const oldPage = git('show', V1 + ':index.html'), oldSw = git('show', V1 + ':sw.js');
  if (!oldPage || !oldSw) { ok(false, 'в истории нет коммита с прежней версией (' + V1 + '): нужна полная история, git fetch --unshallow'); return; }
  T.files.set('/', oldPage); T.files.set('/sw.js', oldSw);
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, 'saves.json'), 'utf8'))[0]['данные'].db;
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, setup: false });
  await ctx.addInitScript((d) => { if (!localStorage.getItem('neg:db')) localStorage.setItem('neg:db', JSON.stringify(d)); }, db);
  let page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(T.origin + '/');
  await page.evaluate(() => navigator.serviceWorker.register('sw.js')); // прежняя версия включала его сама только на https
  await controlled(page);
  await page.waitForFunction(() => caches.has('neg-v1'));
  await page.reload(); await page.waitForTimeout(300);
  T.put('/', 2);
  await page.evaluate(() => window.__app.check()).catch(() => {});
  ok(await till(page, 'build', V(2)), 'прежняя версия перешла на новую сама');
  await controlled(page);
  for (let i = 0; i < 40 && (await caches_(page)).includes('neg-v1'); i++) await page.waitForTimeout(500); // браузер даёт прежнему sw.js доработать
  ok(eq(await caches_(page), ['app:/:' + V(2)]), 'копия прежней версии убрана, новая на месте: ' + (await caches_(page)).join(', '));
  ok(!/[?&]v=/.test(page.url()), 'адрес чистый');
  ok(await page.evaluate((was) => { const now = window.__app.db().profiles; return Object.keys(was).every((id) => now[id] && JSON.stringify(now[id].topics) === JSON.stringify(was[id].topics) && JSON.stringify(now[id].run) === JSON.stringify(was[id].run)); }, db.profiles), 'прогресс обоих учеников и незаконченный микс на месте');
  await noSplash(page);
  ok(await update(T, page, '/', 3), 'дальше обновляется уже в фоне');
  await page.close();
  T.down = true; await ctx.setOffline(true);
  page = await ctx.newPage();
  await page.goto(T.origin + '/');
  ok(await build(page) === V(3) && await page.evaluate(() => window.__app.me().name === 'Аня'), 'без интернета открывается, ученик на месте');
  ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

// Облако: два устройства одного ученика. Сервер — упрощённый (tests/fake-sync.js); настоящий — SYNC=адрес CODES=код1,код2,…
section('облако', async (T, browser, ok) => {
  const [CODE, CODE2, WRONG] = CODES, sync = SYNC ? null : fakeSync([CODE, CODE2]);
  let net = true, hang = false;
  const sent = [];
  const device = async (w, h, opt) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: w, height: h }, serviceWorkers: 'block' }, opt));
    await ctx.route(SYNC_ANY, async (route) => {
      if (!net) { await route.abort(); return; }
      if (hang) { hang = false; return; } // запрос завис: ответа не будет
      const text = route.request().postData(); sent.push(text);
      const r = await ask(sync, route.request().url(), text);
      await route.fulfill({ status: r.status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(r.json) }).catch(() => {}); // страница могла закрыться
    });
    const page = await ctx.newPage();
    page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.goto(T.origin + '/'); await noSplash(page);
    return page;
  };
  const start = async (page, name) => { await page.click('[data-act="nocode"]'); await page.fill('#inName', name); await page.click('[data-act="start"]'); };
  const solve = async (page, topic, k) => {
    await page.click(`.trow[data-topic="${topic}"]`); await page.waitForTimeout(360); // защита от второго касания
    for (let i = 0; i < k; i++) { const j = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok)); await page.click(`.opt[data-opt="${j}"]`); if (i < k - 1) { await page.click('#bNext'); await page.waitForTimeout(360); } }
    await page.click('#abBack');
  };
  const n = (page) => page.evaluate(() => { const p = window.__app.me(); return Object.values(p.topics).reduce((a, r) => a + r.n, 0); });
  const connect = async (page, code, acc = 3) => { // acc — какой аккаунт выбрать; без него проверки ниже — про «Самостоятельно», как до версии 7
    if (!await page.isVisible('#sheet')) await page.click('#tMe');
    if (!await page.isVisible('#inCloud')) { await openSet(page, 'code'); await page.click('[data-act="codeother"]'); }
    await page.fill('#inCloud', code); await page.press('#inCloud', 'Enter');
    const idle = () => page.waitForFunction(() => !window.__app.ui.linking, null, { timeout: 25000 });
    await idle();
    if (!await page.isVisible('.accs')) return;
    await page.click(`[data-acc="${acc}"]`); await idle();
    if (await page.isVisible('[data-act="accgo"]')) { await page.click('[data-act="accgo"]'); await idle(); }
    if (await page.isVisible('#sheet .accs')) return; // отказ — на том же экране
    if (await page.isVisible('#sheet')) await close(page); // «есть ещё прогресс» — не сейчас
    await page.click('#tMe');
  };
  const err = (page) => page.textContent('#cloud .fb.no').catch(() => '');
  const close = (page) => page.click('[data-act="close"]');
  const saved = (page) => page.waitForFunction(() => { const c = window.__app.me().cloud; return c && !c.dirty && !c.err; }, null, { timeout: 15000 }).then(() => true, () => false);

  const cards = (page) => page.evaluate(() => [...document.querySelectorAll('#sheet .card h3')].map((x) => x.textContent.trim()));

  const [a, b] = await Promise.all([device(393, 852, { hasTouch: true }), device(834, 1194, { colorScheme: 'dark' })]);
  const shot = async (page, name) => { await page.evaluate(() => { const c = document.getElementById('cloud'); if (c) c.scrollIntoView({ block: 'center' }); }); await layoutOk(ok, page, 'облако ' + name, page.viewportSize().width); await page.screenshot({ path: path.join(WORK, `cloud-${name}.png`) }); };
  await start(a, 'Аня'); await solve(a, 1, 3);
  ok(sent.length === 0, 'без личного кода на сервер ничего не уходит');
  await a.click('#tMe'); await shot(a, 'нет');
  ok(eq(await cards(a), ['Личный код']) && await a.locator('#sheet [data-act="share"]').count() === 0, 'без кода в окне только имя, числа и «Личный код»');
  await connect(a, 'ABC'); ok(/8 букв и цифр/.test(await err(a)), 'короткий код — понятная ошибка');
  ok(await a.evaluate(() => window.__app.busy()), 'код набран — обновление ждёт');
  await connect(a, WRONG); ok(/Такого личного кода нет/.test(await err(a)), 'неизвестный код — понятная ошибка');
  ok(await a.inputValue('#inCloud') === WRONG, 'введённое на месте'); await shot(a, 'ошибка');
  net = false; await connect(a, CODE); ok(/Нет связи/.test(await err(a)) && await a.evaluate(() => !window.__app.me().cloud), 'нет связи — код не сохранён'); net = true;
  hang = true;
  await connect(a, ' ' + CODE.toLowerCase().replace(/(.{4})/, '$1-') + ' ');
  ok(await a.evaluate((c) => window.__app.me().cloud && window.__app.me().cloud.code === c, CODE) && await n(a) === 3, 'код принят со второй попытки (первый запрос завис), прогресс на месте');
  await shot(a, 'подключено');
  ok(eq(await cards(a), ['Аккаунт']) && await a.textContent('#cloudLine') === 'Сохранено в облаке', 'подключён: имя, числа, аккаунты и строка «Сохранено в облаке»');
  await openSet(a, 'code'); ok(await a.locator('#myCode').count() === 0, 'код сразу не виден'); await a.click('[data-act="codeshow"]'); await a.screenshot({ path: path.join(WORK, 'cloud-код.png') });
  ok((await a.textContent('#myCode')).replace('-', '') === CODE, 'код можно посмотреть');
  await close(a);

  await start(b, 'Аня'); await solve(b, 2, 2); await connect(b, CODE); await shot(b, 'ipad'); await close(b);
  ok(await b.evaluate(() => window.__app.me().topics[1].n === 3), 'на втором устройстве виден прогресс с первого');
  await solve(b, 1, 4);
  ok(await b.evaluate(() => !!window.__app.me().topics[1].m), 'серия продолжилась: 3 + 4 = тема освоена');
  await setVis(b, 'hidden'); ok(await saved(b), 'свернули — прогресс отправлен'); await setVis(b, 'visible');
  await setVis(a, 'hidden'); await setVis(a, 'visible');
  await a.waitForFunction(() => /освоено/.test(document.querySelector('.trow[data-topic="1"]').textContent), null, { timeout: 8000 }).catch(() => {});
  ok(/освоено7 из 7/.test(await a.textContent('.trow[data-topic="1"] .pr')), 'вернулись на первое — экран показывает освоенную тему');
  // без связи
  net = false;
  await solve(a, 3, 2); let was = await n(a);
  await a.click('#tMe');
  await a.waitForFunction(() => !!window.__app.me().cloud.err);
  ok(await n(a) === was && await a.textContent('#cloudLine') === 'Сохранится, когда будет интернет', 'без связи прогресс на устройстве, об этом сказано'); await shot(a, 'без-связи');
  await a.reload(); await noSplash(a); ok(await n(a) === was, 'перезагрузка без связи — прогресс на месте');
  net = true; await a.evaluate(() => window.dispatchEvent(new Event('online')));
  ok(await saved(a), 'связь появилась — отправилось само');
  await b.click('#tMe'); await saved(b);
  await b.waitForFunction((k) => Object.values(window.__app.me().topics).reduce((s, r) => s + r.n, 0) === k, was, { timeout: 8000 }).catch(() => {});
  ok(await n(b) === was, `итог на устройствах один: ${was} (${await n(b)})`); await close(b);
  // задание под пальцами не меняется, когда приходит ответ
  await a.click('.trow[data-topic="4"]');
  const q = await a.evaluate(() => document.getElementById('app').innerHTML);
  await a.evaluate(() => window.dispatchEvent(new Event('online'))); await a.waitForTimeout(700);
  ok(await a.evaluate(() => document.getElementById('app').innerHTML) === q, 'ответ сервера не трогает открытое задание'); await a.click('#abBack');
  // микс: разделы и уровни доходят до другого устройства
  await a.click('.tab[data-tab="mix"]'); await a.click('[data-mk="a"]'); await a.click('[data-mk="w"]'); await a.click('[data-ml="1"]');
  await a.click('[data-act="mixstart"]'); await a.click('.opt[data-opt="0"]'); await a.click('#bNext'); await a.click('#abBack'); await a.click('[data-act="mixdrop"]');
  await a.click('[data-act="back"]'); await a.click('.tab[data-tab="prog"]'); was++;
  await saved(a); await setVis(b, 'hidden'); await setVis(b, 'visible');
  await b.waitForFunction(() => window.__app.me().mixes.length === 1, null, { timeout: 8000 }).catch(() => {});
  ok(eq(await b.evaluate(() => window.__app.me().mixes.map((x) => [x.n, x.k, x.lv])), [[1, ['m', 'o'], [2, 3, 4]]]), 'микс виден на втором устройстве: разделы и уровни те же');
  // NEG1 как раньше
  await a.evaluate(() => { navigator.share = undefined; }); await a.click('[data-act="share"]');
  const text = await a.inputValue('#outCode'); await close(a);
  ok(/NEG1\./.test(text) && !text.includes(CODE), 'отчёт с кодом NEG1 на месте, личного кода в нём нет');
  await openPaste(b); await b.fill('#inCode', text); await b.click('[data-act="readcode"]'); await b.click('[data-act="merge"]');
  ok(await saved(b) && await n(b) === was, 'вставили код NEG1 в подключённый профиль — не удвоилось');
  // второй ученик на том же устройстве
  await openSet(a, 'add'); await a.fill('#inNew', 'Ваня'); await a.click('[data-act="addok"]');
  await connect(a, CODE); ok(/«Самостоятельно» этого кода уже открыт.*«Аня»/.test(await a.textContent('#sheet .fb.no')), 'тот же код и тот же аккаунт второму ученику нельзя'); await close(a);
  await connect(a, CODE2); ok(await n(a) === 0 && await a.evaluate(() => !!window.__app.me().cloud), 'у второго свой код и свой прогресс'); await close(a);
  await solve(a, 5, 1); await a.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await saved(a);
  // копия: вернули — новые ответы считаются
  await a.click('#tMe'); await a.click('#sheet [data-act="switch"]');
  await openSet(a, 'copies'); await a.click('#sheet [data-act="restore"]');
  await a.waitForTimeout(500); ok(await saved(a), 'копию вернули — профиль подключён');
  if (await a.evaluate(() => window.__app.me().name) !== 'Аня') { await a.click('#tMe'); await a.click('#sheet [data-act="switch"]'); await saved(a); }
  ok(await n(a) === was, `после возврата копии прогресс из облака вернулся (${await n(a)})`);
  await solve(a, 6, 2); await setVis(a, 'hidden'); await saved(a); await setVis(a, 'visible');
  await setVis(b, 'hidden'); await setVis(b, 'visible'); await b.waitForTimeout(700);
  ok(await n(a) === was + 2 && await n(b) === was + 2, `новые ответы после копии дошли (${await n(a)}, ${await n(b)})`);
  // отключение
  await openSet(a, 'code'); await a.click('[data-act="codeoffask"]'); ok((await a.textContent('#sheet')).replace('-', '').includes(CODE), 'перед отключением показан код, чтобы не потерять'); await a.click('[data-act="codeoff"]');
  ok(await a.evaluate(() => !window.__app.me().cloud) && await n(a) === was + 2, 'отключили — прогресс остался'); await close(a);
  const k = sent.length; await solve(a, 7, 1); await setVis(a, 'hidden'); await a.waitForTimeout(300); await setVis(a, 'visible');
  ok(!sent.slice(k).some((t) => t.includes(CODE)), 'после отключения ничего не уходит');
  await connect(a, CODE); ok(await n(a) === was + 3, `подключили снова — не удвоилось (${await n(a)})`);
  ok(!sent.some((t) => /Аня|Ваня/.test(t)), 'имена на сервер не уходят');
  ok(a.errs.concat(b.errs).length === 0, 'без ошибок JS ' + a.errs.concat(b.errs).join('; '));
  await a.context().close(); await b.context().close();
});

for (const [w, h] of [[360, 640], [852, 393]]) {
  section(`облако: вид ${w}×${h}`, async (T, browser, ok) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
    const S = JSON.parse(fs.readFileSync(path.join(__dirname, 'saves.json'), 'utf8')).pop()['данные'].db;
    await ctx.addInitScript((d) => localStorage.setItem('neg:db', JSON.stringify(d)), S);
    const page = await ctx.newPage();
    await page.goto(T.origin + '/'); await noSplash(page);
    for (const s of ['codeshow', 'codeother', 'codeoffask']) {
      await openSet(page, 'code'); await page.click(`[data-act="${s}"]`); await page.waitForTimeout(100);
      await layoutOk(ok, page, `облако ${w}×${h} ${s}`, w);
      await page.screenshot({ path: path.join(WORK, `cloud-${w}-${s}.png`) });
    }
    await ctx.close();
  });
}

// Аккаунты: три на один код. Всё — на подставном сервере; прежний сервер — sync.old
const accPage = async (T, browser, sync, opt, st = {}) => {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' }, opt));
  await ctx.route(SYNC_ANY, async (route) => {
    const url = route.request().url(), text = route.request().postData(); (st.sent = st.sent || []).push([isList(url), text]);
    if (st.net === false) { await route.abort(); return; }
    const r = await ask(sync, url, text);
    if (st.slow) await new Promise((f) => setTimeout(f, st.slow));
    await route.fulfill({ status: r.status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(r.json) }).catch(() => {});
  });
  const page = await ctx.newPage(); page.st = st;
  page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e))); page.on('dialog', (d) => d.accept());
  await page.goto(T.origin + '/'); await noSplash(page);
  page.start = async (name) => { if (await page.isVisible('[data-act="nocode"]')) await page.click('[data-act="nocode"]'); await page.fill('#inName', name); await page.click('[data-act="start"]'); };
  page.solve = async (topic, k) => {
    await page.click(`.trow[data-topic="${topic}"]`); await page.waitForTimeout(360);
    for (let i = 0; i < k; i++) { const j = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok)); await page.click(`.opt[data-opt="${j}"]`); if (i < k - 1) { await page.click('#bNext'); await page.waitForTimeout(360); } }
    await page.click('#abBack');
  };
  page.idle = () => page.waitForFunction(() => !window.__app.ui.linking, null, { timeout: 40000 });
  page.code = async (c) => { if (!await page.isVisible('#inCloud')) { if (await page.isVisible('#sheet')) await page.click('#sheet [data-act="close"]'); await page.click('#tMe'); if (await page.isVisible('[data-act="cloudin"]')) await page.click('[data-act="cloudin"]'); /* версии до 8-й */ } await page.fill('#inCloud', c); await page.press('#inCloud', 'Enter'); await page.idle(); };
  page.pick = async (a) => { await page.click(`[data-acc="${a}"]`); await page.idle(); };
  // касание строки аккаунта в окне «Ученик»
  page.sw = async (a) => { if (!await page.isVisible('#sheet')) await page.click('#tMe'); await page.click(`[data-act="meacc"][data-acc="${a}"]`); await page.waitForFunction(() => !window.__app.waiting(), null, { timeout: 40000 }); };
  page.rows = () => page.evaluate(() => [...document.querySelectorAll('[data-act="meacc"]')].map((b) => [...b.children].map((x) => x.textContent).join(': ')).join(' | '));
  page.act = async (a) => { await page.click(`#sheet [data-act="${a}"]`); await page.idle(); };
  page.list = () => page.evaluate(() => Object.values(window.__app.db().profiles).map((p) => p.name + (p.cloud ? p.cloud.acc : '-') + ':' + Object.values(p.topics).reduce((s, r) => s + r.n, 0)).sort().join(' '));
  page.who = () => page.evaluate(() => { const w = document.querySelector('.today .who'); return w ? w.textContent : ''; });
  page.saved = () => page.waitForFunction(() => Object.values(window.__app.db().profiles).every((p) => !p.cloud || (!p.cloud.dirty && !p.cloud.err)), null, { timeout: 15000 }).then(() => true, () => false);
  return page;
};
const accSrv = (codes) => (SYNC ? null : fakeSync(codes || CODES.slice(0, 2)));

section('v8: окно «Ученик»', async (T, browser, ok) => {
  const [CODE] = CODES, sync = accSrv(), a = await accPage(T, browser, sync);
  const list = (n) => (page) => page.waitForFunction((k) => document.querySelectorAll('[data-act="meacc"]').length === k && !/…/.test(document.querySelector('#cloud .plist').textContent), n, { timeout: 8000 }).catch(() => {});
  await a.start('Аня'); await a.solve(1, 3);
  ok(await a.who() === '' && /Аня · /.test(await a.textContent('.today .small')), 'без облака главный экран прежний');
  await a.click('#tMe'); ok(await a.isVisible('#inCloud') && await a.locator('#others').count() === 0 && await a.locator('[data-act="meacc"]').count() === 0, 'без кода: поле для кода, других учеников нет — блока нет');
  await a.code(CODE);
  ok(await a.locator('.accs .acc').count() === 3 && (await a.locator('.accs').textContent()).split('Пока пусто').length === 4 && a.st.sent.every(([l]) => l), 'после кода — три аккаунта, все пусты; прогресс ещё не ушёл');
  await a.act('close'); ok(await a.list() === 'Аня-:3', 'закрыли окно посреди выбора — ничего не изменилось');
  await a.code(CODE); await a.pick(1); ok(/добавится в аккаунт «На уроке»/.test(await a.textContent('#sheet')), 'в профиле есть прогресс — сказано, что с ним станет');
  a.st.net = false; await a.act('accgo'); ok(/Нет связи/.test(await a.textContent('#sheet .fb.no')) && await a.list() === 'Аня-:3', 'связь оборвалась — понятный текст, профиль прежний'); a.st.net = true;
  await a.act('accgo'); ok(await a.who() === 'АняНа уроке' && await a.list() === 'Аня1:3', 'подключили');
  // три строки
  await a.click('#tMe'); await list(3)(a); await a.saved();
  ok(await a.rows() === 'На уроке: сейчас | Домашка: пока пусто | Самостоятельно: пока пусто', 'три аккаунта: текущий и пустые: ' + await a.rows());
  await a.sw(1); ok(await a.isVisible('#sheet') && await a.list() === 'Аня1:3', 'касание текущего ничего не делает');
  // без связи новый аккаунт не открыть, прежний на месте
  a.st.net = false; await a.sw(2); ok(/Нет связи/.test(await a.textContent('#cloud .fb.no')) && await a.list() === 'Аня1:3' && await a.evaluate(() => !window.__app.waiting()), 'нет связи — понятный текст, ничего не изменилось'); a.st.net = true;
  const k = a.st.sent.length; await a.sw(2); ok(await a.list() === 'Аня1:3 Аня2:0' && await a.who() === 'АняДомашка' && await a.isHidden('#sheet'), '«Домашка» открылась сразу: отдельный профиль, то же имя, прогресс не перенёсся');
  ok(a.st.sent.slice(k).every(([, x]) => !x.includes('"base"') || JSON.parse(x).acc !== 2), 'прогресс «На уроке» в «Домашку» не уходил');
  await a.solve(2, 2);
  a.st.net = false; await a.sw(1); ok(await a.who() === 'АняНа уроке', 'без связи открытый раньше аккаунт переключается'); await a.click('#tMe'); await list(3)(a);
  ok(/Домашка: 2 задания/.test(await a.rows()), 'у другого аккаунта — число заданий'); a.st.net = true; await a.act('close'); await a.evaluate(() => window.dispatchEvent(new Event('online')));
  // имя — у всех аккаунтов кода
  await a.click('#tMe'); await a.act('rename'); ok(await a.evaluate(() => window.__app.busy() && document.activeElement.id === 'inRen'), 'меняют имя — обновление ждёт');
  await a.fill('#inRen', 'Анна'); await a.press('#inRen', 'Enter'); ok(await a.list() === 'Анна1:3 Анна2:2', 'имя поменялось у всех аккаунтов кода'); await a.act('close');
  // посреди микса
  await a.click('.tab[data-tab="mix"]'); await a.click('[data-act="mixstart"]'); await a.waitForTimeout(360); await a.click('.opt[data-opt="0"]'); await a.click('#bNext'); await a.click('#abBack');
  await a.sw(2); ok(await a.list() === 'Анна1:4 Анна2:2' && await a.evaluate(() => !window.__app.me().run), 'посреди микса: в другом аккаунте этого микса нет');
  await a.sw(1); await a.click('.tab[data-tab="mix"]'); ok(await a.isVisible('[data-act="mixgo"]') && await a.evaluate(() => window.__app.me().run.i === 1), 'вернулись — микс продолжается с того же места'); await a.click('.tab[data-tab="prog"]');
  // ответ пришёл, когда уже переключились
  a.st.slow = 1500; await a.click('#tMe'); await a.click('[data-act="meacc"][data-acc="3"]'); await a.waitForTimeout(100); await a.click('[data-act="meacc"][data-acc="2"]');
  ok(await a.who() === 'АннаДомашка', 'не дождались одного аккаунта — открыли другой'); await a.waitForTimeout(3600); ok(await a.who() === 'АннаДомашка' && await a.list() === 'Анна1:4 Анна2:2', 'опоздавший ответ ничего не открыл и не добавил');
  await a.solve(3, 1); await setVis(a, 'hidden'); await setVis(a, 'visible'); await a.sw(1); await a.waitForTimeout(2200); a.st.slow = 0; await a.saved();
  ok(await a.who() === 'АннаНа уроке' && await a.list() === 'Анна1:4 Анна2:3', 'сохранение «Домашки» пришло уже на «На уроке» — ничего не смешалось');
  // тот же код в «Настройках»
  await openSet(a, 'code'); await a.act('codeother'); await a.fill('#inCloud', CODE); await a.press('#inCloud', 'Enter'); ok(/уже введён/.test(await a.textContent('#sheet .fb.no')), 'тот же код второй раз — подсказка, где переключать'); await a.act('close');
  // отчёт и NEG1
  await a.sw(2); await a.evaluate(() => { navigator.share = undefined; }); await a.click('[data-act="share"]'); const text = await a.inputValue('#outCode'); await a.act('close');
  ok(/^Negative Numbers — Анна\nАккаунт: Домашка\.\n/.test(text) && !text.includes(CODE), 'отчёт прежний: название аккаунта есть, личного кода нет');
  await openPaste(a); await a.fill('#inCode', text); await a.act('readcode');
  ok(await a.locator('[data-act="merge"]').count() === 1 && /«Анна · Домашка»/.test(await a.textContent('[data-act="merge"]')), 'код из «Домашки» предлагают объединить только с «Домашкой»');
  await a.act('merge'); await a.saved(); ok(await a.list() === 'Анна1:4 Анна2:3', 'вставили — не удвоилось');
  // новое устройство
  const b = await accPage(T, browser, sync, { viewport: { width: 834, height: 1194 }, colorScheme: 'dark' });
  await b.start('Аня'); await b.code(CODE); ok(/\(2\)/.test(await b.textContent('[data-act="accall"]')), 'новое устройство: «Получить все сразу (2)»');
  await b.act('accall'); ok(await b.list() === 'Аня1:4 Аня2:3' && await b.who() === 'АняНа уроке', 'код ввели один раз — оба профиля с прогрессом');
  await b.solve(4, 2); await setVis(b, 'hidden'); await b.saved(); await setVis(b, 'visible');
  await a.sw(1); await a.waitForTimeout(700); await a.saved(); ok(await a.list() === 'Анна1:6 Анна2:3', 'решённое на втором устройстве пришло в тот же аккаунт и только в него');
  // другой ученик
  await openSet(a, 'add'); await a.fill('#inNew', 'Ваня'); await a.press('#inNew', 'Enter'); await a.click('#tMe');
  ok(await a.locator('#others [data-act="switch"]').count() === 1 && await a.textContent('#others .who') === 'АннаНа урокеДомашка', 'другие ученики: два аккаунта Анны — одной строкой');
  await a.click('#others [data-act="switch"]'); await a.click('#tMe'); ok(await a.textContent('#others .who') === 'Ваня' && /^На уроке: |сейчас/.test(await a.rows()), 'и обратно: Ваня — в других учениках');
  await a.act('close');
  // отключение: у всех аккаунтов кода, прогресс и недосланное не теряются
  await openSet(a, 'code'); await a.act('codeoffask'); await a.act('codekeep'); ok(await a.evaluate(() => !!window.__app.me().cloud), 'передумали — код на месте');
  await a.act('codeoffask'); await a.act('codeoff'); await a.act('close'); ok(/Анна-:3 Анна-:6/.test(await a.list()), 'отключили — прогресс обоих аккаунтов остался на устройстве');
  await a.solve(6, 1); const cur = await a.evaluate(() => window.__app.me().left), other = 3 - cur;
  await a.code(CODE); await a.pick(cur); await a.act('accgo'); if (await a.isVisible('#sheet')) await a.act('close'); await a.saved();
  ok(await a.evaluate(() => Object.values(window.__app.db().profiles).length) === 3, 'подключили снова — тот же профиль, лишних нет');
  await a.click('#tMe'); await a.sw(other); await a.saved(); ok(await a.evaluate(() => Object.values(window.__app.db().profiles).length) === 3 && await a.evaluate(() => Object.values(window.__app.db().profiles).reduce((s, p) => s + Object.values(p.topics).reduce((x, r) => x + r.n, 0), 0)) === 10, 'второй аккаунт — тоже прежний профиль; ничего не потеряно и не удвоено: ' + await a.list());
  ok(a.st.sent.concat(b.st.sent).every(([, x]) => !/Аня|Анна|Домашка|уроке/.test(x)), 'имя и название аккаунта на сервер не уходят');
  ok(a.errs.concat(b.errs).length === 0, 'без ошибок JS ' + a.errs.concat(b.errs).join('; '));
  for (const p of [a, b]) await p.context().close();
});

if (!SYNC) section('v8: переход с версии 7', async (T, browser, ok) => {
  const page7 = git('show', V7 + ':index.html'); if (!page7) { ok(false, 'в истории нет версии 7'); return; }
  const now = T.files.get('/'), all = (page) => page.evaluate(() => JSON.stringify(Object.values(window.__app.db().profiles).map((p) => [p.id, p.name, p.topics, p.days, p.mixes, p.run, p.left, p.cloud && [p.cloud.code, p.cloud.acc, p.cloud.dev, p.cloud.own.t]]).concat(window.__app.db().cur)));
  T.files.set('/', page7);
  const seven = async (accs) => { // профили версии 7: accs — подключённые аккаунты; пусто — без кода
    const page = await accPage(T, browser, fakeSync(CODES.slice(0, 2)));
    if (accs.length) { await login(page, CODES[0]); await page.click(`[data-acc="${accs[0]}"]`); await page.start('Аня'); } else await page.start('Аня');
    await page.solve(1, 2);
    for (const a of accs.slice(1)) { await page.click('#tMe'); await page.click('[data-act="acclist"]'); await page.idle(); await page.pick(a); await page.act('accapart'); await page.solve(a, 1); }
    await page.saved(); return page;
  };
  const pages = await Promise.all([[2], [1, 2], [1, 2, 3], []].map(seven));
  const two = await seven([]); await two.click('#tMe'); await two.click('[data-act="add"]'); await two.fill('#inNew', 'Ваня'); await two.click('[data-act="addok"]'); await two.solve(3, 1); pages.push(two);
  const report = async (page) => { await page.evaluate(() => { navigator.share = undefined; }); await page.click('.today [data-act="share"]'); const x = await page.inputValue('#outCode'); await page.act('close'); return x; };
  const text7 = await report(pages[1]);
  const was = await Promise.all(pages.map(all)); T.files.set('/', now);
  await Promise.all(pages.map((p) => again(T, p))); await Promise.all(pages.map((p) => p.saved()));
  // отчёты: код из версии 7 — в версию 8 и наоборот; в тексте отличается только путь к вставке
  const text8 = await report(pages[1]), read = async (text, want) => { const p = await accPage(T, browser, fakeSync(CODES.slice(0, 2))); await p.click('[data-act="nocode"]'); await p.click('[data-act="paste"]'); await p.fill('#inCode', text); await p.act('readcode'); await p.act('addcode'); const r = await p.list(); await p.context().close(); return r === want ? '' : r; };
  ok(text8.replace('кнопка «Настройки» → «Перенести прогресс без интернета»', 'кнопка «Ученик» → «Вставить код»') === text7, 'отчёт прежний, поменялся только путь к вставке кода');
  const r8 = await read(text7, 'Аня-:1'); ok(!r8, 'код из отчёта версии 7 читается в версии 8 ' + r8);
  T.files.set('/', page7); const r7 = await read(text8, 'Аня-:1'); T.files.set('/', now); ok(!r7, 'код из отчёта версии 8 читается в версии 7 ' + r7);
  const names = ['один аккаунт', 'два аккаунта', 'три аккаунта', 'без кода', 'два разных ученика'];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]; ok(await all(p) === was[i], names[i] + ': профили, числа и подключение прежние');
    await p.click('#tMe'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ now: document.querySelectorAll('[data-act="meacc"] .pill.g').length, field: !!document.getElementById('inCloud'), others: document.querySelectorAll('#others .btn').length }));
    ok(eq(r, i < 3 ? { now: 1, field: false, others: 0 } : { now: 0, field: true, others: i === 4 ? 1 : 0 }), names[i] + ': окно «Ученик» верное ' + JSON.stringify(r));
    if (i === 2) { await p.sw(1); ok(/Аня1:2/.test(await p.list()) && await p.who() === 'АняНа уроке', 'три аккаунта: переключение работает'); }
    ok(!p.errs.length, 'без ошибок JS ' + p.errs.join('; ')); await p.context().close();
  }
});

// Вход: код → аккаунт → имя; без кода → имя. Введённое не теряется, войти можно при любой ошибке
const login = async (page, code) => { await page.fill('#inLogin', code); await page.press('#inLogin', 'Enter'); await page.waitForFunction(() => !window.__app.waiting(), null, { timeout: 40000 }); };
const step = (page) => page.evaluate(() => { const e = document.querySelector('.start'); return e ? e.dataset.step : 'app'; });
// второй запуск за день: заставку пропускаем касанием
const again = async (T, page) => { await page.goto(T.origin + '/'); await skipSplash(page); };
section('v7: вход по коду', async (T, browser, ok) => {
  const [CODE] = CODES, sync = accSrv(), a = await accPage(T, browser, sync);
  ok(await step(a) === 'code' && await a.isHidden('#tabbar') && await a.isHidden('#inName'), 'новый ученик: сначала личный код');
  await a.press('#inLogin', 'Enter'); ok(/Введите код/.test(await a.textContent('.fb.no')) && a.st.sent === undefined, 'пустое поле — подсказка, запроса нет');
  await login(a, 'abc-1'); ok(/8 букв и цифр/.test(await a.textContent('.fb.no')) && await a.inputValue('#inLogin') === 'abc-1' && a.st.sent === undefined, 'не код — понятный текст, введённое на месте');
  // закрыли посреди входа — на каждом шаге
  await a.fill('#inLogin', 'abcd'); await again(T, a); ok(await a.inputValue('#inLogin') === 'abcd', 'закрыли, пока набирали код, — набранное на месте');
  await login(a, CODE.toLowerCase()); ok(await step(a) === 'acc' && await a.locator('.accs .acc').count() === 3 && await a.evaluate(() => window.__app.db().cur === null), 'код принят — выбор из трёх аккаунтов');
  await again(T, a); ok(await step(a) === 'acc', 'закрыли на выборе аккаунта — выбор на месте');
  await a.click('[data-act="loginback"]'); ok(await a.inputValue('#inLogin') === CODE.toLowerCase(), '«Другой код» — назад к коду, он не стёрт'); await login(a, CODE);
  await a.click('[data-acc="2"]'); ok(await step(a) === 'name' && /Домашка/.test(await a.textContent('.entry .who')), 'потом имя, выбранный аккаунт виден');
  await a.fill('#inName', 'Ан'); await again(T, a); ok(await step(a) === 'name' && await a.inputValue('#inName') === 'Ан' && /Домашка/.test(await a.textContent('.entry .who')), 'закрыли на имени — имя и аккаунт на месте');
  await a.fill('#inName', ''); await a.click('[data-act="start"]'); ok(await step(a) === 'name', 'без имени не пускает');
  await a.fill('#inName', 'Аня'); await a.press('#inName', 'Enter'); ok(await a.who() === 'АняДомашка' && await a.list() === 'Аня2:0' && await a.isHidden('#codeHint') && await a.evaluate(() => localStorage.getItem('neg:entry')) === null, 'главный экран: имя и аккаунт, подсказки о коде нет');
  await a.solve(1, 4); await setVis(a, 'hidden'); await a.saved(); await setVis(a, 'visible');
  await again(T, a); ok(await step(a) === 'app' && await a.who() === 'АняДомашка', 'дальше код не спрашивает');
  // второе устройство: прогресс приходит сам; связь пропала на имени
  const b = await accPage(T, browser, sync); await login(b, CODE);
  ok(/4 задания/.test(await b.textContent('[data-acc="2"]')) && await b.locator('[data-act="loginall"]').count() === 0, 'новое устройство: видно, сколько сделано');
  await b.click('[data-acc="2"]'); b.st.net = false; await b.start('Аня'); ok(await b.who() === 'АняДомашка', 'связь пропала на имени — войти всё равно можно');
  await b.waitForFunction(() => /появится сам/.test(document.getElementById('toast').textContent), null, { timeout: 5000 }).catch(() => {}); ok(/появится сам/.test(await b.textContent('#toast')), 'и сказано, что прогресс загрузится сам');
  await b.solve(2, 3); b.st.net = true; await b.evaluate(() => window.dispatchEvent(new Event('online'))); await b.saved();
  ok(await b.list() === 'Аня2:7', 'связь вернулась: прежний прогресс пришёл, новый сложился, не удвоился');
  // все аккаунты сразу
  await b.sw(1); await b.solve(3, 2); await setVis(b, 'hidden'); await b.saved(); await setVis(b, 'visible');
  const c = await accPage(T, browser, sync); await login(c, CODE); await c.click('[data-act="loginall"]');
  ok(/На урокеДомашка/.test(await c.textContent('.entry .who')), '«Получить все сразу»: оба аккаунта названы'); await c.start('Аня'); await c.saved();
  await c.waitForFunction(() => Object.values(window.__app.db().profiles).every((p) => Object.keys(p.topics).length), null, { timeout: 5000 }).catch(() => {});
  ok(await c.list() === 'Аня1:2 Аня2:7' && await c.who() === 'АняНа уроке', 'все непустые — отдельными профилями с прогрессом');
  const errs = [a, b, c].flatMap((p) => p.errs); ok(!errs.length, 'без ошибок JS ' + errs.join('; '));
  for (const p of [a, b, c]) await p.context().close();
});

if (!SYNC) section('v7: вход без кода', async (T, browser, ok) => {
  const [CODE, CODE2] = CODES, sync = accSrv();
  const d = await accPage(T, browser, sync); await d.click('[data-act="nocode"]');
  ok(/только на этом устройстве/.test(await d.textContent('.entry')), 'без кода: сказано, что прогресс только здесь'); await d.start('Оля');
  ok(await d.isHidden('#codeHint') && d.st.sent === undefined, 'сказал «нет кода» — подсказки нет, запросов нет'); await d.solve(1, 2);
  await d.code(CODE2); await d.pick(1); await d.act('accgo'); await d.saved(); { const r = sync.handle(JSON.stringify({ code: CODE2, app: 'neg' }), true).json.acc; ok(await d.list() === 'Оля1:2' && r[1].n === 2 && !r[2] && !r[3], 'код позже: накопленное перешло в выбранный аккаунт, не удвоилось ' + JSON.stringify(r) + await d.list()); }
  // код прогресса и личный код не путаются
  await d.evaluate(() => { navigator.share = undefined; }); await d.act('close').catch(() => {}); await d.click('[data-act="share"]'); const text = await d.inputValue('#outCode');
  const e = await accPage(T, browser, sync); await e.fill('#inLogin', text); await e.click('[data-act="login"]');
  ok(/В коде: Оля/.test(await e.textContent('#sheet')) && e.st.sent === undefined, 'код прогресса в поле личного — приложение открывает его как код прогресса'); await e.click('[data-act="close"]');
  await e.click('[data-act="nocode"]'); await e.click('[data-act="paste"]'); await e.fill('#inCode', CODE); await e.click('[data-act="readcode"]'); ok(/Это личный код/.test(await e.textContent('#sheet .fb.no')), 'личный код в поле кода прогресса — понятная подсказка');
  await e.fill('#inCode', text); await e.click('[data-act="readcode"]'); await e.click('[data-act="addcode"]'); ok(/^Оля-:2$/.test(await e.list()) && await e.evaluate(() => localStorage.getItem('neg:entry')) === null, 'вход по коду прогресса работает');
  const errs = [d, e].flatMap((p) => p.errs); ok(!errs.length, 'без ошибок JS ' + errs.join('; '));
  for (const p of [d, e]) await p.context().close();
});

if (!SYNC) section('v7: вход, ошибки сервера', async (T, browser, ok) => {
  const CODE = CODES[0], st = {}, ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' });
  const sync = fakeSync([CODE]); let mode = '';
  await ctx.route(SYNC_ANY, async (route) => {
    const text = route.request().postData(), url = route.request().url(); st.n = (st.n || 0) + 1;
    if (mode === 'net') { await route.abort(); return; }
    if (mode === 'hang') { st.held = route; return; }
    const head = { status: 500, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json' };
    if (mode === 'html') { await route.fulfill(Object.assign(head, { contentType: 'text/html', body: '<h1>502</h1>' })); return; }
    if (mode) { await route.fulfill(Object.assign(head, { body: JSON.stringify({ ok: 0, error: mode }) })); return; }
    const r = sync.handle(text, isList(url)); await route.fulfill(Object.assign(head, { status: r.status, body: JSON.stringify(r.json) }));
  });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await again(T, page);
  for (const [m, re] of [['net', /Нет связи с сервером/], ['html', /Нет связи с сервером/], ['busy', /не отвечает/], ['app', /не отвечает/], ['often', /Слишком много попыток/], ['off', /отключён/], ['code', /Такого личного кода нет/]]) {
    mode = m; await login(page, 'ABCD-2345');
    ok(re.test(await page.textContent('.fb.no')) && await page.inputValue('#inLogin') === 'ABCD-2345' && await page.isEnabled('[data-act="login"]') && await page.isEnabled('[data-act="nocode"]'), `ошибка «${m}»: понятный текст, код на месте, обе кнопки работают`);
  }
  // сервер завис: ждать не обязательно
  mode = 'hang'; await page.fill('#inLogin', CODE); await page.click('[data-act="login"]');
  ok(/Проверяю/.test(await page.textContent('[data-act="login"]')) && await page.evaluate(() => window.__app.busy()), 'идёт проверка — видно, обновление ждёт');
  await page.click('[data-act="nocode"]'); ok(await step(page) === 'name', 'сервер завис — «У меня нет кода» работает');
  const r = sync.handle(JSON.stringify({ code: CODE, app: 'neg' }), true); await st.held.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(r.json) }); await page.waitForTimeout(300);
  ok(await step(page) === 'name' && await page.locator('.entry .who').count() === 0, 'опоздавший ответ экран не меняет');
  await page.fill('#inName', 'Аня'); await page.click('[data-act="start"]');
  ok(await step(page) === 'app' && await page.isVisible('#codeHint'), 'вошли без кода; код был набран, но не сработал — на главном напоминание');
  mode = ''; await page.click('[data-act="hintgo"]'); ok(await page.evaluate(() => document.activeElement.id === 'inCloud'), 'оно ведёт прямо к вводу кода');
  await page.fill('#inCloud', CODE); await page.press('#inCloud', 'Enter'); await page.click('[data-acc="1"]'); await page.waitForFunction(() => !window.__app.ui.linking);
  ok(await page.evaluate(() => window.__app.me().cloud.acc === 1) && await page.isHidden('#codeHint'), 'код введён позже — подключено, напоминания нет');
  ok(!errs.length, 'без ошибок JS ' + errs.join('; ')); await ctx.close();
  // сервер ещё без аккаунтов: выбора нет
  const old = fakeSync([CODE]); old.old = true; const o = await accPage(T, browser, old); await login(o, CODE);
  ok(await step(o) === 'name' && /Самостоятельно/.test(await o.textContent('.entry .who')), 'прежний сервер — сразу имя, «Самостоятельно»'); await o.start('Аня'); await o.saved(); ok(await o.list() === 'Аня3:0', 'и вход работает');
  await o.context().close();
});

if (!SYNC) section('v7: вход, переход с версии 6 без облака', async (T, browser, ok) => {
  const page6 = git('show', V6 + ':index.html'); if (!page6) { ok(false, 'в истории нет версии 6'); return; }
  const now = T.files.get('/'); T.files.set('/', page6);
  const a = await accPage(T, browser, fakeSync(CODES.slice(0, 2))); await a.start('Аня'); await a.solve(1, 3);
  const f = await accPage(T, browser, fakeSync(CODES.slice(0, 2))); // открыл версию 6, но имени не ввёл
  T.files.set('/', now); await again(T, a); await again(T, f);
  ok(await step(f) === 'code', 'профиля ещё не было — обычный вход');
  ok(await step(a) === 'app' && await a.list() === 'Аня-:3' && await a.isVisible('#codeHint') && a.st.sent === undefined, 'профиль был — экрана входа нет, прогресс на месте, есть подсказка «Есть личный код?»');
  await layoutOk(ok, a, 'подсказка', 393); await a.screenshot({ path: path.join(WORK, 'entry-hint.png') });
  await a.click('[data-act="hintgo"]'); await a.click('[data-act="close"]'); ok(await a.isVisible('#codeHint'), 'посмотрел и вышел — подсказка ещё есть');
  await a.click('[data-act="hintoff"]'); ok(await a.isHidden('#codeHint'), 'закрыл — нет'); await again(T, a); ok(await a.isHidden('#codeHint'), 'и больше не появляется');
  ok(!a.errs.concat(f.errs).length, 'без ошибок JS ' + a.errs.concat(f.errs).join('; ')); await a.context().close(); await f.context().close();
});

for (const [w, h] of [[320, 568], [393, 852], [852, 393], [834, 1194]]) for (const scheme of ['light', 'dark']) {
  if (!SYNC) section(`v7: вход, вид ${w}×${h} ${scheme}`, async (T, browser, ok) => {
    const sync = accSrv(), L = `вход ${w}×${h} ${scheme}`;
    const a = await accPage(T, browser, sync, { viewport: { width: w, height: h }, colorScheme: scheme });
    const shot = async (name) => { await still(a); await layoutOk(ok, a, L + ' ' + name, w); await a.screenshot({ path: path.join(WORK, `entry-${w}-${scheme}-${name}.png`) }); };
    // клавиатура закрывает низ: поле, текст ошибки и кнопка должны помещаться в то, что осталось (на iPhone SE первого поколения — около 300 px)
    const keyb = async (name, field, act) => {
      if (w !== 320) return;
      await a.setViewportSize({ width: w, height: 300 }); await a.focus(field); await a.keyboard.press('End'); await a.keyboard.type('A'); await a.evaluate((q) => document.querySelector(q).scrollIntoView({ block: 'center' }), act); await still(a);
      const [i, b, bar] = [await rect(a, field), await rect(a, `[data-act="${act.match(/"(.+)"/)[1]}"]`), await rect(a, '#appbar')];
      ok(i.top >= bar.bottom && b.bottom <= 300, `${L} ${name}: с открытой клавиатурой видны и поле, и кнопка`);
      await a.screenshot({ path: path.join(WORK, `entry-${w}-${scheme}-${name}-клавиатура.png`) }); await a.keyboard.press('Backspace'); await a.setViewportSize({ width: w, height: h });
    };
    await shot('код'); await keyb('код', '#inLogin', '[data-act="login"]');
    await login(a, 'ABCD'); await shot('ошибка'); a.st.net = false; await login(a, CODES[0]); await shot('нет связи'); await keyb('нет связи', '#inLogin', '[data-act="login"]'); a.st.net = true;
    await a.click('[data-act="nocode"]'); await shot('имя без кода'); await keyb('имя', '#inName', '[data-act="start"]'); await a.click('[data-act="loginback"]');
    // два непустых аккаунта
    const z = await accPage(T, browser, sync); await login(z, CODES[0]); await z.click('[data-acc="1"]'); await z.start('Аня'); await z.solve(1, 2); await z.sw(2); await z.solve(1, 1); await setVis(z, 'hidden'); await z.saved(); await z.context().close();
    await login(a, CODES[0]); await shot('аккаунты'); await a.click('[data-act="loginall"]'); await shot('имя с кодом');
    ok(!a.errs.length, L + ': без ошибок JS ' + a.errs.join('; ')); await a.context().close();
  });
}

// Те же файлы в тренажёре без языков: APP.langs = false (29-app.js)
section('v9: без языков', async (T, browser, ok) => {
  ok(PAGE.split('langs: true,').length === 2, 'флаг langs в приложении один'); T.files.set('/', PAGE.replace('langs: true,', 'langs: false,'));
  const a = await accPage(T, browser, accSrv(), { setup: false, locale: 'de-DE' });
  ok(await step(a) === 'code' && /Введите личный код/.test(await a.textContent('.entry')), 'сразу личный код, по-русски, хотя устройство немецкое');
  await login(a, CODES[0]); await a.click('[data-acc="2"]'); await a.start('Аня'); ok(await a.who() === 'АняДомашка', 'вход работает'); await a.solve(1, 1); await a.sw(1); await a.saved(); ok(await a.list() === 'Аня1:0 Аня2:1', 'аккаунты переключаются');
  await openSet(a); ok(await a.locator('#sheet .langs').count() === 0 && await a.locator('[data-act="install"]').count() === 0 && await a.locator('[data-act="setpage"]').count() === 4 && await a.isVisible('#sheet .seg'), 'в «Настройках» нет языков и установки, остальное на месте');
  ok(await a.evaluate(() => !['langUi', 'langTask', 'setup'].some((k) => localStorage.getItem('neg:' + k))), 'ключей языков нет');
  ok(!a.errs.length, 'без ошибок JS ' + a.errs.join('; ')); await a.context().close();
});

section('v7: прежний сервер', async (T, browser, ok) => {
  const sync = fakeSync(CODES.slice(0, 2)), a = await accPage(T, browser, SYNC ? null : sync); sync.old = true;
  if (SYNC) { await a.context().close(); return; }
  await a.start('Аня'); await a.solve(1, 2); await a.code(CODES[0]);
  ok(await a.locator('.accs').count() === 0 && await a.list() === 'Аня3:2', 'выбора нет, профиль подключён сразу — в «Самостоятельно»');
  await a.sw(1); ok(/пока недоступен/.test(await a.textContent('#cloud .fb.no')) && await a.list() === 'Аня3:2', 'касание «На уроке» — понятный отказ, ничего не открылось');
  ok(a.st.sent.filter(([l]) => !l).every(([, t]) => !('acc' in JSON.parse(t))), 'поле acc прежнему серверу не уходит');
  sync.old = false; await a.sw(1); ok(await a.list() === 'Аня1:0 Аня3:2', 'сервер обновили — аккаунт открылся, прогресс в «Самостоятельно» на месте');
  ok(a.errs.length === 0, 'без ошибок JS ' + a.errs.join('; ')); await a.context().close();
});

section('v7: переход с версии 6', async (T, browser, ok) => {
  if (SYNC) return;
  const page6 = git('show', V6 + ':index.html');
  if (!page6) { ok(false, 'в истории нет версии 6 (' + V6 + ')'); return; }
  const sync = fakeSync(CODES.slice(0, 2)), st = {}; sync.old = true;
  const now = T.files.get('/'); T.files.set('/', page6);
  const a = await accPage(T, browser, sync, {}, st);
  await a.start('Аня'); await a.solve(1, 4); await a.code(CODES[0]); await a.click('[data-act="close"]');
  st.net = false; await a.solve(2, 3); const was = await a.evaluate(() => JSON.stringify([window.__app.me().topics, window.__app.me().days, window.__app.me().cloud.dev]));
  T.files.set('/', now); sync.old = false; const k = st.sent.length; await a.goto(T.origin + '/'); await noSplash(a);
  ok(await a.evaluate(() => document.querySelector('meta[name="app-version"]').content) !== '6' && await a.evaluate(() => JSON.stringify([window.__app.me().topics, window.__app.me().days, window.__app.me().cloud.dev])) === was, 'обновились: прогресс и номер устройства прежние');
  st.net = true; await a.evaluate(() => window.dispatchEvent(new Event('online'))); await a.saved();
  ok(await a.isHidden('#sheet') && await a.who() === 'АняСамостоятельно' && await a.list() === 'Аня3:7' && sync.users.get(CODES[0]).dev.size === 1, 'ничего не спросили: «Самостоятельно», неотправленное дошло, не удвоилось');
  ok(st.sent.slice(k).every(([l, t]) => !l && !('acc' in JSON.parse(t))), 'запросы такие же, как у версии 6');
  ok(a.errs.length === 0, 'без ошибок JS ' + a.errs.join('; ')); await a.context().close();
});

for (const [w, h] of [[320, 568], [393, 852], [852, 393]]) for (const scheme of ['light', 'dark']) {
  if (!SYNC) section(`v8: вид ${w}×${h} ${scheme}`, async (T, browser, ok) => {
    const sync = accSrv(), L = `аккаунты ${w}×${h} ${scheme}`, a = await accPage(T, browser, sync, { viewport: { width: w, height: h }, colorScheme: scheme });
    const shot = async (page, name) => { await still(page); await layoutOk(ok, page, L + ' ' + name, w); await page.screenshot({ path: path.join(WORK, `acc-${w}-${scheme}-${name}.png`) }); };
    const tight = async (name) => ok(await a.evaluate(() => { const s = document.getElementById('sheet'), r = s.getBoundingClientRect().right; return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll('.card *')].every((e) => e.getBoundingClientRect().right <= e.closest('.card').getBoundingClientRect().right + 0.5 && e.scrollWidth <= e.clientWidth + 1 || /^(INPUT|B|SPAN)$/.test(e.tagName) && e.getBoundingClientRect().right <= r - 16); }), `${L} ${name}: ничего не вылезает за карточку`);
    const long = 'Александра-Константина Оченьдлиннаяфамилия';
    await a.start(long); await a.solve(1, 2); await a.click('#tMe'); await shot(a, 'без кода'); await a.code(CODES[0]); await shot(a, 'пусто');
    await a.pick(3); await shot(a, 'добавится'); await a.act('accgo'); await a.evaluate(() => { document.getElementById('toast').hidden = true; }); await shot(a, 'главный');
    await a.sw(2); await a.solve(2, 1); await a.evaluate(() => { document.getElementById('toast').hidden = true; });
    await a.evaluate(() => window.dispatchEvent(new Event('online'))); await a.saved();
    await a.click('#tMe'); await a.waitForTimeout(400); await tight('ученик'); await shot(a, 'ученик'); await a.act('rename'); await shot(a, 'имя'); await a.act('close');
    a.st.net = false; await a.sw(1); await a.evaluate(() => document.querySelector('#sheet .fb.no').scrollIntoView({ block: 'center' })); await shot(a, 'нет связи'); a.st.net = true;
    for (const s of ['', 'code', 'move', 'copies', 'add']) { await openSet(a, s); await tight('настройки ' + s); await shot(a, 'настройки ' + s); }
    await openSet(a, 'code'); await a.act('codeoffask'); await shot(a, 'отключить'); await openSet(a, 'add'); await a.fill('#inNew', 'Ваня'); await a.act('addok'); await a.click('#tMe'); await a.evaluate(() => document.getElementById('others').scrollIntoView({ block: 'end' })); await shot(a, 'другие');
    await a.click('#others [data-act="switch"]'); await a.evaluate(() => { const p = window.__app.me(); p.name = 'Аня'; }); await a.click('#tMe'); await a.waitForTimeout(400); await shot(a, 'обычное');
    if (w === 393) ok(await a.evaluate(() => { const e = document.getElementById('sheet'); return e.scrollHeight <= e.clientHeight; }) && await a.locator('#others').count() === 1, `${L}: окно «Ученик» целиком, без прокрутки, даже с другим учеником`);
    const b = await accPage(T, browser, sync, { viewport: { width: w, height: h }, colorScheme: scheme });
    await b.start('Аня'); await b.code(CODES[0]); await b.evaluate(() => { document.getElementById('sheet').scrollTop = 9999; }); await shot(b, 'все'); await b.pick(3); await shot(b, 'ещё');
    // контраст названий аккаунтов на своей подложке
    const low = await a.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).map(Number), lum = (c) => { const [r, g, x] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * x; };
      return [1, 2, 3].map((n) => { const e = document.createElement('span'); e.className = 'pill a' + n; e.textContent = 'x'; document.querySelector('.today').appendChild(e); const s = getComputedStyle(e), [p, q] = [lum(rgb(s.color).slice(0, 3)), lum(rgb(s.backgroundColor).slice(0, 3))]; e.remove(); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); }).filter((x) => x < 4.5);
    });
    ok(!low.length, `${L}: названия аккаунтов читаются (контраст ≥ 4,5) ${low.join(', ')}`);
    ok(a.errs.concat(b.errs).length === 0, `${L}: без ошибок JS ${a.errs.concat(b.errs).join('; ')}`);
    await a.context().close(); await b.context().close();
  });
}

section('заставка: сцены', async (T, browser, ok) => {
  const url = T.origin + '/';
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  for (let k = 1; k <= 6; k++) {
    await page.goto(url + '?scene=' + k);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const s = document.getElementById('spEx'); const b = s.getBoundingClientRect(); const g = s.querySelector('g').getBoundingClientRect();
      return { name: s.dataset.scene, texts: s.querySelectorAll('text').length, paths: s.querySelectorAll('path').length, inside: g.left >= b.left - 2 && g.right <= b.right + 2 }; });
    ok(r.texts >= 10 && r.paths >= 2 && r.paths % 2 === 0, `сцена ${k} (${r.name}): знаки и стрелки на месте`); // стрелка — линия и наконечник
    ok(r.inside, `сцена ${k}: пример помещается по ширине`);
    await page.screenshot({ path: path.join(WORK, `splash-scene${k}.png`) });
  }
  const seen = [];
  for (let k = 0; k < 6; k++) { await page.goto(url); await page.waitForTimeout(150); seen.push(await page.evaluate(() => document.getElementById('spEx').dataset.scene)); }
  ok(seen.every((x, i) => !i || x !== seen[i - 1]), `при новом запуске — другая сцена (${seen.join(', ')})`);
  ok(errs.length === 0, 'сцены без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

section('заставка: касание', async (T, browser, ok) => {
  const url = T.origin + '/';
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForTimeout(1500);
  await page.mouse.click(196, 426);
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !window.__app.splashGone()), 'касание раньше 5-й секунды не закрывает заставку');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.sp-tap')).opacity === '0'), 'надписи «Коснитесь» сначала нет');
  await page.waitForFunction(() => document.getElementById('splash').classList.contains('tap'), null, { timeout: 9000 });
  const t = await page.evaluate(() => performance.now());
  ok(t >= 4990, `надпись «Коснитесь, чтобы начать» — не раньше 5-й секунды (${Math.round(t)} мс)`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(WORK, 'splash-tap.png') });
  const r = await page.evaluate(() => { const e = document.querySelector('.sp-tap'); const q = e.getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(e).fontSize), bottom: q.bottom, text: e.textContent }; });
  ok(r.text === 'Коснитесь, чтобы начать' && r.fs >= 13 && r.bottom <= 852, 'надпись внизу, читаемая');
  await page.mouse.click(196, 426);
  await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 3000 }).catch(() => {});
  const t2 = await page.evaluate(() => performance.now());
  ok(await page.evaluate(() => window.__app.splashGone() && !document.getElementById('splash')), 'касание открывает приложение');
  ok(t2 < 9000, `открылось раньше 10 секунд (${Math.round(t2)} мс)`);
  ok(await page.isVisible('#inLogin') && await page.evaluate(() => !document.getElementById('inLogin').value), 'касание не нажало ничего в приложении');
  await ctx.close();
});

for (const [w, h] of [[393, 852], [834, 1194], [1194, 834], [375, 667], [852, 393]]) {
  section(`заставка: вид ${w}×${h}`, async (T, browser, ok) => {
    const url = T.origin + '/';
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    for (let k = 1; k <= 6; k++) {
      await page.goto(url + '?scene=' + k);
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const q = (s) => document.querySelector(s).getBoundingClientRect();
        const t = q('#spTitle'), ex = q('#spEx'), sub = document.getElementById('spSub');
        return { lines: Math.round(t.height / parseFloat(getComputedStyle(document.getElementById('spTitle')).lineHeight)), fs: parseFloat(getComputedStyle(sub).fontSize),
          top: ex.top, bottom: q('.sp-bar').bottom, tw: t.width, right: t.right, left: t.left };
      });
      ok(r.lines === 1 && r.left >= 0 && r.right <= w, `заставка ${w}×${h} сцена ${k}: название в одну строку и помещается`);
      ok(r.fs >= 13, `заставка ${w}×${h}: подпись не мельче 13 px`);
      ok(r.top >= 0 && r.bottom <= h && Math.abs(r.top - (h - r.bottom)) < h * 0.12, `заставка ${w}×${h} сцена ${k}: по центру (сверху ${Math.round(r.top)}, снизу ${Math.round(h - r.bottom)})`);
    }
    await ctx.close();
  });
}

section('заставка: уменьшение движения', async (T, browser, ok) => {
  const url = T.origin + '/';
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && document.getElementById('splash').contains(a.effect && a.effect.target)).length);
  ok(n === 0, `уменьшение движения: на заставке нет анимаций (${n})`);
  await page.screenshot({ path: path.join(WORK, 'splash-reduce.png') });
  await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 20000 });
  ok(await page.isVisible('#inLogin'), 'после заставки — первый экран');
  await ctx.close();
});

// ---------- версия 5: ошибки и полировка (на версии 4 каждая из этих проверок не проходит) ----------
const enterApp = async (T, browser, opt, saves) => {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true }, opt));
  if (saves) await ctx.addInitScript((d) => { if (!localStorage.getItem('neg:db')) localStorage.setItem('neg:db', JSON.stringify(d)); }, saves);
  const page = await ctx.newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e)));
  await page.goto(T.origin + '/'); await noSplash(page);
  if (!saves) { await page.click('[data-act="nocode"]'); await page.fill('#inName', 'Аня'); await page.click('[data-act="start"]'); }
  return page;
};
const rect = (page, s) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; }, s);
const still = (page) => page.evaluate(async () => { await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); let y = -1; while (y !== window.scrollY) { y = window.scrollY; await new Promise((r) => setTimeout(r, 120)); } }); // анимации и плавная прокрутка закончились

section('v5: микс, новый день, тексты', async (T, browser, ok) => {
  const prof = (run) => ({ v: 1, cur: 'pa', profiles: { pa: { id: 'pa', name: 'Аня', created: 350, mix: { k: ['a', 'm'], lv: [1, 2], n: 5 }, topics: { 1: { n: 6, ok: 1, st: 0, m: 0, t: 5000 } }, days: {}, mixes: [], run }, pb: { id: 'pb', name: 'Ваня', created: 350, mix: { k: ['a'], lv: [1], n: 20 }, topics: { 1: { n: 1, ok: 1, st: 1, m: 0, t: 5000 } }, days: {}, mixes: [], run: null } } });
  const wrong = (k) => Array.from({ length: k }, () => ({ q: 'Work out', x: '1', x2: '', your: '2', right: '3', topic: 1 }));
  const run = (i, n) => ({ n, i, ok: 1, k: ['a'], lv: [1], wrong: wrong(i - 1), last: 1 });
  await Promise.all([
    (async () => {
      const page = await enterApp(T, browser);
      await page.click('.tab[data-tab="mix"]');
      for (let i = 0; i < 3; i++) await page.click('[data-act="mixn"][data-d="-5"]');
      await page.click('[data-act="mixstart"]');
      for (let i = 0; i < 5; i++) { await page.click('.opt[data-opt="0"]'); if (i < 4) await page.click('#bNext'); }
      await page.click('#abBack'); await page.click('[data-act="mixgo"]');
      ok(await page.isVisible('.score') && / из 5$/.test(await page.textContent('.score')), 'микс решён, вышли до итога, «Продолжить» — сразу итог из 5');
      ok(await page.evaluate(() => { const p = window.__app.me(); return p.run === null && p.mixes.length === 1 && p.mixes[0].n === 5 && Object.values(p.topics).reduce((a, r) => a + r.n, 0) === 5; }), 'микс записан один раз, лишних ответов нет');
      ok(page.errs.length === 0, 'без ошибок JS ' + page.errs.join('; '));
      await page.context().close();
    })(),
    ...[[5, 5], [6, 5]].map(async ([i, n]) => {
      const page = await enterApp(T, browser, {}, prof(run(i, n)));
      const L = `сохранение версии 4, решено ${i} при заказанных ${n}`;
      ok((await page.textContent('#app .card p')).startsWith(`Решено ${i} из ${i}, верно 1`), L + ': карточка без «6 из 5»');
      if (i === 5) {
        await page.click('#tMe');
        ok((await page.textContent('#others [data-act="switch"][data-id="pb"] .small')) === '1 задание', 'список учеников: «1 задание»');
        await page.click('[data-act="close"]'); await still(page);
      }
      // версию 4 обновили на лишнем задании: его не возвращаем
      const v = await page.evaluate(() => { const t = { topic: 1, q: 'Work out', x: '1', opts: [{ h: '1', ok: true }, { h: '2', ok: false }] }; window.appScreen.restore({ who: 'pa', tab: 'mix', view: 'mixrun', task: t, answered: null }); return window.__app.ui.view; });
      ok(v === null && await page.isVisible('[data-act="mixgo"]'), L + ': лишнее задание после обновления не открывается');
      await page.click('[data-act="mixgo"]');
      ok(await page.isVisible('.score') && await page.textContent('.score') === `1 из ${i}`, L + ': «Продолжить» — сразу итог');
      ok(await page.locator('.mist .card').count() === i - 1, L + ': все ошибки в итоге');
      await page.context().close();
    }),
    (async () => {
      const page = await enterApp(T, browser);
      await page.click('.trow[data-topic="1"]'); await page.click('.opt[data-opt="0"]'); await page.click('#abBack');
      ok(await page.textContent('.today .stat b') === '1', 'сегодня: 1 задание');
      const was = await page.textContent('.today .small');
      await page.evaluate(() => { window.scrollTo(0, 300); const D = Date, s = 864e5; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + s); } static now() { return D.now() + s; } }; });
      await setVis(page, 'hidden'); await setVis(page, 'visible');
      ok(await page.textContent('.today .stat b') === '0' && await page.textContent('.today .small') !== was, 'вернулись назавтра: новая дата, счёт с нуля');
      ok(await page.evaluate(() => Math.round(window.scrollY)) === 300 && await page.evaluate(() => window.__app.me().topics[1].n === 1), 'прокрутка и прогресс на месте');
      await page.context().close();
    })(),
  ]);
});

section('v5: второе касание и окно', async (T, browser, ok) => {
  await Promise.all([[393, 852], [852, 393], [360, 640], [667, 375]].map(async ([w, h]) => {
    const page = await enterApp(T, browser, { viewport: { width: w, height: h } });
    const L = `${w}×${h}`, st = () => page.evaluate(() => ({ n: (window.__app.me().topics[9] || { n: 0 }).n, a: !!window.__app.ui.answered }));
    await page.click('.trow[data-topic="9"]');
    let skip = 0, auto = 0, dead = 0;
    for (const gap of [120, 250]) for (let k = 0; k < 6; k++) {
      await page.evaluate((i) => { window.scrollTo(0, 0); document.querySelector(`.opt[data-opt="${i}"]`).scrollIntoView({ block: 'nearest' }); }, k);
      await page.waitForTimeout(400);
      const r = await rect(page, `.opt[data-opt="${k}"]`), n0 = (await st()).n;
      await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(gap); await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(60);
      if (!(await st()).a) { skip++; if ((await st()).n > n0 + 1) auto++; continue; }
      await still(page); await page.waitForTimeout(360);
      const b = await rect(page, '#bNext'), n1 = (await st()).n;
      await page.touchscreen.tap(b.x, b.y); await page.waitForTimeout(gap); await page.touchscreen.tap(b.x, b.y); await page.waitForTimeout(60);
      const s = await st();
      if (s.n > n1) auto++;
      if (s.a) dead++;
    }
    ok(skip === 0, `${L}: быстрый второй тап по варианту не пропускает разбор (${skip} из 12)`);
    ok(auto === 0 && dead === 0, `${L}: двойной тап по «Дальше» — только новое задание (${auto}, ${dead})`);
    await page.context().close();
  }).concat([(async () => {
    const page = await enterApp(T, browser, { viewport: { width: 1440, height: 900 }, hasTouch: false });
    const a = () => page.evaluate(() => !!window.__app.ui.answered);
    await page.click('.trow[data-topic="9"]');
    // 1–6 и сразу Enter; без ожиданий между нажатиями: оба события в одной задаче
    const quick = await page.evaluate(() => { const k = (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); k('1'); document.getElementById('bNext').click(); return !!window.__app.ui.answered; });
    ok(quick, 'клавиатура: «Дальше» сразу вслед за ответом не срабатывает');
    await page.waitForTimeout(360); await page.keyboard.press('Enter');
    ok(!await a(), 'клавиатура: через 0,36 с Enter — следующее задание');
    // Enter держат на варианте: ответ есть, «Дальше» само не нажимается
    await page.focus('.opt[data-opt="2"]');
    await page.keyboard.down('Enter'); await page.waitForTimeout(500); await page.keyboard.down('Enter'); await page.keyboard.down('Enter');
    ok(await a(), 'клавиатура: Enter держат — разбор остаётся'); await page.keyboard.up('Enter');
    // касание в другом месте работает сразу
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const [o, n] = [await rect(page, '.opt[data-opt="0"]'), null];
    await page.mouse.click(o.x, o.y); const b = await rect(page, '#bNext'); await page.mouse.click(b.right - 20, b.y);
    ok(!await a(), '«Дальше» в другом месте экрана нажимается без задержки');
    await page.context().close();
  })(), (async () => {
    const page = await enterApp(T, browser, { viewport: { width: 393, height: 420 } }); // окно короткое, на обычном телефоне прокручивать нечего
    await page.evaluate(() => window.scrollTo(0, 200)); await page.waitForTimeout(100);
    await page.click('#tSet'); await still(page);
    await page.mouse.move(196, 15); await page.mouse.wheel(0, 500); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.scrollY) === 200, 'окно открыто — страница под ним стоит');
    await page.mouse.move(196, 300); await page.mouse.wheel(0, 300); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.getElementById('sheet').scrollTop) > 100, 'само окно прокручивается');
    await page.click('[data-act="close"]'); await page.waitForTimeout(300);
    ok(await page.locator('.sheet').count() === 1 && await page.evaluate(() => window.scrollY) === 200, 'окно закрыли — следов нет, прокрутка на месте');
    await page.mouse.move(196, 400); await page.mouse.wheel(0, 300); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.scrollY) > 300, 'и страница снова прокручивается');
    await page.context().close();
  })()]));
});

section('v5: вид', async (T, browser, ok) => {
  await Promise.all([['320×568', 320, 568], ['360×640', 360, 640], ['375×667', 375, 667], ['393×852', 393, 852], ['852×393', 852, 393], ['667×375', 667, 375], ['568×320', 568, 320], ['744×1133', 744, 1133], ['834×1194', 834, 1194], ['1194×834', 1194, 834], ['1440×900', 1440, 900]].map(async ([L, w, h]) => {
    const page = await enterApp(T, browser, { viewport: { width: w, height: h } });
    const land = h < 520, big = w >= 700 && h >= 600;
    // шапка и карточки — одна левая граница
    const edge = async (what) => { const [a, b] = [await rect(page, what), await rect(page, '#app')]; return Math.abs(a.left - b.left); };
    ok(await edge('#abTitle') <= 1, `${L}: заголовок — в одну линию с карточками`);
    if (w < 560) {
      const r = await page.evaluate(() => [...document.querySelectorAll('.trow')].map((t) => { const q = (s) => t.querySelector(s).getBoundingClientRect(); return { under: q('.pr').top >= q('.nm').bottom, line: q('.mxs').height < 50 }; }));
      ok(r.every((x) => x.under), `${L}: точки серии — отдельной строкой`);
      ok(r.every((x) => x.line), `${L}: пример темы — в одну строку (${r.map((x, i) => (x.line ? '' : i + 1)).filter(Boolean).join(', ')})`);
    }
    const tops = new Set(), badTitle = [], cut = [], off = [], small = [], order = [];
    for (let id = 1; id <= 15; id++) {
      await page.evaluate((s) => window.__app.seed(s), id * 13 + w);
      await page.click(`.trow[data-topic="${id}"]`); await page.waitForTimeout(360); await still(page); // 360 мс — защита от второго касания
      tops.add(Math.round((await rect(page, '.qcard')).top));
      if (await page.evaluate(() => { const e = document.getElementById('abTitle'); return e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 2; })) badTitle.push(id);
      if (big) {
        // пример 42 px (самые длинные — чуть мельче, чтобы вошли), задача 26, «when x = −3» 30, варианты 27, выражения-варианты 25
        const f = await page.evaluate(() => { const px = (s) => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : 99; }; return [px('.qcard .mx'), px('.qcard .story'), px('.qcard .qx2'), px('.opt'), document.querySelector('.opts').classList.contains('wide')]; });
        if (f[0] < 36 || f[1] < 26 || f[2] < 30 || f[3] < (f[4] ? 25 : 27)) small.push(id + ':' + f);
      }
      if (id === 1 && !land) ok(await edge('#abBack') <= 1, `${L}: «Назад» — в одну линию с карточками`);
      await page.click('.opt[data-opt="0"]'); await still(page);
      tops.add(Math.round((await rect(page, '.qcard')).top + await page.evaluate(() => window.scrollY)));
      const n = await rect(page, '.next');
      if (n.bottom > h - 8) cut.push(`${id}: ${Math.round(n.bottom)}`);
      if (land) {
        const [q, o] = [await rect(page, '.qcard'), await rect(page, '.opts')], bar = await rect(page, '#appbar');
        if (q.top < bar.bottom || o.top < bar.bottom || q.right > o.left || await page.evaluate(() => window.scrollY)) off.push(id);
      }
      if (await page.evaluate(() => !(document.querySelector('.qcard').compareDocumentPosition(document.querySelector('.opts')) & 4))) order.push(id);
      if ([6, 11, 14, 15].includes(id) && [320, 568, 393, 852, 834, 1440].includes(w)) await page.screenshot({ path: path.join(WORK, `v5-${w}-t${id}.png`) });
      await page.click('#abBack');
    }
    ok(tops.size === 1, `${L}: карточка задания всегда на одном месте (${[...tops].join(', ')})`);
    ok(!badTitle.length, `${L}: заголовок темы целиком ${badTitle.join(', ')}`);
    ok(!cut.length, `${L}: после ответа «Дальше» видна целиком ${cut.join('; ')}`);
    ok(!order.length, `${L}: в порядке чтения условие — раньше вариантов`);
    if (big) ok(!small.length, `${L}: задание крупное и помещается, все 15 тем ${small.join('; ')}`);
    if (land) ok(!off.length, `${L}: условие, варианты и «Дальше» на экране вместе ${off.join(', ')}`);
    // «Начать» в миксе
    await page.click('.tab[data-tab="mix"]'); await still(page);
    const [s, t] = [await rect(page, '[data-act="mixstart"]'), await rect(page, '#tabbar')];
    ok(s.top > 56 && s.bottom <= t.top, `${L}: «Начать» в миксе видна сразу (${Math.round(s.bottom)} ≤ ${Math.round(t.top)})`);
    await page.click('[data-act="mixstart"]'); await still(page);
    const mt = new Set();
    for (let i = 0; i < 12; i++) { mt.add(Math.round((await rect(page, '.qcard')).top + await page.evaluate(() => window.scrollY))); await page.click('.opt[data-opt="1"]'); await page.click('#bNext'); await page.waitForTimeout(360); }
    ok(mt.size === 1, `${L}: в миксе карточка тоже не прыгает (${[...mt].join(', ')})`);
    ok(page.errs.length === 0, `${L}: без ошибок JS ${page.errs.join('; ')}`);
    await page.context().close();
  }));
});

// Длинное условие и варианты: ничего не уходит за край, выражения не мельче 21 px; по 120 заданий каждой темы
section('v5: длинные условия', async (T, browser, ok) => {
  await Promise.all([[320, 568], [360, 640], [393, 852], [430, 932], [568, 320], [667, 375], [852, 393], [744, 1133], [1194, 834]].map(async ([w, h]) => {
    const page = await enterApp(T, browser, { viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    const r = await page.evaluate(() => {
      const bad = [], U = window.__app.ui; let min = 99, top = 0;
      window.__app.seed(5);
      for (let id = 1; id <= 15; id++) for (let i = 0; i < 120; i++) {
        U.topic = id; U.view = 'topic'; U.answered = null; newTask(); show();
        const m = document.querySelector('.qcard .mx'), b = document.querySelector('.mxwrap');
        if (m) { min = Math.min(min, parseFloat(getComputedStyle(m).fontSize)); if (b.scrollWidth > b.clientWidth) bad.push(m.textContent); }
        for (const o of document.querySelectorAll('.opt')) if (o.scrollWidth > o.clientWidth + 1) bad.push(o.textContent);
        top = Math.max(top, document.querySelector('.opts').getBoundingClientRect().bottom);
      }
      return { bad, min, top };
    });
    ok(!r.bad.length, `${w}×${h}: условие и варианты видны целиком (не вошло ${r.bad.length}: ${r.bad.slice(0, 2).join(' | ')})`);
    ok(r.min >= 21, `${w}×${h}: пример не мельче 21 px (${r.min})`);
    if (h < 520) ok(r.top <= h, `${w}×${h}: телефон боком — все варианты на экране (${Math.round(r.top)} ≤ ${h})`);
    // повернули телефон — размер подобран заново
    if (w === 393) {
      await page.setViewportSize({ width: 852, height: 393 });
      const fits = () => page.evaluate(() => { const b = document.querySelector('.mxwrap'); return !b || b.scrollWidth <= b.clientWidth; });
      let all = true;
      for (let i = 0; i < 12; i++) { await page.evaluate(() => { window.__app.ui.topic = 6; newTask(); show(); }); await page.setViewportSize(i % 2 ? { width: 852, height: 393 } : { width: 393, height: 852 }); await page.waitForTimeout(60); all = all && await fits(); }
      ok(all, 'телефон повернули — пример снова помещается');
    }
    await page.context().close();
  }));
});

// Полная заставка — раз в день; при остальных запусках в тот же день касание пропускает её сразу
section('v5: заставка раз в день', async (T, browser, ok) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  const tap = () => page.evaluate(() => document.getElementById('splash').classList.contains('tap'));
  await page.goto(T.origin + '/'); await page.waitForTimeout(900);
  ok(!await tap(), 'первый запуск за день: сразу пропустить нельзя');
  await page.goto(T.origin + '/'); await page.waitForFunction(() => document.getElementById('splash').classList.contains('tap'), null, { timeout: 1500 }).catch(() => {});
  ok(await tap() && !await page.evaluate(() => window.__app.splashGone()), 'второй запуск в тот же день: «Коснитесь» сразу, заставка идёт');
  await page.mouse.click(196, 426); await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 1500 }).catch(() => {});
  const t = await page.evaluate(() => performance.now());
  ok(await page.evaluate(() => !document.getElementById('splash')) && t < 4500, `касание сразу открывает приложение (${Math.round(t)} мс)`);
  ok(await page.evaluate(() => !document.getElementById('inLogin').value && window.__app.db().cur === null), 'касание не нажало ничего в приложении');
  await page.goto(T.origin + '/'); await page.waitForFunction(() => window.__app.splashGone(), null, { timeout: 15000 });
  const t2 = await page.evaluate(() => performance.now());
  ok(t2 >= 9990, `без касания второй запуск идёт как раньше, 10 секунд (${Math.round(t2)} мс)`);
  await page.evaluate(() => localStorage.setItem('neg:splashDay', '"2026-01-01"'));
  await page.goto(T.origin + '/'); await page.waitForTimeout(900);
  ok(!await tap(), 'назавтра — снова полная');
  // возврат после обновления в фоне — без заставки, и день он не «тратит»
  await page.evaluate(() => localStorage.removeItem('neg:splashDay'));
  await page.goto(T.origin + '/?app-v=1'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !document.getElementById('splash') && localStorage.getItem('neg:splashDay') === null), 'после обновления в фоне заставки нет, полная ещё впереди');
  ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

section('v5: контраст и плавность', async (T, browser, ok) => {
  await Promise.all(['light', 'dark'].map(async (colorScheme) => {
    const page = await enterApp(T, browser, { colorScheme });
    const ratio = (sel, prop, back) => page.evaluate(([sel, prop, back]) => {
      const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const [a, b] = [lum(getComputedStyle(document.querySelector(sel))[prop]), lum(getComputedStyle(document.querySelector(back)).backgroundColor)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    }, [sel, prop, back]);
    const dot = await ratio('.trow .dots i:not(.on)', 'borderTopColor', '.trow');
    ok(dot >= 3, `${colorScheme}: пустые точки в списке — контраст ${dot.toFixed(2)} ≥ 3`);
    await page.click('.trow[data-topic="1"]');
    const dot2 = await ratio('.dots.big i:not(.on)', 'borderTopColor', 'body');
    ok(dot2 >= 3, `${colorScheme}: пустые точки над заданием — контраст ${dot2.toFixed(2)} ≥ 3`);
    const k = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok));
    await page.click(`.opt[data-opt="${k}"]`);
    const good = await ratio('.fb.ok', 'color', '.fb.ok');
    ok(good >= 4.5, `${colorScheme}: «Верно» — контраст ${good.toFixed(2)} ≥ 4,5`);
    await page.context().close();
  }));
  await Promise.all(['no-preference', 'reduce'].map(async (reducedMotion) => {
    const page = await enterApp(T, browser, { reducedMotion });
    // какие анимации начались от нажатия и сколько длятся
    const moves = (sel) => page.evaluate((s) => { document.querySelector(s).click(); return document.getAnimations().filter((a) => a.effect && a.effect.target).map((a) => ({ on: a.effect.target.id || a.effect.target.className || a.effect.target.tagName, ms: a.effect.getComputedTiming().endTime })); }, sel);
    const calm = reducedMotion === 'reduce', all = [];
    const see = (what, got, want) => { all.push(...got); if (calm) ok(!got.length, `уменьшение движения: ${what} — без анимации (${got.map((x) => x.on).join(', ')})`); else ok(want.every((q) => got.some((x) => q.test(x.on))), `${what} — плавно (${got.map((x) => x.on + ' ' + x.ms).join(', ')})`); };
    see('открыть тему', await moves('.trow[data-topic="1"]'), [/^app$/]);
    const right = () => page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok));
    see('верный ответ', await moves(`.opt[data-opt="${await right()}"]`), [/^fb/, /^next/, /^on$/, /right/]);
    await page.click('#abBack');
    see('открыть окно', await moves('#tMe'), [/^sheet$/, /^veil$/]);
    see('закрыть окно', await moves('[data-act="close"]'), [/sheet sheet-out/, /veil sheet-out/]);
    ok(await page.evaluate(() => document.getElementById('sheet').hidden && !document.getElementById('sheet').innerHTML), 'окно закрыто сразу, анимация — только снимок');
    await page.click('.tab[data-tab="mix"]'); await page.click('[data-act="mixstart"]'); await still(page);
    see('ответ в миксе', await moves('.opt[data-opt="0"]'), [/^fb/, /^I$/]);
    ok(all.every((x) => x.ms <= 200), 'все анимации — не дольше 0,2 с');
    // анимация не мешает: сразу после открытия окна кнопки работают
    await page.click('#abBack');
    ok(await page.evaluate(() => { document.getElementById('tSet').click(); document.querySelector('[data-page="add"]').click(); return !!document.getElementById('inNew'); }), 'во время анимации нажатия работают');
    ok(page.errs.length === 0, 'без ошибок JS ' + page.errs.join('; '));
    await page.context().close();
  }));
});

// ---------- версия 9: языки ----------
const LANGS = ['ru', 'en-GB', 'en-US', 'de', 'fr', 'es', 'zh'];
const HTML = { zh: 'zh-Hans' };
// Все экраны, окна и сообщения подряд, без перезагрузок. Те же экраны умеет показать версия 8 (OLD): фразы у неё в ACC_T, ENTRY_T и CLOUD_ERR; экранов NEW — языков и установки — там нет. → { экран: тексты и подписи }
const WALK = `window.__walk = (fast) => {
  const out = {}, OLD = typeof LANG === 'undefined', E = OLD ? (k, p) => ({ clBad: CODE_BAD, enEmpty: ENTRY_T.empty, enNet: ENTRY_T.errNet, enBusy: ENTRY_T.errBusy, ceCode: CLOUD_ERR.code, ceOff: CLOUD_ERR.off, ceOften: CLOUD_ERR.often, accErrOld: ACC_T.errOld, accErrNet: ACC_T.errNet, accErrBusy: ACC_T.errBusy, accSameCode: ACC_T.sameCode, accErrUnsaved: ACC_T.errUnsaved(2) })[k] : (k, p) => (p ? accSay(k, p) : U(k)), D = dayKey(), n0 = dayNum(D), attrs = ['placeholder', 'aria-label'];
  const dump = (sel) => { const el = document.querySelector(sel); if (!el || el.hidden) return ''; return el.textContent + ' ¦ ' + [...el.querySelectorAll('[placeholder],[aria-label]')].map((x) => attrs.map((a) => x.getAttribute(a) || '').join('')).join(' ¦ '); };
  const snap = (k) => { out[k] = [dump('#abTitle'), dump('#app'), dump('#sheet'), dump('#tabbar')].join(' ‖ '); if (window.__onSnap) window.__onSnap(k); };
  const keep = JSON.stringify(DB), ui = Object.assign({}, UI);
  const p = newProfile('Anna'); p.id = 'pw'; const q = newProfile('Ben'); q.id = 'pq'; p.created = q.created = 300;
  for (const [id, n, ok, st, m] of [[1, 9, 8, 8, n0], [2, 5, 3, 2, 0], [10, 21, 11, 0, 0], [15, 1, 1, 1, 0]]) p.topics[id] = { n, ok, st, m, t: 500000 };
  p.days[D] = { n: 12, ok: 9, s: 600, m: [1], tp: [1, 2, 10, 15] }; p.mixes = [{ d: 350, n: 5, ok: 4, k: ['a'], lv: [1] }, { d: 351, n: 21, ok: 20, k: ['a', 'm'], lv: [1, 2] }];
  store.set('codeHint', 0); DB.profiles = { pw: p, pq: q }; DB.cur = 'pw'; UI.sheet = null;
  UI.tab = 'prog'; show(); snap('программа');
  const drill = (id, view) => { seedRnd(70 + id); UI.view = view; UI.topic = id; UI.task = genTask(id, null, null); UI.shownAt = Date.now(); };
  const right = () => UI.task.opts.findIndex((x) => x.ok), miss = () => UI.task.opts.findIndex((x) => !x.ok);
  const wrong = [];
  for (const t of TOPICS) {
    drill(t.id, 'topic'); UI.answered = null; show(); snap('тема ' + t.id);
    wrong.push({ q: UI.task.story || UI.task.q, x: UI.task.x, x2: UI.task.x2 || '', your: UI.task.opts[miss()].h, right: UI.task.opts[right()].h, topic: t.id });
    if (fast && ![1, 14, 15].includes(t.id)) continue;
    UI.answered = { i: right(), ok: true, mastered: false, st: 3, prevSt: 2, wasMastered: false }; show(); snap('верно ' + t.id);
    UI.answered = { i: miss(), ok: false, mastered: false, st: 0, prevSt: 2, wasMastered: false }; show(); snap('неверно ' + t.id);
    UI.answered = { i: right(), ok: true, mastered: true, st: 7, prevSt: 6, wasMastered: false }; show(); snap('освоена ' + t.id);
  }
  p.run = { n: 5, i: 2, ok: 1, k: ['a'], lv: [1, 2, 3, 4], wrong: wrong.slice(0, 1), last: 3 };
  drill(13, 'mixrun'); UI.answered = null; show(); snap('микс: задание');
  p.run.i = 5; UI.answered = { i: right(), ok: true, mastered: false, st: 3, prevSt: 2, wasMastered: false }; show(); snap('микс: последнее');
  UI.answered = null; UI.view = null; UI.tab = 'mix'; p.run.i = 3; show(); snap('микс: незаконченный');
  p.run = null; show(); snap('микс'); p.mix.lv = [4]; show(); snap('микс: уровень 4'); p.mix.lv = []; show(); snap('микс: пусто'); p.mix.lv = [2]; p.mix.k = ['w']; show(); snap('микс: таких нет'); p.mix.lv = [1, 2, 3, 4]; p.mix.k = KIND_IDS.slice(); for (let i = 1; i < 10; i++) { drill(15, 'topic'); seedRnd(i); UI.task = genTask(15, null, null); show(); snap('задача ' + i); } UI.view = null; UI.tab = 'mix';
  UI.view = 'mixres';
  for (const [k, r] of [['ошибки', { n: 20, i: 15, ok: 0, wrong }], ['чисто', { n: 5, i: 5, ok: 5, wrong: [] }], ['нет ответов', { n: 5, i: 0, ok: 0, wrong: [] }]]) { UI.mixRes = r; show(); snap('итог: ' + k); }
  UI.view = null; UI.tab = 'prog'; show();
  const sheet = (k, kind, data) => { UI.sheet = { kind, data: data || {} }; document.querySelector('#sheet').hidden = false; refreshSheet(); snap(k); };
  sheet('код', 'paste');
  const good = packProfile(p), errs = ['—', 'NEG1.AB', 'NEG1.' + 'A'.repeat(30), good.slice(0, -9)];
  for (const [i, c] of errs.entries()) { let err = ''; try { unpackCode(c); } catch (e) { err = e.message; } sheet('код: ошибка ' + i, 'paste', { text: c, err }); }
  const c2 = unpackCode(good); sheet('код: тот же', 'paste', { prof: c2 }); const c3 = unpackCode(good); c3.name = 'Carl'; sheet('код: новый', 'paste', { prof: c3 });
  out['отчёт'] = reportText(p); sheet('отправить', 'copy', { text: 'NEG1.x' });
  {
    const D7 = dayNum(dayKey()), L3 = { 1: { n: 21, ok: 13, day: D7 }, 2: null, 3: { n: 5, ok: 4, day: 350 } }, CODE = 'ABCD2345', keepEntry = ENTRY, keepFirst = !OLD && LANG.first;
    const cloud = (acc, code) => ({ code: code || CODE, acc, home: acc, dev: 'a'.repeat(20), own: emptySlice(), base: null, paste: null, at: Date.UTC(2026, 11, 20, 4, 5), err: '', dirty: false });
    // вход
    const ps = DB.profiles; UI.sheet = null; document.querySelector('#sheet').hidden = true; DB.cur = null; UI.view = null;
    const entry = (k, e, err) => { ENTRY = Object.assign({ step: 'code', text: '', code: null, list: null, accs: [], name: '' }, e); entryErr = err || ''; show(); snap('вход: ' + k); };
    if (!OLD) { /* NEW */ LANG.first = true; entry('языки', { step: 'lang' }); LANG.first = keepFirst;
    entry('установка', { step: 'install' }); INST.done = true; entry('установлено', { step: 'install' }); INST.done = false; }
    entry('код', {}); for (const x of ['clBad', 'enEmpty', 'enNet', 'enBusy', 'ceCode', 'ceOff', 'ceOften']) entry(x, { text: 'ABCD-2345' }, OLD ? E(x) : x);
    entryWait = true; entry('проверка', { text: 'ABCD-2345' }); entryWait = false;
    entry('аккаунты', { step: 'acc', code: CODE, list: L3 }); entry('аккаунты пусты', { step: 'acc', code: CODE, list: { 1: null, 2: null, 3: null } });
    entry('имя', { step: 'name' }); entry('имя: аккаунт', { step: 'name', code: CODE, accs: [2] }); entry('имя: три аккаунта', { step: 'name', code: CODE, accs: [1, 2, 3], name: 'Anna' });
    ENTRY = keepEntry; entryErr = ''; DB.profiles = ps; DB.cur = 'pw';
    // главный экран: подсказка и аккаунт
    store.set('codeHint', 1); show(); snap('подсказка'); store.set('codeHint', 0);
    for (const a of ACCS) { p.cloud = cloud(a); show(); snap('главный: аккаунт ' + a); if (a === 2) out['отчёт: аккаунт'] = reportText(p); } delete p.cloud; show();
    // «Ученик»
    sheet('ученик', 'me'); sheet('ученик: имя', 'me', { rename: true }); sheet('ученик: ошибка', 'me', { text: 'ABC', err: linkErr('net') }); UI.linking = true; sheet('ученик: проверка', 'me', { text: 'ABCD-2345' }); UI.linking = false;
    p.left = 2; sheet('ученик: отключён', 'me'); delete p.left;
    p.cloud = cloud(1); accLists[CODE] = L3; sheet('ученик: аккаунты', 'me'); q.cloud = cloud(2, 'EFGH6789'); const z = newProfile('Ben'); z.id = 'pz'; z.cloud = cloud(3, 'EFGH6789'); DB.profiles.pz = z; sheet('ученик: другие', 'me'); delete q.cloud; delete DB.profiles.pz;
    meWait = true; sheet('ученик: открываю', 'me', { wait: 2 }); meWait = false; delete accLists[CODE]; accFail = true; sheet('ученик: список не пришёл', 'me'); accFail = false;
    for (const e of ['accErrOld', 'accErrNet', 'accErrBusy']) sheet('ученик: ' + e, 'me', { err: E(e) }); sheet('ученик: не сохранён', 'me', { err: E('accErrUnsaved', { a: 2 }) });
    for (const e of ['net', 'code', 'off', 'devices', 'often', 'busy']) { p.cloud.err = e; sheet('облако: ' + e, 'me'); } p.cloud.err = ''; p.cloud.dirty = true; sheet('облако: сохраняю', 'me'); p.cloud.dirty = false;
    // «Настройки»
    sheet('настройки', 'settings'); for (const d of [{}, { show: true }, { other: true }, { other: true, err: E('accSameCode'), text: 'ABCD-2345' }, { off: true }]) sheet('настройки: код ' + JSON.stringify(d), 'settings', Object.assign({ page: 'code' }, d));
    const old = p.cloud; delete p.cloud; sheet('настройки: кода нет', 'settings', { page: 'code' }); for (const g of ['move', 'add', 'copies'].concat(OLD ? [] : 'install')) sheet('настройки: ' + g, 'settings', { page: g });
    store.set('bak', ['копия за день', 'перед загрузкой кода', 'перед подключением облака', 'перед сменой аккаунта', 'перед возвратом копии'].map((why, i) => ({ at: Date.UTC(2026, 10, 3, 4, 5) + i * 864e5, why, db: DB }))); sheet('настройки: копии', 'settings', { page: 'copies' }); store.del('bak');
    DB.cur = null; sheet('настройки: без профиля', 'settings'); DB.cur = 'pw';
    // выбор аккаунта: в профиле есть прогресс, пусто, другой код, отключён, уже открыт
    const pick = (k, d) => sheet('аккаунт: ' + k, 'acc', Object.assign({ pid: 'pw', code: CODE, list: L3, step: 'pick' }, d)); pick('выбор'); pick('выбор: пустой профиль', { pid: 'pq' });
    for (const a of ACCS) pick('добавится ' + a, { step: 'sure', acc: a }); p.left = 1; pick('отдельно', { step: 'sure', acc: 2 }); delete p.left;
    p.cloud = cloud(1, 'EFGH6789'); p.run = { n: 5, i: 2, ok: 1, k: ['a'], lv: [1], wrong: [], last: 1 }; pick('другой код'); for (const a of [2, 3]) pick('перейдёт ' + a, { step: 'sure', acc: a }); p.run = null;
    p.cloud = cloud(1); pick('занят', { pid: 'pq', err: OLD ? ACC_T.errTaken(cloudTwin(CODE, 1).name, 1) : takenErr(CODE, 1) }); pick('ещё', { step: 'more' }); UI.linking = true; pick('ждём', { step: 'more' }); UI.linking = false; delete p.cloud;
    sheet('код: это личный', 'paste'); readCode('ABCD-2345'); snap('код: это личный');
    // установка
    if (!OLD) for (const steps of Object.keys(STEPS).concat('prompt', 'installed')) for (const pre of [null, 'openSafari', 'openChrome', 'openChromeEdge']) { document.querySelector('#sheet').innerHTML = installHtml({ type: 'phone', steps, pre }); if (!pre || steps === 'iphone') snap('установка: ' + steps + ' ' + pre); }
  }
  UI.sheet = null; document.querySelector('#sheet').hidden = true; document.querySelector('#sheet').innerHTML = '';
  Object.assign(UI, ui); DB = Object.assign(DB, JSON.parse(keep)); saveDb(); show();
  return out;
};`;
const openApp = async (T, browser, opt) => { // без заставки: appUpdated, как после обновления в фоне
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', viewport: { width: 393, height: 852 } }, opt));
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e)));
  await page.goto(T.origin + '/?app-v=x'); await page.evaluate(WALK);
  return page;
};

section('v9: тексты как в версии 8', async (T, browser, ok) => {
  const old = git('show', V8 + ':index.html');
  if (!old) { ok(false, 'в истории нет коммита с версией 8 (' + V8 + '): нужна полная история, git fetch --unshallow'); return; }
  T.files.set('/v8/', old); // тот же адрес — то же хранилище
  const now = await openApp(T, browser), was = await now.context().newPage(); was.errs = []; was.on('pageerror', (e) => was.errs.push(String(e)));
  await was.goto(T.origin + '/v8/?app-v=x'); await was.evaluate(WALK);
  // «Настройки»: новый верх (языки, установка) не сравниваем — убираем его перед снимком
  await now.evaluate(() => { const real = refreshSheet; refreshSheet = () => { real(); if (UI.sheet && UI.sheet.kind === 'settings' && !UI.sheet.data.page) document.querySelectorAll('#sheet .langs, #sheet [data-act="install"], #sheet .inst-ok').forEach((x) => (x.closest('.card') || x).remove()); }; });
  const a = await was.evaluate(() => window.__walk()), b = await now.evaluate(() => window.__walk());
  // номер версии другой; в «Настройках» без ученика теперь нет «Дополнительно» — так в общем файле 46-settings.js
  const norm = (s) => s.replace(/NEG1\.[\w-]{20,}/g, 'КОД').replace(/Версия \d+/g, 'ВЕРСИЯ');
  a['настройки: без профиля'] = a['настройки: без профиля'].replace(/Дополнительно.*?(?=Версия)/, '');
  // «Разница температур»: в версии 9 тёплый город — от 20 °C, числа другие. На экранах, где она показана, сравниваем без чисел
  const warm = Object.keys(a).filter((k) => /At midday the temperature/.test(a[k])), same = (k) => { const x = norm(a[k]), y = norm(b[k] || ''), z = (s) => s.replace(/−?\d+/g, '#'); return x === y || (warm.includes(k) && z(x) === z(y)); };
  ok(warm.length < Object.keys(a).length / 4, `экранов, где числа не сравниваются: ${warm.length}`);
  const diff = Object.keys(a).filter((k) => !same(k));
  ok(Object.keys(a).length > 130, `экранов и окон для сравнения: ${Object.keys(a).length}`);
  ok(!diff.length, 'русский интерфейс и задания English (UK): каждая буква на всех экранах, в окнах и в отчёте — как в версии 8' + (diff.length ? ' — ' + diff.length + ': ' + diff.slice(0, 6).map((k) => `${k}\n      было  ${norm(a[k]).slice(0, 700)}\n      стало ${norm(b[k] || '').slice(0, 700)}`).join('\n') : ''));
  ok(!now.errs.length && !was.errs.length, 'без ошибок JS ' + now.errs.join('; ') + was.errs.join('; '));
  await now.context().close();
});

section('v9: 49 пар языков', async (T, browser, ok) => {
  const page = await openApp(T, browser);
  const report = await page.evaluate(() => window.__walk(true)['отчёт']);
  let screens = 0; const bad = [];
  for (const ui of LANGS) for (const task of LANGS) {
    const r = await page.evaluate(([ui, task]) => {
      LANG.ui = ui; LANG.task = task; drawLang();
      const o = window.__walk(ui !== 'ru' && ui !== 'de'), out = [];
      for (const k in o) {
        if (/^отчёт/.test(k)) continue;
        const t = o[k].replace(/Русский/g, '');
        if (/\[[\w. ]+\]|\{\w+\}|undefined|NaN/.test(t)) out.push(k + ': дыра ' + t.match(/.{0,30}(\[[\w. ]+\]|\{\w+\}|undefined|NaN).{0,20}/)[0]);
        if (ui !== 'ru' && task !== 'ru' && /[а-яё]/i.test(t)) out.push(k + ': кириллица «' + t.match(/.{0,20}[а-яё]+.{0,20}/i)[0] + '»');
        if (ui !== 'zh' && task !== 'zh' && /[\u3400-\u9fff]/.test(t.replace(/中文/g, ''))) out.push(k + ': иероглифы');
        if (L10N.rules[task].mul !== '×' && /[×÷]/.test(t)) out.push(k + ': чужой знак «' + t.match(/.{0,20}[×÷].{0,20}/)[0] + '»');
      }
      if (!o['отчёт: аккаунт'].startsWith('Negative Numbers — Anna\nАккаунт: Домашка.\nСегодня, ')) out.push('отчёт с аккаунтом: ' + o['отчёт: аккаунт'].slice(0, 80));
      return { n: Object.keys(o).length, out, report: o['отчёт'], html: document.documentElement.lang, q: document.documentElement.lang };
    }, [ui, task]);
    screens += r.n;
    r.out.forEach((x) => bad.push(`${ui}/${task} ${x}`));
    if (r.report !== report) bad.push(`${ui}/${task}: отчёт изменился`);
    if (r.html !== (HTML[ui] || ui)) bad.push(`${ui}: язык страницы ${r.html}`);
  }
  ok(!bad.length, `49 пар: ${screens} экранов без дыр, чужих букв и чужих знаков, отчёт всегда русский` + (bad.length ? ` — ${bad.length}: ` + bad.slice(0, 8).join('\n      ') : ''));
  ok(/^Negative Numbers — Anna\nСегодня, /.test(report) && /Темы: .*Сложение и вычитание/.test(report), 'отчёт — по-русски');
  const miss = await page.evaluate(() => L10N.missing);
  ok(!miss.length, 'ни одна фраза не потерялась ' + miss.join(', '));
  ok(!page.errs.length, 'без ошибок JS ' + page.errs.join('; '));
  await page.context().close();
});

section('v9: первый запуск', async (T, browser, ok) => {
  const cases = [['ru-RU', 'ru'], ['en-AU', 'en-GB'], ['en-US', 'en-US'], ['de-DE', 'de'], ['fr-FR', 'fr'], ['es-ES', 'es'], ['zh-CN', 'zh'], ['id-ID', 'en-GB']];
  await Promise.all(cases.map(async ([locale, id]) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, locale, setup: false, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(T.origin + '/');
    const sp = await page.evaluate(() => [document.getElementById('spSub').textContent, document.querySelector('.sp-tap').textContent, T('splash'), U('splashTap'), LANG.ui, LANG.task, LANG.first]);
    ok(sp[0] === sp[2] && sp[1] === sp[3] && sp[4] === id && sp[5] === id && sp[6], `${locale}: заставка и первый запуск — ${id}`);
    ok(await page.evaluate(() => window.appBusy()), `${locale}: на первом запуске обновление ждёт`);
    await noSplash(page);
    const h1 = () => page.textContent('#app h1');
    ok(await step(page) === 'lang' && await h1() === await page.evaluate(() => U('pickLang')) && await page.isHidden('#tSet') && await page.isHidden('#tabbar'), `${locale}: сначала выбор языков`);
    await page.keyboard.press('Escape'); ok(await step(page) === 'lang', `${locale}: выбор языков Escape не закрывает`);
    await layoutOk(ok, page, `${locale}: выбор языков`, 393);
    await page.screenshot({ path: path.join(WORK, `first-${id}-1.png`) });
    if (locale === 'de-DE') { // закрыли, не дойдя до конца, — в следующий раз выбор языков снова
      await page.reload(); await noSplash(page);
      ok(await step(page) === 'lang', 'закрыли до «Дальше» — выбор языков снова');
      await page.click('.lang[data-which="ui"][data-lang="fr"]');
      ok(await h1() === await page.evaluate(() => L10N.dict.fr.pickLang) && await page.evaluate(() => LANG.task === 'de'), 'язык интерфейса сменился сразу, язык заданий прежний');
    }
    await page.click('[data-act="langnext"]');
    ok(await step(page) === 'install' && await page.isVisible('.steps') && await h1() === await page.evaluate(() => U('instTitle')), `${locale}: потом установка`);
    await layoutOk(ok, page, `${locale}: установка`, 393);
    await page.screenshot({ path: path.join(WORK, `first-${id}-2.png`) });
    if (locale === 'fr-FR') { await page.reload(); await noSplash(page); ok(await step(page) === 'install', 'закрыли на установке — продолжили с неё, языки второй раз не спрашивает'); }
    if (locale === 'es-ES') { // поставили прямо здесь
      await page.evaluate(() => { INST.done = true; canInstall(); }); ok(await page.isVisible('.inst-ok') && await page.textContent('[data-act="installnext"]') === await page.evaluate(() => U('goOn')), 'поставили — «установлено» и кнопка «Дальше»');
    }
    await page.click('[data-act="installnext"]');
    ok(await step(page) === 'code' && await page.textContent('.entry h3') === await page.evaluate(() => U('enCodeTitle')), `${locale}: потом личный код`);
    await page.screenshot({ path: path.join(WORK, `first-${id}-3.png`) });
    await page.click('[data-act="nocode"]'); ok(await step(page) === 'name', `${locale}: кода нет — сразу имя`);
    await page.fill('#inName', 'Anna'); await page.click('[data-act="start"]');
    const keys = await page.evaluate(() => ['setup', 'langUi', 'langTask'].map((k) => JSON.parse(localStorage.getItem('neg:' + k))));
    ok(eq(keys, ['done', locale === 'de-DE' ? 'fr' : id, id]), `${locale}: выбор запомнен (${keys})`);
    await page.reload(); await noSplash(page);
    ok(!await page.isVisible('#sheet') && await page.isVisible('.topics'), `${locale}: второй раз экранов первого запуска нет`);
    ok(!errs.length, `${locale}: без ошибок JS ${errs.join('; ')}`);
    await ctx.close();
  }));
});

section('v9: смена языка посреди задания', async (T, browser, ok) => {
  const page = await enterApp(T, browser);
  const state = () => page.evaluate(() => JSON.stringify([UI.view, UI.topic, UI.task, UI.answered, me()]));
  const change = async (ui, task, what) => {
    const was = await state(), opts = await page.evaluate(() => [...document.querySelectorAll('.opt .ov')].map((x) => x.innerHTML).join('|'));
    await page.click('#tSet'); await still(page);
    await page.click(`.lang[data-which="ui"][data-lang="${ui}"]`); await page.click(`.lang[data-which="task"][data-lang="${task}"]`);
    ok(await page.evaluate(([u, t]) => LANG.ui === u && LANG.task === t && document.querySelector('#sheet h2').textContent === L10N.dict[u].settings && document.activeElement.dataset.lang === t, [ui, task]), `${what}: окно настроек сменило язык сразу`);
    await page.click('.sh-x'); await still(page);
    ok(await state() === was, `${what} → ${ui}/${task}: задание, ответ и прогресс те же`);
    ok(await page.evaluate(() => [...document.querySelectorAll('.opt .ov')].map((x) => x.innerHTML).join('|')) === opts, `${what}: варианты те же и на тех же местах`);
    ok(await page.evaluate(([u, t]) => { const q = document.querySelector('.qtext'); return q.textContent === taskQ(UI.task.q) && q.lang === L10N.html(t) && plain(document.querySelector('.qcard .mx').innerHTML) === plain(taskX(UI.task.x)) && document.documentElement.lang === L10N.html(u); }, [ui, task]), `${what}: формулировка и знаки — ${task}`);
  };
  await page.click('.trow[data-topic="13"]'); await still(page);
  await change('de', 'de', 'без ответа'); await change('zh', 'fr', 'без ответа');
  const k = await page.evaluate(() => UI.task.opts.findIndex((x) => !x.ok));
  await page.click(`.opt[data-opt="${k}"]`); await still(page);
  await change('es', 'ru', 'с ответом');
  ok(await page.textContent('.fb.no') === await page.evaluate(() => U('fbNo').replace(/<[^>]*>/g, '')), 'сообщение об ошибке — на новом языке');
  await page.waitForTimeout(400); await page.click('#bNext'); await still(page);
  ok(await page.evaluate(() => UI.answered === null && me().topics[13].n === 1), 'дальше — новое задание, ответ посчитан один раз');
  await page.click('#abBack'); await page.click('.tab[data-tab="mix"]'); await page.click('[data-act="mixstart"]'); await still(page);
  await page.evaluate(() => { seedRnd(9); UI.task = genTask(12, null, null); window.__q = UI.task.q; show(); });
  await change('en-US', 'zh', 'микс');
  const w = await page.evaluate(() => UI.task.opts.findIndex((x) => !x.ok));
  await page.click(`.opt[data-opt="${w}"]`); await page.waitForTimeout(400); await page.click('#abBack'); await page.click('[data-act="mixdrop"]'); await still(page);
  ok(await page.evaluate(() => { const m = document.querySelector('.mist .q span'); return m && m.textContent === taskText(UI.mixRes.wrong[0].q) && UI.mixRes.wrong[0].q === window.__q; }), 'ошибки микса показаны на языке заданий, в памяти — как в версии 8');
  await page.reload(); await noSplash(page);
  ok(await page.evaluate(() => LANG.ui === 'en-US' && LANG.task === 'zh' && document.querySelector('.tab span').textContent === 'Topics'), 'после перезапуска языки те же');
  await openSet(page, 'add'); await page.fill('#inNew', 'Ben'); await page.click('[data-act="addok"]');
  ok(await page.evaluate(() => me().name === 'Ben' && LANG.ui === 'en-US' && LANG.task === 'zh'), 'выбор языков — на всё устройство, а не на ученика');
  // задача: текст и единицы переводятся на месте, варианты стоят там же
  await page.evaluate(() => { me().topics = {}; UI.view = 'topic'; UI.topic = 15; let s = 1; do { seedRnd(s++); UI.task = genTask(15, null, null); } while (!/°C/.test(UI.task.story)); UI.answered = null; show(); });
  const story = await page.evaluate(() => UI.task.story), marks = {};
  for (const id of LANGS) {
    await page.click('#tSet'); await page.click(`.lang[data-which="task"][data-lang="${id}"]`); await page.click('.sh-x'); await still(page);
    marks[id] = await page.evaluate(() => [document.querySelector('.story').textContent, document.querySelector('.story').lang, [...document.querySelectorAll('.opt .ov')].map((x) => parseInt(x.textContent.replace('−', '-'))).join(), document.querySelector('.opt .ov').textContent]);
  }
  ok(marks['en-GB'][0] === story && new Set(LANGS.map((id) => marks[id][0])).size === 7 && new Set(LANGS.map((id) => marks[id][2])).size === 1, 'задача на семи языках: текст свой, числа в вариантах и их места те же, на английском (UK) — как в версии 8');
  ok(/°F$/.test(marks['en-US'][3]) && LANGS.every((id) => id === 'en-US' || /°C$/.test(marks[id][3])), 'единицы: °F только в English (US)');
  // стартовый экран: имя, которое уже набрали, не пропадает
  const two = await enterApp(T, browser); await two.evaluate(() => { DB.cur = null; ENTRY = null; show(); });
  await two.fill('#inLogin', 'abc'); await two.click('[data-act="login"]'); await two.click('#tSet'); ok(await two.locator('[data-act="setpage"]').count() === 0 && await two.isVisible('#sheet .seg'), 'во время входа в «Настройках» — языки, тема и установка, без «Дополнительно»');
  await two.click('.lang[data-which="ui"][data-lang="fr"]');
  ok(await two.inputValue('#inLogin') === 'abc' && await two.textContent('.entry .fb.no') === await two.evaluate(() => U('clBad')), 'язык сменили на экране с ошибкой: набранное на месте, ошибка — на новом языке');
  await two.click('#sheet [data-act="close"]'); await two.click('[data-act="nocode"]'); await two.fill('#inName', 'Carl'); await two.click('#tSet'); await two.click('.lang[data-which="ui"][data-lang="es"]');
  ok(await two.inputValue('#inName') === 'Carl', 'набранное имя остаётся');
  ok(!page.errs.length && !two.errs.length, 'без ошибок JS ' + page.errs.concat(two.errs).join('; '));
  await page.context().close(); await two.context().close();
});

// Настоящая версия 8 на устройстве → версия 9: прогресс, аккаунты, облако и языки те же; язык устройства — немецкий
if (!SYNC) section('v9: переход с версии 8', async (T, browser, ok) => {
  const page8 = git('show', V8 + ':index.html'); if (!page8) { ok(false, 'в истории нет версии 8 (' + V8 + ')'); return; }
  const now = T.files.get('/'), all = (page) => page.evaluate(() => JSON.stringify(Object.values(window.__app.db().profiles).map((p) => [p.id, p.name, p.topics, p.days, p.mixes, p.run, p.left, p.off, p.imp, p.cloud && [p.cloud.code, p.cloud.acc, p.cloud.home, p.cloud.dev, p.cloud.own, p.cloud.base, p.cloud.paste]]).concat(window.__app.db().cur)));
  const screen = (page) => page.evaluate(() => document.getElementById('app').textContent);
  T.files.set('/', page8);
  const eight = async (accs) => { // accs — подключённые аккаунты; пусто — без кода
    const sync = fakeSync(CODES.slice(0, 2)), page = await accPage(T, browser, sync, { setup: false, locale: 'de-DE' }); page.sync = sync;
    if (accs.length) { await login(page, CODES[0]); await page.click(`[data-acc="${accs[0]}"]`); } else await page.click('[data-act="nocode"]');
    await page.fill('#inName', 'Аня'); await page.click('[data-act="start"]'); await page.solve(1, 2);
    for (const a of accs.slice(1)) { await page.sw(a); await page.solve(a, a); }
    if (accs.length) await page.saved();
    return page;
  };
  const [cloud3, local, unsent, off] = await Promise.all([[1, 2, 3], [], [2], [1]].map(eight));
  unsent.st.net = false; await unsent.solve(15, 3);
  await openSet(off, 'code'); await off.click('[data-act="codeoffask"]'); await off.click('[data-act="codeoff"]'); await off.click('#sheet [data-act="close"]'); await off.solve(3, 2);
  // без кода: незаконченный микс с ошибкой в задаче — итог должен прочитаться и на другом языке
  await local.evaluate(() => { const p = me(); seedRnd(3); const t = genTask(15, null, null); p.run = { n: 5, i: 1, ok: 0, k: ['w'], lv: [4], wrong: [{ q: t.story, x: '', x2: '', your: t.opts.find((x) => !x.ok).h, right: t.opts.find((x) => x.ok).h, topic: 15 }], last: 15 }; saveDb(); show(); });
  await again(T, local); // незаконченный микс — запуск на вкладке «Микс»
  const pages = [cloud3, local, unsent, off], names = ['облако, три аккаунта', 'без облака', 'есть неотправленное', 'код отключён'];
  const was = await Promise.all(pages.map(all)), seen = await Promise.all(pages.map(screen));
  ok(await cloud3.list() === 'Аня1:2 Аня2:2 Аня3:3' && /"off":|\{"acc"|"tag"/.test(was[3]) && await unsent.evaluate(() => window.__app.me().cloud.dirty), 'версия 8 подготовлена: ' + await cloud3.list());
  T.files.set('/', now);
  await Promise.all(pages.map((p) => again(T, p)));
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    ok(await all(p) === was[i], names[i] + ': профили, числа, подключение и номер устройства прежние');
    { const s = await screen(p); ok(s === seen[i], names[i] + ': главный экран — буква в букву' + (s === seen[i] ? '' : '\n было ' + seen[i] + '\n стало ' + s)); }
    ok(await p.evaluate(() => document.querySelector('meta[name="app-version"]').content === '9' && LANG.ui === 'ru' && LANG.task === 'en-GB' && !LANG.first && ENTRY === null && !document.querySelector('.langs')), names[i] + ': интерфейс русский, задания English (UK), экрана языков нет');
  }
  unsent.st.net = true; await unsent.evaluate(() => window.dispatchEvent(new Event('online'))); await unsent.saved();
  const srv = (p) => p.sync.handle(JSON.stringify({ code: CODES[0], app: 'neg' }), true).json.acc;
  ok(srv(unsent)[2].n === 5, 'неотправленное ушло один раз: 5 заданий');
  await off.code(CODES[0]); await off.pick(1); if (await off.locator('[data-act="accgo"]').count()) await off.act('accgo'); await off.saved();
  ok(srv(off)[1].n === 4 && await off.list() === 'Аня1:4', 'отключённый код ввели снова: 4 задания, не потерялось и не удвоилось ' + srv(off)[1].n);
  await cloud3.sw(1); ok(await cloud3.who() === 'АняНа уроке' && srv(cloud3)[1].n === 2 && srv(cloud3)[2].n === 2 && srv(cloud3)[3].n === 3, 'три аккаунта: переключаются, на сервере столько же');
  await local.evaluate(() => { LANG.task = 'de'; UI.tab = 'mix'; show(); }); await local.click('[data-act="mixdrop"]'); await still(local);
  ok(await local.evaluate(() => { const w = UI.mixRes.wrong[0], s = document.querySelector('.mist .q span').textContent; return s === taskStory(w.q) && s !== w.q && document.querySelector('.mist .r').textContent === plain(taskOpt(w.right)); }), 'ошибка из сохранения версии 8 читается на другом языке заданий');
  for (const p of pages) { ok(!p.errs.length, 'без ошибок JS ' + p.errs.join('; ')); await p.context().close(); }
});

// Версию 8 обновили в фоне посреди задания: задача и подстановка на экране те же
section('v9: обновление версии 8 посреди задания', async (T, browser, ok) => {
  const oldPage = git('show', V8 + ':index.html'), oldSw = git('show', V8 + ':sw.js');
  if (!oldPage || !oldSw) { ok(false, 'в истории нет версии 8'); return; }
  await Promise.all([14, 15, 7].map(async (id) => {
    const T2 = await newSite(); T2.files.set('/', oldPage); T2.files.set('/sw.js', oldSw);
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, setup: false, locale: 'de-DE' });
    const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(T2.origin + '/'); await controlled(page); await noSplash(page);
    await page.click('[data-act="nocode"]'); await page.fill('#inName', 'Аня'); await page.click('[data-act="start"]');
    await page.click(`.trow[data-topic="${id}"]`); await still(page);
    if (id === 7) { await page.click('.opt[data-opt="0"]'); await still(page); }
    const text = () => page.evaluate(() => document.getElementById('app').textContent), db = () => page.evaluate(() => localStorage.getItem('neg:db'));
    const was = await text(), wasDb = await db();
    ok(await update(T2, page, '/', 2), `тема ${id}: обновилось в фоне`);
    ok(await text() === was && await db() === wasDb, `тема ${id}: задание и прогресс те же, буква в букву`);
    const same = () => page.evaluate(() => LANG.ui === 'ru' && LANG.task === 'en-GB' && !LANG.first && document.getElementById('sheet').hidden && localStorage.getItem('neg:setup') === '"done"');
    ok(await same(), `тема ${id}: языки прежние, экранов первого запуска нет`);
    await page.reload(); await skipSplash(page); ok(await same() && await page.isVisible('.topics'), `тема ${id}: и после перезапуска`);
    ok(!errs.length, 'без ошибок JS ' + errs.join('; ')); await ctx.close(); T2.close();
  }));
  // версия 8 закрыта, новая открылась сразу; на устройстве — только след заставки, без ученика; на том же адресе — другие тренажёры
  for (const [what, keys] of [['видели только заставку', { 'neg:splash': '2' }], ['остановились на входе', { 'neg:entry': '{"step":"code","text":"abc","code":null,"list":null,"accs":[],"name":""}' }], ['чужие приложения', { 'frc:db': '{}' }]]) {
    const c = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, setup: false, locale: 'fr-FR' });
    await c.addInitScript((d) => { if (!localStorage.length) for (const k in d) localStorage.setItem(k, d[k]); }, keys);
    const p = await c.newPage(); await p.goto(T.origin + '/');
    const r = await p.evaluate(() => [LANG.ui, LANG.task, LANG.first]);
    ok(eq(r, what === 'чужие приложения' ? ['fr', 'fr', true] : ['ru', 'en-GB', false]), `запуск со значка, ${what}: ${r}`);
    await c.close();
  }
});

section('v9: установка', async (T, browser, ok) => {
  const page = await openApp(T, browser);
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ', AND = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) ', WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ';
  const SAF = 'Version/18.0 Mobile/15E148 Safari/604.1', CHR = 'Chrome/130.0.0.0 Safari/537.36';
  const table = [
    ['iPhone, Safari', { ua: IOS + SAF }, 'iphone', null], ['iPhone, Chrome', { ua: IOS + 'CriOS/130.0 Mobile/15E148 Safari/604.1' }, 'iphone', 'openSafari'], ['iPhone, Telegram', { ua: IOS + 'Mobile/15E148' }, 'inapp', null],
    ['iPad, Safari', { ua: MAC + 'Version/18.0 Safari/605.1.15', touch: 5 }, 'ipad', null], ['Mac, Safari', { ua: MAC + 'Version/18.0 Safari/605.1.15', touch: 0 }, 'mac', null],
    ['Android, Chrome', { ua: AND + 'Chrome/130.0.0.0 Mobile Safari/537.36' }, 'android', null], ['Android, Samsung', { ua: AND + 'SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36' }, 'android', 'openChrome'], ['Android, приглашение', { ua: AND + CHR, prompt: true }, 'prompt', null],
    ['Windows, Chrome', { ua: WIN + CHR }, 'chrome', null], ['Windows, Edge', { ua: WIN + CHR + ' Edg/130.0.0.0' }, 'edge', null], ['Windows, Firefox', { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0' }, 'chrome', 'openChromeEdge'],
    ['уже установлено', { ua: IOS + SAF, standalone: true }, 'installed', null],
  ];
  for (const [what, env, steps, pre] of table) { const r = await page.evaluate((e) => deviceOf(e), env); ok(r.steps === steps && r.pre === pre, `${what}: ${r.steps} ${r.pre}`); }
  // приглашение браузера: кнопка «Установить», после согласия — «установлено»
  await page.evaluate(() => { setPage('install'); const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__asked = 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  ok(await page.isVisible('[data-act="doinstall"]'), 'браузер умеет ставить сам — кнопка «Установить»');
  await page.click('[data-act="doinstall"]'); await page.waitForSelector('.inst-ok');
  ok(await page.evaluate(() => window.__asked === 1), 'приглашение показано, после согласия — «Приложение установлено»');
  await page.click('[data-act="setback"]');
  ok(await page.isVisible('.langs') && await page.isVisible('.inst-ok') && !await page.isVisible('[data-act="install"]'), 'в настройках вместо кнопки установки — «установлено»');
  ok(!page.errs.length, 'без ошибок JS ' + page.errs.join('; '));
  await page.context().close();
});

for (const [w, h] of QUICK ? [[320, 568]] : [[320, 568], [360, 640], [393, 852], [852, 393], [834, 1194]]) {
  section(`v9: вид ${w}×${h}`, async (T, browser, ok) => {
    const page = await openApp(T, browser, { viewport: { width: w, height: h }, colorScheme: w === 360 ? 'dark' : 'light', hasTouch: true });
    const bad = [];
    for (const id of LANGS) {
      await still(page); // окно прошлого языка доехало
      const r = await page.evaluate(([id]) => {
        LANG.ui = LANG.task = id; drawLang();
        const out = [];
        window.__onSnap = (k) => { // ничего не вылезает: страница, кнопки, подписи, условие, шапка и вкладки
          const say = (t) => out.push(k + ': ' + t), W = window.innerWidth;
          if (document.documentElement.scrollWidth > W) say('прокрутка вбок ' + document.documentElement.scrollWidth);
          const sheet = document.querySelector('#sheet'); if (!sheet.hidden && sheet.scrollWidth > sheet.clientWidth) say('окно вбок ' + sheet.scrollWidth);
          for (const el of document.querySelectorAll('#app *, #sheet *, .tab, .tab span, #abTitle')) {
            if (!el.offsetParent || el.closest('svg') || el.closest('.mxs') && !el.matches('.mxs')) continue; // пример в списке тем — одна строка, длинный обрезан многоточием, как и раньше
            const q = el.getBoundingClientRect();
            if (q.right > W + 1 || q.left < -1) say('за краем «' + el.textContent.trim().slice(0, 30) + '»');
            else if (el.matches('.btn, .tab, .pill, .chk, .seg button, .opt, .stat span') && el.scrollWidth > el.clientWidth + 1) say('не помещается «' + el.textContent.trim().slice(0, 40) + '»');
            else if (el.id === 'abTitle' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 4)) say('шапка обрезана «' + el.textContent + '»');
            if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !el.closest('.k, .bx') && parseFloat(getComputedStyle(el).fontSize) < 12) say('мелко «' + el.textContent.trim().slice(0, 20) + '»');
          }
        };
        window.__walk(true); window.__onSnap = null;
        return [...new Set(out)];
      }, [id]);
      r.forEach((x) => bad.push(id + ' ' + x));
      const shot = async (k, js) => { await page.evaluate(js); await page.waitForTimeout(60); await page.screenshot({ path: path.join(WORK, `v9-${w}-${id}-${k}.png`) }); };
      await page.evaluate(() => { if (!me()) { addProfile('Anna'); me().topics[1] = { n: 9, ok: 8, st: 8, m: 300, t: 1 }; } });
      await shot('prog', "UI.view = null; UI.tab = 'prog'; show(); scrollTo(0, 260)");
      await shot('task', "UI.view = 'topic'; UI.topic = 13; seedRnd(5); UI.task = genTask(13, null, null); UI.answered = { i: UI.task.opts.findIndex((x) => !x.ok), ok: false, st: 0, prevSt: 2 }; show()");
      for (const [k, s] of [['lift', 'floor is it'], ['quiz', 'quiz']]) await shot(k, `UI.topic = 15; let s = 1; do { seedRnd(s++); UI.task = genTask(15, null, null); } while (!UI.task.story.includes('${s}')); UI.answered = null; show()`);
      await shot('mix', "UI.view = null; UI.tab = 'mix'; show(); scrollTo(0, 0)");
      await shot('me', "UI.view = null; openSheet('me')");
      if (await page.evaluate(() => { const i = document.getElementById('inCloud'); i.value = 'WXMW-2345'; const x = i.scrollWidth > i.clientWidth; i.value = ''; return x; })) bad.push(id + ' личный код не виден целиком');
      await shot('me-acc', "me().cloud = { code: 'ABCD2345', acc: 1, home: 1, dev: 'a'.repeat(20), own: emptySlice(), base: null, paste: null, at: 5, err: '', dirty: false }; accLists.ABCD2345 = { 1: null, 2: { n: 21, ok: 13, day: 350 }, 3: null }; openSheet('me')");
      if (w === 393) { const r = await page.evaluate(() => { addProfile('Ben'); DB.cur = Object.keys(DB.profiles)[0]; refreshSheet(); const e = document.getElementById('sheet'); const x = [e.scrollHeight, e.clientHeight, document.querySelectorAll('#others .btn').length]; delete DB.profiles[Object.keys(DB.profiles)[1]]; return x; }); if (!(r[0] <= r[1] && r[2] === 1)) bad.push(id + ' «Ученик» с прокруткой ' + r); }
      await page.evaluate('delete me().cloud');
      await shot('set', "setPage('')"); await shot('set-low', "document.getElementById('sheet').scrollTop = 1e5"); await shot('set-move', "setPage('move')");
      await page.evaluate('closeSheet()');
      for (const st of ['code', 'acc', 'name']) await shot('entry-' + st, `window.__cur = DB.cur; DB.cur = null; ENTRY = { step: '${st}', text: 'ABCD-2345', code: '${st}' === 'code' ? null : 'ABCD2345', list: { 1: { n: 21, ok: 13, day: 350 }, 2: { n: 5, ok: 5, day: 351 }, 3: null }, accs: [1, 2], name: '' }; entryErr = '${st}' === 'code' ? 'enNet' : ''; show(); scrollTo(0, 0); DB.cur = window.__cur; ENTRY = null; entryErr = ''`);
      await page.evaluate('closeSheet()');
    }
    ok(!bad.length, `7 языков, все экраны: всё помещается` + (bad.length ? ` — ${bad.length}: ` + bad.slice(0, 12).join('\n      ') : ''));
    ok(!page.errs.length, 'без ошибок JS ' + page.errs.join('; '));
    await page.context().close();
    // заставка: подпись и знаки сцен на языке заданий; умножение (1) и подстановка (6)
    await Promise.all(LANGS.map(async (id, i) => {
      const c = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, reducedMotion: 'reduce', setup: false });
      await c.addInitScript((id) => { for (const [k, v] of [['setup', 'done'], ['langUi', id], ['langTask', id]]) localStorage.setItem('neg:' + k, JSON.stringify(v)); }, id);
      const p = await c.newPage(); await p.goto(T.origin + '/?scene=' + (i % 2 ? 6 : 1)); await p.waitForFunction(() => document.querySelector('#spEx text'));
      const r = await p.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); const s = b('#spSub'), t = b('.sp-tap'), e = b('#spEx'); return { sub: s.left >= 0 && s.right <= innerWidth && s.bottom <= t.top + 1 && t.right <= innerWidth && e.right <= innerWidth + 1, text: document.getElementById('spEx').textContent, r: [L10N.rules[LANG.task].mul, L10N.rules[LANG.task].div] }; });
      ok(r.sub, `заставка ${id}: подпись помещается`);
      ok((i % 2 || r.text.includes(r.r[0])) && (r.r[0] === '×' || !/[×÷]/.test(r.text)), `заставка ${id}: знаки ${r.r.join(' ')} (${r.text})`);
      await p.screenshot({ path: path.join(WORK, `v9-${w}-${id}-splash.png`) });
      await c.close();
    }));
  });
}

section('v9: порядок кнопок', async (T, browser, ok) => {
  const page = await enterApp(T, browser), [a, b] = [await rect(page, '#tSet'), await rect(page, '#tMe')];
  ok(a.right <= b.left && b.left - a.right < 40, '«Настройки» — слева, человек — справа, как в Fractions');
  await page.context().close();
});

// sw.js: копию на устройстве стёрли — докачивается сама (repair из pages-template)
section('обновление: стёртая копия', async (T, browser, ok) => {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
  T.noStore = true; // иначе браузер откроет страницу без сети и без нашей копии
  const FIX = 'app:/fix/:' + V(1);
  T.put('/fix/', 1, ['img/a.txt']); T.files.set('/fix/img/a.txt', 'картинка');
  const open = async () => { const p = await ctx.newPage(); await p.goto(T.origin + '/fix/'); await controlled(p); return p; };
  const paths = ['/fix/', '/fix/img/a.txt', ...FILES.filter((f) => f !== './').map((f) => '/fix/' + f)].sort();
  const inCopy = (p) => p.evaluate(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname).sort(), FIX);
  const filled = async (p) => { for (let i = 0; i < 30; i++) { if (eq(await inCopy(p), paths)) return true; await p.waitForTimeout(200); } return false; };
  const offline = async (on) => { T.down = on; await ctx.setOffline(on); };
  let p = await open();
  await p.evaluate(() => caches.open('чужая копия'));
  await p.evaluate((n) => caches.delete(n), FIX);
  T.slow = 1500; await p.close(); p = await open();
  ok(await build(p) === V(1) && eq(await inCopy(p), []), 'копию стёрли, открыли с интернетом — приложение на экране раньше, чем докачалась копия');
  ok(await filled(p) && await same(p), 'копия докачалась сама, без перезагрузки');
  T.slow = 0;
  ok((await caches_(p)).includes('чужая копия'), 'чужая копия цела');
  await p.close(); await offline(true); p = await ctx.newPage();
  ok(await p.goto(T.origin + '/fix/').then(() => true, () => false) && await build(p) === V(1), 'и без интернета приложение открывается');
  await p.evaluate(async (n) => (await caches.open(n)).delete('img/a.txt'), FIX);
  await p.close(); p = await ctx.newPage();
  ok(await p.goto(T.origin + '/fix/').then(() => true, () => false) && await build(p) === V(1), 'пропал один файл, связи нет — приложение всё равно открывается');
  await offline(false); await p.close(); p = await open();
  ok(await filled(p), 'связь появилась — файл вернулся');
  await p.evaluate(async (n) => (await caches.open(n)).delete('img/a.txt'), FIX);
  T.putPage('/fix/', 2); T.files.set('/fix/img/a.txt', 'картинка новой версии'); // страница на сайте уже другая, sw.js — ещё прежний
  await p.close(); p = await open(); await p.waitForTimeout(1000);
  ok(await build(p) === V(1) && !(await inCopy(p)).includes('/fix/img/a.txt'), 'на сайте другая версия — её файлы в копию не попадают');
  T.put('/fix/', 2, ['img/a.txt']);
  await check(p); await till(p, 'found', V(2)); await noSplash(p); await vis(p, 'hidden');
  ok(await till(p, 'build', V(2)) && eq((await caches_(p)).filter((k) => k.startsWith('app:/fix/')), ['app:/fix/:' + V(2)]), 'выкладка закончилась — обновилось как обычно');
  await ctx.close();
});

(async () => {
  const browser = await chromium.launch();
  // к настоящему серверу проверки не обращаются: по умолчанию «нет связи»
  const newContext = browser.newContext.bind(browser);
  // и по умолчанию приложение — у нынешнего ученика: интерфейс русский, задания English (UK), первый запуск пройден.
  // setup: false — ничего не подставлять: первый запуск, старые сохранения и обновления с прежних версий
  browser.newContext = async ({ setup, ...o } = {}) => {
    const c = await newContext(o);
    await c.route(SYNC_ANY, (r) => r.abort());
    if (setup !== false) await c.addInitScript(() => { try { if (!localStorage.getItem('neg:setup')) for (const [k, v] of [['setup', 'done'], ['langUi', 'ru'], ['langTask', 'en-GB']]) localStorage.setItem('neg:' + k, JSON.stringify(v)); } catch (e) { /* нет хранилища */ } });
    return c;
  };
  const list = SECTIONS.filter((s) => !ONLY.length || ONLY.some((x) => s.name.includes(x)));
  if (!list.length) { console.log('Нет таких разделов. Есть: ' + SECTIONS.map((s) => s.name).join(', ')); process.exit(2); }
  // самые долгие — первыми
  list.sort((a, b) => /^(обновление|облако$)/.test(b.name) - /^(обновление|облако$)/.test(a.name));
  let fails = 0, passed = 0, i = 0;
  const run = async () => {
    while (i < list.length) {
      const s = list[i++], lines = [], t = Date.now();
      let bad = 0;
      const ok = (cond, what) => { if (cond) passed++; else bad++; if (!cond || VERBOSE) lines.push((cond ? '  ✓ ' : '  ✗ ') + what); return cond; };
      const T = await newSite();
      try { await s.fn(T, browser, ok); } catch (e) { ok(false, 'раздел оборвался: ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n    ')); }
      T.close();
      fails += bad;
      console.log(`${bad ? '✗' : '✓'} ${s.name} (${Math.round((Date.now() - t) / 1000)} с)` + (lines.length ? '\n' + lines.join('\n') : ''));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, run));
  await browser.close();
  console.log(fails ? `\nНе прошло: ${fails}` : `\nВсё прошло: ${passed} проверок. Скриншоты — в .work/check/`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
