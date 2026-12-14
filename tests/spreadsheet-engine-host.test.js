'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { createSpreadsheetEngineHost, MAX_REQUEST_BYTES } = require('../src/spreadsheet-engine-host');

function makeHost({
  addonExists = true,
  enabled = false,
  isPackaged = false,
  respondToCalculation = true,
  requestTimeoutMs = 120000,
  maxResultBytes = 50 * 1024 * 1024,
  resultJson = JSON.stringify({ api_version: 1, worksheets: [] })
} = {}) {
  let spawned = 0;
  let child;
  let killed = false;
  const utilityProcess = {
    fork(modulePath, args, options) {
      spawned += 1;
      child = new EventEmitter();
      child.kill = () => {
        killed = true;
        queueMicrotask(() => child.emit('exit', 1));
        return true;
      };
      child.postMessage = message => {
        if (!respondToCalculation) return;
        queueMicrotask(() => child.emit('message', {
          type: 'result',
          id: message.id,
          resultJson
        }));
      };
      queueMicrotask(() => child.emit('message', {
        type: 'ready',
        info: {
          available: true,
          name: 'Brightdesk Spreadsheet Engine',
          apiVersion: 1,
          localProcessing: true,
          networkAccess: false
        }
      }));
      return child;
    }
  };
  const fs = {
    async lstat() {
      if (!addonExists) {
        const error = new Error('missing');
        error.code = 'ENOENT';
        throw error;
      }
      return {
        isFile: () => true,
        isSymbolicLink: () => false,
        size: 100
      };
    }
  };
  const host = createSpreadsheetEngineHost({
    app: { isPackaged },
    utilityProcess,
    fs,
    path,
    dirname: path.join('/application', 'src'),
    resourcesPath: '/application/resources',
    enabled,
    requestTimeoutMs,
    maxResultBytes
  });
  return {
    host,
    get spawned() { return spawned; },
    get child() { return child; },
    get killed() { return killed; }
  };
}

test('keeps native calculation disabled until explicitly opted in', async () => {
  const setup = makeHost();
  const info = await setup.host.getInfo();

  assert.equal(info.available, false);
  assert.match(info.reason, /disabled until/i);
  assert.equal(setup.spawned, 0);
});

test('keeps native calculation disabled in packaged builds even when the development opt-in is set', async () => {
  const setup = makeHost({ enabled: true, isPackaged: true });
  const info = await setup.host.getInfo();

  assert.equal(info.available, false);
  assert.match(info.reason, /packaged builds/i);
  assert.equal(setup.spawned, 0);
});

test('reports the native calculation process as unavailable when no addon is staged', async () => {
  const setup = makeHost({ addonExists: false, enabled: true });
  const info = await setup.host.getInfo();

  assert.equal(info.available, false);
  assert.match(info.reason, /not been staged/i);
  assert.equal(setup.spawned, 0);
});

test('starts the isolated utility process once and forwards JSON calculation requests', async () => {
  const setup = makeHost({ enabled: true });
  const info = await setup.host.getInfo();
  assert.equal(info.available, true);
  assert.equal(info.apiVersion, 1);

  const result = await setup.host.calculate('{"api_version":1,"worksheets":[]}');
  assert.equal(result.available, true);
  assert.deepEqual(JSON.parse(result.resultJson), { api_version: 1, worksheets: [] });
  assert.equal(setup.spawned, 1);
  setup.host.close();
});

test('terminates a worker that exceeds its calculation time budget', async () => {
  const setup = makeHost({
    enabled: true,
    respondToCalculation: false,
    requestTimeoutMs: 20
  });
  await setup.host.getInfo();

  await assert.rejects(
    () => setup.host.calculate('{"api_version":1,"worksheets":[]}'),
    /exceeded its 1-second limit/i
  );
  assert.equal(setup.killed, true);
});

test('rejects non-string input before it reaches the utility process', async () => {
  const setup = makeHost();
  await assert.rejects(() => setup.host.calculate({ api_version: 1 }), /must be JSON text/i);
  assert.equal(setup.spawned, 0);
});

test('enforces the request byte limit before sending data to the utility process', async () => {
  const setup = makeHost();
  const oversized = 'x'.repeat(MAX_REQUEST_BYTES + 1);
  await assert.rejects(() => setup.host.calculate(oversized), /50 MiB input limit/i);
  assert.equal(setup.spawned, 0);
});


test('rejects oversized calculation result JSON and terminates the worker', async () => {
  const setup = makeHost({
    enabled: true,
    maxResultBytes: 32,
    resultJson: JSON.stringify({ api_version: 1, worksheets: [{ name: 'Sheet1', cells: [] }] })
  });
  await setup.host.getInfo();

  await assert.rejects(
    () => setup.host.calculate('{"api_version":1,"worksheets":[]}'),
    /32-byte output limit/i
  );
  assert.equal(setup.killed, true);
});


test('measures calculation result limits in UTF-8 bytes rather than JavaScript string length', async () => {
  const setup = makeHost({
    enabled: true,
    maxResultBytes: 32,
    resultJson: JSON.stringify({ value: '€'.repeat(12) })
  });
  await setup.host.getInfo();

  await assert.rejects(
    () => setup.host.calculate('{"api_version":1,"worksheets":[]}'),
    /32-byte output limit/i
  );
  assert.equal(setup.killed, true);
});
