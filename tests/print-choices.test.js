// Printing the whole workbook, and a fit that is kept with the sheet, in Excel files and in the templates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const extras = require('../src/sheet-extras.js');
const { items, build } = require('../src/sheets-templates.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const SOURCE = fs.readFileSync(path.join(__dirname, '../src/sheets-window.js'), 'utf8').replace(/\r\n/g, '\n');

test('the fit and the headings are kept with the paper, and nothing else is', () => {
  const paper = { paper: 'A4', landscape: false, margins: 'narrow' };
  assert.deepEqual(extras.clean({ paper: { ...paper, scaling: 'columns', headings: true } }).paper, { ...paper, scaling: 'columns', headings: true });
  assert.deepEqual(extras.clean({ paper: { ...paper, scaling: 'none', headings: false } }).paper, paper);
});

test('Excel files keep the fit and the headings', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-fit-'));
  try {
    for (const more of [{ scaling: 'columns' }, { scaling: 'sheet', headings: true }, {}]) {
      const paper = { paper: 'A4', landscape: true, margins: 'narrow', ...more };
      const file = path.join(folder, 'fit.xlsx');
      const cells = [['a', 'b']];
      await exportOfficeFile(
        { kind: 'sheets', title: 'Fit', rows: cells, worksheets: [{ id: 'one', name: 'One', cells, styles: {}, extras: { paper } }], activeWorksheetId: 'one' },
        file
      );
      assert.deepEqual((await openOfficeFile(file)).worksheets[0].extras.paper, paper);
    }
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});

test('every template fits the width of a page', () => {
  for (const { id } of items)
    for (const sheet of build(id).worksheets) {
      assert.equal(sheet.extras.paper.scaling, 'columns', id);
      assert.deepEqual(extras.clean(sheet.extras).paper, sheet.extras.paper, id);
    }
});

test('the whole workbook is every sheet that is not hidden, and the open sheet stays open', () => {
  const start = SOURCE.indexOf('\nfunction preparePrintedWork(');
  const code = SOURCE.slice(start, SOURCE.indexOf('\nfunction ', start + 1));
  const doc = { activeWorksheetId: 'b', worksheets: [{ id: 'a' }, { id: 'b' }, { id: 'secret', hidden: true }, { id: 'empty' }] };
  const printed = [];
  let latest = null;
  const paperOf = id => ({ name: id, style: {}, remove() {}, removeAttribute() {}, querySelector: () => id !== 'empty' });
  const context = vm.createContext({
    sheetsPrintArea: 'workbook',
    sheetsPrintScaling: { id: 'chosen' },
    sheetsPrintPaper: { paper: 'A4' },
    SHEET_VIEWS: { paperNow: () => ({ scaling: doc.activeWorksheetId === 'a' ? 'columns' : 'sheet' }) },
    activeDoc: () => doc,
    workbookModel: { activateWorksheet: (now, id) => (now.activeWorksheetId = id) },
    withSheetCalculator: work => work(),
    preparePrintedSheet: () => (latest = { ...paperOf(doc.activeWorksheetId), fit: context.sheetsPrintScaling }),
    setPaperWords() {},
    document: { getElementById: () => latest, createElement: () => ({ append: (...papers) => printed.push(...papers) }), body: { append() {} } }
  });
  vm.runInContext(`${code}\npreparePrintedWork();`, context);
  assert.deepEqual(
    printed.map(paper => paper.name),
    ['a', 'b']
  );
  assert.deepEqual(
    printed.map(paper => paper.style.breakBefore),
    [undefined, 'page']
  );
  assert.equal(doc.activeWorksheetId, 'b');
  // The first sheet has its own fit, on the chosen paper. The open sheet follows the Print page, and so does what comes after.
  assert.equal(JSON.stringify(printed[0].fit), JSON.stringify({ id: 'columns', choices: { paper: 'A4' } }));
  assert.equal(printed[1].fit.id, 'chosen');
  assert.equal(context.sheetsPrintScaling.id, 'chosen');
});
