"use strict";

// Turns a word list of src/spelling (".bdic", the form the built-in checker of Windows and Linux reads) into the two
// plain files Hunspell reads: the rules and the words. On a Mac the built-in checker never reads our lists, so
// src/own-spelling.js checks with them instead.
// The form is described in Chromium: third_party/hunspell/google/bdict.h. Everything is kept as bytes, because the
// letters that name a rule are not always whole characters.
const english = require('./spelling/files.json').files;
const { languages } = require('./spelling/more-languages.json');

// Which file in src/spelling belongs to which language.
const packedLists = Object.freeze({
  ...Object.fromEntries(Object.entries(english).map(([file, sha256]) => [file.slice(0, 5), { file, sha256 }])),
  ...Object.fromEntries(Object.entries(languages).map(([language, { file, sha256 }]) => [language, { file, sha256 }]))
});

const SIGNATURE = "BDic";
const VERSION = 2;
const NEW_LINE = Buffer.from("\n");
const NO_RULE = 0x1fff;
const END_OF_RULES = 0xffff;
const DEEPEST = 200;

function readLines(bytes, start) {
  const lines = [];
  for (let at = start; bytes[at] !== 0;) {
    const end = bytes.indexOf(0, at);
    if (end < 0) throw new Error("The word list ends too early.");
    lines.push(bytes.subarray(at, end));
    at = end + 1;
  }
  return lines;
}

function readPairs(bytes, start) {
  const pairs = [];
  for (let at = start; bytes[at] !== 0;) {
    const middle = bytes.indexOf(0, at);
    const end = bytes.indexOf(0, middle + 1);
    if (middle < 0 || end < 0) throw new Error("The word list ends too early.");
    pairs.push([bytes.subarray(at, middle), bytes.subarray(middle + 1, end)]);
    at = end + 1;
  }
  return pairs;
}

const underscored = (text) =>
  Buffer.from(text.map((byte) => (byte === 0x20 ? 0x5f : byte)));

function rulesOf(bytes, start) {
  const [groups, rules, replacements, others] = [0, 4, 8, 12].map((step) =>
    bytes.readUInt32LE(start + step),
  );
  const pairs = readPairs(bytes, replacements).filter(
    ([from, to]) => from.length && to.length,
  );
  const lines = ["SET UTF-8", ...readLines(bytes, others)];
  if (pairs.length)
    lines.push(
      `REP ${pairs.length}`,
      ...pairs.map(([from, to]) =>
        Buffer.concat([
          Buffer.from("REP "),
          underscored(from),
          Buffer.from(" "),
          underscored(to),
        ]),
      ),
    );
  lines.push(...readLines(bytes, groups), ...readLines(bytes, rules));
  return Buffer.concat(lines.flatMap((line) => [Buffer.from(line), NEW_LINE]));
}

// The words are kept as a tree, one byte for each step.
function wordsOf(bytes, start) {
  const found = [];
  const spelled = [];

  function leaf(at, depth) {
    const first = bytes.readUInt16BE(at) & 0x1fff;
    let next = at + 2;
    let ending = Buffer.alloc(0);
    if (bytes[at] & 0x40) {
      const end = bytes.indexOf(0, next);
      ending = bytes.subarray(next, end);
      next = end + 1;
    }
    const rules = first === NO_RULE ? [] : [first];
    if (bytes[at] & 0x20)
      for (
        let rule = bytes.readUInt16LE(next);
        rule !== END_OF_RULES;
        rule = bytes.readUInt16LE(next)
      ) {
        rules.push(rule);
        next += 2;
      }
    const word = Buffer.concat([Buffer.from(spelled.slice(0, depth)), ending]);
    // A "/" in the word itself is not the start of its rules.
    const safe = word.includes(0x2f)
      ? Buffer.from(word.toString("latin1").replaceAll("/", "\\/"), "latin1")
      : word;
    for (const rule of rules)
      found.push(rule ? Buffer.concat([safe, Buffer.from(`/${rule}`)]) : safe);
  }

  function follow(at, letter, depth) {
    // Letter 0 means that the word ends here.
    if (letter === 0) return walk(at, depth);
    spelled[depth] = letter;
    return walk(at, depth + 1);
  }

  function walk(at, depth) {
    if (depth > DEEPEST || at >= bytes.length)
      throw new Error("The word list is damaged.");
    const kind = bytes[at];
    if (kind < 0x80) return leaf(at, depth);
    if ((kind & 0xfc) === 0xc0) {
      const wide = (kind & 2) !== 0;
      const step = wide ? 4 : 2;
      const place = (where) =>
        wide
          ? bytes.readUInt32LE(where)
          : bytes.readUInt16LE(where) && bytes.readUInt16LE(where) + at;
      let table = at + 3;
      if (kind & 1) {
        follow(place(table), 0, depth);
        table += step;
      }
      for (let i = 0; i < bytes[at + 2]; i += 1) {
        const child = place(table + i * step);
        if (child) follow(child, (bytes[at + 1] + i) & 0xff, depth);
      }
      return undefined;
    }
    if (kind < 0xe0) throw new Error("The word list is damaged.");
    const wide = kind >= 0xf0;
    const count = kind & 0x0f;
    const step = wide ? 3 : 2;
    const children = at + 1 + count * step;
    for (let i = 0; i < count; i += 1) {
      const entry = at + 1 + i * step;
      follow(
        children + (wide ? bytes.readUInt16LE(entry + 1) : bytes[entry + 1]),
        bytes[entry],
        depth,
      );
    }
    return undefined;
  }

  walk(start, 0);
  return Buffer.concat([
    Buffer.from(`${found.length}\n`),
    ...found.flatMap((line) => [line, NEW_LINE]),
  ]);
}

function unpackWordList(bytes) {
  if (
    bytes.toString("latin1", 0, 4) !== SIGNATURE ||
    bytes.readUInt16LE(4) !== VERSION
  )
    throw new Error("This is not a word list that can be read.");
  return {
    rules: rulesOf(bytes, bytes.readUInt32LE(8)),
    words: wordsOf(bytes, bytes.readUInt32LE(12)),
  };
}

module.exports = { packedLists, unpackWordList };
