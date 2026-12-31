'use strict';

// The installed acceptance check (scripts/verify-installed-acceptance.js) is only as good as its stand-in internet
// and the answers it expects. These checks prove the stand-in keeps what each request carried, that customer words
// are found in it, and that the workbook answers the check expects are what Sheets' own code gives.

const test = require('node:test');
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
// The check answers the system's Save and Open windows inside the program's main process. The helpers are sent
// there as text, so they must work on their own in a fresh context; what they make is compared as plain values.
const vm = require("node:vm");
const {
  answerFileWindows,
  restoreFileWindows,
} = require("../scripts/verify-installed-acceptance.js");

const plain = (value) => JSON.parse(JSON.stringify(value));
function freshMainWithFileWindows() {
  const calls = [];
  const save = async (...given) => {
    calls.push(["save", given]);
    return { canceled: true, filePath: undefined };
  };
  const open = async (...given) => {
    calls.push(["open", given]);
    return { canceled: true, filePaths: [] };
  };
  const electron = { dialog: { showSaveDialog: save, showOpenDialog: open } };
  const context = vm.createContext({});
  const run = (helper, value) =>
    vm.runInContext(`(${helper})`, context)(electron, value);
  return {
    electron,
    save,
    open,
    calls,
    run,
    asked: () =>
      plain(vm.runInContext("globalThis.brightdeskTestFiles.asked", context)),
  };
}

test("the Save window is answered with the chosen file, and what Sheets asked for is noted", async () => {
  const main = freshMainWithFileWindows();
  assert.equal(
    main.run(answerFileWindows, { save: ["/work/Book.xlsx"] }),
    true,
  );
  const answer = await main.electron.dialog.showSaveDialog(
    { id: 1 },
    {
      defaultPath: "Budget",
      filters: [
        { name: "XLSX workbook", extensions: ["xlsx"] },
        { name: "CSV", extensions: ["csv"] },
      ],
    },
  );
  assert.deepEqual(plain(answer), {
    canceled: false,
    filePath: "/work/Book.xlsx",
  });
  assert.deepEqual(main.asked(), [
    {
      kind: "save",
      title: "",
      suggested: "Budget",
      extensions: ["xlsx", "csv"],
      answered: "/work/Book.xlsx",
    },
  ]);
  assert.equal(main.calls.length, 0, "the real Save window never opened");
});

test("the Open window is answered from its own list, and a window nobody expected is cancelled", async () => {
  const main = freshMainWithFileWindows();
  main.run(answerFileWindows, { open: ["/work/Template.xlsx"] });
  const opened = await main.electron.dialog.showOpenDialog(
    { id: 1 },
    {
      title: "Import a template",
      filters: [{ name: "Templates", extensions: ["xlsx", "xltx"] }],
    },
  );
  const saved = await main.electron.dialog.showSaveDialog({
    defaultPath: "Unexpected",
  });
  const again = await main.electron.dialog.showOpenDialog({ title: "Second" });
  assert.deepEqual(plain(opened), {
    canceled: false,
    filePaths: ["/work/Template.xlsx"],
  });
  assert.equal(
    plain(saved).canceled,
    true,
    "a Save window is not answered with a file chosen for opening",
  );
  assert.deepEqual(plain(again), { canceled: true, filePaths: [] });
  assert.deepEqual(
    main.asked().map((item) => [item.kind, item.answered]),
    [
      ["open", "/work/Template.xlsx"],
      ["save", null],
      ["open", null],
    ],
  );
});

test("the program's own windows come back afterwards, and putting them back without answering changes nothing", () => {
  const main = freshMainWithFileWindows();
  assert.equal(main.run(restoreFileWindows), false);
  main.run(answerFileWindows, {});
  main.run(answerFileWindows, {});
  assert.notEqual(main.electron.dialog.showSaveDialog, main.save);
  assert.equal(main.run(restoreFileWindows), true);
  assert.equal(
    main.electron.dialog.showSaveDialog,
    main.save,
    "answering twice still restores the real Save window",
  );
  assert.equal(
    main.electron.dialog.showOpenDialog,
    main.open,
    "answering twice still restores the real Open window",
  );
});

test("the installed check writes the export file and imports a whole template, and no longer lists either as not run", () => {
  const check = require("node:fs").readFileSync(
    require("node:path").join(
      __dirname,
      "..",
      "scripts",
      "verify-installed-acceptance.js",
    ),
    "utf8",
  );
  assert.match(check, /cases\.check\('OF-004 export file'/);
  assert.match(check, /cases\.check\('OF-005 complete template'/);
  assert.match(check, /--inspect=127\.0\.0\.1:\$\{mainPort\}/);
  assert.doesNotMatch(check, /id: 'OF-004 export file'/);
  assert.doesNotMatch(check, /id: 'OF-005 complete template'/);
});
