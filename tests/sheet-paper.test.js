'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const paper = require('../src/sheet-paper.js');
const extras = require('../src/sheet-extras.js');
const ideas = require('../src/sheet-chart-ideas.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const facts = {
  date: '20/12/2026',
  time: '2:30 pm',
  file: 'Work "A"',
  sheet: 'One\\Two'
};

test('words above and below a page become rules for the paper, with the page numbers left to the printer', () => {
  const css = paper.toCss(
    {
      header: ['[File]', '', '[Sheet]'],
      footer: ['Page [Page] of [Pages]', '[Date]', '']
    },
    facts
  );
  assert.match(css, /^@page\{/);
  assert.match(css, /@top-left\{content:"Work \\"A\\"";/);
  assert.match(css, /@top-right\{content:"One\\\\Two";/);
  assert.match(css, /@bottom-left\{content:"Page " counter\(page\) " of " counter\(pages\);/);
  assert.match(css, /@bottom-center\{content:"20\/12\/2026";/);
  assert.doesNotMatch(css, /top-center|bottom-right/);
  assert.equal(paper.toCss(null, facts), '');
});

test('nobody can break out of the words', () => {
  const css = paper.toCss(
    {
      header: ['a"}body{display:none}\\', 'one\ntwo', '</style>'],
      footer: ['', '', '']
    },
    facts
  );
  assert.match(css, /content:"a\\"\}body\{display:none\}\\\\";/);
  assert.match(css, /content:"one\\a two";/);
  assert.doesNotMatch(css, /<\/style>/);
});

test("Excel's own signs are read and written", () => {
  const cases = [
    [['[File]', 'A & B', 'Page [Page] of [Pages]'], '&L&F&CA && B&RPage &P of &N'],
    [['', '[Date] [Time]', ''], '&C&D &T'],
    [['[Sheet]', '', '3 left'], '&L&A&R3 left']
  ];
  for (const [words, signs] of cases) {
    assert.equal(paper.toExcel(words), signs);
    assert.deepEqual(paper.fromExcel(signs), words);
  }
  assert.deepEqual(paper.fromExcel('&L&"Calibri,Bold"&12&K04000Total&X2&X&C&BMiddle&B'), ['Total2', 'Middle', '']);
  assert.deepEqual(paper.fromExcel('Only words'), ['', 'Only words', '']);
  assert.equal(paper.toExcel(['', '', '']), '');
});

test('a page that repeats its title rows has less room for the others', () => {
  const heights = Array(10).fill(20);
  assert.deepEqual(ideas.pagesOf(heights, 100), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(ideas.pagesOf(heights, 100, [], 1), [0, 0, 0, 0, 0, 1, 1, 1, 1, 2]);
  assert.deepEqual(ideas.pagesOf(heights, 100, [2], 1), [0, 0, 1, 1, 1, 1, 2, 2, 2, 2]);
});

test('titles follow when rows and columns are put in or taken out', () => {
  const kept = extras.check({
    titles: { rows: 2, columns: 1 },
    marks: { header: ['', 'Hi', ''], footer: ['', '', '[Page]'] }
  });
  assert.deepEqual(kept.titles, { rows: 2, columns: 1 });
  const move = (change, kind, at, count) => extras.moveLines(kept, { change, kind, at, count })?.titles;
  assert.deepEqual(move('insert', 'row', 1, 1), { rows: 3, columns: 1 });
  assert.deepEqual(move('insert', 'row', 2, 1), { rows: 2, columns: 1 });
  assert.deepEqual(move('delete', 'row', 0, 1), { rows: 1, columns: 1 });
  assert.deepEqual(move('delete', 'column', 0, 1), { rows: 2, columns: 0 });
  assert.equal(
    extras.clean({
      marks: { header: ['', '', ''], footer: ['', '', ''] },
      titles: { rows: 0, columns: 0 }
    }),
    null
  );
  assert.throws(() => extras.check({ titles: { rows: -1, columns: 0 } }));
  assert.throws(() => extras.check({ marks: { header: ['only one'], footer: ['', '', ''] } }));
});

test('an Excel workbook keeps the words and the titles', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-paper-'));
  const file = path.join(folder, 'work.xlsx');
  const cells = [
    ['Name', 'Amount'],
    ['A', '1'],
    ['B', '2']
  ];
  const wanted = {
    marks: {
      header: ['[File]', '', 'R & D'],
      footer: ['', 'Page [Page] of [Pages]', '']
    },
    titles: { rows: 1, columns: 1 }
  };
  const worksheets = [
    {
      id: 'one',
      name: 'One',
      cells,
      styles: {},
      tables: [],
      autoFilter: { enabled: false, filters: {} },
      extras: wanted
    }
  ];
  try {
    await exportOfficeFile(
      {
        kind: 'sheets',
        title: 'Work',
        rows: cells,
        worksheets,
        activeWorksheetId: 'one'
      },
      file
    );
    const back = await openOfficeFile(file);
    assert.deepEqual(back.worksheets[0].extras.marks, wanted.marks);
    assert.deepEqual(back.worksheets[0].extras.titles, wanted.titles);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
