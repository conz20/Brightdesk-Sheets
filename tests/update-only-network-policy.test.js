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

  // The only permitted external open is a user-clicked, fixed Microsoft Aptos
  // publisher page resolved from an opaque registry ID in the trusted main
  // process. It is not an installer download or a renderer-supplied URL.
  const sourceHandlerStart = main.indexOf("ipcMain.handle('fonts:open-official-source'");
  assert.ok(sourceHandlerStart >= 0);
  const sourceHandlerEnd = main.indexOf('\n});', sourceHandlerStart);
  assert.ok(sourceHandlerEnd > sourceHandlerStart);
  const sourceHandler = main.slice(sourceHandlerStart, sourceHandlerEnd + 4);
  assert.ok(sourceHandler.includes('senderIsMainFrame(event)'));
  assert.ok(sourceHandler.includes('resolveOfficialFontPublisherUrl(sourceId)'));
  assert.ok(sourceHandler.includes('shell.openExternal(url)'));
  assert.equal(main.split('shell.openExternal(').length - 1, 1);
  assert.ok(preload.includes('openOfficialFontSource: (sourceId)'));
  assert.ok(!preload.includes('openExternal') && !preload.includes('https://'));
});

test('official update checking remains available', () => {
  assert.match(main, /checkForUpdates/);
  assert.match(preload, /updates:check/);
});
