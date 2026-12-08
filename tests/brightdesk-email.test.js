'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { buildDefaultMailto } = require('../src/brightdesk-email-mailto');
const { createDefaultMailHandoff } = require('../src/brightdesk-email-main');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const gitBlobSha = value => {
  const bytes = Buffer.from(String(value).split('\r\n').join('\n'), 'utf8');
  const header = Buffer.from('blob ' + bytes.length + '\0');
  return crypto.createHash('sha1').update(header).update(bytes).digest('hex');
};

test('mailto builder validates recipients, encodes reserved punctuation and bounds payloads', () => {
  const result = buildDefaultMailto({
    to: [{ address: 'reader@example.com' }],
    cc: [{ address: 'copy@example.com' }],
    bcc: [{ address: 'blind@example.com' }],
    subject: 'Quarterly report',
    textBody: 'Please review.'
  });
  assert.equal(result.ok, true);
  assert.match(result.url, /^mailto:reader@example\.com\?/);
  assert.match(result.url, /cc=copy%40example\.com/);
  assert.match(result.url, /bcc=blind%40example\.com/);
  assert.equal(buildDefaultMailto({ to: [{ address: 'bad@@example.com' }] }).code, 'EMAIL_INVALID_ADDRESS');
  assert.equal(buildDefaultMailto({
    to: [{ address: 'reader@example.com' }],
    subject: 'Report\r\nBcc:attacker@example.com'
  }).code, 'EMAIL_INVALID_HEADER');
  assert.equal(buildDefaultMailto({
    to: [{ address: 'reader@example.com' }],
    accessToken: 'secret'
  }).code, 'EMAIL_UNSUPPORTED_FIELD');
  assert.equal(buildDefaultMailto({
    to: [{ address: 'reader@example.com' }],
    textBody: 'x'.repeat(5001)
  }).code, 'EMAIL_MESSAGE_TOO_LONG');
  const reserved = buildDefaultMailto({
    to: [{ address: 'reader?subject=bad#fragment@example.com' }]
  });
  assert.equal(reserved.ok, true);
  assert.match(reserved.url, /^mailto:reader%3Fsubject%3Dbad%23fragment@example\.com/);
});

test('mailto helper never reads attachment bytes or file paths', () => {
  const result = buildDefaultMailto({
    to: [{ address: 'reader@example.com' }],
    attachments: [{
      attachmentId: 'a1',
      fileName: 'report.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 100
    }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.attachmentsRequireManualAdd, true);
  assert.doesNotMatch(result.url, /report\.docx|a1|filePath|bytes/i);
});

function createMailHarness(overrides = {}) {
  const opened = [];
  const handoff = createDefaultMailHandoff({
    openExternal: async uri => opened.push(uri),
    isTrustedSender: () => true,
    isProductApp: () => true,
    ...overrides
  });
  return { handoff, opened };
}

test('main-process bridge rejects untrusted renderers and non-product launch contexts', async () => {
  const untrusted = createMailHarness({ isTrustedSender: () => false });
  assert.equal(
    (await untrusted.handoff({}, { to: [{ address: 'reader@example.com' }] })).code,
    'EMAIL_UNTRUSTED_SENDER'
  );
  assert.equal(untrusted.opened.length, 0);

  const wrongProduct = createMailHarness({ isProductApp: () => false });
  assert.equal(
    (await wrongProduct.handoff({}, { to: [{ address: 'reader@example.com' }] })).code,
    'EMAIL_PRODUCT_ONLY'
  );
  assert.equal(wrongProduct.opened.length, 0);
});

test('main-process bridge opens only a validated mailto URI and does not claim delivery', async () => {
  const valid = createMailHarness();
  const result = await valid.handoff({}, {
    to: [{ address: 'reader@example.com' }],
    subject: 'Hello'
  });
  assert.equal(result.ok, true);
  assert.match(valid.opened[0], /^mailto:/);
  assert.doesNotMatch(result.message, /sent|delivered/i);

  const failed = createMailHarness({
    openExternal: async () => { throw new Error('OS unavailable'); }
  });
  assert.equal(
    (await failed.handoff({}, { to: [{ address: 'reader@example.com' }] })).code,
    'EMAIL_OPEN_FAILED'
  );
});

test('Email button and dialog are product-scoped, local-only and disclose the file boundary', () => {
  const html = read('src/index.html');
  const moduleSource = read('src/brightdesk-email.mjs');
  const main = read('src/main.js');
  const preload = read('src/preload.js');
  assert.match(html, /id="brightdesk-email-open"/);
  assert.match(html, /id="brightdesk-email-dialog"/);
  assert.match(html, /The current Brightdesk file is not attached/);
  assert.match(moduleSource, /window\.brightdesk\?\.launchAppId\s*===\s*'sheets'/);
  assert.doesNotMatch(moduleSource, /https?:\/\//i);
  assert.match(main, /isProductApp:\s*\(\)\s*=>\s*Boolean\(standaloneAppId\)/);
  assert.match(main, /ipcMain\.handle\('email:open-default-mail'/);
  assert.match(preload, /openDefaultMailApp:\s*payload\s*=>\s*ipcRenderer\.invoke\('email:open-default-mail',\s*payload\)/);
  assert.doesNotMatch(preload, /openExternal|openUrl|openURL|shell/);
});

test('vendored Design-System Email component and CSS match the tested source hashes', () => {
  const manifest = JSON.parse(read('src/vendor/brightdesk-design-system/UPSTREAM.json'));
  assert.equal(manifest.upstreamRepository, 'conz20/Brightdesk-Design-System');
  assert.equal(manifest.files['email.js'].testedSnapshotCommit, '0d238c4645876450d30c942fbbbaa894455242dd');
  assert.equal(gitBlobSha(read('src/vendor/brightdesk-design-system/email.js')), manifest.files['email.js'].gitBlobSha);
  assert.equal(gitBlobSha(read('src/vendor/brightdesk-design-system/email.css')), manifest.files['email.css'].gitBlobSha);
});
