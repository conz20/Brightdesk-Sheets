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

test('rejects cell text and grid sizes outside the Brightdesk input limits', () => {
  const longText = 'x'.repeat(client.MAX_CELL_TEXT_UNITS + 1);
  assert.equal(client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [[longText]] }]
  }), null);

  assert.equal(client.createCalculationRequest({
    worksheets: [{ name: 'Sheet1', cells: [['x'.repeat(client.MAX_REQUEST_BYTES)]] }]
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
