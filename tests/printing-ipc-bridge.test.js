'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('main process owns the shared printer adapter and validates every renderer IPC sender', () => {
  const main = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');

  for (const channel of ['printing:list', 'printing:capabilities', 'printing:settings', 'printing:submit']) {
    const index = main.indexOf("ipcMain.handle('" + channel + "'");
    assert.ok(index >= 0, channel + ' handler must be registered');
    const handler = main.slice(index, index + 500);
    assert.match(handler, /senderIsMain\(event\)/, channel + ' must reject untrusted senders');
  }

  assert.match(main, /createPrintingService\(/);
  assert.match(main, /webContents:\s*mainWindow\.webContents/);
  assert.match(main, /shell/);
  assert.match(main, /printingService\.listPrinters\(\)/);
  assert.match(main, /printingService\.getPrinterCapabilities\(/);
  assert.match(main, /printingService\.openPrinterSettings\(\)/);
  assert.match(main, /submitSheetPrint\(/);
  assert.match(main, /appWebContents:\s*mainWindow\.webContents/);
  assert.doesNotMatch(main, /return printingService\.print\(request\)/);
});

test('preload exposes only printer listing, read-only capabilities and explicit OS settings', () => {
  const preload = fs.readFileSync(path.join(root, 'src/preload.js'), 'utf8');

  assert.match(preload, /listPrinters:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('printing:list'\)/);
  assert.match(preload, /getPrinterCapabilities:\s*\(systemName\)\s*=>\s*ipcRenderer\.invoke\('printing:capabilities',\s*systemName\)/);
  assert.match(preload, /openPrinterSettings:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('printing:settings'\)/);
  assert.match(preload, /printSheet:\s*\(payload\)\s*=>\s*ipcRenderer\.invoke\('printing:submit',\s*payload\)/);
});

test('printing service uses the locally vendored shared adapter without adding a package dependency', () => {
  const service = fs.readFileSync(path.join(root, 'src/printing-service.js'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

  assert.match(service, /vendor\/brightdesk-printing\/index\.mjs/);
  assert.match(service, /listPrinters/);
  assert.match(service, /getPrinterCapabilities/);
  assert.match(service, /openPrinterSettings/);
  assert.match(service, /service\.print\s*=\s*async request/);
  assert.match(service, /adapter\.print\(request\)/);
  assert.equal(Object.hasOwn(packageJson.dependencies, '@brightdesk/printing'), false);
});
