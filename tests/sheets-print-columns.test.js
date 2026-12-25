// A printed sheet keeps the column widths it has on screen. Columns that do not fit across the
// page go on pages of their own, as in Excel, and each later part repeats the title columns.
// The checks run the real functions from sheets-window.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'sheets-window.js'),
  'utf8',
);
const windowFunction = (name) => {
  const start = SOURCE.indexOf(`\nfunction ${name}(`);
  assert.ok(start >= 0, `${name} is in sheets-window.js`);
  return SOURCE.slice(start, SOURCE.indexOf('\nfunction ', start + 1));
};
const settings = require('../src/vendor/brightdesk-printing/desktop/print-settings.js');

function load({ cells = [[]], paper = {} } = {}) {
  const context = vm.createContext({
    window: {
      BrightdeskSheetExtras: { mergeAt: () => null },
      BrightdeskPrintSettings: settings,
    },
    SHEET_VIEWS: {
      paperNow: () => ({
        paper: 'A4',
        landscape: false,
        margins: 'normal',
        ...paper,
      }),
    },
    activeDoc: () => ({ cells, extras: {} }),
    formattedCellValue: (row, col) => String(cells[row][col]),
  });
  vm.runInContext(
    ['sheetColumnWidths', 'printableSheetWidth', 'sheetPrintCuts']
      .map(windowFunction)
      .join('\n') +
      '\nthis.widths = sheetColumnWidths; this.page = printableSheetWidth; this.cuts = sheetPrintCuts;',
    context,
  );
  return context;
}

test('columns are as wide on paper as on screen: at least 84 pixels, wider for long words, at most 280', () => {
  const { widths } = load({
    cells: [['Rent or mortgage', 'x', 'A'.repeat(60)]],
  });
  const widthOf = widths();
  assert.equal(widthOf(0), 'Rent or mortgage'.length * 8.6 + 14);
  assert.equal(widthOf(1), 84);
  assert.equal(widthOf(2), 280);
  assert.equal(widthOf(9), 84);
});

test('the printable width follows the paper, the way it lies and the margins of the sheet', () => {
  const px = (millimetres) => (millimetres / 25.4) * 96;
  assert.equal(Math.round(load().page()), Math.round(px(210) - 2 * 96));
  assert.equal(
    Math.round(load({ paper: { landscape: true } }).page()),
    Math.round(px(297) - 2 * 96),
  );
  assert.equal(
    Math.round(load({ paper: { margins: 'narrow' } }).page()),
    Math.round(px(210) - 96),
  );
  assert.equal(
    Math.round(
      load({
        paper: { margins: 'custom', ownMargins: { left: 0.25, right: 0.25 } },
      }).page(),
    ),
    Math.round(px(210) - 48),
  );
});

test('a sheet that fits across the page stays in one part', () => {
  const { cuts } = load();
  const parts = cuts({
    left: 0,
    right: 3,
    breaks: [],
    titleColumns: 0,
    titleWidth: 0,
    pageWidth: 600,
    widthOf: () => 150,
    isShownColumn: () => true,
  });
  assert.deepEqual([...parts], [0, 4]);
});

test('columns that do not fit go to the next part, exactly at the edge of the page', () => {
  const { cuts } = load();
  const base = {
    left: 0,
    breaks: [],
    titleColumns: 0,
    titleWidth: 0,
    widthOf: () => 100,
    isShownColumn: () => true,
  };
  // Exactly 600 pixels fits on one 600-pixel page; one pixel less does not.
  assert.deepEqual([...cuts({ ...base, right: 5, pageWidth: 600 })], [0, 6]);
  assert.deepEqual([...cuts({ ...base, right: 5, pageWidth: 599 })], [0, 5, 6]);
  assert.deepEqual(
    [...cuts({ ...base, right: 9, pageWidth: 300 })],
    [0, 3, 6, 9, 10],
  );
});

test('later parts leave room for the title columns that repeat on them, and keep page breaks', () => {
  const { cuts } = load();
  const parts = cuts({
    left: 0,
    right: 7,
    breaks: [2],
    titleColumns: 1,
    titleWidth: 100,
    pageWidth: 300,
    widthOf: () => 100,
    isShownColumn: () => true,
  });
  // Page break after B; then each part holds the title column and two more.
  assert.deepEqual([...parts], [0, 2, 4, 6, 8]);
});

test('hidden columns take no room, and one very wide column is never cut from itself', () => {
  const { cuts } = load();
  const hidden = cuts({
    left: 0,
    right: 3,
    breaks: [],
    titleColumns: 0,
    titleWidth: 0,
    pageWidth: 200,
    widthOf: () => 100,
    isShownColumn: (col) => col !== 1,
  });
  assert.deepEqual([...hidden], [0, 3, 4]);
  const wide = cuts({
    left: 0,
    right: 1,
    breaks: [],
    titleColumns: 0,
    titleWidth: 0,
    pageWidth: 200,
    widthOf: () => 500,
    isShownColumn: () => true,
  });
  assert.deepEqual([...wide], [0, 1, 2]);
});

test('the printed table uses those widths and the cuts, and fitting to the page turns the cuts off', () => {
  const prepare = windowFunction('preparePrintedSheet');
  assert.match(
    prepare,
    /const pageWidth = sheetsPrintScaling \? Infinity : printableSheetWidth\(sheetsPrintPaper \|\| undefined\) - besides;/,
  );
  assert.match(prepare, /const cuts = sheetPrintCuts\(/);
  assert.match(prepare, /createElement\('colgroup'\)/);
  assert.match(prepare, /style\.width = `\$\{widthOf\(col\)\}px`/);
  assert.match(prepare, /table\.style\.tableLayout = 'fixed';/);
  assert.match(
    windowFunction('fitSheetsColumns'),
    /heading\.style\.minWidth = `\$\{widthOf\(index - 1\)\}px`/,
  );
});
