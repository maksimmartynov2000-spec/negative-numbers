// Проверка языков без браузера: словари полны, чужих букв нет, общие файлы ничего не знают про отрицательные числа,
// все задания на каждом языке показаны верно (запись читается обратно в ту же самую). Запуск: node tests/lang.js
const fs = require('fs');
const path = require('path');
const { load } = require('./load');
const G = load(['taskQ', 'taskX', 'taskX2', 'taskStory', 'taskOpt', 'storyParse', 'STORY', 'topicName', 'topicSub', 'LANG', 'U', 'T', 'RU'], true);
const L = G.L10N, IDS = L.ids;
let fails = 0;
const ok = (cond, what) => { if (!cond) fails++; console.log((cond ? '  ✓ ' : '  ✗ ') + what); };
const list = (a) => (a.length ? ' — ' + a.slice(0, 8).join('; ') : '');
const SRC = path.join(__dirname, '..', 'src', 'js');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const forms = (v) => (typeof v === 'string' ? [v] : Object.values(v));
const holes = (v) => [...new Set(forms(v).join(' ').match(/\{\w+\}|\[(?:share|plus|dotsv?)\]/g) || [])].sort().join(' ');

// ---------- словари ----------
const ru = L.dict.ru, keys = Object.keys(ru), bad = { miss: [], holes: [], forms: [], alien: [], marks: [] };
for (const id of IDS) {
  const d = L.dict[id];
  for (const k of keys) {
    if (d[k] === undefined) { bad.miss.push(id + ' ' + k); continue; }
    if (holes(d[k]) !== holes(ru[k])) bad.holes.push(`${id} ${k}: ${holes(d[k])} вместо ${holes(ru[k])}`);
    if (typeof d[k] !== 'string') for (const n of [0, 1, 2, 5, 11, 21, 22, 100]) if (d[k][L.rules[id].plural(n)] === undefined) bad.forms.push(`${id} ${k} (${n})`);
    if (typeof d[k] !== typeof ru[k]) bad.forms.push(id + ' ' + k);
    const text = forms(d[k]).join(' ');
    if ((id !== 'ru' && /[а-яё]/i.test(text)) || (id !== 'zh' && /[\u3400-\u9fff]/.test(text)) || (id === 'zh' && !/[\u3400-\u9fff]/.test(text) && !/^[{}\w%/：，\s°−+]*$/.test(text))) bad.alien.push(id + ' ' + k);
    if (/'|"/.test(text.replace(/<[^>]*>/g, '')) || (id === 'fr' && / [:;?!»]/.test(text)) || /\s\s|^\s|\s$/.test(text)) bad.marks.push(id + ' ' + k);
  }
  for (const k of Object.keys(d)) if (ru[k] === undefined) bad.miss.push('ru ' + k);
}
ok(keys.length > 200 && !bad.miss.length, `все фразы (${keys.length}) есть на всех ${IDS.length} языках` + list(bad.miss));
ok(!bad.holes.length, 'подстановки и значки те же, что в русском' + list(bad.holes));
ok(!bad.forms.length, 'формы слова по числу есть для любого числа' + list(bad.forms));
ok(!bad.alien.length, 'кириллица только в русском, иероглифы только в китайском' + list(bad.alien));
ok(!bad.marks.length, 'кавычки и апострофы типографские, во французском пробелы перед знаками неразрывные' + list(bad.marks));

// каждый ключ из кода есть в словаре, каждая фраза где-то нужна
const code = fs.readdirSync(SRC).filter((f) => !/^0[2-5]/.test(f)).map(read).join('\n');
const used = [...code.matchAll(/\b(?:U|T|RU|accSay)\('(\w+)'/g)].map((m) => m[1]).filter((k) => !/^(ls|lv|t|d|k|acc)$/.test(k));
ok(!used.filter((k) => ru[k] === undefined).length, 'все ключи из кода есть в словаре' + list(used.filter((k) => ru[k] === undefined)));
// общий файл 04-words-shared.js не меняем: его фразы нужны и тренажёрам, где окна ещё прежние
const keysOf = (f) => { const x = { ids: IDS, dict: {}, add: (id, d) => { x.dict[id] = Object.assign(x.dict[id] || {}, d); } }; new Function('window', read(f))({ L10N: x }); return Object.keys(x.dict.ru); };
const K = { shared: keysOf('04-words-shared.js'), acc: keysOf('04-words-accounts.js'), own: keysOf('05-words.js') };
const dead = K.acc.concat(K.own).filter((k) => !/^((ls|lv|t|d|acc|c)\d+|k[amow])$/.test(k) && !G.STORY[k] && !code.includes("'" + k + "'"));
ok(!dead.length, 'лишних фраз в словаре нет' + list(dead));
const twice = K.acc.filter((k) => K.shared.includes(k) || K.own.includes(k)).concat(K.own.filter((k) => K.shared.includes(k)));
ok(!twice.length && K.acc.every((k) => /^(acc|en|me|set|whyMove)/.test(k)), 'ни один ключ не записан в двух файлах, у фраз аккаунтов и окон свои приставки' + list(twice));

// общие файлы тренажёров
const shared = read('04-words-accounts.js').split('(function (L) {')[1] + read('04-words-shared.js').split('(function (L) {')[1] + read('02-l10n.js').split('window.L10N =')[1];
ok(!/negative|отрицат|négati|negativ|负数|NEG1/i.test(shared), 'в общих файлах нет ни слова про отрицательные числа и нет названия приложения');

// ---------- язык устройства ----------
const det = [[['ru-RU'], 'ru'], [['en-AU'], 'en-GB'], [['en-US'], 'en-US'], [['de-CH'], 'de'], [['fr-CA'], 'fr'], [['es-419'], 'es'], [['zh-TW'], 'zh'], [['id-ID', 'en-US'], 'en-US'], [['id-ID'], 'en-GB'], [[], 'en-GB']];
ok(det.every(([a, b]) => L.detect(a) === b), 'язык устройства определяется, незнакомый — English (UK)');

// ---------- задания: на каждом языке — то же самое задание ----------
// en-GB — буква в букву как внутри (и как в версии 8). Остальные: знаки меняются обратно в ту же запись, у вариантов те же числа,
// в тексте задачи — все её числа, единица ответа — та же, что в условии, среди неверных вариантов нет равного верному.
const wrong = [], N = +(process.argv[2] || 200), seen = {}, kinds = {};
const nums = (s) => (s.match(/−?\d+/g) || []);
const unit = (s) => s.replace(/^−?\d+/, '');
let n = 0;
for (const id of IDS) {
  const r = L.rules[id], back = (s) => s.split(' ').map((c) => (c === r.mul ? '×' : c === r.div ? '÷' : c)).join(' ');
  seen[id] = new Set(); kinds[id] = new Set();
  for (const t of G.TOPICS) {
    const M = t.id === 15 ? N * 5 : N;
    for (let i = 0; i < M; i++) {
      G.seedRnd(1000 * t.id + i);
      const task = G.genTask(t.id, null, null);
      G.LANG.task = id;
      const P = (s) => G.plain(s), q = task.story ? G.taskStory(task.story) : G.taskQ(task.q), x = P(G.taskX(task.x)), x2 = task.x2 ? P(G.taskX2(task.x2)) : '', o = task.opts.map((y) => P(G.taskOpt(y.h)));
      const all = [q, x, x2, ...o].join(' | '), say = (m) => wrong.push(`${id} тема ${t.id}: ${m} — ${all.slice(0, 220)}`);
      n++;
      if (id === 'en-GB' && (q !== (task.story || task.q) || G.taskX(task.x) !== task.x || (task.x2 && G.taskX2(task.x2) !== task.x2) || task.opts.some((y) => G.taskOpt(y.h) !== y.h))) say('не как в версии 8');
      if (/[[\]{}]|undefined|NaN/.test(all)) say('дыра');
      if (r.mul !== '×' && /[×÷]/.test(all)) say('чужой знак');
      if (back(x) !== P(task.x)) say('запись другая');
      if (task.x2 && nums(x2).join() !== nums(P(task.x2)).join()) say('подстановка другая');
      if (new Set(o).size !== 6) say('одинаковые варианты');
      task.opts.forEach((y, k) => { const w = P(y.h); if (task.x || task.story ? nums(w)[0] !== nums(o[k])[0] || nums(o[k]).length !== 1 : back(o[k]) !== w) say('вариант другой: ' + w); });
      if (task.story) {
        const p = G.storyParse(task.story);
        if (!p) { say('задача не узнана'); continue; }
        kinds[id].add(p[0]);
        for (const k in p[1]) if (G.STORY[p[0]][k] !== 'city' && !nums(q).includes(nums(p[1][k])[0])) say('нет числа ' + p[1][k]);
        const u = new Set(o.map(unit)); if (u.size !== 1) say('разные единицы');
        const un = [...u][0]; if (un && !q.includes(un)) say('единица ответа не как в условии');
        if (id !== 'en-GB' && id !== 'en-US' && q === task.story) say('не переведена');
        if (id === 'en-US' && /°C|\d.m\b|metre|midday|lift|car park/.test(all)) say('британское слово или единица');
        if (/  | [,.]/.test(q) || (id === 'fr' && / [?:]/.test(q))) say('пробелы');
      } else { seen[id].add(q); if (!/^en/.test(id) && q === task.q) say('не переведено'); }
    }
  }
}
ok(!wrong.length, `задания на всех языках: ${n} — те же числа, знаки, единицы` + list(wrong));
ok(IDS.every((id) => seen[id].size === 4 && kinds[id].size === Object.keys(G.STORY).length), 'на каждом языке — все четыре формулировки и все девять сюжетов задач');
// числа со словом: 1–12 на каждом языке, форма слова существует
G.LANG.task = 'ru';
ok(['1 очко', '2 очка', '5 очков', '11 очков'].every((s) => G.T('uPoints', { v: parseInt(s), n: parseInt(s) }) === s), 'русские окончания: 1 очко, 2 очка, 5 очков');
ok(G.taskStory('Какая-то задача другой версии: −3 °C?') === 'Какая-то задача другой версии: −3 °C?' && G.taskQ('Simplify') === 'Simplify', 'незнакомое задание показывается как есть');

// ---------- темы: 49 пар ----------
const tb = [];
for (const ui of IDS) for (const task of IDS) {
  G.LANG.ui = ui; G.LANG.task = task;
  const dot = L.rules[task].mul !== '×';
  for (const t of G.TOPICS) for (const s of [G.topicName(t.id), G.topicSub(t.id)]) if (!s || /[[\]{}]/.test(s) || (dot && /[×÷]/.test(s))) tb.push(`${ui}/${task} ${t.id}: ${s}`);
}
ok(!tb.length, 'названия тем во всех 49 парах: без дыр, знаки — как в заданиях' + list(tb));
ok(!L.missing.length, 'ни одна фраза не потерялась' + list([...L.missing]));

// ---------- таблица фраз ----------
const P = require('../tools/phrases');
ok(fs.existsSync(P.FILE) && fs.readFileSync(P.FILE, 'utf8') === P.table(), 'docs/phrases.md свежая (обновить: node tools/phrases.js)');

console.log(fails ? `\nНе прошло: ${fails}` : '\nВсё прошло');
process.exit(fails ? 1 : 0);
