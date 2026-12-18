'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const model = require('../src/workbook-model');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service');

const exportFile = (file, payload) => exportOfficeFile(payload, file);

const workbook = () =>
  model.normalizeWorkbook({
    worksheets: [
      {
        id: 'a',
        name: 'Plan',
        cells: [
          ['Cost', '=SUM(Costs[Cost])'],
          ['1', '']
        ],
        tables: [
          {
            id: 't1',
            name: 'Costs',
            range: { top: 0, left: 0, bottom: 1, right: 0 },
            columns: ['Cost'],
            headerRow: true,
            totalsRow: false
          }
        ]
      },
      { id: 'b', name: 'Notes', cells: [['two']] },
      { id: 'c', name: 'Last', cells: [['three']] }
    ],
    activeWorksheetId: 'a'
  });
const names = doc => doc.worksheets.map(sheet => sheet.name);

test('copying a sheet puts an independent copy where asked and opens it', () => {
  const doc = workbook();
  model.copyWorksheet(doc, 'a', 2);
  assert.deepEqual(names(doc), ['Plan', 'Notes', 'Plan (2)', 'Last']);
  const copy = doc.worksheets[2];
  assert.equal(doc.activeWorksheetId, copy.id);
  doc.cells[1][0] = '99';
  model.syncActiveWorksheet(doc);
  assert.equal(doc.worksheets[0].cells[1][0], '1');
  assert.equal(copy.tables[0].name, 'Costs_2');
  assert.notEqual(copy.tables[0].id, 't1');
  assert.equal(copy.cells[0][1], '=SUM(Costs_2[Cost])');
  assert.equal(doc.worksheets[0].cells[0][1], '=SUM(Costs[Cost])');
});

test('hiding the open sheet opens its neighbour, and one sheet always shows', () => {
  const doc = workbook();
  model.setWorksheetHidden(doc, 'a', true);
  assert.equal(doc.activeWorksheetId, 'b');
  model.setWorksheetHidden(doc, 'c', true);
  assert.throws(() => model.setWorksheetHidden(doc, 'b', true), /at least one sheet/);
  assert.throws(() => model.deleteWorksheet(doc, 'b'), /at least one sheet/);
  model.setWorksheetHidden(doc, 'a', false);
  assert.equal(doc.activeWorksheetId, 'a');
  model.deleteWorksheet(doc, 'a');
  assert.equal(doc.activeWorksheetId, 'b');
});

test('a workbook with every sheet hidden still opens with one showing', () => {
  const doc = model.normalizeWorkbook({
    worksheets: [
      { id: 'a', name: 'A', hidden: true },
      { id: 'b', name: 'B', hidden: true }
    ],
    activeWorksheetId: 'b'
  });
  assert.equal(model.visibleWorksheets(doc).length, 1);
  assert.equal(doc.activeWorksheetId, 'b');
});

test('only real colours can be used on a tab', () => {
  const doc = workbook();
  model.setWorksheetTabColour(doc, 'b', '#2E9E5B');
  assert.equal(doc.worksheets[1].tabColour, '#2E9E5B');
  assert.throws(() => model.setWorksheetTabColour(doc, 'b', 'red;x'), /cannot be used/);
  model.setWorksheetTabColour(doc, 'b', null);
  assert.equal('tabColour' in doc.worksheets[1], false);
});

test('hidden sheets and tab colours are kept in an Excel workbook', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-tabs-'));
  try {
    const doc = workbook();
    model.setWorksheetHidden(doc, 'c', true);
    model.setWorksheetTabColour(doc, 'b', '#E07B1A');
    const file = path.join(folder, 'tabs.xlsx');
    await exportFile(file, {
      kind: 'sheets',
      title: 'Tabs',
      rows: doc.cells,
      worksheets: doc.worksheets,
      activeWorksheetId: 'a'
    });
    const opened = model.normalizeWorkbook(await openOfficeFile(file));
    assert.deepEqual(
      opened.worksheets.map(sheet => [sheet.name, sheet.hidden === true, sheet.tabColour]),
      [
        ['Plan', false, undefined],
        ['Notes', false, '#E07B1A'],
        ['Last', true, undefined]
      ]
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('no question box uses prompt, which does nothing in the installed program', () => {
  for (const file of ['app.js', 'sheets-window.js', 'sheet-tab-menu.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), /window\.prompt\(/);
  }
});
