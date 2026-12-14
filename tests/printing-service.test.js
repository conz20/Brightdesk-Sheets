'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPrintingService } = require('../src/printing-service');

test('creates the shared adapter lazily and reuses one adapter for the window', async () => {
  const webContents = { id: 42, async getPrintersAsync() { return []; } };
  const shell = { openExternal() {} };
  const calls = [];
  const adapter = {
    async listPrinters() { calls.push(['list']); return [{ systemName: 'Queue-A' }]; },
    async getPrinterCapabilities(name) { calls.push(['capabilities', name]); return { systemName: name }; },
    async openPrinterSettings() { calls.push(['settings']); return { status: 'opened' }; },
    async print(request) { calls.push(['print', request]); return { status: 'submitted', requestedPrinterName: request.printerName ?? null }; }
  };
  let factoryCalls = 0;
  const service = createPrintingService({
    webContents,
    shell,
    platform: 'linux',
    allowPrint: true,
    adapterFactory: (contents, options) => {
      factoryCalls += 1;
      assert.equal(contents, webContents);
      assert.equal(options.shell, shell);
      assert.equal(options.platform, 'linux');
      return adapter;
    }
  });

  assert.equal(factoryCalls, 0);
  assert.deepEqual(await service.listPrinters(), [{ systemName: 'Queue-A' }]);
  assert.deepEqual(await service.getPrinterCapabilities('Queue-A'), { systemName: 'Queue-A' });
  assert.deepEqual(await service.openPrinterSettings(), { status: 'opened' });
  const printRequest = { printerName: 'Queue-A', pageSize: 'A4' };
  assert.deepEqual(await service.print(printRequest), { status: 'submitted', requestedPrinterName: 'Queue-A' });
  assert.equal(factoryCalls, 1);
  assert.deepEqual(calls, [
    ['list'],
    ['capabilities', 'Queue-A'],
    ['settings'],
    ['print', printRequest]
  ]);
});

test('main-window printer management service does not expose a print operation', () => {
  const service = createPrintingService({
    webContents: { async getPrintersAsync() { return []; } },
    adapterFactory: () => ({})
  });

  assert.deepEqual(Object.keys(service).sort(), [
    'getPrinterCapabilities', 'listPrinters', 'openPrinterSettings'
  ]);
  assert.equal(Object.hasOwn(service, 'print'), false);
});

test('uses the vendored shared adapter when no test factory is supplied', async () => {
  const webContents = {
    isDestroyed: () => false,
    async getPrintersAsync() { return [{ name: 'Queue-B', displayName: 'Queue B' }]; }
  };
  const service = createPrintingService({ webContents, platform: 'linux' });

  assert.deepEqual(await service.listPrinters(), [{
    systemName: 'Queue-B',
    displayName: 'Queue B',
    description: '',
    status: null,
    isDefault: false
  }]);
});

test('rejects an unavailable main-window webContents before trying to load the adapter', async () => {
  assert.throws(
    () => createPrintingService({ webContents: null }),
    /live Electron webContents/i
  );
});

test('propagates adapter errors without converting them into success states', async () => {
  const expected = new Error('printer list unavailable');
  const service = createPrintingService({
    webContents: { async getPrintersAsync() { return []; } },
    adapterFactory: () => ({
      async listPrinters() { throw expected; },
      async getPrinterCapabilities() {},
      async openPrinterSettings() {}
    })
  });

  await assert.rejects(() => service.listPrinters(), error => error === expected);
});
