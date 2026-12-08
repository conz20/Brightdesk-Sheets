'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const asar = require('@electron/asar');

const REQUIRED_PACKAGED_FILES = Object.freeze([
  'package.json',
  'src/main.js',
  'src/preload.js',
  'src/index.html',
  'src/brightdesk-email-mailto.js',
  'src/brightdesk-email-main.js',
  'src/brightdesk-email.mjs',
  'src/brightdesk-email.css',
  'src/vendor/brightdesk-design-system/email.js',
  'src/vendor/brightdesk-design-system/email.css',
  'src/vendor/brightdesk-design-system/UPSTREAM.json'
]);

function normalizeArchivePath(value) {
  let relative = String(value).split(String.fromCharCode(92)).join('/');
  while (relative.startsWith('/')) relative = relative.slice(1);
  return '/' + relative;
}

function toPlatformArchivePath(relativePath) {
  return path.join(...relativePath.split('/'));
}

function gitBlobSha(value) {
  const source = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
  const bytes = Buffer.from(source.split('\r\n').join('\n'), 'utf8');
  const header = Buffer.from('blob ' + bytes.length + '\0');
  return crypto.createHash('sha1').update(header).update(bytes).digest('hex');
}

function findAppArchives(root) {
  const found = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && entry.name === 'app.asar') found.push(fullPath);
    }
  };
  visit(root);
  return found.sort();
}

function readArchiveFile(archivePath, relativePath) {
  try {
    return asar.extractFile(archivePath, toPlatformArchivePath(relativePath));
  } catch {
    throw new Error('Packaged Electron archive is missing ' + relativePath + '.');
  }
}

function verifyPackagedEmailApp({ appDirectory, productId = 'sheets' }) {
  if (productId !== 'sheets') {
    throw new Error('This packaged Email verification currently targets the approved Sheets product.');
  }
  if (typeof appDirectory !== 'string' || !fs.existsSync(appDirectory)
    || !fs.statSync(appDirectory).isDirectory()) {
    throw new Error('A built Brightdesk Sheets application directory is required.');
  }

  const archives = findAppArchives(appDirectory);
  if (archives.length !== 1) {
    throw new Error('Expected exactly one packaged app.asar under the Sheets build directory; found ' + archives.length + '.');
  }

  const archivePath = archives[0];
  const listed = new Set(asar.listPackage(archivePath, { isPack: false }).map(normalizeArchivePath));
  const missing = REQUIRED_PACKAGED_FILES.filter(file => !listed.has('/' + file));
  if (missing.length) {
    throw new Error('Packaged Brightdesk Sheets app is missing required files: ' + missing.join(', ') + '.');
  }

  const packageJson = JSON.parse(readArchiveFile(archivePath, 'package.json').toString('utf8'));
  if (packageJson.brightdeskAppId !== productId) {
    throw new Error('Packaged app ID does not match the selected Brightdesk product.');
  }

  const main = readArchiveFile(archivePath, 'src/main.js').toString('utf8');
  const preload = readArchiveFile(archivePath, 'src/preload.js').toString('utf8');
  const html = readArchiveFile(archivePath, 'src/index.html').toString('utf8');
  const emailModule = readArchiveFile(archivePath, 'src/brightdesk-email.mjs').toString('utf8');
  if (!main.includes('createDefaultMailHandoff')
    || !main.includes("email:open-default-mail")) {
    throw new Error('Packaged main process is missing the trusted default-mail IPC handler.');
  }
  if (!preload.includes("openDefaultMailApp: payload => ipcRenderer.invoke('email:open-default-mail', payload)")) {
    throw new Error('Packaged preload is missing the narrow default-mail bridge.');
  }
  if (!html.includes('id="brightdesk-email-open"')
    || !html.includes('id="brightdesk-email-dialog"')
    || !html.includes('The current Brightdesk file is not attached.')) {
    throw new Error('Packaged Sheets HTML is missing the Email action or attachment boundary notice.');
  }
  if (!emailModule.includes("window.brightdesk?.launchAppId === 'sheets'")
    || /https?:\/\//i.test(emailModule)) {
    throw new Error('Packaged Email module is not Sheets-scoped or contains a remote URL dependency.');
  }

  const manifest = JSON.parse(readArchiveFile(
    archivePath,
    'src/vendor/brightdesk-design-system/UPSTREAM.json'
  ).toString('utf8'));
  const component = readArchiveFile(archivePath, 'src/vendor/brightdesk-design-system/email.js');
  const stylesheet = readArchiveFile(archivePath, 'src/vendor/brightdesk-design-system/email.css');
  if (manifest.upstreamRepository !== 'conz20/Brightdesk-Design-System') {
    throw new Error('Packaged Email composer upstream repository mismatch.');
  }
  const componentRecord = manifest.files?.['email.js'];
  if (!componentRecord || componentRecord.gitBlobSha !== gitBlobSha(component)) {
    throw new Error('Email component hash mismatch.');
  }
  const stylesheetRecord = manifest.files?.['email.css'];
  if (!stylesheetRecord || stylesheetRecord.gitBlobSha !== gitBlobSha(stylesheet)) {
    throw new Error('Email stylesheet hash mismatch.');
  }
  if (componentRecord.testedSnapshotCommit !== '0d238c4645876450d30c942fbbbaa894455242dd') {
    throw new Error('Email component tested snapshot mismatch.');
  }
  if (!component.toString('utf8').includes('createEmailComposer')) {
    throw new Error('Packaged Design-System Email composer export is missing.');
  }

  return {
    productId,
    archivePath,
    verifiedFileCount: REQUIRED_PACKAGED_FILES.length,
    emailComponentBlobSha: gitBlobSha(component),
    emailStylesheetBlobSha: gitBlobSha(stylesheet)
  };
}

if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'release', 'apps', 'sheets'));
  const productId = process.argv[3] || 'sheets';
  try {
    const result = verifyPackagedEmailApp({ appDirectory: root, productId });
    console.log('Verified packaged Brightdesk Sheets ASAR: ' + path.relative(root, result.archivePath));
    console.log('Verified ' + result.verifiedFileCount + ' packaged app files, trusted mail IPC and pinned Email source hashes.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  REQUIRED_PACKAGED_FILES,
  normalizeArchivePath,
  toPlatformArchivePath,
  gitBlobSha,
  verifyPackagedEmailApp
};
