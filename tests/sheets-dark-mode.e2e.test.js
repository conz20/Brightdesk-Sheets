"use strict";

// Dark mode in the real Brightdesk Sheets window. It opens the Invoice template from the New page in
// light, then dark, then light again, and checks:
//   - the cell grid itself is shown dark in dark mode (empty cells and column letters), and light in light mode;
//   - the template opens dark in dark mode and light in light mode;
//   - the pictures you click on in the gallery stay light in both modes;
//   - printing and PDFs never get the dark look;
//   - the saved workbook is exactly the same whichever mode it was made in.
//
// It needs a display, so it only runs when asked:
//   BRIGHTDESK_DARK_E2E=1 npm run test:dark                 (Windows, macOS)
//   BRIGHTDESK_DARK_E2E=1 xvfb-run -a npm run test:dark     (Linux)

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const enabled = process.env.BRIGHTDESK_DARK_E2E === "1";

function runSheets() {
  const electron = require("electron");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sheets-dark-e2e-"));
  const result = path.join(folder, "result.json");
  const args = [
    "--disable-gpu",
    path.join(__dirname, "dark-mode", "driver.js"),
  ];
  if (process.platform === "linux" && process.getuid?.() === 0)
    args.unshift("--no-sandbox");
  const env = { ...process.env, BRIGHTDESK_DARK_RESULT: result };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = spawnSync(electron, args, {
    encoding: "utf8",
    timeout: 240000,
    env,
  });
  const text = fs.existsSync(result) ? fs.readFileSync(result, "utf8") : "";
  fs.rmSync(folder, { recursive: true, force: true });
  assert.ok(text, `Sheets did not finish (exit ${run.status}).\n${run.stderr}`);
  const answer = JSON.parse(text);
  assert.equal(answer.error, undefined, answer.error);
  return answer.results;
}

test(
  "dark mode shows the cell grid dark, templates follow the mode, pictures stay light, saved files do not change",
  { skip: !enabled && "set BRIGHTDESK_DARK_E2E=1 (needs a display)" },
  () => {
    const [light, dark, lightAgain] = runSheets();

    // The mode the product applied.
    assert.equal(light.dark, false);
    assert.equal(dark.dark, true);
    assert.equal(lightAgain.dark, false);

    // The cell grid as shown on screen: white in light mode, dark in dark mode.
    for (const shown of [light, lightAgain]) {
      assert.ok(
        shown.emptyBrightness > 230,
        `empty cell in light mode: ${shown.emptyBrightness}`,
      );
      assert.ok(
        shown.headerBrightness > 200,
        `column letters in light mode: ${shown.headerBrightness}`,
      );
      assert.equal(shown.screenFilter, "none");
    }
    assert.ok(
      dark.emptyBrightness < 60,
      `empty cell in dark mode: ${dark.emptyBrightness}`,
    );
    assert.ok(
      dark.headerBrightness < 80,
      `column letters in dark mode: ${dark.headerBrightness}`,
    );

    // Printing and PDFs look as in light mode.
    for (const shown of [light, dark, lightAgain])
      assert.equal(shown.printFilter, "none");

    // The pictures you click on are the light ones, in both modes.
    for (const shown of [light, dark, lightAgain]) {
      assert.equal(shown.cardPicture, "template-pictures/invoice.webp");
      assert.equal(shown.largePicture, "template-pictures/invoice.webp");
    }

    // Dark mode is for the screen only: the saved workbook is the same, byte for byte.
    assert.ok(
      light.saved.includes('"title":"Invoice"'),
      "the template was saved",
    );
    assert.equal(dark.saved, light.saved);
    assert.equal(lightAgain.saved, light.saved);
  },
);
