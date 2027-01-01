"use strict";

// Drives a real Brightdesk Sheets window to check that a font picked while words are written in a cell, with no
// characters chosen, works as in Excel:
//   - the font waits at the cursor, and the characters typed next take it;
//   - moving the cursor before typing lets it go;
//   - a cell only chosen, not being written in, still takes the font as a whole.
// Run by tests/font-at-cursor.e2e.test.js; it writes what it found to BRIGHTDESK_CURSOR_RESULT.

const { app, dialog } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const profile = process.env.BRIGHTDESK_CURSOR_PROFILE;
const resultFile = process.env.BRIGHTDESK_CURSOR_RESULT;
app.setPath("userData", profile);
app.setAppPath(root);
const terms = fs.readFileSync(path.join(root, "TERMS_AND_CONDITIONS.txt"), "utf8");
fs.writeFileSync(
  path.join(profile, "terms-acceptance.json"),
  JSON.stringify({ accepted: true, termsSha256: crypto.createHash("sha256").update(terms).digest("hex") }),
);
// Nothing in this check should ask a question; answer "no" if anything does.
dialog.showMessageBox = async () => ({ response: 1 });

const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
const result = { steps: [] };
const finish = (code) => {
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 1));
  app.exit(code);
};

let started = false;
app.on("browser-window-created", (_event, window) => {
  if (started) return;
  started = true;
  window.webContents.once("did-finish-load", () => {
    drive(window).then(
      () => finish(0),
      (error) => {
        result.error = String(error?.stack || error);
        finish(1);
      },
    );
  });
});

async function drive(window) {
  const contents = window.webContents;
  const page = (code) => contents.executeJavaScript(code, true);
  window.setContentSize(1400, 1000);
  window.show();
  window.focus();
  contents.focus();
  contents.debugger.attach("1.3");
  const send = (method, params) => contents.debugger.sendCommand(method, params);

  async function clickAt(x, y) {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
    await wait(200);
  }
  const centre = (selector, match = "") =>
    page(`(() => {
      const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(found => found.checkVisibility() &&
        (${JSON.stringify(match)} === '' || found.textContent.includes(${JSON.stringify(match)})));
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  async function click(selector, match) {
    const box = await centre(selector, match);
    if (!box) throw new Error(`Nothing to click for ${selector} ${match || ""}`);
    await clickAt(box.x, box.y);
  }
  const typeWords = async (words) => {
    for (const letter of words) await send("Input.insertText", { text: letter });
    await wait(300);
  };
  async function press(key, keyCode) {
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: keyCode });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: keyCode });
    await wait(200);
  }
  const cell = (row, col) => `input.grid-cell[data-row="${row}"][data-col="${col}"]`;
  // Moves the cursor in the cell being written in, as the arrow keys do.
  const cursorTo = async (row, col, at) => {
    await page(`(() => {
      const input = document.querySelector(${JSON.stringify(cell(row, col))});
      input.setSelectionRange(${at}, ${at});
    })()`);
    await wait(250);
  };
  async function pickFont(name, whileOpen = async () => {}) {
    await click(".bd-font-menu[data-kind=font] [role=combobox]");
    await whileOpen();
    await send("Input.insertText", { text: name });
    await wait(600);
    const row = await page(`(() => {
      const row = [...document.querySelectorAll(':popover-open .bd-list-row')].find(
        found => found.querySelector('.bd-list-name')?.textContent.trim() === ${JSON.stringify(name)});
      if (!row) return null;
      const r = row.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!row) throw new Error(`The font list did not offer ${name}`);
    await clickAt(row.x, row.y);
    await wait(600);
  }
  // What the workbook keeps for a cell: its words, its own look and the runs of words that look different.
  const record = async (name, address) =>
    result.steps.push({
      name,
      ...(await page(`(() => {
        const doc = activeDoc();
        const [, letters, number] = /^([A-Z]+)(\\d+)$/.exec(${JSON.stringify(address)});
        const col = letters.charCodeAt(0) - 65;
        return { text: doc.cells?.[Number(number) - 1]?.[col] ?? null, style: doc.styles?.[${JSON.stringify(address)}] ?? null,
          runs: doc.extras?.runs?.[${JSON.stringify(address)}] ?? null, ribbonFont: document.querySelector('.bd-font-menu[data-kind=font] [role=combobox]')?.value ?? null };
      })()`)),
    });

  // Sheets first shows where to start from; start from a blank workbook.
  for (let tries = 0; tries < 60; tries += 1) {
    if (await centre(".bd-tpl-card", "Blank workbook")) break;
    await wait(250);
  }
  await click(".bd-tpl-card", "Blank workbook");
  for (let tries = 0; tries < 40; tries += 1) {
    if (await centre(cell(0, 0))) break;
    await wait(250);
  }

  // The new workbook settles first: its grid is drawn once more as it opens.
  await wait(1500);
  // The font box joins the ribbon once the fonts of this computer are read, which takes longer the first time.
  for (let tries = 0; tries < 120; tries += 1) {
    if (await centre(".bd-font-menu[data-kind=font] [role=combobox]")) break;
    await wait(250);
  }
  // A. Writing in A1: the font picked with the cursor between words waits for the characters typed next.
  await click(cell(0, 0));
  await typeWords("Hello world");  await cursorTo(0, 0, 5);
  await pickFont("IBM Plex Sans");
  await record("A1 font picked at the cursor", "A1");
  await typeWords(" big");
  await press("Enter", 13);
  await record("A1 typed and entered", "A1");

  // B. Writing in A2: moving the cursor before typing lets the waiting font go.
  await click(cell(1, 0));
  await typeWords("abc");
  await cursorTo(1, 0, 0);
  await pickFont("Lora");
  await cursorTo(1, 0, 3);
  await typeWords("d");
  await press("Enter", 13);
  await record("A2 moved away, typed and entered", "A2");

  // C. A3 only chosen, not written in: the font is for the whole cell, as before.
  await click(cell(2, 0));
  await typeWords("Whole");
  await press("Enter", 13);
  await click(cell(2, 0));
  await pickFont("Open Sans");
  await record("A3 chosen, font picked", "A3");

  // D. The start-up can draw the window again while the font list is open, or between the pick and the next word.
  await click(cell(3, 0));
  await typeWords("Slow start");
  await cursorTo(3, 0, 4);
  await pickFont("Lora", () => page("drawKeepingWords(render)"));
  await page("drawKeepingWords(render)");
  await wait(300);
  await record("A4 drawn again around the pick", "A4");
  await typeWords(" big");
  await press("Enter", 13);
  await record("A4 typed and entered", "A4");
}

require(path.join(root, "src", "main.js"));
