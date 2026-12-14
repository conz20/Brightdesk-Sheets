'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifySystemFontHelperPackaging } = require('../scripts/verify-system-font-helper-packaging');

function createPackagedResources(t, platform) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-sheets-font-helper-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const names = {
    win: 'brightdesk-directwrite-discovery.exe',
    mac: 'brightdesk-font-discovery',
    linux: 'brightdesk-fontconfig-discovery'
  };
  const resources = platform === 'mac'
    ? path.join(root, 'Brightdesk Sheets.app', 'Contents', 'Resources')
    : path.join(root, 'Brightdesk Sheets', 'resources');
  const helper = path.join(resources, 'native', 'system-font-discovery', names[platform]);
  fs.mkdirSync(path.dirname(helper), { recursive: true });
  fs.writeFileSync(path.join(resources, 'app.asar'), 'archive');
  fs.writeFileSync(helper, 'native helper');
  if (platform !== 'win') fs.chmodSync(helper, 0o755);
  return { root, resources, helper };
}

test('verifies the Windows DirectWrite helper beside the packaged archive', t => {
  const { root, resources, helper } = createPackagedResources(t, 'win');
  const result = verifySystemFontHelperPackaging({ platform: 'win', releaseRoot: root, expectedBundles: 1 });
  assert.deepEqual(result.resourcesDirectories, [resources]);
  assert.equal(result.verifiedHelpers[0].helperPath, helper);
});

test('verifies the macOS universal Core Text helper with both architecture slices', t => {
  const { root, resources, helper } = createPackagedResources(t, 'mac');
  const result = verifySystemFontHelperPackaging({
    platform: 'mac',
    releaseRoot: root,
    expectedBundles: 1,
    inspectArchitectures(file) {
      assert.equal(file, helper);
      return ['arm64', 'x86_64'];
    }
  });
  assert.deepEqual(result.resourcesDirectories, [resources]);
  assert.deepEqual(result.verifiedHelpers[0].architectures, ['arm64', 'x86_64']);
});

test('verifies an executable Linux Fontconfig helper beside the packaged archive', t => {
  const { root, resources, helper } = createPackagedResources(t, 'linux');
  const result = verifySystemFontHelperPackaging({ platform: 'linux', releaseRoot: root, expectedBundles: 1 });
  assert.deepEqual(result.resourcesDirectories, [resources]);
  assert.equal(result.verifiedHelpers[0].helperPath, helper);
});

test('rejects a missing helper from a packaged Brightdesk Sheets resource directory', t => {
  const { root, helper } = createPackagedResources(t, 'win');
  fs.rmSync(helper);
  assert.throws(() => verifySystemFontHelperPackaging({ platform: 'win', releaseRoot: root }), /helper is missing/i);
});
