'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, 'src', file), 'utf8');
const app = read('app.js');
const main = read('main.js');
const preload = read('preload.js');

test('product UI does not offer separate desktop installer downloads', () => {
  assert.doesNotMatch(app, /Download desktop (?:installer|version)/i);
  assert.doesNotMatch(app, /downloadDesktopInstaller|downloadStandaloneApp/);
});

test('renderer bridge and main process do not expose external installer downloads', () => {
  assert.doesNotMatch(preload, /downloadDesktopInstaller|downloadStandaloneApp|downloads:(desktop-installer|standalone-app)/);
  assert.doesNotMatch(main, /downloads:(desktop-installer|standalone-app)/);
});

test('a link in a cell is checked before the browser of the person opens it', () => {
  assert.deepEqual(main.match(/openExternal.*/g), ['openExternal(address);']);
  assert.match(main, /if \(!mayOpen\(address\)\) throw [^]*?shell\.openExternal\(address\)/);
  const { mayOpen } = require('../src/sheet-links.js');
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'ms-settings:', '#A1', '', undefined]) assert.equal(mayOpen(bad), false);
  assert.ok(mayOpen('https://example.com/') && mayOpen('mailto:ann@example.com'));
});

test('official update checking remains available', () => {
  assert.match(main, /checkForUpdates/);
  assert.match(preload, /updates:check/);
});
