// Escape while writing in the formula bar takes back what was written there and any looks given to chosen words,
// as in Excel. The checks run the real functions from app.js.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const sheetNavigation = require("../src/sheet-navigation.js");

const APP = fs.readFileSync(
  path.join(__dirname, "..", "src", "app.js"),
  "utf8",
);
const appFunction = (name) => {
  const start = APP.indexOf(`\nfunction ${name}(`);
  if (start < 0) return "";
  return APP.slice(start, APP.indexOf("\nfunction ", start + 1));
};
// Objects made inside the checked functions belong to another realm, so they are compared as data.
const plain = (value) => JSON.parse(JSON.stringify(value));
const RUNS = [{ text: "Plain " }, { text: "cell", bold: true }];

function sheet(runs) {
  const doc = {
    cells: [["Plain cell"]],
    ...(runs ? { extras: { runs: structuredClone(runs) } } : {}),
  };
  const focused = [];
  const context = vm.createContext({
    state: { cellEntry: null },
    structuredClone,
    sheetNavigation,
    activeDoc: () => doc,
    cellRaw: (row, col) => String(doc.cells?.[row]?.[col] ?? ""),
    setCell(row, col, value) {
      doc.cells[row][col] = String(value);
    },
    persist() {},
    renderSheet() {},
    renderToolbar() {},
    sheetWrap: {
      querySelector: (selector) => ({ focus: () => focused.push(selector) }),
    },
  });
  vm.runInContext(
    `${["noteCellEntry", "cancelCellEntry"].map(appFunction).join("\n")}\nthis.note = noteCellEntry; this.cancel = cancelCellEntry;`,
    context,
  );
  return { doc, context, focused };
}
const A1 = { row: 0, col: 0 };

test("Escape in the formula bar takes back what was written there and chooses the cell again", () => {
  const { doc, context, focused } = sheet();
  const bar = { value: "Plain cell and more", dataset: {} };
  assert.equal(context.cancel(bar, A1), true);
  assert.equal(bar.value, "Plain cell");
  assert.equal(doc.cells[0][0], "Plain cell");
  assert.equal(focused.length, 1);
});

test("Escape in the formula bar takes back looks given to chosen words there", () => {
  const { doc, context } = sheet({ A1: RUNS });
  context.note(0, 0);
  doc.cells[0][0] = "Plain cell!";
  doc.extras.runs.A1 = [{ text: "Plain cell!", bold: true }];
  const bar = { value: "Plain cell!", dataset: {} };
  assert.equal(context.cancel(bar, A1), true);
  assert.equal(doc.cells[0][0], "Plain cell");
  assert.equal(bar.value, "Plain cell");
  assert.deepEqual(plain(doc.extras.runs.A1), RUNS);
});

test("Escape in the formula bar with nothing written does nothing", () => {
  const { context } = sheet();
  assert.equal(context.cancel({ value: "Plain cell", dataset: {} }, A1), false);
});

test("chosen words in the formula bar are remembered, and the formula bar hands Escape to the same check", () => {
  assert.doesNotMatch(
    appFunction("styleChosenWords"),
    /if \(!words\.bar\) noteCellEntry/,
  );
  assert.match(
    APP,
    /\$\('formula-input'\)\.addEventListener\('keydown'[\s\S]{0,200}cancelCellEntry\(event\.currentTarget, state\.selectedCell\)/,
  );
});
