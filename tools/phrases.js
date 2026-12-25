// Таблица всех фраз на семи языках: docs/phrases.md. Запуск: node tools/phrases.js  (tests/lang.js проверяет, что она свежая)
const fs = require('fs');
const path = require('path');
const { load } = require('../tests/load');
const FILE = path.join(__dirname, '..', 'docs', 'phrases.md');
function table() {
  const G = load(['taskQ', 'taskX', 'taskX2', 'taskStory', 'taskOpt', 'storyParse', 'LANG'], true), { L10N } = G, src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'js', f), 'utf8');
  const cell = (v) => (v === undefined ? '' : typeof v === 'string' ? v : Object.entries(v).map(([k, x]) => k + ': ' + x).join('<br>')).replace(/\|/g, '\\|').replace(/<(\/?)b>/g, '**').replace(/[\u00a0\u202f]/g, ' ');
  const part = (title, note, keys) => '## ' + title + '\n\n' + note + '\n\n| Ключ | ' + L10N.list.map((l) => l.name).join(' | ') + ' |\n|' + '---|'.repeat(L10N.list.length + 1) + '\n'
    + keys.map((k) => '| `' + k + '` | ' + L10N.ids.map((id) => cell(L10N.dict[id][k])).join(' | ') + ' |').join('\n') + '\n';
  const all = Object.keys(L10N.dict.ru), from = (f) => all.filter((k) => new RegExp('\\b' + k + ': ').test(src(f))), own = from('05-words.js'), acc = from('04-words-accounts.js'), word = own.filter((k) => /^(st[A-Z]|u[A-Z]|c\d)/.test(k)), task = own.filter((k) => /^(q[A-Z]|when\d|sample|splash$)/.test(k));
  return '# Фразы Negative Numbers на семи языках\n\nСобрано командой `node tools/phrases.js` из `src/js/04-words-shared.js`, `src/js/04-words-accounts.js` и `src/js/05-words.js` — руками не править.\nВ фигурных скобках — подстановки; `one / few / many / other` — формы слова по числу; `[share]`, `[plus]`, `[dots]`, `[dotsv]` — значки в инструкциях.\n\n'
    + part('Задания', 'Показываются на языке заданий.', task) + '\n'
    + words(G) + '\n'
    + part('Задачи темы 15: словарь', 'На языке заданий. `st…` — текст задачи, `u…` — число с единицей или словом, `c…` — город с предлогом. English (US) — °F и ft, числа те же, города другие.', word) + '\n'
    + part('Темы, разделы и уровни', 'На языке интерфейса; `ka`, `km`, `ko`, `kw` — ещё и строкой ниже на языке заданий. «×» и «÷» в примерах меняются на знаки языка заданий.', own.filter((k) => !task.includes(k) && !word.includes(k))) + '\n'
    + part('Аккаунты, вход, «Ученик» и «Настройки»', 'На языке интерфейса; отчёт для репетитора — всегда по-русски. Файл `04-words-accounts.js` переносится в другие тренажёры без правок.', acc) + '\n'
    + part('Общие для тренажёров', 'На языке интерфейса; файл `04-words-shared.js` переносится в другие тренажёры без правок.', all.filter((k) => !own.includes(k) && !acc.includes(k)));
}
// Задачи темы 15 целиком, как их видит ученик: по два примера на каждый сюжет, числа на всех языках одни и те же
const STORIES = [['stRise', 'Поднялась'], ['stFall', 'Понизилась'], ['stDiff', 'Разница'], ['stUp', 'Водолаз вверх'], ['stDown', 'Водолаз вниз'], ['stLift', 'Лифт'], ['stHour', 'Каждый час'], ['stQuiz', 'Викторина'], ['stBird', 'Птица и рыба']];
function words(G) {
  const { L10N } = G, found = {};
  for (let i = 1; i < 400; i++) { G.seedRnd(i); const t = G.genTask(15, null, null), k = G.storyParse(t.story)[0]; (found[k] = found[k] || []).push(t); }
  let out = '## Задачи темы 15: примеры\n\nТекст, как его видит ученик, и верный ответ. По два примера на сюжет, числа на всех языках одни и те же.\n';
  for (const [k, name] of STORIES) {
    out += '\n### ' + name + '\n';
    for (const l of L10N.list) {
      G.LANG.task = l.id;
      out += '\n- **' + l.name + '**\n' + found[k].slice(0, 2).map((t) => '  - ' + G.taskStory(t.story).replace(/[\u00a0\u202f]/g, ' ') + ' → **' + G.plain(G.taskOpt(t.opts.find((o) => o.ok).h)).replace(/[\u00a0\u202f]/g, ' ') + '**\n').join('');
    }
  }
  return out;
}
module.exports = { table, FILE };
if (require.main === module) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, table()); console.log('docs/phrases.md'); }
