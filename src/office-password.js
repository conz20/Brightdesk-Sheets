// Locks Office files (.docx, .xlsx, .pptx) with a password and opens them again, the way Microsoft Office does:
// AES with a key of 256 bits, made from the password with SHA-512. Files from Office 2007 can be opened too.
'use strict';

const crypto = require('node:crypto');
const { isOldOfficeFile, openOldOfficeFile } = require('./old-office-file.js');

const SPINS = 100000;
const SEGMENT = 4096;
const BLOCK = {
  input: Buffer.from('fea7d2763b4b9e79', 'hex'),
  value: Buffer.from('d7aa0f6d3061344e', 'hex'),
  key: Buffer.from('146e0be7abacd0d6', 'hex'),
  macKey: Buffer.from('5fb2ad010cb9e1f6', 'hex'),
  macValue: Buffer.from('a0677f02b22c8433', 'hex')
};
const number = value => {
  const made = Buffer.alloc(4);
  made.writeUInt32LE(value);
  return made;
};
const digest = (name, ...parts) => {
  const hash = crypto.createHash(name);
  for (const part of parts) hash.update(part);
  return hash.digest();
};
// Too short a value is filled up with 0x36, as Office does.
const sized = (data, size) => (data.length >= size ? data.subarray(0, size) : Buffer.concat([data, Buffer.alloc(size - data.length, 0x36)]));
const padded = data => (data.length % 16 ? Buffer.concat([data, Buffer.alloc(16 - (data.length % 16))]) : data);
function cipher(isLocking, mode, key, iv, data) {
  const made = (isLocking ? crypto.createCipheriv : crypto.createDecipheriv)(mode, key, iv);
  made.setAutoPadding(false);
  return Buffer.concat([made.update(data), made.final()]);
}

// Many rounds make guessing a password slow.
function stretch(hash, salt, password, spins) {
  let now = digest(hash, salt, Buffer.from(password, 'utf16le'));
  for (let round = 0; round < spins; round += 1) now = digest(hash, number(round), now);
  return now;
}

class PasswordError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'PasswordError';
    this.code = code;
  }
}
const isSame = (one, two) => one.length === two.length && crypto.timingSafeEqual(one, two);

/* ---------- locking ---------- */
function lock(data, password) {
  if (typeof password !== 'string' || !password.length || password.length > 255)
    throw new PasswordError('Choose a password of 1 to 255 letters.', 'BAD_PASSWORD');
  const hash = 'sha512';
  const keySalt = crypto.randomBytes(16);
  const salt = crypto.randomBytes(16);
  const key = crypto.randomBytes(32);
  const stretched = stretch(hash, salt, password, SPINS);
  const withPassword = (block, value) => cipher(true, 'aes-256-cbc', sized(digest(hash, stretched, block), 32), salt, padded(value)).toString('base64');
  const withKey = (iv, value) => cipher(true, 'aes-256-cbc', key, sized(digest(hash, keySalt, iv), 16), padded(value));

  const size = Buffer.alloc(8);
  size.writeBigUInt64LE(BigInt(data.length));
  const parts = [size];
  for (let at = 0, index = 0; at < data.length; at += SEGMENT, index += 1) parts.push(withKey(number(index), data.subarray(at, at + SEGMENT)));
  const locked = Buffer.concat(parts);

  const input = crypto.randomBytes(16);
  const macKey = crypto.randomBytes(64);
  const mac = crypto.createHmac(hash, macKey).update(locked).digest();
  const about = value =>
    `saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512" saltValue="${value.toString('base64')}"`;
  const xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
    '<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password" xmlns:c="http://schemas.microsoft.com/office/2006/keyEncryptor/certificate">' +
    `<keyData ${about(keySalt)}/>` +
    `<dataIntegrity encryptedHmacKey="${withKey(BLOCK.macKey, macKey).toString('base64')}" encryptedHmacValue="${withKey(BLOCK.macValue, mac).toString('base64')}"/>` +
    '<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">' +
    `<p:encryptedKey spinCount="${SPINS}" ${about(salt)} encryptedVerifierHashInput="${withPassword(BLOCK.input, input)}" encryptedVerifierHashValue="${withPassword(BLOCK.value, digest(hash, input))}" encryptedKeyValue="${withPassword(BLOCK.key, key)}"/>` +
    '</keyEncryptor></keyEncryptors></encryption>';
  const info = Buffer.concat([Buffer.from([4, 0, 4, 0, 0x40, 0, 0, 0]), Buffer.from(xml, 'utf8')]);
  return writeContainer([
    ['EncryptionInfo', info],
    ['EncryptedPackage', locked]
  ]);
}

/* ---------- opening ---------- */
const HASHES = {
  SHA1: 'sha1',
  'SHA-1': 'sha1',
  SHA256: 'sha256',
  SHA384: 'sha384',
  SHA512: 'sha512'
};
function readNames(xml, tag) {
  const [, inside] = new RegExp(`<(?:\\w+:)?${tag}\\s([^>]*)>`).exec(xml) || [];
  if (!inside) throw new PasswordError('This file is locked in a way Brightdesk does not know.', 'UNKNOWN_LOCK');
  return Object.fromEntries([...inside.matchAll(/(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
}
const bytes = value => Buffer.from(value, 'base64');
function openAgile(info, locked, password) {
  const xml = info.subarray(8).toString('utf8');
  const data = readNames(xml, 'keyData');
  const own = readNames(xml, 'encryptedKey');
  const hash = HASHES[own.hashAlgorithm];
  const dataHash = HASHES[data.hashAlgorithm];
  const isKnown =
    hash &&
    dataHash &&
    own.cipherAlgorithm === 'AES' &&
    own.cipherChaining === 'ChainingModeCBC' &&
    data.cipherAlgorithm === 'AES' &&
    data.cipherChaining === 'ChainingModeCBC';
  const spins = Number(own.spinCount);
  if (!isKnown || !(spins >= 0 && spins <= 10000000)) throw new PasswordError('This file is locked in a way Brightdesk does not know.', 'UNKNOWN_LOCK');
  const salt = bytes(own.saltValue);
  const size = Number(own.keyBits) / 8;
  const stretched = stretch(hash, salt, password, spins);
  const open = (block, value) => cipher(false, `aes-${size * 8}-cbc`, sized(digest(hash, stretched, block), size), sized(salt, 16), bytes(value));
  const input = open(BLOCK.input, own.encryptedVerifierHashInput).subarray(0, Number(own.saltSize));
  const value = open(BLOCK.value, own.encryptedVerifierHashValue).subarray(0, Number(own.hashSize));
  if (!isSame(digest(hash, input), value)) throw new PasswordError('This is not the right password.', 'WRONG_PASSWORD');

  const keySize = Number(data.keyBits) / 8;
  const key = open(BLOCK.key, own.encryptedKeyValue).subarray(0, keySize);
  const keySalt = bytes(data.saltValue);
  const mode = `aes-${keySize * 8}-cbc`;
  const [, integrity] = /<dataIntegrity\s([^>]*)>/.exec(xml) || [];
  if (integrity) {
    const { encryptedHmacKey, encryptedHmacValue } = readNames(xml, 'dataIntegrity');
    const read = (block, part) => cipher(false, mode, key, sized(digest(dataHash, keySalt, block), 16), bytes(part)).subarray(0, Number(data.hashSize));
    const mac = crypto.createHmac(dataHash, read(BLOCK.macKey, encryptedHmacKey)).update(locked).digest();
    if (!isSame(mac, read(BLOCK.macValue, encryptedHmacValue))) throw new PasswordError('This file was changed or damaged after it was locked.', 'DAMAGED');
  }
  const parts = [];
  for (let at = 8, index = 0; at < locked.length; at += SEGMENT, index += 1) {
    const part = locked.subarray(at, at + SEGMENT);
    parts.push(cipher(false, mode, key, sized(digest(dataHash, keySalt, number(index)), 16), part.subarray(0, part.length - (part.length % 16))));
  }
  return Buffer.concat(parts);
}
// Office 2007.
function openStandard(info, locked, password) {
  const headSize = info.readUInt32LE(8);
  const size = info.readUInt32LE(12 + 16) / 8;
  const at = 12 + headSize;
  if (![16, 24, 32].includes(size)) throw new PasswordError('This file is locked in a way Brightdesk does not know.', 'UNKNOWN_LOCK');
  const salt = info.subarray(at + 4, at + 20);
  const stretched = digest('sha1', stretch('sha1', salt, password, 50000), number(0));
  const mix = fill =>
    digest(
      'sha1',
      Buffer.alloc(64, fill).map((value, index) => value ^ (stretched[index] ?? 0))
    );
  const key = Buffer.concat([mix(0x36), mix(0x5c)]).subarray(0, size);
  const open = data => cipher(false, `aes-${size * 8}-ecb`, key, null, data.subarray(0, data.length - (data.length % 16)));
  const input = open(info.subarray(at + 20, at + 36));
  const value = open(info.subarray(at + 40, at + 72)).subarray(0, 20);
  if (!isSame(digest('sha1', input), value)) throw new PasswordError('This is not the right password.', 'WRONG_PASSWORD');
  return open(locked.subarray(8));
}

const isLocked = data => {
  if (!isOldOfficeFile(data)) return false;
  try {
    const { has } = openOldOfficeFile(data);
    return has('EncryptionInfo') && has('EncryptedPackage');
  } catch {
    return false;
  }
};
function unlock(data, password) {
  const file = openOldOfficeFile(data);
  const info = file.stream('EncryptionInfo');
  const locked = file.stream('EncryptedPackage');
  if (!info || !locked || locked.length < 8) throw new PasswordError('This file is damaged, so Brightdesk cannot open it.', 'DAMAGED');
  if (typeof password !== 'string' || !password) throw new PasswordError('This file needs a password.', 'NEEDS_PASSWORD');
  const [major, minor] = [info.readUInt16LE(0), info.readUInt16LE(2)];
  const size = Number(locked.readBigUInt64LE(0));
  let opened;
  if (major === 4 && minor === 4) opened = openAgile(info, locked, password);
  else if ([2, 3, 4].includes(major) && minor === 2) opened = openStandard(info, locked, password);
  else throw new PasswordError('This file is locked in a way Brightdesk does not know.', 'UNKNOWN_LOCK');
  if (size > opened.length) throw new PasswordError('This file is damaged, so Brightdesk cannot open it.', 'DAMAGED');
  return opened.subarray(0, size);
}

/* ---------- the container around a locked file ---------- */
const FREE = 0xffffffff;
const END = 0xfffffffe;
const SECTOR = 512;
const SMALL = 64;
const SMALL_LIMIT = 4096;
function writeContainer(streams) {
  const full = (data, size) => (data.length % size ? Buffer.concat([data, Buffer.alloc(size - (data.length % size))]) : data);
  const small = { parts: [], next: [] };
  const sectors = [];
  const next = [];
  const put = data => {
    if (!data.length) return END;
    const first = sectors.length;
    const whole = full(data, SECTOR);
    for (let at = 0; at < whole.length; at += SECTOR) {
      sectors.push(whole.subarray(at, at + SECTOR));
      next.push(at + SECTOR < whole.length ? sectors.length : END);
    }
    return first;
  };
  const entries = streams.map(([name, data]) => {
    if (data.length >= SMALL_LIMIT) return { name, first: put(data), size: data.length };
    const first = small.next.length;
    const whole = full(data, SMALL);
    small.parts.push(whole);
    for (let at = 0; at < whole.length; at += SMALL) small.next.push(at + SMALL < whole.length ? small.next.length + 1 : END);
    return { name, first, size: data.length };
  });
  const smallDisk = Buffer.concat(small.parts);
  const numbers = (list, fill) => {
    const room = Math.ceil(list.length / (SECTOR / 4)) * (SECTOR / 4);
    const made = Buffer.alloc(room * 4, 0xff);
    list.forEach((value, index) => made.writeUInt32LE(value, index * 4));
    return fill === undefined ? made : made;
  };
  const diskAt = put(smallDisk);
  const smallNextAt = put(numbers(small.next));
  const entry = ({ name, kind, first, size, right = FREE, inside = FREE, colour = 1 }) => {
    const made = Buffer.alloc(128);
    made.write(name, 0, 'utf16le');
    made.writeUInt16LE((name.length + 1) * 2, 64);
    made[66] = kind;
    made[67] = colour;
    made.writeUInt32LE(FREE, 68);
    made.writeUInt32LE(right, 72);
    made.writeUInt32LE(inside, 76);
    made.writeUInt32LE(first, 116);
    made.writeUInt32LE(size, 120);
    return made;
  };
  // Names are kept in order: shorter ones first.
  const sorted = entries.sort((one, two) => one.name.length - two.name.length || (one.name.toUpperCase() < two.name.toUpperCase() ? -1 : 1));
  const directory = [
    entry({
      name: 'Root Entry',
      kind: 5,
      first: diskAt,
      size: smallDisk.length,
      inside: 1
    }),
    ...sorted.map((item, index) =>
      entry({
        ...item,
        kind: 2,
        right: index < sorted.length - 1 ? index + 2 : FREE,
        colour: index ? 0 : 1
      })
    )
  ];
  while (directory.length % 4) {
    const empty = Buffer.alloc(128);
    empty.fill(0xff, 68, 80);
    directory.push(empty);
  }
  const directoryAt = put(Buffer.concat(directory));

  // The list of following sectors must have room for itself, and for the list that says where it is.
  const used = sectors.length;
  const perSector = SECTOR / 4;
  let lists = 1;
  let guides = 0;
  for (;;) {
    guides = lists > 109 ? Math.ceil((lists - 109) / (perSector - 1)) : 0;
    const needed = Math.ceil((used + lists + guides) / perSector);
    if (needed <= lists) break;
    lists = needed;
  }
  const places = Array.from({ length: lists }, (_, index) => used + index);
  const guidePlaces = Array.from({ length: guides }, (_, index) => used + lists + index);
  const all = [...next, ...places.map(() => 0xfffffffd), ...guidePlaces.map(() => 0xfffffffc)];
  const guideData = guidePlaces.map((_, index) => {
    const made = Buffer.alloc(SECTOR, 0xff);
    places.slice(109 + index * (perSector - 1), 109 + (index + 1) * (perSector - 1)).forEach((place, at) => made.writeUInt32LE(place, at * 4));
    made.writeUInt32LE(guidePlaces[index + 1] ?? END, SECTOR - 4);
    return made;
  });

  const head = Buffer.alloc(SECTOR);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(head);
  head.writeUInt16LE(0x3e, 24);
  head.writeUInt16LE(3, 26);
  head.writeUInt16LE(0xfffe, 28);
  head.writeUInt16LE(9, 30);
  head.writeUInt16LE(6, 32);
  head.writeUInt32LE(lists, 44);
  head.writeUInt32LE(directoryAt, 48);
  head.writeUInt32LE(SMALL_LIMIT, 56);
  head.writeUInt32LE(smallNextAt, 60);
  head.writeUInt32LE(smallNextAt === END ? 0 : Math.ceil(small.next.length / perSector), 64);
  head.writeUInt32LE(guidePlaces[0] ?? END, 68);
  head.writeUInt32LE(guides, 72);
  for (let index = 0; index < 109; index += 1) head.writeUInt32LE(places[index] ?? FREE, 76 + index * 4);
  return Buffer.concat([head, ...sectors, numbers(all), ...guideData]);
}

module.exports = { PasswordError, isLocked, lock, unlock, writeContainer };
