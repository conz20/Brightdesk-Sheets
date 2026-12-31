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

test('the print area is kept, follows rows and columns, and goes when its cells go', () => {
  const area = { top: 1, left: 1, bottom: 4, right: 3 };
  const kept = extras.check({ area });
  assert.deepEqual(kept.area, area);
  const move = (change, kind, at, count) => extras.moveLines(kept, { change, kind, at, count })?.area;
  assert.deepEqual(move('insert', 'row', 0, 2), { top: 3, left: 1, bottom: 6, right: 3 });
  assert.deepEqual(move('insert', 'column', 2, 1), { top: 1, left: 1, bottom: 4, right: 4 });
  assert.deepEqual(move('delete', 'row', 2, 1), { top: 1, left: 1, bottom: 3, right: 3 });
  assert.equal(move('delete', 'row', 0, 9), undefined);
  assert.equal(extras.clean({ area: { top: 3, left: 0, bottom: 1, right: 0 } }), null);
  assert.throws(() => extras.check({ area: { top: -1, left: 0, bottom: 1, right: 0 } }));
});

test('only charts, pictures and shapes on the print area are printed', () => {
  const area = { top: 2, left: 1, bottom: 3, right: 1 };
  const sizes = { widthOf: () => 100 };
  // These cells are 140 to 240 across and 66 to 110 down.
  const at = (x, y) => paper.isOnArea({ x, y, width: 20, height: 20 }, area, sizes);
  assert.equal(at(150, 70), true);
  assert.equal(at(130, 50), true);
  assert.equal(at(110, 70), false);
  assert.equal(at(240, 70), false);
  assert.equal(at(150, 40), false);
  assert.equal(at(150, 110), false);
  // A hidden row takes no room, so the area begins higher.
  assert.equal(paper.isOnArea({ x: 150, y: 40, width: 20, height: 20 }, area, { ...sizes, isShownRow: row => row !== 0 }), true);
});

test('an Excel workbook keeps the print area, whatever its sheet is called', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-area-'));
  const file = path.join(folder, 'work.xlsx');
  const cells = [
    ['Name', 'Amount', 'Note'],
    ['A', '1', ''],
    ['B', '2', '']
  ];
  const area = { top: 0, left: 0, bottom: 2, right: 1 };
  const sheet = (id, name, own) => ({ id, name, cells, styles: {}, tables: [], autoFilter: { enabled: false, filters: {} }, extras: own });
  try {
    const worksheets = [sheet('one', "Bob's budget", { area, titles: { rows: 1, columns: 0 } }), sheet('two', 'Rest', null)];
    await exportOfficeFile({ kind: 'sheets', title: 'Work', rows: cells, worksheets, activeWorksheetId: 'one' }, file);
    const zip = await require('jszip').loadAsync(fs.readFileSync(file));
    const book = (await zip.file('xl/workbook.xml').async('string')).replaceAll('&apos;', "'");
    assert.match(book, /_xlnm\.Print_Area"[^>]*>'Bob''s budget'!\$A\$1:\$B\$3</);
    assert.match(book, /_xlnm\.Print_Titles"[^>]*>'Bob''s budget'!/);
    const back = await openOfficeFile(file);
    assert.deepEqual(back.worksheets[0].extras.area, area);
    assert.deepEqual(back.worksheets[0].extras.titles, { rows: 1, columns: 0 });
    assert.equal(back.worksheets[1].extras?.area, undefined);
    // Excel can keep two areas for one sheet. Printing only the first would leave cells out without a word.
    zip.file('xl/workbook.xml', book.replace("'!$A$1:$B$3<", "'!$A$1:$B$3,'Bob''s budget'!$C$1:$C$2<"));
    fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer' }));
    assert.equal((await openOfficeFile(file)).worksheets[0].extras.area, undefined);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
