// Escape while writing in a cell takes back what was written and any looks given to chosen words, as in Excel.
// The checks run the real functions from app.js.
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
const plain = value => JSON.parse(JSON.stringify(value));
const RUNS = [{ text: "Plain " }, { text: "cell", bold: true }];

function sheet({ cells = [["Plain cell"]], runs } = {}) {
  const doc = {
    cells: structuredClone(cells),
    ...(runs ? { extras: { runs: structuredClone(runs) } } : {}),
  };
  const focused = [];
  const context = vm.createContext({
    state: { cellEntry: null },
    structuredClone,
    sheetNavigation,
    activeDoc: () => doc,
    cellRaw: (row, col) => String(doc.cells?.[row]?.[col] ?? ""),
    // As the real setCell does for these checks: the words change and runs that no longer fit go.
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
  const input = (value, edited) => ({
    value,
    dataset: { row: "0", col: "0", edited: edited ? "true" : "false" },
  });
  return { doc, context, focused, input };
}

test("Escape takes back words written in a cell that were not yet entered", () => {
  const { doc, context, input } = sheet();
  const cell = input("Something else", true);
  assert.equal(context.cancel(cell), true);
  assert.equal(cell.value, "Plain cell");
  assert.equal(cell.dataset.edited, "false");
  assert.equal(doc.cells[0][0], "Plain cell");
});

test("Escape after giving chosen words a look takes back the look and the words written", () => {
  const { doc, context, focused, input } = sheet({
    runs: { B5: [{ text: "x" }] },
  });
  // Giving "Plain" a look enters what was written so far and stores the runs.
  context.note(0, 0);
  doc.cells[0][0] = "Plain cells";
  doc.extras.runs.A1 = [
    { text: "Plain", bold: true, fontSize: 20 },
    { text: " cells" },
  ];
  // A second look in the same entry keeps the cell as it was before the first.
  context.note(0, 0);
  assert.equal(context.cancel(input("Plain cells!", true)), true);
  assert.equal(doc.cells[0][0], "Plain cell");
  assert.deepEqual(plain(doc.extras.runs), { B5: [{ text: "x" }] });
  assert.equal(context.state.cellEntry, null);
  assert.equal(focused.length, 1, "the cell is focused again");
});

test("Escape puts back the looks the words had before", () => {
  const { doc, context, input } = sheet({ runs: { A1: RUNS } });
  context.note(0, 0);
  doc.extras.runs.A1 = [{ text: "Plain cell", italic: true }];
  context.cancel(input("Plain cell", false));
  assert.deepEqual(plain(doc.extras.runs.A1), RUNS);
});

test("Escape with nothing written does nothing", () => {
  const { context, input } = sheet();
  assert.equal(context.cancel(input("Plain cell", false)), false);
});

test("the looks of another cell are not taken back", () => {
  const { context, input } = sheet({ cells: [["Plain cell", "Other"]] });
  context.note(0, 1);
  const cell = input("Plain cell", false);
  assert.equal(context.cancel(cell), false);
  assert.equal(context.state.cellEntry, null);
});

test("the cell is remembered before chosen words are entered, and Escape reaches the cell keys", () => {
  const style = appFunction("styleChosenWords");
  assert.ok(
    style.indexOf("noteCellEntry(row, col)") > 0 &&
      style.indexOf("noteCellEntry(row, col)") <
        style.indexOf("setCell(row, col, text)"),
  );
  const keys = appFunction("navigateSheetCell");
  assert.match(keys, /event\.key === 'Escape'[^\n]*cancelCellEntry\(input\)/);
});
