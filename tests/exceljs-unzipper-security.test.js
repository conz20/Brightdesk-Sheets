'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../package.json');
const lock = require('../package-lock.json');

test('ExcelJS uses the patched unzipper release', () => {
  assert.equal(manifest.overrides?.exceljs?.unzipper, '0.12.5');
  const exceljsUnzipper = lock.packages?.['node_modules/exceljs/node_modules/unzipper'];
  assert.equal(exceljsUnzipper?.version, '0.12.5',
    'ExcelJS must resolve its nested unzipper dependency to the patched version');
  const resolved = Object.entries(lock.packages ?? {})
    .filter(([name]) => name === 'node_modules/unzipper' || name.endsWith('/node_modules/unzipper'))
    .map(([, metadata]) => metadata.version);
  assert.ok(resolved.length > 0, 'the lockfile must contain the ExcelJS ZIP dependency');
  for (const version of resolved) {
    const [major, minor, patch] = version.split('.').map(Number);
    assert.ok(major > 0 || minor > 12 || (minor === 12 && patch >= 5),
      'unzipper must be at least 0.12.5, found ' + version);
  }
});
