'use strict';

// Records and runs macros in a real Brightdesk Sheets window with real typing and clicks, and the network off.
// Run by tests/macros.e2e.test.js; it writes what it found to BRIGHTDESK_MACROS_RESULT.

const { app, dialog, session } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const profile = process.env.BRIGHTDESK_MACROS_PROFILE;
const resultFile = process.env.BRIGHTDESK_MACROS_RESULT;
const pictures = process.env.BRIGHTDESK_MACROS_PICTURES;
app.setPath('userData', profile);
app.setAppPath(root);
// The same language on every computer: Windows and macOS do not listen to LANG.
app.getPreferredSystemLanguages = () => ['en-AU'];
app.getSystemLocale = () => 'en-AU';
app.getLocale = () => 'en-AU';
app.getLocaleCountryCode = () => 'AU';
// The names of the buttons are Australian English on every computer that runs this.
app.getPreferredSystemLanguages = () => ['en-AU'];
app.getSystemLocale = () => 'en-AU';
app.getLocale = () => 'en-AU';
app.getLocaleCountryCode = () => 'AU';
const terms = fs.readFileSync(path.join(root, 'TERMS_AND_CONDITIONS.txt'), 'utf8');
fs.writeFileSync(
  path.join(profile, 'terms-acceptance.json'),
  JSON.stringify({
    accepted: true,
    termsSha256: crypto.createHash('sha256').update(terms).digest('hex')
  })
);
dialog.showMessageBox = async () => ({ response: 1 });

const wait = time => new Promise(resolve => setTimeout(resolve, time));
const result = { steps: {}, problems: [], requests: [] };
const finish = code => {
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 1));
  app.exit(code);
};
app.whenReady().then(() => {
  session.defaultSession.enableNetworkEmulation({ offline: true });
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, answer) => {
    result.requests.push(details.url);
    answer({ cancel: true });
  });
});
setTimeout(() => {
  result.error = 'The window took too long.';
  finish(1);
}, 150000).unref();

let started = false;
app.on('browser-window-created', (_event, window) => {
  if (started) return;
  started = true;
  window.webContents.on('console-message', event => {
    if (event.level === 'error') result.problems.push(event.message);
  });
  window.webContents.once('did-finish-load', () => {
    drive(window).then(
      () => finish(0),
      error => {
        result.error = String(error?.stack || error);
        finish(1);
      }
    );
  });
});

async function drive(window) {
  const contents = window.webContents;
  const page = code => contents.executeJavaScript(code, true);
  window.setContentSize(1500, 950);
  window.show();
  window.focus();
  contents.focus();
  contents.debugger.attach('1.3');
  const send = (method, params) => contents.debugger.sendCommand(method, params);
  const picture = async name => {
    if (pictures) fs.writeFileSync(path.join(pictures, `${name}.png`), (await contents.capturePage()).toPNG());
  };
  const centre = (selector, words = '') =>
    page(`(() => {
      const part = [...document.querySelectorAll(${JSON.stringify(selector)})].find(found => found.checkVisibility() &&
        (${JSON.stringify(words)} === '' || (found.getAttribute('aria-label') || found.textContent).trim() === ${JSON.stringify(words)}));
      if (!part) return null;
      part.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = part.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  async function click(selector, words) {
    let box = null;
    for (let tries = 0; tries < 60 && !box; tries += 1) {
      box = await centre(selector, words);
      if (!box) await wait(100);
    }
    if (!box) {
      await picture('missing');
      const there = await page(
        `[...document.querySelectorAll(${JSON.stringify(selector)})].map(part => (part.getAttribute('aria-label') || part.textContent).trim()).join(' | ')`
      );
      throw new Error(`Nothing to click for ${selector} ${words || ''}. There: ${there}`);
    }
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', {
        type,
        ...box,
        button: 'left',
        clickCount: 1
      });
    await wait(200);
  }
  const type = async words => {
    for (const letter of words) await send('Input.insertText', { text: letter });
    await wait(150);
  };
  async function press(key, keyCode, modifiers = 0, code = key) {
    // Enter only starts a new line when it types something too.
    const typed = key === 'Enter' ? { type: 'keyDown', text: '\r' } : { type: 'rawKeyDown' };
    await send('Input.dispatchKeyEvent', { ...typed, key, code, windowsVirtualKeyCode: keyCode, modifiers });
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      modifiers
    });
    await wait(250);
  }
  const cell = (row, col) => `input.grid-cell[data-row="${row}"][data-col="${col}"]`;
  const tab = name => click('#ribbon-tabs button', name);
  const tool = name => click('#toolbar .bd-tool', name);
  const read = () =>
    page(`(() => {
      const doc = activeDoc();
      const saved = JSON.parse(localStorage.getItem('brightdesk-sheets-macros') || '{"macros":[]}').macros;
      return {
        cells: doc.cells.slice(0, 12).map(row => row.slice(0, 5)), styles: doc.styles, macros: saved,
        sheet: doc.worksheets.find(item => item.id === doc.activeWorksheetId).name,
        shown: document.getElementById('save-status').textContent,
        pill: document.querySelector('.bd-macro-pill')?.textContent || '',
        buttons: [...document.querySelectorAll('#toolbar .bd-tool')].map(button => (button.getAttribute('aria-label') || button.textContent).trim())
      };
    })()`);
  async function record(name, { shortcut = '', here = false } = {}) {
    await tab('Developer');
    await tool('Record macro');
    await page(`document.querySelector('dialog.bd-macros input[type=text]').value = ${JSON.stringify(name)};
      document.querySelector('dialog.bd-macros select').value = ${JSON.stringify(shortcut)};
      document.querySelector('dialog.bd-macros input[type=checkbox]').checked = ${here};`);
    await picture(`record-${name}`);
    await click('dialog.bd-macros button', 'Record macro');
    await wait(300);
  }
  const stop = async () => {
    await click('.bd-macro-pill button');
    await wait(300);
  };

  // Turns the Developer tab on or off under File, Options, as somebody would.
  const switchDeveloperTab = async now => {
    await click('button', 'File');
    await click('.bd-file-rail button[data-page="options"]');
    await picture('settings');
    await click('.bd-options-list button', 'Customise the ribbon');
    await click('.bd-ribbon-tree > li[data-key="developer"] .bd-ribbon-tick');
    await picture(`options-${now}`);
    await click('.bd-options-foot button', 'OK');
  };
  const tabs = () => page(`[...document.querySelectorAll('#ribbon-tabs button')].map(part => (part.getAttribute('aria-label') || part.textContent).trim())`);
  const openBlank = async () => {
    const card = `[...document.querySelectorAll('.bd-tpl-card')].find(item => item.textContent.includes('Blank workbook'))`;
    for (let tries = 0; tries < 60 && !(await page(`Boolean(${card})`)); tries += 1) await wait(200);
    await page(`${card}.click()`);
    await wait(2000);
  };
  await openBlank();

  // 0. The Developer tab is hidden at first. Once it is turned on, it is still there when the window opens again.
  result.steps.tabsAtFirst = await tabs();
  await switchDeveloperTab('Off');
  result.steps.tabsOn = await tabs();
  contents.reload();
  await new Promise(resolve => contents.once('did-finish-load', resolve));
  await openBlank();
  result.steps.tabsAfterRestart = await tabs();
  await tab('Developer');
  await picture('developer');
  result.steps.developerTools = await page(
    `[...document.querySelectorAll('#toolbar button')].filter(part => part.checkVisibility()).map(part => [(part.getAttribute('aria-label') || part.textContent).trim(), part.disabled || part.getAttribute('aria-disabled') === 'true'])`
  );

  // Relative references are ticked for the next macro, and each control has a button of its own.
  await tool('Use relative references');
  await tool('Record macro');
  result.steps.isRelative = await page(`document.querySelector('dialog.bd-macros input[type=checkbox]').checked`);
  await page(`document.querySelector('dialog[open]').close()`);
  await tool('Use relative references');
  result.steps.controls = [];
  for (const name of ['Button', 'Spinner (up and down)', 'Slider', 'Tick box', 'Choose one', 'Drop-down list']) {
    await tool(name);
    result.steps.controls.push(
      await page(`(() => { const list = document.querySelector('dialog[open] select'); return [list.value, list.selectedOptions[0].textContent]; })()`)
    );
    await page(`document.querySelector('dialog[open]').close()`);
  }

  // 1. A heading and a formula in fixed cells, made bold and coloured from a menu.
  await click(cell(4, 3));
  await record('Heading', { shortcut: 'Alt+Shift+1' });
  await click(cell(0, 0));
  await type('Sales');
  await press('Enter', 13);
  await type('5');
  await press('Enter', 13);
  await type('=A2*2');
  await press('Enter', 13);
  await click(cell(0, 0));
  await tab('Home');
  await tool('Bold');
  await tool('Fill colour');
  await click('.bd-menu button', 'Green');
  await picture('recording');
  result.steps.recording = await read();
  await stop();
  result.steps.recorded = await read();

  // 2. A new workbook, and the shortcut does it all again. Undo takes it back in one go, and Redo gives it back.
  await page(`activeDoc().cells = [['']]; activeDoc().styles = {}; workbookModel.syncActiveWorksheet(activeDoc()); renderSheet();`);
  await click(cell(6, 2));
  await press('!', 49, 1 | 8, 'Digit1');
  await wait(1200);
  result.steps.ran = await read();
  await page(`applySheetHistory('undo')`);
  await wait(200);
  result.steps.undone = await read();
  await page(`applySheetHistory('redo')`);
  await wait(200);
  result.steps.redone = await read();

  await press('!', 49, 1 | 8, 'Digit1');
  await wait(1200);
  result.steps.again = await read();

  // 3. The same steps from the cell that is chosen: the formula follows.
  await page(`activeDoc().cells = [['']]; activeDoc().styles = {}; workbookModel.syncActiveWorksheet(activeDoc()); renderSheet();`);
  await click(cell(0, 0));
  await record('Double', { here: true });
  await type('7');
  await press('Enter', 13);
  await type('=A1*2');
  await press('Enter', 13);
  await stop();
  await click(cell(4, 2));
  await tab('Developer');
  await tool('Macros');
  await picture('list');
  await page(`[...document.querySelectorAll('dialog.bd-macros li')].find(line => line.textContent.includes('Double')).querySelector('button.is-main').click()`);
  await wait(1200);
  result.steps.relative = await read();

  // 4. The steps can be seen and changed, and a macro can be deleted.
  await tool('Macros');
  await page(`[...document.querySelectorAll('dialog.bd-macros li')][0].querySelectorAll('button')[1].click()`);
  await wait(400);
  await picture('steps');
  result.steps.shown = await page(`[...document.querySelectorAll('dialog.bd-macros ol li > span')].map(line => line.textContent)`);
  await page(`document.querySelector('dialog.bd-macros input[type=text]').value = 'Title row'`);
  await click('dialog.bd-macros button', 'Save');
  await wait(400);
  await page(`window.confirm = () => true; [...document.querySelectorAll('dialog.bd-macros li')][1].querySelectorAll('button')[2].click()`);
  result.steps.changed = await read();
  await click('dialog.bd-macros button', 'Close');

  // 5. Undo while recording takes the wrong step out of the macro too.
  await record('Careful');
  await click(cell(8, 0));
  await type('wrong');
  await press('Enter', 13);
  await press('z', 90, 2, 'KeyZ');
  await click(cell(8, 0));
  await type('right');
  await press('Enter', 13);
  await stop();
  result.steps.careful = (await read()).macros.at(-1);

  // What is done in a pause is left out. Undo after it does not reach back past the pause.
  await click(cell(9, 0));
  await record('Paused');
  await click(cell(9, 0));
  await type('kept');
  await press('Enter', 13);
  await tool('Pause recording');
  await picture('paused');
  await click(cell(9, 1));
  await type('left out');
  await press('Enter', 13);
  await tool('Resume recording');
  await click(cell(9, 2));
  await press('z', 90, 2, 'KeyZ');
  await click(cell(9, 2));
  await type('also');
  await press('Enter', 13);
  await stop();
  result.steps.paused = (await read()).macros.at(-1);

  // 6. The right-click menu of a cell and its small bar are written down as the same steps on the ribbon.
  const fresh = `activeDoc().cells = [['one', 'two', ''], ['three', 'four', ''], ['', '', 'keep']]; activeDoc().styles = {};
    workbookModel.syncActiveWorksheet(activeDoc()); renderSheet(); renderToolbar();`;
  await page(fresh);
  await click(cell(2, 2));
  await record('Menu', { shortcut: 'Alt+Shift+2' });
  const rightClick = async (row, col) => {
    const box = await centre(cell(row, col));
    const at = { x: Math.round(box.x), y: Math.round(box.y), button: 'right', clickCount: 1 };
    contents.sendInputEvent({ type: 'mouseDown', ...at });
    contents.sendInputEvent({ type: 'mouseUp', ...at });
    await wait(600);
  };
  await rightClick(0, 0);
  await click('.bd-mini-toolbar button', 'Bold');
  await rightClick(0, 0);
  await click('.bd-mini-toolbar button', 'Fill colour');
  await click('.bd-menu-colours button', 'Green');
  await rightClick(0, 1);
  await picture('menu');
  await click('.bd-spelling-menu button', 'Clear contents');
  await rightClick(1, 0);
  await click('.bd-spelling-menu button', 'Insert rows above');
  await stop();
  result.steps.menu = await read();
  await page(fresh);
  await click(cell(2, 2));
  await press('@', 50, 1 | 8, 'Digit2');
  await wait(1200);
  result.steps.menuRan = await read();

  // 7. A locked sheet stops the macro, says where, and nothing half done is left.
  await page(`setCell(0, 0, 'mine'); renderSheet();`);
  await tab('Review');
  await tool('Protect sheet');
  await wait(300);
  await page(`document.querySelector('dialog[open] button.is-main')?.click()`);
  await press('!', 49, 1 | 8, 'Digit1');
  await wait(800);
  result.steps.locked = await read();

  // 8. Dark mode.
  await page(`localStorage.setItem('brightdesk-window-theme', 'dark'); document.documentElement.classList.add('bd-dark');`);
  await tab('Developer');
  await tool('Macros');
  await picture('dark');

  // The tab can be turned off again. Alt+F8 still opens the list.
  await page(`document.querySelector('dialog[open]')?.close()`);
  await tab('Developer');
  await switchDeveloperTab('On');
  result.steps.tabsOff = await tabs();
  await press('F8', 119, 1);
  result.steps.listWhileHidden = await page(`document.querySelector('dialog[open].bd-macros h2, dialog[open].bd-macros h3')?.textContent || ''`);
}

require(path.join(root, 'src', 'main.js'));
