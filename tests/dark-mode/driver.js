"use strict";

// Runs Brightdesk Sheets from source (inside Electron) and checks dark mode the way a person sees it:
// it chooses light or dark, opens a template from the New page, looks at the pixels of the cell grid,
// and keeps what was saved. Started by tests/sheets-dark-mode.e2e.test.js, which reads the result file.

const { app, dialog } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const resultFile = process.env.BRIGHTDESK_DARK_RESULT;
const TEMPLATE = "invoice";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const data = fs.mkdtempSync(path.join(os.tmpdir(), "brightdesk-sheets-dark-"));
app.setPath("userData", data);
app.setAppPath(root);
const terms = fs.readFileSync(
  path.join(root, "TERMS_AND_CONDITIONS.txt"),
  "utf8",
);
fs.writeFileSync(
  path.join(data, "terms-acceptance.json"),
  JSON.stringify({
    accepted: true,
    termsSha256: crypto.createHash("sha256").update(terms).digest("hex"),
  }),
);
dialog.showMessageBox = async () => ({ response: 1 });

async function until(check, what, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await wait(200);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

// The average brightness (0 to 255) of a part of the window, as it is shown on screen.
async function brightness(window, rect) {
  const image = await window.webContents.capturePage({
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  });
  const bitmap = image.toBitmap(); // BGRA
  let total = 0;
  for (let i = 0; i < bitmap.length; i += 4)
    total +=
      0.0722 * bitmap[i] + 0.7152 * bitmap[i + 1] + 0.2126 * bitmap[i + 2];
  return total / (bitmap.length / 4);
}

async function look(window, theme) {
  const run = (code) =>
    window.webContents.executeJavaScript(
      `(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); ${code} })()`,
      true,
    );
  // Choose the mode the way the product keeps it, then start the window again so the product applies it itself.
  await run(
    `localStorage.setItem('brightdesk-window-theme', '${theme}'); localStorage.removeItem('brightdesk-docs-v3'); return 1;`,
  );
  window.webContents.reload();
  await until(
    () =>
      !window.webContents.isLoading() &&
      run("return !!document.querySelector('.bd-file-rail')"),
    "the window",
  );
  await wait(800);
  const gallery = await run(`
    [...document.querySelectorAll('button')].find(b => b.checkVisibility() && b.textContent.trim() === 'File')?.click();
    await wait(200);
    [...document.querySelectorAll('.bd-file-rail button')].find(b => b.dataset.page === 'new').click();
    await wait(200);
    const card = document.querySelector('.bd-tpl .bd-tpl-card[data-template="${TEMPLATE}"]');
    const cardPicture = card.querySelector('img').getAttribute('src');
    card.click();
    await wait(200);
    const largePicture = document.querySelector('.bd-tpl-look img')?.getAttribute('src') || '';
    return { cardPicture, largePicture, dark: document.documentElement.classList.contains('bd-dark') };`);
  await run(
    `document.querySelector('.bd-tpl-look .bd-tpl-go').click(); return 1;`,
  );
  await until(
    () =>
      run("return document.querySelectorAll('input.grid-cell').length > 50"),
    "the cell grid",
  );
  await run("await document.fonts.ready; return 1;");
  await wait(1200);
  // An empty cell far from the template's colours, a column header, and a cell with the template's own text.
  const rects = await run(`
    const box = element => { const r = element.getBoundingClientRect(); return { x: r.x + 3, y: r.y + 3, width: r.width - 6, height: r.height - 6 }; };
    const empty = [...document.querySelectorAll('input.grid-cell')].find(i => i.dataset.row === '40' && i.dataset.col === '10') ||
      [...document.querySelectorAll('input.grid-cell')].filter(i => !i.value).pop();
    empty.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    await wait(300);
    const header = document.querySelector('.sheet thead th:nth-child(4)');
    const wrap = getComputedStyle(document.querySelector('.sheet-wrap')).filter;
    return { empty: box(empty.closest('td')), header: box(header), wrap };`);
  const emptyBrightness = await brightness(window, rects.empty);
  const headerBrightness = await brightness(window, rects.header);
  // Printing and PDFs: the same window, as the printer would see it.
  window.webContents.debugger.attach("1.3");
  await window.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", {
    media: "print",
  });
  const printFilter = await run(
    "return getComputedStyle(document.querySelector('.sheet-wrap')).filter;",
  );
  await window.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", {
    media: "",
  });
  window.webContents.debugger.detach();
  // Save with Ctrl+S, as a person does, and keep exactly what was written on this device.
  await run(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })); return 1;`,
  );
  const saved = await until(
    () => run(`return localStorage.getItem('brightdesk-docs-v3') || '';`),
    "the saved workbook",
  );
  return {
    theme,
    ...gallery,
    screenFilter: rects.wrap,
    printFilter,
    emptyBrightness,
    headerBrightness,
    saved,
  };
}

let started = false;
app.on("browser-window-created", (_event, window) => {
  if (started) return;
  started = true;
  window.webContents.once("did-finish-load", async () => {
    try {
      const results = [];
      for (const theme of ["light", "dark", "light"])
        results.push(await look(window, theme));
      fs.writeFileSync(resultFile, JSON.stringify({ results }));
      app.exit(0);
    } catch (error) {
      fs.writeFileSync(
        resultFile,
        JSON.stringify({
          error: String(error && error.stack ? error.stack : error),
        }),
      );
      app.exit(1);
    }
  });
});
require(path.join(root, "src/main.js"));
