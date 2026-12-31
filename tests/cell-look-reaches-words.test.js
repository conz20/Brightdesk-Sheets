// A change to a whole cell's look reaches every word in it, as Excel does, even words with their own looks.
// The checks run the real functions from app.js that the ribbon, the shortcuts and Clear formats use.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const cellFormatting = require('../src/cell-formatting.js');
const richText = require('../src/sheet-rich-text.js');
const rowHeights = require('../src/sheet-row-heights.js');
const sheetHistory = require('../src/sheet-history.js');
const workbookModel = require('../src/workbook-model.js');

const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const appFunction = name => {
  const start = APP.indexOf(`\nfunction ${name}(`);
  if (start < 0) return '';
  return APP.slice(start, APP.indexOf('\nfunction ', start + 1));
};

// A workbook with words in A1 and B1, and the cells the person has chosen.
function sheet({ cells = [['Plain Big red', 'Other words']], styles = {}, runs } = {}, range = { top: 0, left: 0, bottom: 0, right: 0 }) {
  const doc = workbookModel.normalizeWorkbook({
    worksheets: [{ id: 'sheet-1', name: 'Sheet1', cells, styles, ...(runs ? { extras: { runs } } : {}) }],
    activeWorksheetId: 'sheet-1'
  });
  const history = sheetHistory.createHistory({ limit: 10 });
  const context = vm.createContext({
    cellFormatting,
    sheetRichText: richText,
    launchAppId: 'sheets',
    // No characters are chosen in words being written, so the look is for the whole cell.
    styleChosenWords: () => false,
    lookWaitsAtCursor: () => false,
    activeDoc: () => doc,
    currentSheetRange: () => range,
    recordSheetHistory: () => sheetHistory.capture(history, doc),
    // As storeDocuments does after every change.
    persist: () => workbookModel.syncActiveWorksheet(doc),
    renderSheet() {},
    renderToolbar() {},
    setStatus() {},
    selectedRangeStatus: verb => verb
  });
  const names = ['runsAfterCellLook', 'applySelectedCellStyle', 'clearSelectedCellStyle'];
  vm.runInContext(`${names.map(appFunction).join('\n')}\nthis.look = applySelectedCellStyle; this.clear = clearSelectedCellStyle;`, context);
  return {
    doc,
    look: changes => context.look(changes),
    clear: () => context.clear(),
    undo: () => workbookModel.normalizeWorkbook(sheetHistory.undo(history, structuredClone(doc))),
    redo: current => workbookModel.normalizeWorkbook(sheetHistory.redo(history, structuredClone(current)))
  };
}

const RUNS = [{ text: 'Plain ' }, { text: 'Big', fontSize: 20, fontFamily: 'Georgia', bold: true }, { text: ' red', color: '#FF0000', italic: true }];

test('a new font for the whole cell reaches every word, and the words keep their other looks', () => {
  const { doc, look } = sheet({ runs: { A1: RUNS } });
  assert.ok(doc.extras.runs.A1, 'the workbook starts with words that look different');
  look({ fontFamily: 'Arial' });
  assert.equal(doc.styles.A1.fontFamily, 'Arial');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Plain ' }, { text: 'Big', fontSize: 20, bold: true }, { text: ' red', color: '#FF0000', italic: true }]);
  assert.ok(richText.pieces(doc.extras.runs.A1, doc.styles.A1).every(piece => piece.fontFamily === 'Arial'));
});

test('a new size for the whole cell reaches every word, and the row is no longer drawn taller for the old size', () => {
  const { doc, look } = sheet({ runs: { A1: RUNS } });
  const before = rowHeights.rowHeights({ cells: doc.cells, styles: doc.styles, runs: doc.extras.runs });
  assert.equal(before.get(0), rowHeights.fitPx(20));
  look({ fontSize: 14 });
  assert.equal(doc.styles.A1.fontSize, 14);
  assert.ok(doc.extras.runs.A1.every(run => run.fontSize === undefined));
  assert.equal(doc.extras.runs.A1[1].fontFamily, 'Georgia');
  const after = rowHeights.rowHeights({ cells: doc.cells, styles: doc.styles, runs: doc.extras.runs });
  assert.equal(after.get(0), rowHeights.fitPx(14));
});

test('bold for a cell whose words are partly bold makes every word bold, and taking it off makes none bold', () => {
  const { doc, look } = sheet({ runs: { A1: [{ text: 'Plain ' }, { text: 'Big', bold: true }, { text: ' red', color: '#FF0000' }] } });
  look({ bold: true });
  assert.equal(doc.styles.A1.bold, true);
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Plain Big' }, { text: ' red', color: '#FF0000' }]);
  assert.ok(richText.pieces(doc.extras.runs.A1, doc.styles.A1).every(piece => piece.bold));
  look({ bold: false });
  assert.ok(richText.pieces(doc.extras.runs.A1, doc.styles.A1).every(piece => !piece.bold));
});

test('a new colour for the chosen cells reaches every word; when nothing else differs the runs are tidied away', () => {
  const { doc, look } = sheet(
    { runs: { A1: [{ text: 'Plain ' }, { text: 'Big red', color: '#FF0000' }], B1: [{ text: 'Other ', color: '#00FF00' }, { text: 'words' }] } },
    { top: 0, left: 0, bottom: 0, right: 1 }
  );
  look({ color: '#0000FF' });
  assert.equal(doc.styles.A1.color, '#0000FF');
  assert.equal(doc.styles.B1.color, '#0000FF');
  assert.equal(doc.extras.runs, undefined);
});

test('Clear formats takes away the cell look and the words\' own looks, and keeps the words', () => {
  const { doc, look, clear } = sheet({ runs: { A1: RUNS, B1: [{ text: 'Other ', bold: true }, { text: 'words' }] } });
  look({ italic: true });
  clear();
  assert.equal(doc.styles.A1, undefined);
  assert.equal(doc.extras.runs.A1, undefined, 'the chosen cell has no runs');
  assert.ok(doc.extras.runs.B1, 'a cell that was not chosen keeps its runs');
  assert.equal(doc.cells[0][0], 'Plain Big red');
});

test('Clear formats on a cell whose only look is in its words still clears them', () => {
  const { doc, clear } = sheet({ runs: { A1: RUNS } });
  clear();
  assert.equal(doc.extras?.runs, undefined);
});

test('undo brings back the words\' own looks exactly, and redo takes them away again', () => {
  const { doc, look, undo, redo } = sheet({ runs: { A1: RUNS } });
  const original = structuredClone(doc.extras.runs);
  look({ fontSize: 9 });
  const changed = structuredClone(doc.extras.runs);
  assert.notDeepEqual(changed, original);
  const undone = undo();
  assert.deepEqual(undone.extras.runs, original);
  assert.deepEqual(undone.worksheets[0].extras.runs, original);
  assert.deepEqual(redo(undone).extras.runs, changed);
});

test('a cell without runs is formatted as before', () => {
  const { doc, look, clear } = sheet({ cells: [['Words', '']], styles: {} });
  look({ fontFamily: 'Arial', fontSize: 16, bold: true, color: '#112233' });
  assert.deepEqual(doc.styles.A1, cellFormatting.updateCellStylesInRange({}, { top: 0, left: 0, bottom: 0, right: 0 }, { fontFamily: 'Arial', fontSize: 16, bold: true, color: '#112233' }).A1);
  assert.equal(doc.extras?.runs, undefined);
  clear();
  assert.equal(doc.styles.A1, undefined);
});

test('a number format change leaves the words\' own looks alone', () => {
  const { doc, look } = sheet({ runs: { A1: RUNS } });
  const before = structuredClone(doc.extras.runs);
  look({ numberFormat: 'currency' });
  assert.deepEqual(doc.extras.runs, before);
});
