'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// A Rust engine that loads, then fails while it reads a file.
const enginePath = require.resolve('../src/rust-engine');
let calls = 0;
require.cache[enginePath] = {
  id: enginePath,
  filename: enginePath,
  loaded: true,
  exports: {
    available: true,
    engineInfo: () => ({
      engine: 'failing test engine',
      native: true,
      fallback: false
    }),
    parseDelimited() {
      calls += 1;
      throw new Error('The test engine stopped.');
    }
  }
};
const { parseCsv, parseTsv } = require('../src/file-service');

const LARGE = 64 * 1024;

test.beforeEach(t => {
  calls = 0;
  t.mock.method(console, 'warn', () => {});
});

for (const [name, parse, separator] of [
  ['CSV', parseCsv, ','],
  ['TSV', parseTsv, '\t']
]) {
  test(`a large ${name} file still opens in full when the Rust reader fails`, () => {
    const rows = Array.from({ length: 8_000 }, (_, index) => [`row-${index}`, `"memo${separator}🦀 ${index}"`]);
    const source = rows.map(row => row.join(separator)).join('\r\n');
    assert.ok(Buffer.byteLength(source, 'utf8') >= LARGE);

    const cells = parse(source);

    assert.equal(calls, 1);
    assert.equal(cells.length, 8_000);
    assert.deepEqual(cells[7_999], ['row-7999', `memo${separator}🦀 7999`]);
    assert.equal(console.warn.mock.callCount(), 1);
  });
}

test('a damaged file is still refused with the plain message after the Rust reader fails', () => {
  const source = `${'a,b\r\n'.repeat(LARGE)}"open`;
  assert.throws(() => parseCsv(source), {
    message: 'This delimited file contains invalid quotation marks.'
  });
  assert.equal(calls, 1);
});

test('the cell limit still applies after the Rust reader fails', () => {
  assert.throws(() => parseCsv(','.repeat(250_000)), /250,000-cell limit/);
  assert.equal(calls, 1);
});
