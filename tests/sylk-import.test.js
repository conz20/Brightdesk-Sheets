'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_SYLK_BYTES, parseSylk, r1c1FormulaToA1 } = require('../src/sylk-import');

test('SYLK imports values, booleans, errors, formulas and supported number formats', () => {
  const source = [
    'ID;P',
    'P;P0',
    'C;Y1;X1;K"Name"',
    'C;X2;K"Alex"',
    'C;Y2;X1;K12.5;E RC[1]*2',
    'C;X2;KTRUE',
    'C;Y3;X1;K#DIV/0!',
    'F;P0;Y2;X1',
    'E'
  ].join('\n');
  const imported = parseSylk(Buffer.from(source));
  assert.deepEqual(imported.cells, [
    ['Name', 'Alex'],
    ['=B2*2', true],
    ['#DIV/0!', '']
  ]);
  assert.deepEqual(imported.styles, { A2: { numberFormat: 'number' } });
  assert.equal(imported.skipped, 0);
});

test('SYLK supports escaped semicolons, quoted strings and legacy single-byte text', () => {
  const source = Buffer.from('ID;P\nC;Y1;X1;K"semi;;colon"\nC;X2;K"caf\u00e9"\nE', 'latin1');
  const imported = parseSylk(source);
  assert.deepEqual(imported.cells, [['semi;colon', 'café']]);
});

test('SYLK converts relative, absolute and range R1C1 references to A1', () => {
  assert.equal(r1c1FormulaToA1('RC[-1]', 1, 2), 'B2');
  assert.equal(r1c1FormulaToA1('R1C1', 1, 2), '$A$1');
  assert.equal(r1c1FormulaToA1('R[-2]C:R[-1]C', 3, 3), 'D2:D3');
  assert.equal(r1c1FormulaToA1('SUM(RC[-1]:RC)', 1, 2), 'SUM(B2:C2)');
  assert.equal(r1c1FormulaToA1('"RC[-1]"&RC[-1]', 1, 2), '"RC[-1]"&B2');
  assert.equal(r1c1FormulaToA1('ROUND(RC,2)', 1, 2), 'ROUND(C2,2)');
  assert.equal(r1c1FormulaToA1('R[-9]C', 1, 1), '#REF!');
});

test('SYLK rejects non-SYLK input and files beyond the import limit', () => {
  assert.throws(() => parseSylk(Buffer.from('not a spreadsheet')), /not a valid SYLK/i);
  assert.throws(() => parseSylk(Buffer.alloc(MAX_SYLK_BYTES + 1)), /50 MB import limit/i);
});

test('SYLK rejects sparse layouts that exceed the Brightdesk cell limit', () => {
  assert.throws(() => parseSylk(Buffer.from('ID;P\nC;Y501;X500;K1\nE')), /250,000-cell limit/i);
});

test('SYLK reports cell records outside the supported grid without crashing', () => {
  const imported = parseSylk(Buffer.from('ID;P\nC;Y0;X1;Kbad\nC;Y1;X1;Kgood\nE'));
  assert.deepEqual(imported.cells, [['good']]);
  assert.equal(imported.skipped, 1);
  assert.match(imported.warnings[0], /^Cells outside the sheet were left out: 1$/);
});
