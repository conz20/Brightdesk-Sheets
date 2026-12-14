'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const bridge = fs.readFileSync(path.join(__dirname, '..', 'src', 'excel-gridcraft-bridge.js'), 'utf8');

test('the Excel–GridCraft XLSX bridge is wired into Brightdesk local file-open and export actions', () => {
  assert.match(main, /createExcelGridCraftBridge/);
  assert.match(main, /excelGridCraftBridge\.recalculateXlsxBuffer\(sourceBytes\)/);
  assert.match(main, /path\.extname\(filePath\)\.toLowerCase\(\) === '\.xlsx'/);
  assert.match(main, /data\.gridcraftCalculationJson = interchange\.resultJson/);
  assert.match(main, /await fs\.writeFile\(filePath, interchange\.buffer\)/);
});

test('the Sheets renderer rechecks GridCraft results against its own calculation before using them', () => {
  assert.match(app, /data\.gridcraftCalculationJson/);
  assert.match(app, /matchesJavaScriptCalculation\(/);
  assert.match(app, /nativeSpreadsheetCalculation = \{ doc: document, result: calculation \}/);
});

test('the interchange bridge uses bounded XLSX bytes and the same Brightdesk formula parity contract', () => {
  assert.match(bridge, /MAX_XLSX_BYTES = 50 \* 1024 \* 1024/);
  assert.match(bridge, /createCalculationRequest\(document\)/);
  assert.match(bridge, /matchesJavaScriptCalculation\(/);
  assert.match(bridge, /workbook\.xlsx\.writeBuffer\(\)/);
  assert.match(bridge, /the original Excel workbook was left unchanged/i);
});
