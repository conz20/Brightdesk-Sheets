'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const forecasts = require('../src/sheet-forecast.js');
const lists = require('../src/sheet-summaries.js');
const formulas = require('../src/formula.js');
const extras = require('../src/sheet-extras.js');
const excel = require('../src/sheet-excel.js');

const near = (real, wanted, within) => assert.ok(Math.abs(real - wanted) <= within, `${real} is not ${wanted}`);

/* ---------- forecast ---------- */
test('a straight line goes on straight, and a season comes back', () => {
  const line = forecasts.forecast([10, 12, 14, 16, 18, 20], { count: 3 });
  assert.equal(line.season, 1);
  line.points.forEach(({ value, low, high }, index) => {
    near(value, 22 + 2 * index, 1e-6);
    assert.ok(low <= value && value <= high);
  });
  const wave = [0, 5, 9, 4];
  const values = Array.from({ length: 24 }, (_, at) => 100 + at + wave[at % 4]);
  const found = forecasts.forecast(values, { count: 8 });
  assert.equal(found.season, 4);
  found.points.forEach(({ value }, index) => near(value, 124 + index + wave[index % 4], 0.5));
  // The farther away, the less certain.
  const noisy = forecasts.forecast(
    values.map((value, at) => value + (at % 3)),
    { count: 6, season: 4 }
  );
  assert.ok(noisy.points[5].high - noisy.points[5].low > noisy.points[0].high - noisy.points[0].low);
  assert.throws(() => forecasts.forecast([1, 2, 3, 4, 5], { count: 1, season: 4 }), /at least 8/);
});

test('dates go on by days, or by months however long they are', () => {
  const serial = (year, month, day) => Date.UTC(year, month - 1, day) / 86400000 + 25569;
  const months = forecasts.readSteps([serial(2026, 10, 1), serial(2026, 11, 1), serial(2026, 12, 1)]);
  assert.deepEqual([months.kind, months.after(1), months.after(2)], ['months', serial(2027, 1, 1), serial(2027, 2, 1)]);
  const ends = forecasts.readSteps([serial(2026, 10, 31), serial(2026, 11, 30), serial(2026, 12, 31)]);
  assert.equal(ends.after(2), serial(2027, 2, 28));
  assert.equal(forecasts.readSteps([1, 2, 3, 4]).after(2), 6);
  assert.throws(() => forecasts.readSteps([1, 3, 2]), /go up/);
  near(forecasts.widthFor(0.95), 1.959964, 1e-5);
  near(forecasts.widthFor(0.5), 0.67449, 1e-5);
});

/* ---------- long lists ---------- */
const LIST = [
  ['Town', 'Year', 'Sales'],
  ['Paris', 2025, 120],
  ['Perth', 2025, 80],
  ['Paris', 2026, 200],
  ['Oslo', 2026, 40],
  ['Paris', 2026, 200]
];

test('advanced filter: all conditions on a line, or one of the lines', () => {
  const rows = (conditions, how) => lists.advancedFilter(LIST, conditions, how);
  assert.deepEqual(
    rows([
      ['town', 'sales'],
      ['Paris', '>150']
    ]),
    [3, 5]
  );
  assert.deepEqual(
    rows([
      ['Town', 'Sales'],
      ['Oslo', ''],
      ['', '<100']
    ]),
    [2, 4]
  );
  assert.deepEqual(rows([['Town'], ['P*']]), [1, 2, 3, 5]);
  assert.deepEqual(rows([['Town'], ['=P']]), []);
  assert.deepEqual(
    rows([
      ['Sales', 'Sales'],
      ['>=80', '<=120']
    ]),
    [1, 2]
  );
  assert.deepEqual(rows([['Town'], ['<>Paris']]), [2, 4]);
  assert.deepEqual(rows([], { unique: true }), [1, 2, 3, 4]);
  assert.throws(() => rows([['City'], ['Oslo']]), /no column called “City”/);
});

test('subtotals put a line under every group, and folds around them', () => {
  const nameOf = (row, col) => `${'ABC'[col]}${row + 1}`;
  const { lines, folds, end } = lists.subtotals(['Oslo', 'Paris', 'paris'], {
    top: 1,
    by: 'sum',
    nameOf,
    columns: [2],
    keyColumn: 0
  });
  assert.deepEqual(
    lines.map(({ before, cells }) => [before, cells[0], cells[2]]),
    [
      [2, 'Oslo Total', '=SUBTOTAL(9,C2:C2)'],
      [4, 'Paris Total', '=SUBTOTAL(9,C4:C5)'],
      [4, 'Grand total', '=SUBTOTAL(9,C2:C6)']
    ]
  );
  assert.deepEqual(folds, [
    { kind: 'row', from: 1, to: 5 },
    { kind: 'row', from: 1, to: 1 },
    { kind: 'row', from: 3, to: 4 }
  ]);
  assert.equal(end, 6);
});

test('a subtotal leaves other subtotals out', () => {
  const cells = [['1'], ['2'], ['=SUBTOTAL(9,A1:A2)'], ['5'], ['=SUBTOTAL(9,A4:A4)'], ['=SUBTOTAL(9,A1:A5)'], ['=AGGREGATE(9,0,A1:A5)'], ['=SUM(A1:A5)']];
  const value = row => formulas.calculateCell(cells, row, 0, new Set());
  assert.deepEqual([value(5), value(6), value(7)], [8, 8, 16]);
});

test('consolidate joins by place or by words', () => {
  const [one, two] = [
    [
      ['', 'Jan', 'Feb'],
      ['Tea', 1, 2],
      ['Milk', 3, 4]
    ],
    [
      ['', 'Feb', 'Mar'],
      ['Milk', 10, 20],
      ['Bread', 5, 6]
    ]
  ];
  assert.deepEqual(lists.consolidate([one, two], 'sum', { topLabels: true, leftLabels: true }), [
    ['', 'Jan', 'Feb', 'Mar'],
    ['Tea', 1, 2, ''],
    ['Milk', 3, 14, 20],
    ['Bread', '', 5, 6]
  ]);
  assert.deepEqual(lists.consolidate([[[1, 2]], [[3, 'x']]], 'average'), [[2, 2]]);
});

/* ---------- what-if tables and step by step ---------- */
const work = (cells, row, col) => formulas.calculateCell(cells, row, col, new Set());

test('a data table works a formula out with other numbers', () => {
  const cells = [
    ['100', '0.1', '=A1*(1+B1)'],
    ['200', '=DATATABLE($C$1,$A$1,A2)', ''],
    ['', '0.5', '=DATATABLE($C$1,$A$1,A2,$B$1,B3)'],
    ['', '', '=DATATABLE(C4,$A$1,A2)']
  ];
  near(work(cells, 1, 1), 220, 1e-9);
  near(work(cells, 2, 2), 300, 1e-9);
  assert.equal(work(cells, 3, 2), '#CYCLE!');
  near(work(cells, 0, 2), 110, 1e-9);
  // Excel has its own data tables, so it is given the answers.
  const formulaAt = excel.prepareFormulas([{ id: 'one', name: 'One', cells }], undefined);
  near(formulaAt({ id: 'one', name: 'One', cells }, 1, 1).value, 220, 1e-9);
});

test('a formula is worked out step by step', () => {
  const cells = [
    ['2', '3', '=A1+B1*4'],
    ['=C1/2', '', ''],
    ['=IF(C1>10,SUM(A1:B1)&" kg","little")', '=1/0+A1', '="a""b"&TRUE']
  ];
  const told = (row, col) => {
    const { steps, answer } = formulas.explain(cells, row, col);
    return [...steps.map(({ text, from, to, value }) => `${text.slice(0, from)}[${text.slice(from, to)}]${text.slice(to)} → ${value}`), answer];
  };
  assert.deepEqual(told(0, 2), ['[A1]+B1*4 → 2', '2+[B1]*4 → 3', '2+[3*4] → 12', '[2+12] → 14', '14']);
  assert.deepEqual(told(2, 0), [
    'IF([C1]>10,SUM(A1:B1)&" kg","little") → 14',
    'IF([14>10],SUM(A1:B1)&" kg","little") → TRUE',
    '[IF(TRUE,SUM(A1:B1)&" kg","little")] → SUM(A1:B1)&" kg"',
    '[SUM(A1:B1)]&" kg" → 5',
    '[5&" kg"] → "5 kg"',
    '"5 kg"'
  ]);
  assert.deepEqual(told(2, 1), ['[1/0]+A1 → #DIV/0!', '#DIV/0!+[A1] → 2', '[#DIV/0!+2] → #DIV/0!', '#DIV/0!']);
  assert.deepEqual(told(2, 2), ['["a""b"&TRUE] → "a""bTRUE"', '"a""bTRUE"']);
  // A step on a cell with a formula says which cell, so it can be opened too.
  assert.deepEqual(formulas.explain(cells, 1, 0).steps[0].cell, {
    sheet: '__current__',
    row: 0,
    col: 2
  });
});

test('signs and brackets stay right when a formula is written again', () => {
  const same = text => assert.equal(formulas.explain([[`=${text}`, '7']], 0, 0).steps[0].text, text);
  ['(B1+2)*3', '-(B1-1)^2', 'B1-(2-1)', 'B1-2-1', '2^(B1^1)', 'ROUND(B1%*2,1)', 'SUM($B$1:C3,{1,2;3,4})', "IF(B1,,'My sheet'!A1)", 'B1<>"x"'].forEach(text => {
    if (!text.includes('My sheet')) same(text.replace(/\$/g, ''));
  });
});

/* ---------- what is kept with the sheet ---------- */
test('scenarios, watched cells and hidden rows are kept, and follow their cells', () => {
  const kept = extras.clean({
    scenarios: [
      {
        name: 'Best',
        note: 'If all goes well',
        values: { B2: '10', C3: '=A1' }
      },
      { name: '', values: { A1: '1' } }
    ],
    watches: ['B2', 'nothing', 'B2'],
    hiddenRows: [3, 1, 1, -2]
  });
  assert.deepEqual(kept, {
    scenarios: [
      {
        name: 'Best',
        note: 'If all goes well',
        values: { B2: '10', C3: '=A1' }
      }
    ],
    watches: ['B2'],
    hiddenRows: [1, 3]
  });
  const moved = extras.moveLines(kept, {
    change: 'insert',
    kind: 'row',
    at: 1,
    count: 2
  });
  assert.deepEqual([Object.keys(moved.scenarios[0].values), moved.watches, moved.hiddenRows], [['B4', 'C5'], ['B4'], [3, 5]]);
  const gone = extras.moveLines(kept, {
    change: 'delete',
    kind: 'row',
    at: 1,
    count: 1
  });
  assert.deepEqual([Object.keys(gone.scenarios[0].values), gone.watches, gone.hiddenRows], [['C2'], undefined, [2]]);
});
