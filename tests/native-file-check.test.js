'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertWholeNativeFile } = require('../src/native-file-check');

// A Linux module of 264 bytes: the header, 72 bytes of contents and a list of two sections of 64 bytes.
function linuxModule() {
  const bytes = Buffer.alloc(264);
  bytes.write('\x7fELF', 0, 'latin1');
  bytes.writeBigUInt64LE(136n, 40);
  bytes.writeUInt16LE(64, 58);
  bytes.writeUInt16LE(2, 60);
  return bytes;
}

function withFile(bytes, use) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-native-file-'));
  const file = path.join(folder, 'module.node');
  try {
    fs.writeFileSync(file, bytes);
    return use(file);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('a complete Linux module is accepted', () => {
  withFile(linuxModule(), file => assert.equal(assertWholeNativeFile(file), undefined));
});

test('a Linux module that was cut short is refused before it can end the program', () => {
  for (const length of [263, 100, 64, 20]) {
    withFile(linuxModule().subarray(0, length), file => assert.throws(() => assertWholeNativeFile(file), { code: 'NATIVE_MODULE_INCOMPLETE' }, `${length} bytes`));
  }
});

test('missing files and modules for other systems are left to the system that loads them', () => {
  assert.equal(assertWholeNativeFile(path.join(os.tmpdir(), 'brightdesk-no-such-module.node')), undefined);
  withFile(Buffer.from('MZ for Windows'), file => assert.equal(assertWholeNativeFile(file), undefined));
});
