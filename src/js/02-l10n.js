// ===================== Языки: правила и функции =====================
// Общий файл тренажёров: перенесён из Averages (репозиторий numbers, версия 8) без изменений, про дроби ничего не знает — брать как есть.
//   L10N.list            — языки и их названия на них самих;  L10N.detect(navigator.languages) — язык устройства
//   L10N.rules[язык]     — запись: десятичный знак, разряды, × ÷, деньги, перечисление, союз, порядковые, формы числа
//   L10N.num / money / list / join / ord / count — число, сумма, «5; 7», «5 и 7», «3-е», «72 балла»
//   L10N.add(язык, словарь), L10N.say(язык интерфейса, язык заданий, ключ, подстановки) — фразы
//   L10N.number / numbers — разбор ввода: точка и запятая при любом языке, любой обычный разделитель и союз
// Фраза — строка с {подстановками}. Варианты: { same, mix } — языки совпали (термины склоняются) или различаются
// (термины вставлены как есть); { one, few, many, other } — форма по числу n.
// Нет перевода — ошибка: она попадает в L10N.missing и валит проверку (tools/lang-test.js); на экране — сам ключ.
window.L10N = (function () {
  'use strict';
  var NB = '\u00a0', NNB = '\u202f';
  var list = [
    { id: 'ru', name: 'Русский', html: 'ru' },
    { id: 'en-GB', name: 'English (UK)', html: 'en-GB' },
    { id: 'en-US', name: 'English (US)', html: 'en-US' },
    { id: 'de', name: 'Deutsch', html: 'de' },
    { id: 'fr', name: 'Français', html: 'fr' },
    { id: 'es', name: 'Español', html: 'es' },
    { id: 'zh', name: '中文', html: 'zh-Hans' }
  ];
  var ids = list.map(function (l) { return l.id; });
  function has(id) { return ids.indexOf(id) > -1; }
  function html(id) { return list[ids.indexOf(id)].html; }
  function base(id) { return id.slice(0, 2); }

  // Первый подходящий из языков устройства. en-US → US, прочие английские → UK; любой es, любой zh; ничего нет → UK.
  function detect(langs) {
    for (var i = 0; i < (langs || []).length; i++) {
      var l = String(langs[i]).toLowerCase().replace(/_/g, '-'), b = l.split('-')[0];
      if (b === 'en') return /^en(-[a-z]{4})?-us\b/.test(l) ? 'en-US' : 'en-GB';
      if (has(b)) return b;
    }
    return 'en-GB';
  }

  function onePlural(n) { return n === 1 ? 'one' : 'other'; }
  // groupMin — с какого числа цифр отделять разряды (по-испански 3600, но 36 000)
  var rules = {
    'ru': { dec: ',', group: NB, groupMin: 4, mul: '·', div: ':', sign: '₽', money: '{v}' + NB + '{s}', sep: '; ', and: ' и ', ord: '{n}-е',
      plural: function (n) { var d = n % 10, h = n % 100; return n % 1 ? 'few' : h >= 11 && h <= 14 ? 'many' : d === 1 ? 'one' : d >= 2 && d <= 4 ? 'few' : 'many'; } },
    'en-GB': { dec: '.', group: ',', groupMin: 4, mul: '×', div: '÷', sign: '£', money: '{s}{v}', sep: ', ', and: ' and ', plural: onePlural, ord: null },
    'en-US': { dec: '.', group: ',', groupMin: 4, mul: '×', div: '÷', sign: '$', money: '{s}{v}', sep: ', ', and: ' and ', plural: onePlural, ord: null },
    'de': { dec: ',', group: '.', groupMin: 4, mul: '·', div: ':', sign: '€', money: '{v}' + NB + '{s}', sep: '; ', and: ' und ', plural: onePlural, ord: '{n}.' },
    'fr': { dec: ',', group: NNB, groupMin: 4, mul: '×', div: '÷', sign: '€', money: '{v}' + NB + '{s}', sep: NNB + '; ', and: ' et ', ord: '{n}ᵉ',
      plural: function (n) { return Math.abs(n) < 2 ? 'one' : 'other'; } },
    'es': { dec: ',', group: NB, groupMin: 5, mul: '·', div: ':', sign: '€', money: '{v}' + NB + '{s}', sep: '; ', and: ' y ', plural: onePlural, ord: '{n}.º' },
    'zh': { dec: '.', group: '', groupMin: 99, mul: '×', div: '÷', sign: '元', money: '{v}' + NB + '{s}', sep: '、', and: '和', plural: function () { return 'other'; }, ord: '{n}' }
  };

  function num(id, v) {
    var r = rules[id], s = String(Math.round(Math.abs(v) * 100) / 100).split('.');
    if (s[0].length >= r.groupMin) s[0] = s[0].replace(/\B(?=(\d{3})+$)/g, r.group);
    return (v < 0 ? '−' : '') + s.join(r.dec);
  }
  function money(id, v) { return rules[id].money.replace('{v}', num(id, v)).replace('{s}', rules[id].sign); }
  function sepList(id, vals) { return vals.map(function (v) { return num(id, v); }).join(rules[id].sep); }
  // «a, b и c»: союз — перед последним
  function join(id, words) {
    if (words.length < 2) return words.join('');
    return words.slice(0, -1).join(id === 'zh' ? '、' : ', ') + rules[id].and + words[words.length - 1];
  }
  function ord(id, k) {
    if (rules[id].ord) return rules[id].ord.replace('{n}', k);
    var h = k % 100, d = k % 10;
    return k + (h > 10 && h < 14 ? 'th' : d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th');
  }
  function form(id, n, forms) {
    var f = forms[rules[id].plural(n)];
    return f === undefined ? forms.other : f;
  }
  // число со словом: forms — { one: '{v} балл', few: '{v} балла', … }
  function count(id, n, forms) { return form(id, n, forms).replace('{v}', num(id, n)); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- словари ----------
  var dict = {}, missing = [];
  // французский: неразрывный пробел перед : ; ? ! и внутри « »
  function typo(id, v) {
    if (id !== 'fr') return v;
    if (typeof v === 'string') return v.replace(/ ([:»])/g, NB + '$1').replace(/ ([;?!])/g, NNB + '$1').replace(/« /g, '«' + NB);
    var o = {}; for (var k in v) o[k] = typo(id, v[k]); return o;
  }
  function add(id, words) { dict[id] = dict[id] || {}; for (var k in words) dict[id][k] = typo(id, words[k]); }
  function lost(id, key) { var m = id + ': ' + key; if (missing.indexOf(m) < 0) missing.push(m); return '[' + key + ']'; }
  function word(id, key) { var v = dict[id] && dict[id][key]; return v === undefined ? lost(id, key) : v; }
  function say(ui, task, key, p) {
    var v = word(ui, key);
    if (v && v.same !== undefined) v = base(ui) === base(task) ? v.same : v.mix;
    if (v && typeof v === 'object') v = form(ui, p && p.n, v);
    if (typeof v !== 'string') return lost(ui, key);
    return v.replace(/\{(\w+)\}/g, function (m, k) { return p && p[k] !== undefined ? p[k] : lost(ui, key + ' {' + k + '}'); });
  }

  // ---------- разбор ввода ----------
  // Полноширинные цифры и знаки → обычные; любые пробелы → пробел.
  function plain(s) {
    return String(s).replace(/[\uff01-\uff5e]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/[\s\u00a0\u202f\u2007\u2009\u3000]/g, ' ').replace(/。/g, '.');
  }
  // Одно число: десятичный знак — точка или запятая при любом языке.
  function number(s) {
    s = plain(s).replace(/ /g, '').replace(',', '.');
    return s === '' ? NaN : Number(s);
  }
  // Несколько целых чисел. Разделяют запятая, точка с запятой, 、 , пробел или союз. Но пробел бывает и внутри числа:
  // «2 000». Он считается частью числа, если после него ровно три цифры. Запись двусмысленная («100 200» — это 100200
  // или 100 и 200?) — выбираем прочтение, все числа которого есть среди have; подходят оба — то, где чисел меньше.
  function numbers(s, have) {
    have = have || [];
    var out = [];
    plain(s).replace(/、|&|(^|[\s\d])(?:и|and|und|et|y|e)(?=[\s\d]|$)|[和与跟及]/gi, function (m, p) { return (p || '') + ','; })
      .split(/[,;]+/).forEach(function (part) {
        var tk = part.trim().split(/\s+/).filter(Boolean), best = null;
        if (!tk.length) return;
        (function walk(i, acc) {
          if (i === tk.length) {
            var miss = acc.filter(function (v) { return have.indexOf(v) === -1; }).length;
            if (!best || miss < best.miss || (miss === best.miss && acc.length < best.vals.length)) best = { miss: miss, vals: acc.slice() };
            return;
          }
          var j = i, txt = tk[i];
          acc.push(Number(txt)); walk(i + 1, acc); acc.pop();
          if (!/^\d{1,3}$/.test(txt)) return;
          while (j + 1 < tk.length && /^\d{3}$/.test(tk[j + 1])) { j++; txt += tk[j]; acc.push(Number(txt)); walk(j + 1, acc); acc.pop(); }
        })(0, []);
        out = out.concat(best.vals);
      });
    return out;
  }

  return { list: list, ids: ids, has: has, html: html, base: base, detect: detect, rules: rules, num: num, money: money, sepList: sepList, join: join,
    ord: ord, count: count, cap: cap, add: add, word: word, say: say, dict: dict, missing: missing, number: number, numbers: numbers };
})();
