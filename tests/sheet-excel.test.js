const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');
const excel = require('../src/sheet-excel.js');

const box = (top, left, bottom, right) => ({ top, left, bottom, right });

async function thereAndBack(worksheets, look) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-excel-'));
  const file = path.join(folder, 'work.xlsx');
  try {
    await exportOfficeFile(
      {
        kind: 'sheets',
        title: 'Work',
        rows: worksheets[0].cells,
        worksheets,
        activeWorksheetId: worksheets[0].id
      },
      file
    );
    await look?.(file);
    return (await openOfficeFile(file)).worksheets;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
const sheet = (cells, extras, more = {}) => ({
  id: 'one',
  name: 'One',
  cells,
  styles: {},
  tables: [],
  autoFilter: { enabled: false, filters: {} },
  ...(extras ? { extras } : {}),
  ...more
});

test('newer functions get the marks Excel needs, and lose them again', () => {
  assert.equal(excel.toExcelFormula('XLOOKUP(1,A1:A3,B1:B3)'), '_xlfn.XLOOKUP(1,A1:A3,B1:B3)');
  assert.equal(excel.toExcelFormula('SORT(FILTER(A1:A3,A1:A3>1))&"SORT("'), '_xlfn._xlws.SORT(_xlfn._xlws.FILTER(A1:A3,A1:A3>1))&"SORT("');
  assert.equal(excel.toExcelFormula('SUM(A1:A3)+IF(A1>1,2,3)'), 'SUM(A1:A3)+IF(A1>1,2,3)');
  assert.equal(excel.toExcelFormula('LET(x,5,LAMBDA(y,x+y)(2))'), '_xlfn.LET(_xlpm.x,5,_xlfn.LAMBDA(_xlpm.y,_xlpm.x+_xlpm.y)(2))');
  for (const formula of ['XLOOKUP(1,A1:A3,B1:B3)', 'SORT(UNIQUE(A1:A3))', 'LET(x,5,x*2)', 'SUM(A1:A2)'])
    assert.equal(excel.fromExcelFormula(excel.toExcelFormula(formula)), formula);
});

test('formulas are saved with their answers, so other programs can show them at once', async () => {
  const cells = [
    ['2', '=A1*3', '=1/0', '="a"&"b"', '=SORT(A1:A3,,-1)'],
    ['5', '', '', '', ''],
    ['3', '', '', '', '']
  ];
  const [back] = await thereAndBack([sheet(cells)], async file => {
    const ExcelJS = require('exceljs');
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(file);
    const page = book.worksheets[0];
    assert.equal(page.getCell('B1').result, 6);
    assert.deepEqual(page.getCell('C1').result, { error: '#DIV/0!' });
    assert.equal(page.getCell('D1').result, 'ab');
    assert.equal(page.getCell('E1').value.ref, 'E1:E3');
    assert.equal(page.getCell('E2').value, 3);
  });
  assert.equal(back.cells[0][4], '=SORT(A1:A3,,-1)');
  assert.equal(back.cells[1][4] || '', '', 'cells that a formula fills are left free for it');
});

test('merged cells, frozen lines, rules, lists, comments and protection survive an Excel file', async () => {
  const extras = {
    frozen: { rows: 1, columns: 2 },
    merges: [box(5, 0, 6, 1)],
    rules: [
      {
        range: box(1, 1, 4, 1),
        type: 'greater',
        value: '10',
        fill: '#FADFDC',
        color: '#8A3434'
      },
      {
        range: box(1, 1, 4, 1),
        type: 'between',
        value: '1',
        value2: '5',
        fill: '#DDF1E4',
        color: '#1E6847'
      },
      {
        range: box(1, 0, 4, 0),
        type: 'contains',
        value: 'en',
        fill: '#FFF4CE',
        color: '#6B4E00'
      },
      {
        range: box(1, 0, 4, 0),
        type: 'equal',
        value: 'Pen',
        fill: '#FFF4CE',
        color: '#6B4E00'
      },
      {
        range: box(1, 0, 4, 0),
        type: 'duplicate',
        fill: '#DCE9FA',
        color: '#24437A'
      },
      {
        range: box(1, 1, 4, 1),
        type: 'top',
        value: '2',
        fill: '#DCE9FA',
        color: '#24437A'
      },
      { range: box(1, 1, 4, 1), type: 'scale', fill: '#12703F' }
    ],
    lists: [
      { range: box(1, 2, 4, 2), choices: ['Yes', 'No'] },
      { range: box(1, 3, 2, 3), source: '=$A$2:$A$4' }
    ],
    comments: { B2: 'Check this' },
    locked: true
  };
  const [back] = await thereAndBack([
    sheet(
      [
        ['Item', 'Cost', 'Ok', 'Like'],
        ['Pen', '12', 'Yes', ''],
        ['Bag', '3', '', ''],
        ['Pen', '4', '', ''],
        ['Tent', '40', '', ''],
        ['Wide', '', '', ''],
        ['', '', '', '']
      ],
      extras
    )
  ]);
  assert.deepEqual(back.extras, extras);
  assert.equal(back.cells[5][0], 'Wide');
  assert.equal(back.cells[5][1], '', 'a merged cell is not repeated');
});

test('a sheet without extras comes back without any', async () => {
  const [back] = await thereAndBack([
    sheet([
      ['a', '1'],
      ['b', '2']
    ])
  ]);
  assert.equal(back.extras, undefined);
});

test('every kind of chart is a real Excel chart and comes back', async () => {
  const types = ['column', 'stacked', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter'];
  const cells = [
    ['Month', 'Pens & ink', 'Books'],
    ['Jan', '5', '2'],
    ['Feb', '7', '4'],
    ['Mar', '6', '9']
  ];
  const charts = types.map((type, index) => ({
    id: `chart-${index + 1}`,
    type,
    title: index ? `Sales <${type}>` : '',
    range: box(0, 0, 3, type === 'pie' || type === 'doughnut' ? 1 : 2),
    place: { x: 40 + 84 * 5, y: 22 + 22 * index, width: 460, height: 280 }
  }));
  const second = {
    ...sheet(
      [
        ['x', 'y'],
        ['a', '1'],
        ['b', '2']
      ],
      {
        charts: [{ ...charts[0], range: box(0, 0, 2, 1) }],
        comments: { A1: 'Hi' }
      }
    ),
    id: 'two',
    name: "Jo's sheet"
  };
  const back = await thereAndBack([sheet(cells, { charts }), second], async file => {
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    assert.equal(Object.keys(zip.files).filter(name => /^xl\/charts\/chart\d+\.xml$/.test(name)).length, 9);
    const page = await zip.file('xl/worksheets/sheet2.xml').async('string');
    assert.ok(page.indexOf('<drawing ') < page.indexOf('<legacyDrawing '), 'Excel needs this order');
  });
  assert.deepEqual(back[0].extras.charts, charts);
  assert.deepEqual(back[1].extras.charts, second.extras.charts);
});
