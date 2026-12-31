'use strict';

// Runs the offline acceptance cases of the Brightdesk offline-first test matrix against the INSTALLED Brightdesk
// Sheets, the program a customer gets from the installer. The internet is replaced by a stand-in that refuses every
// request (or, once "connected", lets a secure connection begin and then hangs up) and keeps the first bytes of
// each one, so the check can prove which places were asked for and that no customer words went with them.
//
// Cases (see docs/architecture/OFFLINE_FIRST_TEST_EXECUTION_MATRIX.md in Brightdesk-suite):
//   OF-003 a workbook typed into the grid: formulas calculate, cells are formatted, a column is sorted, a table
//          and a chart are made from the cells, a column is filtered, the work is saved and found by Find
//   OF-004 a CSV file is brought in through the product's own "From a file" field and worked on locally; the
//          workbook is exported through Export and the system's Save window and read back from disk
//   OF-005 a change made just before a sudden stop is kept; a template import stopped half way is not offered,
//          and a whole template imported through File > New and the system's Open window is
//   OF-007 the update check and an optional font download fail cleanly while work carries on and saves
//   OF-008 after reconnecting, the optional action works again and nothing is repeated by itself
//   OF-010 unique marker words in cells, names, a file name and folders never appear in any request
//   OF-011 bundled fonts, language packs and the speech model work offline; a missing resource only affects itself
//   OF-012 a workbook kept in the earlier storage format is moved to the current one offline and nothing is lost
//
// usage: node scripts/verify-installed-acceptance.js <path to the installed program> [--report=<file>] [--label=<text>]

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { UPDATE_HOSTS, FONT_HOST, Page, until, pause, standInInternet, freePort, start, cutPower, leaveHome, agreeToTerms } = require('./verify-offline-work.js');

// Looks for any of the words in what the stand-in internet received, in the spellings a request could carry them.
function findWords(carried, words) {
  const found = [];
  for (const { target, bytes } of carried) {
    const texts = [bytes.toString('latin1'), bytes.toString('utf8'), bytes.toString('utf16le')];
    for (const word of words) {
      const spellings = [word, encodeURIComponent(word), word.replace(/ /g, '+')];
      if (texts.some(text => spellings.some(spelling => text.includes(spelling)))) found.push({ target, word });
    }
  }
  return found;
}

// The workbook the domain case types, and what Sheets must make of it. Rows are typed top to bottom in this order.
// tests/installed-acceptance.test.js checks these answers against Sheets' own formula, sort and filter code.
function workbookPlan(M) {
  return {
    typed: [
      [`Item ${M}`, 'Amount', 'Group', '', '=SUM(B2:B4)', '=AVERAGE(B2:B4)'],
      [`Zeta ${M}`, '30', 'North'],
      [`Alpha ${M}`, '10', 'South'],
      [`Mid ${M}`, '20', 'North']
    ],
    sum: { row: 0, col: 4, shows: '60' },
    average: { row: 0, col: 5, shows: '20' },
    // Sorting column A from A to Z keeps the heading row where it is.
    sortedNames: [`Alpha ${M}`, `Mid ${M}`, `Zeta ${M}`],
    // Filtering column C to "North" leaves the heading and the two North rows, as they are after sorting.
    filter: { col: 2, keep: 'North', rows: [0, 2, 3] }
  };
}

class Cases {
  constructor() {
    this.results = [];
  }

  record(id, result, observed) {
    this.results.push({ id, result, observed });
    console.log(`${id}: ${result} - ${observed}`);
  }

  async check(id, what, steps) {
    try {
      const observed = await steps();
      // A known product gap is recorded as one, without stopping the rest; it is never counted as a pass.
      if (observed?.gap) this.record(id, 'Gap', observed.gap);
      else if (observed?.notRun) this.record(id, 'Not run', observed.notRun);
      else this.record(id, 'Pass', observed || what);
    } catch (error) {
      this.record(id, 'Fail', `${what}: ${error.message}`);
    }
  }

  failed() {
    return this.results.filter(item => item.result === 'Fail');
  }
}

// The window also reports things that happen in it (a file field being opened, say). These are passed on here.
function hearEvents(page) {
  const answer = page.socket.onmessage;
  page.heard = [];
  page.socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method) page.heard.push(message);
    else answer(event);
  };
}

// Answers the system's Save and Open windows inside the program's main process with the files this check chose,
// in order; any other window is cancelled. Every window asked for is noted, so the check sees which ones Sheets opened.
function answerFileWindows(electron, chosen) {
  const { dialog } = electron;
  const store = (globalThis.brightdeskTestFiles ||= { save: dialog.showSaveDialog, open: dialog.showOpenDialog });
  store.asked = [];
  const queues = { save: [...(chosen?.save || [])], open: [...(chosen?.open || [])] };
  const note = (kind, given) => {
    const options = given.length > 1 ? given[given.length - 1] || {} : given[0] || {};
    const file = queues[kind].shift() || null;
    store.asked.push({ kind, title: String(options.title || ''), suggested: String(options.defaultPath || ''), extensions: (options.filters || []).flatMap(filter => filter.extensions || []), answered: file });
    return file;
  };
  dialog.showSaveDialog = async (...given) => {
    const file = note('save', given);
    return file ? { canceled: false, filePath: file } : { canceled: true, filePath: undefined };
  };
  dialog.showOpenDialog = async (...given) => {
    const file = note('open', given);
    return file ? { canceled: false, filePaths: [file] } : { canceled: true, filePaths: [] };
  };
  return true;
}

// Puts the program's own Save and Open windows back.
function restoreFileWindows(electron) {
  const store = globalThis.brightdeskTestFiles;
  if (!store) return false;
  electron.dialog.showSaveDialog = store.save;
  electron.dialog.showOpenDialog = store.open;
  return true;
}

// Runs one of the helpers above in the program's main process, with Electron as the main process sees it.
const inMain = action => `value => (${action})(process.mainModule.require('electron'), value)`;

// Opens the main process of the program, started with --inspect, or answers why it could not.
async function openMain(page) {
  try {
    return { main: await Page.open(page.mainPort, /./, 'node') };
  } catch (error) {
    return { notRun: `The program's main process could not be reached with --inspect (${error.message}), so the system's file windows could not be answered.` };
  }
}

// Accepts the Terms when the program asks for them (Linux packages do on first launch) and opens the work window.
// The main process is opened for inspection too, so the check can answer the system's Save and Open windows there.
async function openProduct(program, profile, internet) {
  const port = await freePort();
  const mainPort = await freePort();
  const child = start(program, profile, port, internet.port, [`--inspect=127.0.0.1:${mainPort}`]);
  const first = await Page.open(port, /(terms|index)\.html/i);
  if (/terms\.html/i.test(first.url)) {
    first.close();
    await agreeToTerms(port);
  } else first.close();
  const page = await Page.open(port, /index\.html/i);
  hearEvents(page);
  await until(
    'Brightdesk Sheets to finish opening',
    () => page.run("() => document.readyState === 'complete' && !!document.getElementById('formula-input') && typeof activeDoc === 'function' && !!document.querySelector('input.grid-cell')"),
    60
  );
  await pause(1500);
  await leaveHome(page);
  page.mainPort = mainPort;
  return { child, page };
}

const cellSelector = (row, col) => `input.grid-cell[data-row="${row}"][data-col="${col}"]`;

// Types into a cell and presses Enter, as a person does.
async function typeCell(page, row, col, words) {
  await page.type(cellSelector(row, col), words);
  await page.press('Enter');
  await until(`cell ${row},${col} to hold what was typed`, () => page.run('(row, col, words) => String(activeDoc().cells?.[row]?.[col] ?? "") === words', row, col, words), 10);
}

// A real mouse click on a cell; with Shift held it extends the chosen cells, as it does for a person.
async function clickCell(page, row, col, shift = false) {
  const at = await until(`cell ${row},${col} on screen`, () =>
    page.run(`selector => {
      const input = document.querySelector(selector);
      if (!input) return false;
      input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const box = input.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    }`, cellSelector(row, col))
  );
  const modifiers = shift ? 8 : 0;
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, modifiers });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1, modifiers });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1, modifiers });
  await pause(200);
}

async function chooseCells(page, top, left, bottom, right) {
  await clickCell(page, top, left);
  await clickCell(page, bottom, right, true);
  const range = await page.run('() => currentSheetRange()');
  if (range.top !== top || range.left !== left || range.bottom !== bottom || range.right !== right) throw new Error(`The mouse chose ${JSON.stringify(range)}`);
}

// Opens a ribbon tab by its place (Home, Insert, Formulas, Data, ...), so it works in every display language.
const TABS = { home: 0, insert: 1, formulas: 2, data: 3 };
async function openTab(page, tab) {
  await until(`the ${tab} tab`, () =>
    page.run(`at => {
      const tab = document.querySelectorAll('#ribbon-tabs .ribbon-tab')[at];
      if (!tab) return false;
      tab.click();
      return tab.getAttribute('aria-selected') === 'true';
    }`, TABS[tab])
  );
}

// Presses a ribbon button by the words on it or its label, also when its group is folded.
const pressRibbon = (page, caption) =>
  until(`the ribbon button "${caption}"`, () =>
    page.run(`caption => {
      const named = [...document.querySelectorAll('#toolbar button')].filter(item => !item.disabled && ((item.getAttribute('aria-label') || '').trim() === caption || item.textContent.trim() === caption));
      const button = named.find(item => item.getClientRects().length);
      if (button) {
        button.click();
        return true;
      }
      // In a narrow window the ribbon folds whole groups into one button. A person opens the group first.
      const group = named.map(item => item.closest('.bd-group.is-folded:not(.is-open)')).find(Boolean);
      group?.querySelector(':scope > .bd-ribbon-fold')?.click();
      return false;
    }`, caption)
  );

// Picks a line of the menu the last button opened.
const pickMenu = (page, caption) =>
  until(`the menu choice "${caption}"`, () =>
    page.run(`caption => {
      const item = [...document.querySelectorAll('.bd-menu button')].find(button => button.textContent.trim() === caption);
      if (!item) return false;
      item.click();
      return true;
    }`, caption)
  );

// Answers the product's own question box (a name for a table, say).
async function answer(page, question, words) {
  await page.type(`dialog[open] input[aria-label="${question}"]`, words);
  await page.click('OK');
}

const workbook = page => page.run('() => JSON.parse(JSON.stringify(activeDoc()))');
const kept = page => page.run("() => localStorage.getItem('brightdesk-docs-v3') || ''");
const shown = (page, row, col) => page.run('selector => document.querySelector(selector)?.value ?? null', cellSelector(row, col));
const shownRows = page => page.run("() => [...document.querySelectorAll('#sheet-wrap .sheet tbody tr')].map(row => Number(row.dataset.row))");

// Uses Find and replace and returns how many cells it reports.
async function find(page, words) {
  await page.run('() => window.findInSheet()');
  await page.type('dialog[open] input[type="text"]', words);
  await page.run("() => [...document.querySelectorAll('dialog[open]')].pop().querySelector('button[type=submit]').click()");
  const report = await until(`Find to answer for "${words}"`, () => page.run("() => [...document.querySelectorAll('dialog[open]')].pop()?.querySelector('.bd-problem')?.textContent || false"), 10);
  await page.run("() => [...document.querySelectorAll('dialog[open]')].pop()?.close()");
  const count = Number(/(\d+) cell/.exec(report)?.[1] || 0);
  if (!count) throw new Error(`Find said: ${report}`);
  return count;
}

// Ctrl+S, the way a person saves.
async function saveWithKeys(page) {
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 });
}

async function openSheet(page, name) {
  await until(`the sheet tab "${name}"`, () =>
    page.run(`name => {
      const tab = [...document.querySelectorAll('#sheet-tabs .sheet-tab')].find(item => item.textContent.trim() === name);
      if (!tab) return false;
      tab.click();
      return tab.getAttribute('aria-selected') === 'true';
    }`, name)
  );
}

// One second of a quiet tone, made here, so dictation has sound to work on without a microphone.
const DICTATE = `async () => {
  const sound = new Float32Array(16000);
  for (let i = 0; i < sound.length; i += 1) sound[i] = 0.05 * Math.sin((2 * Math.PI * 220 * i) / 16000);
  await window.brightdesk.startSpeech();
  try {
    const words = await window.brightdesk.recogniseSpeech(sound);
    return { started: true, answered: typeof words === 'string', words };
  } finally {
    await window.brightdesk.stopSpeech();
  }
}`;

async function main() {
  const program = process.argv[2] && path.resolve(process.argv[2]);
  if (!program || !fs.existsSync(program)) throw new Error('Give the path of the installed program.');
  const reportFile = process.argv.find(item => item.startsWith('--report='))?.slice('--report='.length);
  const label = process.argv.find(item => item.startsWith('--label='))?.slice('--label='.length) || 'installed program';

  const M = `BDS${crypto.randomBytes(5).toString('hex')}`;
  const plan = workbookPlan(M);
  // Every place customer words appear: cells, names, a file, and the folders on this computer.
  const words = { title: `Workbook ${M}`, sheet: `Budget ${M}`, table: `Sales${M}`, typedWhileFailing: `Typed while offline ${M}`, lastBeforeStop: `Last change ${M}`, imported: `${M}-csv`, legacy: `Legacy words ${M}-legacy` };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `brightdesk-accept-${M}-`));
  const profile = path.join(work, 'customer');
  const legacyProfile = path.join(work, 'earlier-customer');
  const importName = `import ${M}.csv`;
  const importFile = path.join(work, importName);
  fs.writeFileSync(importFile, `Product,Price\nFirst ${words.imported},5\nSecond ${words.imported},7\n`);

  const cases = new Cases();
  const internet = await standInInternet();
  let child;
  let page;
  let fontAskedAt = Infinity;
  const report = { product: 'Brightdesk Sheets', label, program, platform: `${os.type()} ${os.release()} ${os.version?.() || ''} (${process.platform} ${process.arch})`, commit: process.env.GITHUB_SHA || null, startedAt: new Date().toISOString() };
  try {
    // ---------- First launch: offline from the start ----------
    ({ child, page } = await openProduct(program, profile, internet));

    await cases.check('OF-003', 'Type a workbook, calculate, format, sort, make a table and a chart, filter, save and find', async () => {
      await page.type('#doc-title', words.title);
      await page.press('Tab');
      for (const [row, line] of plan.typed.entries())
        for (const [col, value] of line.entries()) if (value) await typeCell(page, row, col, value);
      // Formulas: the answers the grid shows once the cells are left.
      const sum = await until('the SUM answer', async () => ((await shown(page, plan.sum.row, plan.sum.col)) === plan.sum.shows ? plan.sum.shows : false), 10);
      const average = await until('the AVERAGE answer', async () => ((await shown(page, plan.average.row, plan.average.col)) === plan.average.shows ? plan.average.shows : false), 10);
      // Formatting: the heading cell made bold, a bundled font and a larger size, through the Home ribbon.
      await clickCell(page, 0, 0);
      await pressRibbon(page, 'Bold');
      const family = await page.run(`async () => {
        const library = (await window.brightdeskFonts.call('getLibrary')).value;
        const root = document.querySelector('#toolbar .bd-font-menu[data-kind="font"]');
        const input = root?.querySelector('input.bd-input[role="combobox"]');
        const source = document.querySelector('#toolbar select[aria-label="Font"]');
        if (!root || !input || !source) return null;
        const ready = library.families.find(item =>
          item.distribution === 'bundled' &&
          item.status === 'ready' &&
          item.family !== source.value
        );
        if (!ready) return null;
        // Use the same visible picker a customer uses. Its activation path updates
        // the hidden native select and dispatches both input and change events.
        input.focus();
        input.value = ready.family;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const option = [...root.querySelectorAll('.bd-list-row')].find(row => row.dataset.id === ready.id);
        if (!option) return null;
        option.click();
        return ready.family;
      }`);
      if (!family) throw new Error('No different bundled font could be selected through the visible Font picker.');
      await until('the font picker to select the chosen bundled family', () =>
        page.run(`name => document.querySelector('#toolbar select[aria-label="Font"]')?.value === name`, family), 10);
      const selectedSize = await page.run(`() => {
        const root = document.querySelector('#toolbar .bd-font-menu[data-kind="size"]');
        const input = root?.querySelector('input.bd-input[role="combobox"]');
        if (!root || !input) return null;
        input.click();
        const option = [...root.querySelectorAll('.bd-size-row')].find(row => row.textContent.trim() === '14');
        if (!option) return null;
        option.click();
        return root.querySelector('input.bd-input')?.value;
      }`);
      if (selectedSize !== '14') throw new Error('Font size 14 could not be selected through the visible size picker.');
      await until('the hidden font-size value to update', () =>
        page.run(`() => document.querySelector('#toolbar select[aria-label="Font size"]')?.value === '14'`), 10);
      // When the heading never takes the look, say what it holds instead, so a failure on one system can be read.
      let headingSeen = null;
      const look = await until('the heading cell to be formatted', async () => {
        const style = (await workbook(page)).styles?.A1;
        if (style?.bold === true && style.fontFamily === family && Number(style.fontSize) === 14) return style;
        headingSeen = {
          wanted: { bold: true, fontFamily: family, fontSize: 14 },
          style: style || null,
          ...(await page.run(`() => ({
            status: document.getElementById('sheet-status-message')?.textContent || '',
            focus: [document.activeElement?.tagName, document.activeElement?.id, document.activeElement?.className].filter(Boolean).join(' '),
            waiting: typeof waitingLook === 'undefined' ? 'unknown' : waitingLook,
            kept: typeof keptWords === 'undefined' ? 'unknown' : keptWords
          })`))
        };
        return false;
      }, 10).catch(error => {
        throw new Error(`${error.message} Seen: ${JSON.stringify(headingSeen)}`);
      });
      // Sort column A from A to Z, through Sort & filter on the Home ribbon.
      await clickCell(page, 1, 0);
      await pressRibbon(page, 'Sort & filter');
      await pickMenu(page, 'Sort A to Z');
      const sorted = await until('the rows to be sorted', async () => {
        const names = (await workbook(page)).cells.slice(1, 4).map(row => row[0]);
        return JSON.stringify(names) === JSON.stringify(plan.sortedNames) ? names : false;
      }, 10);
      if ((await shown(page, plan.sum.row, plan.sum.col)) !== plan.sum.shows) throw new Error('The SUM changed after sorting.');
      // A table from the heading and the three rows, through Format as table.
      await chooseCells(page, 0, 0, 3, 2);
      await pressRibbon(page, 'Format as table');
      await answer(page, 'Table name', words.table);
      const table = await until('the table', async () => (await workbook(page)).tables?.find(item => item.name === words.table), 10);
      // A column chart of the names and amounts, from the Insert ribbon.
      await chooseCells(page, 0, 0, 3, 1);
      await openTab(page, 'insert');
      await pressRibbon(page, 'Chart');
      const kind = await page.run("() => [...document.querySelectorAll('.bd-menu button')][0]?.textContent.trim()");
      await pickMenu(page, kind);
      const chart = await until('the chart on the sheet', async () => {
        const made = (await workbook(page)).extras?.charts?.[0];
        const drawn = await page.run('id => { const box = document.querySelector(`.sheet-chart[data-id="${id}"]`); return !!box && box.querySelectorAll("svg *, canvas").length > 0; }', made?.id || '');
        return made && drawn ? made : false;
      }, 10);
      await openTab(page, 'home');
      // Filter column C to "North", through the filter button the grid shows.
      await clickCell(page, 1, 0);
      await pressRibbon(page, 'Sort & filter');
      await pickMenu(page, 'Filter');
      await until('the filter buttons', () => page.run('col => { const button = document.querySelector(`.sheet-filter-trigger[data-column="${col}"]`); if (!button) return false; button.click(); return true; }', plan.filter.col));
      await until('the filter list', () => page.run(`keep => {
        const menu = document.querySelector('.sheet-filter-menu');
        if (!menu) return false;
        [...menu.querySelectorAll('button')].find(button => button.textContent.trim() === 'Clear selection').click();
        const box = menu.querySelector('input[type="checkbox"][aria-label="' + keep + '"]');
        if (!box) return false;
        box.click();
        return true;
      }`, plan.filter.keep));
      await page.run("() => [...document.querySelectorAll('.sheet-filter-menu button')].find(button => button.textContent.trim() === 'Apply').click()");
      const rows = await until('only the North rows to show', async () => {
        const now = await shownRows(page);
        return JSON.stringify(now) === JSON.stringify(plan.filter.rows) ? now : false;
      }, 10);
      // The sheet gets a name of the customer's own, typed on its tab after a double-click.
      await page.run("() => document.querySelector('#sheet-tabs .sheet-tab[aria-selected=\"true\"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))");
      await page.type('#sheet-tabs input.sheet-tab-name', words.sheet);
      await page.press('Enter');
      await until('the sheet name', async () => (await workbook(page)).worksheets.some(sheet => sheet.name === words.sheet), 10);
      // Save, as a person does, and check it is kept on this computer.
      await saveWithKeys(page);
      await until('everything to be kept on this computer', async () => {
        const text = await kept(page);
        return [words.title, words.sheet, words.table, ...plan.sortedNames, '=SUM(B2:B4)'].every(word => text.includes(word));
      }, 15);
      const found = await find(page, M);
      return `typed 4 rows and 2 formulas: SUM shows ${sum} and AVERAGE ${average}; heading made bold, ${look.fontFamily} ${look.fontSize}; column A sorted to ${JSON.stringify(sorted)} with the SUM unchanged; table ${table.name} over ${JSON.stringify(table.range)}; ${chart.type} chart drawn over ${JSON.stringify(chart.range)}; filter on column C left rows ${JSON.stringify(rows)}; sheet renamed; Ctrl+S kept it all; Find found the marker in ${found} cells`;
    });

    await cases.check('OF-003/OF-011 dictation', 'Dictation with the bundled speech model and no internet', async () => {
      const asked = internet.asked.length;
      const heard = await page.run(DICTATE);
      if (!heard.started || !heard.answered) throw new Error(JSON.stringify(heard));
      if (internet.asked.length !== asked) throw new Error(`Dictation asked the internet for: ${JSON.stringify(internet.asked.slice(asked))}`);
      return `the bundled speech model started, processed one second of generated sound and stopped without any network request; it produced ${heard.words ? `the words ${JSON.stringify(heard.words)}` : 'no words'} from synthetic sound (expected) - speech recognition itself was not verified. A real microphone was not used: the test computers have none.`;
    });

    await cases.check('OF-004', 'Bring in a CSV file through "From a file", work on it locally and find it', async () => {
      // The file field opens the system's Open window. The test takes its place and gives the field the file,
      // which is what the window would do once the customer chose it.
      await page.send('Page.enable');
      await page.send('Page.setInterceptFileChooserDialog', { enabled: true });
      const before = page.heard.length;
      await openTab(page, 'data');
      await pressRibbon(page, 'From a file');
      const chooser = await until('the file field to open', () => page.heard.slice(before).find(event => event.method === 'Page.fileChooserOpened'), 15);
      await page.send('DOM.setFileInputFiles', { files: [importFile], backendNodeId: chooser.params.backendNodeId });
      await until('the Get data window', () => page.run("() => !!document.querySelector('dialog[open]')?.textContent.includes('Get data from')"), 15);
      await page.run("() => [...document.querySelectorAll('dialog[open]')].pop().querySelector('button[type=submit]').click()");
      const sheet = await until('the new sheet with the file in it', async () => {
        const doc = await workbook(page);
        const active = doc.worksheets.find(item => item.id === doc.activeWorksheetId);
        return active && doc.cells.flat().filter(value => String(value).includes(words.imported)).length === 2 ? active.name : false;
      }, 15);
      await openTab(page, 'home');
      await typeCell(page, 0, 3, '=SUM(B2:B3)');
      const total = await until('the total of the imported prices', async () => ((await shown(page, 0, 3)) === '12' ? '12' : false), 10);
      const found = await find(page, words.imported);
      await page.send('Page.setInterceptFileChooserDialog', { enabled: false });
      return `the file became the sheet "${sheet}" with both rows, a formula over its prices shows ${total}, and Find found it in ${found} cells. Writing the exported workbook is checked next, in "OF-004 export file".`;
    });

    await cases.check('OF-004 export file', 'Export the workbook through Export and the system\u2019s Save window, and read the file back from disk', async () => {
      const { main, notRun } = await openMain(page);
      if (notRun) return { notRun };
      const file = path.join(work, `Exported ${M}`, `Workbook ${M}.xlsx`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const asked = internet.asked.length;
      try {
        await main.run(inMain(answerFileWindows), { save: [file] });
        // Export is the button the File page's Export entry uses.
        await page.run("() => document.getElementById('export-button').click()");
        const windows = await until("the system's Save window", async () => {
          const list = await main.run('() => globalThis.brightdeskTestFiles.asked');
          return list.length && list;
        }, 20);
        await until('the workbook on disk', () => fs.existsSync(file) && fs.statSync(file).size > 0, 30);
        await pause(1000);
        const ExcelJS = require('exceljs');
        const book = new ExcelJS.Workbook();
        await book.xlsx.readFile(file);
        const values = [];
        book.eachSheet(sheet => sheet.eachRow(row => row.eachCell(cell => values.push(String(cell.text ?? cell.value ?? '')))));
        const imported = values.filter(value => value.includes(words.imported)).length;
        if (windows.length !== 1 || windows[0].kind !== 'save' || !windows[0].extensions.includes('xlsx')) throw new Error(`Sheets asked for these windows: ${JSON.stringify(windows)}`);
        if (imported < 2) throw new Error(`The exported workbook held ${imported} cells with the imported words, of ${values.length} cells: ${JSON.stringify(values.slice(0, 12))}`);
        if (internet.asked.length !== asked) throw new Error(`Exporting asked the internet for: ${JSON.stringify(internet.asked.slice(asked))}`);
        return `in the installed program, Export opened the system's Save window (suggested "${windows[0].suggested}", file types: ${windows[0].extensions.join(', ')}); the test answered it with "${path.basename(file)}", and the workbook Sheets wrote opens with an Excel reader: ${book.worksheets.length} sheets, ${values.length} cells, both imported rows among them, with nothing asked of the internet. The window was answered inside the program's main process, reached with --inspect, because an unattended test cannot click it.`;
      } finally {
        await main.run(inMain(restoreFileWindows)).catch(() => {});
        main.close();
      }
    });

    // A change made, shown as saved, and then the power goes. Sheets asks for saved work to be written every second.
    // Column D of a row the filter shows, so the change is beside the table and the chart, not in them.
    await openSheet(page, words.sheet);
    await typeCell(page, 2, 3, words.lastBeforeStop);
    await until('the last change to be kept', async () => (await kept(page)).includes(words.lastBeforeStop), 10);
    await pause(2500);
    page.close();
    await cutPower(child);

    // ---------- A template import stopped half way, made on purpose while Sheets is closed ----------
    const templates = path.join(profile, 'Templates');
    const halfId = crypto.randomUUID();
    // The import writes a whole template in ".staging" and moves the finished folder into "Imported" in one step.
    // These are what a stop at each point leaves: a staging folder, and a folder whose description is cut short.
    fs.mkdirSync(path.join(templates, '.staging', halfId), { recursive: true });
    fs.writeFileSync(path.join(templates, '.staging', halfId, 'template.xlsx'), 'PK half');
    fs.mkdirSync(path.join(templates, 'Imported', halfId), { recursive: true });
    const description = JSON.stringify({ schemaVersion: 1, id: halfId, name: `Template ${M}`, file: 'template.xlsx', family: 'sheet' });
    fs.writeFileSync(path.join(templates, 'Imported', halfId, 'template.json'), description.slice(0, Math.floor(description.length / 2)));

    // ---------- Second launch: offline, same customer ----------
    ({ child, page } = await openProduct(program, profile, internet));

    await cases.check('OF-002/OF-003 reopen', 'Everything is there after a sudden stop and a restart', async () => {
      await until('the earlier work', async () => {
        const value = await kept(page);
        return [words.title, words.sheet, words.table, words.imported, ...plan.sortedNames].every(word => value.includes(word));
      }, 20);
      await openSheet(page, words.sheet);
      const doc = await workbook(page);
      const names = doc.cells.slice(1, 4).map(row => row[0]);
      if (JSON.stringify(names) !== JSON.stringify(plan.sortedNames)) throw new Error(`The sorted order was not kept: ${JSON.stringify(names)}`);
      const style = doc.styles?.A1 || {};
      if (style.bold !== true || !style.fontFamily || Number(style.fontSize) !== 14) throw new Error(`The formatting was not kept: ${JSON.stringify(style)}`);
      if (!doc.tables?.some(item => item.name === words.table)) throw new Error('The table was not kept.');
      if (!doc.extras?.charts?.length) throw new Error('The chart was not kept.');
      const sum = await until('the SUM after reopening', async () => ((await shown(page, plan.sum.row, plan.sum.col)) === plan.sum.shows ? plan.sum.shows : false), 10);
      const rows = await shownRows(page);
      if (JSON.stringify(rows.slice(0, 3)) !== JSON.stringify(plan.filter.rows)) throw new Error(`The filter was not kept: rows ${JSON.stringify(rows)}`);
      const title = await page.run("() => document.getElementById('doc-title').value");
      if (title !== words.title) throw new Error(`The workbook name was not kept: ${title}`);
      const found = await find(page, M);
      return `name, sheet name, sorted rows, bold ${style.fontFamily} ${style.fontSize}, table, chart and filter were kept; SUM still shows ${sum}; the imported sheet is there; Find found the marker in ${found} cells`;
    });

    await cases.check('OF-005', 'A change made just before a sudden stop is kept; a template import stopped half way is not offered', async () => {
      const doc = await workbook(page);
      if (String(doc.cells?.[2]?.[3] ?? '') !== words.lastBeforeStop) throw new Error('The change made 2.5 seconds before the sudden stop was lost.');
      const listed = await page.run('() => window.brightdesk.templates.list()');
      if (listed.some(item => item.id === halfId)) throw new Error('The half-imported template was offered.');
      if (!(await kept(page)).includes(words.table)) throw new Error('The workbook changed.');
      return `the change typed 2.5 seconds before the program was ended without warning was there after reopening, with the rest of the workbook; the template list (${listed.length} templates) did not offer the half-moved template, and a cut-short description did not stop the list from opening. Sheets keeps workbooks in Chromium's local storage, whose own journal cannot be stopped at a chosen byte from outside. A whole template is imported next, in "OF-005 complete template".`;
    });

    await cases.check('OF-005 complete template', 'Import a whole Excel template through File > New > Import a template and the system\u2019s Open window', async () => {
      const { main, notRun } = await openMain(page);
      if (notRun) return { notRun };
      // An Excel template made here, the kind a customer downloads from a template website.
      const ExcelJS = require('exceljs');
      const file = path.join(work, `Whole template ${M}.xlsx`);
      const book = new ExcelJS.Workbook();
      book.addWorksheet(`Plan ${M}`).addRows([['Item', 'Cost'], [`Template row ${M}`, 7]]);
      await book.xlsx.writeFile(file);
      const before = await page.run('() => window.brightdesk.templates.list()');
      try {
        await main.run(inMain(answerFileWindows), { open: [file] });
        await page.click('File');
        await until('the New page', () => page.run(`() => {
          const button = document.querySelector('button[data-page="new"]');
          if (!button) return false;
          button.click();
          return button.getAttribute('aria-current') === 'page';
        }`), 15);
        await page.click('Import a template\u2026');
        const windows = await until("the system's Open window", async () => {
          const list = await main.run('() => globalThis.brightdeskTestFiles.asked');
          return list.length && list;
        }, 20);
        const added = await until('the imported template', async () => (await page.run('() => window.brightdesk.templates.list()')).find(item => !before.some(old => old.id === item.id)), 30);
        const status = await until('the import message', () => page.run("() => document.querySelector('.bd-tpl-own [role=\"status\"]')?.textContent || ''"), 10);
        const listed = await page.run('() => window.brightdesk.templates.list()');
        if (!/Template imported/.test(status)) throw new Error(`The File page said "${status}".`);
        if (windows.length !== 1 || windows[0].kind !== 'open' || !windows[0].extensions.some(type => /^xl/.test(type))) throw new Error(`Sheets asked for these windows: ${JSON.stringify(windows)}`);
        if (listed.some(item => item.id === halfId)) throw new Error('The half-imported template was offered after a whole one was imported.');
        return `in the installed program, File > New > Import a template\u2026 opened the system's Open window ("${windows[0].title}", file types: ${windows[0].extensions.join(', ')}); the test answered it with "${path.basename(file)}", made here with an Excel writer, and Sheets kept it as "${added.name}" and said "${status}", while the half-imported template was still not offered (${listed.length} templates listed). The window was answered inside the program's main process, reached with --inspect, because an unattended test cannot click it.`;
      } finally {
        await main.run(inMain(restoreFileWindows)).catch(() => {});
        main.close();
        await page.press('Escape').catch(() => {});
      }
    });

    await cases.check('OF-011', 'Bundled fonts and language packs work offline; a language that is not provided only affects itself', async () => {
      const fonts = await page.run(`async () => {
        const library = await window.brightdeskFonts.call('getLibrary');
        const families = library.value?.families || [];
        const bundled = families.filter(item => item.distribution === 'bundled' && item.status === 'ready');
        const first = bundled.find(item => item.files?.length);
        const face = first && (await window.brightdeskFonts.call('loadFace', first.id, first.files[0].face.id));
        const bytes = face?.value?.byteLength ?? face?.value?.length ?? 0;
        return { bundled: bundled.length, family: first?.family, bytes, error: library.error?.message || face?.error?.message };
      }`);
      if (!fonts.bundled || !fonts.bytes) throw new Error(`Bundled fonts: ${JSON.stringify(fonts)}`);
      const languages = await page.run(`async () => {
        const packs = await window.brightdesk.listLanguagePacks();
        const code = (packs.available || []).map(pack => pack.code).find(item => !/^en/i.test(item));
        const installed = code ? await window.brightdesk.installLanguagePack(code) : null;
        const proofing = code ? await window.brightdesk.setProofingLanguage(code) : null;
        let missing;
        try { await window.brightdesk.installLanguagePack('zz-ZZ'); missing = 'accepted'; } catch (error) { missing = error.message; }
        return { offered: (packs.available || []).length, code, installed, proofing, missing };
      }`);
      if (!languages.installed?.ok) throw new Error(`Language pack: ${JSON.stringify(languages)}`);
      if (languages.missing === 'accepted') throw new Error('A language that is not provided was accepted.');
      if (!(await kept(page)).includes(words.table)) throw new Error('The workbook changed.');
      return `${fonts.bundled} bundled font families, ${fonts.family} read (${fonts.bytes} bytes); language pack ${languages.code} of ${languages.offered} installed and chosen for proofing (${JSON.stringify(languages.proofing)}); a language that is not provided gave only its own message ("${String(languages.missing).slice(0, 120)}")`;
    });

    await cases.check('OF-011 spelling', 'A wrong word in a text box gets corrections offline', async () => {
      const set = await page.run("() => window.brightdesk.setProofingLanguage('en-AU')");
      await page.run(`() => {
        const box = document.createElement('textarea');
        box.id = 'spelling-box';
        box.style.cssText = 'position:fixed;left:200px;top:300px;width:600px;height:60px;z-index:2147483647;font:30px sans-serif;padding:0;border:0';
        (document.querySelector('dialog[open]') || document.body).append(box);
      }`);
      let choices = [];
      // The checker of Windows starts with the first word, so type again until it answers.
      for (let i = 0; i < 12 && choices.length < 4; i += 1) {
        await page.run("() => { const box = document.getElementById('spelling-box'); document.querySelector('.bd-spelling-menu')?.hidePopover(); box.value = ''; box.focus(); }");
        for (const key of 'recieved here ') {
          await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
          await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
        }
        await new Promise(done => setTimeout(done, 1000));
        for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: 240, y: 318, button: 'right', clickCount: 1 });
        await new Promise(done => setTimeout(done, 500));
        choices = await page.run("() => [...document.querySelectorAll('.bd-spelling-menu button')].map(button => button.textContent)");
      }
      await page.run("() => { document.querySelector('.bd-spelling-menu')?.hidePopover(); document.getElementById('spelling-box').remove(); }");
      if (!choices.includes('received')) throw new Error(`Spelling: ${JSON.stringify({ set, choices })}`);
      return `"recieved" was found wrong and "received" was offered (${set.code || 'the checker of macOS'})`;
    });

    await cases.check('OF-007', 'The update check and a font download fail cleanly offline while work goes on and saves', async () => {
      fontAskedAt = Math.min(fontAskedAt, internet.asked.length);
      await page.run(`() => {
        const settle = promise => Promise.race([Promise.resolve(promise).then(value => ({ settled: true, value }), error => ({ settled: true, error: String(error?.message || error) })), new Promise(done => setTimeout(() => done({ settled: false }), 30000))]);
        window.brightdeskAcceptanceOptional = (async () => {
          const library = (await window.brightdeskFonts.call('getLibrary')).value;
          const wanted = library.families.find(item => item.status === 'download-required');
          const download = wanted ? settle(window.brightdeskFonts.call('download', wanted.id)) : Promise.resolve({ settled: true, value: 'none to download' });
          const update = settle(window.brightdesk.checkForUpdates());
          const [fontResult, updateResult] = await Promise.all([download, update]);
          const after = wanted && (await window.brightdeskFonts.call('getLibrary')).value.families.find(item => item.id === wanted.id);
          return { font: wanted?.family, fontId: wanted?.id, fontResult, statusAfter: after?.status, updateResult };
        })();
        return true;
      }`);
      // Typing in the grid while both are still under way.
      await typeCell(page, 3, 3, words.typedWhileFailing);
      const outcome = await page.run('() => window.brightdeskAcceptanceOptional');
      if (!outcome.fontResult.settled || !outcome.updateResult.settled) throw new Error(`An optional action did not finish: ${JSON.stringify(outcome)}`);
      if (outcome.fontId && (!outcome.fontResult.value?.error || outcome.statusAfter !== 'download-required')) throw new Error(`The font download claimed to work offline or left something behind: ${JSON.stringify(outcome)}`);
      await until('the words typed meanwhile to be kept', async () => (await kept(page)).includes(words.typedWhileFailing), 15);
      return `font "${outcome.font}" download ended with "${String(outcome.fontResult.value?.error?.message || '').slice(0, 120)}" and stayed not downloaded; update check answered ${JSON.stringify(outcome.updateResult.value || outcome.updateResult.error).slice(0, 160)}; typing in a cell meanwhile was saved`;
    });

    await cases.check('OF-008', 'After reconnecting, without a restart, the optional action works again and nothing is repeated by itself', async () => {
      internet.connected = true;
      const before = internet.asked.length;
      await pause(10000);
      const unasked = internet.asked.slice(before).filter(target => !UPDATE_HOSTS.test(target));
      if (unasked.length) throw new Error(`Requests nobody asked for after reconnecting: ${JSON.stringify(unasked)}`);
      await page.run("() => window.brightdeskFonts.call('refreshCatalogue')");
      if (!internet.reached.includes(FONT_HOST)) throw new Error('Asking for new fonts did not reach the catalogue after reconnecting.');
      const text = await kept(page);
      if (![words.table, words.typedWhileFailing, words.imported, words.lastBeforeStop].every(word => text.includes(word))) throw new Error('The work changed after reconnecting.');
      return 'nothing was asked for in the 10 seconds after reconnecting (the failed font download was not repeated); asking for new fonts reached the catalogue again; the work was unchanged';
    });
    internet.connected = false;
    page.close();
    await cutPower(child);

    // ---------- Earlier storage format: a fresh customer whose workbook is in the format before several sheets ----------
    await cases.check('OF-012', 'A workbook kept in the earlier format is moved to the current one offline', async () => {
      ({ child, page } = await openProduct(program, legacyProfile, internet));
      await page.run(`words => {
        localStorage.removeItem('brightdesk-docs-v3');
        localStorage.setItem('brightdesk-docs-v2', JSON.stringify({ sheets: { title: 'Earlier workbook', cells: [[words, '4', '5', '=B1*C1']] } }));
      }`, words.legacy);
      await pause(4000);
      page.close();
      await cutPower(child);
      ({ child, page } = await openProduct(program, legacyProfile, internet));
      const moved = await until('the earlier workbook in the current format', async () => {
        const doc = await workbook(page);
        return doc.cells?.[0]?.[0] === words.legacy && doc.worksheets?.length ? { sheets: doc.worksheets.map(sheet => sheet.name), title: doc.title } : false;
      }, 20);
      const product = await until('the earlier formula to calculate', async () => ((await shown(page, 0, 3)) === '20' ? '20' : false), 10);
      await typeCell(page, 1, 0, 'Earlier workbook kept');
      await until('the moved workbook to be saved in the current format', async () => {
        const text = await kept(page);
        return text.includes(words.legacy) && text.includes('worksheets');
      }, 15);
      page.close();
      await cutPower(child);
      return `the earlier workbook "${moved.title}" opened as sheets ${JSON.stringify(moved.sheets)} with its words, its formula shows ${product}, and it was saved in the current format after an edit. A migration stopped half way was not tested: the move happens in memory and is written only by the next save.`;
    });
    page = null;
    child = null;

    // ---------- What went out ----------
    await cases.check('OF-010', 'No customer words, file names or folders were sent; only allowed places were asked for', async () => {
      const leaks = findWords(internet.carried, [M, profile, work, importName]);
      if (leaks.length) throw new Error(`Customer words in requests: ${JSON.stringify(leaks)}`);
      const places = [...new Set(internet.asked)];
      const outside = places.filter(target => target !== FONT_HOST && !UPDATE_HOSTS.test(target));
      if (outside.length) throw new Error(`Places outside the allowlist: ${JSON.stringify(outside)}`);
      const earlyFont = internet.asked.slice(0, fontAskedAt).filter(target => target === FONT_HOST);
      if (earlyFont.length) throw new Error('The font catalogue was asked before the customer asked for a font.');
      return `${internet.carried.length} requests were inspected (start lines, headers and the start of each secure connection; the stand-in hangs up there, so nothing more could be sent); none carried the marker ${M}, the CSV file name or the customer folders. Places asked for: ${places.join(', ') || 'none'}`;
    });

    report.notRun = [
      { id: 'OF-007 language-resource download', reason: 'Brightdesk Sheets offers no online language-resource download; its language packs are bundled.' },
      { id: 'OF-012 interrupted migration', reason: 'The move to the current format is done in memory and written by the next save; there is no separate migration write to interrupt.' },
      { id: 'Dictation with real speech', reason: 'The test computers have no microphone and generated sound has no words in it, so speech recognition itself was not verified.' }
    ];
  } catch (error) {
    const view = page ? await page.describe().catch(() => 'window gone') : 'no window';
    cases.record('run', 'Fail', `${error.message}\nWindow: ${view}\nProgram said: ${child?.said.slice(-1500)}`);
  } finally {
    page?.close();
    if (child) await cutPower(child);
    internet.close();
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }

  report.finishedAt = new Date().toISOString();
  report.cases = cases.results;
  report.addresses = [...new Set(internet.asked)];
  if (reportFile) {
    fs.mkdirSync(path.dirname(path.resolve(reportFile)), { recursive: true });
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  }
  const failed = cases.failed();
  if (failed.length) throw new Error(`${failed.length} offline acceptance case(s) failed on ${label}: ${failed.map(item => item.id).join(', ')}`);
  const open = cases.results.filter(item => item.result !== 'Pass').map(item => `${item.id} (${item.result})`);
  console.log(`No offline acceptance case failed on ${label} (${report.platform}).${open.length ? ` Not passed and recorded as such: ${open.join(', ')}.` : ''}`);
}

module.exports = { findWords, workbookPlan, openProduct, answerFileWindows, restoreFileWindows };

if (require.main === module)
  main().then(
    () => process.exit(0),
    error => {
      console.error(error.message);
      process.exit(1);
    }
  );
