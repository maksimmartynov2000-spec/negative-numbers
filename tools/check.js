// Проверка приложения в браузере: вид на телефонах и планшетах (обе ориентации, светлая и тёмная тема),
// все экраны (первое открытие, программа, тема, ответ, освоение, микс, итог, окна), код прогресса,
// самообновление и работа без интернета. Скриншоты — в .work/check/ (посмотреть глазами).
// Запуск: node tools/check.js   (нужен Playwright)      node tools/check.js quick — только iPhone 15 и iPad Pro 11
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.join(ROOT, '.work', 'check');
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
const QUICK = process.argv.includes('quick');

// копия сайта во временной папке: в ней меняем метку, чтобы изобразить «вышла новая версия»
const SITE = path.join(ROOT, '.work', 'site');
fs.mkdirSync(SITE, { recursive: true });
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const put = (build) => fs.writeFileSync(path.join(SITE, 'index.html'), SRC.replace(/(name="app-build" content=")[^"]*/, '$1' + build));
for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) fs.copyFileSync(path.join(ROOT, f), path.join(SITE, f));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(SITE, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(SITE) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(p));
});

let fails = 0;
const ok = (cond, what) => { if (!cond) { console.log('  ✗ ' + what); fails++; } else if (process.argv.includes('-v')) console.log('  ✓ ' + what); return cond; };

const DEVICES = [
  ['iphone15', 393, 852], ['ipadpro11', 834, 1194], ['ipadpro11-land', 1194, 834],
  ['iphone-se', 375, 667], ['small', 360, 640], ['iphone15-land', 852, 393], ['ipadmini', 744, 1133], ['desktop', 1440, 900],
];

// заставка: есть сразу, фон на весь экран (до самого низа), держится 4 секунды и исчезает
async function splashOk(page, L, w, h) {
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

async function layoutOk(page, label, w) {
  const r = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const small = [...document.querySelectorAll('body *')].filter((el) => {
      if (!el.offsetParent || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      if (el.closest('.fr.s, sup, .bx, .k')) return false; // маленькие дроби-коэффициенты, степени, номера вариантов — часть записи
      return parseFloat(getComputedStyle(el).fontSize) < 12;
    }).map((el) => el.className || el.tagName);
    const btns = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.closest('#updbar')).filter((b) => { const q = b.getBoundingClientRect(); return q.height < 40 || q.width < 40; }).map((b) => b.textContent.trim().slice(0, 20) || b.className);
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

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  put('2026-01-01·aaaaaaaa');

  // ---------- вид: все экраны на всех устройствах ----------
  for (const [name, w, h] of QUICK ? DEVICES.slice(0, 2) : DEVICES) {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 1400 });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      const L = `${name} ${scheme}`;
      const shot = async (s, full) => { if (scheme === 'light' || ['iphone15', 'ipadpro11'].includes(name)) await page.screenshot({ path: path.join(WORK, `${name}-${scheme}-${s}.png`), fullPage: !!full }); };
      await page.goto(url);
      await page.waitForTimeout(200);
      await splashOk(page, L, w, h);
      await shot('0splash');
      await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 20000 });
      await layoutOk(page, L + ' старт', w); await shot('0start');
      await page.fill('#inName', 'Аня');
      await page.click('[data-act="start"]');
      await page.waitForTimeout(100);
      await layoutOk(page, L + ' программа', w); await shot('1prog', true);
      // все темы: открыть, ответить, проверить вид
      const ids = await page.evaluate(() => [...document.querySelectorAll('.trow:not(.off)')].map((b) => b.dataset.topic));
      ok(ids.length === 15, `${L}: доступно 15 тем (${ids.length})`);
      for (const id of (name === 'iphone15' || name === 'small' || name === 'ipadpro11') ? ids : ids.slice(0, 4)) {
        await page.evaluate((s) => window.__app.seed(s), +id * 31 + w);
        await page.click(`.trow[data-topic="${id}"]`);
        await page.waitForTimeout(30);
        await layoutOk(page, `${L} тема ${id}`, w);
        if (scheme === 'light' && (name === 'iphone15' || name === 'small')) await shot('t' + String(id).padStart(2, '0'));
        await page.click('.opt[data-opt="0"]');
        await page.waitForTimeout(30);
        await layoutOk(page, `${L} тема ${id} ответ`, w);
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
      await layoutOk(page, L + ' освоено', w);
      await page.click('#abBack');
      // окно ученика
      await page.click('#tMe'); await page.waitForTimeout(50);
      await layoutOk(page, L + ' ученик', w); await shot('4me');
      await page.click('[data-act="close"]');
      // микс
      await page.click('.tab[data-tab="mix"]');
      await layoutOk(page, L + ' микс', w); await shot('5mix', true);
      await page.click('[data-act="mixn"][data-d="-5"]'); await page.click('[data-act="mixn"][data-d="-5"]'); await page.click('[data-act="mixn"][data-d="-5"]');
      ok(await page.textContent('.stepper output') === '5', `${L}: в миксе 5 заданий`);
      await page.click('[data-act="mixstart"]');
      for (let i = 0; i < 5; i++) {
        await layoutOk(page, `${L} микс ${i + 1}`, w);
        await page.click(`.opt[data-opt="${i % 3}"]`);
        if (i === 0) await shot('6mixrun');
        await page.click('#bNext');
      }
      ok(await page.isVisible('.score'), `${L}: итог микса`);
      await layoutOk(page, L + ' итог микса', w); await shot('7mixres', true);
      ok(errs.length === 0, `${L}: без ошибок JS ${errs.slice(0, 3).join('; ')}`);
      await ctx.close();
    }
  }

  // ---------- сохранение, код прогресса, второй ученик ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true });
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
  }

  // ---------- самообновление ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    put('2026-01-01·aaaaaaaa');
    await page.goto(url);
    await page.fill('#inName', 'Оля'); await page.click('[data-act="start"]');
    await page.waitForTimeout(1800);
    ok(await page.evaluate(() => window.__app.on && window.__app.found === null), 'та же сборка — ничего не происходит');
    put('2026-01-02·bbbbbbbb');
    await page.evaluate(() => window.__app.check());
    await page.waitForFunction(() => window.__app && window.__app.build === '2026-01-02·bbbbbbbb', null, { timeout: 5000 }).catch(() => {});
    ok(await page.evaluate(() => window.__app.build) === '2026-01-02·bbbbbbbb', 'новая сборка, ученик свободен — обновилось само');
    ok(!/[?&]v=/.test(page.url()), 'адрес после обновления чистый');
    await page.click('.trow[data-topic="1"]');
    put('2026-01-03·cccccccc');
    await page.evaluate(() => window.__app.check());
    await page.waitForTimeout(500);
    ok(await page.evaluate(() => window.__app.build) === '2026-01-02·bbbbbbbb', 'ученик решает задание — не перезагрузилось');
    ok(await page.isVisible('#updbar'), 'показана плашка «Обновить»');
    await page.screenshot({ path: path.join(WORK, 'updbar.png') });
    await page.click('#updbar [data-upd="go"]');
    await page.waitForFunction(() => window.__app && window.__app.build === '2026-01-03·cccccccc', null, { timeout: 5000 }).catch(() => {});
    ok(await page.evaluate(() => window.__app.build) === '2026-01-03·cccccccc', 'кнопка «Обновить» — обновилось');
    ok(await page.evaluate(() => window.__app.me() && window.__app.me().name === 'Оля'), 'после обновления ученик на месте');
    await ctx.close();
  }

  // ---------- сцены заставки: все шесть рисуются, при новом запуске — другая ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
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
  }

  // ---------- пропуск заставки касанием: не раньше 5-й секунды, до этого касание ничего не делает ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true });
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
  }

  // ---------- вид заставки: подпись читаемая, название в одну строку, сцена по центру ----------
  for (const [w, h] of [[393, 852], [834, 1194], [1194, 834], [375, 667], [852, 393]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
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
  }

  // ---------- заставка при «уменьшении движения»: без анимации ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForTimeout(300);
    const n = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && document.getElementById('splash').contains(a.effect && a.effect.target)).length);
    ok(n === 0, `уменьшение движения: на заставке нет анимаций (${n})`);
    await page.screenshot({ path: path.join(WORK, 'splash-reduce.png') });
    await page.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 20000 });
    ok(await page.isVisible('#inName'), 'после заставки — первый экран');
    await ctx.close();
  }

  // ---------- без интернета (service worker работает только на https или localhost) ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    const lurl = url.replace('127.0.0.1', 'localhost');
    await page.goto(lurl);
    await page.evaluate(() => navigator.serviceWorker.register('sw.js'));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForTimeout(500);
    await ctx.setOffline(true);
    await page.reload();
    ok(await page.isVisible('#inName'), 'без интернета приложение открывается');
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(fails ? `\nНе прошло: ${fails}` : `\nВсё прошло. Скриншоты — в .work/check/`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
