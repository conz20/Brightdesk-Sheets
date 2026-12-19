'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openOfficeFile, exportOfficeFile } = require('../src/file-service');
const cellFormatting = require('../src/cell-formatting');
const ExcelJS = require('exceljs');

const SIZES = [1, 8.5, 10.5, 13, 15, 60, 409];

test('an Excel workbook keeps every font size when it is opened and saved', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-font-sizes-'));
  try {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Sizes');
    SIZES.forEach((size, index) => Object.assign(sheet.getCell(index + 1, 1), { value: `size ${size}`, font: { name: 'Calibri', size } }));
    const first = path.join(folder, 'first.xlsx');
    await book.xlsx.writeFile(first);
    const opened = await openOfficeFile(first);
    assert.deepEqual(SIZES.map((_, index) => opened.styles[`A${index + 1}`].fontSize), SIZES);

    const second = path.join(folder, 'second.xlsx');
    await exportOfficeFile({ kind: 'sheets', title: 'Sizes', rows: opened.cells, styles: opened.styles }, second);
    const again = await openOfficeFile(second);
    assert.deepEqual(SIZES.map((_, index) => [again.styles[`A${index + 1}`].fontFamily, again.styles[`A${index + 1}`].fontSize]), SIZES.map(size => ['Calibri', size]));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('sizes Excel does not allow are left out', () => {
  for (const fontSize of [0, 0.5, 409.5, 999, 10.25, '12', NaN]) assert.ok(!('fontSize' in cellFormatting.normalizeCellStyle({ fontSize })), String(fontSize));
});
