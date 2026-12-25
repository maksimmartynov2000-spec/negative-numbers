// ===================== Подключение: личный код введён → выбор аккаунта =====================
// Поле кода — в окне «Ученик» (44-me.js) и в «Настройках» (46-settings.js), дальше всё здесь. Без правок для всех тренажёров.
// Код введён: какие на нём есть аккаунты. Сервер ещё без аккаунтов — подключаем сразу, как раньше
async function cloudConnect() {
  const p = me(), data = UI.sheet.data;
  if (UI.linking) return;
  data.text = $('#inCloud').value; data.err = '';
  UI.linking = true; refreshSheet();
  let err = '', list = null;
  const code = normCloudCode(data.text);
  // переключать аккаунты своего кода — в окне «Ученик»: там прогресс не переносится
  if (code && p.cloud && p.cloud.code === code) { UI.linking = false; data.err = U('accSameCode'); refreshSheet(); return; }
  try {
    const r = code ? await cloudAccounts(code) : { ok: 1, list: null };
    if (!r.ok) err = linkErr(r.error);
    else if (r.list) list = r.list;
    else err = await cloudLink(p, data.text, ACC_OLD);
  } finally { UI.linking = false; }
  const here = UI.sheet && UI.sheet.data === data; // окно могли закрыть, пока шёл запрос
  if (list) { if (here) openSheet('acc', { pid: p.id, code, list, step: 'pick' }); return; }
  if (err) { if (here) { data.err = err; refreshSheet(); } else toast(err, 5000); return; }
  if (here) { UI.sheet.data = { page: data.page }; refreshSheet(); }
  if (me() === p) cloudShown(true);
  toast(U('cloudDone'), 3500);
}

// ---------- выбор аккаунта ----------
const accInfo = (r) => (r ? U('accDone', { n: tasksWord(r.n), p: pctText(r.ok, r.n) }) + (r.day === null ? '' : ' · ' + (dayFromNum(r.day) === dayKey() ? U('accToday') : dayText(dayFromNum(r.day)))) : U('accEmpty'));
// непустые аккаунты кода, которых на этом устройстве ещё нет
const accFree = (d) => ACCS.filter((a) => d.list[a] && !cloudTwin(d.code, a));
function accSheet(d) {
  const p = DB.profiles[d.pid], off = UI.linking ? ' disabled' : '';
  const btn = (act, text, cls) => '<button type="button" class="btn wide ' + (cls || '') + '" data-act="' + act + '"' + off + '>' + text + '</button>';
  let h = sheetHead(d.step === 'sure' ? accSay('accSure', { a: d.acc }) : U('accTitle'));
  const say = (lines) => '<div class="card">' + lines.filter(Boolean).map((x) => '<p>' + esc(x) + '</p>').join('') + '</div>';
  if (d.step === 'pick') {
    h += '<p class="small" style="margin:0">' + esc(p.cloud ? accSay('accPickOther', { name: p.name, a: p.cloud.acc }) : U('accPick', { name: p.name })) + '</p><div class="accs">';
    for (const a of ACCS) {
      const twin = cloudTwin(d.code, a);
      h += '<button type="button" class="btn wide acc" data-act="accpick" data-acc="' + a + '"' + off + '><b>' + accTitle(a) + '</b><span class="small">' + esc(accInfo(d.list[a])) + '</span>'
        + (twin ? '<span class="small">' + esc(U('accTaken', { name: twin.name })) + '</span>' : '') + '</button>';
    }
    h += '</div>';
    const free = accFree(d);
    if (!p.cloud && !hasWork(p) && free.length > 1) h += '<div class="next">' + btn('accall', U('accAll', { k: free.length }), 'primary') + '<p class="small" style="margin:0;text-align:center">' + U('accAllHint') + '</p></div>';
  } else if (d.step === 'sure') {
    const plan = cloudPlan(p, d.code, d.acc), there = d.list[d.acc], n = tasksWord(totals(p).n);
    if (plan === 'move') h += say([accSay('accMove', { name: p.name, a: p.cloud.acc, b: d.acc }), accSay('accMoveOldCode', { n, a: p.cloud.acc }), there ? U('accMoveNew', { n: tasksWord(there.n) }) : U('accMoveNewEmpty'), p.run ? U('accMoveRun') : '']);
    else if (plan === 'apart') h += say([accSay('accApart', { name: p.name, a: p.left, b: d.acc })]);
    else h += say([accSay('accJoin', { name: p.name, n, a: d.acc }), there ? U('accJoinThere', { n: tasksWord(there.n) }) : '']);
    h += '<div class="next">' + (plan === 'apart' ? '' : btn('accgo', U(plan === 'move' ? 'accGoMove' : 'connect'), 'primary')) + btn('accapart', U('accGoApart'), plan === 'apart' ? 'primary' : '') + btn('accback', U('accBack'), 'ghost') + '</div>';
  } else {
    h += '<p class="small" style="margin:0">' + accSay('accMore', { a: accOf(p) }) + '</p><div class="card"><div class="mixlist" style="margin:0">' + accFree(d).map((a) => '<div><b>' + accTitle(a) + '</b><span>' + esc(accInfo(d.list[a])) + '</span></div>').join('') + '</div></div>'
      + '<div class="next">' + btn('accmore', U('add'), 'primary') + '<button type="button" class="btn ghost wide" data-act="close"' + off + '>' + U('accNoMore') + '</button></div>';
  }
  if (UI.linking) h += '<p class="small" style="text-align:center;margin:0">' + U('accWait') + '</p>';
  if (d.err) h += '<div class="fb no">' + esc(d.err) + '</div>';
  return h;
}
function accPick(a) {
  const d = UI.sheet.data, p = DB.profiles[d.pid], twin = cloudTwin(d.code, a, p);
  d.err = twin ? takenErr(d.code, a, p) : '';
  d.acc = a;
  if (twin) { refreshSheet(); return; }
  if (cloudPlan(p, d.code, a) === 'join' && !hasWork(p)) { accRun([a], true); return; } // в профиле пусто — объяснять нечего
  d.step = 'sure'; refreshSheet(); $('#sheet').scrollTop = 0;
}
// accs — что открыть; into — первый из них в самом профиле, остальные — отдельными профилями с тем же именем
async function accRun(accs, into) {
  const d = UI.sheet.data, p = DB.profiles[d.pid];
  if (UI.linking || !p || !accs.length) return;
  const more = d.step === 'more', moved = !!p.cloud && into;
  UI.linking = true; d.err = ''; refreshSheet();
  let err = '', done = 0, last = p;
  try {
    for (const a of accs) {
      if (into && !done) err = await cloudLink(p, d.code, a);
      else { const r = await cloudOpen(p.name, d.code, a); err = r.err || ''; if (r.p) last = r.p; }
      if (err) break;
      done++;
    }
  } finally { UI.linking = false; }
  const here = !!UI.sheet && UI.sheet.data === d;
  if (done && !into && !more && DB.profiles[last.id]) { DB.cur = last.id; saveDb(); }
  // экран с прежним прогрессом больше не нужен; открытое тем временем задание без ответа — тоже: оно из прежнего аккаунта
  if (done && (moved || me() !== p || !UI.view)) go({ view: null, task: null, answered: null, mixRes: null, tab: UI.view ? 'prog' : UI.tab });
  if (err) { if (here) { d.err = err; refreshSheet(); } else toast(err, 5000); return; }
  if (here) {
    if (!moved && into && !more && accs.length === 1 && accFree(d).length) { d.step = 'more'; refreshSheet(); return; } // без всплывающего сообщения: оно закрыло бы кнопки
    closeSheet();
  }
  toast(accs.length > 1 || more ? U('accDoneMany', { k: done }) : accSay('accDoneMove', { name: last.name, a: accOf(last) }), 3500);
}

SHEETS.acc = (p, d) => accSheet(d);
ENTER.inCloud = 'cloudok';
Object.assign(ACTS, {
  cloudok: () => cloudConnect(),
  accpick: (b) => accPick(+b.dataset.acc),
  accback: () => { UI.sheet.data.step = 'pick'; UI.sheet.data.err = ''; refreshSheet(); },
  accgo: () => accRun([UI.sheet.data.acc], true),
  accapart: () => accRun([UI.sheet.data.acc], false),
  accall: () => accRun(accFree(UI.sheet.data), true),
  accmore: () => accRun(accFree(UI.sheet.data), false),
});
