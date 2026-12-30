// While words are written in a cell, the ribbon's font, size, bold, italic, underline and colour reach only the chosen
// characters, as Excel does. With no characters chosen, or in a formula or a number, they reach the whole cell.
// The checks run the real functions from app.js that the ribbon and the shortcuts use.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const cellFormatting = require('../src/cell-formatting.js');
const richText = require('../src/sheet-rich-text.js');
const rowHeights = require('../src/sheet-row-heights.js');
const sheetHistory = require('../src/sheet-history.js');
const sheetNavigation = require('../src/sheet-navigation.js');
const workbookModel = require('../src/workbook-model.js');

const APP = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
// One top-level line or function of app.js, up to the next thing at the left edge.
const appPart = beginning => {
  const start = APP.indexOf(`\n${beginning}`);
  if (start < 0) return '';
  const end = APP.slice(start + 1).search(/\n[^\s}]/);
  return APP.slice(start, end < 0 ? APP.length : start + 1 + end);
};

// Something words are written in: a cell of the grid, or the formula bar.
function surface(kind, { row = 0, col = 0, value = '', start = 0, end = start } = {}) {
  return {
    id: kind === 'bar' ? 'formula-input' : '',
    dataset: kind === 'bar' ? {} : { row: String(row), col: String(col) },
    value,
    selectionStart: start,
    selectionEnd: end,
    focused: 0,
    matches: selector => selector.split(',').map(part => part.trim()).includes(kind === 'bar' ? '#formula-input' : 'input.grid-cell'),
    classList: { contains: name => kind !== 'bar' && name === 'grid-cell' },
    focus() {
      this.focused += 1;
    },
    setSelectionRange(from, to) {
      this.selectionStart = from;
      this.selectionEnd = to;
    }
  };
}

// A workbook with words in A1, and the cell the person is in.
function sheet({ cells = [['Hello big world']], styles = {}, runs } = {}) {
  const doc = workbookModel.normalizeWorkbook({
    worksheets: [{ id: 'sheet-1', name: 'Sheet1', cells, styles, ...(runs ? { extras: { runs } } : {}) }],
    activeWorksheetId: 'sheet-1'
  });
  const history = sheetHistory.createHistory({ limit: 10 });
  const state = { app: 'sheets', selectedCell: { row: 0, col: 0 } };
  const document = { activeElement: null };
  const places = new Map();
  const context = vm.createContext({
    cellFormatting,
    sheetNavigation,
    sheetRichText: richText,
    launchAppId: 'sheets',
    state,
    document,
    activeDoc: () => doc,
    currentSheetRange: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    recordSheetHistory: () => sheetHistory.capture(history, doc),
    // As storeDocuments does after every change.
    persist: () => workbookModel.syncActiveWorksheet(doc),
    SHEET_TOOLS: { refuses: () => false },
    sheetTables: { updateWorkbookTableHeader: () => null },
    $: id => places.get(id) || null,
    sheetWrap: { querySelector: () => places.get('cell') || null },
    paintWordsBeingWritten() {},
    renderSheet() {},
    renderToolbar() {},
    setStatus() {},
    selectedRangeStatus: verb => verb
  });
  const parts = [
    'let keptWords', 'const wordsSurface', 'function cellRaw', 'function selectedCellAddress', 'function selectedCellStyle', 'function setCell',
    'function keepRunsAfterEdit', 'function runsAfterCellLook', 'function noteChosenWords', 'function chosenWords', 'function runsOfWords',
    'function chosenWordsLook', 'function noteCellEntry', 'function styleChosenWords', 'let waitingLook', 'const sameSpot', 'function cursorInWords',
    'function lookAtCursor', 'function lookWaitsAtCursor', 'function typeIntoWaitingLook', 'function returnToWords', 'function applySelectedCellStyle'
  ];
  vm.runInContext(`${parts.map(appPart).join('\n')}\nthis.look = applySelectedCellStyle; this.lookOfChosen = chosenWordsLook; this.cellLook = selectedCellStyle;
  this.note = () => noteChosenWords(document.activeElement); this.typed = place => typeIntoWaitingLook(place);`, context);
  // Writing in the cell, or in the formula bar, with some characters chosen.
  const writeIn = (kind, options) => {
    const place = surface(kind, options);
    places.set(kind === 'bar' ? 'formula-input' : 'cell', place);
    document.activeElement = place;
    // As the page notes each change of the chosen characters.
    context.note();
    return place;
  };
  return {
    doc,
    document,
    writeIn,
    look: changes => context.look(changes),
    // As the ribbon's Bold button and Ctrl+B do it.
    toggle: key => context.look({ [key]: !context.cellLook()[key] }),
    lookOfChosen: () => context.lookOfChosen(),
    // As the page checks each change in the words: typing, or moving the cursor.
    typed: place => context.typed(place),
    undo: () => workbookModel.normalizeWorkbook(sheetHistory.undo(history, structuredClone(doc)))
  };
}

test('a look for characters in the middle of a run splits the run, and the rest keep their looks', () => {
  const runs = [{ text: 'Hello ' }, { text: 'big world', italic: true }];
  assert.deepEqual(richText.applyToRange(runs, {}, 8, 11, { color: '#ff0000' }), [
    { text: 'Hello ' },
    { text: 'bi', italic: true },
    { text: 'g w', italic: true, color: '#FF0000' },
    { text: 'orld', italic: true }
  ]);
  assert.deepEqual(richText.applyToRange([{ text: 'Hello world' }], {}, 6, 11, { fontFamily: 'Georgia' }), [{ text: 'Hello ' }, { text: 'world', fontFamily: 'Georgia' }]);
});

test('a look for characters across runs reaches each of them and nothing else', () => {
  const runs = [{ text: 'Plain ' }, { text: 'Big', fontSize: 20 }, { text: ' red', color: '#FF0000' }];
  assert.deepEqual(richText.applyToRange(runs, {}, 4, 11, { fontSize: 14 }), [
    { text: 'Plai' },
    { text: 'n Big', fontSize: 14 },
    { text: ' r', fontSize: 14, color: '#FF0000' },
    { text: 'ed', color: '#FF0000' }
  ]);
  // Back to the cell's own size, the runs let go of it and nothing looks different any more.
  assert.equal(richText.applyToRange([{ text: 'ab', fontSize: 14 }, { text: 'cd' }], { fontSize: 11 }, 0, 2, { fontSize: 11 }), null);
});

test('bold, italic and underline turn on unless every chosen character already has them', () => {
  const runs = [{ text: 'ab' }, { text: 'cd', bold: true }];
  assert.deepEqual(richText.applyToRange(runs, {}, 1, 4, { bold: 'toggle' }), [{ text: 'a' }, { text: 'bcd', bold: true }]);
  assert.equal(richText.applyToRange(runs, {}, 2, 4, { bold: 'toggle' }), null);
  // In a bold cell, taking bold off some characters is a run of its own.
  assert.deepEqual(richText.applyToRange([{ text: 'abcd' }], { bold: true }, 0, 2, { underline: 'toggle', bold: 'toggle' }), [
    { text: 'ab', bold: false, underline: true },
    { text: 'cd' }
  ]);
  assert.deepEqual(richText.lookOfRange(runs, {}, 1, 4), { fontFamily: null, fontSize: 11, color: null, bold: false, italic: false, underline: false });
  assert.equal(richText.lookOfRange(runs, {}, 2, 4).bold, true);
});

test('Ctrl+B on chosen characters in the cell makes only them bold, and undo brings the plain words back', () => {
  const { doc, writeIn, toggle, undo } = sheet();
  writeIn('cell', { value: 'Hello big world', start: 6, end: 9 });
  toggle('bold');
  assert.equal(doc.styles.A1, undefined, 'the cell itself is not bold');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Hello ' }, { text: 'big', bold: true }, { text: ' world' }]);
  assert.deepEqual(doc.worksheets[0].extras.runs.A1, doc.extras.runs.A1, 'the runs are kept with the sheet, so they are saved');
  toggle('bold');
  assert.equal(doc.extras.runs, undefined, 'pressed again, every chosen character was bold, so bold goes');
  toggle('bold');
  assert.ok(doc.extras.runs.A1);
  const undone = undo();
  assert.equal(undone.extras?.runs, undefined);
  assert.equal(undone.cells[0][0], 'Hello big world');
});

test('a bigger size for some characters makes the row taller, and the ribbon reads their own size', () => {
  const { doc, writeIn, look, lookOfChosen } = sheet();
  writeIn('cell', { value: 'Hello big world', start: 6, end: 9 });
  assert.equal(rowHeights.rowHeights({ cells: doc.cells, styles: doc.styles, runs: doc.extras?.runs }).get(0), undefined);
  look({ fontSize: 20 });
  assert.equal(doc.styles.A1, undefined);
  assert.equal(rowHeights.rowHeights({ cells: doc.cells, styles: doc.styles, runs: doc.extras.runs }).get(0), rowHeights.fitPx(20));
  assert.equal(lookOfChosen().fontSize, 20);
});

test('with no characters chosen, or every character, the look is for the whole cell as before', () => {
  const { doc, writeIn, look, toggle } = sheet({ runs: { A1: [{ text: 'Hello ' }, { text: 'big world', italic: true }] } });
  writeIn('cell', { value: 'Hello big world', start: 4 });
  look({ color: '#112233' });
  assert.equal(doc.styles.A1.color, '#112233');
  writeIn('cell', { value: 'Hello big world', start: 0, end: 15 });
  toggle('bold');
  assert.equal(doc.styles.A1.bold, true);
  // A change no run can hold, such as a fill, is always for the whole cell.
  writeIn('cell', { value: 'Hello big world', start: 6, end: 9 });
  look({ fill: '#FFFF00' });
  assert.equal(doc.styles.A1.fill, '#FFFF00');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Hello ' }, { text: 'big world', italic: true }]);
});

test('in a formula or a number, chosen characters cannot have their own looks, so the whole cell changes', () => {
  for (const words of ['=SUM(1,2)', '12345']) {
    const { doc, writeIn, toggle } = sheet({ cells: [[words]] });
    writeIn('cell', { value: words, start: 1, end: 3 });
    toggle('bold');
    assert.equal(doc.styles.A1.bold, true, words);
    assert.equal(doc.extras?.runs, undefined, words);
  }
});

test('words typed but not yet entered are entered with the new look, and the same characters stay chosen', () => {
  const { doc, writeIn, look, document } = sheet({ cells: [['Hello']] });
  const cell = writeIn('cell', { value: 'Hello there', start: 6, end: 11 });
  // The font list takes the focus; the chosen characters are kept for it.
  document.activeElement = { id: 'font-list', matches: () => false };
  look({ fontFamily: 'Georgia' });
  assert.equal(doc.cells[0][0], 'Hello there');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Hello ' }, { text: 'there', fontFamily: 'Georgia' }]);
  assert.equal(cell.focused, 1, 'writing goes on in the cell');
  assert.deepEqual([cell.selectionStart, cell.selectionEnd], [6, 11]);
});

test('characters chosen in the formula bar get the look too', () => {
  const { doc, writeIn, look } = sheet({ cells: [['Pay now']] });
  const bar = writeIn('bar', { value: 'Pay now', start: 4, end: 7 });
  look({ color: '#C00000' });
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Pay ' }, { text: 'now', color: '#C00000' }]);
  assert.deepEqual([bar.focused, bar.selectionStart, bar.selectionEnd], [1, 4, 7]);
});

test('the drawn words map the pointer and the chosen characters to places in the words', () => {
  const runs = [{ text: 'Hello ' }, { text: 'big world', bold: true }];
  const drawn = richText.editPieces(runs, {}, 4, 8);
  assert.deepEqual(
    drawn.map(piece => [piece.text, piece.from, piece.chosen, piece.bold]),
    [['Hell', 0, false, false], ['o ', 4, true, false], ['bi', 6, true, true], ['g world', 8, false, true]]
  );
  assert.equal(richText.offsetAt(drawn, { piece: 2, offset: 1 }), 7);
  assert.equal(richText.offsetAt(drawn, { piece: 3, offset: 99 }), 15, 'past the end of a piece is its end');
  assert.equal(richText.offsetAt(drawn, { before: true }), 0);
  assert.equal(richText.offsetAt(drawn, {}), 15, 'beside the words, after the last character');
  // With only a caret, nothing is chosen and the pieces are cut at the caret.
  assert.deepEqual(richText.editPieces(runs, {}, 3, 3).map(piece => [piece.text, piece.chosen]), [['Hel', false], ['lo ', false], ['big world', false]]);
  assert.deepEqual(richText.wordAt('Hello big world', 7), { start: 6, end: 9 });
  assert.deepEqual(richText.wordAt('Hello big world', 9), { start: 6, end: 9 });
});

/* ---------- a look waiting at the cursor ---------- */
// Writing in the cell, as after typing in it, with the cursor at one place and no characters chosen.
const writeAt = (writeIn, kind, value, at) => {
  const place = writeIn(kind, { value, start: at });
  place.dataset.edited = 'true';
  return place;
};
// Types at the cursor, as a key does, and lets the page check the change.
const typeAt = (place, typed, typedText) => {
  const at = place.selectionStart;
  place.value = place.value.slice(0, at) + typedText + place.value.slice(at);
  place.setSelectionRange(at + typedText.length, at + typedText.length);
  typed(place);
};

test('typedAt counts only characters typed at the one place', () => {
  assert.equal(richText.typedAt('Hello world', 'Hello big world', 6), 4);
  assert.equal(richText.typedAt('Hello world', 'Hello big world', 5), 4, 'the same words read as " big" typed at 5');
  assert.equal(richText.typedAt('Hello world', 'Hello world!', 11), 1);
  assert.equal(richText.typedAt('Hello world', 'Hello world', 5), 0);
  assert.equal(richText.typedAt('Hello world', 'Hllo world', 1), 0);
  assert.equal(richText.typedAt('Hello world', 'XHello world', 5), 0);
});

test('a font picked with the cursor between words waits there, and the characters typed next take it', () => {
  const { doc, writeIn, look, typed, lookOfChosen } = sheet({ cells: [['Hello world']] });
  const place = writeAt(writeIn, 'cell', 'Hello world', 5);
  look({ fontFamily: 'Georgia' });
  assert.equal(doc.styles.A1, undefined, 'the cell itself keeps its font');
  assert.equal(doc.extras?.runs, undefined, 'nothing changes until characters are typed');
  assert.equal(lookOfChosen().fontFamily, 'Georgia', 'the ribbon shows the font waiting at the cursor');
  typeAt(place, typed, ' big');
  assert.equal(doc.cells[0][0], 'Hello big world');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Hello' }, { text: ' big', fontFamily: 'Georgia' }, { text: ' world' }]);
  assert.deepEqual(doc.worksheets[0].extras.runs.A1, doc.extras.runs.A1, 'the runs are kept with the sheet, so they are saved');
});

test('looks picked one after another at the cursor all wait, and bold turns on from how the words there look', () => {
  const { doc, writeIn, look, toggle, typed } = sheet({ cells: [['Plain']], runs: undefined });
  const place = writeAt(writeIn, 'cell', 'Plain', 5);
  look({ fontSize: 20 });
  toggle('bold');
  typeAt(place, typed, '!');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Plain' }, { text: '!', fontSize: 20, bold: true }]);
  assert.equal(doc.styles.A1, undefined);
});

test('moving the cursor before typing lets the waiting look go', () => {
  const { doc, writeIn, look, typed } = sheet({ cells: [['Hello world']] });
  const place = writeAt(writeIn, 'cell', 'Hello world', 5);
  look({ color: '#FF0000' });
  place.setSelectionRange(11, 11);
  typed(place);
  typeAt(place, typed, '!');
  assert.equal(doc.extras?.runs, undefined, 'the "!" is plain');
});

test('a cell only chosen, a formula, a number or an empty cell still takes the look as a whole', () => {
  const chosenOnly = sheet({ cells: [['Hello world']] });
  chosenOnly.writeIn('cell', { value: 'Hello world', start: 5 });
  chosenOnly.look({ fontFamily: 'Georgia' });
  assert.equal(chosenOnly.doc.styles.A1.fontFamily, 'Georgia');
  for (const words of ['=SUM(1,2)', '12345', '']) {
    const { doc, writeIn, look } = sheet({ cells: [[words]] });
    writeAt(writeIn, 'cell', words, words.length);
    look({ fontFamily: 'Georgia' });
    assert.equal(doc.styles.A1?.fontFamily, 'Georgia', JSON.stringify(words));
  }
});

test('in the formula bar the look waits at the cursor too', () => {
  const { doc, writeIn, look, typed } = sheet({ cells: [['Total']] });
  const bar = writeIn('bar', { value: 'Total', start: 5 });
  look({ italic: true });
  typeAt(bar, typed, ' due');
  assert.deepEqual(doc.extras.runs.A1, [{ text: 'Total' }, { text: ' due', italic: true }]);
});
