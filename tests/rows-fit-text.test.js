const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");
const {
  exportOfficeFile,
  openOfficeFile,
  validateProject,
} = require("../src/file-service.js");
const extras = require("../src/sheet-extras.js");
const workbookModel = require("../src/workbook-model.js");
const rowHeights = require("../src/sheet-row-heights.js");

const SRC = path.join(__dirname, "..", "src");

async function inFolder(work) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sheets-row-heights-"));
  try {
    return await work(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test("a cell with words at size 20 makes its row taller, and only that row", () => {
  const cells = [
    ["Title", "x"],
    ["plain", "words"],
  ];
  const drawn = rowHeights.rowHeights({
    cells,
    styles: { A1: { fontSize: 20 } },
  });
  assert.deepEqual([...drawn.keys()], [0]);
  assert.ok(drawn.get(0) > rowHeights.DEFAULT_PX);
  // About 1.33 × points with room around the words.
  assert.equal(drawn.get(0), rowHeights.fitPx(20));
  assert.ok(drawn.get(0) >= 20 * 1.33 && drawn.get(0) <= 20 * 1.33 * 1.2 + 8);
  // The largest size in the row decides.
  const both = rowHeights.rowHeights({
    cells,
    styles: { A1: { fontSize: 20 }, B1: { fontSize: 36 } },
  });
  assert.equal(both.get(0), rowHeights.fitPx(36));
});

test("in a cell with words in different sizes, the biggest run decides the row height", () => {
  const cells = [["Small and BIG", "x"], ["Only small"]];
  const runs = {
    A1: [{ text: "Small and " }, { text: "BIG", fontSize: 28 }],
    A2: [
      { text: "Only ", fontSize: 9 },
      { text: "small", fontSize: 10 },
    ],
  };
  const drawn = rowHeights.rowHeights({
    cells,
    styles: { A1: { fontSize: 14 } },
    runs,
  });
  assert.equal(drawn.get(0), rowHeights.fitPx(28));
  // Smaller words never make a row shorter than usual.
  assert.equal(drawn.has(1), false);
  // A run without its own size takes the cell's size.
  const own = rowHeights.rowHeights({
    cells: [["ab"]],
    styles: { A1: { fontSize: 24 } },
    runs: { A1: [{ text: "a", bold: true }, { text: "b" }] },
  });
  assert.equal(own.get(0), rowHeights.fitPx(24));
  // Runs that no longer match the cell's words are not drawn, so they do not count.
  const stale = rowHeights.rowHeights({
    cells: [["changed"]],
    runs: { A1: [{ text: "old " }, { text: "BIG", fontSize: 40 }] },
  });
  assert.equal(stale.size, 0);
});

test("rows with only usual-size words, empty cells and old sheets keep the usual height", () => {
  assert.equal(
    rowHeights.fitPx(rowHeights.DEFAULT_SIZE) <= rowHeights.DEFAULT_PX,
    true,
  );
  const cells = [["a", "b"], ["", "c"], ["d"]];
  const styles = {
    A1: { fontSize: 11, bold: true },
    B1: { fontSize: 10 },
    A2: { fontSize: 48 },
  };
  // A2 is empty: a size on an empty cell does not make the row taller.
  assert.equal(rowHeights.rowHeights({ cells, styles }).size, 0);
  assert.equal(rowHeights.rowHeights({ cells }).size, 0);
  assert.equal(rowHeights.rowHeights({}).size, 0);
  // An old Sheets file has no heights, and none are added.
  const old = {
    worksheets: [
      {
        id: "sheet-1",
        name: "Sheet1",
        cells: [["a"]],
        extras: { comments: { A1: "Hi" } },
      },
    ],
    activeWorksheetId: "sheet-1",
  };
  assert.deepEqual(workbookModel.normalizeWorkbook(old).worksheets[0].extras, {
    comments: { A1: "Hi" },
  });
  // The grid gives a row its height only when it is not the usual one.
  const css = fs.readFileSync(path.join(SRC, "sheets-window.css"), "utf8");
  assert.match(
    css,
    /tr\.has-height > :is\(th, td\) \{ height: var\(--row-height\); \}/,
  );
  const app = fs.readFileSync(path.join(SRC, "app.js"), "utf8");
  assert.match(
    app,
    /line\.classList\.toggle\('has-height', px !== undefined\)/,
  );
  assert.match(
    fs.readFileSync(path.join(SRC, "index.html"), "utf8"),
    /<script src="sheet-row-heights\.js"><\/script>\s*<script src="sheet-extras\.js">/,
  );
});

test("a row height set in an Excel file is kept on open, drawn, and written back on save", async () => {
  await inFolder(async (folder) => {
    const first = path.join(folder, "heights.xlsx");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Sheet1");
    sheet.getCell("A1").value = "Header";
    sheet.getCell("A3").value = "Tall row";
    sheet.getRow(3).height = 40;
    sheet.getCell("A5").value = "Big";
    sheet.getCell("A5").font = { name: "Calibri", size: 20 };
    sheet.getRow(5).height = 26.25;
    await workbook.xlsx.writeFile(first);
    // Excel writes the height it worked out for row 5 without customHeight: that row fits its words instead.
    const zip = await JSZip.loadAsync(fs.readFileSync(first));
    const page = "xl/worksheets/sheet1.xml";
    const xml = await zip.file(page).async("string");
    zip.file(page, xml.replace(/(<row r="5"[^>]*?) customHeight="1"/, "$1"));
    fs.writeFileSync(first, await zip.generateAsync({ type: "nodebuffer" }));

    const opened = await openOfficeFile(first);
    assert.deepEqual(opened.extras.heights, { 2: 40 });
    const doc = workbookModel.normalizeWorkbook({ ...opened });
    assert.deepEqual(doc.extras.heights, { 2: 40 });
    const drawn = rowHeights.rowHeights({
      cells: doc.cells,
      styles: doc.styles,
      runs: doc.extras.runs,
      heights: doc.extras.heights,
    });
    assert.equal(drawn.get(2), Math.round((40 * 4) / 3));
    assert.equal(drawn.get(4), rowHeights.fitPx(20));
    assert.equal(drawn.has(0), false);

    const again = path.join(folder, "again.xlsx");
    await exportOfficeFile(
      {
        kind: "sheets",
        title: "Heights",
        rows: doc.cells,
        worksheets: doc.worksheets,
        activeWorksheetId: doc.activeWorksheetId,
      },
      again,
    );
    const written = await (await JSZip.loadAsync(fs.readFileSync(again)))
      .file(page)
      .async("string");
    assert.match(written, /<row r="3"[^>]*\bht="40"[^>]*customHeight="1"/);
    // Rows that fit their words are written with no height, as before.
    assert.doesNotMatch(/<row r="5"[^>]*>/.exec(written)[0], /\bht=/);
    assert.doesNotMatch(/<row r="1"[^>]*>/.exec(written)[0], /\bht=/);
    const reopened = await openOfficeFile(again);
    assert.deepEqual(reopened.extras.heights, { 2: 40 });
  });
});

test("row heights move with rows put in or taken out", () => {
  const kept = {
    heights: { 2: 40, 5: 18 },
    runs: { A3: [{ text: "a" }, { text: "b", bold: true }] },
  };
  const inserted = extras.moveLines(kept, {
    change: "insert",
    kind: "row",
    at: 1,
    count: 2,
  });
  assert.deepEqual(inserted.heights, { 4: 40, 7: 18 });
  assert.deepEqual(Object.keys(inserted.runs), ["A5"]);
  // Rows put in below a tall row do not move it.
  assert.deepEqual(
    extras.moveLines(kept, { change: "insert", kind: "row", at: 3, count: 1 })
      .heights,
    { 2: 40, 6: 18 },
  );
  const deleted = extras.moveLines(kept, {
    change: "delete",
    kind: "row",
    at: 2,
    count: 1,
  });
  assert.deepEqual(deleted.heights, { 4: 18 });
  // Columns put in leave row heights where they are.
  assert.deepEqual(
    extras.moveLines(kept, {
      change: "insert",
      kind: "column",
      at: 0,
      count: 3,
    }).heights,
    { 2: 40, 5: 18 },
  );
});

test("wrong stored row heights are left out by the file check, and the rest of the sheet opens", () => {
  const heights = {
    0: 30,
    1: 0,
    2: -5,
    3: 500,
    4: "20",
    x: 12,
    "-1": 14,
    7: Number.NaN,
    8: 409,
    "07": 15,
  };
  assert.deepEqual(extras.clean({ heights }).heights, { 0: 30, 8: 409 });
  assert.deepEqual(extras.check({ heights, comments: { A1: "Note" } }), {
    heights: { 0: 30, 8: 409 },
    comments: { A1: "Note" },
  });
  assert.equal(extras.clean({ heights: [30, 40] }), null);
  assert.equal(extras.clean({ heights: "tall" }), null);
  const project = {
    docs: {
      sheets: {
        worksheets: [
          {
            id: "sheet-1",
            name: "Sheet1",
            cells: [["a"], ["b"]],
            extras: { heights: { 0: 25.5, 1: "tall", 2: 1000 } },
          },
        ],
        activeWorksheetId: "sheet-1",
      },
    },
  };
  assert.doesNotThrow(() => validateProject(project));
  const doc = workbookModel.normalizeWorkbook(project.docs.sheets);
  assert.deepEqual(doc.worksheets[0].extras.heights, { 0: 25.5 });
  // Something else that is wrong still stops the file from opening, as before.
  assert.throws(() =>
    extras.check({ heights: { 0: 20 }, merges: [{ top: "x" }] }),
  );
});
