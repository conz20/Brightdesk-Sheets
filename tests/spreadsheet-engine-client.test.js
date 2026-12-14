'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const client = require('../src/spreadsheet-engine-client');

test('builds a versioned request from every worksheet and preserves raw cell input', () => {
  const document = {
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'data', name: 'Data', cells: [['12', '', '=A1*2'], ['00123', null]] },
      { id: 'summary', name: 'Summary', cells: [['=Data!C1']] }
    ]
  };

  const request = client.createCalculationRequest(document);
  assert.ok(request);
  assert.deepEqual(JSON.parse(request.json), {
    api_version: 1,
    date_system: 'excel_1900',
    worksheets: [
      {
        name: 'Data',
        cells: [
          { row: 0, column: 0, input: '12' },
          { row: 0, column: 2, input: '=A1*2' },
          { row: 1, column: 0, input: '00123' }
        ]
      },
      {
        name: 'Summary',
        cells: [{ row: 0, column: 0, input: '=Data!C1' }]
      }
    ]
  });
});

test('keeps date-time formatted worksheets on the JavaScript path until date serial parity is supported', () => {
  const document = {
    worksheets: [{
      id: 'dates',
      name: 'Dates',
      cells: [['2024-01-02T12:30:15.250Z']],
      styles: { A1: { numberFormat: 'datetime' } }
    }]
  };

  assert.equal(client.createCalculationRequest(document), null);
});

test('does not send canonical ISO date-time values to the native calculation pilot without styles', () => {
  const document = {
    worksheets: [{
      id: 'dates',
      name: 'Dates',
      cells: [['2024-01-02T12:30:15.250Z']]
    }]
  };

  assert.equal(client.createCalculationRequest(document), null);
});

test('admits quoted numeric-text aggregate arguments in the native calculation pilot', () => {
  const request = client.createCalculationRequest({
    worksheets: [{
      name: 'Summary',
      cells: [[
        '=SUM("3")',
        '=AVERAGE("3")',
        '=COUNT("3")',
        '=COUNTA("")',
        '=SUM("A1:XFD1048576")'
      ]]
    }]
  });

  assert.ok(request);
  assert.equal(request.request.worksheets[0].cells.length, 5);
});

test('does not send Brightdesk formula modules or named ranges to an engine that has not mapped them', () => {
  const document = {
    formulaDefinitions: { version: 1, namedRanges: [{ name: 'TaxRate' }], modules: [] },
    worksheets: [{ name: 'Sheet1', cells: [['=A1']] }]
  };
  assert.equal(client.createCalculationRequest(document), null);
});

test('keeps dynamic-array formulas on the existing grid path until spill rendering is available', () => {
  const document = {
    worksheets: [{ name: 'Sheet1', cells: [['=SEQUENCE(3)']] }]
  };
  assert.equal(client.createCalculationRequest(document), null);
});

test('rejects cell text outside the Brightdesk input limits', () => {
  const longText = 'x'.repeat(client.MAX_CELL_TEXT_UNITS + 1);
  assert.equal(client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [[longText]] }]
  }), null);

});

test('decodes numeric, text, boolean, blank and error values by worksheet and coordinate', () => {
  const result = client.decodeCalculationResult(JSON.stringify({
    api_version: 1,
    worksheets: [{
      name: 'Summary',
      cells: [
        { row: 0, column: 0, value: { type: 'number', value: 42 } },
        { row: 0, column: 1, value: { type: 'text', value: 'hello' } },
        { row: 0, column: 2, value: { type: 'boolean', value: true } },
        { row: 0, column: 3, value: { type: 'empty' } },
        { row: 0, column: 4, value: { type: 'error', value: '#DIV/0!' } }
      ]
    }]
  }));

  assert.ok(result);
  assert.equal(client.getCellValue(result, 'Summary', 0, 0), 42);
  assert.equal(client.getCellValue(result, 'Summary', 0, 1), 'hello');
  assert.equal(client.getCellValue(result, 'Summary', 0, 2), true);
  assert.equal(client.getCellValue(result, 'Summary', 0, 3), '');
  assert.equal(client.getCellValue(result, 'Summary', 0, 4), '#DIV/0!');
  assert.equal(client.getCellValue(result, 'Summary', 1, 0), undefined);
});

test('rejects malformed versions, duplicate coordinates and array results to preserve fallback behaviour', () => {
  assert.equal(client.decodeCalculationResult({ api_version: 2, worksheets: [] }), null);
  assert.equal(client.decodeCalculationResult({
    api_version: 1,
    worksheets: [{
      name: 'Sheet1',
      cells: [
        { row: 0, column: 0, value: { type: 'number', value: 1 } },
        { row: 0, column: 0, value: { type: 'number', value: 2 } }
      ]
    }]
  }), null);
  assert.equal(client.decodeCalculationResult({
    api_version: 1,
    worksheets: [{
      name: 'Sheet1',
      cells: [{ row: 0, column: 0, value: { type: 'array', rows: 2, columns: 1, values: [] } }]
    }]
  }), null);
});

const { calculateCell } = require('../src/formula');

test('accepts a native calculation only when every worksheet value exactly matches Brightdesk formulas', () => {
  const document = {
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'data', name: 'Data', cells: [['10'], ['20']] },
      { id: 'summary', name: 'Summary', cells: [['=SUM(Data!A1:A2)']] }
    ]
  };
  const result = client.decodeCalculationResult({
    api_version: 1,
    worksheets: [
      { name: 'Data', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 10 } },
        { row: 1, column: 0, value: { type: 'number', value: 20 } }
      ] },
      { name: 'Summary', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 30 } }
      ] }
    ]
  });

  assert.ok(result);
  assert.equal(client.matchesJavaScriptCalculation(document, result, calculateCell), true);
});

test('rejects native results that differ from Brightdesk JavaScript calculation', () => {
  const document = {
    activeWorksheetId: 'summary',
    worksheets: [
      { id: 'data', name: 'Data', cells: [['10'], ['20']] },
      { id: 'summary', name: 'Summary', cells: [['=SUM(Data!A1:A2)']] }
    ]
  };
  const result = client.decodeCalculationResult({
    api_version: 1,
    worksheets: [
      { name: 'Data', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 10 } },
        { row: 1, column: 0, value: { type: 'number', value: 20 } }
      ] },
      { name: 'Summary', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 31 } }
      ] }
    ]
  });

  assert.ok(result);
  assert.equal(client.matchesJavaScriptCalculation(document, result, calculateCell), false);
});

test('rejects missing worksheets and unexpected spill cells rather than partially accepting a native result', () => {
  const document = {
    activeWorksheetId: 'data',
    worksheets: [
      { id: 'data', name: 'Data', cells: [['10']] },
      { id: 'summary', name: 'Summary', cells: [['=Data!A1+1']] }
    ]
  };
  const missingSheet = client.decodeCalculationResult({
    api_version: 1,
    worksheets: [{ name: 'Data', cells: [
      { row: 0, column: 0, value: { type: 'number', value: 10 } }
    ] }]
  });
  const unexpectedCell = client.decodeCalculationResult({
    api_version: 1,
    worksheets: [
      { name: 'Data', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 10 } },
        { row: 1, column: 0, value: { type: 'number', value: 999 } }
      ] },
      { name: 'Summary', cells: [
        { row: 0, column: 0, value: { type: 'number', value: 11 } }
      ] }
    ]
  });

  assert.ok(missingSheet);
  assert.ok(unexpectedCell);
  assert.equal(client.matchesJavaScriptCalculation(document, missingSheet, calculateCell), false);
  assert.equal(client.matchesJavaScriptCalculation(document, unexpectedCell, calculateCell), false);
});

test('sends the workbook date system through the versioned calculation request', () => {
  const request = client.createCalculationRequest({
    dateSystem: 'excel_1904',
    worksheets: [{ id: 'dates', name: 'Dates', cells: [['1']] }]
  });

  assert.ok(request);
  assert.equal(request.request.date_system, 'excel_1904');
});

test('keeps formula-heavy workbooks on the JavaScript path above the native pilot formula count', () => {
  const cells = Array.from({ length: client.MAX_FORMULA_CELLS + 1 }, () => '=1');
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Formulas', cells: [cells] }]
  });

  assert.equal(request, null);
});

test('keeps workbooks on the JavaScript path when aggregate formula text exceeds the native pilot budget', () => {
  const formula = '=' + '1'.repeat(22000);
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Formulas', cells: [[formula, formula, formula]] }]
  });

  assert.equal(request, null);
});

test('keeps unsupported formula functions on the Brightdesk JavaScript path', () => {
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [['=SEQUENCE(1000000)']] }]
  });

  assert.equal(request, null);
});

test('keeps whole-column and whole-row formulas on the Brightdesk JavaScript path', () => {
  for (const formula of ['=SUM(A:A)', '=SUM(1:100)', '=SUM(Data!A:A)', '=SUM(Data!1:100)']) {
    const request = client.createCalculationRequest({
      worksheets: [{ name: 'Sheet1', cells: [[formula]] }]
    });
    assert.equal(request, null);
  }
});

test('keeps workbooks on JavaScript when combined formula range references exceed the native pilot budget', () => {
  const formulas = Array.from({ length: 5 }, () => '=SUM(A1:A250000)');
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [formulas] }]
  });

  assert.equal(request, null);
});

test('allows the bounded Brightdesk formula pilot syntax for arithmetic and supported aggregates', () => {
  const request = client.createCalculationRequest({
    worksheets: [
      { name: 'Inputs', cells: [['4'], ['6']] },
      { name: 'Summary', cells: [['=SUM(Inputs!A1:A2)+2']] }
    ]
  });

  assert.ok(request);
});

test('admits every aggregate function already supported by Brightdesk Sheets', () => {
  const formulas = [
    '=SUM(A1:A3)',
    '=AVERAGE(A1:A3)',
    '=MIN(A1:A3)',
    '=MAX(A1:A3)',
    '=COUNT(A1:A3)',
    '=COUNTA(A1:A3)'
  ];
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [formulas] }]
  });

  assert.ok(request);
  assert.equal(request.request.worksheets[0].cells.length, formulas.length);
});

test('defaults the calculation request to the Excel 1900 date system when no workbook setting exists', () => {
  const request = client.createCalculationRequest({
    worksheets: [{ name: 'Dates', cells: [['1']] }]
  });

  assert.ok(request);
  assert.equal(request.request.date_system, 'excel_1900');
});

test('requires all six native aggregate results to exactly match Brightdesk JavaScript calculation', () => {
  const document = {
    activeWorksheetId: 'data',
    worksheets: [{
      id: 'data',
      name: 'Data',
      cells: [
        ['1', '=SUM(A1:A3)'],
        ['2', '=AVERAGE(A1:A3)'],
        ['3', '=MIN(A1:A3)'],
        ['text', '=MAX(A1:A3)'],
        ['', '=COUNT(A1:A4)'],
        ['', '=COUNTA(A1:A4)']
      ]
    }]
  };
  const result = client.decodeCalculationResult({
    api_version: 1,
    worksheets: [{
      name: 'Data',
      cells: [
        { row: 0, column: 0, value: { type: 'number', value: 1 } },
        { row: 1, column: 0, value: { type: 'number', value: 2 } },
        { row: 2, column: 0, value: { type: 'number', value: 3 } },
        { row: 3, column: 0, value: { type: 'text', value: 'text' } },
        { row: 0, column: 1, value: { type: 'number', value: 6 } },
        { row: 1, column: 1, value: { type: 'number', value: 2 } },
        { row: 2, column: 1, value: { type: 'number', value: 1 } },
        { row: 3, column: 1, value: { type: 'number', value: 3 } },
        { row: 4, column: 1, value: { type: 'number', value: 3 } },
        { row: 5, column: 1, value: { type: 'number', value: 4 } }
      ]
    }]
  });

  assert.ok(result);
  assert.equal(client.matchesJavaScriptCalculation(document, result, calculateCell), true);
});
