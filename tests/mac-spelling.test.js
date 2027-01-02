"use strict";

// On a Mac the spelling language somebody chooses is used, with the lists that come with the product.
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const {
  SPELLING_LANGUAGES,
  chooseMacSpelling,
} = require("../src/bundled-spelling");
const {
  MAC_SPELLING_LANGUAGES,
  OWN_SPELLING_LANGUAGES,
  findWrongWords,
  stopOwnSpelling,
  suggestOwnWords,
} = require("../src/own-spelling");
const { packedLists, unpackWordList } = require("../src/packed-word-list");

const newWindow = () => {
  const said = [];
  return {
    said,
    session: { setSpellCheckerLanguages() {} },
    send: (...args) => said.push(args),
  };
};
const choose = (proofingCode, computerLanguages = ["en-AU"]) =>
  chooseMacSpelling({ contents: newWindow(), proofingCode, computerLanguages });
test.after(() => stopOwnSpelling());

test("a Mac has the same languages as Windows and Linux", () => {
  assert.deepEqual(
    [...MAC_SPELLING_LANGUAGES].sort(),
    [...SPELLING_LANGUAGES, ...OWN_SPELLING_LANGUAGES].sort(),
  );
});

test("the chosen language is used, and a word of another language is wrong in it", async () => {
  for (const [code, right, wrong, want] of [
    ["fr", "bonjour", "bonjuor", "bonjour"],
    ["de", "schreiben", "schreibben", "schreiben"],
    ["tr", "kitap", "kitapp", "kitap"],
    ["fa", "کتاب", "کتابب", "کتاب"],
    ["ko", "학교", "학꾜", "학교"],
    ["hu", "dokumentum", "dokummentum", "dokumentum"],
  ]) {
    assert.deepEqual(await choose(code), { ok: true, supported: true, code });
    assert.deepEqual(await findWrongWords([right, wrong]), [wrong], code);
    assert.ok((await suggestOwnWords(wrong)).includes(want), code);
  }
  await choose("fr");
  assert.deepEqual(await findWrongWords(["bonjour", "received"]), ["received"]);
});

test("English follows the English of the computer", async () => {
  assert.equal((await choose("en-AU", ["en-US"])).code, "en-US");
  assert.deepEqual(await findWrongWords(["color", "colour"]), ["colour"]);
  assert.equal((await choose("en-AU", ["en-AU"])).code, "en-AU");
  assert.deepEqual(await findWrongWords(["color", "colour", "recieved"]), ["color", "recieved"]);
});

test("a language without a list is left to macOS", async () => {
  await choose("fr");
  assert.deepEqual(await choose("sw"), { ok: true, usesNativeMacSpellChecker: true, supported: true });
  assert.deepEqual(await findWrongWords(["bonjuor"]), []);
});

test("a busy computer still gives the right word", async (t) => {
  // The engine gives up a search after a fraction of a second, which once counted the wait for other programs.
  const others = Array.from(
    { length: os.availableParallelism() * 4 },
    () => new Worker("for (;;);", { eval: true }),
  );
  t.after(() => Promise.all(others.map((other) => other.terminate())));
  await Promise.all(others.map((other) => once(other, "online")));
  for (const [code, wrong, want] of [
    ["ru", "превет", "привет"],
    ["he", "מחשבבב", "מחשב"],
  ]) {
    await choose(code);
    assert.ok((await suggestOwnWords(wrong)).includes(want), code);
  }
});

test("every list can be read, and something else is refused", () => {
  for (const [language, { file }] of Object.entries(packedLists)) {
    const { rules, words } = unpackWordList(fs.readFileSync(path.join(__dirname, "..", "src", "spelling", file)));
    const [count, ...lines] = words.toString("utf8").trimEnd().split("\n");
    assert.equal(lines.length, Number(count), language);
    assert.ok(lines.length > 5000, `${language}: ${lines.length} words`);
    assert.match(rules.toString("utf8"), /^SET UTF-8\n/, language);
  }
  assert.throws(() => unpackWordList(Buffer.from("something else entirely")), /not a word list/);
});
