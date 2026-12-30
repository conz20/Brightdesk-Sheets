'use strict';

// The installed acceptance check (scripts/verify-installed-acceptance.js) is only as good as its stand-in internet
// and the answers it expects. These checks prove the stand-in keeps what each request carried, that customer words
// are found in it, and that the workbook answers the check expects are what Sheets' own code gives.

const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const net = require('node:net');

const { standInInternet } = require('../scripts/verify-offline-work.js');
const { findWords, workbookPlan } = require('../scripts/verify-installed-acceptance.js');
const { calculateCell } = require('../src/formula');
const dataTools = require('../src/sheet-data-tools');
const tables = require('../src/sheet-tables');
const { normalizeWorkbook } = require('../src/workbook-model');

function send(port, ...parts) {
  return new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1', async () => {
      for (const part of parts) {
        socket.write(part);
        await new Promise(done => setTimeout(done, 100));
      }
    });
    socket.on('data', () => {});
    socket.on('error', () => {});
    socket.on('close', resolve);
    setTimeout(() => socket.destroy(), 1500);
  });
}

test('customer words in an address, a header or the start of a secure connection are found', async () => {
  const internet = await standInInternet();
  try {
    const marker = 'BDStestmarker';
    await send(internet.port, `GET http://example.invalid/search?q=${encodeURIComponent(`Zeta ${marker}`)} HTTP/1.1\r\nHost: example.invalid\r\n\r\n`);
    await send(internet.port, `POST http://example.invalid/ HTTP/1.1\r\nX-Cell: ${marker}\r\n\r\n`);
    internet.connected = true;
    // A secure connection begins with a greeting that names the server; a leaking product could hide words there.
    await send(internet.port, 'CONNECT telemetry.invalid:443 HTTP/1.1\r\n\r\n', Buffer.concat([Buffer.from([0x16, 0x03, 0x01]), Buffer.from(`${marker}.telemetry.invalid`)]));
    await send(internet.port, 'CONNECT github.com:443 HTTP/1.1\r\n\r\n', Buffer.from([0x16, 0x03, 0x01, 0x00, 0x05]));

    assert.deepEqual(internet.asked, ['http://example.invalid/search?q=Zeta%20BDStestmarker', 'http://example.invalid/', 'telemetry.invalid:443', 'github.com:443']);
    const found = findWords(internet.carried, [marker, `Zeta ${marker}`]);
    assert.deepEqual(
      [...new Set(found.map(item => item.target))],
      ['http://example.invalid/search?q=Zeta%20BDStestmarker', 'http://example.invalid/', 'telemetry.invalid:443']
    );
    assert.equal(found.some(item => item.target === 'github.com:443'), false);
  } finally {
    internet.close();
  }
});

test('a request without customer words passes', () => {
  assert.deepEqual(findWords([{ target: 'github.com:443', bytes: Buffer.from('CONNECT github.com:443 HTTP/1.1\r\n\r\n') }], ['BDStestmarker', 'import BDStestmarker.csv']), []);
});

test("the workbook answers the installed check expects are what Sheets' own formula, sort, filter and table code gives", () => {
  const plan = workbookPlan('BDStestmarker');
  const cells = plan.typed.map(row => [...row, ...Array(6 - row.length).fill('')]);

  assert.equal(String(calculateCell(cells, plan.sum.row, plan.sum.col)), plan.sum.shows);
  assert.equal(String(calculateCell(cells, plan.average.row, plan.average.col)), plan.average.shows);

  const sorted = dataTools.sortWorksheet(cells, {}, 0).cells;
  assert.deepEqual(sorted.slice(1).map(row => row[0]), plan.sortedNames);
  assert.equal(sorted[0][0], cells[0][0], 'the heading row stays where it is');
  assert.equal(String(calculateCell(sorted, plan.sum.row, plan.sum.col)), plan.sum.shows, 'the SUM is unchanged by sorting');

  const filter = dataTools.setColumnFilter(dataTools.setAutoFilterEnabled(dataTools.createAutoFilterState(), true), plan.filter.col, [plan.filter.keep]);
  assert.deepEqual(dataTools.getVisibleRowIndexes(sorted, filter), plan.filter.rows);

  const doc = normalizeWorkbook({ cells: sorted });
  const table = tables.createWorkbookTable(doc, { top: 0, left: 0, bottom: 3, right: 2 }, 'SalesBDStestmarker');
  assert.equal(table.name, 'SalesBDStestmarker');
});

test('a workbook in the earlier one-sheet format, as the installed check stores it, becomes a workbook with sheets', () => {
  const earlier = { title: 'Earlier workbook', cells: [['Legacy words BDStestmarker-legacy', '4', '5', '=B1*C1']] };
  const workbook = normalizeWorkbook(earlier);
  assert.equal(workbook.worksheets.length, 1);
  assert.equal(workbook.cells[0][0], 'Legacy words BDStestmarker-legacy');
  assert.equal(String(calculateCell(workbook.cells, 0, 3)), '20');
});

test('installed acceptance waits for the shared font and size pickers before changing formatting', () => {
  const acceptance = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'verify-installed-acceptance.js'), 'utf8');
  assert.match(acceptance, /the shared font and size pickers to be ready/);
  assert.match(acceptance, /select\\[data-font-menu="font"\\]/);
  assert.match(acceptance, /select\\[data-font-menu="size"\\]/);
  assert.match(acceptance, /select\\.style\\.display === 'none'/);
  assert.match(acceptance, /select\\.dispatchEvent\\(new Event\\('change'/);
  assert.doesNotMatch(acceptance, /select\\[aria-label="Font"\\]/);
});
