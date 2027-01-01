"use strict";

// Loaded into the real Brightdesk Sheets before it starts (electron -r). It opens a long sheet,
// scrolls, types and moves in it, and reports what is drawn.
const fs = require("node:fs");
const { app, BrowserWindow } = require("electron");
const steps = require("./product-steps");

const COUNT = 10000;
const result = { count: COUNT };
app.commandLine.appendSwitch("proxy-server", "127.0.0.1:9");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, what) {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}
const showing = (file) =>
  BrowserWindow.getAllWindows().find(
    (w) =>
      !w.isDestroyed() &&
      !w.webContents.isLoading() &&
      w.webContents.getURL().endsWith(file),
  );
const run = (win, code) =>
  win.webContents.executeJavaScript(
    `(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)); ${code} })()`,
    true,
  );
const ready = `for (let i = 0; i < 100 && !document.getElementById('${steps.editorId}'); i += 1) await wait(200);`;
async function useLongSheet() {
  const terms = await until(() => showing("terms.html"), "the agreement");
  await run(
    terms,
    `
    for (const e of document.querySelectorAll('*')) if (e.scrollHeight > e.clientHeight) { e.scrollTop = e.scrollHeight; e.dispatchEvent(new Event('scroll')); }
    const tick = document.querySelector('input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    await wait(300); setTimeout(() => document.getElementById('accept').click(), 100);`,
  );
  const product = await until(() => showing("index.html"), "the window");
  await run(product, `${ready} await wait(1500);`);
  // Opened the way a file is, then used the way a person does.
  Object.assign(
    result,
    await run(
      product,
      `
      const out = {};
      const cell = (row, col) => sheetWrap.querySelector('input.grid-cell[data-row="' + row + '"][data-col="' + col + '"]');
      const drawn = () => new Set([...sheetWrap.querySelectorAll('input.grid-cell')].map(input => input.dataset.row)).size;
      const lineAt = row => sheetWrap.querySelector('tbody tr[data-row="' + row + '"]');
      const show = async row => { sheetWrap.scrollTop = lineAt(row).offsetTop - 200; await wait(700); };
      // Every row on the screen must have its cells, with the right words.
      const screen = () => {
        const box = sheetWrap.getBoundingClientRect();
        const lines = [...sheetWrap.querySelectorAll('tbody tr')].filter(line => { const at = line.getBoundingClientRect(); return at.bottom > box.top && at.top < box.bottom; });
        return { rows: lines.length, wrong: lines.filter(line => cell(line.dataset.row, 0)?.value !== 'Row ' + line.dataset.row).length };
      };
      const cells = Array.from({ length: ${COUNT} }, (_, n) => ['Row ' + n, String(n), '=B' + (n + 1) + '*2', 'x']);
      const extras = { merges: [{ top: 6000, left: 5, bottom: 6003, right: 6 }], comments: { D7001: 'Far away' }, frozen: { rows: 2, columns: 1 } };
      await openFile(async () => ({ kind: 'sheets', title: 'Long', cells, extras }));
      await wait(500);
      // Leave the Home screen, as a person does before working in the sheet.
      document.querySelector('.bd-file-area button').click();
      await wait(500);
      out.rows = sheetWrap.querySelectorAll('tbody tr').length;
      out.atFirst = drawn();
      out.top = screen();
      await show(9000);
      out.far = screen();
      out.formula = cell(9000, 2)?.value;
      out.frozen = Boolean(cell(1, 0)?.parentElement.classList.contains('is-frozen-row'));
      // Type in a far cell, go away, and come back.
      const far = cell(9000, 1);
      far.focus(); far.value = '50';
      far.dispatchEvent(new Event('input', { bubbles: true })); far.dispatchEvent(new Event('change', { bubbles: true })); far.blur();
      out.recalculated = cell(9000, 2).value;
      for (const row of [7000, 5000, 3000, 1000, 100]) await show(row);
      out.afterScrolling = drawn();
      await show(9000);
      out.back = [cell(9000, 1)?.value, cell(9000, 2)?.value];
      out.saved = JSON.parse(localStorage.getItem('${steps.storageKey}')).sheets.cells[9000][1];
      // Words that are being typed stay when the sheet is scrolled.
      cell(9000, 3).focus(); cell(9000, 3).value = 'half'; cell(9000, 3).dispatchEvent(new Event('input', { bubbles: true }));
      for (const row of [7500, 6000, 4000, 2000, 500]) await show(row);
      out.typing = [document.activeElement?.dataset.row, document.activeElement?.value];
      document.activeElement.blur();
      await show(6001);
      const merged = cell(6000, 5)?.parentElement;
      out.merged = [merged?.rowSpan, merged?.colSpan, cell(6002, 6)?.parentElement.hidden];
      await show(7000);
      out.comment = cell(7000, 3)?.title;
      // Go straight to a cell that has not been drawn, then use the arrow keys.
      jumpToSheetCell('A4000');
      await wait(400);
      out.jumped = [document.activeElement?.dataset.row, document.activeElement?.dataset.col];
      const from = performance.now();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await wait(300);
      out.arrow = [document.activeElement?.dataset.row, document.activeElement?.value];
      out.screen = screen();
      // A row chosen while it is drawn, seen again later, is still shown as chosen.
      chooseSheetsRange({ top: 20, left: 0, bottom: 5000, right: 1 });
      await show(4990);
      out.chosen = [cell(4995, 1)?.classList.contains('in-selected-range'), cell(4995, 2)?.classList.contains('in-selected-range')];
      // A macro goes to a cell that has not been drawn, is ready to type there, and clears it.
      await show(100);
      const farBefore = Boolean(cell(8000, 1));
      renderSheet();
      chooseSheetsRange({ top: 8000, left: 1, bottom: 8000, right: 1 });
      sheetsMacroCell()?.focus({ preventScroll: true });
      out.macroAt = [farBefore, document.activeElement?.dataset.row, document.activeElement?.dataset.col];
      clearSheetsContents();
      await wait(300);
      out.macroCleared = [cellRaw(8000, 1), cellRaw(8001, 1)];
      return out;`,
    ),
  );
}

app.whenReady().then(async () => {
  try {
    await useLongSheet();
  } catch (error) {
    result.error = String(error?.stack || error);
  }
  fs.writeFileSync(
    process.env.BRIGHTDESK_MANY_RESULT,
    JSON.stringify(result, null, 2),
  );
  app.exit(0);
});
