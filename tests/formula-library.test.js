'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const formulaLibrary = require('../src/formula-library');

global.BrightdeskFormulaLibrary = formulaLibrary;
const { calculateCell } = require('../src/formula');

function makeContext(cells, formulaDefinitions, activeWorksheetId = 'sheet-1') {
  return {
    worksheets: [{ id: activeWorksheetId, name: 'Sheet1', cells }],
    activeWorksheetId,
    formulaDefinitions
  };
}

test('normalizes named ranges and reusable functions without accepting invalid definitions', () => {
  const library = formulaLibrary.normalizeDefinitions({
    namedRanges: [
      { name: 'SalesData', reference: 'A1:A3' },
      { name: 'SalesData', reference: 'B1:B3' },
      { name: 'A1', reference: 'C1' },
      { name: 'BadName', reference: 'not-a-range' }
    ],
    modules: [
      { name: 'Finance', functions: [
        { name: 'NetAmount', parameters: ['gross', 'rate'], formula: '=gross*(1-rate)' },
        { name: 'SUM', parameters: ['x'], formula: '=x' },
        { name: 'Broken', parameters: ['x', 'x'], formula: '=x+x' }
      ] }
    ]
  });

  assert.deepEqual(library.namedRanges, [{ name: 'SalesData', reference: 'A1:A3' }]);
  assert.deepEqual(library.modules[0].functions, [
    { name: 'NetAmount', parameters: ['gross', 'rate'], formula: 'gross*(1-rate)' }
  ]);
});

test('expands reusable named functions into the existing offline formula calculator', () => {
  const definitions = formulaLibrary.normalizeDefinitions({
    modules: [{
      name: 'Finance',
      functions: [{ name: 'NetAmount', parameters: ['gross', 'rate'], formula: '=gross*(1-rate)' }]
    }]
  });
  const cells = [['100', '=NetAmount(A1,0.1)']];
  assert.equal(calculateCell(cells, 0, 1, new Set(), makeContext(cells, definitions)), 90);
});

test('expands named ranges inside aggregate functions', () => {
  const definitions = formulaLibrary.normalizeDefinitions({
    namedRanges: [{ name: 'SalesData', reference: 'A1:A3' }]
  });
  const cells = [['10'], ['20'], ['30'], ['=SUM(SalesData)'], ['=AVERAGE(SalesData)']];
  const ctx = makeContext(cells, definitions);
  assert.equal(calculateCell(cells, 3, 0, new Set(), ctx), 60);
  assert.equal(calculateCell(cells, 4, 0, new Set(), ctx), 20);
});

test('expands nested reusable functions and catches circular definitions', () => {
  const definitions = formulaLibrary.normalizeDefinitions({
    modules: [{
      name: 'Finance',
      functions: [
        { name: 'Double', parameters: ['value'], formula: '=value*2' },
        { name: 'Quadruple', parameters: ['value'], formula: '=Double(Double(value))' },
        { name: 'LoopA', parameters: ['value'], formula: '=LoopB(value)' },
        { name: 'LoopB', parameters: ['value'], formula: '=LoopA(value)' }
      ]
    }]
  });
  const cells = [['3', '=Quadruple(A1)', '=LoopA(A1)']];
  const ctx = makeContext(cells, definitions);
  assert.equal(calculateCell(cells, 0, 1, new Set(), ctx), 12);
  assert.equal(calculateCell(cells, 0, 2, new Set(), ctx), '#VALUE!');
});

test('keeps worksheet-scoped named ranges separate', () => {
  const definitions = formulaLibrary.normalizeDefinitions({
    namedRanges: [{ name: 'LocalTotal', reference: 'A1', scopeWorksheetId: 'first' }]
  });
  const worksheets = [
    { id: 'first', name: 'First', cells: [['12'], ['=LocalTotal']] },
    { id: 'second', name: 'Second', cells: [['40'], ['=LocalTotal']] }
  ];
  assert.equal(calculateCell(worksheets[0].cells, 1, 0, new Set(), {
    worksheets, activeWorksheetId: 'first', formulaDefinitions: definitions
  }), 12);
  assert.equal(calculateCell(worksheets[1].cells, 1, 0, new Set(), {
    worksheets, activeWorksheetId: 'second', formulaDefinitions: definitions
  }), '#VALUE!');
});

global.BrightdeskFormulaLibrary = formulaLibrary;
const workbookModel = require('../src/workbook-model');

test('saves and restores named ranges and formula modules with a workbook', () => {
  const definitions = formulaLibrary.normalizeDefinitions({
    namedRanges: [{ name: 'QuarterSales', reference: 'A1:A3' }],
    modules: [{ name: 'Finance', functions: [
      { name: 'AfterFee', parameters: ['amount'], formula: '=amount*0.9' }
    ] }]
  });
  const workbook = workbookModel.normalizeWorkbook({
    cells: [['100']],
    formulaDefinitions: definitions
  });
  const restored = workbookModel.normalizeWorkbook(JSON.parse(JSON.stringify(workbook)));
  assert.deepEqual(restored.formulaDefinitions, definitions);

  const cells = [['100', '=AfterFee(A1)']];
  const ctx = {
    worksheets: [{ id: 'sheet-1', name: 'Sheet1', cells }],
    activeWorksheetId: 'sheet-1',
    formulaDefinitions: restored.formulaDefinitions
  };
  assert.equal(calculateCell(cells, 0, 1, new Set(), ctx), 90);
});
