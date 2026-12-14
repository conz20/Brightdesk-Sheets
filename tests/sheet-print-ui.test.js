'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Sheets has a Layout ribbon tab with page settings and a Print command', () => {
  const app = read('src/app.js');
  assert.match(app, /sheets:\s*\['home',\s*'insert',\s*'formulas',\s*'data',\s*'layout',\s*'view'\]/);
  assert.match(app, /else if \(tab === 'layout'\)[\s\S]*?Paper[\s\S]*?Orientation[\s\S]*?Margins[\s\S]*?printActiveSheet\(/);
  assert.match(app, /window\.brightdesk\.printSheet\(\{\s*request,\s*document\s*\}\)/);
});

test('print document data is built from calculated values and visible filtered rows', () => {
  const app = read('src/app.js');
  const start = app.indexOf('function prepareSheetPrintDocument()');
  const end = app.indexOf('\nasync function printActiveSheet()', start);
  assert.ok(start >= 0 && end > start, 'print document builder must exist');
  const builder = app.slice(start, end);
  assert.match(builder, /visibleSheetRowIndexes\(\)/);
  assert.match(builder, /formattedCellValue\(/);
  assert.match(builder, /cellFormatting\.normalizeCellStyle\(/);
  assert.match(builder, /MAX_PRINT_CELLS/);
  assert.match(builder, /MAX_PRINT_CELL_TEXT/);
  assert.match(builder, /MAX_PRINT_TOTAL_TEXT/);
  assert.match(builder, /rows:\s*visibleRows\.map/);
});

test('the main application window sends print data, not its own live DOM', () => {
  const main = read('src/main.js');
  const start = main.indexOf("ipcMain.handle('printing:submit'");
  const end = main.indexOf("\n});", start);
  assert.ok(start >= 0 && end > start);
  const handler = main.slice(start, end);
  assert.match(handler, /submitSheetPrint\(/);
  assert.match(handler, /appWebContents:\s*mainWindow\.webContents/);
  assert.doesNotMatch(handler, /printingService\.print\(/);
  assert.doesNotMatch(read('src/app.js'), /sheet-print-view|replaceChildren\(title, subtitle, table\)/);
});

test('the dedicated print window is sandboxed and renders a restrictive standalone document', () => {
  const windowSource = read('src/sheet-print-window.js');
  const documentSource = read('src/sheet-print-document.js');
  assert.match(windowSource, /show:\s*false/);
  assert.match(windowSource, /contextIsolation:\s*true/);
  assert.match(windowSource, /nodeIntegration:\s*false/);
  assert.match(windowSource, /sandbox:\s*true/);
  assert.match(windowSource, /webSecurity:\s*true/);
  assert.match(windowSource, /loadFile\(filePath\)/);
  assert.match(windowSource, /fs\.rm\(directory,\s*\{\s*recursive:\s*true,\s*force:\s*true\s*\}\)/);
  assert.match(documentSource, /Content-Security-Policy/);
  assert.match(documentSource, /display:\s*table-header-group/);
  assert.match(documentSource, /break-inside:avoid/);
  assert.match(documentSource, /escapeHtml\(/);
});

test('print page settings helper remains loaded before the application renderer', () => {
  const html = read('src/index.html');
  assert.doesNotMatch(html, /sheet-print-view|sheet-print\.css/);
  const pageLayoutIndex = html.indexOf('<script src="page-layout.js"></script>');
  const settingsIndex = html.indexOf('<script src="sheet-print-settings.js"></script>');
  const appIndex = html.indexOf('<script src="app.js"></script>');
  assert.ok(pageLayoutIndex >= 0 && settingsIndex > pageLayoutIndex && appIndex > settingsIndex);
});
