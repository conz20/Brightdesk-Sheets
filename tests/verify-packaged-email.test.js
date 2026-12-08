'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const asar = require('@electron/asar');
const { gitBlobSha, normalizeArchivePath, verifyPackagedEmailApp } = require('../scripts/verify-packaged-email');

async function createFixture({ productId = 'sheets', badHash = false, badStylesheetHash = false, missing = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-email-asar-'));
  const source = path.join(root, 'source');
  const appDirectory = path.join(root, 'unpacked');
  const archive = path.join(appDirectory, 'resources', 'app.asar');
  const write = (name, value) => {
    const file = path.join(source, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  };
  write('package.json', JSON.stringify({ brightdeskAppId: productId }));
  write('src/main.js', "createDefaultMailHandoff ipcMain.handle('email:open-default-mail')");
  write('src/preload.js', "openDefaultMailApp: payload => ipcRenderer.invoke('email:open-default-mail', payload)");
  write('src/index.html', 'id="brightdesk-email-open" id="brightdesk-email-dialog" The current Brightdesk file is not attached.');
  write('src/brightdesk-email-mailto.js', 'module.exports = {};');
  write('src/brightdesk-email-main.js', 'module.exports = {};');
  write('src/brightdesk-email.mjs', "window.brightdesk?.launchAppId === 'sheets'");
  write('src/brightdesk-email.css', '.brightdesk-email-dialog {}');
  const component = Buffer.from('export function createEmailComposer() {}');
  const stylesheet = Buffer.from('.bd-email-composer {}');
  write('src/vendor/brightdesk-design-system/email.js', component);
  write('src/vendor/brightdesk-design-system/email.css', stylesheet);
  write('src/vendor/brightdesk-design-system/UPSTREAM.json', JSON.stringify({
    upstreamRepository: 'conz20/Brightdesk-Design-System',
    files: {
      'email.js': {
        testedSnapshotCommit: '0d238c4645876450d30c942fbbbaa894455242dd',
        gitBlobSha: badHash ? '0'.repeat(40) : gitBlobSha(component)
      },
      'email.css': { gitBlobSha: badStylesheetHash ? '0'.repeat(40) : gitBlobSha(stylesheet) }
    }
  }));
  if (missing) fs.rmSync(path.join(source, 'src/brightdesk-email.mjs'));
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  await asar.createPackage(source, archive);
  return { root, appDirectory };
}

test('ASAR path normalization accepts Windows and POSIX paths', () => {
  assert.equal(normalizeArchivePath('\\src\\main.js'), '/src/main.js');
  assert.equal(normalizeArchivePath('/src/main.js'), '/src/main.js');
});

test('packaged verifier confirms product Email IPC/UI and pinned source hashes', async () => {
  const fixture = await createFixture();
  try {
    const result = verifyPackagedEmailApp({ appDirectory: fixture.appDirectory, productId: 'sheets' });
    assert.equal(result.verifiedFileCount, 11);
  } finally {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('packaged verifier rejects missing Email module and source hash drift', async () => {
  const missing = await createFixture({ missing: true });
  try {
    assert.throws(
      () => verifyPackagedEmailApp({ appDirectory: missing.appDirectory, productId: 'sheets' }),
      /missing required files/
    );
  } finally {
    fs.rmSync(missing.root, { recursive: true, force: true });
  }
  const drift = await createFixture({ badHash: true });
  try {
    assert.throws(
      () => verifyPackagedEmailApp({ appDirectory: drift.appDirectory, productId: 'sheets' }),
      /Email component hash mismatch/
    );
  } finally {
    fs.rmSync(drift.root, { recursive: true, force: true });
  }

  const stylesheetDrift = await createFixture({ badStylesheetHash: true });
  try {
    assert.throws(
      () => verifyPackagedEmailApp({ appDirectory: stylesheetDrift.appDirectory, productId: 'sheets' }),
      /Email stylesheet hash mismatch/
    );
  } finally {
    fs.rmSync(stylesheetDrift.root, { recursive: true, force: true });
  }
});
