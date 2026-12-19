'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const rustEngine = require('../src/rust-engine');
const { openOfficeFile } = require('../src/file-service');

test('Rust engine reports its availability without affecting fallback operation', () => {
  const info = rustEngine.engineInfo();
  assert.equal(typeof info.engine, 'string');
  assert.equal(info.native, rustEngine.available);
  assert.equal(info.fallback, !rustEngine.available);
  if (process.env.BRIGHTDESK_REQUIRE_NATIVE_ENGINE === '1') {
    assert.equal(rustEngine.available, true);
  }
});

test('native CSV and TSV parser preserves quoting, Unicode, embedded newlines and trailing cells', {
  skip: !rustEngine.available
}, () => {
  assert.deepEqual(
    rustEngine.parseDelimited('Name,Note\r\nAlex,"hello, world"\r\nSam,"said ""hi"""\r\nZoë,🦀', ','),
    [
      ['Name', 'Note'],
      ['Alex', 'hello, world'],
      ['Sam', 'said "hi"'],
      ['Zoë', '🦀']
    ]
  );
  assert.deepEqual(
    rustEngine.parseDelimited('A\tB\r\n1\t"two\tlines\r\ninside"', '\t'),
    [['A', 'B'], ['1', 'two\tlines\r\ninside']]
  );
  assert.deepEqual(rustEngine.parseDelimited('A,B,', ','), [['A', 'B', '']]);
  assert.deepEqual(rustEngine.parseDelimited('', ','), []);
});

test('native delimited parser rejects malformed quotes and unsupported separators', {
  skip: !rustEngine.available
}, () => {
  for (const source of ['"open', 'a"b', '"a"x', '"a" ']) {
    assert.throws(
      () => rustEngine.parseDelimited(source, ','),
      /invalid quotation marks/i
    );
  }
  assert.throws(
    () => rustEngine.parseDelimited('a;b', ';'),
    /separator is not supported/i
  );
});

test('native delimited parser enforces the 250,000-cell import limit', {
  skip: !rustEngine.available
}, () => {
  assert.throws(
    () => rustEngine.parseDelimited(','.repeat(250_000), ','),
    /250,000-cell limit/i
  );
});

test('large local CSV import uses the native parser and preserves all rows', {
  skip: !rustEngine.available
}, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-sheets-rust-csv-'));
  const filePath = path.join(directory, 'large.csv');
  const records = Array.from(
    { length: 8_000 },
    (_, index) => `row-${index},${index},"memo, item ${index}"`
  );
  const source = ['name,value,note', ...records].join('\r\n');
  try {
    assert.ok(Buffer.byteLength(source, 'utf8') > 64 * 1024);
    await fs.writeFile(filePath, source, 'utf8');
    const imported = await openOfficeFile(filePath);
    assert.equal(imported.kind, 'sheets');
    assert.equal(imported.cells.length, 8_001);
    assert.deepEqual(imported.cells[1], ['row-0', '0', 'memo, item 0']);
    assert.deepEqual(imported.cells[8_000], ['row-7999', '7999', 'memo, item 7999']);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
