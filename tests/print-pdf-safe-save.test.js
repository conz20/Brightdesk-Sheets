'use strict';

// OF-005: the PDF saved from the Print page goes through the same safe save as every other file,
// so a save that stops part way leaves an earlier PDF of the same name whole.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createDesktopFrame } = require('../src/frame/desktop-frame');
const { writeFileSafely } = require('../src/file-service');

const OLD_PDF = Buffer.from('%PDF-1.7\nthe PDF saved last time\n%%EOF\n');
const NEW_PDF = Buffer.from(`%PDF-1.7\n${'the new pages '.repeat(4000)}\n%%EOF\n`);
const CHOICES = { printer: '', copies: 1, sides: 'one', collate: true, landscape: false, paper: 'A4', margins: 'normal', ownMargins: null, perSheet: 1, colour: true, ownPages: false };

// Electron as far as the shared window needs it, with the Print page's Save window answered.
function openFrame({ savePath, writeFile }) {
  const handlers = new Map();
  const noop = () => {};
  const electron = {
    app: { on: noop, quit: noop },
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: savePath }), showMessageBox: async () => ({ response: 0 }) },
    ipcMain: { handle: (channel, action) => handlers.set(channel, action), on: noop, removeHandler: noop },
    shell: { showItemInFolder: noop, openExternal: async () => {} },
    systemPreferences: { askForMediaAccess: async () => true },
    utilityProcess: { fork: () => ({ on: noop, kill: noop, postMessage: noop }) }
  };
  const mainFrame = {};
  const webContents = {
    id: 1,
    mainFrame,
    on: noop,
    send: noop,
    session: { setPermissionCheckHandler: noop, setPermissionRequestHandler: noop },
    printToPDF: async () => NEW_PDF
  };
  // Outside Electron there is no resources folder; an empty one has no speech files and no Voice host.
  const before = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
  process.resourcesPath = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-print-resources-'));
  let frame;
  try {
    frame = createDesktopFrame({ electron, productName: 'Brightdesk Sheets', accent: '#12703f', writeFile });
  } finally {
    fs.rmSync(process.resourcesPath, { recursive: true, force: true });
    if (before) Object.defineProperty(process, 'resourcesPath', before);
    else delete process.resourcesPath;
  }
  frame.attach({ webContents, on: noop, setTitleBarOverlay: noop });
  const event = { sender: webContents, senderFrame: mainFrame };
  return { savePdf: () => handlers.get('print:save-pdf')(event, CHOICES, [1], 1, 'Budget') };
}

async function folderWithOldPdf() {
  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'brightdesk-print-pdf-'));
  const savePath = path.join(directory, 'Budget.pdf');
  await fsp.writeFile(savePath, OLD_PDF);
  return { directory, savePath };
}

// The real file system, except that the new file never gets the old one's name.
const stoppedBeforeRename = { ...fsp, rename: async () => { throw Object.assign(new Error('stopped at rename'), { code: 'EIO' }); } };

test('the Print page PDF is saved whole and leaves no half-made file', async () => {
  const { directory, savePath } = await folderWithOldPdf();
  try {
    const answer = await openFrame({ savePath, writeFile: writeFileSafely }).savePdf();
    assert.deepEqual(answer, { canceled: false });
    assert.deepEqual(await fsp.readFile(savePath), NEW_PDF);
    assert.deepEqual(await fsp.readdir(directory), ['Budget.pdf']);
  } finally {
    await fsp.rm(directory, { recursive: true, force: true });
  }
});

test('a Print page PDF save that stops part way keeps the earlier PDF whole', async () => {
  const { directory, savePath } = await folderWithOldPdf();
  try {
    const frame = openFrame({ savePath, writeFile: (file, bytes) => writeFileSafely(file, bytes, stoppedBeforeRename) });
    await assert.rejects(frame.savePdf(), /stopped at rename/);
    assert.deepEqual(await fsp.readFile(savePath), OLD_PDF);
    assert.deepEqual(await fsp.readdir(directory), ['Budget.pdf']);
  } finally {
    await fsp.rm(directory, { recursive: true, force: true });
  }
});

test('Brightdesk Sheets gives its safe save to the Print page', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  assert.match(main, /createDesktopFrame\(\{[^}]*writeFile: writeFileSafely[^}]*\}\)/);
});
