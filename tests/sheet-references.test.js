const assert = require('node:assert/strict');
const test = require('node:test');
const references = require('../src/sheet-references.js');
const { translateFormulaReferences } = require('../src/sheet-fill.js');
const { changeLines } = require('../src/sheet-structure.js');

test('filling moves free references and keeps fixed ones', () => {
  assert.equal(translateFormulaReferences('=A1*$B$1', 1, 0), '=A2*$B$1');
  assert.equal(translateFormulaReferences('=$A1+A$1', 2, 3), '=$A3+D$1');
  assert.equal(translateFormulaReferences("=SUM('My sheet'!$A$1:B2)", 1, 1), "=SUM('My sheet'!$A$1:C3)");
});

test('filling moves whole columns and rows, and leaves words and function names alone', () => {
  assert.equal(translateFormulaReferences('=SUM(A:A)+SUM($C:$C)', 0, 1), '=SUM(B:B)+SUM($C:$C)');
  assert.equal(translateFormulaReferences('=SUM(1:1)', 1, 0), '=SUM(2:2)');
  assert.equal(translateFormulaReferences('="A1"&LOG10(A1)', 1, 0), '="A1"&LOG10(A2)');
  assert.equal(translateFormulaReferences('=SUM(Costs[A1])+A1', 1, 0), '=SUM(Costs[A1])+A2');
});

test('inserting rows and columns moves fixed references as well, and keeps their signs', () => {
  const workbook = cells => ({
    activeWorksheetId: 'a',
    worksheets: [
      {
        id: 'a',
        name: 'One',
        cells,
        styles: {},
        tables: [],
        autoFilter: { enabled: false, filters: {} }
      }
    ]
  });
  const after = (formula, change) =>
    changeLines(
      workbook([
        ['1', formula],
        ['2', ''],
        ['3', '']
      ]),
      { count: 1, ...change }
    )[0]
      .cells.flat()
      .find(value => value.startsWith('='));
  assert.equal(after('=SUM($A$1:$A$3)', { change: 'insert', kind: 'row', at: 1 }), '=SUM($A$1:$A$4)');
  assert.equal(after('=SUM(A:A)', { change: 'insert', kind: 'row', at: 1 }), '=SUM(A:A)');
  assert.equal(after('=SUM($A:$A)', { change: 'insert', kind: 'column', at: 0 }), '=SUM($B:$B)');
});

test('F4 goes round the four ways to fix a reference', () => {
  const turn = text => references.turnFixed(text, text.length);
  assert.equal(turn('=A1').text, '=$A$1');
  assert.equal(turn('=$A$1').text, '=A$1');
  assert.equal(turn('=A$1').text, '=$A1');
  assert.equal(turn('=$A1').text, '=A1');
  assert.deepEqual(references.turnFixed('=A1+B2', 2), {
    text: '=$A$1+B2',
    caret: 5
  });
  assert.equal(references.turnFixed('=SUM(A1:B2)', 8).text, '=SUM($A$1:$B$2)');
  assert.equal(references.turnFixed('hello', 2), null);
});
