'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { FILE_TYPES, findFile, createWaitingFile } = require('../src/open-from-computer');
const { openOnlyOnce } = require('../src/recent-work');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const here = path.resolve('some folder');

test('the file is found between the other start words, in any way it can be written', () => {
  const file = path.join(here, 'My workbook ä.xlsx');
  assert.equal(findFile(['.', '--disable-gpu', file]), file);
  assert.equal(findFile(['My workbook ä.xlsx'], here), file);
  assert.equal(findFile([pathToFileURL(file).href]), file);
  assert.equal(findFile([path.join(here, 'BIG.XLSX')]), path.join(here, 'BIG.XLSX'));
  assert.equal(findFile([path.join(here, 'a.xlsx'), path.join(here, 'b.bdesk')]), path.join(here, 'b.bdesk'));
});

test('anything that is not a file for Sheets is left alone', () => {
  for (const value of ['--file=a.xlsx', '-a.xlsx', 'https://example.com/a.xlsx', 'brightdesk://open/a.xlsx', 'file://%zz/a.xlsx', 'a.xlsx\0.bdesk', 'a.docx', 'a.exe', 'xlsx', '', 'a'.repeat(40_000) + '.xlsx', null, 7, {}])
    assert.equal(findFile([value], here), null, String(value).slice(0, 40));
  assert.equal(findFile(undefined), null);
});

test('a waiting file is given once, and the newest one counts', () => {
  const waiting = createWaitingFile();
  assert.equal(waiting.isWaiting(), false);
  waiting.ask(['a.xlsx'], here);
  waiting.ask([undefined], here);
  assert.equal(waiting.isWaiting(), true, 'starting Sheets again without a file does not forget it');
  waiting.ask(['b.xlsx'], here);
  assert.equal(waiting.take(), path.join(here, 'b.xlsx'));
  assert.equal(waiting.take(), null);
});

function openProgram({ windows = [], hasLock = true } = {}) {
  const app = new EventEmitter();
  const told = [];
  const activated = [];
  app.requestSingleInstanceLock = sent => { app.sent = sent; return hasLock; };
  app.exit = code => { app.left = code; };
  app.isReady = () => true;
  app.on('activate', () => activated.push(true));
  const shown = windows.map(url => ({
    webContents: { getURL: () => url, send: message => told.push(message) },
    isMinimized: () => false, restore() {}, show() {}, focus() {}
  }));
  const waitingFile = createWaitingFile();
  openOnlyOnce(app, { getAllWindows: () => shown }, waitingFile);
  return { app, told, activated, waitingFile };
}

test('a second start hands its file to the program that is already open', () => {
  const { app, told, waitingFile } = openProgram({ windows: ['file:///src/index.html'] });
  const file = path.join(here, 'a.xlsx');
  app.emit('second-instance', {}, [], here, { file });
  assert.deepEqual(told, ['file:waiting']);
  assert.equal(waitingFile.take(), file);
  app.emit('second-instance', {}, [], here, { file: null });
  assert.deepEqual(told, ['file:waiting'], 'a start without a file only shows the window');
});

test('macOS gives the file to the program, which opens a window when it has none', () => {
  const { app, activated, waitingFile } = openProgram();
  let handled = false;
  const file = path.join(here, 'a.xlsx');
  app.emit('open-file', { preventDefault: () => { handled = true; } }, file);
  assert.equal(handled, true);
  assert.equal(activated.length, 1);
  assert.equal(waitingFile.take(), file);
});

test('the second copy leaves at once and keeps no file', () => {
  const { app, waitingFile } = openProgram({ hasLock: false });
  assert.equal(app.left, 0);
  assert.equal(waitingFile.isWaiting(), false);
  assert.equal(app.listenerCount('second-instance'), 0);
});

test('the window cannot name a file, and the open workbook is put aside before another opens', () => {
  const main = read('src/main.js');
  assert.match(main, /ipcMain\.handle\('file:open-waiting', event => \{\n  if \(!senderIsMain\(event\)\)/);
  assert.match(read('src/preload.js'), /openWaitingFile: \(\) => ipcRenderer\.invoke\('file:open-waiting'\)/);
  const area = read('src/frame/file-area.js');
  const open = area.slice(area.indexOf('const openFile = async choose'), area.indexOf('const exportOne'));
  assert.ok(open.indexOf('const before = own.read()') < open.indexOf('await own.open(choose)'));
  assert.match(open, /putAside\(name, before\)/);
});

test('the installers offer Sheets for the same files on all three systems and take over none', () => {
  process.env.BRIGHTDESK_APP_ID = 'sheets';
  const { nsis, mac, linux, win, fileAssociations } = require('../electron-builder.app.config.js');
  const types = FILE_TYPES.map(({ ext }) => ext);
  // These would make Sheets the program for these files in Windows without asking.
  assert.equal(fileAssociations ?? win.fileAssociations ?? nsis.fileAssociations, undefined);
  assert.deepEqual(linux.fileAssociations.map(({ ext }) => ext), types);
  assert.ok(linux.fileAssociations.every(({ mimeType }) => mimeType));
  assert.deepEqual(mac.fileAssociations.map(({ ext }) => ext), types);
  assert.ok(mac.fileAssociations.every(({ rank }) => rank === 'Alternate'));

  const script = read(nsis.include);
  const named = macro => [...script.matchAll(new RegExp(`insertmacro ${macro} "(\\w+)" "(\\w+)"`, 'g'))].map(match => match.slice(1, 3).join(' '));
  assert.deepEqual(named('offerFor').map(pair => pair.split(' ')[0]), types);
  assert.deepEqual(named('forgetFor'), named('offerFor'), 'uninstalling removes everything that was added');
  assert.doesNotMatch(script, /UserChoice/);
  assert.doesNotMatch(script, /WriteRegStr SHCTX "Software\\Classes\\\.[^"\\]*" /, 'the program for a file type is never changed');
});
