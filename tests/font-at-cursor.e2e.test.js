"use strict";

// A font picked while words are written in a cell, with no characters chosen, checked in a real Brightdesk Sheets
// window (tests/font-at-cursor/driver.js does the typing and clicking), as Excel does it:
//   - the font waits at the cursor and the characters typed next take it;
//   - moving the cursor before typing lets it go;
//   - a cell only chosen, not being written in, still takes the font as a whole;
//   - the window being drawn again during the start-up closes no font list and forgets no picked font.
//
// It needs a display, so it only runs when asked, with the offline acceptance:
//   BRIGHTDESK_OFFLINE_E2E=1 npm run test:offline        (Windows, macOS)
//   BRIGHTDESK_OFFLINE_E2E=1 xvfb-run -a npm run test:offline   (Linux)

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const enabled = process.env.BRIGHTDESK_OFFLINE_E2E === "1";

test("a font picked at the cursor in a cell goes where Excel puts it", { skip: !enabled && "set BRIGHTDESK_OFFLINE_E2E=1 to run it in a real window" }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sheets-font-at-cursor-"));
  try {
    const profile = path.join(folder, "profile");
    fs.mkdirSync(profile);
    const resultFile = path.join(folder, "result.json");
    const args = ["--disable-gpu", path.join(__dirname, "font-at-cursor", "driver.js")];
    if (process.platform === "linux" && process.getuid?.() === 0) args.unshift("--no-sandbox");
    const run = spawnSync(require("electron"), args, {
      encoding: "utf8",
      timeout: 180000,
      env: { ...process.env, HOME: profile, BRIGHTDESK_CURSOR_PROFILE: profile, BRIGHTDESK_CURSOR_RESULT: resultFile },
    });
    assert.ok(fs.existsSync(resultFile), `Sheets did not finish (exit ${run.status}, signal ${run.signal}).\n${(run.stderr || "").split("\n").slice(-15).join("\n")}`);
    const result = JSON.parse(fs.readFileSync(resultFile, "utf8"));
    assert.equal(result.error, undefined, result.error);
    const step = name => {
      const found = result.steps.find(each => each.name === name);
      assert.ok(found, `no step called ${name}`);
      return found;
    };

    // Picked between words, nothing changes yet, and the ribbon shows the font waiting there.
    const picked = step("A1 font picked at the cursor");
    assert.equal(picked.text, "Hello world");
    assert.equal(picked.style?.fontFamily ?? null, null, "the cell itself keeps its font");
    assert.equal(picked.runs, null);
    assert.equal(picked.ribbonFont, "IBM Plex Sans");
    // The characters typed next take it, and nothing else does.
    const typed = step("A1 typed and entered");
    assert.equal(typed.text, "Hello big world");
    assert.equal(typed.style?.fontFamily ?? null, null);
    assert.deepEqual(typed.runs, [{ text: "Hello" }, { text: " big", fontFamily: "IBM Plex Sans" }, { text: " world" }]);

    // The cursor moved before typing, so the waiting font went.
    const moved = step("A2 moved away, typed and entered");
    assert.equal(moved.text, "abcd");
    assert.equal(moved.runs, null);
    assert.equal(moved.style?.fontFamily ?? null, null);

    // A cell only chosen takes the font as a whole.
    const whole = step("A3 chosen, font picked");
    assert.equal(whole.text, "Whole");
    assert.equal(whole.style?.fontFamily, "Open Sans");
    assert.equal(whole.runs, null);

    // The start-up drew the window again meanwhile: the list stayed open, and the picked font still waits.
    assert.equal(step("A4 drawn again around the pick").ribbonFont, "Lora");
    const redrawn = step("A4 typed and entered");
    assert.equal(redrawn.text, "Slow big start");
    assert.deepEqual(redrawn.runs, [{ text: "Slow" }, { text: " big", fontFamily: "Lora" }, { text: " start" }]);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
