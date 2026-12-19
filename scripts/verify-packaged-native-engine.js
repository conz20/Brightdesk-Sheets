#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
const APP_ID = manifest.brightdeskAppId;
const PRODUCT_LABELS = Object.freeze({ sheets: 'Sheets', database: 'Database' });
const PRODUCT_NAME = PRODUCT_LABELS[APP_ID] ? `Brightdesk ${PRODUCT_LABELS[APP_ID]}` : null;
const PLATFORM = process.argv[2];
const EXPECTED_ENGINE_PREFIX = `Brightdesk ${PRODUCT_NAME?.replace(/^Brightdesk /, '')} Rust CSV Engine `;

const platformDirectories = {
  win: ['win-unpacked', 'resources'],
  mac: ['mac-universal', `${PRODUCT_NAME}.app`, 'Contents', 'Resources'],
  linux: ['linux-unpacked', 'resources']
};

function packagedAddonPath(platform) {
  const directories = platformDirectories[platform];
  if (!directories) throw new Error('Choose win, mac or linux.');
  const appOutput = path.join(root, 'release', 'apps', APP_ID);
  return path.join(
    appOutput,
    ...directories,
    'app.asar.unpacked',
    'native',
    'brightdesk_engine.node'
  );
}

function verifyPackagedNativeEngine(platform = PLATFORM) {
  if (!APP_ID || !PRODUCT_NAME) throw new Error('The standalone product identity is missing.');
  const addonPath = packagedAddonPath(platform);
  if (!fs.existsSync(addonPath) || !fs.statSync(addonPath).isFile()) {
    throw new Error(`The packaged ${PRODUCT_NAME} Rust addon is missing: ${addonPath}`);
  }

  // Load the native module from the actual app.asar.unpacked location. This
  // verifies Electron Builder's native-addon packaging path, not just target/.
  const nativeEngine = require(addonPath);
  assert.equal(typeof nativeEngine.engineInfo, 'function');
  assert.equal(typeof nativeEngine.parseDelimited, 'function');
  assert.ok(
    nativeEngine.engineInfo().startsWith(EXPECTED_ENGINE_PREFIX),
    'The packaged addon must report this product’s Rust engine identity.'
  );

  // This synthetic fixture is processed entirely locally. It exercises quotes,
  // embedded delimiters and CRLF without reading or transmitting customer data.
  const source = 'Name,Note\r\nAda,"hello, world"\r\nSam,"said ""hi"""';
  const parsed = nativeEngine.parseDelimited(source, ',');
  assert.deepEqual(parsed, [
    ['Name', 'Note'],
    ['Ada', 'hello, world'],
    ['Sam', 'said "hi"']
  ]);

  console.log(`Verified packaged ${PRODUCT_NAME} Rust addon on ${platform}: ${path.relative(root, addonPath)}`);
  console.log('Native engine identity:', nativeEngine.engineInfo());
  return { addonPath, engine: nativeEngine.engineInfo(), parsedRows: parsed.length };
}

if (require.main === module) {
  try {
    verifyPackagedNativeEngine();
  } catch (error) {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  }
}

module.exports = { packagedAddonPath, verifyPackagedNativeEngine };
