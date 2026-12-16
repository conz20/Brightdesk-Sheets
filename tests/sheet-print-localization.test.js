'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const locales = ['en-AU', 'de-DE', 'es-ES', 'fr-FR'];

test('every supported bundled language translates the Sheets Print and Printer settings commands', () => {
  for (const locale of locales) {
    const file = path.join(root, 'src', 'languages', locale + '.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(typeof data.translations['common.print'], 'string', locale + ' must translate Print');
    assert.equal(typeof data.translations['common.printerSettings'], 'string', locale + ' must translate Printer settings');
    assert.ok(data.translations['common.print'].trim().length > 0);
    assert.ok(data.translations['common.printerSettings'].trim().length > 0);
  }
});
