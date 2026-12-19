'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { openOfficeFile } = require('../src/file-service');

test('CSV and TSV imports are entirely local and preserve supported quoted data', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-sheets-offline-import-'));
  const csvPath = path.join(directory, 'local.csv');
  const tsvPath = path.join(directory, 'local.tsv');
  try {
    await fs.writeFile(csvPath, 'Name,Note\r\nAlex,"hello, world"\r\n', 'utf8');
    await fs.writeFile(tsvPath, 'Name\tNote\r\nSam\t"two\twords"\r\n', 'utf8');
    const csv = await openOfficeFile(csvPath);
    const tsv = await openOfficeFile(tsvPath);
    assert.deepEqual(csv.cells, [['Name', 'Note'], ['Alex', 'hello, world']]);
    assert.deepEqual(tsv.cells, [['Name', 'Note'], ['Sam', 'two\twords']]);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
