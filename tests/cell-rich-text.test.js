const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const ExcelJS = require('exceljs');
const { exportOfficeFile, openOfficeFile, validateProject } = require('../src/file-service.js');
const richText = require('../src/sheet-rich-text.js');
const workbookModel = require('../src/workbook-model.js');

const CELL_FONT = { name: 'Calibri', size: 11, color: { argb: 'FF000000' } };

async function inFolder(work) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-rich-text-'));
  try {
    return await work(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

async function writeWorkbook(file, fill) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  fill(sheet);
  await workbook.xlsx.writeFile(file);
}

const RICH = [
  { text: 'Plain ', font: { ...CELL_FONT } },
  { text: 'bold', font: { ...CELL_FONT, bold: true } },
  { text: ' and ', font: { ...CELL_FONT } },
  { text: 'red Arial', font: { name: 'Arial', size: 14, color: { argb: 'FFFF0000' }, italic: true, underline: true } }
];

test('an Excel cell with words in different fonts opens with each run', async () => {
  await inFolder(async folder => {
    const file = path.join(folder, 'rich.xlsx');
    await writeWorkbook(file, sheet => {
      sheet.getCell('B2').value = { richText: RICH };
      sheet.getCell('B2').font = CELL_FONT;
    });
    const opened = await openOfficeFile(file);
    assert.equal(opened.cells[1][1], 'Plain bold and red Arial');
    assert.deepEqual(opened.extras.runs.B2, [
      { text: 'Plain ' },
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'red Arial', fontFamily: 'Arial', fontSize: 14, italic: true, underline: true, color: '#FF0000' }
    ]);
    const normalized = workbookModel.normalizeWorkbook({ ...opened, worksheets: opened.worksheets });
    assert.deepEqual(normalized.extras.runs.B2, opened.extras.runs.B2);
  });
});

test('runs that look the same as the cell are left out', async () => {
  await inFolder(async folder => {
    const file = path.join(folder, 'same.xlsx');
    await writeWorkbook(file, sheet => {
      sheet.getCell('A1').value = { richText: [{ text: 'one ', font: CELL_FONT }, { text: 'two', font: { ...CELL_FONT } }, { text: '!' }] };
      sheet.getCell('A1').font = CELL_FONT;
    });
    const opened = await openOfficeFile(file);
    assert.equal(opened.cells[0][0], 'one two!');
    assert.equal(opened.extras?.runs, undefined);
  });
  assert.deepEqual(richText.fromExcel([{ text: 'a', font: { bold: true } }, { text: 'b', font: { bold: true } }], { bold: true }), null);
});

test('saving to Excel and opening again keeps each run’s font, size, bold and colour', async () => {
  await inFolder(async folder => {
    const first = path.join(folder, 'first.xlsx');
    const again = path.join(folder, 'again.xlsx');
    await writeWorkbook(first, sheet => {
      sheet.getCell('B2').value = { richText: RICH };
      sheet.getCell('B2').font = CELL_FONT;
    });
    const opened = await openOfficeFile(first);
    const doc = workbookModel.normalizeWorkbook({ ...opened });
    await exportOfficeFile({ kind: 'sheets', title: 'Rich', rows: doc.cells, worksheets: doc.worksheets, activeWorksheetId: doc.activeWorksheetId }, again);
    const reread = new ExcelJS.Workbook();
    await reread.xlsx.readFile(again);
    const written = reread.getWorksheet(1).getCell('B2').value.richText;
    assert.equal(written.map(run => run.text).join(''), 'Plain bold and red Arial');
    const red = written.find(run => run.text === 'red Arial').font;
    assert.equal(red.name, 'Arial');
    assert.equal(red.size, 14);
    assert.equal(red.italic, true);
    assert.equal(red.color.argb, 'FFFF0000');
    assert.equal(written.find(run => run.text === 'bold').font.bold, true);
    const reopened = await openOfficeFile(again);
    assert.deepEqual(reopened.extras.runs.B2, opened.extras.runs.B2);
  });
});

test('editing a cell to the same words keeps its runs, and changed words follow the Excel rule', () => {
  const runs = [{ text: 'Hello ' }, { text: 'world', bold: true, color: '#FF0000' }];
  assert.deepEqual(richText.afterEdit(runs, 'Hello world', 'Hello world'), runs);
  // Typed words take the look of the character before them; words around the change keep theirs.
  assert.deepEqual(richText.afterEdit(runs, 'Hello world', 'Hello big world'), [{ text: 'Hello big ' }, { text: 'world', bold: true, color: '#FF0000' }]);
  assert.deepEqual(richText.afterEdit(runs, 'Hello world', 'Hello worlds'), [{ text: 'Hello ' }, { text: 'worlds', bold: true, color: '#FF0000' }]);
  // At the very start, typed words take the look of the character after them.
  assert.deepEqual(richText.afterEdit([{ text: 'A', italic: true }, { text: 'b' }], 'Ab', 'xAb'), [{ text: 'xA', italic: true }, { text: 'b' }]);
  // Deleting the different words leaves the cell plain.
  assert.equal(richText.afterEdit(runs, 'Hello world', 'Hello '), null);
});

test('typing a number or a formula into the cell drops its runs', () => {
  const runs = [{ text: 'Total ' }, { text: '12', bold: true }];
  assert.equal(richText.afterEdit(runs, 'Total 12', '12'), null);
  assert.equal(richText.afterEdit(runs, 'Total 12', '-3.5e2'), null);
  assert.equal(richText.afterEdit(runs, 'Total 12', '=SUM(A1:A3)'), null);
});

test('Sheets’ own file check drops runs that do not match the cell’s words', () => {
  const project = {
    docs: {
      sheets: {
        worksheets: [
          {
            id: 'sheet-1',
            name: 'Sheet1',
            cells: [['Hello world', 'Kept words', 'Other']],
            extras: {
              comments: { A1: 'A note' },
              runs: {
                A1: [{ text: 'Hello ' }, { text: 'there', bold: true }],
                B1: [{ text: 'Kept ' }, { text: 'words', italic: true }],
                C1: [{ text: 'Other', bold: 'yes' }],
                D1: 'not runs'
              }
            }
          }
        ],
        activeWorksheetId: 'sheet-1'
      }
    }
  };
  assert.doesNotThrow(() => validateProject(project));
  const doc = workbookModel.normalizeWorkbook(project.docs.sheets);
  assert.deepEqual(doc.worksheets[0].extras.runs, { B1: [{ text: 'Kept ' }, { text: 'words', italic: true }] });
  assert.deepEqual(doc.worksheets[0].extras.comments, { A1: 'A note' });
  assert.deepEqual(doc.cells[0], ['Hello world', 'Kept words', 'Other']);
  const tooMany = Array.from({ length: 501 }, (_, at) => ({ text: 'x', bold: at % 2 === 0 }));
  assert.equal(richText.cleanRuns(tooMany), null);
});

test('a plain cell and an old Sheets file without runs are unchanged', async () => {
  await inFolder(async folder => {
    const file = path.join(folder, 'plain.xlsx');
    await writeWorkbook(file, sheet => {
      sheet.getCell('A1').value = 'Plain words';
      sheet.getCell('A2').value = 42;
      sheet.getCell('A3').value = { formula: 'A2*2' };
      sheet.getCell('A1').font = { name: 'Arial', bold: true };
    });
    const opened = await openOfficeFile(file);
    assert.deepEqual(opened.cells.map(row => row[0]), ['Plain words', 42, '=A2*2']);
    assert.equal(opened.extras?.runs, undefined);
    const again = path.join(folder, 'plain-again.xlsx');
    await exportOfficeFile({ kind: 'sheets', title: 'Plain', rows: [['Plain words'], ['42'], ['=A2*2']] }, again);
    const reread = new ExcelJS.Workbook();
    await reread.xlsx.readFile(again);
    const sheet = reread.getWorksheet(1);
    assert.equal(sheet.getCell('A1').value, 'Plain words');
    assert.equal(sheet.getCell('A2').value, 42);
    assert.equal(sheet.getCell('A3').formula, 'A2*2');
  });
  const old = { worksheets: [{ id: 'sheet-1', name: 'Sheet1', cells: [['a', 'b']], extras: { comments: { A1: 'Hi' } } }], activeWorksheetId: 'sheet-1' };
  const doc = workbookModel.normalizeWorkbook(old);
  assert.deepEqual(doc.worksheets[0].extras, { comments: { A1: 'Hi' } });
});

test('drawing a cell gives each run its own font, size, bold, italic, underline and colour', () => {
  const runs = [{ text: 'Big ', fontSize: 20, fontFamily: 'Georgia' }, { text: 'plain' }, { text: ' red', color: '#FF0000', bold: true, underline: true, italic: true }];
  assert.deepEqual(richText.pieces(runs, { fontFamily: 'Arial', fontSize: 12, bold: false, color: null }), [
    { text: 'Big ', fontFamily: 'Georgia', fontSize: 20, bold: false, italic: false, underline: false, color: null },
    { text: 'plain', fontFamily: 'Arial', fontSize: 12, bold: false, italic: false, underline: false, color: null },
    { text: ' red', fontFamily: 'Arial', fontSize: 12, bold: true, italic: true, underline: true, color: '#FF0000' }
  ]);
});

test('rows inserted above a cell move its runs with it', () => {
  const extras = require('../src/sheet-extras.js');
  const moved = extras.moveLines({ runs: { B2: [{ text: 'a' }, { text: 'b', bold: true }] } }, { change: 'insert', kind: 'row', at: 0, count: 2 });
  assert.deepEqual(moved.runs, { B4: [{ text: 'a' }, { text: 'b', bold: true }] });
});
