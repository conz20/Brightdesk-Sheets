'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const listTools = require('../src/sheet-list-tools.js');
const names = require('../src/sheet-names.js');
const groups = require('../src/sheet-groups.js');
const trends = require('../src/sheet-trends.js');
const trace = require('../src/sheet-trace.js');
const imports = require('../src/sheet-import.js');
const extras = require('../src/sheet-extras.js');
const charts = require('../src/sheet-charts.js');
const model = require('../src/workbook-model.js');
globalThis.BrightdeskFormulaLibrary = require('../src/formula-library.js');

const range = (top, left, bottom, right) => ({ top, left, bottom, right });
const near = (a, b, gap = 1e-6) => assert.ok(Math.abs(a - b) < gap, `${a} is not near ${b}`);

/* ---------- repeated rows ---------- */
test('only the first of each repeated row is kept, whatever its capitals', () => {
  const rows = [
    ['Name', 'Town'],
    ['Ana', 'Perth'],
    ['Ben', 'Hobart'],
    ['ana', 'PERTH'],
    ['Ana', 'Hobart']
  ];
  assert.deepEqual(listTools.keepRows(rows, [0, 1], true), [0, 1, 2, 4]);
  assert.deepEqual(listTools.keepRows(rows, [0], true), [0, 1, 2]);
  assert.deepEqual(listTools.keepRows([['a'], ['a']], [0], false), [0]);
});
test('the number 1 and the word 1 are the same thing in a list, and empty rows are left alone', () => {
  assert.deepEqual(listTools.keepRows([[1], ['1'], [''], ['']], [0], false), [0, 2, 3]);
});
test('removing repeated rows moves the rest up and formulas go on using their own row', () => {
  const cells = [
    ['Cost', 'Double', 'x'],
    ['5', '=A2*2', 'x'],
    ['5', '=A3*2', 'x'],
    ['7', '=A4*2+$A$4+A2', 'keep'],
    ['=SUM(A2:A4)', '', '']
  ];
  const next = listTools.closeRows(cells, range(0, 0, 3, 1), [0, 1, 3]);
  assert.deepEqual(next[2], ['7', '=A3*2+$A$3+A2', 'x']);
  assert.deepEqual(next[3], ['', '', 'keep']);
  assert.equal(next[4][0], '=SUM(A2:A4)');
  assert.equal(cells[3][0], '7');
  const total = listTools.closeRows([['a'], ['a'], ['=SUM(A1:A2)']], range(0, 0, 2, 0), [0, 2]);
  assert.deepEqual(total, [['a'], ['=SUM(A1:A1)'], ['']]);
});

/* ---------- text to columns ---------- */
test('text is split at the signs that were chosen, and quotes keep words together', () => {
  assert.deepEqual(listTools.splitText('a,b,"c, d"', { signs: [','] }), ['a', 'b', 'c, d']);
  assert.deepEqual(listTools.splitText('a  b', { signs: [' '] }), ['a', '', 'b']);
  assert.deepEqual(listTools.splitText('a  b', { signs: [' '], together: true }), ['a', 'b']);
  assert.deepEqual(listTools.splitText('a;b,c', { signs: [',', ';'] }), ['a', 'b', 'c']);
  assert.deepEqual(listTools.splitText('5" pipe,x', { signs: [','] }), ['5" pipe', 'x']);
});
test('text is cut at fixed places', () => {
  assert.deepEqual(listTools.splitText('2026AUperth', { places: [4, 6] }), ['2026', 'AU', 'perth']);
  assert.deepEqual(listTools.splitText('20', { places: [4, 6] }), ['20', '', '']);
});
test('the sign used most evenly is suggested', () => {
  assert.equal(listTools.guessSign(['a;b;c', 'd;e;f']), ';');
  assert.equal(listTools.guessSign(['Smith, Jo', 'Lee, Al']), ',');
  assert.equal(listTools.guessSign(['a\tb, c', 'd\te']), '\t');
  assert.equal(listTools.guessSign(['Jo Smith', 'Al Lee']), ' ');
  assert.equal(listTools.guessSign(['Made by Ana Lee', 'Item;Cost', 'Pens;$1,200', 'Ink;8']), ';');
  assert.equal(listTools.guessSign(['one', 'two']), ',');
});

/* ---------- goal seek ---------- */
test('goal seek finds the value that gives the wanted answer', () => {
  near(listTools.goalSeek(x => x * 1.1, 10, 220).value, 200);
  near(listTools.goalSeek(x => x ** 3, 1, 27).value, 3, 1e-5);
  near(listTools.goalSeek(x => Math.exp(x / 10), 0, 50).value, 39.1202300543, 1e-5);
  near(listTools.goalSeek(x => -x + 4, 100, 0).value, 4);
});
test('goal seek says so when there is no such value', () => {
  assert.equal(
    listTools.goalSeek(x => x * x + 5, 3, 0),
    null
  );
  assert.equal(
    listTools.goalSeek(() => 4, 3, 9),
    null
  );
  assert.equal(
    listTools.goalSeek(() => Number.NaN, 3, 9),
    null
  );
});

/* ---------- names ---------- */
const library = (...list) => ({ version: 1, modules: [], namedRanges: list });
test('a name is checked before it is kept', () => {
  const now = library({ name: 'Tax', reference: "'Costs'!$A$1" });
  assert.equal(names.problem('Total_Cost', now), '');
  assert.match(names.problem('A1', now), /cell/i);
  assert.match(names.problem('R1C1', now), /cell/i);
  assert.match(names.problem('two words', now), /space/i);
  assert.match(names.problem('tax', now), /already/i);
  assert.equal(names.problem('tax', now, 'Tax'), '');
  assert.match(names.problem('', now), /write/i);
});
test('a name points to fixed cells on its own sheet', () => {
  assert.equal(names.write('My costs', range(0, 0, 4, 1)), "'My costs'!$A$1:$B$5");
  assert.equal(names.write("Ana's", range(0, 0, 0, 0)), "'Ana''s'!$A$1");
  assert.deepEqual(names.read("'Ana''s'!$A$1"), {
    sheet: "Ana's",
    range: range(0, 0, 0, 0)
  });
  assert.deepEqual(names.read('Costs!B2:A1'), {
    sheet: 'Costs',
    range: range(0, 0, 1, 1)
  });
  assert.equal(names.read('Costs!nothing'), null);
});
test('a name can be used in a formula', () => {
  const formula = require('../src/formula.js');
  const sheet = {
    id: 'sheet-1',
    name: 'My costs',
    cells: [['5'], ['7'], ['=SUM(Prices)*Rate'], ['2']]
  };
  const formulaDefinitions = library(
    { name: 'Prices', reference: names.write('My costs', range(0, 0, 1, 0)) },
    { name: 'Rate', reference: names.write('My costs', range(3, 0, 3, 0)) }
  );
  const kept = globalThis.BrightdeskFormulaLibrary.cloneDefinitions(formulaDefinitions);
  assert.equal(kept.namedRanges.length, 2);
  assert.equal(
    formula.calculateCell(sheet.cells, 2, 0, new Set(), {
      worksheets: [sheet],
      activeWorksheetId: 'sheet-1',
      formulaDefinitions: kept
    }),
    24
  );
});
test('a name that gets another name changes in the formulas too', () => {
  assert.equal(names.inFormula('=tax*Taxes+"Tax"+Tax(1)+Tax!A1+SUM(Tax)', 'Tax', 'GST'), '=GST*Taxes+"Tax"+Tax(1)+Tax!A1+SUM(GST)');
  assert.equal(names.inFormula('Tax', 'Tax', 'GST'), 'Tax');
});
test('names follow their cells when rows are inserted, and go when their cells go', () => {
  const now = library({ name: 'Tax', reference: "'Costs'!$A$3" }, { name: 'Other', reference: "'Else'!$A$3" });
  const moved = names.moveLines(now, 'costs', {
    change: 'insert',
    kind: 'row',
    at: 0,
    count: 2
  });
  assert.deepEqual(
    moved.namedRanges.map(item => item.reference),
    ["'Costs'!$A$5", "'Else'!$A$3"]
  );
  const gone = names.moveLines(now, 'Costs', {
    change: 'delete',
    kind: 'row',
    at: 2,
    count: 1
  });
  assert.deepEqual(
    gone.namedRanges.map(item => item.name),
    ['Other']
  );
});
test('names follow a sheet that gets a new name, and are kept in the workbook', () => {
  const doc = model.normalizeWorkbook({
    worksheets: [{ id: 'a', name: 'Costs', cells: [['1']] }],
    formulaDefinitions: library({ name: 'Tax', reference: "'Costs'!$A$1" })
  });
  model.renameWorksheet(doc, 'a', 'Prices');
  assert.equal(doc.formulaDefinitions.namedRanges[0].reference, "'Prices'!$A$1");
});

/* ---------- groups of rows and columns ---------- */
test('rows are grouped, grouped again inside, and ungrouped', () => {
  let list = groups.add([], { kind: 'row', from: 1, to: 6 });
  list = groups.add(list, { kind: 'row', from: 2, to: 3 });
  assert.equal(groups.levelAt(list, 'row', 2), 2);
  assert.equal(groups.levelAt(list, 'row', 5), 1);
  assert.equal(groups.levelAt(list, 'column', 2), 0);
  assert.throws(() => groups.add(list, { kind: 'row', from: 5, to: 9 }), /cross/i);
  assert.deepEqual(groups.remove(list, 'row', 2, 3), [{ kind: 'row', from: 1, to: 6 }]);
});
test('a closed group hides its lines, and the buttons 1 and 2 open and close by level', () => {
  const list = [
    { kind: 'row', from: 1, to: 6 },
    { kind: 'row', from: 2, to: 3, closed: true },
    { kind: 'column', from: 0, to: 1 }
  ];
  assert.equal(groups.isHidden(list, 'row', 3), true);
  assert.equal(groups.isHidden(list, 'row', 4), false);
  assert.equal(groups.isHidden(list, 'column', 3), false);
  const one = groups.showLevel(list, 'row', 1);
  assert.equal(groups.isHidden(one, 'row', 5), true);
  const all = groups.showLevel(list, 'row', 3);
  assert.equal(groups.isHidden(all, 'row', 3), false);
  assert.equal(groups.deepest(list, 'row'), 2);
});
test('groups are read back from the levels of another program', () => {
  const lines = [0, 1, 2, 2, 1, 0, 1].map((level, index) => ({
    level,
    hidden: index === 2 || index === 3
  }));
  assert.deepEqual(groups.fromLevels('row', lines), [
    { kind: 'row', from: 1, to: 4 },
    { kind: 'row', from: 6, to: 6 },
    { kind: 'row', from: 2, to: 3, closed: true }
  ]);
});

/* ---------- kept in the sheet ---------- */
const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';
test('groups, pictures and slicers are kept, and anything wrong in them is left out', () => {
  const value = {
    groups: [{ kind: 'row', from: 1, to: 3, closed: true }],
    pictures: [
      {
        id: 'picture-1',
        name: 'Logo',
        src: PICTURE,
        place: { x: 10, y: 20, width: 100, height: 60 }
      }
    ],
    slicers: [
      {
        id: 'slicer-1',
        column: 2,
        place: { x: 10, y: 20, width: 180, height: 200 }
      }
    ]
  };
  assert.deepEqual(extras.clean(value), value);
  assert.deepEqual(extras.check(value), value);
  assert.equal(
    extras.clean({
      pictures: [{ id: 'p', src: 'https://example.com/a.png', place: {} }]
    }),
    null
  );
  assert.equal(
    extras.clean({
      pictures: [{ id: 'p', src: 'data:image/svg+xml;base64,AAAA', place: {} }]
    }),
    null
  );
  assert.equal(extras.clean({ groups: [{ kind: 'row', from: 3, to: 1 }] }), null);
  assert.equal(extras.clean({ slicers: [{ id: 's', column: -1 }] }), null);
});
test('groups and slicers move with their rows and columns', () => {
  const value = {
    groups: [
      { kind: 'row', from: 2, to: 4 },
      { kind: 'column', from: 1, to: 1 }
    ],
    slicers: [{ id: 's', column: 1, place: { x: 1, y: 1, width: 180, height: 200 } }]
  };
  const down = extras.moveLines(value, {
    change: 'insert',
    kind: 'row',
    at: 0,
    count: 1
  });
  assert.deepEqual(down.groups[0], { kind: 'row', from: 3, to: 5 });
  assert.equal(down.slicers[0].column, 1);
  const left = extras.moveLines(value, {
    change: 'delete',
    kind: 'column',
    at: 1,
    count: 1
  });
  assert.deepEqual(left, { groups: [{ kind: 'row', from: 2, to: 4 }] });
});

/* ---------- trends and charts of two kinds ---------- */
test('trend lines are worked out from the points', () => {
  const line = trends.workOut('linear', [1, 2, 3, 4], [3, 5, 7, 9]);
  near(line.at(10), 21);
  near(line.closeness, 1);
  assert.equal(line.words, 'y = 2x + 1');
  near(trends.workOut('exponential', [0, 1, 2], [2, 4, 8]).at(3), 16);
  near(trends.workOut('power', [1, 2, 4], [3, 12, 48]).at(3), 27);
  near(trends.workOut('logarithmic', [1, Math.E, Math.E ** 2], [1, 3, 5]).at(Math.E ** 3), 7);
  near(trends.workOut('polynomial', [0, 1, 2, 3], [1, 2, 5, 10]).at(4), 17);
  near(trends.workOut('average', [1, 2, 3, 4], [2, 4, 6, 8]).at(3), 5);
});
test('a trend that cannot be drawn gives nothing', () => {
  assert.equal(trends.workOut('linear', [1], [2]), null);
  assert.equal(trends.workOut('exponential', [1, 2], [0, -2]), null);
  assert.equal(trends.workOut('linear', [2, 2], [1, 5]), null);
});
test('a chart can have columns and a line, and a trend', () => {
  const rows = [
    ['Month', 'Sales', 'Goal'],
    ['Jan', 10, 12],
    ['Feb', 14, 13],
    ['Mar', 18, 14]
  ];
  const chart = {
    id: 'c',
    type: 'combo',
    title: '',
    range: range(0, 0, 3, 2),
    lines: [1],
    trend: 'linear',
    place: { x: 1, y: 1, width: 460, height: 280 }
  };
  assert.deepEqual(extras.clean({ charts: [chart] }).charts[0], chart);
  const data = charts.readData(chart.range, (row, col) => rows[row][col]);
  const svg = charts.draw(chart, data, { width: 460, height: 280 });
  assert.equal((svg.match(/<path[^>]+fill="var\(--chart-1/g) || []).length, 3);
  assert.equal((svg.match(/<path[^>]+stroke="var\(--chart-2/g) || []).length, 2);
  assert.equal((svg.match(/stroke-dasharray/g) || []).length, 2);
});

/* ---------- which cells a formula uses ---------- */
test('the cells a formula uses are found, also through names and on other sheets', () => {
  const defs = library({ name: 'Rate', reference: "'Costs'!$D$1" });
  assert.deepEqual(trace.used('=A1+SUM(B2:B4)*Rate+Other!C3&"A9"', 'Costs', defs), [
    { sheet: 'Costs', range: range(0, 0, 0, 0) },
    { sheet: 'Costs', range: range(1, 1, 3, 1) },
    { sheet: 'Costs', range: range(0, 3, 0, 3) },
    { sheet: 'Other', range: range(2, 2, 2, 2) }
  ]);
  assert.deepEqual(trace.used('words', 'Costs', defs), []);
});
test('the cells that use a cell are found', () => {
  const sheets = [
    {
      id: 'a',
      name: 'Costs',
      cells: [
        ['5', '=A1*2'],
        ['=SUM(A1:A1)', '=B1']
      ]
    },
    { id: 'b', name: 'Other', cells: [['=Costs!A1']] }
  ];
  assert.deepEqual(trace.usedBy(sheets, 'a', 0, 0), [
    { sheet: 'Costs', row: 0, col: 1 },
    { sheet: 'Costs', row: 1, col: 0 },
    { sheet: 'Other', row: 0, col: 0 }
  ]);
});

/* ---------- getting data ---------- */
test('a text file is read with the sign it uses', () => {
  const read = imports.readText('Name;Cost\r\n"Pens; blue";12\r\n');
  assert.equal(read.sign, ';');
  assert.deepEqual(read.rows, [
    ['Name', 'Cost'],
    ['Pens; blue', '12']
  ]);
  assert.deepEqual(imports.readText('a|b', '|').rows, [['a', 'b']]);
});
test('JSON becomes a table, with one column for every name', () => {
  const rows = imports.readJson('{"ok":true,"items":[{"name":"Pens","size":{"w":2}},{"name":"Ink","tags":["a","b"]}]}');
  assert.deepEqual(rows, [
    ['name', 'size.w', 'tags'],
    ['Pens', '2', ''],
    ['Ink', '', 'a, b']
  ]);
  assert.deepEqual(imports.readJson('[[1,2],[3,null]]'), [
    ['1', '2'],
    ['3', '']
  ]);
  assert.throws(() => imports.readJson('{oops'), /JSON/);
});
test('XML becomes a table of its repeated part', () => {
  const leaf = (name, text) => ({ name, text, attributes: {}, parts: [] });
  const tree = {
    name: 'shop',
    attributes: {},
    parts: [
      leaf('title', 'x'),
      {
        name: 'item',
        attributes: { id: '1' },
        parts: [leaf('name', 'Pens'), leaf('cost', '12')]
      },
      { name: 'item', attributes: { id: '2' }, parts: [leaf('name', 'Ink')] }
    ]
  };
  assert.deepEqual(imports.readXml(tree), [
    ['id', 'name', 'cost'],
    ['1', 'Pens', '12'],
    ['2', 'Ink', '']
  ]);
});
test('the steps clean the data in order', () => {
  const rows = [
    ['Made by Ana'],
    ['Name', 'When', 'Cost', 'Code'],
    [' Pens ', '3/4/2026', '$1,200', '007'],
    ['Pens', '3/4/2026', '$1,200', '007'],
    ['', '', '', ''],
    ['Ink', '5/4/2026', '(8)', '012']
  ];
  const steps = {
    skip: 1,
    headings: true,
    trim: true,
    emptyRows: true,
    repeats: true,
    columns: [{ name: 'Thing' }, { kind: 'dayFirst' }, { kind: 'number' }, { leave: true }]
  };
  assert.deepEqual(imports.clean(rows, steps), [
    ['Thing', 'When', 'Cost'],
    ['Pens', '2026-04-03', '1200'],
    ['Ink', '2026-04-05', '-8']
  ]);
});
test('only the rows that hold the words are kept, and they can be put in order', () => {
  const rows = [['Name'], ['Pens'], ['Ink'], ['Pencil']];
  assert.deepEqual(
    imports.clean(rows, {
      headings: true,
      holds: { column: 0, words: 'pen' },
      order: { column: 0 }
    }),
    [['Name'], ['Pencil'], ['Pens']]
  );
});
test('a formula hidden in a file is only words', () => {
  assert.deepEqual(imports.clean([['=1+1', '@SUM(A1)', '-5']], {}), [["'=1+1", '@SUM(A1)', '-5']]);
});
test('the steps can be kept in the sheet and used again', () => {
  const value = {
    recipe: {
      name: 'shop.csv',
      kind: 'text',
      sign: ';',
      rows: 3,
      columns: 2,
      steps: { skip: 1, headings: true, columns: [{ name: 'Thing' }] }
    }
  };
  assert.deepEqual(extras.check(value), value);
});
