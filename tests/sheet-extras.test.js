const assert = require('node:assert/strict');
const test = require('node:test');
const extras = require('../src/sheet-extras.js');
const { summarise } = require('../src/sheet-pivot.js');
const { flashFill } = require('../src/sheet-flash-fill.js');
const charts = require('../src/sheet-charts.js');

const box = (top, left, bottom, right) => ({ top, left, bottom, right });
const grid = rows => (row, col) => rows[row]?.[col] ?? '';

test('a sheet with nothing extra stores nothing, and wrong data is refused', () => {
  assert.equal(extras.clean(null), null);
  assert.equal(extras.clean({ merges: [], frozen: { rows: 0, columns: 0 } }), null);
  assert.throws(() => extras.check({ merges: [{ top: 5, left: 0, bottom: 1, right: 0 }] }), /invalid/i);
  assert.throws(
    () =>
      extras.check({
        charts: [{ id: 'x', type: 'magic', range: box(0, 0, 1, 1) }]
      }),
    /invalid/i
  );
  const good = {
    frozen: { rows: 1, columns: 2 },
    merges: [box(0, 0, 0, 2)],
    comments: { A1: 'Check this' },
    locked: true
  };
  assert.deepEqual(extras.check(good), good);
});

test('merged cells join, swallow what they touch, and split again', () => {
  let merges = extras.merge([], box(0, 0, 0, 2));
  assert.deepEqual(extras.mergeAt(merges, 0, 1), box(0, 0, 0, 2));
  assert.equal(extras.mergeAt(merges, 1, 1), null);
  merges = extras.merge(merges, box(0, 2, 1, 3));
  assert.deepEqual(merges, [box(0, 0, 1, 3)]);
  assert.deepEqual(extras.split(merges, box(1, 1, 1, 1)), []);
  assert.deepEqual(extras.merge([], box(2, 2, 2, 2)), []);
});

test('colour rules colour the right cells', () => {
  const values = grid([
    [5, 'late'],
    [12, 'ok'],
    [20, 'late'],
    [12, '']
  ]);
  const look = rule => {
    const at = extras.prepareRules([{ range: box(0, 0, 3, 1), fill: '#FADFDC', color: '#8A3434', ...rule }], values);
    return [0, 1, 2, 3].map(row => [0, 1].map(col => (at(row, col)?.fill ? 1 : 0)).join('')).join(' ');
  };
  assert.equal(look({ type: 'greater', value: '10' }), '00 10 10 10');
  assert.equal(look({ type: 'less', value: '12' }), '10 00 00 00');
  assert.equal(look({ type: 'between', value: '6', value2: '12' }), '00 10 00 10');
  assert.equal(look({ type: 'equal', value: 'LATE' }), '01 00 01 00');
  assert.equal(look({ type: 'contains', value: 'at' }), '01 00 01 00');
  assert.equal(look({ type: 'duplicate' }), '01 10 01 10');
  assert.equal(look({ type: 'top', value: '1' }), '00 00 10 00');
  const bars = extras.prepareRules([{ range: box(0, 0, 3, 0), type: 'bars', fill: '#B7DFC8' }], values);
  assert.equal(bars(2, 0).bar, 1);
  assert.equal(bars(0, 0).bar, 0.25);
  const scale = extras.prepareRules([{ range: box(0, 0, 3, 0), type: 'scale', fill: '#000000' }], values);
  assert.equal(scale(0, 0).fill, '#FFFFFF');
  assert.equal(scale(2, 0).fill, '#000000');
});

test('drop-down lists give their choices and refuse other words', () => {
  const lists = [
    { range: box(1, 1, 5, 1), choices: ['Yes', 'No'] },
    { range: box(1, 2, 5, 2), source: '=D1:D3' }
  ];
  const read = reference => (reference === '=D1:D3' ? ['Red', '', 'Blue'] : []);
  assert.deepEqual(extras.choicesAt(lists, 2, 1, read), ['Yes', 'No']);
  assert.deepEqual(extras.choicesAt(lists, 2, 2, read), ['Red', 'Blue']);
  assert.equal(extras.choicesAt(lists, 0, 1, read), null);
  assert.equal(extras.accepts(['Yes', 'No'], 'no'), true);
  assert.equal(extras.accepts(['Yes', 'No'], ''), true);
  assert.equal(extras.accepts(['Yes', 'No'], 'Maybe'), false);
});

test('everything moves with its cells when rows and columns are added or taken away', () => {
  const start = {
    frozen: { rows: 1, columns: 0 },
    merges: [box(2, 0, 3, 1)],
    comments: { B3: 'here', A1: 'top' },
    lists: [{ range: box(2, 1, 4, 1), source: '=$D$1:$D$3' }],
    charts: [
      {
        id: 'c1',
        type: 'column',
        title: '',
        range: box(0, 0, 4, 1),
        place: { x: 10, y: 10, width: 400, height: 240 }
      }
    ]
  };
  const down = extras.moveLines(start, {
    change: 'insert',
    kind: 'row',
    at: 1,
    count: 2
  });
  assert.deepEqual(down.merges, [box(4, 0, 5, 1)]);
  assert.deepEqual(down.comments, { B5: 'here', A1: 'top' });
  assert.deepEqual(down.charts[0].range, box(0, 0, 6, 1));
  assert.equal(down.lists[0].source, '=$D$1:$D$5');
  const gone = extras.moveLines(start, {
    change: 'delete',
    kind: 'row',
    at: 2,
    count: 2
  });
  assert.equal(gone.merges, undefined);
  assert.deepEqual(gone.comments, { A1: 'top' });
});

test('a PivotTable adds up by rows and columns with totals', () => {
  const rows = [
    ['Region', 'Item', 'Sales'],
    ['North', 'Pen', 5],
    ['South', 'Pen', 7],
    ['North', 'Book', 10],
    ['North', 'Pen', 1]
  ];
  assert.deepEqual(summarise(rows, { row: 0, column: 1, value: 2, by: 'sum' }), [
    ['Sum of Sales', 'Book', 'Pen', 'Total'],
    ['North', 10, 6, 16],
    ['South', '', 7, 7],
    ['Total', 10, 13, 23]
  ]);
  assert.deepEqual(summarise(rows, { row: 0, column: null, value: 2, by: 'average' }), [
    ['Region', 'Average of Sales'],
    ['North', 16 / 3],
    ['South', 7],
    ['Total', 23 / 4]
  ]);
  assert.deepEqual(summarise(rows, { row: 1, column: null, value: 0, by: 'count' }).at(-1), ['Total', 4]);
});

test('Flash Fill copies the way you did the first ones', () => {
  const names = [['Ada Lovelace'], ['Alan Turing'], ['Grace Hopper']];
  assert.deepEqual(flashFill(names, ['Ada']), ['Ada', 'Alan', 'Grace']);
  assert.deepEqual(flashFill(names, ['A. Lovelace']), ['A. Lovelace', 'A. Turing', 'G. Hopper']);
  assert.deepEqual(flashFill(names, ['Lovelace, Ada']), ['Lovelace, Ada', 'Turing, Alan', 'Hopper, Grace']);
  assert.deepEqual(flashFill(names, ['ADA']), ['ADA', 'ALAN', 'GRACE']);
  assert.deepEqual(
    flashFill(
      [
        ['Ada', 'Lovelace'],
        ['Alan', 'Turing']
      ],
      ['ada.lovelace@mail.com']
    ),
    ['ada.lovelace@mail.com', 'alan.turing@mail.com']
  );
  assert.deepEqual(flashFill([['INV-2026-001'], ['INV-2027-045']], ['2026']), ['2026', '2027']);
  assert.equal(flashFill([['one'], ['two']], ['xyz']), null);
});

test('a chart reads its headings, groups and numbers', () => {
  const values = grid([
    ['', 'Pens', 'Books'],
    ['Jan', 5, 2],
    ['Feb', 7, 4],
    ['Mar', '', 9]
  ]);
  assert.deepEqual(charts.readData(box(0, 0, 3, 2), values), {
    categories: ['Jan', 'Feb', 'Mar'],
    series: [
      { name: 'Pens', values: [5, 7, null] },
      { name: 'Books', values: [2, 4, 9] }
    ],
    inRows: false
  });
  const wide = charts.readData(
    box(0, 0, 1, 4),
    grid([
      ['', 'Q1', 'Q2', 'Q3', 'Q4'],
      ['Sales', 1, 2, 3, 4]
    ])
  );
  assert.deepEqual(wide, {
    categories: ['Q1', 'Q2', 'Q3', 'Q4'],
    series: [{ name: 'Sales', values: [1, 2, 3, 4] }],
    inRows: true
  });
  assert.deepEqual(charts.readData(box(0, 0, 2, 0), grid([[4], [5], [6]])).series, [{ name: 'Series 1', values: [4, 5, 6] }]);
});

test('every kind of chart is drawn, with a legend when there is more than one colour', () => {
  const data = {
    categories: ['Jan', 'Feb <b>'],
    series: [
      { name: 'Pens & ink', values: [5, -7] },
      { name: 'Books', values: [2, 4] }
    ]
  };
  for (const [type] of charts.TYPES) {
    const svg = charts.draw({ type, title: 'Sales "now"' }, data, {
      width: 420,
      height: 260
    });
    assert.match(svg, /^<svg /, type);
    assert.match(svg, /Sales &quot;now&quot;/, type);
    assert.doesNotMatch(svg, /NaN|undefined|<b>/, type);
    // These four need other numbers to show a name. Their own tests are with the newer charts.
    if (!['stock', 'treemap', 'sunburst', 'histogram'].includes(type)) assert.match(svg, /Books|Feb/, type);
  }
  assert.match(charts.draw({ type: 'column', title: '' }, { categories: [], series: [] }, { width: 300, height: 200 }), /no numbers/i);
  assert.deepEqual(charts.niceScale(0, 23), { low: 0, high: 25, step: 5 });
});
