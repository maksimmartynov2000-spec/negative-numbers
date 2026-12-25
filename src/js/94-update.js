// ===================== Обновление в фоне =====================
// Перенесено из шаблона pages-template. Новую версию скачивает sw.js, пока приложением пользуются: ничего не показываем
// и не перезагружаем под пальцами. Скачалась — включается, когда приложение свернули; не успела — когда в него вернулись
// и ещё не тронули; или сама, при следующем запуске. Экран и прокрутка возвращаются на место, заставки при этом нет.
const BUILD = (document.querySelector('meta[name="app-build"]') || {}).content || '';     // метка сборки — только для обновления
const VERSION = (document.querySelector('meta[name="app-version"]') || {}).content || '—'; // целое число — для человека
const UPD_ON = !!BUILD && BUILD !== 'dev' && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol);
const BASE = new URL('./', location.href).pathname; // адрес приложения: у каждого на github.io свои ключи
const sess = {
  get(k) { try { return JSON.parse(sessionStorage.getItem('app:' + BASE + ':' + k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { sessionStorage.setItem('app:' + BASE + ':' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { sessionStorage.removeItem('app:' + BASE + ':' + k); } catch (e) { /* нет хранилища */ } },
};
let updNew = '';    // метка скачанной версии, которая ждёт включения
let updReg = null;

function isBusy() {
  const a = document.activeElement;
  if (a && (a.matches('input, textarea, select') || a.isContentEditable)) return true;
  try { return !!window.appBusy(); } catch (e) { return true; } // не поняли, занято ли, — не мешаем
}

// какая версия лежит на устройстве — отвечает sw.js
function updAsk() {
  const c = navigator.serviceWorker.controller;
  if (!c) return;
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => {
    updNew = typeof e.data === 'string' && e.data !== BUILD ? e.data : '';
    if (document.visibilityState !== 'visible') updGo();
  };
  c.postMessage('build', [ch.port2]);
}

// Есть ли на сайте версия новее: браузер сверяет короткий sw.js, остальное скачивается, только если она есть.
// Ответ: true — есть, false — нет, null — проверить не вышло.
async function updCheck() {
  if (!UPD_ON || navigator.onLine === false) return null;
  try {
    if (updReg) await updReg.update();
    else { updReg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); updAsk(); }
    return !!(updNew || (updReg.active && (updReg.installing || updReg.waiting)));
  } catch (e) { return null; }
}

// адрес без служебной метки (v=… ставили версии до 4-й); остальные параметры (?scene=3) остаются
const updQuery = () => location.search.slice(1).split('&').filter((p) => p && !/^(app-v=|v=\d{4}-\d\d-\d\d(·|%C2%B7))/i.test(p));

function updGo() {
  if (!updNew || isBusy()) return false;
  const was = sess.get('upd');
  if (was && was.to === updNew && Date.now() - was.at < 600000) return false; // только что пробовали, а версия прежняя: по кругу не ходим
  let screen;
  try { screen = window.appScreen.save(); } catch (e) { return false; } // экран не запомнить — включится при следующем запуске
  if (!sess.set('back', { screen, y: Math.round(window.scrollY), at: Date.now() }) || !sess.set('upd', { to: updNew, at: Date.now() })) return false;
  location.replace(location.pathname + '?' + updQuery().concat('app-v=' + encodeURIComponent(updNew)).join('&') + location.hash);
  return true;
}

// открылись после обновления — возвращаем экран и прокрутку
async function updBack() {
  const back = sess.get('back');
  sess.del('back');
  const q = updQuery().join('&');
  if (location.search.slice(1) !== q) { try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (e) { /* не страшно */ } }
  if (!window.appUpdated || !back || Date.now() - back.at > 86400000) return;
  try {
    const wait = back.screen == null ? null : window.appScreen.restore(back.screen);
    if (wait && wait.then) await wait;
  } catch (e) { /* не вышло — откроется первый экран */ }
  window.scrollTo({ top: back.y || 0, behavior: 'instant' });
}

// вызывать после того, как нарисован первый экран и заданы appBusy и appScreen
function updStart() {
  updBack();
  if (!UPD_ON) return;
  navigator.serviceWorker.addEventListener('controllerchange', updAsk);
  updCheck();
  // со значка приложение часто не открывается заново, а продолжается с прошлого раза — само за новой версией не сходит
  document.addEventListener('visibilitychange', () => { if (!updGo() && document.visibilityState === 'visible') updCheck(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted && !updGo()) updCheck(); });
  window.addEventListener('online', updCheck);
  setInterval(() => { if (document.visibilityState === 'visible') updCheck(); }, 600000);
}

async function updManual() {
  if (!UPD_ON) { toast(U('updSite')); return; }
  const r = await updCheck();
  toast(U(r === null ? 'updFail' : r ? 'updNew' : 'updLast'), 3500);
}

// ---------- что приложение сообщает обновлению ----------
// Обновляться нельзя: идёт заставка; идёт выбор языков при первом запуске; открыто окно, где что-то вводят или копируют; открыто «Поделиться»; проверяется личный код;
// прогресс не записывается на устройство (после перезагрузки он бы пропал).
// Окна «Ученик» и «Настройки» сами по себе, вход и задание без ответа не мешают: они возвращаются на место (appScreen).
window.appBusy = () => {
  const s = UI.sheet;
  return !splashGone || saveFail || !!UI.sharing || UI.linking || entryWait || meWait || LANG.first || (!!s && !sheetIdle());
};
// Свой экран: вкладка, тема, то же самое задание (с ответом или без), итог микса, окна «Ученик» и «Настройки». Вход помнит себя сам (41-entry.js).
// restore получает то, что сохранила прежняя версия: незнакомое пропускаем.
const taskOk = (t) => !!t && !!TOPIC[t.topic] && typeof t.q === 'string' && typeof t.x === 'string'
  && Array.isArray(t.opts) && t.opts.length > 1 && t.opts.every((x) => x && typeof x.h === 'string') && t.opts.filter((x) => x.ok).length === 1;
const mixResOk = (r) => !!r && r.n > 0 && r.i >= 0 && r.ok >= 0 && Array.isArray(r.wrong) && r.wrong.every((w) => w && TOPIC[w.topic]);
window.appScreen = {
  save: () => ({
    who: DB.cur, tab: UI.tab, view: UI.view, topic: UI.topic, task: UI.task, answered: UI.answered,
    ago: Date.now() - UI.shownAt, recent: UI.recent, mixRes: UI.mixRes, me: !!UI.sheet && UI.sheet.kind === 'me',
    set: UI.sheet && UI.sheet.kind === 'settings' ? UI.sheet.data.page || '' : null,
  }),
  restore: (s) => {
    const p = me();
    if (!s || s.who !== DB.cur) return;
    // «Настройки» открывают и во время входа; без профиля в них есть не все страницы
    const windows = () => { if (s.me && p) meOpen(); else if (typeof s.set === 'string') setPage(SET_PAGES[s.set] && (p || SET_PAGES[s.set].apart) ? s.set : ''); };
    if (!p) { windows(); return; }
    if (s.tab === 'prog' || s.tab === 'mix') UI.tab = s.tab;
    if (Array.isArray(s.recent)) UI.recent = s.recent.filter((x) => typeof x === 'string');
    // версия 4 могла открыть лишнее задание законченного микса: его не возвращаем, итог — со вкладки «Микс»
    if (s.view === 'mixrun' && mixDone(p.run) && !s.answered) { UI.view = null; UI.tab = 'mix'; } else if ((s.view === 'topic' && TOPIC[s.topic]) || (s.view === 'mixrun' && p.run)) {
      UI.view = s.view; UI.topic = s.topic;
      if (taskOk(s.task) && (s.view === 'mixrun' || s.task.topic === s.topic)) {
        UI.task = s.task;
        UI.answered = s.answered && s.task.opts[s.answered.i] ? s.answered : null;
        UI.shownAt = Date.now() - Math.max(0, +s.ago || 0);
      } else if (s.view === 'mixrun' && mixDone(p.run)) UI.view = null; // ответы кончились — итог откроется со вкладки «Микс»
      else newTask();
    } else if (s.view === 'mixres' && mixResOk(s.mixRes)) { UI.view = 'mixres'; UI.mixRes = s.mixRes; }
    show();
    windows();
    // высота страницы зависит от встроенного шрифта заголовков: прокручивать — когда он готов (это доли секунды)
    if (document.fonts && document.fonts.ready) return Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
  },
};
