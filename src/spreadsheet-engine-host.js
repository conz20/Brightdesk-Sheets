'use strict';

const MAX_REQUEST_BYTES = 50 * 1024 * 1024;
const MAX_RESULT_BYTES = 50 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 120000;
const STARTUP_TIMEOUT_MS = 10000;

function createSpreadsheetEngineHost({
  app,
  utilityProcess,
  fs,
  path,
  dirname,
  resourcesPath,
  enabled = false,
  requestTimeoutMs = REQUEST_TIMEOUT_MS,
  startupTimeoutMs = STARTUP_TIMEOUT_MS,
  maxResultBytes = MAX_RESULT_BYTES
}) {
  if (!app || !utilityProcess || !fs || !path || !dirname) {
    throw new TypeError('The spreadsheet engine host requires Electron, filesystem and path services.');
  }

  if (!Number.isSafeInteger(maxResultBytes) || maxResultBytes < 1 || maxResultBytes > MAX_RESULT_BYTES) {
    throw new RangeError('The spreadsheet result byte limit must be between 1 byte and 50 MiB.');
  }

  let child = null;
  let startupPromise = null;
  let workerInfo = null;
  let nextRequestId = 1;
  const pending = new Map();

  function unavailable(reason) {
    return {
      available: false,
      name: 'Brightdesk Spreadsheet Engine',
      apiVersion: 1,
      localProcessing: true,
      networkAccess: false,
      reason
    };
  }

  async function findAddonPath() {
    const root = app.isPackaged
      ? path.join(resourcesPath || '', 'native', 'brightdesk_spreadsheet_native.node')
      : path.join(dirname, '..', 'native', 'brightdesk_spreadsheet_native.node');
    try {
      const details = await fs.lstat(root);
      if (!details.isFile() || details.isSymbolicLink() || details.size < 1) return null;
      return root;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
      throw error;
    }
  }

  function rejectPending(error) {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    pending.clear();
  }

  function unwrapMessage(rawMessage) {
    return rawMessage && typeof rawMessage === 'object' && 'data' in rawMessage
      ? rawMessage.data
      : rawMessage;
  }

  function onWorkerMessage(rawMessage) {
    const message = unwrapMessage(rawMessage);
    if (!message || typeof message !== 'object') return;

    if (message.type === 'ready') {
      workerInfo = message.info && message.info.available === true
        ? message.info
        : unavailable(message.info?.reason || 'The native addon could not be loaded.');
      return;
    }

    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.type === 'result' && typeof message.resultJson === 'string') {
      const resultBytes = Buffer.byteLength(message.resultJson, 'utf8');
      if (resultBytes > maxResultBytes) {
        const error = new RangeError(
          'The spreadsheet result exceeds the ' + maxResultBytes + '-byte output limit.'
        );
        const activeChild = child;
        child = null;
        workerInfo = unavailable(error.message);
        entry.reject(error);
        rejectPending(error);
        if (activeChild) activeChild.kill();
        return;
      }
      entry.resolve({ available: true, resultJson: message.resultJson });
    } else {
      entry.reject(new Error(typeof message.error === 'string' ? message.error : 'The spreadsheet calculation process failed.'));
    }
  }

  async function ensureWorker() {
    if (app.isPackaged) {
      workerInfo = unavailable('Native calculation is disabled in packaged builds until formula-parity and platform acceptance tests are approved.');
      return null;
    }
    if (!enabled) {
      workerInfo = unavailable('Native calculation is disabled until Brightdesk Sheets formula-parity tests are approved.');
      return null;
    }
    if (workerInfo?.available === true && child) return workerInfo;
    if (workerInfo?.available === false) return null;
    if (startupPromise) return startupPromise;

    startupPromise = (async () => {
      const addonPath = await findAddonPath();
      if (!addonPath) {
        workerInfo = unavailable('The native addon has not been staged in this application build.');
        return null;
      }

      workerInfo = null;
      const workerPath = path.join(dirname, 'spreadsheet-engine-worker.js');
      child = utilityProcess.fork(workerPath, [], {
        env: {
          ...process.env,
          BRIGHTDESK_SPREADSHEET_NATIVE_MODULE: addonPath
        },
        serviceName: 'Brightdesk Spreadsheet Calculation'
      });
      const activeChild = child;

      const ready = new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        };
        const timer = setTimeout(() => {
          finish(null);
          activeChild.kill();
        }, startupTimeoutMs);

        activeChild.on('message', raw => {
          const message = unwrapMessage(raw);
          onWorkerMessage(message);
          if (message?.type === 'ready') finish(workerInfo?.available ? workerInfo : null);
        });
        activeChild.on('error', error => {
          workerInfo = unavailable(error.message || 'The calculation process could not start.');
          finish(null);
        });
        activeChild.on('exit', code => {
          if (child === activeChild) child = null;
          if (workerInfo?.available) rejectPending(new Error('The spreadsheet calculation process exited.'));
          workerInfo = unavailable('The spreadsheet calculation process exited with code ' + code + '.');
          finish(null);
        });
      });

      const info = await ready;
      if (!info && child === activeChild) {
        activeChild.kill();
        child = null;
      }
      return info;
    })();

    try {
      return await startupPromise;
    } finally {
      startupPromise = null;
    }
  }

  async function getInfo() {
    return (await ensureWorker()) || workerInfo || unavailable('The native addon is not available in this build.');
  }

  async function calculate(requestJson) {
    if (typeof requestJson !== 'string') throw new TypeError('The spreadsheet request must be JSON text.');
    if (Buffer.byteLength(requestJson, 'utf8') > MAX_REQUEST_BYTES) {
      throw new RangeError('The spreadsheet request exceeds the 50 MiB input limit.');
    }

    const info = await ensureWorker();
    if (!info?.available || !child) {
      return { available: false, reason: info?.reason || 'The native addon is not available in this build.' };
    }

    const id = nextRequestId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error('The spreadsheet calculation exceeded its ' +
          Math.max(1, Math.ceil(requestTimeoutMs / 1000)) + '-second limit.');
        const activeChild = child;
        child = null;
        workerInfo = unavailable(error.message);
        if (activeChild) activeChild.kill();
        rejectPending(error);
      }, requestTimeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        child.postMessage({ type: 'calculate', id, requestJson });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  }

  function close() {
    if (child) child.kill();
    child = null;
    workerInfo = null;
    rejectPending(new Error('The spreadsheet calculation process was closed.'));
  }

  return { getInfo, calculate, close };
}

module.exports = { createSpreadsheetEngineHost, MAX_REQUEST_BYTES, MAX_RESULT_BYTES };
