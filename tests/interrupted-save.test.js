'use strict';

// OF-005: a save that stops part way must leave the last saved file whole.
// Each test stops the save at one step on the way to the disk and then checks the old file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { exportOfficeFile, openOfficeFile, writeFileSafely } = require('../src/file-service');

const GOOD = 'The last saved words.\n';

async function folderWithSavedFile(name = 'letter.txt') {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-interrupted-save-'));
  const filePath = path.join(directory, name);
  await fs.writeFile(filePath, GOOD);
  return { directory, filePath };
}

// The real file system, with one step made to fail like a full disk or a stopped program.
function stopAt(step) {
  const stopped = Object.assign(new Error(`stopped at ${step}`), { code: 'EIO' });
  return {
    ...fs,
    async open(target, flags, mode) {
      if (step === 'open' && flags === 'wx') throw stopped;
      const handle = await fs.open(target, flags, mode);
      if (flags !== 'wx') return handle;
      let written = 0;
      return {
        async write(buffer, offset, length, position) {
          // Half the words reach the disk, then the save stops.
          if (step === 'write' && written > 0) throw stopped;
          const half = step === 'write' ? Math.max(1, Math.floor(length / 2)) : length;
          const result = await handle.write(buffer, offset, half, position);
          written += result.bytesWritten;
          return result;
        },
        async sync() {
          if (step === 'sync') throw stopped;
          return handle.sync();
        },
        close: () => handle.close()
      };
    },
    async rename(from, to) {
      if (step === 'rename') throw stopped;
      return fs.rename(from, to);
    }
  };
}

for (const step of ['open', 'write', 'sync', 'rename']) {
  test(`a save stopped at ${step} keeps the last saved file whole and leaves nothing behind`, async () => {
    const { directory, filePath } = await folderWithSavedFile();
    try {
      await assert.rejects(writeFileSafely(filePath, 'New words that never finished saving. '.repeat(500), stopAt(step)), /stopped at/);
      assert.equal(await fs.readFile(filePath, 'utf8'), GOOD);
      assert.deepEqual(await fs.readdir(directory), ['letter.txt']);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
}

test('the next save after a stopped one works and replaces the file completely', async () => {
  const { directory, filePath } = await folderWithSavedFile();
  try {
    await assert.rejects(writeFileSafely(filePath, 'half', stopAt('rename')));
    await writeFileSafely(filePath, 'Saved again.\n');
    assert.equal(await fs.readFile(filePath, 'utf8'), 'Saved again.\n');
    assert.deepEqual(await fs.readdir(directory), ['letter.txt']);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('a save writes the whole of a large file, even when the disk takes it in pieces', async () => {
  const { directory, filePath } = await folderWithSavedFile('big.txt');
  const big = Buffer.alloc(3 * 1024 * 1024, 'a');
  const pieces = {
    ...fs,
    async open(target, flags, mode) {
      const handle = await fs.open(target, flags, mode);
      if (flags !== 'wx') return handle;
      return {
        write: (buffer, offset, length, position) => handle.write(buffer, offset, Math.min(length, 4096), position),
        sync: () => handle.sync(),
        close: () => handle.close()
      };
    }
  };
  try {
    await writeFileSafely(filePath, big, pieces);
    assert.ok((await fs.readFile(filePath)).equals(big));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('a save keeps working where a folder cannot be flushed, as on Windows', async () => {
  const { directory, filePath } = await folderWithSavedFile();
  const noFolderFlush = {
    ...fs,
    async open(target, flags, mode) {
      if (flags === 'r') throw Object.assign(new Error('EISDIR'), { code: 'EISDIR' });
      return fs.open(target, flags, mode);
    }
  };
  try {
    await writeFileSafely(filePath, 'Saved.\n', noFolderFlush);
    assert.equal(await fs.readFile(filePath, 'utf8'), 'Saved.\n');
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('a save only goes to a full path', async () => {
  await assert.rejects(writeFileSafely('relative.txt', 'x'), /full path/);
});

test('saving a workbook, a Brightdesk file and a CSV goes through the safe save, so a failed save keeps the old file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-interrupted-export-'));
  try {
    const project = { title: 'Kept', docs: { sheets: { title: 'Kept', rows: [['Kept', 1]] } } };
    const bdesk = path.join(directory, 'kept.bdesk');
    await exportOfficeFile({ project }, bdesk);
    const first = await fs.readFile(bdesk, 'utf8');
    const workbook = path.join(directory, 'budget.xlsx');
    await exportOfficeFile({ kind: 'sheets', title: 'Budget', rows: [['Rent', 1200], ['Food', 300]] }, workbook);
    const reopened = await openOfficeFile(workbook);
    assert.match(JSON.stringify(reopened), /Rent/);
    const csv = path.join(directory, 'budget.csv');
    await fs.writeFile(csv, 'old');
    await exportOfficeFile({ kind: 'sheets', rows: [['Rent', 1200]] }, csv);
    assert.equal(await fs.readFile(csv, 'utf8'), '\uFEFF"Rent","1200"');
    const slides = path.join(directory, 'talk.pptx');
    await exportOfficeFile({ kind: 'slides', slides: [{ title: 'One', body: 'Two' }] }, slides);
    assert.equal((await fs.readFile(slides)).subarray(0, 2).toString('latin1'), 'PK');
    // A folder in the way of the new name makes the last step fail on every system.
    const blocked = path.join(directory, 'blocked.csv');
    await fs.mkdir(blocked);
    await fs.writeFile(path.join(blocked, 'inside.txt'), 'keep');
    await assert.rejects(exportOfficeFile({ kind: 'sheets', rows: [['New']] }, blocked));
    assert.equal(await fs.readFile(path.join(blocked, 'inside.txt'), 'utf8'), 'keep');
    assert.deepEqual((await fs.readdir(directory)).sort(), ['blocked.csv', 'budget.csv', 'budget.xlsx', 'kept.bdesk', 'talk.pptx']);
    assert.deepEqual(await openOfficeFile(bdesk), project);
    assert.equal(await fs.readFile(bdesk, 'utf8'), first);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('no save in the file service or the PDF export writes straight over the old file', async () => {
  const service = await fs.readFile(path.join(__dirname, '..', 'src', 'file-service.js'), 'utf8');
  assert.doesNotMatch(service, /fs\.writeFile\(filePath/);
  assert.doesNotMatch(service, /pptx\.writeFile\(/);
  const main = await fs.readFile(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  assert.match(main, /await writeFileSafely\(filePath, pdf\);/);
  assert.doesNotMatch(main, /fs\.writeFile\(filePath, pdf\)/);
});
