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
  assert.match(app, /window\.brightdesk\.printSheet\(/);
});

test('print view is built from calculated cell values using text-only DOM insertion', () => {
  const app = read('src/app.js');
  const start = app.indexOf('function prepareSheetPrintView()');
  const end = app.indexOf('\nasync function printActiveSheet()', start);
  assert.ok(start >= 0 && end > start, 'print view builder must exist');
  const builder = app.slice(start, end);
  assert.match(builder, /visibleSheetRowIndexes\(\)/);
  assert.match(builder, /formattedCellValue\(/);
  assert.match(builder, /textContent\s*=/);
  assert.doesNotMatch(builder, /innerHTML\s*=/);
  assert.match(builder, /MAX_PRINT_CELLS/);
});

test('print dialog cleanup always hides and clears the temporary print view', () => {
  const app = read('src/app.js');
  const start = app.indexOf('async function printActiveSheet()');
  const end = app.indexOf('\nfunction ', start + 1);
  assert.ok(start >= 0 && end > start);
  const handler = app.slice(start, end);
  assert.match(handler, /finally\s*\{/);
  assert.match(handler, /printView\.hidden\s*=\s*true/);
  assert.match(handler, /printView\.replaceChildren\(\)/);
});

test('print-only HTML elements and scripts are local and ordered before app.js', () => {
  const html = read('src/index.html');
  assert.match(html, /id="sheet-print-view"[^>]*hidden/);
  const pageLayoutIndex = html.indexOf('<script src="page-layout.js"></script>');
  const settingsIndex = html.indexOf('<script src="sheet-print-settings.js"></script>');
  const appIndex = html.indexOf('<script src="app.js"></script>');
  assert.ok(pageLayoutIndex >= 0 && settingsIndex > pageLayoutIndex && appIndex > settingsIndex);
  assert.match(html, /href="sheet-print.css"/);
});

test('print stylesheet hides application chrome and prints only the prepared worksheet table', () => {
  const css = read('src/sheet-print.css');
  assert.match(css, /@media print/);
  assert.match(css, /\.ribbon-tabs[^}]*display:\s*none/i);
  assert.match(css, /#sheet-wrap[^}]*display:\s*none/i);
  assert.match(css, /#sheet-print-view[^}]*display:\s*block/i);
  assert.match(css, /display:\s*table-header-group/i);
  assert.match(css, /break-inside:\s*avoid/i);
});
