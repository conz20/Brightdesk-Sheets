'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAutosave } = require('../src/frame/autosave');
const { MAX_LENGTH, buildEmailLink } = require('../src/frame/email-link');
const { guardUnsavedClose } = require('../src/frame/unsaved-close-guard');
const { ICON_PATHS } = require('../src/frame/frame-icons');
const cellFormatting = require('../src/cell-formatting');
const workbookModel = require('../src/workbook-model');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'src', name), 'utf8');

test('AutoSave on stores every change; off waits for Save', () => {
  let document = 'a';
  let stored = 'a';
  const seen = [];
  const autosave = createAutosave({
    read: () => document,
    write: () => {
      stored = document;
      return true;
    },
    onChange: ({ enabled, unsaved }) => seen.push([enabled, unsaved])
  });
  document = 'b';
  autosave.change();
  assert.equal(stored, 'b');
  autosave.setEnabled(false);
  document = 'c';
  autosave.change();
  assert.equal(stored, 'b');
  assert.deepEqual(seen.at(-1), [false, true]);
  autosave.save();
  assert.equal(stored, 'c');
  assert.deepEqual(seen.at(-1), [false, false]);
});

test('the question before closing is asked in the chosen language, and in English without one', async () => {
  const german = JSON.parse(read('window-words/de-DE.json'));
  for (const [say, expected] of [
    [undefined, ['Save', "Don't save", 'Cancel', 'Do you want to save your changes?']],
    [text => german[text] ?? text, ['Speichern', 'Nicht speichern', 'Abbrechen', 'Möchten Sie Ihre Änderungen speichern?']]
  ]) {
    const window = Object.assign(new EventEmitter(), { isDestroyed: () => false, close: () => window.emit('close', { preventDefault() {} }) });
    let asked = null;
    const guard = guardUnsavedClose({
      window,
      productName: 'Brightdesk Sheets',
      ...(say && { say }),
      showMessageBox: async options => {
        asked = options;
        return { response: 2 };
      },
      finish: async () => true
    });
    guard.setUnsaved(true);
    window.close();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([...asked.buttons, asked.message], expected);
    assert.equal(asked.detail === "AutoSave is off. If you don't save, your latest changes will be lost.", !say);
  }
  // The window sends the code of a language and never the words themselves.
  assert.match(read('preload.js'), /setWindowLanguage: code => ipcRenderer\.invoke\('window:language', String\(code\)\)/);
  assert.match(read('frame/desktop-frame.js'), /handle\('window:language', async code => \{\s+words = await readWords\(code\);/);
  assert.match(read('main.js'), /readWords: code => readWindowWords\(code\)/);
});

test('closing with unsaved work asks, and Cancel or a failed save keeps the window open', async () => {
  for (const [response, saved, closes] of [
    [0, true, true],
    [0, false, false],
    [1, false, true],
    [2, true, false]
  ]) {
    const window = new EventEmitter();
    let closed = false;
    window.isDestroyed = () => false;
    window.close = () => {
      let stopped = false;
      window.emit('close', { preventDefault: () => (stopped = true) });
      if (!stopped) closed = true;
    };
    const titles = [];
    const guard = guardUnsavedClose({
      window,
      productName: 'Brightdesk Sheets',
      showMessageBox: async ({ title }) => {
        titles.push(title);
        return { response };
      },
      finish: async () => saved
    });
    guard.setUnsaved(true);
    window.close();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(closed, closes, `answer ${response}, saved ${saved}`);
    assert.deepEqual(titles, ['Brightdesk Sheets']);
  }
});

test('email only ever opens a new message, and long sheets are shortened', () => {
  const { link } = buildEmailLink({ subject: 'https://example.com', body: 'file:///x\nnext' });
  assert.ok(link.startsWith('mailto:?subject='));
  assert.ok(link.includes('%0D%0A'));
  const long = buildEmailLink({ subject: 'Budget', body: '🌱 é '.repeat(4000) });
  assert.equal(long.shortened, true);
  assert.ok(long.link.length <= MAX_LENGTH);
  assert.doesNotThrow(() => decodeURIComponent(long.link));
});

test('alignment, size and borders are kept, and anything else is refused', () => {
  const style = { align: 'center', fontSize: 14, border: 'all' };
  assert.deepEqual(
    Object.entries(cellFormatting.normalizeCellStyle(style)).filter(([key]) => key in style),
    Object.entries(style)
  );
  const bad = cellFormatting.normalizeCellStyle({ align: 'url(x)', fontSize: 999, border: 'red' });
  assert.ok(!('align' in bad) && !('fontSize' in bad) && !('border' in bad));
  const cleared = cellFormatting.updateCellStyle({ A1: style }, 'A1', { align: null, border: null });
  assert.ok(!('align' in cleared.A1) && !('border' in cleared.A1) && cleared.A1.fontSize === 14);
  const workbook = workbookModel.normalizeWorkbook({ title: 'x', cells: [['1']], styles: { A1: style } }, [['']]);
  assert.deepEqual(workbook.styles.A1, style);
});

test('alignment, size and borders go into an Excel workbook and come back', async t => {
  const ExcelJS = require('exceljs');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-window-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const filePath = path.join(folder, 'look.xlsx');
  const { exportOfficeFile, openOfficeFile } = require('../src/file-service');
  const style = { bold: true, align: 'right', fontSize: 18, border: 'all' };
  await exportOfficeFile({ kind: 'sheets', title: 'Look', rows: [['Hello']], cells: [['Hello']], styles: { A1: style } }, filePath);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const cell = workbook.worksheets[0].getCell('A1');
  assert.equal(cell.alignment.horizontal, 'right');
  assert.equal(cell.font.size, 18);
  assert.equal(cell.border.top.style, 'thin');
  const opened = await openOfficeFile(filePath);
  const found = (opened.styles || opened.docs?.sheets?.styles || opened.worksheets?.[0]?.styles).A1;
  assert.deepEqual([found.align, found.fontSize, found.border], ['right', 18, 'all']);
});

test('every ribbon icon exists and the window look is limited to the Sheets window', () => {
  const names = [
    ...(read('sheets-window.js') + read('frame/frame-window.js')).matchAll(/icon: '([a-zA-Z]+)'|large\(\w+, '([a-zA-Z]+)'|(?:icon|quick)\('([a-zA-Z]+)'/g)
  ].map(match => match[1] || match[2] || match[3]);
  assert.ok(names.length > 25);
  assert.deepEqual(
    names.filter(name => !ICON_PATHS[name]),
    []
  );
  for (const [file, scope] of [
    ['frame/frame-window.css', 'html.bd-window'],
    ['sheets-window.css', 'html.bd-sheets']
  ]) {
    const selectors = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .match(/[^{}]+(?=\{)/g)
      .map(value => value.trim());
    assert.deepEqual(
      // "@media screen" may wrap rules (the dark workbook is on screen only); every rule inside is still checked.
      selectors.filter(value => !value.startsWith(scope) && value !== '@media screen'),
      [],
      file
    );
  }
});

test('the desktop side accepts messages only from the main window, and opens an email or a checked link', () => {
  const frame = read('frame/desktop-frame.js');
  assert.match(frame, /event\.senderFrame !== window\.webContents\.mainFrame/);
  assert.equal(frame.match(/ipcMain\.handle\(/g).length, 1);
  assert.deepEqual(frame.match(/openExternal.*/g), ['openExternal(link);']);
  // Links in cells: one place opens them, after it has looked at who asks and where the link goes.
  const main = read('main.js');
  assert.equal(main.match(/openExternal/g).length, 1);
  const handler = /ipcMain\.handle\('links:open-external'[^]*?\n\}\);/.exec(main)[0];
  assert.match(handler, /senderIsMain\(event\)\) throw[^]*!mayOpen\(address\)\) throw[^]*shell\.openExternal\(address\)/);
});

test('paper and PDF show the filled cells only, never the window', () => {
  const css = read('sheets-print.css');
  assert.match(read('index.html'), /href="sheets-print\.css" media="print"/);
  assert.match(css, /body > :not\(#sheets-print\) \{ display: none !important; \}/);
  assert.match(read('sheets-window.js'), /addEventListener\('beforeprint', preparePrintedWork\)/);
});
