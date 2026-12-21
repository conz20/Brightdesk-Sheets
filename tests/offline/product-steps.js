"use strict";

// Brightdesk Sheets' own steps for the shared offline acceptance recorder (./network-recorder.js).
// Each step is page code run inside the Sheets window.

module.exports = {
  // Where Sheets keeps workbooks on this device.
  storageKey: "brightdesk-docs-v3",
  // The formula bar appears once the workbook is ready.
  editorId: "formula-input",
  startNewWork: "",
  // Types the words into the next empty cell of column A, as a person would: type, then leave the cell.
  typeWords: (words) => `
    const cell = [...document.querySelectorAll('input.grid-cell[data-col="1"]')]
      .filter(input => Number(input.dataset.row) >= 1 && !input.value)
      .sort((a, b) => Number(a.dataset.row) - Number(b.dataset.row))[0];
    if (!cell) throw new Error('No empty cell to type into.');
    cell.focus();
    cell.value = ${JSON.stringify(words)};
    cell.dispatchEvent(new Event('input', { bubbles: true }));
    cell.dispatchEvent(new Event('change', { bubbles: true }));`,
  // Uses Find and replace and returns how many cells it reports.
  search: (word) => `
    window.findInSheet();
    await wait(400);
    const box = [...document.querySelectorAll('dialog[open]')].pop();
    box.querySelector('input[type=text]').value = ${JSON.stringify(word)};
    box.querySelector('button[type=submit]').click();
    await wait(600);
    const report = box.querySelector('.bd-problem')?.textContent || '';
    const found = report.match(/Found in (\\d+) cell/);
    box.querySelector('button[type=button]:not([class])')?.click();
    return found ? Number(found[1]) : 0;`,
};
