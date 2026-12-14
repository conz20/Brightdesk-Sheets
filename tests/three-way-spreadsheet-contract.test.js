'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('the spreadsheet integration contract defines all three pairwise two-way connections', () => {
  const contract = read('docs/THREE_WAY_SPREADSHEET_INTEGRATION.md');

  assert.ok(contract.includes('Brightdesk Sheets ↔ Microsoft Excel'));
  assert.ok(contract.includes('Brightdesk Sheets ↔ GridCraft'));
  assert.ok(contract.includes('Microsoft Excel ↔ GridCraft'));
  assert.ok(contract.toLowerCase().includes('three two-way connections'));
  assert.ok(contract.includes("hosted by Brightdesk Sheets' main process"));
  assert.ok(contract.includes("does not call Microsoft's private calculation engine"));
});

test('the pinned GridCraft XLSX byte APIs remain inspected source, not an added Engine dependency', () => {
  const xlsxSource = read('vendor/gridcraft/crates/xlsx/src/lib.rs');
  const importNotes = read('vendor/gridcraft/IMPORT_NOTES.md');
  const direct = read('docs/EXCEL_GRIDCRAFT_DIRECT_INTERCHANGE.md');

  assert.ok(importNotes.includes('a13d6261ae6585032c7150415f3609950eda4cc7'));
  assert.ok(xlsxSource.includes('All entry\n//! points work on byte slices (no file system access)'));
  assert.ok(xlsxSource.includes('pub fn read_xlsx(bytes: &[u8])'));
  assert.ok(xlsxSource.includes('pub fn write_xlsx(wb: &Workbook)'));
  const plainDirect = direct.replace(/`([^`]+)`/g, '$1').replace(/\*\*/g, '').toLowerCase();
  assert.ok(plainDirect.includes('not used or added to brightdesk engine'));
  assert.ok(plainDirect.includes('git-sourced craft-* packages'));
});

test('the Excel–GridCraft file bridge is wired experimentally with explicit limits and no VBA execution', () => {
  const direct = read('docs/EXCEL_GRIDCRAFT_DIRECT_INTERCHANGE.md');

  assert.ok(direct.includes('Excel → GridCraft'));
  assert.ok(direct.includes('GridCraft → Excel'));
  assert.ok(direct.toLowerCase().includes('file-level two-way connection'));
  assert.ok(direct.includes('experimental byte-buffer bridge implemented'));
  assert.ok(direct.includes("Brightdesk Sheets' local main process"));
  assert.ok(direct.includes('VBA execution'));
  assert.ok(direct.includes('outside this first proof'));
  assert.ok(direct.includes('Do not execute VBA or macros'));
  assert.ok(direct.includes('not a live API into the Microsoft Excel application'));
});
