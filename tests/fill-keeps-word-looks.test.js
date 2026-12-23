// Fill Down and Fill Right copy the word looks of the cell they copy, as Excel does, and the cells they fill
// let go of word looks that no longer match their words.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const richText = require("../src/sheet-rich-text.js");
const sheetFill = require("../src/sheet-fill.js");

const MIXED = [{ text: "Big", bold: true, fontSize: 20 }, { text: " word" }];
const runsThatFit = richText.fit;

test("Fill Down gives each filled cell the word looks of the first cell in its column", () => {
  const range = { top: 0, bottom: 2, left: 0, right: 1 };
  const cells = sheetFill.fillRangeDown(
    [
      ["Big word", "plain"],
      ["", ""],
      ["", ""],
    ],
    range,
  );
  const runs = richText.afterFill({ A1: MIXED }, range, "down", cells);
  assert.deepEqual(runs, { A1: MIXED, A2: MIXED, A3: MIXED });
  assert.notEqual(runs.A2, MIXED, "each cell gets its own copy");
  assert.deepEqual(runsThatFit(runs.A3, cells[2][0]), MIXED);
});

test("Fill Right gives each filled cell the word looks of the first cell in its row", () => {
  const range = { top: 0, bottom: 1, left: 0, right: 2 };
  const cells = sheetFill.fillRangeRight(
    [
      ["Big word", "", ""],
      ["x", "y", "z"],
    ],
    range,
  );
  const runs = richText.afterFill(
    { A1: MIXED, C2: [{ text: "z", italic: true }] },
    range,
    "right",
    cells,
  );
  assert.deepEqual(runs, { A1: MIXED, B1: MIXED, C1: MIXED });
});

test("a filled cell lets go of its old word looks when its first cell has none", () => {
  const range = { top: 0, bottom: 1, left: 0, right: 0 };
  const cells = sheetFill.fillRangeDown([["plain"], ["Big word"]], range);
  assert.equal(richText.afterFill({ A2: MIXED }, range, "down", cells), null);
});

test("a formula that changes as it is filled does not take word looks", () => {
  const range = { top: 0, bottom: 1, left: 0, right: 0 };
  const cells = [["=B1"], ["=B2"]];
  assert.deepEqual(
    richText.afterFill({ A1: MIXED, B1: MIXED }, range, "down", cells),
    { A1: MIXED, B1: MIXED },
  );
});

test("cells outside the filled range keep their word looks", () => {
  const range = { top: 0, bottom: 1, left: 0, right: 0 };
  const cells = sheetFill.fillRangeDown(
    [
      ["Big word", "Big word"],
      ["", "Big word"],
    ],
    range,
  );
  const runs = richText.afterFill({ B2: MIXED }, range, "down", cells);
  assert.deepEqual(runs, { B2: MIXED });
});

test("Fill Down and Fill Right in the window keep the word looks in step", () => {
  const app = fs.readFileSync(
    path.join(__dirname, "..", "src", "app.js"),
    "utf8",
  );
  assert.match(app, /const extras = runsAfterFill\(range, 'down', cells\);/);
  assert.match(app, /const extras = runsAfterFill\(range, 'right', cells\);/);
  assert.equal(
    (app.match(/if \(extras\) activeDoc\(\)\.extras = extras;/g) || []).length,
    2,
  );
});
