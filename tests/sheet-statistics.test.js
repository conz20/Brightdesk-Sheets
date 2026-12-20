'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const stats = require('../src/sheet-statistics.js');
const joins = require('../src/sheet-joins.js');

// The right answers come from SciPy 1 and NumPy, worked out from the same numbers.
const A = { name: 'A', values: [12, 15, 11, 19, 14, 18, 16, 13] };
const B = { name: 'B', values: [14, 18, 15, 17, 20, 21, 16, 19] };
const C = { name: 'C', values: [9, 12, 10, 14, 11, 8, 13, 12] };
const near = (found, right, words) => assert.ok(Math.abs(found - right) <= 1e-8 * Math.max(1, Math.abs(right)), `${words}: ${found} is not near ${right}`);
// The numbers behind a name in the first column.
const line = (rows, name) => {
  const found = rows.find(row => row[0] === name);
  assert.ok(found, `there is no line ${name}`);
  return found.slice(1);
};

test('descriptive statistics', () => {
  const rows = stats.describe([A, B], 0.95);
  assert.deepEqual(rows[0], ['', 'A', 'B']);
  const right = {
    Mean: 14.75,
    'Standard error': 0.9955257046261682,
    Median: 14.5,
    'Standard deviation': 2.815771906346718,
    Variance: 7.928571428571429,
    Kurtosis: -1.0553688823959093,
    Skewness: 0.2879532994072611,
    Range: 8,
    Smallest: 11,
    Largest: 19,
    Sum: 118,
    Count: 8,
    'Certainty of the mean (95%)': 2.3540442242430317
  };
  for (const [name, value] of Object.entries(right)) near(line(rows, name)[0], value, name);
  assert.equal(line(rows, 'Most common')[0], 'None');
  assert.equal(line(stats.describe([{ name: 'x', values: [1, 2, 2] }], 0.95), 'Most common')[0], 2);
});

test('correlation and covariance', () => {
  near(line(stats.correlation([A, B]), 'B')[0], 0.45567116173421346, 'correlation');
  assert.equal(line(stats.correlation([A, B]), 'A')[0], 1);
  near(line(stats.covariance([A, B]), 'B')[0], 2.75, 'covariance');
});

test('t-tests, z-test and F-test', () => {
  const paired = stats.tTest(A, B, { kind: 'paired', sure: 0.95 });
  near(line(paired, 't')[0], -2.8135187666811983, 't');
  near(line(paired, 'Chance, both sides')[0], 0.02601415533435895, 'p');
  near(line(paired, 't needed, one side')[0], 1.8945786050900062, 'limit');
  const equal = stats.tTest(A, B, { kind: 'equal', sure: 0.95 });
  near(line(equal, 'Chance, both sides')[0], 0.055950410518008295, 'p equal');
  near(line(equal, 't needed, both sides')[0], 2.144786687917804, 'limit equal');
  const unequal = stats.tTest(A, B, { kind: 'unequal', sure: 0.95 });
  near(line(unequal, 'Degrees of freedom')[0], 13.73664653971203, 'df');
  near(line(unequal, 'Chance, both sides')[0], 0.05632174377522807, 'p unequal');
  const z = stats.zTest(A, B, { varianceA: 7.5, varianceB: 6, sure: 0.95 });
  near(line(z, 'z')[0], -2.116950987028628, 'z');
  near(line(z, 'Chance, one side')[0], 0.01713200386743457, 'z p');
  near(line(z, 'z needed, both sides')[0], 1.959963984540054, 'z limit');
  const f = stats.fTest(A, C, { sure: 0.95 });
  near(line(f, 'F')[0], 1.922077922077922, 'F');
  near(line(f, 'Chance, one side')[0], 0.20406837407622375, 'F p');
  near(line(f, 'F needed, one side')[0], 3.7870435399280686, 'F limit');
  assert.throws(() => stats.tTest(A, { name: 'x', values: [1, 2] }, { kind: 'paired', sure: 0.95 }), /same number/);
});

test('analysis of variance, with one and with two things that change', () => {
  const one = line(stats.anova([A, B, C], { sure: 0.95 }), 'Between groups');
  near(one[3], 13.591493570722061, 'F');
  near(one[4], 0.00016327456112305992, 'p');
  near(one[5], 3.466800111542416, 'limit');
  const grid = [
    [8, 9, 7],
    [6, 8, 5],
    [9, 11, 8],
    [5, 7, 4.5]
  ];
  const two = stats.anovaTwo(grid, { sure: 0.95 });
  near(line(two, 'Rows')[3], 97.46153846154084, 'rows F');
  near(line(two, 'Rows')[4], 1.765110490437772e-5, 'rows p');
  near(line(two, 'Columns')[3], 79.15384615384806, 'columns F');
  near(line(two, 'Error')[0], 0.5416666666666536, 'error');
  const repeated = stats.anovaRepeated(
    [
      [4, 6],
      [5, 8],
      [7, 5],
      [9, 6],
      [3, 9],
      [4, 11]
    ],
    2,
    { sure: 0.95 }
  );
  near(line(repeated, 'Rows')[0], 2.666666666666667, 'rows');
  near(line(repeated, 'Columns')[0], 14.08333333333334, 'columns');
  near(line(repeated, 'Together')[0], 40.66666666666666, 'together');
  near(line(repeated, 'Together')[4], 0.0037752351945632904, 'together p');
  near(line(repeated, 'Within')[0], 7.5, 'within');
});

test('regression', () => {
  const y = { name: 'y', values: [10, 12, 15, 14, 20, 22, 21, 27] };
  const xs = [
    { name: 'day', values: [1, 2, 3, 4, 5, 6, 7, 8] },
    { name: 'help', values: [3, 1, 4, 1, 5, 9, 2, 6] }
  ];
  const rows = stats.regression(y, xs, { sure: 0.95 });
  near(line(rows, 'R squared')[0], 0.9723476575048643, 'R2');
  near(line(rows, 'Regression')[3], 87.90825385551942, 'F');
  near(line(rows, 'Regression')[4], 0.00012715393896804068, 'F p');
  const [size, error, t, chance, low] = line(rows, 'day');
  near(size, 2.00524934, 'size') || near(error, 0.19972356, 'error');
  near(t, size / error, 't');
  assert.ok(Math.abs(chance - 0.0001677) < 1e-6);
  assert.ok(Math.abs(low - 1.49184358) < 1e-7);
  assert.ok(Math.abs(line(rows, 'Start')[0] - 6.65879265) < 1e-7);
  assert.throws(() => stats.regression(y, [xs[0], { name: 'twice', values: xs[0].values.map(v => v * 2) }], { sure: 0.95 }), /same thing/);
});

test('smoothing, rank, histogram, Fourier, sampling and random numbers', () => {
  assert.deepEqual(stats.moving([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(stats.smoothing([10, 20, 30], 0.3), [null, 10, 17]);
  assert.deepEqual(stats.rank(A).slice(0, 3), [
    ['Place in the list', 'A', 'Rank', 'Percent'],
    [4, 19, 1, 1],
    [6, 18, 2, 6 / 7]
  ]);
  assert.deepEqual(stats.histogram([1, 2, 3, 4, 10], [2, 4]), [
    ['Up to', 'How many', 'Share so far'],
    [2, 2, 0.4],
    [4, 2, 0.8],
    ['More', 1, 1]
  ]);
  const waves = stats.fourier([1, 2, 3, 4]);
  assert.deepEqual(
    waves.map(([re, im]) => [Math.round(re * 1e9) / 1e9, Math.round(im * 1e9) / 1e9 + 0]),
    [
      [10, 0],
      [-2, 2],
      [-2, 0],
      [-2, -2]
    ]
  );
  assert.throws(() => stats.fourier([1, 2, 3]), /2, 4, 8/);
  assert.deepEqual(stats.sample([1, 2, 3, 4, 5, 6], { every: 2 }), [2, 4, 6]);
  const halves = () => 0.5;
  assert.deepEqual(stats.sample([1, 2, 3], { count: 2 }, halves), [2, 2]);
  const many = stats.random({
    kind: 'normal',
    count: 20000,
    mean: 5,
    spread: 2
  });
  const mean = many.reduce((a, b) => a + b) / many.length;
  assert.ok(Math.abs(mean - 5) < 0.1);
  assert.ok(stats.random({ kind: 'even', count: 100, low: 2, high: 3 }).every(value => value >= 2 && value < 3));
  assert.ok(stats.random({ kind: 'yesno', count: 100, chance: 0.5 }).every(value => value === 0 || value === 1));
  assert.ok(stats.random({ kind: 'poisson', count: 100, mean: 3 }).every(value => Number.isInteger(value) && value >= 0));
});

const PEOPLE = [
  ['Id', 'Name'],
  ['1', 'Ann'],
  ['2', 'Bo'],
  ['3', 'Cy']
];
const ORDERS = [
  ['Person', 'Thing', 'Name'],
  [' 1', 'Pen', 'x'],
  [1, 'Ink', 'y'],
  ['3', 'Cup', 'z'],
  ['9', 'Bag', 'q']
];

test('two tables become one through what they have in common', () => {
  const join = (kind, take) => joins.join(PEOPLE, ORDERS, { pairs: [[0, 0]], kind, take });
  assert.deepEqual(join('first'), [
    ['Id', 'Name', 'Thing', 'Name 2'],
    ['1', 'Ann', 'Pen', 'x'],
    ['1', 'Ann', 'Ink', 'y'],
    ['2', 'Bo', '', ''],
    ['3', 'Cy', 'Cup', 'z']
  ]);
  assert.deepEqual(join('both', [1]).slice(1), [
    ['1', 'Ann', 'Pen'],
    ['1', 'Ann', 'Ink'],
    ['3', 'Cy', 'Cup']
  ]);
  // A row of only the second table still shows what it was looked up by.
  assert.deepEqual(join('all', [1]).at(-1), ['9', '', 'Bag']);
  assert.deepEqual(join('missing'), [
    ['Id', 'Name'],
    ['2', 'Bo']
  ]);
});

test('empty cells never match each other, and several columns can decide together', () => {
  const left = [
    ['a', 'b'],
    ['', 1],
    ['x', 1],
    ['x', 2]
  ];
  const right = [
    ['a', 'b', 'c'],
    ['', 1, 'no'],
    ['X ', '2', 'yes']
  ];
  assert.deepEqual(
    joins.join(left, right, {
      pairs: [
        [0, 0],
        [1, 1]
      ],
      kind: 'first'
    }),
    [
      ['a', 'b', 'c'],
      ['', 1, ''],
      ['x', 1, ''],
      ['x', 2, 'yes']
    ]
  );
  assert.throws(() => joins.join(left, right, { pairs: [], kind: 'first' }), /in common/);
  const large = [['k'], ...Array.from({ length: 600 }, () => ['same'])];
  assert.throws(() => joins.join(large, large, { pairs: [[0, 0]], kind: 'both' }), /250,000/);
});

test('tables with the same headings go under each other, in any order', () => {
  assert.deepEqual(
    joins.append([
      [
        ['Name', 'Town'],
        ['Ann', 'Byron']
      ],
      [
        ['town', 'Age', 'Name'],
        ['Perth', 5, 'Bo'],
        ['', '', '']
      ]
    ]),
    [
      ['Name', 'Town', 'Age'],
      ['Ann', 'Byron', ''],
      ['Bo', 'Perth', 5]
    ]
  );
});

test('the column that two tables have in common is found', () => {
  assert.deepEqual(joins.guess([['Name', 'Id']], [['ID', 'Town']]), [1, 0]);
  assert.deepEqual(
    joins.guess(PEOPLE, [
      ['Person', 'Thing'],
      ['3', 'Cup']
    ]),
    [0, 0]
  );
});

test('a code with a nought in front is not the same as a number', () => {
  const left = [['code'], ['007'], ['1.0']];
  const right = [
    ['code', 'x'],
    [7, 'no'],
    [1, 'yes']
  ];
  assert.deepEqual(joins.join(left, right, { pairs: [[0, 0]], kind: 'both' }), [
    ['code', 'x'],
    ['1.0', 'yes']
  ]);
});
