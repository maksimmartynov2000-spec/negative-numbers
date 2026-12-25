// ===================== Языки и установка на экран =====================
// Перенесено из Averages (репозиторий numbers, версия 8). Экраны первого запуска — entryLang и entryInstall (порядок — в 41-entry.js),
// в «Настройках» (46-settings.js) — карточки языков langCards и строка installRow. Без правок для всех тренажёров.
function icon(name) {
  const I = {
    dots: '<circle cx="6" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18" cy="12" r="1.9"/>',
    dotsv: '<circle cx="12" cy="6" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="18" r="1.9"/>',
    share: '<path class="l" d="M12 15V4M8 7.5 12 3.5l4 4M7.5 10.5H6v10h12v-10h-1.5"/>',
    plus: '<path class="l" d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 8.5v7M8.500 12h7"/>',
    phone: '<rect class="l" x="6.500" y="2.500" width="11" height="19" rx="2.500"/><rect x="9" y="6" width="6" height="6" rx="1.600"/><path class="l" d="M10.500 18.500h3"/>',
    tablet: '<rect class="l" x="3.500" y="2.500" width="17" height="19" rx="2.500"/><rect x="8.500" y="7" width="7" height="7" rx="1.800"/>',
    computer: '<rect class="l" x="3" y="4" width="18" height="12" rx="2"/><path class="l" d="M1.500 20h21"/><rect x="9.500" y="7.500" width="5" height="5" rx="1.300"/>',
    away: '<path class="l" d="M10 5H5v14h14v-5M13.500 4.500h6v6M19 5l-8 8"/>',
    ok: '<path class="l" d="M4.500 12.500l5 5 10-11"/>',
  };
  return '<svg class="pic" viewBox="0 0 24 24" aria-hidden="true">' + I[name] + '</svg>';
}
// Какое устройство и что ему показать. Определяем только то, что видно надёжно; iPad выдаёт себя за Mac — различаем по касанию.
function deviceOf(env) {
  const ua = env.ua, r = { type: 'computer', steps: 'chrome', pre: null };
  const ios = /iPhone|iPod/.test(ua), pad = /iPad/.test(ua) || (/Macintosh/.test(ua) && env.touch > 1), android = /Android/.test(ua);
  if (ios || pad) { r.type = ios ? 'phone' : 'tablet'; r.steps = ios ? 'iphone' : 'ipad'; }
  else if (android) { r.type = 'phone'; r.steps = 'android'; }
  else if (/Macintosh/.test(ua) && !/Chrome|Firefox/.test(ua)) r.steps = 'mac';
  else if (/Edg\//.test(ua)) r.steps = 'edge';
  if (env.standalone) { r.steps = 'installed'; return r; }
  // внутри другого приложения: своё имя в строке браузера, признак Android WebView или iOS без «Safari»
  if (env.telegram || /Telegram|Instagram|FBAN|FBAV|FB_IAB|MicroMessenger|Snapchat|BytedanceWebview|musical_ly|TikTok|VKAndroidApp|GSA\/|\bLine\//i.test(ua)
    || (android && /; wv\)/.test(ua)) || ((ios || pad) && !/Safari\//.test(ua))) { r.steps = 'inapp'; return r; }
  if (env.prompt) { r.steps = 'prompt'; return r; }
  if (ios || pad) { if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser/.test(ua)) r.pre = 'openSafari'; }
  else if (android) { if (!/Chrome\//.test(ua) || /SamsungBrowser|OPR\/|EdgA|YaBrowser|Firefox/.test(ua)) r.pre = 'openChrome'; }
  else if (r.steps === 'chrome' && (!/Chrome\//.test(ua) || /OPR\/|YaBrowser/.test(ua))) r.pre = 'openChromeEdge';
  return r;
}
const INST = { prompt: null, done: false }; // приглашение браузера поставить приложение (Android, Chrome, Edge)
const myDevice = () => deviceOf({
  ua: navigator.userAgent, touch: navigator.maxTouchPoints || 0, prompt: !!INST.prompt, telegram: !!(window.TelegramWebviewProxy || window.TelegramWebview),
  standalone: !!(INST.done || navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)),
});
const STEPS = { iphone: ['ios1', 'ios2', 'ios3'], ipad: ['ipad1', 'ipad2', 'ios3'], android: ['and1', 'and2', 'and3'], chrome: ['chr1', 'chr2', 'and3'], edge: ['edg1', 'edg2', 'and3'], mac: ['mac1', 'mac2'], inapp: ['inApp1', 'inApp2'] };
const stepText = (key) => U(key).replace(/\[(\w+)\]([.,。，]?)/g, (m, n, end) => (end ? '<span class="nb">' + icon(n) + end + '</span>' : icon(n))); // точка не уходит от значка на новую строку
const installedLine = () => '<p class="inst-ok">' + icon('ok') + ' ' + U('installed') + '</p>';
function installHtml(d) {
  if (d.steps === 'installed') return installedLine();
  let h = '<div class="inst-pic">' + icon(d.steps === 'inapp' ? 'away' : d.type) + '</div><p>' + U(d.steps === 'inapp' ? 'instInApp' : 'instWhy') + '</p>';
  if (d.steps === 'prompt') return h + '<button type="button" class="btn primary big wide" data-act="doinstall">' + U('install') + '</button>';
  h += '<ol class="steps">' + (d.pre ? [d.pre] : []).concat(STEPS[d.steps]).map((k) => '<li><span>' + stepText(k) + '</span></li>').join('') + '</ol>';
  if (d.steps === 'inapp') h += '<button type="button" class="btn wide" data-act="copylink">' + U('copyLink') + '</button><p class="small">' + U('inApp3') + '</p>';
  if (d.steps === 'mac') h += '<p class="small">' + U('macNote') + '</p>';
  return h;
}
const langGroup = (which, title, note) => '<div class="card lg" role="group" aria-label="' + esc(U(title)) + '"><h3>' + U(title) + '</h3><p>' + U(note) + '</p><div class="langs">' + window.L10N.list.map((l) => {
  const on = LANG[which] === l.id;
  return '<button type="button" class="btn lang" lang="' + l.html + '" data-lang="' + l.id + '" data-which="' + which + '" aria-pressed="' + on + '">' + l.name + '</button>';
}).join('') + '</div></div>';
const langCards = () => langGroup('task', 'taskLang', 'taskNote') + langGroup('ui', 'uiLang', 'uiNote');
const installRow = () => (myDevice().steps === 'installed' ? installedLine() : '<button type="button" class="btn big wide" data-act="install">' + icon('phone') + ' ' + U('installRow') + '</button>');
const stepFoot = (act, text, cls) => '<div class="step-foot"><button type="button" class="btn big wide ' + cls + '" data-act="' + act + '">' + text + '</button></div>';
function entryLang() { return '<h1>' + U('pickLang') + '</h1>' + langCards() + stepFoot('langnext', U('goOn'), 'primary'); }
function entryInstall() {
  const d = myDevice(), ok = d.steps === 'installed'; // поставили прямо здесь — остаётся идти дальше
  return '<h1>' + U('instTitle') + '</h1>' + installHtml(d) + stepFoot('installnext', U(ok ? 'goOn' : 'later'), ok ? 'primary' : '');
}

// Подписи, которые стоят в самой странице, а не рисуются show(): вызывается при запуске и при смене языка
function drawLang() {
  document.documentElement.lang = window.L10N.html(LANG.ui);
  const label = (el, text) => { el.setAttribute('aria-label', text); el.title = text; };
  label($('#abBack'), U('back')); label($('#tMe'), U('meBtn')); label($('#tSet'), U('settings'));
  $('#tabbar').setAttribute('aria-label', U('navLabel'));
  $('[data-tab="prog"] span').textContent = U('tabProg');
  $('[data-tab="mix"] span').textContent = U('tabMix');
  const sp = $('#splash');
  if (!sp) return;
  sp.setAttribute('aria-label', U('splashLoading'));
  $('.sp-tap').textContent = U('splashTap');
  const sub = $('#spSub');
  sub.textContent = T('splash'); sub.lang = taskLang();
}
// Сменили язык: экран перерисовывается на месте — то же задание, тот же ответ, та же прокрутка
function pickLang(which, id) {
  if (LANG[which] === id) return;
  const y = window.scrollY, sheet = $('#sheet'), sy = sheet.scrollTop;
  LANG.choose(which, id);
  drawLang(); show(); refreshSheet();
  window.scrollTo(0, y); sheet.scrollTop = sy;
  const b = $('.lang[data-which="' + which + '"][aria-pressed="true"]');
  if (b) b.focus({ preventScroll: true });
}
Object.assign(ACTS, {
  langnext: () => { LANG.done(); entryGo(1); },
  installnext: () => entryGo(1),
  install: () => setPage('install'),
  doinstall: () => {
    const p = INST.prompt;
    if (!p) return;
    INST.prompt = null; p.prompt();
    p.userChoice.then((c) => { if (c && c.outcome === 'accepted') INST.done = true; canInstall(); });
  },
  copylink: (b) => { copyText(location.origin + location.pathname).then((ok) => { if (ok) b.textContent = U('linkCopied'); }); },
});
function canInstall() {
  if (UI.sheet && UI.sheet.kind === 'settings' && sheetIdle()) refreshSheet();
  if (!me() && ENTRY && ENTRY.step === 'install') show();
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); INST.prompt = e; canInstall(); });
window.addEventListener('appinstalled', () => { INST.prompt = null; INST.done = true; canInstall(); });
