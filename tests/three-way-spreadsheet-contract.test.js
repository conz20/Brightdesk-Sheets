'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('the spreadsheet integration contract defines all three two-way peer connections', () => {
  const contract = read('docs/THREE_WAY_SPREADSHEET_INTEGRATION.md');

  assert.match(contract, /Brightdesk Sheets ↔ Microsoft Excel/);
  assert.match(contract, /Brightdesk Sheets ↔ GridCraft/);
  assert.match(contract, /Microsoft Excel ↔ GridCraft/);
  assert.match(contract, /three direct, two-way connections/i);
  assert.match(contract, /does not require an active Brightdesk Sheets session/i);
});

test('the pinned GridCraft source exposes byte-based XLSX reader and writer APIs', () => {
  const xlsxSource = read('vendor/gridcraft/crates/xlsx/src/lib.rs');
  const importNotes = read('vendor/gridcraft/IMPORT_NOTES.md');

  assert.match(importNotes, /a13d6261ae6585032c7150415f3609950eda4cc7/);
  assert.ok(xlsxSource.includes('All entry\n//! points work on byte slices (no file system access)'));
  assert.match(xlsxSource, /pub fn read_xlsx\(bytes: &\[u8\]\)/);
  assert.match(xlsxSource, /pub fn write_xlsx\(wb: &Workbook\)/);
});

test('the direct Excel–GridCraft peer edge is documented without claiming runtime completion', () => {
  const direct = read('docs/EXCEL_GRIDCRAFT_DIRECT_INTERCHANGE.md');

  assert.match(direct, /Excel → GridCraft/);
  assert.match(direct, /GridCraft → Excel/);
  assert.match(direct, /file-level two-way connection/i);
  assert.match(direct, /not yet runtime-wired/i);
  assert.match(direct, /Do not execute VBA, macros/i);
});
