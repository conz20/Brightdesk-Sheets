const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateCell } = require('../src/formula');
const {
  createEmptyGrid,
  normalizeWorkbook,
  syncActiveWorksheet,
  activateWorksheet,
  addWorksheet,
  renameWorksheet,
  deleteWorksheet,
  moveWorksheet
} = require('../src/workbook-model');

test('migrates a legacy single-sheet workbook without losing cell values or title', () => {
  const legacy = { title: 'Forecast', cells: [['Revenue', '42'], ['=SUM(B1:B1)', '']] };
  const workbook = normalizeWorkbook(legacy);
  assert.equal(workbook.title, 'Forecast');
  assert.equal(workbook.worksheets.length, 1);
  assert.equal(workbook.worksheets[0].name, 'Sheet1');
  assert.deepEqual(workbook.cells, legacy.cells);
  assert.equal(workbook.activeWorksheetId, workbook.worksheets[0].id);
});

test('keeps saved worksheets and restores the saved active worksheet', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'expenses',
    worksheets: [
      { id: 'sales', name: 'Sales', cells: [['100']] },
      { id: 'expenses', name: 'Expenses', cells: [['25']] }
    ]
  });
  assert.equal(workbook.activeWorksheetId, 'expenses');
  assert.deepEqual(workbook.cells, [['25']]);
});

test('switching sheets saves the previous sheet and loads the selected sheet', () => {
  const workbook = normalizeWorkbook({ cells: [['first']] });
  workbook.cells[0][0] = 'changed';
  addWorksheet(workbook, 'Summary');
  workbook.cells[0][0] = 'total';
  activateWorksheet(workbook, 'sheet-1');
  assert.deepEqual(workbook.cells, [['changed']]);
  assert.equal(workbook.worksheets[1].cells[0][0], 'total');
});

test('adds uniquely named independent worksheets with a starter grid', () => {
  const workbook = normalizeWorkbook({ cells: [['keep']] });
  addWorksheet(workbook, 'Sheet1');
  assert.equal(workbook.worksheets.length, 2);
  assert.equal(workbook.worksheets[1].name, 'Sheet1 (2)');
  assert.notDeepEqual(workbook.cells, workbook.worksheets[0].cells);
  assert.deepEqual(workbook.cells, createEmptyGrid());
});

test('renames worksheets and rejects invalid or duplicate names', () => {
  const workbook = normalizeWorkbook({ cells: [['x']] });
  addWorksheet(workbook, 'Costs');
  assert.throws(() => renameWorksheet(workbook, 'sheet-1', 'costs'), /already exists/i);
  for (const invalid of ['bad/name', 'bad\\\\name', 'bad:name', 'bad?name', 'bad*name', 'bad[name', 'bad]name']) {
    assert.throws(() => renameWorksheet(workbook, 'sheet-1', invalid), /cannot contain/i);
  }
  assert.throws(() => renameWorksheet(workbook, 'sheet-1', 'x'.repeat(32)), /31 characters/i);
  renameWorksheet(workbook, 'sheet-1', 'Overview');
  assert.equal(workbook.worksheets[0].name, 'Overview');
});

test('deletes a worksheet without deleting the final remaining sheet', () => {
  const workbook = normalizeWorkbook({ cells: [['one']] });
  addWorksheet(workbook, 'Second');
  workbook.cells[0][0] = 'two';
  deleteWorksheet(workbook, 'sheet-2');
  assert.equal(workbook.worksheets.length, 1);
  assert.equal(workbook.activeWorksheetId, 'sheet-1');
  assert.deepEqual(workbook.cells, [['one']]);
  assert.throws(() => deleteWorksheet(workbook, 'sheet-1'), /at least one worksheet/i);
});

test('reorders worksheets without changing the active worksheet or their data', () => {
  const workbook = normalizeWorkbook({ cells: [['a']] });
  addWorksheet(workbook, 'Second');
  workbook.cells[0][0] = 'b';
  addWorksheet(workbook, 'Third');
  moveWorksheet(workbook, 'sheet-3', 0);
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Third', 'Sheet1', 'Second']);
  assert.equal(workbook.activeWorksheetId, 'sheet-3');
  assert.deepEqual(workbook.cells, createEmptyGrid());
});

test('synchronises the active sheet before the workbook is persisted', () => {
  const workbook = normalizeWorkbook({ cells: [['original']] });
  workbook.cells[0][0] = 'updated';
  syncActiveWorksheet(workbook);
  const restored = normalizeWorkbook(JSON.parse(JSON.stringify(workbook)));
  assert.deepEqual(restored.cells, [['updated']]);
  assert.deepEqual(restored.worksheets[0].cells, [['updated']]);
});

test('preserves cell formatting independently for each worksheet when switching and saving', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'sales',
    worksheets: [
      { id: 'sales', name: 'Sales', cells: [['100']], styles: { A1: { bold: true, numberFormat: 'currency', fontFamily: 'Aptos Mono' } } },
      { id: 'costs', name: 'Costs', cells: [['25']], styles: { A1: { italic: true, fill: '#EDF7F1', fontFamily: 'Aptos Display' } } }
    ]
  });

  assert.deepEqual(workbook.styles, { A1: { bold: true, numberFormat: 'currency', fontFamily: 'Aptos Mono' } });
  activateWorksheet(workbook, 'costs');
  assert.deepEqual(workbook.styles, { A1: { italic: true, fill: '#EDF7F1', fontFamily: 'Aptos Display' } });
  workbook.styles.A1.underline = true;
  syncActiveWorksheet(workbook);

  const restored = normalizeWorkbook(JSON.parse(JSON.stringify(workbook)));
  assert.deepEqual(restored.worksheets[0].styles, { A1: { bold: true, numberFormat: 'currency', fontFamily: 'Aptos Mono' } });
  assert.deepEqual(restored.worksheets[1].styles, { A1: { italic: true, fill: '#EDF7F1', fontFamily: 'Aptos Display', underline: true } });
  assert.deepEqual(restored.styles, restored.worksheets[1].styles);
});

test('new worksheets start with no formatting and keep existing worksheet styles', () => {
  const workbook = normalizeWorkbook({
    cells: [['keep']],
    styles: { A1: { bold: true } }
  });
  addWorksheet(workbook, 'Summary');
  assert.deepEqual(workbook.worksheets[0].styles, { A1: { bold: true } });
  assert.deepEqual(workbook.styles, {});
  assert.deepEqual(workbook.worksheets[1].styles, {});
});

test('deleting the active worksheet restores the remaining worksheet formatting', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'second',
    worksheets: [
      { id: 'first', name: 'First', cells: [['one']], styles: { A1: { bold: true } } },
      { id: 'second', name: 'Second', cells: [['two']], styles: { A1: { italic: true } } }
    ]
  });
  deleteWorksheet(workbook, 'second');
  assert.deepEqual(workbook.styles, { A1: { bold: true } });
});
  
test('applies legacy top-level formatting to the selected active worksheet', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'costs',
    styles: { B1: { numberFormat: 'currency' } },
    worksheets: [
      { id: 'sales', name: 'Sales', cells: [['100']] },
      { id: 'costs', name: 'Costs', cells: [['25', '10']] }
    ]
  });
  assert.deepEqual(workbook.styles, { B1: { numberFormat: 'currency' } });
  assert.deepEqual(workbook.worksheets[0].styles, {});
  assert.deepEqual(workbook.worksheets[1].styles, { B1: { numberFormat: 'currency' } });
});


test('preserves AutoFilter settings independently for each worksheet', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'sales',
    worksheets: [
      { id: 'sales', name: 'Sales', cells: [['Region'], ['East'], ['West']], autoFilter: { enabled: true, filters: { '0': ['East'] } } },
      { id: 'costs', name: 'Costs', cells: [['Status'], ['Open'], ['Closed']], autoFilter: { enabled: false, filters: {} } }
    ]
  });
  assert.deepEqual(workbook.autoFilter, { enabled: true, filters: { '0': ['East'] } });
  activateWorksheet(workbook, 'costs');
  assert.deepEqual(workbook.autoFilter, { enabled: false, filters: {} });
  workbook.autoFilter = { enabled: true, filters: { '0': ['Open'] } };
  syncActiveWorksheet(workbook);
  const restored = normalizeWorkbook(JSON.parse(JSON.stringify(workbook)));
  assert.deepEqual(restored.worksheets[0].autoFilter, { enabled: true, filters: { '0': ['East'] } });
  assert.deepEqual(restored.worksheets[1].autoFilter, { enabled: true, filters: { '0': ['Open'] } });
});

test('creates new worksheets with filtering disabled and does not inherit the previous sheet filters', () => {
  const workbook = normalizeWorkbook({
    cells: [['Region'], ['East']],
    autoFilter: { enabled: true, filters: { '0': ['East'] } }
  });
  addWorksheet(workbook, 'Summary');
  assert.deepEqual(workbook.autoFilter, { enabled: false, filters: {} });
  assert.deepEqual(workbook.worksheets[0].autoFilter, { enabled: true, filters: { '0': ['East'] } });
  assert.deepEqual(workbook.worksheets[1].autoFilter, { enabled: false, filters: {} });
});

test('deleting the active worksheet restores the remaining worksheet filter state', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'second',
    worksheets: [
      { id: 'first', name: 'First', cells: [['Status'], ['Open']], autoFilter: { enabled: true, filters: { '0': ['Open'] } } },
      { id: 'second', name: 'Second', cells: [['Status'], ['Closed']], autoFilter: { enabled: true, filters: { '0': ['Closed'] } } }
    ]
  });
  deleteWorksheet(workbook, 'second');
  assert.deepEqual(workbook.autoFilter, { enabled: true, filters: { '0': ['Open'] } });
});

test('sanitizes invalid AutoFilter keys and values when recovering workbook data', () => {
  const workbook = normalizeWorkbook({
    cells: [['Region'], ['East']],
    autoFilter: {
      enabled: true,
      filters: { '0': ['East', 'East', 3, ''], '-1': ['invalid'], '20000': ['outside'] }
    }
  });
  assert.deepEqual(workbook.autoFilter, { enabled: true, filters: { '0': ['East', ''] } });
});

test('preserves table definitions independently for each worksheet', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'sales',
    worksheets: [
      { id: 'sales', name: 'Sales', cells: [['Product', 'Amount'], ['Pens', '10']], tables: [
        { id: 'table-1', name: 'SalesTable', range: { top: 0, left: 0, bottom: 1, right: 1 }, columns: ['Product', 'Amount'], headerRow: true, totalsRow: false, style: 'brightdesk-green' }
      ] },
      { id: 'costs', name: 'Costs', cells: [['Item', 'Cost'], ['Paper', '5']], tables: [] }
    ]
  });
  assert.equal(workbook.tables[0].name, 'SalesTable');
  activateWorksheet(workbook, 'costs');
  assert.deepEqual(workbook.tables, []);
  workbook.tables.push({ id: 'table-2', name: 'CostsTable', range: { top: 0, left: 0, bottom: 1, right: 1 }, columns: ['Item', 'Cost'], headerRow: true, totalsRow: false, style: 'brightdesk-green' });
  syncActiveWorksheet(workbook);
  const restored = normalizeWorkbook(JSON.parse(JSON.stringify(workbook)));
  assert.equal(restored.worksheets[0].tables[0].name, 'SalesTable');
  assert.equal(restored.worksheets[1].tables[0].name, 'CostsTable');
});

test('new worksheets start without inheriting tables from the previous worksheet', () => {
  const workbook = normalizeWorkbook({
    cells: [['Name'], ['Value']],
    tables: [{ id: 'table-1', name: 'OldTable', range: { top: 0, left: 0, bottom: 1, right: 0 }, columns: ['Name'], style: 'brightdesk-green' }]
  });
  addWorksheet(workbook, 'Summary');
  assert.deepEqual(workbook.tables, []);
  assert.equal(workbook.worksheets[0].tables[0].name, 'OldTable');
  assert.deepEqual(workbook.worksheets[1].tables, []);
});

test('deleting the active worksheet restores the remaining worksheet tables', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'second',
    worksheets: [
      { id: 'first', name: 'First', cells: [['A'], ['1']], tables: [
        { id: 'table-1', name: 'FirstTable', range: { top: 0, left: 0, bottom: 1, right: 0 }, columns: ['A'], style: 'brightdesk-green' }
      ] },
      { id: 'second', name: 'Second', cells: [['B'], ['2']], tables: [
        { id: 'table-2', name: 'SecondTable', range: { top: 0, left: 0, bottom: 1, right: 0 }, columns: ['B'], style: 'brightdesk-green' }
      ] }
    ]
  });
  deleteWorksheet(workbook, 'second');
  assert.equal(workbook.tables[0].name, 'FirstTable');
});

test('rejects adding a worksheet once the workbook reaches 256 worksheets', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'sheet-256',
    worksheets: Array.from({ length: 256 }, (_, index) => ({
      id: `sheet-${index + 1}`,
      name: `Sheet${index + 1}`,
      cells: [['value']]
    }))
  });

  assert.throws(() => addWorksheet(workbook), /256 worksheet/i);
  assert.equal(workbook.worksheets.length, 256);
  assert.equal(workbook.activeWorksheetId, 'sheet-256');
});


test('rejects imported workbooks containing more than 256 worksheets without truncating them', () => {
  const worksheets = Array.from({ length: 257 }, (_, index) => ({
    id: `sheet-${index + 1}`,
    name: `Sheet${index + 1}`,
    cells: [[`value-${index + 1}`]]
  }));

  assert.throws(() => normalizeWorkbook({ worksheets }), /cannot contain more than 256 worksheets/i);
  assert.equal(worksheets.length, 257);
  assert.equal(worksheets[256].cells[0][0], 'value-257');
});


test('renaming a worksheet updates cross-sheet cell and range formula references', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'revenue', name: 'Revenue', cells: [['10', '20']] },
      { id: 'summary', name: 'Summary', cells: [[
        '=Revenue!A1+Revenue!B1',
        '=SUM(Revenue!A1:B1)',
        "='Revenue'!A1"
      ]] }
    ]
  });

  renameWorksheet(workbook, 'revenue', 'Q4 Revenue');

  assert.equal(workbook.worksheets[1].cells[0][0], "='Q4 Revenue'!A1+'Q4 Revenue'!B1");
  assert.equal(workbook.worksheets[1].cells[0][1], "=SUM('Q4 Revenue'!A1:B1)");
  assert.equal(workbook.worksheets[1].cells[0][2], "='Q4 Revenue'!A1");
  assert.equal(workbook.cells[0][0], "='Q4 Revenue'!A1+'Q4 Revenue'!B1");
});

test('renaming a worksheet quotes new names and escapes apostrophes in formula references', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'source', name: 'Source', cells: [['5']] },
      { id: 'summary', name: 'Summary', cells: [[
        '=Source!A1',
        "='Source'!A1"
      ]] }
    ]
  });

  renameWorksheet(workbook, 'source', "O'Brien Data");

  assert.equal(workbook.worksheets[1].cells[0][0], "='O''Brien Data'!A1");
  assert.equal(workbook.worksheets[1].cells[0][1], "='O''Brien Data'!A1");
});


test('formulas still calculate after a referenced worksheet is renamed', () => {
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'revenue', name: 'Revenue', cells: [['10', '20']] },
      { id: 'summary', name: 'Summary', cells: [[
        '=Revenue!A1+Revenue!B1',
        '=SUM(Revenue!A1:B1)',
        "='Revenue'!A1"
      ]] }
    ]
  });

  renameWorksheet(workbook, 'revenue', 'Q4 Revenue');

  const context = {
    worksheets: workbook.worksheets,
    activeWorksheetId: 'summary'
  };
  assert.equal(calculateCell(workbook.cells, 0, 0, new Set(), context), 30);
  assert.equal(calculateCell(workbook.cells, 0, 1, new Set(), context), 30);
  assert.equal(calculateCell(workbook.cells, 0, 2, new Set(), context), 10);
});


test('preserves advanced font settings when switching between worksheets', () => {
  const firstFont = {
    fontFamily: 'IBM Plex Sans',
    fontSizePt: 16,
    fontWeight: 650,
    fontStyle: 'italic',
    fontAxes: { wdth: 92, opsz: 16 }
  };
  const secondFont = {
    fontFamily: 'Roboto',
    fontSizePt: 12,
    fontWeight: 400,
    fontStyle: 'normal',
    fontAxes: { wdth: 100 }
  };
  const workbook = normalizeWorkbook({
    activeWorksheetId: 'first',
    worksheets: [
      { id: 'first', name: 'First', cells: [['Title']], styles: { A1: firstFont } },
      { id: 'second', name: 'Second', cells: [['Value']], styles: { A1: secondFont } }
    ]
  });

  assert.deepEqual(workbook.styles.A1, firstFont);
  activateWorksheet(workbook, 'second');
  assert.deepEqual(workbook.styles.A1, secondFont);
  activateWorksheet(workbook, 'first');
  assert.deepEqual(workbook.styles.A1, firstFont);
  assert.deepEqual(workbook.worksheets[0].styles.A1, firstFont);
  assert.deepEqual(workbook.worksheets[1].styles.A1, secondFont);
});

test('workbook model drops unapproved font axes while cloning saved cell styles', () => {
  const workbook = normalizeWorkbook({
    cells: [['Value']],
    styles: {
      A1: {
        fontFamily: 'Inter',
        fontSizePt: 13,
        fontWeight: 500,
        fontStyle: 'normal',
        fontAxes: { wght: 500, opsz: 14, evil: 9, wdth: 1001 }
      }
    }
  });

  assert.deepEqual(workbook.styles.A1, {
    fontFamily: 'Inter',
    fontSizePt: 13,
    fontWeight: 500,
    fontStyle: 'normal',
    fontAxes: { opsz: 14 }
  });
});
