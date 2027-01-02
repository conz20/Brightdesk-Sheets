"use strict";

// Reads a word list of the built-in checker (.bdic), so that src/own-spelling-worker.js can use it too. Gives the rules
// and the words as the text files Hunspell reads. The format is described in Chromium, in
// third_party/hunspell/google/bdict.h: tables of rules, and the words as a tree of their bytes.
const HEADER = "BDic";
const LAST_GROUP = 0xffff;
const GROUP_ELSEWHERE = 0x1fff;
const LINE = 10;
const SLASH = 47;
const BACKSLASH = 92;
const BLOCK = 1 << 20;
const LONGEST = 1024;

// The texts of one table. Each ends with a zero, and an empty one ends the table.
function textsAt(bytes, start) {
  const texts = [];
  let at = start;
  while (at > 0 && at < bytes.length && bytes[at] !== 0) {
    const end = bytes.indexOf(0, at);
    texts.push(bytes.toString("utf8", at, end));
    at = end + 1;
  }
  return texts;
}

// The places a node of the tree leads to, each with the byte it stands for.
function branchesAt(bytes, at) {
  const kind = bytes[at];
  const found = [];
  if ((kind & 0xfc) === 0xc0) {
    const wide = (kind & 2) !== 0;
    const size = wide ? 4 : 2;
    const placeAt = (entry) => {
      if (wide) return bytes.readUInt32LE(entry);
      const offset = bytes.readUInt16LE(entry);
      return offset && at + offset;
    };
    let table = at + 3;
    if (kind & 1) {
      found.push([0, placeAt(table)]);
      table += size;
    }
    for (let i = 0; i < bytes[at + 2]; i += 1) {
      const place = placeAt(table + i * size);
      if (place) found.push([bytes[at + 1] + i, place]);
    }
    return found;
  }
  if ((kind & 0xe0) !== 0xe0) throw new Error("The word list is damaged");
  const wide = (kind & 0x10) !== 0;
  const size = wide ? 3 : 2;
  const count = kind & 0xf;
  const after = at + 1 + count * size;
  for (let i = 0; i < count; i += 1) {
    const item = at + 1 + i * size;
    const offset = wide ? bytes.readUInt16LE(item + 1) : bytes[item + 1];
    found.push([bytes[item], after + offset]);
  }
  return found;
}

// The groups of rules of a word, and the rest of its bytes.
function leafAt(bytes, at) {
  const first = bytes.readUInt16BE(at) & GROUP_ELSEWHERE;
  let end = at + 2;
  let rest = Buffer.alloc(0);
  if (bytes[at] & 0x40) {
    const stop = bytes.indexOf(0, end);
    rest = bytes.subarray(end, stop);
    end = stop + 1;
  }
  const groups = first === GROUP_ELSEWHERE ? [] : [first];
  if (bytes[at] & 0x20 || first === GROUP_ELSEWHERE) {
    let group = bytes.readUInt16LE(end);
    while (group !== LAST_GROUP) {
      groups.push(group);
      end += 2;
      group = bytes.readUInt16LE(end);
    }
  }
  return { groups, rest };
}

// All words with the number of their group of rules, as the lines of a .dic file.
function wordsAt(bytes, root) {
  const parts = [];
  let count = 0;
  let block = Buffer.alloc(BLOCK);
  let used = 0;
  const put = (byte) => {
    if (used === BLOCK) {
      parts.push(block);
      block = Buffer.alloc(BLOCK);
      used = 0;
    }
    block[used] = byte;
    used += 1;
  };
  const word = Buffer.alloc(LONGEST);
  const visit = (at, length) => {
    if (at >= bytes.length || length >= LONGEST)
      throw new Error("The word list is damaged");
    if (bytes[at] & 0x80) {
      for (const [byte, place] of branchesAt(bytes, at)) {
        word[length] = byte;
        visit(place, byte ? length + 1 : length);
      }
      return;
    }
    const { groups, rest } = leafAt(bytes, at);
    for (const group of groups) {
      for (const part of [word.subarray(0, length), rest])
        for (const byte of part) {
          if (byte === SLASH) put(BACKSLASH);
          put(byte);
        }
      if (group) for (const byte of Buffer.from(`/${group}`)) put(byte);
      put(LINE);
      count += 1;
    }
  };
  visit(root, 0);
  return Buffer.concat([
    Buffer.from(`${count}\n`),
    ...parts,
    block.subarray(0, used),
  ]);
}

function readBuiltInList(bytes) {
  if (bytes.toString("latin1", 0, 4) !== HEADER || bytes.readUInt16LE(4) !== 2)
    throw new Error("This is not a word list of the built-in checker");
  const tables = bytes.readUInt32LE(8);
  const [groups, affixes, replacements, others] = [0, 4, 8, 12].map((i) =>
    textsAt(bytes, bytes.readUInt32LE(tables + i)),
  );
  const lines = (texts) =>
    texts.flatMap((text) => text.split(/\r?\n/)).filter((text) => text.trim());
  const other = lines(others).filter((text) => !/^(SET|REP)\s/.test(text));
  const pairs = [];
  const joined = (text) => text.replaceAll(" ", "_");
  for (let i = 0; i + 1 < replacements.length; i += 2)
    pairs.push(`REP ${joined(replacements[i])} ${joined(replacements[i + 1])}`);
  // The kind of flags has to be known before the first flag is read.
  const rules = [
    "SET UTF-8",
    ...other.filter((text) => text.startsWith("FLAG")),
    ...other.filter((text) => !text.startsWith("FLAG")),
    ...(groups.length > 1 ? groups : []),
    ...(pairs.length ? [`REP ${pairs.length}`, ...pairs] : []),
    ...lines(affixes),
    "",
  ].join("\n");
  return {
    rules: Buffer.from(rules),
    words: wordsAt(bytes, bytes.readUInt32LE(12)),
  };
}

module.exports = { readBuiltInList };
