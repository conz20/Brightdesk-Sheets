'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getUpdaterPreferences } = require('../src/update-policy');

const root = path.resolve(__dirname, '..');

test('Electron updater always waits for explicit customer download and install actions', () => {
  assert.deepEqual(getUpdaterPreferences(), {
    autoDownload: false,
    autoInstallOnAppQuit: false, requestHeaders: { 'x-user-staging-id': 'none' }
  });
});

test('main process applies safe updater preferences and never enables background updates', () => {
  const main = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
  assert.match(main, /Object\.assign\(autoUpdater, getUpdaterPreferences\(\)\)/);
  assert.doesNotMatch(main, /autoUpdater\.autoDownload\s*=\s*true/);
  assert.doesNotMatch(main, /autoUpdater\.autoInstallOnAppQuit\s*=\s*true/);
});

test('customer update controls use translations for download, installation and progress', () => {
  const ui = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  for (const key of [
    'common.updateDownload',
    'common.updateInstall',
    'common.updateDownloadStarting',
    'common.updateInstallStarting',
    'common.updateActionFailed'
  ]) assert.ok(ui.includes(`t('${key}')`), `missing translated UI key: ${key}`);
});

test('all supported bundled UI languages include every update action translation', () => {
  for (const locale of ['en-AU', 'de-DE', 'es-ES', 'fr-FR']) {
    const file = path.join(root, 'src', 'languages', `${locale}.json`);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const key of [
      'common.updateDownload',
      'common.updateInstall',
      'common.updateDownloadStarting',
      'common.updateInstallStarting',
      'common.updateActionFailed'
    ]) {
      assert.equal(typeof data.translations[key], 'string', `${locale} is missing ${key}`);
      assert.ok(data.translations[key].trim(), `${locale} has an empty value for ${key}`);
    }
  }
});

test('the UI requires a separate click to download and install an available update', () => {
  const ui = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  assert.match(ui, /updateState\.status === 'available'[\s\S]*window\.brightdesk\.downloadUpdate\(\)/);
  assert.match(ui, /updateState\.status === 'downloaded'[\s\S]*window\.brightdesk\.installUpdate\(\)/);
});
