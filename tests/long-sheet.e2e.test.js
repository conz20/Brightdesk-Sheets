"use strict";

// A long sheet draws the cells near the screen only, and still works everywhere in it.
// It needs a display, so it only runs when asked, with the offline acceptance tests (see README.md).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const enabled = process.env.BRIGHTDESK_OFFLINE_E2E === "1";

test(
  "a sheet of ten thousand rows is drawn near the screen, and works everywhere",
  { skip: !enabled && "Needs a display. Set BRIGHTDESK_OFFLINE_E2E=1." },
  (t) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-long-"));
    t.after(() =>
      fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }),
    );
    const file = path.join(folder, "result.json");
    const args = [
      "--disable-gpu",
      `--user-data-dir=${path.join(folder, "profile")}`,
      "-r",
      path.join(__dirname, "offline", "long-sheet.js"),
      path.join(__dirname, ".."),
    ];
    if (process.platform === "linux" && process.getuid?.() === 0)
      args.unshift("--no-sandbox");
    const run = spawnSync(require("electron"), args, {
      encoding: "utf8",
      timeout: 180000,
      env: {
        ...process.env,
        HOME: path.join(folder, "profile"),
        BRIGHTDESK_MANY_RESULT: file,
      },
    });
    assert.ok(
      fs.existsSync(file),
      `Brightdesk Sheets did not finish (exit ${run.status}, signal ${run.signal}).\n${run.stderr}`,
    );
    const result = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(result.error, undefined);
    assert.equal(result.rows, result.count, "Every row has its place.");
    assert.ok(result.atFirst < 300, `${result.atFirst} rows were drawn at first.`);
    assert.ok(result.afterScrolling < 700, `${result.afterScrolling} rows were left after scrolling.`);
    for (const screen of [result.top, result.far, result.screen]) {
      assert.ok(screen.rows > 10);
      assert.equal(screen.wrong, 0);
    }
    assert.equal(result.formula, "18000");
    assert.equal(result.frozen, true);
    assert.equal(result.recalculated, "100");
    assert.deepEqual(result.back, ["50", "100"]);
    assert.equal(result.saved, "50");
    assert.deepEqual(result.typing, ["9000", "half"]);
    assert.deepEqual(result.merged, [4, 2, true]);
    assert.equal(result.comment, "Far away");
    assert.deepEqual(result.jumped, ["3999", "0"]);
    assert.deepEqual(result.arrow, ["4000", "Row 4000"]);
    assert.deepEqual(result.chosen, [true, false]);
    assert.deepEqual(result.macroAt, [false, "8000", "1"]);
    assert.deepEqual(result.macroCleared, ["", "8001"]);
  },
);
