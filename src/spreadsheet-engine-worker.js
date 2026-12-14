'use strict';

let engine = null;
let startupInfo;

try {
  const modulePath = process.env.BRIGHTDESK_SPREADSHEET_NATIVE_MODULE;
  if (!modulePath) throw new Error('The native spreadsheet module path was not supplied.');
  engine = require(modulePath);
  const info = engine.spreadsheetEngineInfo();
  startupInfo = {
    available: true,
    name: info.name,
    apiVersion: info.apiVersion,
    localProcessing: info.localProcessing === true,
    networkAccess: info.networkAccess === true
  };
} catch (error) {
  startupInfo = {
    available: false,
    name: 'Brightdesk Spreadsheet Engine',
    apiVersion: 1,
    localProcessing: true,
    networkAccess: false,
    reason: error.message || 'The native spreadsheet addon could not be loaded.'
  };
}

process.parentPort.postMessage({ type: 'ready', info: startupInfo });

process.parentPort.on('message', event => {
  const message = event?.data ?? event;
  if (!message || message.type !== 'calculate' || !Number.isSafeInteger(message.id) ||
      typeof message.requestJson !== 'string') return;

  if (!engine || startupInfo.available !== true) {
    process.parentPort.postMessage({
      type: 'error',
      id: message.id,
      error: startupInfo.reason || 'The native spreadsheet addon is unavailable.'
    });
    return;
  }

  try {
    const resultJson = engine.calculateWorkbook(message.requestJson);
    process.parentPort.postMessage({ type: 'result', id: message.id, resultJson });
  } catch (error) {
    process.parentPort.postMessage({
      type: 'error',
      id: message.id,
      error: error.message || 'Spreadsheet calculation failed.'
    });
  }
});
