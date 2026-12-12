const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('Sheets exposes the workbook Formula Library from the Formulas ribbon', () => {
  const app = read('src/app.js');
  assert.ok(app.includes("addButton(fn, 'Formula Library'"));
  assert.ok(app.includes("$('formula-library-dialog').showModal()"));
});

test('Formula Library dialog provides accessible controls for named ranges and reusable functions', () => {
  const html = read('src/index.html');
  assert.match(html, /<dialog[^>]+id="formula-library-dialog"/);
  assert.match(html, /aria-labelledby="formula-library-title"/);
  assert.match(html, /id="formula-library-range-form"/);
  assert.match(html, /id="formula-library-function-form"/);
  assert.match(html, /id="formula-library-named-ranges"/);
  assert.match(html, /id="formula-library-functions"/);
});

test('Formula Library edits use the existing normalizer and render user input as text', () => {
  const app = read('src/app.js');
  assert.ok(app.includes('formulaLibrary.normalizeDefinitions'));
  assert.ok(app.includes('nameLabel.textContent'));
  assert.ok(app.includes('referenceLabel.textContent'));
  assert.ok(app.includes('formulaLabel.textContent'));
  assert.ok(app.includes('removeButton.textContent'));
});

test('Formula Library changes are undoable, saved in the workbook and recalculated', () => {
  const app = read('src/app.js');
  const history = app.indexOf('recordSheetHistory();', app.indexOf('function saveFormulaLibrary'));
  const save = app.indexOf('activeDoc().formulaDefinitions =', app.indexOf('function saveFormulaLibrary'));
  assert.ok(history >= 0 && save > history, 'the previous workbook state must be recorded before formula definitions change');
  assert.ok(app.includes('persist();'));
  assert.ok(app.includes('renderSheet();'));
  assert.ok(app.includes('updateSheetFormulaBar();'));
});
