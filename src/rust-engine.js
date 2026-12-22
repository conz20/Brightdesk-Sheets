'use strict';

const path = require('node:path');
const { assertWholeNativeFile } = require('./native-file-check');

let nativeEngine = null;
let nativeLoadFailure = null;

try {
  const file = path.resolve(__dirname, '..', 'native', 'brightdesk_engine.node');
  assertWholeNativeFile(file);
  const candidate = require(file);
  if (typeof candidate.engineInfo !== 'function' || typeof candidate.parseDelimited !== 'function') {
    throw new Error('The Brightdesk Sheets native engine is missing a required export.');
  }
  nativeEngine = candidate;
} catch (error) {
  nativeLoadFailure = error;
}

if (!nativeEngine && process.env.BRIGHTDESK_REQUIRE_NATIVE_ENGINE === '1') {
  const error = new Error('Brightdesk Sheets requires its Rust native engine, but the module could not be loaded.');
  error.cause = nativeLoadFailure;
  throw error;
}

module.exports = Object.freeze({
  get available() {
    return Boolean(nativeEngine);
  },
  engineInfo() {
    return nativeEngine
      ? { engine: nativeEngine.engineInfo(), native: true, fallback: false }
      : {
          engine: 'Brightdesk Sheets JavaScript CSV parser',
          native: false,
          fallback: true,
          fallbackReason: nativeLoadFailure?.code || 'NATIVE_MODULE_UNAVAILABLE'
        };
  },
  parseDelimited(text, delimiter) {
    if (!nativeEngine) throw new Error('The Rust CSV parser is not available.');
    return nativeEngine.parseDelimited(text, delimiter);
  }
});
