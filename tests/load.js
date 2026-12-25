// Загружает ядро приложения (src/js/00–29) в отдельную область, как в браузере, и отдаёт его имена.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const NAMES = ['ev', 'render', 'plain', 'seedRnd', 'TOPICS', 'TOPIC', 'genTask', 'topicOn', 'LEVELS', 'KINDS', 'KIND_IDS', 'L10N'];
function load(extra, all, globals) {
  const dir = path.join(__dirname, '..', 'src', 'js');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && (all ? f < '4' : f < '3')).sort();
  const code = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const ctx = vm.createContext(Object.assign({ console }, globals));
  ctx.window = ctx; // словари (02–05) кладут себя в window
  return vm.runInContext(code + '\n;({' + NAMES.concat(extra || []).join(',') + '})', ctx);
}
module.exports = { load };
