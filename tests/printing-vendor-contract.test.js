'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const vendorDirectory = path.join(root, 'src/vendor/brightdesk-printing');
const provenancePath = path.join(vendorDirectory, 'UPSTREAM.json');

test('vendored Printing files match the pinned upstream Git blobs', () => {
  const provenance = JSON.parse(fs.readFileSync(provenancePath, 'utf8'));

  assert.equal(provenance.repository, 'conz20/Brightdesk-Printing');
  assert.equal(provenance.commit, 'ea52753202c59845daf777a54d3728045242be4e');
  assert.equal(provenance.packageVersion, '0.1.0');
  assert.equal(provenance.license, 'MIT');
  assert.ok(provenance.files && typeof provenance.files === 'object');

  for (const [relativePath, record] of Object.entries(provenance.files)) {
    const absolutePath = path.join(vendorDirectory, relativePath);
    const source = fs.readFileSync(absolutePath);
    const header = Buffer.from('blob ' + source.length + '\0');
    const actual = createHash('sha1').update(Buffer.concat([header, source])).digest('hex');
    assert.equal(actual, record.gitBlobSha, relativePath + ' must match its upstream Git blob');
  }
});

test('vendored Printing entrypoint loads the shared Electron adapter locally', async () => {
  const printing = await import(path.join(vendorDirectory, 'index.mjs'));
  assert.equal(typeof printing.createElectronPrintAdapter, 'function');
  assert.equal(typeof printing.PrintingError, 'function');
});

test('shared print adapter lists configured operating-system queues without rewriting queue IDs', async () => {
  const { createElectronPrintAdapter } = await import(path.join(vendorDirectory, 'index.mjs'));
  const webContents = {
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [
        {
          name: 'Office_Printer 1',
          displayName: 'Office Printer',
          description: 'Main office queue',
          status: 0,
          isDefault: true
        }
      ];
    },
    print() {
      throw new Error('This test does not submit a print job.');
    }
  };
  const adapter = createElectronPrintAdapter(webContents, { platform: 'linux' });
  const printers = await adapter.listPrinters();

  assert.deepEqual(printers, [{
    systemName: 'Office_Printer 1',
    displayName: 'Office Printer',
    description: 'Main office queue',
    status: 0,
    isDefault: true
  }]);
});

test('shared print adapter returns an unknown capability report when OS details are unavailable', async () => {
  const { createElectronPrintAdapter } = await import(path.join(vendorDirectory, 'index.mjs'));
  const webContents = {
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [{ name: 'Queue-A', displayName: 'Queue A', options: {} }];
    }
  };
  const adapter = createElectronPrintAdapter(webContents, {
    platform: 'linux',
    runCapabilityCommand: async () => { throw new Error('lpoptions unavailable'); }
  });
  const report = await adapter.getPrinterCapabilities('Queue-A');

  assert.equal(report.systemName, 'Queue-A');
  assert.equal(report.completeness, 'unknown');
  assert.equal(report.capabilities.color, null);
  assert.deepEqual(report.capabilities.duplex, { supported: null, modes: null });
});

test('shared print adapter submits only to an available selected queue using the visible OS dialog', async () => {
  const { createElectronPrintAdapter } = await import(path.join(vendorDirectory, 'index.mjs'));
  let submittedOptions;
  const webContents = {
    isDestroyed: () => false,
    async getPrintersAsync() {
      return [{ name: 'Queue-A', displayName: 'Queue A' }];
    },
    print(options, callback) {
      submittedOptions = options;
      callback(true);
    }
  };
  const adapter = createElectronPrintAdapter(webContents, { platform: 'linux' });
  const result = await adapter.print({
    printerName: 'Queue-A',
    orientation: 'landscape',
    copies: 2,
    duplex: 'longEdge'
  });

  assert.equal(submittedOptions.silent, false);
  assert.equal(submittedOptions.landscape, true);
  assert.equal(submittedOptions.copies, 2);
  assert.equal(submittedOptions.deviceName, 'Queue-A');
  assert.deepEqual(result, { status: 'submitted', requestedPrinterName: 'Queue-A' });
});

test('shared print adapter refuses a printer queue that disappeared after selection', async () => {
  const { createElectronPrintAdapter, PrintingError } = await import(path.join(vendorDirectory, 'index.mjs'));
  const webContents = {
    isDestroyed: () => false,
    async getPrintersAsync() { return []; },
    print() { throw new Error('must not submit to a fallback queue'); }
  };
  const adapter = createElectronPrintAdapter(webContents, { platform: 'linux' });

  await assert.rejects(
    () => adapter.print({ printerName: 'Removed-Queue' }),
    error => error instanceof PrintingError && error.code === 'PRINTER_NOT_FOUND'
  );
});

test('printing host service exposes discovery and settings, but not an unprepared window print action', () => {
  const { createPrintingService } = require('../src/printing-service');
  const service = createPrintingService({
    webContents: { getPrintersAsync: async () => [] },
    shell: {},
    adapterFactory: () => ({})
  });

  assert.deepEqual(Object.keys(service).sort(), [
    'getPrinterCapabilities',
    'listPrinters',
    'openPrinterSettings'
  ]);
  assert.equal(service.print, undefined);
});
