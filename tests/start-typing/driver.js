// Runs Brightdesk Sheets and starts workbooks from the File area, typing straight away as a person would.
// Started by tests/start-typing.e2e.test.js; it writes what it saw to BRIGHTDESK_START_RESULT.
"use strict";

const { app, dialog } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const profile = process.env.BRIGHTDESK_START_PROFILE;
app.setPath("userData", profile);
app.setAppPath(root);
const terms = fs.readFileSync(
  path.join(root, "TERMS_AND_CONDITIONS.txt"),
  "utf8",
);
fs.writeFileSync(
  path.join(profile, "terms-acceptance.json"),
  JSON.stringify({
    accepted: true,
    termsSha256: crypto.createHash("sha256").update(terms).digest("hex"),
  }),
);
dialog.showMessageBox = async () => ({ response: 1 });
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

async function work(window) {
  const contents = window.webContents;
  const run = (code) =>
    contents.executeJavaScript(code, true).catch((error) => {
      throw new Error(`${error.message} Script: ${code.slice(0, 160)}`);
    });
  contents.debugger.attach("1.3");
  const typeKeys = async (text) => {
    for (const key of text) {
      await contents.debugger.sendCommand("Input.dispatchKeyEvent", {
        type: "keyDown",
        key,
        text: key,
      });
      await contents.debugger.sendCommand("Input.dispatchKeyEvent", {
        type: "keyUp",
        key,
      });
      // As slow as a person, so typing goes on through the last drawing of the start-up.
      await wait(130);
    }
  };
  const until = async (code, what) => {
    for (let i = 0; i < 200; i += 1) {
      if (await run(`Boolean(${code})`)) return;
      await wait(100);
    }
    throw new Error(`${what} did not appear`);
  };
  const seen = `[...document.querySelectorAll('button')].filter(button => button.checkVisibility())`;
  const press = async (code, what) => {
    await until(code, what);
    // A real click also moves the focus to the button.
    await run(`${code}.focus(); ${code}.click(); 1`);
  };
  const blank = `${seen}.find(button => button.dataset.template === 'blank')`;
  const closed = `!document.querySelector('.bd-file-area:not([hidden])')`;
  const cell = `(document.querySelector('input.grid-cell[data-row="0"][data-col="0"]')?.value || '')`;
  const words = () => run(cell);
  const result = {};

  window.setContentSize(1400, 1000);
  // The window opens on Home. Choose the blank workbook and type, without a click on a cell.
  await press(blank, "Blank workbook on Home");
  await until(closed, "The workbook");
  await wait(800);
  await typeKeys("First words");
  result.fromHome = await words();

  // Save as, before the Print page was ever opened.
  await press(
    `document.querySelector('.bd-file')`,
    "The File button",
  );
  await press(
    `${seen}.find(button => button.dataset.page === 'saveAs')`,
    "Save as",
  );
  const save = `document.querySelector('.bd-file-export .bd-print-go')`;
  await until(save, "The Save button");
  result.save = await run(
    `(() => { const look = getComputedStyle(${save}); return { display: look.display, width: look.width, height: look.height }; })()`,
  );

  // Back returns to what was in use before. It must not move the cursor into the sheet.
  await press(`document.querySelector('.bd-file-rail .is-back')`, "Back");
  result.afterBack = await run("document.activeElement.className");

  // A second workbook, started from the File button.
  await run("window.confirm = () => true; 1");
  await press(
    `document.querySelector('.bd-file')`,
    "The File button",
  );
  await press(`${seen}.find(button => button.dataset.page === 'new')`, "New");
  await press(blank, "Blank workbook on New");
  await until(
    `${closed} && !${cell}.includes('First words')`,
    "The second workbook",
  );
  await wait(800);
  await typeKeys("Second words");
  result.fromFile = await words();
  contents.debugger.detach();
  return result;
}

let started = false;
app.on("browser-window-created", (_event, window) => {
  if (started) return;
  started = true;
  window.webContents.once("did-finish-load", () =>
    work(window)
      .catch((error) => ({ error: String(error?.stack || error) }))
      .then((result) =>
        fs.writeFileSync(
          process.env.BRIGHTDESK_START_RESULT,
          JSON.stringify(result),
        ),
      )
      .finally(() => app.exit(0)),
  );
});
require(path.join(root, "src", "main.js"));
