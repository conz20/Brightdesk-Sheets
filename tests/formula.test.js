const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateCell, arithmetic, columnIndex } = require('../src/formula');

test('column labels convert beyond Z', () => {
  assert.equal(columnIndex('A'), 0);
  assert.equal(columnIndex('Z'), 25);
  assert.equal(columnIndex('AA'), 26);
});

test('arithmetic parser handles precedence and parentheses', () => {
  assert.equal(arithmetic('2 + 3 * 4'), 14);
  assert.equal(arithmetic('(2 + 3) * 4'), 20);
  assert.equal(arithmetic('18 / 3 - 2'), 4);
});

test('grid calculates basic arithmetic and range functions', () => {
  const cells = [['10','20','=A1+B1'], ['5','7','=SUM(A1:B2)'], ['', '', '=AVERAGE(A1:B2)']];
  assert.equal(calculateCell(cells, 0, 2), 30);
  assert.equal(calculateCell(cells, 1, 2), 42);
  assert.equal(calculateCell(cells, 2, 2), 10.5);
});

test('formula cycle is reported instead of recursing forever', () => {
  const cells = [['=B1','=A1']];
  assert.equal(calculateCell(cells, 0, 0), '#VALUE!');
});

test('COUNT and AVERAGE ignore blank cells in ranges', () => {
  const cells = [['10'], [''], ['20'], ['=COUNT(A1:A3)'], ['=AVERAGE(A1:A3)']];
  assert.equal(calculateCell(cells, 3, 0), 2);
  assert.equal(calculateCell(cells, 4, 0), 15);
});


test('resolves direct references to another worksheet', () => {
  const worksheets = [
    { id: 'revenue', name: 'Revenue', cells: [['18']] },
    { id: 'forecast', name: 'Forecast', cells: [['=Revenue!A1*2']] }
  ];
  assert.equal(calculateCell(worksheets[1].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'forecast'
  }), 36);
});

test('resolves quoted worksheet names including apostrophes', () => {
  const worksheets = [
    { id: 'quarter', name: 'Quarter 1', cells: [['12']] },
    { id: 'owners', name: "O'Brien", cells: [['5']] },
    { id: 'summary', name: 'Summary', cells: [["='Quarter 1'!A1+'O''Brien'!A1"]] }
  ];
  assert.equal(calculateCell(worksheets[2].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'summary'
  }), 17);
});

test('supports SUM and AVERAGE over ranges on another worksheet', () => {
  const worksheets = [
    { id: 'data', name: 'Data', cells: [['1', '2'], ['3', '4']] },
    { id: 'summary', name: 'Summary', cells: [['=SUM(Data!A1:B2)'], ["=AVERAGE('Data'!A1:B2)"]] }
  ];
  const context = { worksheets, activeWorksheetId: 'summary' };
  assert.equal(calculateCell(worksheets[1].cells, 0, 0, new Set(), context), 10);
  assert.equal(calculateCell(worksheets[1].cells, 1, 0, new Set(), context), 2.5);
});

test('detects circular references that cross worksheet boundaries', () => {
  const worksheets = [
    { id: 'first', name: 'First', cells: [['=Second!A1+1']] },
    { id: 'second', name: 'Second', cells: [['=First!A1+1']] }
  ];
  assert.equal(calculateCell(worksheets[0].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'first'
  }), '#VALUE!');
});

test('returns a formula error for references to unknown worksheets', () => {
  const worksheets = [
    { id: 'summary', name: 'Summary', cells: [['=Missing!A1']] }
  ];
  assert.equal(calculateCell(worksheets[0].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'summary'
  }), '#VALUE!');
});


test('rejects formula ranges larger than the bounded evaluation limit', () => {
  const worksheets = [
    { id: 'data', name: 'Data', cells: [['1']] },
    { id: 'summary', name: 'Summary', cells: [['=SUM(Data!A1:XFD1048576)']] }
  ];
  assert.equal(calculateCell(worksheets[1].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'summary'
  }), '#VALUE!');
});

test('arithmetic and worksheet formulas preserve decimals without a leading zero', () => {
  assert.equal(arithmetic('.5 + .25'), 0.75);
  assert.equal(arithmetic('1. + .5'), 1.5);
  assert.equal(calculateCell([['=.5+1']], 0, 0), 1.5);
});

test('formulas keep hexadecimal and binary-looking cell values as text', () => {
  const cells = [['0xFF', '0b101', '12', '=A1+1', '=SUM(A1:C1)', '=COUNT(A1:C1)', '=COUNTA(A1:C1)']];

  assert.equal(calculateCell(cells, 0, 3), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 4), 12);
  assert.equal(calculateCell(cells, 0, 5), 1);
  assert.equal(calculateCell(cells, 0, 6), 3);
});

test('single-cell aggregate references propagate formula errors like one-cell ranges', () => {
  const cells = [['=Missing!A1', '=SUM(A1)', '=SUM(A1:A1)']];

  assert.equal(calculateCell(cells, 0, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 2), '#VALUE!');
});

test('division by zero returns Excel-compatible #DIV/0!', () => {
  assert.equal(calculateCell([['=1/0']], 0, 0), '#DIV/0!');
  assert.equal(calculateCell([['=0/0']], 0, 0), '#DIV/0!');
});

test('COUNT ignores formula errors in referenced ranges while COUNTA counts them', () => {
  const cells = [
    ['=1/0'],
    ['=COUNT(A1:A1)'],
    ['=COUNTA(A1:A1)'],
    ['=SUM(A1:A1)']
  ];

  assert.equal(calculateCell(cells, 0, 0), '#DIV/0!');
  assert.equal(calculateCell(cells, 1, 0), 0);
  assert.equal(calculateCell(cells, 2, 0), 1);
  assert.equal(calculateCell(cells, 3, 0), '#DIV/0!');
});

test('blank cells coerce to zero when used in arithmetic references', () => {
  const cells = [['', '=A1+1', '=1+A1', '=A1*2']];

  assert.equal(calculateCell(cells, 0, 1), 1);
  assert.equal(calculateCell(cells, 0, 2), 1);
  assert.equal(calculateCell(cells, 0, 3), 0);
});

test('blank cells on another worksheet coerce to zero in cross-sheet arithmetic', () => {
  const worksheets = [
    { id: 'inputs', name: 'Inputs', cells: [['']] },
    { id: 'summary', name: 'Summary', cells: [['=Inputs!A1+1']] }
  ];

  assert.equal(calculateCell(worksheets[1].cells, 0, 0, new Set(), {
    worksheets,
    activeWorksheetId: 'summary'
  }), 1);
});

test('cross-sheet numeric text coerces in arithmetic but remains text in range aggregates', () => {
  const worksheets = [
    { id: 'inputs', name: 'Inputs', cells: [["'3"]] },
    {
      id: 'summary',
      name: 'Summary',
      cells: [[
        '=Inputs!A1+1',
        '=SUM(Inputs!A1:A1)',
        '=COUNT(Inputs!A1:A1)',
        '=COUNTA(Inputs!A1:A1)'
      ]]
    }
  ];

  const context = { worksheets, activeWorksheetId: 'summary' };
  assert.equal(calculateCell(worksheets[1].cells, 0, 0, new Set(), context), 4);
  assert.equal(calculateCell(worksheets[1].cells, 0, 1, new Set(), context), 0);
  assert.equal(calculateCell(worksheets[1].cells, 0, 2, new Set(), context), 0);
  assert.equal(calculateCell(worksheets[1].cells, 0, 3, new Set(), context), 1);
});

test('numeric text cells coerce in arithmetic but remain text inside aggregate ranges', () => {
  const cells = [["'3", '=A1+1', '=SUM(A1:A1)', '=COUNT(A1:A1)', '=COUNTA(A1:A1)']];

  assert.equal(calculateCell(cells, 0, 1), 4);
  assert.equal(calculateCell(cells, 0, 2), 0);
  assert.equal(calculateCell(cells, 0, 3), 0);
  assert.equal(calculateCell(cells, 0, 4), 1);
});

test('aggregate functions coerce direct numeric text arguments but preserve reference rules', () => {
  const cells = [[
    '=SUM("3")',
    '=AVERAGE("3")',
    '=COUNT("3")',
    '=COUNT("text")',
    '=COUNTA("")',
    '=SUM("text")'
  ]];

  assert.equal(calculateCell(cells, 0, 0), 3);
  assert.equal(calculateCell(cells, 0, 1), 3);
  assert.equal(calculateCell(cells, 0, 2), 1);
  assert.equal(calculateCell(cells, 0, 3), 0);
  assert.equal(calculateCell(cells, 0, 4), 1);
  assert.equal(calculateCell(cells, 0, 5), '#VALUE!');
});

test('coerces common Excel numeric text formats without coercing referenced range text', () => {
  const cells = [[
    "'1,200",
    '=A1+1',
    '=SUM("1,200")',
    '=AVERAGE("50%")',
    '=SUM("$5")',
    '=SUM("1 1/2")',
    '=SUM("($5)")',
    '=COUNT("1,200")',
    '=SUM(A1:A1)',
    '=COUNT(A1:A1)',
    '=COUNTA(A1:A1)'
  ]];

  assert.equal(calculateCell(cells, 0, 1), 1201);
  assert.equal(calculateCell(cells, 0, 2), 1200);
  assert.equal(calculateCell(cells, 0, 3), 0.5);
  assert.equal(calculateCell(cells, 0, 4), 5);
  assert.equal(calculateCell(cells, 0, 5), 1.5);
  assert.equal(calculateCell(cells, 0, 6), -5);
  assert.equal(calculateCell(cells, 0, 7), 1);
  assert.equal(calculateCell(cells, 0, 8), 0);
  assert.equal(calculateCell(cells, 0, 9), 0);
  assert.equal(calculateCell(cells, 0, 10), 1);
});

test('rejects malformed grouped, currency-percent and zero-denominator numeric text', () => {
  const cells = [
    ["'1,20", '=A1+1'],
    ["'$5%", '=A2+1'],
    ["'1 1/0", '=A3+1'],
    ['00123', '=A4+1'],
    ['=SUM("1,20")', '=SUM("$5%")', '=SUM("1 1/0")']
  ];

  assert.equal(calculateCell(cells, 0, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 1, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 2, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 3, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 4, 0), '#VALUE!');
  assert.equal(calculateCell(cells, 4, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 4, 2), '#VALUE!');
});

test('numeric cell values remain available to direct references and aggregate formulas', () => {
  const cells = [['10', '1.5', '', '=A1+B1', '=SUM(A1:B1)', '=COUNT(A1:B1)']];

  assert.equal(calculateCell(cells, 0, 3), 11.5);
  assert.equal(calculateCell(cells, 0, 4), 11.5);
  assert.equal(calculateCell(cells, 0, 5), 2);
});

test('supports scientific notation constants without confusing exponent digits for cell references', () => {
  const cells = [['=1e3 + 2.5e-1', '3', '=A1+1e2']];

  assert.equal(calculateCell(cells, 0, 0), 1000.25);
  assert.equal(calculateCell(cells, 0, 2), 1100.25);
});

test('formula calculations preserve zero-padded and high-precision identifiers as text', () => {
  const cells = [[
    '00123',
    '-00456',
    '12345678901234567',
    '10',
    '=A1+1',
    '=SUM(A1:C1)',
    '=COUNT(A1:C1)',
    '=COUNTA(A1:C1)',
    '=SUM(D1:D1)'
  ]];

  assert.equal(calculateCell(cells, 0, 0), '00123');
  assert.equal(calculateCell(cells, 0, 1), '-00456');
  assert.equal(calculateCell(cells, 0, 2), '12345678901234567');
  assert.equal(calculateCell(cells, 0, 4), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 5), 0);
  assert.equal(calculateCell(cells, 0, 6), 0);
  assert.equal(calculateCell(cells, 0, 7), 3);
  assert.equal(calculateCell(cells, 0, 8), 10);
});

test('formula references do not turn non-zero underflow values into zero', () => {
  const cells = [['1e-999', '0e-999', '=A1+1', '=B1+1', '=SUM(A1:B1)', '=COUNT(A1:B1)', '=COUNTA(A1:B1)']];

  assert.equal(calculateCell(cells, 0, 0), '1e-999');
  assert.equal(calculateCell(cells, 0, 1), 0);
  assert.equal(calculateCell(cells, 0, 2), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 3), 1);
  assert.equal(calculateCell(cells, 0, 4), 0);
  assert.equal(calculateCell(cells, 0, 5), 1);
  assert.equal(calculateCell(cells, 0, 6), 2);
});

test('aggregate functions accept numeric and scientific-notation constants', () => {
  const cells = [['=SUM(1e3, 2.5e-1)', '=AVERAGE(1, 3)', '=COUNT(1, 2.5e-1)']];

  assert.equal(calculateCell(cells, 0, 0), 1000.25);
  assert.equal(calculateCell(cells, 0, 1), 2);
  assert.equal(calculateCell(cells, 0, 2), 2);
});


test('arithmetic rejects underflowing and over-precision numeric literals', () => {
  assert.throws(() => arithmetic('1e-999'), /Invalid number/);
  assert.throws(() => arithmetic('12345678901234567'), /Invalid number/);
  assert.equal(arithmetic('0e-999'), 0);
});

test('formula arithmetic does not silently round or underflow numeric literals', () => {
  const cells = [['=1e-999', '=12345678901234567', '=0e-999', '=00123']];

  assert.equal(calculateCell(cells, 0, 0), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 1), '#VALUE!');
  assert.equal(calculateCell(cells, 0, 2), 0);
  assert.equal(calculateCell(cells, 0, 3), 123);
});


test('formula results preserve useful decimal precision beyond eight places', () => {
  const cells = [[
    '0.123456789',
    '1e-12',
    '=A1+0',
    '=B1+0',
    '=SUM(A1:A1)',
    '=AVERAGE(B1:B1)'
  ]];

  assert.equal(calculateCell(cells, 0, 2), 0.123456789);
  assert.equal(calculateCell(cells, 0, 3), 1e-12);
  assert.equal(calculateCell(cells, 0, 4), 0.123456789);
  assert.equal(calculateCell(cells, 0, 5), 1e-12);
});
