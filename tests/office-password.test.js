'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const password = require('../src/office-password.js');
const { openOldOfficeFile } = require('../src/old-office-file.js');

const WORDS = 'Gärten & 🌻 2026';

test('a locked file opens with its password and with no other', () => {
  for (const size of [1, 15, 16, 4095, 4096, 4097, 100000]) {
    const data = crypto.randomBytes(size);
    const locked = password.lock(data, WORDS);
    assert.equal(password.isLocked(locked), true);
    assert.deepEqual(password.unlock(locked, WORDS), data);
  }
  const locked = password.lock(Buffer.from('hello'), WORDS);
  assert.throws(() => password.unlock(locked, 'garten'), {
    code: 'WRONG_PASSWORD'
  });
  assert.throws(() => password.unlock(locked, ''), { code: 'NEEDS_PASSWORD' });
  assert.throws(() => password.lock(Buffer.from('x'), ''), {
    code: 'BAD_PASSWORD'
  });
  assert.equal(password.isLocked(Buffer.from('PK not locked')), false);
  // The same file locked twice looks different, and says nothing about what is inside.
  assert.notDeepEqual(password.lock(Buffer.from('hello'), WORDS), locked);
  assert.equal(locked.includes('hello'), false);
});

test('a locked file that was changed afterwards is refused', () => {
  const locked = password.lock(crypto.randomBytes(9000), WORDS);
  // Somewhere in the middle of the locked part, which is written first.
  locked[512 + 5000] ^= 1;
  assert.throws(() => password.unlock(locked, WORDS), { code: 'DAMAGED' });
});

test('the container holds large files too', () => {
  // More than 109 lists of sectors are needed from about 7 MB.
  const large = crypto.randomBytes(9 * 1024 * 1024);
  const file = openOldOfficeFile(
    password.writeContainer([
      ['EncryptionInfo', Buffer.from('small')],
      ['EncryptedPackage', large]
    ])
  );
  assert.equal(file.stream('EncryptionInfo').toString(), 'small');
  assert.ok(file.stream('EncryptedPackage').equals(large));
});
