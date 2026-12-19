const assert = require('node:assert/strict');
const test = require('node:test');
const structure = require('../src/sheet-structure.js');

const sheet = (name, cells, more = {}) => ({
  id: name.toLowerCase(),
  name,
  cells,
  styles: {},
  tables: [],
  autoFilter: { enabled: false, filters: {} },
  ...more
});
const book = (...worksheets) => ({
  activeWorksheetId: worksheets[0].id,
  worksheets
});
const change = (workbook, options) => structure.changeLines(workbook, options);

test('a new row moves the rows below it and every formula follows its cells', () => {
  const [first] = change(
    book(
      sheet('Money', [
        ['Name', 'Amount'],
        ['Rent', '900'],
        ['Food', '300'],
        ['Total', '=SUM(B2:B3)+B2']
      ])
    ),
    { change: 'insert', kind: 'row', at: 2, count: 1 }
  );
  assert.deepEqual(first.cells, [
    ['Name', 'Amount'],
    ['Rent', '900'],
    ['', ''],
    ['Food', '300'],
    ['Total', '=SUM(B2:B4)+B2']
  ]);
});

test('a deleted row closes the gap, and a range that held it becomes shorter', () => {
  const [first] = change(book(sheet('Money', [['1'], ['2'], ['3'], ['=SUM(A1:A3)'], ['=A3']])), { change: 'delete', kind: 'row', at: 1, count: 1 });
  assert.deepEqual(first.cells, [['1'], ['3'], ['=SUM(A1:A2)'], ['=A2']]);
});

test('a formula that pointed only at deleted cells says so instead of using another cell', () => {
  const [first] = change(book(sheet('Money', [['1', '2', '=B1+1', '=SUM(B1:B1)']])), { change: 'delete', kind: 'column', at: 1, count: 1 });
  assert.deepEqual(first.cells, [['1', '=#REF!+1', '=SUM(#REF!)']]);
});

test('formulas on other sheets follow, and references to other sheets do not move', () => {
  const other = sheet('My sums', [['=Money!A3', "='My sums'!A3", '=A3']]);
  const result = change(book(sheet('Money', [['1'], ['2'], ['3'], ["='My sums'!A3"]]), other), { change: 'insert', kind: 'row', at: 0, count: 2 });
  assert.deepEqual(result[0].cells.slice(2), [['1'], ['2'], ['3'], ["='My sums'!A3"]]);
  assert.deepEqual(result[1].cells, [['=Money!A5', "='My sums'!A3", '=A3']]);
});

test('words inside quotes and function names are left alone', () => {
  const [first] = change(book(sheet('Money', [['=IF(A2="see A2",LOG10(A2),"")'], ['5']])), { change: 'insert', kind: 'row', at: 0, count: 1 });
  assert.equal(first.cells[1][0], '=IF(A3="see A2",LOG10(A3),"")');
});

test('styles, filters and tables move with their cells', () => {
  const money = sheet(
    'Money',
    [
      ['a', 'b', 'c'],
      ['1', '2', '3']
    ],
    {
      styles: { B1: { bold: true }, C2: { italic: true } },
      autoFilter: { enabled: true, filters: { 0: ['1'], 2: ['3'] } },
      tables: [
        {
          id: 't',
          name: 'Table1',
          range: { top: 0, left: 2, bottom: 1, right: 2 },
          columns: ['c']
        }
      ]
    }
  );
  const [first] = change(book(money), {
    change: 'insert',
    kind: 'column',
    at: 1,
    count: 1
  });
  assert.deepEqual(first.styles, { C1: { bold: true }, D2: { italic: true } });
  assert.deepEqual(first.autoFilter.filters, { 0: ['1'], 3: ['3'] });
  assert.deepEqual(first.tables[0].range, {
    top: 0,
    left: 3,
    bottom: 1,
    right: 3
  });
  const [less] = change(book(money), {
    change: 'delete',
    kind: 'column',
    at: 1,
    count: 1
  });
  assert.deepEqual(less.styles, { B2: { italic: true } });
});

test('a change through the middle of a table is refused with a plain reason, and a new table row is allowed', () => {
  const money = sheet(
    'Money',
    [
      ['a', 'b'],
      ['1', '2'],
      ['3', '4']
    ],
    {
      tables: [
        {
          id: 't',
          name: 'Table1',
          range: { top: 0, left: 0, bottom: 2, right: 1 },
          columns: ['a', 'b']
        }
      ]
    }
  );
  assert.throws(
    () =>
      change(book(money), {
        change: 'insert',
        kind: 'column',
        at: 1,
        count: 1
      }),
    /table/i
  );
  assert.throws(() => change(book(money), { change: 'delete', kind: 'row', at: 0, count: 1 }), /table/i);
  assert.equal(change(book(money), { change: 'insert', kind: 'row', at: 1, count: 1 })[0].tables[0].range.bottom, 3);
});

test('the workbook it was given is not changed, and the cell limit is kept', () => {
  const workbook = book(sheet('Money', [['1'], ['=A1']]));
  const before = structuredClone(workbook);
  change(workbook, { change: 'insert', kind: 'row', at: 0, count: 1 });
  assert.deepEqual(workbook, before);
  assert.throws(
    () =>
      change(book(sheet('Big', [['1', '2']])), {
        change: 'insert',
        kind: 'row',
        at: 0,
        count: 200000
      }),
    /250,000/
  );
});

test('jumping to an edge stops where the filled cells stop', () => {
  const cells = [['1', '2', '', '4'], ['1'], [''], ['9']];
  assert.deepEqual(structure.edgeOfBlock(cells, { row: 0, col: 0 }, 0, 1), {
    row: 0,
    col: 1
  });
  assert.deepEqual(structure.edgeOfBlock(cells, { row: 0, col: 1 }, 0, 1), {
    row: 0,
    col: 3
  });
  assert.deepEqual(structure.edgeOfBlock(cells, { row: 1, col: 0 }, 1, 0), {
    row: 3,
    col: 0
  });
  assert.deepEqual(structure.edgeOfBlock(cells, { row: 3, col: 0 }, -1, 0), {
    row: 1,
    col: 0
  });
  assert.deepEqual(structure.edgeOfBlock([['']], { row: 0, col: 0 }, -1, 0), {
    row: 0,
    col: 0
  });
  assert.deepEqual(structure.lastCell(cells), [3, 3]);
  assert.equal(structure.shiftDown('=A1+B2'), '=A2+B3');
  assert.equal(structure.shiftDown('Rent'), 'Rent');
});
