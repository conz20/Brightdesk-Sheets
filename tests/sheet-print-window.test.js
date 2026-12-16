'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { submitSheetPrint } = require('../src/sheet-print-window');

function fixture({ printResult = { status: 'submitted' }, printError = null } = {}) {
  const calls = { options: null, url: '', printedWith: null, closed: false, contents: {} };
  class FakeBrowserWindow {
    constructor(options) {
      calls.options = options;
      this.webContents = calls.contents;
    }
    async loadFile(filePath) { calls.filePath = filePath; calls.html = await fs.readFile(filePath, 'utf8'); }
    isDestroyed() { return false; }
    close() { calls.closed = true; }
    destroy() { calls.destroyed = true; }
  }
  const serviceFactory = ({ webContents, allowPrint }) => {
    assert.equal(webContents, calls.contents);
    assert.equal(allowPrint, true);
    return {
      async print(request) {
        calls.printedWith = request;
        if (printError) throw printError;
        return printResult;
      }
    };
  };
  return { calls, BrowserWindow: FakeBrowserWindow, serviceFactory };
}

const document = {
  title: 'Sales',
  subtitle: 'Sheet1',
  columns: 1,
  rows: [{ number: 1, cells: [{ text: '100' }] }]
};

test('worksheet printing uses a separate sandboxed BrowserWindow, never the app window', async () => {
  const state = fixture();
  const mainContents = {};

  const result = await submitSheetPrint({
    BrowserWindow: state.BrowserWindow,
    createPrintingService: state.serviceFactory,
    shell: {},
    platform: 'darwin',
    appWebContents: mainContents,
    request: { pageSize: 'A4' },
    document
  });

  assert.deepEqual(result, { status: 'submitted' });
  assert.notEqual(state.calls.contents, mainContents);
  assert.equal(state.calls.options.show, false);
  assert.equal(state.calls.options.webPreferences.contextIsolation, true);
  assert.equal(state.calls.options.webPreferences.nodeIntegration, false);
  assert.equal(state.calls.options.webPreferences.sandbox, true);
  assert.match(state.calls.html, /<table/);
  assert.equal(state.calls.html.includes('http://'), false);
  assert.deepEqual(state.calls.printedWith, {
    orientation: 'portrait',
    color: true,
    duplex: 'simplex',
    copies: 1,
    printBackground: false,
    pageSize: 'A4'
  });
  assert.equal(state.calls.destroyed, true);
  await assert.rejects(() => fs.access(state.calls.filePath));
});

test('dedicated print window is destroyed when print submission fails', async () => {
  const state = fixture({ printError: new Error('print failed') });

  await assert.rejects(() => submitSheetPrint({
    BrowserWindow: state.BrowserWindow,
    createPrintingService: state.serviceFactory,
    shell: {},
    platform: 'linux',
    request: { pageSize: 'A4' },
    document
  }), /print failed/);

  assert.equal(state.calls.destroyed, true);
});

test('invalid print settings are rejected before creating a temporary print window', async () => {
  let created = false;
  class FakeBrowserWindow {
    constructor() { created = true; }
  }

  await assert.rejects(() => submitSheetPrint({
    BrowserWindow: FakeBrowserWindow,
    createPrintingService: () => ({ print: async () => ({ status: 'submitted' }) }),
    shell: {},
    platform: 'darwin',
    request: { orientation: 'diagonal' },
    document
  }), /orientation must be portrait or landscape/i);

  assert.equal(created, false);
});

test('invalid document data is rejected before creating a print window', async () => {
  let created = false;
  class FakeBrowserWindow {
    constructor() { created = true; }
  }

  await assert.rejects(() => submitSheetPrint({
    BrowserWindow: FakeBrowserWindow,
    createPrintingService: () => ({ print: async () => ({ status: 'submitted' }) }),
    shell: {},
    platform: 'win32',
    request: {},
    document: null
  }), /document object/i);

  assert.equal(created, false);
});
