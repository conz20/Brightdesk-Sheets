'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { chartIdeas, pagesOf } = require('../src/sheet-chart-ideas.js');
const extras = require('../src/sheet-extras.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const data = (categories, ...lists) => ({
  categories,
  series: lists.map((values, at) => ({ name: `Series ${at + 1}`, values }))
});
const first = given => chartIdeas(given)[0].type;

test('the best chart for the cells comes first', () => {
  assert.equal(first(data(['Jan', 'Feb', 'Mar', 'Apr'], [1, 2, 3, 2])), 'line');
  assert.equal(first(data(['2026-01-01', '2026-02-01', '2026-03-01'], [1, 2, 3])), 'line');
  assert.equal(first(data(['Tea', 'Milk', 'Bread'], [4, 2, 7], [3, 5, 1])), 'column');
  assert.equal(first(data(['The first long name', 'Another long name', 'Short'], [4, -2, 7])), 'bar');
  assert.equal(first(data(['1.5', '2.5', '4', '8'], [4, 2, 7, 1])), 'scatter');
  const kinds = chartIdeas(data(['Tea', 'Milk', 'Bread'], [4, 2, 7])).map(({ type }) => type);
  assert.ok(kinds.includes('pie'));
  assert.ok(!chartIdeas(data(['Tea', 'Milk'], [4, -2])).some(({ type }) => type === 'pie'));
  // Prices and counts do not fit on one scale.
  const mixed = chartIdeas(data(['Tea', 'Milk', 'Bread'], [4000, 2000, 7000], [3, 5, 1]));
  assert.deepEqual([mixed[0].type, mixed[0].lines], ['column', undefined]);
  assert.deepEqual(mixed.find(({ type }) => type === 'combo').lines, [1]);
  assert.deepEqual(chartIdeas(data([])), []);
});

test('rows go to the next page when the paper is full, or where the person wants it', () => {
  assert.deepEqual(pagesOf([10, 10, 10, 10], 25), [0, 0, 1, 1]);
  assert.deepEqual(pagesOf([10, 10, 10, 10], 100, [1]), [0, 1, 1, 1]);
  assert.deepEqual(pagesOf([50, 10], 25), [0, 1]);
});

test('tick boxes, page breaks and paper are kept, and follow their cells', () => {
  const range = { top: 1, left: 0, bottom: 3, right: 0 };
  const kept = extras.clean({
    checks: [range, { top: 3 }],
    breaks: { rows: [5, 5, 0], columns: [2] },
    paper: { paper: 'A4', landscape: true, margins: 'narrow', more: 1 }
  });
  assert.deepEqual(kept, {
    checks: [range],
    breaks: { rows: [5], columns: [2] },
    paper: { paper: 'A4', landscape: true, margins: 'narrow' }
  });
  assert.equal(
    extras.clean({
      paper: { paper: 'A0', landscape: true, margins: 'narrow' }
    }),
    null
  );
  const moved = extras.moveLines(kept, {
    change: 'insert',
    kind: 'row',
    at: 0,
    count: 2
  });
  assert.deepEqual([moved.checks[0].top, moved.breaks.rows, moved.breaks.columns], [3, [7], [2]]);
});

test('Excel workbooks keep hidden rows, page breaks and the paper', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-views-'));
  const file = path.join(folder, 'work.xlsx');
  const cells = Array.from({ length: 8 }, (_, row) => [String(row), 'x', 'y']);
  const sheet = {
    id: 'one',
    name: 'One',
    cells,
    styles: {},
    extras: {
      hiddenRows: [2, 3],
      breaks: { rows: [5], columns: [1] },
      paper: { paper: 'A3', landscape: true, margins: 'narrow' }
    }
  };
  try {
    await exportOfficeFile(
      {
        kind: 'sheets',
        title: 'Work',
        rows: cells,
        worksheets: [sheet],
        activeWorksheetId: 'one'
      },
      file
    );
    const back = await openOfficeFile(file);
    assert.deepEqual(back.worksheets[0].extras, {
      hiddenRows: [2, 3],
      breaks: { rows: [5], columns: [1] },
      paper: { paper: 'A3', landscape: true, margins: 'narrow' }
    });
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});
