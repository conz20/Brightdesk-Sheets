// Reads the container of old Office files (.ppt, .doc): a small disk of its own, with named streams inside.
'use strict';

const MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const LAST = 0xfffffffa;
const MOST_BYTES = 256 * 1024 * 1024;

const isOldOfficeFile = data => Buffer.isBuffer(data) && data.length >= 512 && data.subarray(0, 8).equals(MAGIC);

function openOldOfficeFile(data) {
  if (!isOldOfficeFile(data)) throw new Error('This file is not a valid old Office file.');
  if (data.length > MOST_BYTES) throw new Error('This file is too large to open.');
  const damaged = () => new Error('This file is damaged, so Brightdesk cannot open it.');
  const sectorSize = 1 << data.readUInt16LE(30);
  const smallSize = 1 << data.readUInt16LE(32);
  if (![512, 4096].includes(sectorSize) || smallSize !== 64) throw damaged();
  const numbersAt = sectorSize / 4;
  const sectors = Math.ceil((data.length - sectorSize) / sectorSize) + 1;
  const sector = number => {
    const from = (number + 1) * sectorSize;
    if (number >= sectors || from >= data.length) throw damaged();
    const part = data.subarray(from, from + sectorSize);
    // The last part of a file is sometimes cut short.
    return part.length === sectorSize ? part : Buffer.concat([part, Buffer.alloc(sectorSize - part.length)]);
  };
  const numbersOf = part => Array.from({ length: part.length / 4 }, (_, index) => part.readUInt32LE(index * 4));

  // Where the list of following sectors is kept: 109 places in the head, and more in sectors of their own.
  const places = numbersOf(data.subarray(76, 512));
  let more = data.readUInt32LE(68);
  for (let count = 0; more < LAST; count += 1) {
    if (count > sectors) throw damaged();
    const list = numbersOf(sector(more));
    places.push(...list.slice(0, numbersAt - 1));
    more = list[numbersAt - 1];
  }
  const next = places.filter(place => place < LAST).flatMap(place => numbersOf(sector(place)));
  function chain(first) {
    const parts = [];
    for (let now = first; now < LAST; now = next[now] ?? LAST) {
      if (parts.length > sectors) throw damaged();
      parts.push(sector(now));
    }
    return Buffer.concat(parts);
  }

  const directory = chain(data.readUInt32LE(48));
  const entries = [];
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const letters = Math.min(64, directory.readUInt16LE(at + 64));
    entries.push({
      name: directory.toString('utf16le', at, at + Math.max(0, letters - 2)),
      kind: directory[at + 66],
      left: directory.readUInt32LE(at + 68),
      right: directory.readUInt32LE(at + 72),
      inside: directory.readUInt32LE(at + 76),
      first: directory.readUInt32LE(at + 116),
      size: directory.readUInt32LE(at + 120)
    });
  }
  const [root] = entries;
  if (root?.kind !== 5) throw damaged();
  const smallLimit = data.readUInt32LE(56);
  const smallDisk = chain(root.first);
  const smallNext = numbersOf(chain(data.readUInt32LE(60)));
  function read(entry) {
    if (entry.size >= smallLimit) return chain(entry.first).subarray(0, entry.size);
    const parts = [];
    for (let now = entry.first; now < LAST; now = smallNext[now] ?? LAST) {
      if (parts.length * smallSize > entry.size + smallSize || (now + 1) * smallSize > smallDisk.length + smallSize) throw damaged();
      parts.push(smallDisk.subarray(now * smallSize, (now + 1) * smallSize));
    }
    return Buffer.concat(parts).subarray(0, entry.size);
  }
  // Only what lies in the outermost folder is needed. Documents inside documents are left alone.
  const top = new Map();
  const seen = new Set();
  const waiting = [root.inside];
  while (waiting.length) {
    const place = waiting.pop();
    const entry = entries[place];
    if (!entry || seen.has(place)) continue;
    seen.add(place);
    waiting.push(entry.left, entry.right);
    top.set(entry.name, entry);
  }
  return {
    names: [...top.keys()],
    has: name => top.get(name)?.kind === 2,
    stream(name) {
      const entry = top.get(name);
      return entry?.kind === 2 ? read(entry) : null;
    }
  };
}

module.exports = { isOldOfficeFile, openOldOfficeFile };
