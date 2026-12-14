'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('the spreadsheet integration contract defines all three pairwise two-way connections', () => {
  const contract = read('docs/THREE_WAY_SPREADSHEET_INTEGRATION.md');

  assert.match(contract, /Brightdesk Sheets ↔ Microsoft Excel/);
  assert.match(contract, /Brightdesk Sheets ↔ GridCraft/);
  assert.match(contract, /Microsoft Excel ↔ GridCraft/);
  assert.match(contract, /three two-way connections/i);
  assert.match(contract, /hosted by Brightdesk Sheets.*main process/i);
  assert.match(contract, /does not call Microsoft's private calculation engine/i);
});

test('the pinned GridCraft XLSX byte APIs are documented as inspected source, not as a Brightdesk runtime dependency', () => {
  const xlsxSource = read('vendor/gridcraft/crates/xlsx/src/lib.rs');
  const importNotes = read('vendor/gridcraft/IMPORT_NOTES.md');
  const engineManifest = read('..' + path.sep + 'Brightdesk-Engine' + path.sep + 'crates' + path.sep + 'brightdesk-spreadsheet-engine' + path.sep + 'Cargo.toml');

  assert.match(importNotes, /a13d6261ae6585032c7150415f3609950eda4cc7/);
  assert.ok(xlsxSource.includes('All entry\n//! points work on byte slices (no file system access)'));
  assert.match(xlsxSource, /pub fn read_xlsx\(bytes: &\[u8\]\)/);
  assert.match(xlsxSource, /pub fn write_xlsx\(wb: &Workbook\)/);
  assert.doesNotMatch(engineManifest, /gridcraft-xlsx/);
});

test('the Excel–GridCraft file bridge is wired experimentally with explicit limits and no VBA execution', () => {
  const direct = read('docs/EXCEL_GRIDCRAFT_DIRECT_INTERCHANGE.md');

  assert.match(direct, /Excel → GridCraft/);
  assert.match(direct, /GridCraft → Excel/);
  assert.match(direct, /file-level two-way connection/i);
  assert.match(direct, /experimental byte-buffer bridge implemented/i);
  assert.match(direct, /Brightdesk Sheets.*local main process/i);
  assert.match(direct, /VBA execution.*outside this first proof/i);
  assert.match(direct, /not a live API into the Microsoft Excel application/i);
});
