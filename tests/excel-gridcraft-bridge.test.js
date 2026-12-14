'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { calculateCell } = require('../src/formula');
const client = require('../src/spreadsheet-engine-client');
const {
  createExcelGridCraftBridge,
  MAX_XLSX_BYTES,
  formulaResultForExcel
} = require('../src/excel-gridcraft-bridge');

function toDtoValue(value) {
  if (value === '' || value === null || value === undefined) return { type: 'empty' };
  if (typeof value === 'number') return { type: 'number', value };
  if (typeof value === 'boolean') return { type: 'boolean', value };
  if (typeof value === 'string' && value.startsWith('#')) return { type: 'error', value };
  return { type: 'text', value: String(value) };
}

function makeEngineHost({ alterFormulaResult = false } = {}) {
  let calls = 0;
  return {
    get calls() { return calls; },
    async calculate(requestJson) {
      calls += 1;
      const request = JSON.parse(requestJson);
      const document = {
        dateSystem: request.date_system,
        worksheets: request.worksheets.map((worksheet, index) => {
          const maxRow = worksheet.cells.reduce((max, cell) => Math.max(max, cell.row), -1);
          const maxColumn = worksheet.cells.reduce((max, cell) => Math.max(max, cell.column), -1);
          const cells = Array.from({ length: maxRow + 1 }, () => Array(maxColumn + 1).fill(''));
          for (const cell of worksheet.cells) cells[cell.row][cell.column] = cell.input;
          return { id: 'excel-sheet-' + (index + 1), name: worksheet.name, cells };
        })
      };
      const worksheets = document.worksheets.map(worksheet => {
        const cells = [];
        for (let row = 0; row < worksheet.cells.length; row += 1) {
          for (let column = 0; column < worksheet.cells[row].length; column += 1) {
            const input = worksheet.cells[row][column];
            if (input === '') continue;
            let value = calculateCell(worksheet.cells, row, column, new Set(), {
              worksheets: document.worksheets,
              activeWorksheetId: worksheet.id,
              formulaDefinitions: undefined
            });
            if (alterFormulaResult && typeof input === 'string' && input.startsWith('=')) value = Number(value) + 1;
            cells.push({ row, column, value: toDtoValue(value) });
          }
        }
        return { name: worksheet.name, cells };
      });
      return {
        available: true,
        resultJson: JSON.stringify({ api_version: 1, worksheets })
      };
    }
  };
}

async function makeWorkbookBytes() {
  const workbook = new ExcelJS.Workbook();
  workbook.properties.date1904 = true;
  const inputs = workbook.addWorksheet('Inputs');
  inputs.getCell('A1').value = 10;
  inputs.getCell('A2').value = 20;

  const summary = workbook.addWorksheet('Summary');
  summary.getCell('A1').value = { formula: 'SUM(Inputs!A1:A2)', result: 0 };
  summary.getCell('B1').value = { formula: 'AVERAGE(Inputs!A1:A2)', result: 0 };
  summary.getCell('B1').font = { bold: true };
  summary.getCell('C1').value = new Date(Date.UTC(2024, 0, 2));
  summary.getCell('C1').numFmt = 'yyyy-mm-dd';
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function createBridge(engineHost, maxFileBytes = MAX_XLSX_BYTES) {
  return createExcelGridCraftBridge({
    ExcelJS,
    engineHost,
    spreadsheetEngineClient: client,
    calculateCell,
    maxFileBytes
  });
}

test('Excel XLSX bytes are passed through GridCraft and returned as an Excel-readable workbook', async () => {
  const source = await makeWorkbookBytes();
  const original = Buffer.from(source);
  const engineHost = makeEngineHost();
  const bridge = createBridge(engineHost);

  const result = await bridge.recalculateXlsxBuffer(source);
  assert.equal(result.available, true);
  assert.equal(result.verified, true);
  assert.equal(result.worksheetCount, 2);
  assert.equal(result.formulaCount, 2);
  assert.equal(result.dateSystem, 'excel_1904');
  assert.equal(engineHost.calls, 1);
  assert.deepEqual(source, original, 'the input workbook buffer must not be mutated');

  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(result.buffer);
  assert.equal(reopened.properties.date1904, true);
  assert.equal(reopened.getWorksheet('Summary').getCell('A1').value.formula, 'SUM(Inputs!A1:A2)');
  assert.equal(reopened.getWorksheet('Summary').getCell('A1').value.result, 30);
  assert.equal(reopened.getWorksheet('Summary').getCell('B1').value.result, 15);
  assert.equal(reopened.getWorksheet('Summary').getCell('B1').font.bold, true);
  assert.ok(reopened.getWorksheet('Summary').getCell('C1').value instanceof Date);
});

test('date-time cells with a time component stay on the ordinary Excel path', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.getCell('A1').value = new Date(Date.UTC(2024, 0, 2, 12, 30));
  sheet.getCell('B1').value = { formula: 'A1+1', result: 0 };
  const source = Buffer.from(await workbook.xlsx.writeBuffer());
  const engineHost = makeEngineHost();
  const result = await createBridge(engineHost).recalculateXlsxBuffer(source);

  assert.equal(result.available, false);
  assert.match(result.reason, /cell value or formula type outside/i);
  assert.equal(engineHost.calls, 0);
});

test('Excel–GridCraft interchange falls back when GridCraft differs from Brightdesk calculation', async () => {
  const source = await makeWorkbookBytes();
  const engineHost = makeEngineHost({ alterFormulaResult: true });
  const result = await createBridge(engineHost).recalculateXlsxBuffer(source);

  assert.equal(result.available, false);
  assert.equal(result.verified, false);
  assert.match(result.reason, /did not exactly match Brightdesk/i);
  assert.equal(result.buffer, undefined);
});

test('unsupported Excel formula families stay on the existing Brightdesk calculation path', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.getCell('A1').value = { formula: 'SEQUENCE(3)', result: 1 };
  const source = Buffer.from(await workbook.xlsx.writeBuffer());
  const engineHost = makeEngineHost();
  const result = await createBridge(engineHost).recalculateXlsxBuffer(source);

  assert.equal(result.available, false);
  assert.match(result.reason, /outside the approved GridCraft calculation pilot/i);
  assert.equal(engineHost.calls, 0);
});

test('oversized XLSX buffers are rejected before ExcelJS parsing or Engine dispatch', async () => {
  const engineHost = makeEngineHost();
  const bridge = createBridge(engineHost, 8);
  const result = await bridge.recalculateXlsxBuffer(Buffer.alloc(9));

  assert.equal(result.available, false);
  assert.match(result.reason, /50 MiB interchange limit/);
  assert.equal(engineHost.calls, 0);
});

test('formula result conversion preserves supported spreadsheet error values', () => {
  assert.deepEqual(formulaResultForExcel('#DIV/0!'), { error: '#DIV/0!' });
  assert.equal(formulaResultForExcel(42), 42);
  assert.equal(formulaResultForExcel(true), true);
  assert.equal(formulaResultForExcel(undefined), '');
});

test('workbooks with images, names, tables, merged cells, validation or conditional formatting are left unchanged', async () => {
  const builders = [
    ['image', (workbook, sheet) => {
      const imageId = workbook.addImage({
        base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=',
        extension: 'png'
      });
      sheet.addImage(imageId, 'C1');
    }],
    ['defined name', (workbook, sheet) => {
      workbook.definedNames.add('Data!$A$1', 'InputValue');
    }],
    ['table', (workbook, sheet) => {
      sheet.addTable({
        name: 'InputTable',
        ref: 'A1',
        headerRow: true,
        columns: [{ name: 'Value' }],
        rows: [[1]]
      });
    }],
    ['merged cells', (workbook, sheet) => {
      sheet.mergeCells('A1:B1');
      sheet.getCell('A1').value = 1;
    }],
    ['data validation', (workbook, sheet) => {
      sheet.getCell('A1').dataValidation = { type: 'list', formulae: ['"Yes,No"'] };
    }],
    ['conditional formatting', (workbook, sheet) => {
      sheet.addConditionalFormatting({
        ref: 'A1',
        rules: [{ type: 'expression', formulae: ['1=1'], style: { font: { bold: true } } }]
      });
    }]
  ];

  for (const [feature, configure] of builders) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data');
    sheet.getCell('A1').value = { formula: 'SUM(B1:B2)', result: 3 };
    sheet.getCell('B1').value = 1;
    sheet.getCell('B2').value = 2;
    configure(workbook, sheet);

    const source = Buffer.from(await workbook.xlsx.writeBuffer());
    const engineHost = makeEngineHost();
    const result = await createBridge(engineHost).recalculateXlsxBuffer(source);

    assert.equal(result.available, false, feature);
    assert.equal(result.verified, false, feature);
    assert.equal(engineHost.calls, 0, feature);
    assert.equal(source.length > 0, true, feature);
  }
});
