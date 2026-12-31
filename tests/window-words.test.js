'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { BUILTIN_LANGUAGES, SHEETS_TRANSLATION_KEYS, validateWindowWords } = require('../src/language-service');

const src = path.join(__dirname, '..', 'src');
const read = (...parts) => fs.readFileSync(path.join(src, ...parts), 'utf8');
const wordsOf = code => validateWindowWords(JSON.parse(read('window-words', `${code}.json`)));
const translated = BUILTIN_LANGUAGES.filter(language => !language.code.startsWith('en-'));
const blanks = text => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();

function translatorFor(code) {
  const window = {};
  vm.runInNewContext(read('window-words.js'), { window, document: {}, WeakMap, Set });
  return window.BrightdeskWindowWords.makeTranslator(wordsOf(code));
}

test('every language has every word of the window, with the same blanks', () => {
  const expected = Object.keys(wordsOf('fr-FR')).sort();
  assert.ok(expected.length > 300);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual(Object.keys(words).sort(), expected, code);
    for (const [english, shown] of Object.entries(words)) assert.deepEqual(blanks(shown), blanks(english), `${code}: ${english}`);
  }
  assert.deepEqual(fs.readdirSync(path.join(src, 'window-words')).filter(file => !file.startsWith('en-')).sort(), translated.map(language => language.file).sort());
});

test('the newer languages have every word of the language page', () => {
  for (const { code, file } of translated) {
    const { translations, direction } = JSON.parse(read('languages', file));
    // Sheets shows the English word, translated by the window, for the two the first languages lack.
    if (!['fr-FR', 'de-DE', 'es-ES'].includes(code)) assert.deepEqual(SHEETS_TRANSLATION_KEYS.filter(key => !translations[key]?.trim()), [], code);
    assert.equal(direction, ['ar-SA', 'ur-PK', 'fa-IR', 'he-IL'].includes(code) ? 'rtl' : 'ltr');
  }
});

test('cells, totals and shortcuts are kept when a word is translated', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Cell A1'), 'Zelle A1');
  assert.equal(say('Cell AB12:AC40'), 'Zelle AB12:AC40');
  assert.equal(say('Sum: 1,204'), 'Summe: 1,204');
  assert.equal(say('Bold (Ctrl+B)'), 'Fett (Ctrl+B)');
});

test('messages are translated, and names in them stay as they were written', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Chart deleted'), 'Diagramm gelöscht');
  assert.equal(say('Showing 12 of 40 data rows · 2 column filters'), '12 von 40 Datenzeilen angezeigt · 2 Spaltenfilter');
  assert.equal(say('Sorted column B A to Z'), 'Spalte B von A bis Z sortiert');
  assert.equal(say('Pasted 3 rows × 2 columns at C4'), '3 Zeilen × 2 Spalten bei C4 eingefügt');
  // A sheet that somebody named like a word of the window keeps its own name.
  assert.equal(say('Delete the worksheet “Data”?'), 'Das Arbeitsblatt „Data“ löschen?');
  assert.equal(say('Downloading update: 42%'), 'Update wird heruntergeladen: 42 %');
});

test('the computer’s own small windows ask in the chosen language', () => {
  const asked = [];
  const window = { confirm: message => { asked.push(message); return true; } };
  const document = { querySelectorAll: () => [], body: {} };
  class MutationObserver { observe() {} disconnect() {} }
  vm.runInNewContext(read('window-words.js'), { window, document, WeakMap, Set, MutationObserver });
  const question = 'Delete the worksheet “Budget”?';
  assert.equal(window.confirm(question), true);
  window.BrightdeskWindowWords.setWords(wordsOf('ja-JP'));
  window.confirm(question);
  window.BrightdeskWindowWords.setWords({});
  window.confirm(question);
  assert.deepEqual(asked, [question, 'ワークシート「Budget」を削除しますか?', question]);
});

test('words that are not from the window stay as they are', () => {
  const say = translatorFor('de-DE');
  for (const own of ['Holiday costs', 'Cell of the month', 'constructor', 'toString']) assert.equal(say(own), own);
});

test('words from the workbook are never translated in menus and pop-up windows', () => {
  assert.match(read('window-words.js'), /if \(ownWords\.has\(node\.data\.trim\(\)\) && parent\.closest\(OPENED\)\) return;/);
  assert.match(read('app.js'), /english\[key\]\]\)\), wordsInWorkbook\);/);
  assert.match(read('sheets-data-window.js'), /caption: name,\s+own: true,/);
  assert.match(read('frame', 'frame-window.js'), /if \(own\) item\.dataset\.ownWords = '';/);
});

test('shortcuts and the cell mode do not depend on the language that is shown', () => {
  assert.match(read('frame', 'shortcuts.js'), /const captionOf = button => englishOf\(/);
  assert.doesNotMatch(read('sheets-window.js'), /textContent === 'Ready'/);
});

test('the Insert and Delete menus of the Home ribbon use a name that exists there', () => {
  const ribbon = read('sheets-window.js');
  for (const name of ['Insert', 'Delete']) assert.ok(ribbon.includes(`window.BrightdeskFrame.menu(button, '${name}', [`), name);
});

test('a button that the window translated keeps its own English name', () => {
  const window = {};
  const listeners = {};
  const text = { nodeType: 3, data: 'Data', parentElement: null };
  const button = { nodeType: 1, tagName: 'BUTTON', closest: () => null, matches: () => false, hasAttribute: () => false, getAttribute: () => null, get textContent() { return text.data; } };
  text.parentElement = button;
  const walker = () => { const nodes = [text]; return { nextNode() { this.currentNode = nodes.shift(); return Boolean(this.currentNode); } }; };
  const document = { body: {}, createTreeWalker: walker, querySelectorAll: selector => (selector === '#ribbon-tabs' ? [button] : []) };
  class MutationObserver { observe() { listeners.on = true; } disconnect() {} }
  vm.runInNewContext(read('window-words.js'), { window, document, MutationObserver, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 } });
  // 'Data' is the Italian word for Date, and also the English name of this tab.
  window.BrightdeskWindowWords.setWords(wordsOf('it-IT'), { Data: 'Date' });
  assert.equal(text.data, 'Dati');
  assert.equal(window.BrightdeskWindowWords.nameOf(button), 'Data');
});

test('hover tips are translated, and their keys, function names and version stay the same', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('Open your email program with the chosen cells as text (Ctrl+Shift+E)'), 'Ihr E-Mail-Programm mit den ausgewählten Zellen als Text öffnen (Ctrl+Shift+E)');
  assert.equal(say('SUM: Add the numbers'), 'SUM: Die Zahlen addieren');
  assert.equal(say('Descriptive statistics'), 'Beschreibende Statistik');
  assert.equal(say('Version 0.1.0. Free and independent. Your workbooks stay on this device.'), 'Version 0.1.0. Kostenlos und unabhängig. Ihre Arbeitsmappen bleiben auf diesem Gerät.');
});

test('every tip written in the Sheets window has a word in every language', () => {
  const tips = new Set();
  for (const file of fs.readdirSync(src).filter(name => name.startsWith('sheets-') && name.endsWith('.js'))) {
    for (const match of read(file).matchAll(/\b(?:hint|title|tip):\s*'((?:[^'\\]|\\.)+)'/g)) {
      const text = match[1].replace(/\\'/g, "'").replace(/ \((?:Ctrl|Alt|Shift|F\d)[^)]*\)$/, '');
      if (/[a-z]/.test(text)) tips.add(text);
    }
  }
  assert.ok(tips.size > 60, `only ${tips.size} tips found`);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual([...tips].filter(tip => !Object.hasOwn(words, tip)), [], code);
  }
});

test('the start page and every template are shown in every language', () => {
  const { items } = require('../src/sheets-templates.js');
  const gallery = ['Start new', 'Start from nothing', 'Templates', 'More templates', 'Search for templates', 'What is inside', 'Create'];
  const shown = [...gallery];
  for (const item of items) shown.push(item.name, item.group, item.about, ...item.inside);
  assert.ok(items.length > 20, `only ${items.length} templates`);
  for (const language of translated) {
    const words = wordsOf(language.code);
    for (const english of shown) assert.ok(words[english], `${language.code}: no word for ${english}`);
  }
  const say = translatorFor('de-DE');
  assert.equal(say('Monthly budget'), 'Monatsbudget');
  assert.equal(say('Enter a value or formula'), 'Einen Wert oder eine Formel eingeben');
  assert.equal(say('New sheet (Shift+F11)'), 'Neues Blatt (Shift+F11)');
});

test('a sheet name on a tab stays as it was written, and the tip on the tab is translated', () => {
  const window = {};
  const list = { className: 'sheet-tab-list' };
  const text = { nodeType: 3, data: 'Monthly budget', parentElement: null };
  const attributes = { title: 'Drag to move. Double-click to rename. Right-click for more.' };
  const tab = {
    nodeType: 1,
    tagName: 'BUTTON',
    closest: selector => (selector === '.sheet-tab-list' ? list : null),
    matches: () => false,
    hasAttribute: name => name in attributes,
    getAttribute: name => attributes[name] ?? null,
    setAttribute: (name, value) => { attributes[name] = value; },
    get textContent() { return text.data; }
  };
  text.parentElement = tab;
  const walker = () => { const nodes = [text]; return { nextNode() { this.currentNode = nodes.shift(); return Boolean(this.currentNode); } }; };
  const document = { body: {}, createTreeWalker: walker, querySelectorAll: selector => (selector === '#sheet-tabs' ? [tab] : []) };
  class MutationObserver { observe() {} disconnect() {} }
  vm.runInNewContext(read('window-words.js'), { window, document, MutationObserver, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 }, NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 } });
  window.BrightdeskWindowWords.setWords(wordsOf('de-DE'), {});
  assert.equal(text.data, 'Monthly budget');
  assert.equal(attributes.title, 'Ziehen zum Verschieben. Doppelklicken zum Umbenennen. Rechtsklick für mehr.');
});
test("the Print page and the File pages are shown in every language", () => {
  const shown = new Set([
    // Wording that is put together while the program runs.
    "Print all pages",
    "Print the page in the preview",
    "Type the page numbers",
    "Only print odd pages",
    "Only print even pages",
    "Excel workbook",
    "{count} page per sheet",
    "{count} pages per sheet",
    "of {count}",
    "Top and bottom {number} cm, sides {number2} cm",
    "Show the Home page when {name} starts",
  ]);
  const settings = /frame\.start\(\{[\s\S]*?templates:/.exec(
    read("sheets-window.js"),
  )[0];
  const sources = [
    settings,
    ...[
      ["vendor", "brightdesk-printing", "desktop", "print-page.js"],
      ["vendor", "brightdesk-printing", "desktop", "print-settings.js"],
      ["frame", "file-area.js"],
    ].map((file) => read(...file)),
  ];
  for (const source of sources) {
    for (const [, literal] of source.matchAll(
      /(?:\b(?:caption|about|action|note|title|placeholder|label):|\w+: \[|\b(?:say|box|setAttribute\('aria-label',|setAttribute\('title',)\(?)\s*'((?:[^'\\]|\\.)+)'/g,
    )) {
      const words = literal.replace(/\\'/g, "'");
      if (/^[A-Z].*[a-z]{2}/.test(words)) shown.add(words);
    }
  }
  // These papers have the same name everywhere.
  for (const paper of ["Letter", "Legal", "Tabloid"]) shown.delete(paper);
  // This is written on the page as 'Excel workbook'.
  shown.delete("Save as Excel workbook…");
  assert.ok(shown.size > 60, `only ${shown.size} phrases found`);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual(
      [...shown].filter((english) => !Object.hasOwn(words, english)),
      [],
      code,
    );
  }
  const say = translatorFor("de-DE");
  assert.equal(say("1 page per sheet"), "1 Seite pro Blatt");
  assert.equal(say("21 cm x 29.7 cm"), "21 × 29.7 cm");
  assert.equal(
    say("Pages per sheet: 4 pages per sheet"),
    "Seiten pro Blatt: 4 Seiten pro Blatt",
  );
  assert.equal(
    say("Show the Home page when Brightdesk Sheets starts"),
    "Startseite anzeigen, wenn Brightdesk Sheets gestartet wird",
  );
});

test("a sheet of paper and a worksheet have their own words", () => {
  const say = translatorFor("ja-JP");
  // The Print page turns over paper; the shortcut goes to another worksheet.
  assert.notEqual(say("Next sheet"), say("Next worksheet"));
  const { groups } = require("../src/sheets-shortcuts.js");
  const does = groups.flatMap((group) =>
    group.entries.map((entry) => entry.does),
  );
  assert.ok(does.includes("Next worksheet") && !does.includes("Next sheet"));
  // The product of numbers is not a product that somebody sells.
  assert.notEqual(say("Product of the numbers"), say("Product"));
});

test("every shape has a name in every language, and is found by it", () => {
  const library = require("../src/shape-library");
  const shapes = library.GROUPS.flatMap((group) => [
    group,
    ...library.names(group),
  ]);
  assert.ok(shapes.length > 150);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual(
      shapes.filter(
        (name) =>
          !Object.hasOwn(words, name) && !/^Star with \d+ points$/.test(name),
      ),
      [],
      code,
    );
    assert.notEqual(
      translatorFor(code)("Star with 12 points"),
      "Star with 12 points",
      code,
    );
  }
  assert.match(
    read("sheets-draw-window.js"),
    /\$\{name\} \$\{group\}\\n\$\{shown\(name\)\} \$\{shown\(group\)\}/,
  );
});

test("the Fonts window is shown in every language, and names of fonts stay as they are", () => {
  const ui = [
    "font-menu.mjs",
    "font-preview.mjs",
    "font-picker.mjs",
    "shared.mjs",
  ]
    .map((file) => read("vendor", "brightdesk-type-preview", "ui", file))
    .join("\n");
  const shown = new Set([
    "All fonts",
    "Online fonts",
    "Installed",
    "In all programs on this computer",
    "All categories",
    "Any language",
    "Sans Serif",
    "Serif",
    "Display",
    "Handwriting",
    "Monospace",
    "Other",
    "System Fonts",
    "No fonts match these choices.",
  ]);
  for (const [, words] of ui.matchAll(
    /(?:\btext:|placeholder:|'aria-label':|\bbutton\(|\brow\(|title: onDownload \?|label:) '([A-Z][^']+)'/g,
  ))
    shown.add(words);
  for (const [, words] of ui.matchAll(
    /(?:\w{4}|MONO|SOFT|WONK): '([A-Z][a-z]+(?: size)?)'/g,
  ))
    shown.add(words);
  assert.ok(shown.size > 40, `only ${shown.size} phrases found`);
  for (const { code } of translated) {
    const words = wordsOf(code);
    assert.deepEqual(
      [...shown].filter((english) => !Object.hasOwn(words, english)),
      [],
      code,
    );
  }
  const source = read("window-words.js");
  for (const own of [
    ".bd-list-name",
    ".bd-title",
    ".bd-specimen",
    ".bd-controls option",
    ".bd-style-row h3",
    ".bd-compare-row h3",
  ])
    assert.ok(source.includes(own), own);
  const say = translatorFor("de-DE");
  assert.equal(say("Sans Serif · 18 styles"), "Serifenlos · 18 Schnitte");
  assert.equal(say("Online · Handwriting"), "Online · Handschrift");
  assert.equal(say("2,153 fonts"), "2,153 Schriftarten");
  assert.equal(say("Sunrise, Online"), "Sunrise, online");
  assert.equal(
    say("Downloading Inter Tight… 40%"),
    "Inter Tight wird heruntergeladen … 40 %",
  );
});

test('the font list and the size list are found in every language', () => {
  const [, fonts, sizes] = /data-font-menus="([^"]+)" data-size-menus="([^"]+)"/.exec(read('index.html'));
  // A label is translated, so a menu that is looked for by its label is only found in English.
  assert.doesNotMatch(fonts + sizes, /aria-label|title/);
  assert.equal(fonts, "select[data-font-menu='font']");
  assert.equal(sizes, "select[data-font-menu='size']");
  const ribbon = read('sheets-window.js');
  assert.match(ribbon, /fontFamily: value \}\)\r?\n  \}\)\.dataset\.fontMenu = 'font';/);
  assert.match(ribbon, /fontSize: Number\(value\) \}\)\r?\n  \}\)\.dataset\.fontMenu = 'size';/);
});

test('in Arabic, words start next to their icon', () => {
  assert.match(read('sheets-window.css'), /\[dir="rtl"\] :is\(\.bd-file-row, \.bd-print-box[^}]*text-align: right/);
});

test('every function that has a description shows it in every language', () => {
  const code = read('sheets-tools.js');
  const start = code.indexOf('const HELP = {');
  assert.ok(start > 0);
  const help = [...code.slice(start, code.indexOf('};', start)).matchAll(/^\s+[A-Z]+: (['"])(.+)\1,?$/gm)].map(match => match[2]);
  assert.ok(help.length > 45, `only ${help.length} descriptions were found`);
  for (const { code: language } of translated) {
    // Some words are the same in both languages, such as Square root in Filipino, so this looks in the list of words.
    const words = JSON.parse(read(`window-words/${language}.json`));
    assert.deepEqual(help.filter(text => !words[text]), [], language);
  }
});

test('the windows of the Insert, Data, Review and Page Layout tabs are shown in every language', () => {
  const windows = {
    'sheet-controls.js': ['Spinner (up and down)', 'Go to the cell'],
    'sheet-joins.js': ['Only rows that are in both'],
    'sheets-analysis-window.js': ['Leave out repeated rows', 'Watch the chosen cells', 'Put together'],
    'sheets-care-window.js': ['Nothing to put right on this sheet.', 'The two passwords are not the same.'],
    'sheets-data-window.js': ['Another sign', 'The answer it must give', 'New name'],
    'sheets-study-window.js': ['Cells with the numbers', 'Work it out', 'Make the table'],
    'sheets-views-window.js': ['Put it on the sheet', 'Titles on every page']
  };
  for (const [file, phrases] of Object.entries(windows)) {
    const code = read(file);
    for (const phrase of phrases) {
      assert.ok(code.includes(phrase), `${file} no longer says: ${phrase}`);
      for (const { code: language } of translated) assert.notEqual(translatorFor(language)(phrase), phrase, `${language}: ${phrase}`);
    }
  }
});

test('phrases with cells, numbers and names in them are translated, and those parts stay as they are', () => {
  const say = translatorFor('de-DE');
  assert.equal(say('For A1:C9, the best one first.'), 'Für A1:C9, das beste zuerst.');
  assert.equal(say('Search 480 functions'), '480 Funktionen durchsuchen');
  assert.equal(say('Repeat row 1'), 'Zeile 1 wiederholen');
  assert.equal(say('Repeat column A'), 'Spalte A wiederholen');
  assert.equal(say('3 pages on paper. Drag a blue line to end a page sooner.').startsWith('3 Seiten auf Papier.'), true);
  assert.equal(say('Type the password of “Budget.xlsx” to open it.').includes('„Budget.xlsx“'), true);
});

test('every shortcut on the Shortcuts page and every finding of error checking is shown in every language', () => {
  const shortcuts = [...read('sheets-shortcuts.js').matchAll(/does: '([^']+)'/g)].map(match => match[1]);
  const checker = read('sheet-checker.js');
  const start = checker.indexOf("'This formula divides by nothing'");
  const findings = [...checker.slice(start, checker.indexOf('};', start)).matchAll(/'([A-Z][^'#]+ [^'#]+)'/g)].map(match => match[1]);
  assert.ok(shortcuts.length > 60, `only ${shortcuts.length} shortcuts were found`);
  assert.ok(findings.length > 15, `only ${findings.length} findings were found`);
  for (const { code: language } of translated) {
    // Some words are the same in both languages, such as Date in French, so this looks in the list of words.
    const words = JSON.parse(read(`window-words/${language}.json`));
    assert.deepEqual([...shortcuts, ...findings].filter(text => !words[text]), [], language);
  }
});

test('messages that count or name cells are translated for one and for more', () => {
  const messages = ['1 thing to look at', '4 things to look at', '1 repeated row removed. 8 left.', '2 repeated rows removed. 7 left.', '1 arrow added. Press again to go further.', '3 arrows added. Press again to go further.', 'Found in 1 cell. Now at B4.', 'Found in 12 cells. Now at B4.', '1 cell changed.', '12 cells changed.', 'Every page begins with row 1', 'The mistake starts in B4.', 'Colour rule added to A1:B6', 'B4 has no formula in it.', 'No value of B4 was found that gives 12.5.'];
  for (const { code: language } of translated) {
    const say = translatorFor(language);
    for (const message of messages) {
      assert.notEqual(say(message), message, `${language}: ${message}`);
      assert.doesNotMatch(say(message), /[{}]/, `${language}: ${message}`);
      const cell = message.match(/[A-Z]\d(?::[A-Z]\d)?/)?.[0];
      if (cell) assert.ok(say(message).includes(cell), `${language}: ${message}`);
    }
  }
});

test('the filter menu, the sheet tab menu and the save question are shown in every language', () => {
  const places = {
    'app.js': ['Search values', 'Clear selection', '(Blanks)', 'Clear filter', 'Apply', 'No matching values'],
    'sheet-tab-menu.js': ['Rename', 'Move or copy…', 'Move or copy', 'Before sheet', '(move to end)', 'Create a copy', 'Tab colour', 'Teal', 'Hide', 'Unhide…', 'Unhide', 'Unhide sheet', 'Sheet name'],
    'frame/frame-window.js': ['Save your changes first?', 'This document has changes that are not saved yet.', 'Save and go on', 'Not saved'],
    'sheet-navigation.js': ['Enter a valid cell reference, such as A1 or AA20.'],
    'sheet-range.js': ['Choose a valid cell range.']
  };
  for (const [file, phrases] of Object.entries(places)) {
    const code = read(file);
    for (const phrase of phrases) {
      assert.ok(code.includes(`'${phrase}'`), `${file} no longer says: ${phrase}`);
      for (const { code: language } of translated) assert.ok(Object.hasOwn(wordsOf(language), phrase), `${language}: ${phrase}`);
    }
  }
  const together = ['Filter column AB', 'Edit active filter for column B', 'Filter options for column A', 'Search values in column A', '3 selected · 4 values', 'Showing 200 of 1250 matches. Search to narrow the list.', 'Worksheet names cannot contain: \\ / ? * [ or ].'];
  for (const { code } of translated) for (const text of together) assert.notEqual(translatorFor(code)(text), text, `${code}: ${text}`);
  const say = translatorFor('de-DE');
  assert.equal(say('Filter column AB'), 'Spalte AB filtern');
  assert.equal(say('3 selected · 4 values'), '3 ausgewählt · 4 Werte');
});

test('the filter menu is translated, and the values from the cells stay as they were typed', () => {
  const code = read('app.js');
  const start = code.indexOf('function renderSheetFilterMenu(');
  const menu = code.slice(start, code.indexOf('\nfunction ', start + 1));
  assert.match(menu, /renderOptions\(\);\s+\/\/[^\n]+\s+window\.BrightdeskWindowWords\.show\(menu\);/);
  assert.match(menu, /if \(value !== ''\) label\.dataset\.ownWords = '';/);
  assert.match(read('window-words.js'), /\[data-own-words\]/);
  // Arabic is read from right to left, also in a menu inside the grid, and long words stay inside the menu.
  assert.match(menu, /menu\.dir = document\.documentElement\.dir \|\| 'ltr';/);
  assert.match(read('styles.css'), /\.sheet-filter-footer\{\s+display:flex;\s+flex-wrap:wrap;/);
  assert.match(code, /filterButton\.title = window\.BrightdeskWindowWords\.say\(/);
});

test('every word in the answers of the Data Analysis tools is shown in every language', () => {
  const stats = require('../src/sheet-statistics.js');
  const study = read('sheets-study-window.js');
  const typed = 'Mean';
  const a = { name: typed, values: [12, 15, 11, 19, 14, 18, 16, 13] };
  const b = { name: typed, values: [14, 18, 15, 17, 20, 21, 16, 19] };
  const sure = 0.95;
  const grid = [[4, 6], [5, 8], [7, 5], [9, 6]];
  const answers = [
    stats.describe([a, b, { name: typed, values: [1, 2] }], sure),
    stats.correlation([a, b]),
    ...['paired', 'equal', 'unequal'].map(kind => stats.tTest(a, b, { kind, sure })),
    stats.zTest(a, b, { varianceA: 7, varianceB: 6, sure }),
    stats.fTest(a, b, { sure }),
    stats.anova([a, b], { sure }),
    stats.anovaTwo(grid, { sure }),
    stats.anovaRepeated(grid, 2, { sure }),
    stats.regression(a, [b], { sure }),
    stats.rank(a),
    stats.histogram(a.values)
  ];
  const clearer = vm.runInNewContext(`(${/const CLEARER = (\{[\s\S]*?\});/.exec(study)[1]})`);
  const words = new Set(answers.flat(2).filter(value => typeof value === 'string' && value.length > 1));
  for (const word of ['Average of 3', 'Smoothed', 'Wave', 'Real part', 'Imaginary part', 'Strength', 'Number']) words.add(word);
  assert.ok(words.size > 50, `only ${words.size} words found`);
  for (const { code } of translated) {
    const say = translatorFor(code);
    const known = wordsOf(code);
    assert.ok(Object.hasOwn(known, 'Column {name}'), `${code}: Column`);
    for (const word of words) {
      const lookedUp = clearer[word] || word;
      assert.ok(Object.hasOwn(known, lookedUp) || say(lookedUp) !== lookedUp, `${code}: ${word}`);
    }
  }
  const say = translatorFor('de-DE');
  assert.equal(say('Certainty of the mean (95%)'), 'Sicherheit des Mittelwerts (95 %)');
  assert.equal(say('t needed, both sides'), 'Nötiges t, beidseitig');
  assert.equal(say('“Mean” needs at least 2 numbers.'), '„Mean“ braucht mindestens 2 Zahlen.');
  // The name of a column is what somebody typed, so it is marked before it goes into an answer.
  assert.match(study, /name: isBlank\(names\[at\]\) \? `Column \$\{letters\}` : own\(String\(names\[at\]\)\),/);
  assert.match(study, /if \(value\?\.own !== undefined\) return value\.own;/);
});

test('every message of the Data Analysis tools is shown in every language', () => {
  const messages = [...read('sheet-statistics.js').matchAll(/new Error\((['`])(.+?)\1\)/g)].map(match => match[2]
    .replace(/\$\{(?:\w+\.)?name\}/, 'Mean').replace(/\$\{[^}]+\}/g, '4'));
  assert.ok(messages.length > 20, `only ${messages.length} messages found`);
  for (const { code } of translated) {
    const say = translatorFor(code);
    for (const message of messages) assert.notEqual(say(message), message, `${code}: ${message}`);
  }
});

test('spoken descriptions, rare messages and the question before closing are shown in every language', () => {
  const samples = [
    "Don't save", 'Do you want to save your changes?', "AutoSave is off. If you don't save, your latest changes will be lost.",
    'Arrow keys move it, Delete removes it.', 'Page break above row 5', 'Page break left of column B', 'Begin a new page above row 5',
    'Take away the break left of column B', 'Repeat columns A to C', 'Open rows 2 to 5', 'Fold away columns B to D', 'Show rows up to level 2',
    'Grouped 3 rows. Fold them away with the − beside them.', 'Inserted 1 row', 'Inserted 3 columns', 'Deleted 12 rows', 'Deleted 1 column',
    'Formatted 3 rows × 2 columns', 'Formatting cleared from A1', 'Range A1:B2 · 4 cells', 'Next, the marked part becomes 5.',
    'PivotChart of A1:B5', 'Only what is in A1 is kept. The other 3 filled cells will be emptied.',
    'Dictation could not start.', 'Move to the next part of the window', 'No shortcut has those words', 'Previous template', 'Part 2',
    'This file could not be imported.', 'The row is outside the supported spreadsheet range.', 'Adding a row would exceed the 250,000-cell limit.'
  ];
  for (const { code } of translated) {
    const translate = translatorFor(code);
    // Filipino uses some of the English words, but no whole phrase stays the same.
    assert.deepEqual(samples.filter(text => translate(text) === text), [], code);
    for (const [text, kept] of [
      ['There is no sheet called My “plan”.', 'My “plan”'],
      ['Only Town: Perth', 'Perth'],
      ['Next, A1*2 becomes 10.', 'A1*2'],
      ['Fold away columns B to AD', 'AD'],
      ['Range A1:B2 · 4 cells', 'A1:B2']
    ])
      assert.ok(translate(text).includes(kept), `${code}: ${translate(text)}`);
  }
});

test('the reason of a failure is translated too, and a name that somebody typed is not', () => {
  const german = translatorFor('de-DE');
  assert.equal(
    german('Could not add row: The worksheet has reached the 1,048,576-row limit.'),
    'Zeile konnte nicht hinzugefügt werden: Das Blatt hat die Grenze von 1.048.576 Zeilen erreicht.'
  );
  assert.equal(german('There is no sheet called Total.'), 'Es gibt kein Blatt namens Total.');
});

test('charts, pictures, slicers, timelines and page breaks say what they are in the chosen language', () => {
  // They lie on the cells, which the translator never touches, so each of them asks for its own words.
  for (const [file, texts] of [
    ['sheets-objects.js', ["say('Picture')", "say('Slicer')", "say('(empty)')", "say('Arrow keys move it, Delete removes it.')", "'aria-label', say(label)"]],
    ['sheets-draw-window.js', ["say('Timeline')", 'say(caption)', "say('No cell is chosen')"]],
    ['sheets-tools.js', ["say('Chart')"]],
    ['sheets-views-window.js', ['say(`Page break above row ${line + 1}`)', 'say(`Page break left of column ${letter(line)}`)']]
  ])
    for (const text of texts) assert.ok(read(file).includes(text), `${file}: ${text}`);
  const words = read('window-words.js');
  assert.match(words, /OPENED = '[^']*dialog\.bd-keys, #bd-dictation/);
  assert.match(words, /ATTRIBUTES = \[[^\]]*'aria-description'[^\]]*'alt'\]/);
});

test('every shortcut that all products share has a word in every language', () => {
  const shared = read('frame', 'shortcuts.js');
  const start = shared.indexOf('const COMMON');
  const does = [...shared.slice(start, shared.indexOf('];', start)).matchAll(/does: '([^']+)'/g)].map(match => match[1]);
  assert.ok(does.length > 12, `only ${does.length} were found`);
  for (const { code } of translated) assert.deepEqual(does.filter(text => !wordsOf(code)[text]), [], code);
  assert.match(shared, /part\.dataset\.ownWords = '';\s+part\.dir = 'ltr';/, 'keys are not translated');
});
