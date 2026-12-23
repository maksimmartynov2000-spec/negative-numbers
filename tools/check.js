// Проверка приложения в браузере: вид на телефонах и планшетах (обе ориентации, светлая и тёмная тема),
// все экраны (первое открытие, программа, тема, ответ, освоение, микс, итог, окна), код прогресса, заставка;
// список файлов в sw.js, номер версии, старые сохранения, обновление в фоне, переход с прежней версии, работа без интернета.
// Скриншоты — в .work/check/ (посмотреть глазами). Нужен Playwright.
// Запуск: node tools/check.js            всё (разделы идут одновременно, около минуты)
//         node tools/check.js quick      вид — только iPhone 15 и iPad Pro 11
//         node tools/check.js обновление только разделы, в названии которых есть это слово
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
const PARALLEL = 11; // разделов одновременно: почти всё время уходит на ожидание заставки
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });

// Что лежит в репозитории, но самому приложению не нужно. Всё остальное должно быть в списке FILES в sw.js.
const NOT_SITE = [/^sw\.js$/, /^tools\//, /^tests\//, /^src\//, /(^|\/)\./, /\.md$/i, /^LICENSE/i, /^CNAME$/];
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
  const T = { files, down: false };
  T.putPage = (app, n) => files.set(app, PAGE.replace(RX_META, (_, a) => a + V(n)));
  T.putSw = (app, n, more = []) => files.set(app + 'sw.js', SW.replace(RX_BUILD, (_, a) => a + V(n)).replace(RX_FILES, () => 'const FILES = ' + JSON.stringify([...FILES, ...more]) + ';'));
  T.putRest = (app) => { for (const f of FILES) if (f !== './' && fs.existsSync(path.join(ROOT, f))) files.set(app + f, fs.readFileSync(path.join(ROOT, f))); };
  T.put = (app, n, more) => { T.putRest(app); T.putPage(app, n); T.putSw(app, n, more); };
  const server = http.createServer((req, res) => {
    if (T.down) { req.socket.destroy(); return; }
    const p = decodeURIComponent(req.url.split('?')[0]).replace(/\/index\.html$/, '/');
    if (!files.has(p)) { res.writeHead(404); res.end(); return; }
    // как GitHub Pages: браузеру разрешено держать файл 10 минут
    res.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] || 'text/html; charset=utf-8', 'Cache-Control': 'max-age=600' });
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
  const r = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const small = [...document.querySelectorAll('body *')].filter((el) => {
      if (!el.offsetParent || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      if (el.closest('.fr.s, sup, .bx, .k')) return false; // маленькие дроби-коэффициенты, степени, номера вариантов — часть записи
      return parseFloat(getComputedStyle(el).fontSize) < 12;
    }).map((el) => el.className || el.tagName);
    const btns = [...document.querySelectorAll('button')].filter((b) => b.offsetParent).filter((b) => { const q = b.getBoundingClientRect(); return q.height < 40 || q.width < 40; }).map((b) => b.textContent.trim().slice(0, 20) || b.className);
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
const noSplash = (page) => page.waitForFunction(() => window.__app.splashGone() && !document.getElementById('splash'), null, { timeout: 20000 });
const setVis = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, state).catch(() => {}); // страница могла уже уйти на новую версию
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
  const base = git('merge-base', 'origin/main', 'HEAD');
  if (!base) { console.log('  – версия: сравнить с main не с чем (нет origin/main)'); return; }
  const bare = (t) => (t || '').replace(RX_META, '$1').replace(RX_BUILD, '$1').replace(/<meta name="app-version"[^>]*>\n?/, '').trimEnd();
  const names = (git('diff', '--name-only', base) || '').split('\n').concat(repo.filter((f) => git('cat-file', '-e', base + ':' + f) === null));
  const changed = names.some((f) => f === 'index.html' || f === 'sw.js'
    ? bare(git('show', base + ':' + f)) !== bare(fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '')
    : f && !NOT_SITE.some((rx) => rx.test(f)));
  const was = verOf(git('show', base + ':index.html')), main = verOf(git('show', 'origin/main:index.html'));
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
  await page.fill('#inName', 'Петя'); await page.click('[data-act="start"]');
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
  await page.click('#tMe'); await page.click('[data-act="add"]'); await page.fill('#inNew', 'Маша'); await page.click('[data-act="addok"]');
  ok(await page.evaluate(() => window.__app.me().name) === 'Маша', 'добавлен второй ученик');
  await page.click('#tMe'); await page.click('[data-act="paste"]');
  await page.fill('#inCode', 'вот мой код: ' + text.match(/NEG1\.[A-Za-z0-9_-]+/)[0] + ' спасибо');
  await page.click('[data-act="readcode"]');
  ok(await page.isVisible('[data-act="merge"]'), 'код прочитан, предложено объединить с Петей');
  await page.screenshot({ path: path.join(WORK, 'paste.png') });
  await page.click('[data-act="merge"]');
  ok(await page.evaluate(() => window.__app.me().name === 'Петя' && window.__app.me().topics[1].n === 3), 'после объединения — Петя, прогресс не задвоился');
  ok(await page.evaluate(() => Object.keys(window.__app.db().profiles).length === 2), 'на устройстве два ученика');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('neg:bak')).length >= 1), 'перед загрузкой кода сделана копия');
  // испорченный код
  await page.click('#tMe'); await page.click('[data-act="paste"]');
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
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' });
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
  ok(await page.isVisible('#inName'), 'первый экран на месте');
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
  await next('последний ответ микса');
  await page.click('#bNext');
  await next('итог микса', async () => { ok(await page.isVisible('.score') && await page.evaluate(() => window.__app.me().mixes.length === 1), 'микс записан один раз'); });
  await page.click('[data-act="back"]');
  // окна
  await page.click('#tMe');
  ok(new RegExp('Версия ' + VER + '(?![\\d·.-])').test(await page.textContent('#sheet')), `человек видит «Версия ${VER}»`);
  await page.click('[data-act="upd"]');
  await page.waitForFunction(() => !document.getElementById('toast').hidden);
  ok(await page.textContent('#toast') === 'Это последняя версия', '«проверить обновление»: последняя версия');
  await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 6000 });
  await next('окно «Ученик»', async () => { ok(await page.isVisible('#sheet [data-act="share"]'), 'окно «Ученик» открыто снова'); });
  await page.click('[data-act="paste"]');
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
  ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
  await ctx.close();
});

// У учеников стоит версия без номера, с прежним самообновлением — она должна перейти на новую и ничего не потерять
section('обновление с прежней версии', async (T, browser, ok) => {
  const oldPage = git('show', V1 + ':index.html'), oldSw = git('show', V1 + ':sw.js');
  if (!oldPage || !oldSw) { ok(false, 'в истории нет коммита с прежней версией (' + V1 + '): нужна полная история, git fetch --unshallow'); return; }
  T.files.set('/', oldPage); T.files.set('/sw.js', oldSw);
  const db = JSON.parse(fs.readFileSync(path.join(__dirname, 'saves.json'), 'utf8'))[0]['данные'].db;
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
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
    await ctx.route(SYNC_URL, async (route) => {
      if (!net) { await route.abort(); return; }
      if (hang) { hang = false; return; } // запрос завис: ответа не будет
      const text = route.request().postData(); sent.push(text);
      let r;
      if (SYNC) { const x = await fetch(SYNC, { method: 'POST', body: text, headers: { Origin: 'https://example.test', 'Content-Type': 'text/plain' } }); r = { status: x.status, json: await x.json() }; } else r = sync.handle(text);
      await route.fulfill({ status: r.status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(r.json) }).catch(() => {}); // страница могла закрыться
    });
    const page = await ctx.newPage();
    page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.goto(T.origin + '/'); await noSplash(page);
    return page;
  };
  const start = async (page, name) => { await page.fill('#inName', name); await page.click('[data-act="start"]'); };
  const solve = async (page, topic, k) => {
    await page.click(`.trow[data-topic="${topic}"]`);
    for (let i = 0; i < k; i++) { const j = await page.evaluate(() => window.__app.ui.task.opts.findIndex((x) => x.ok)); await page.click(`.opt[data-opt="${j}"]`); if (i < k - 1) await page.click('#bNext'); }
    await page.click('#abBack');
  };
  const n = (page) => page.evaluate(() => { const p = window.__app.me(); return Object.values(p.topics).reduce((a, r) => a + r.n, 0); });
  const connect = async (page, code) => {
    if (!await page.isVisible('#sheet')) await page.click('#tMe');
    if (!await page.isVisible('#inCloud')) await page.click('[data-act="cloudin"]');
    await page.fill('#inCloud', code); await page.press('#inCloud', 'Enter');
    await page.waitForFunction(() => !window.__app.ui.linking, null, { timeout: 25000 });
  };
  const err = (page) => page.textContent('#cloud .fb.no').catch(() => '');
  const close = (page) => page.click('[data-act="close"]');
  const saved = (page) => page.waitForFunction(() => { const c = window.__app.me().cloud; return c && !c.dirty && !c.err; }, null, { timeout: 15000 }).then(() => true, () => false);

  const cards = (page) => page.evaluate(() => [...document.querySelectorAll('#sheet .card h3')].map((x) => x.textContent.trim()));
  const inCard = (page, title) => page.evaluate((t) => ['share', 'paste'].every((x) => { const l = document.querySelectorAll(`#sheet [data-act="${x}"]`); return l.length === 1 && l[0].closest('.card').querySelector('h3').textContent === t; }), title);

  const [a, b] = await Promise.all([device(393, 852, { hasTouch: true }), device(834, 1194, { colorScheme: 'dark' })]);
  const shot = async (page, name) => { await page.evaluate(() => { const c = document.getElementById('cloud'); if (c) c.scrollIntoView({ block: 'center' }); }); await layoutOk(ok, page, 'облако ' + name, page.viewportSize().width); await page.screenshot({ path: path.join(WORK, `cloud-${name}.png`) }); };
  await start(a, 'Аня'); await solve(a, 1, 3);
  ok(sent.length === 0, 'без личного кода на сервер ничего не уходит');
  await a.click('#tMe'); await shot(a, 'нет');
  ok(eq(await cards(a), ['Прогресс', 'Облако', 'Ученики на этом устройстве', 'Тема оформления', 'Копии на устройстве']) && await inCard(a, 'Прогресс'), 'без кода окно прежнее: «Отправить прогресс» и «Вставить код» наверху');
  await connect(a, 'ABC'); ok(/8 букв и цифр/.test(await err(a)), 'короткий код — понятная ошибка');
  ok(await a.evaluate(() => window.__app.busy()), 'открыто поле кода — обновление ждёт');
  await connect(a, WRONG); ok(/Такого личного кода нет/.test(await err(a)), 'неизвестный код — понятная ошибка');
  ok(await a.inputValue('#inCloud') === WRONG, 'введённое на месте'); await shot(a, 'ошибка');
  net = false; await connect(a, CODE); ok(/Нет связи/.test(await err(a)) && await a.evaluate(() => !window.__app.me().cloud), 'нет связи — код не сохранён'); net = true;
  hang = true;
  await connect(a, ' ' + CODE.toLowerCase().replace(/(.{4})/, '$1-') + ' ');
  ok(await a.evaluate((c) => window.__app.me().cloud && window.__app.me().cloud.code === c, CODE) && await n(a) === 3, 'код принят со второй попытки (первый запрос завис), прогресс на месте');
  await shot(a, 'подключено');
  ok(eq(await cards(a), ['Облако подключено', 'Ученики на этом устройстве', 'Тема оформления', 'Копии на устройстве', 'Запасной код']) && await inCard(a, 'Запасной код'), 'подключён: те же кнопки внизу окна, под заголовком «Запасной код»');
  await a.evaluate(() => document.getElementById('spare').scrollIntoView({ block: 'end' })); await a.screenshot({ path: path.join(WORK, 'cloud-запасной.png') });
  await a.click('[data-act="cloudshow"]'); await shot(a, 'код');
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
  await a.click('#tMe'); await a.click('[data-act="cloudnow"]');
  await a.waitForFunction(() => !!window.__app.me().cloud.err);
  ok(await n(a) === was && /отправится сам/.test(await a.textContent('#cloud .warn')), 'без связи прогресс на устройстве, об этом сказано'); await shot(a, 'без-связи');
  await a.reload(); await noSplash(a); ok(await n(a) === was, 'перезагрузка без связи — прогресс на месте');
  net = true; await a.evaluate(() => window.dispatchEvent(new Event('online')));
  ok(await saved(a), 'связь появилась — отправилось само');
  await b.click('#tMe'); await b.click('[data-act="cloudnow"]'); await saved(b);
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
  await b.click('#tMe'); await b.click('[data-act="paste"]'); await b.fill('#inCode', text); await b.click('[data-act="readcode"]'); await b.click('[data-act="merge"]');
  ok(await saved(b) && await n(b) === was, 'вставили код NEG1 в подключённый профиль — не удвоилось');
  // второй ученик на том же устройстве
  await a.click('#tMe'); await a.click('[data-act="add"]'); await a.fill('#inNew', 'Ваня'); await a.click('[data-act="addok"]');
  await connect(a, CODE); ok(/уже у ученика «Аня»/.test(await err(a)), 'тот же код второму ученику нельзя');
  await connect(a, CODE2); ok(await n(a) === 0 && await a.evaluate(() => !!window.__app.me().cloud), 'у второго свой код и свой прогресс'); await close(a);
  await solve(a, 5, 1); await a.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await saved(a);
  // копия: вернули — новые ответы считаются
  await a.click('#tMe'); await a.click('#sheet [data-act="switch"]:not(:has(.pill))');
  await a.click('#tMe'); await a.click('#sheet [data-act="restore"]');
  await a.waitForTimeout(500); ok(await saved(a), 'копию вернули — профиль подключён');
  if (await a.evaluate(() => window.__app.me().name) !== 'Аня') { await a.click('#tMe'); await a.click('#sheet [data-act="switch"]:not(:has(.pill))'); await saved(a); }
  ok(await n(a) === was, `после возврата копии прогресс из облака вернулся (${await n(a)})`);
  await solve(a, 6, 2); await setVis(a, 'hidden'); await saved(a); await setVis(a, 'visible');
  await setVis(b, 'hidden'); await setVis(b, 'visible'); await b.waitForTimeout(700);
  ok(await n(a) === was + 2 && await n(b) === was + 2, `новые ответы после копии дошли (${await n(a)}, ${await n(b)})`);
  // отключение
  await a.click('#tMe'); await a.click('[data-act="cloudoff"]');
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
    await page.click('#tMe'); await page.waitForTimeout(300);
    for (const s of ['cloudshow', 'cloudin']) {
      await page.click(`[data-act="${s}"]`); await page.waitForTimeout(100);
      await layoutOk(ok, page, `облако ${w}×${h} ${s}`, w);
      await page.evaluate(() => document.getElementById('cloud').scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: path.join(WORK, `cloud-${w}-${s}.png`) });
    }
    await ctx.close();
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
  ok(await page.isVisible('#inName') && await page.evaluate(() => !document.getElementById('inName').value), 'касание не нажало ничего в приложении');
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
  ok(await page.isVisible('#inName'), 'после заставки — первый экран');
  await ctx.close();
});

(async () => {
  const browser = await chromium.launch();
  // к настоящему серверу проверки не обращаются: по умолчанию «нет связи»
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await newContext(o); await c.route(SYNC_URL, (r) => r.abort()); return c; };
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
