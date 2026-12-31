"use strict";

// Starting a workbook in the real program: the chosen cell is ready, so the first words typed are kept.
// It needs a display, so it runs with the offline acceptance checks (BRIGHTDESK_OFFLINE_E2E=1 npm run test:offline).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const options = {
  skip:
    process.env.BRIGHTDESK_OFFLINE_E2E !== "1" &&
    "set BRIGHTDESK_OFFLINE_E2E=1 to run it",
};

let seen;
function runSheets() {
  if (seen) return seen;
  const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), "brightdesk-sheets-start-"),
  );
  const profile = path.join(folder, "profile");
  fs.mkdirSync(profile);
  const resultFile = path.join(folder, "result.json");
  const args = [
    "--disable-gpu",
    path.join(__dirname, "start-typing", "driver.js"),
  ];
  if (process.platform === "linux" && process.getuid?.() === 0)
    args.unshift("--no-sandbox");
  const run = spawnSync(require("electron"), args, {
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      BRIGHTDESK_START_PROFILE: profile,
      BRIGHTDESK_START_RESULT: resultFile,
    },
  });
  assert.ok(
    fs.existsSync(resultFile),
    `Sheets did not finish (exit ${run.status}): ${String(run.stderr).slice(-800)}`,
  );
  seen = JSON.parse(fs.readFileSync(resultFile, "utf8"));
  fs.rmSync(folder, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 300,
  });
  return seen;
}

test(
  "words typed right after choosing a blank workbook go into the chosen cell",
  options,
  () => {
    const { error, fromHome, fromFile, afterBack } = runSheets();
    assert.equal(error, undefined, error);
    assert.match(fromHome, /First words/, "from Home, when the window opens");
    assert.match(fromFile, /Second words/, "from File and New");
    assert.equal(
      afterBack,
      "bd-file",
      "Back returns to what was in use before",
    );
  },
);

test(
  "the Save button on Save as has its own look before the Print page was ever opened",
  options,
  () => {
    const { error, save } = runSheets();
    assert.equal(error, undefined, error);
    assert.deepEqual(save, { display: "grid", width: "84px", height: "84px" });
  },
);
