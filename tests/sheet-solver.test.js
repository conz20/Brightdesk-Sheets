'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { solve } = require('../src/sheet-solver.js');

const near = (real, wanted, within = 1e-4) => real.forEach((value, at) => assert.ok(Math.abs(value - wanted[at]) <= within, `${real} is not ${wanted}`));
const question =
  (goal, gaps = []) =>
  values => ({
    goal: goal(...values),
    gaps: gaps.map(gap => gap(...values))
  });

test('the best mix of products is found exactly', () => {
  // 3 and 5 of profit, with three limits: the book example, 2 and 6 with 36.
  const work = question((x, y) => 3 * x + 5 * y, [x => x - 4, (_, y) => 2 * y - 12, (x, y) => 3 * x + 2 * y - 18]);
  const sides = [{ sign: '<=' }, { sign: '<=' }, { sign: '<=' }];
  const found = solve({ work, start: [0, 0], aim: 'max', sides, lows: [0, 0] });
  assert.equal(found.way, 'straight');
  near(found.values, [2, 6]);
});

test('limits from below, equal limits and values under zero work too', () => {
  const work = question((x, y) => 2 * x + 3 * y, [(x, y) => x + y - 10, (x, y) => x - y - 2]);
  near(
    solve({
      work,
      start: [1, 1],
      aim: 'min',
      sides: [{ sign: '>=' }, { sign: '=' }],
      lows: [0, 0]
    }).values,
    [6, 4]
  );
  const free = question((x, y) => x + y, [x => x + 5, (x, y) => x + 2 * y + 11]);
  near(
    solve({
      work: free,
      start: [0, 0],
      aim: 'min',
      sides: [{ sign: '>=' }, { sign: '>=' }]
    }).values,
    [-5, -3]
  );
});

test('whole numbers and yes or no', () => {
  const worth = [60, 100, 120, 40];
  const heavy = [10, 20, 30, 15];
  const sum = (list, values) => list.reduce((total, value, at) => total + value * values[at], 0);
  const work = values => ({
    goal: sum(worth, values),
    gaps: [sum(heavy, values) - 50]
  });
  const all = {
    start: [0, 0, 0, 0],
    aim: 'max',
    sides: [{ sign: '<=' }],
    lows: [0, 0, 0, 0],
    highs: [1, 1, 1, 1],
    whole: [true, true, true, true]
  };
  assert.deepEqual(solve({ work, ...all }).values, [0, 1, 1, 0]);
});

test('a question without an answer, or without an end, says so', () => {
  const work = question(x => x, [x => x - 5, x => x - 3]);
  assert.equal(
    solve({
      work,
      start: [0],
      aim: 'max',
      sides: [{ sign: '>=' }, { sign: '<=' }]
    }).state,
    'none'
  );
  assert.equal(solve({ work: question(x => x), start: [0], aim: 'max' }).state, 'endless');
});

test('answers that bend are found by searching', () => {
  // The largest box from a sheet of 30 by 20 with corners cut out.
  const box = question(cut => (30 - 2 * cut) * (20 - 2 * cut) * cut);
  near(
    solve({
      work: box,
      start: [1],
      aim: 'max',
      lows: [0],
      highs: [10],
      seconds: 4
    }).values,
    [3.92375],
    1e-3
  );
  // As close to the middle as possible, on a line.
  const line = question((x, y) => x * x + y * y, [(x, y) => x + 2 * y - 5]);
  near(
    solve({
      work: line,
      start: [4, 4],
      aim: 'min',
      sides: [{ sign: '=' }],
      seconds: 4
    }).values,
    [1, 2],
    1e-3
  );
  // One answer, at a wanted value.
  const [found] = solve({
    work: question(x => x ** 3 - x),
    start: [1],
    aim: 'value',
    goal: 24,
    seconds: 4
  }).values;
  assert.ok(Math.abs(found - 3) < 1e-4);
});

test('a formula that breaks for some values does not stop the search', () => {
  const work = ([x]) => (x <= 0 ? null : { goal: x - 2 * Math.log(x), gaps: [] });
  near(solve({ work, start: [5], aim: 'min', seconds: 4 }).values, [2], 1e-3);
});
