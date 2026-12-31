"use strict";

// Right-clicking a cell shows Excel's cell menu, built from commands the ribbon already has, with the small
// formatting bar just above it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cellMenu = require("../src/sheets-cell-menu");

const read = (file) =>
  fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");

test("the cell menu offers Excel's choices in Excel's order, in groups", () => {
  const captions = cellMenu.choices().map((entry) => (entry ? entry[0] : "—"));
  assert.deepEqual(captions, [
    "—",
    "Insert rows above",
    "Insert columns on the left",
    "Delete rows",
    "Delete columns",
    "Clear contents",
    "Clear formats",
    "—",
    "Sort A to Z",
    "Sort Z to A",
    "Filter",
    "—",
    "New comment",
    "Link",
  ]);
});

test("Filter, New comment and Link say what the cell has now, as the ribbon does", () => {
  const captions = cellMenu
    .choices({ filterOn: true, hasComment: true, hasLink: true })
    .filter(Boolean)
    .map(([caption]) => caption);
  assert.ok(captions.includes("Turn filters off"));
  assert.ok(captions.includes("Change comment"));
  assert.ok(captions.includes("Change the link"));
  assert.ok(!captions.includes("Filter"));
});

test("every choice runs a command the ribbon already has", () => {
  const source = read("sheets-cell-menu.js");
  for (const call of [
    'changeSheetLines("insert", "row")',
    'changeSheetLines("insert", "column")',
    'changeSheetLines("delete", "row")',
    'changeSheetLines("delete", "column")',
    "clearSelectedCellStyle()",
    "sortSheetColumn(false)",
    "sortSheetColumn(true)",
    "toggleSheetAutoFilter()",
    "SHEET_TOOLS.writeComment()",
    "SHEET_CARE.linkDialog()",
  ])
    assert.ok(source.includes(call), call);
  const names = cellMenu
    .choices()
    .filter(Boolean)
    .map(([, name]) => name);
  for (const name of names)
    assert.match(source, new RegExp(`\\b${name}: \\(\\) =>`), name);
});

test("Clear contents empties the chosen cells as Cut does, can be undone, and leaves the clipboard alone", () => {
  const source = read("sheets-cell-menu.js");
  const body = source.slice(
    source.indexOf("function clearContents"),
    source.indexOf("const commands"),
  );
  assert.match(body, /recordSheetHistory\(\)/);
  assert.match(
    body,
    /sheetRange\.clearRangeValues\(\s*activeDoc\(\)\.cells \|\| \[\],\s*range,?\s*\)/,
  );
  assert.match(body, /persist\(\)/);
  assert.doesNotMatch(body, /clipboard/i);
});

test("only a cell of the grid gets the cell's choices", () => {
  assert.deepEqual(cellMenu.items(null), []);
  assert.deepEqual(cellMenu.items({ closest: () => null }), []);
});

test("the right-click menu adds the cell's choices, uses the ribbon's clipboard for cells and shows the bar", () => {
  const menu = read("spelling-menu.js");
  assert.match(
    menu,
    /BrightdeskSheetsCellMenu\?\.items\(document\.elementFromPoint\(x, y\)\)/,
  );
  assert.match(
    menu,
    /cell\.length\s*\?\s*useSheetsClipboard\(action\)\s*:\s*window\.brightdesk\.useSpellingMenu\(\{ action \}\)/,
  );
  assert.match(
    menu,
    /if \(cell\.length\) window\.BrightdeskMiniToolbar\?\.showAt\(\{ x, y \}\);/,
  );
  assert.match(menu, /className = "bd-menu-divider"/);
});

test("the bar never shows on its own over chosen cells, only from the right-click menu", () => {
  const source = read("sheets-cell-menu.js");
  assert.match(
    source,
    /BrightdeskMiniToolbar\.start\(\{\s*editor: sheetWrap,\s*fill: fillBar,\s*chosenBox: \(\) => null,?\s*\}\)/,
  );
});

test("the cell menu loads after the commands it uses, and its groups are divided by a line", () => {
  const page = read("index.html");
  assert.ok(
    page.indexOf('src="sheets-cell-menu.js"') < page.indexOf('src="app.js"'),
  );
  assert.ok(page.indexOf('src="frame/mini-toolbar.js"') > 0);
  assert.match(
    read("sheets-window.css"),
    /html\.bd-sheets \.bd-menu \.bd-menu-divider \{/,
  );
});

test("every new phrase is in every language file", () => {
  const dir = path.join(__dirname, "..", "src", "window-words");
  for (const name of fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".json"))) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    const words = data.words || data;
    for (const phrase of ["Clear contents", "Formatting for the selected text"])
      assert.ok(phrase in words, `${name}: ${phrase}`);
  }
});
