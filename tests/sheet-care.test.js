'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const links = require('../src/sheet-links.js');
const checker = require('../src/sheet-checker.js');
const care = require('../src/sheet-accessibility.js');
const extras = require('../src/sheet-extras.js');
const model = require('../src/workbook-model.js');
const formulas = require('../src/formula.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const box = (top, left, bottom, right) => ({ top, left, bottom, right });
const PLAIN = {
  styles: {},
  tables: [],
  autoFilter: { enabled: false, filters: {} }
};
async function inFolder(work) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-care-'));
  try {
    return await work(name => path.join(folder, name), folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
const workbook = (cells, kept, more = []) => {
  const worksheets = [
    {
      id: 'one',
      name: 'One',
      cells,
      ...PLAIN,
      ...(kept ? { extras: kept } : {})
    },
    ...more
  ];
  return {
    kind: 'sheets',
    title: 'Work',
    rows: cells,
    worksheets,
    activeWorksheetId: 'one'
  };
};

test('a link is a web page, an email address or a place in the workbook, and nothing else', () => {
  const known = { sheets: ['One', "Tom's costs"], names: ['Budget'] };
  const good = [
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['www.example.com', 'https://www.example.com/'],
    ['example.com/page', 'https://example.com/page'],
    ['ann@example.com', 'mailto:ann@example.com'],
    ['mailto:ann@example.com', 'mailto:ann@example.com'],
    ['b5', '#B5'],
    ['One!a1:b2', '#One!A1:B2'],
    ["'Tom''s costs'!C3", "#'Tom''s costs'!C3"],
    ['budget', '#Budget']
  ];
  for (const [words, to] of good) assert.equal(links.read(words, known), to);
  for (const words of [
    '',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'Nowhere!A1',
    'two words',
    'data:text/html,x',
    'https://',
    'https://user:word@example.com/'
  ])
    assert.throws(() => links.read(words, known), Error, words);
  assert.ok(links.mayOpen('https://example.com/'));
  for (const bad of ['file:///x', '#A1', 'javascript:1', 'https://user:word@example.com/', null, 5]) assert.equal(links.mayOpen(bad), false);
  assert.deepEqual(links.placeOf("#'Tom''s costs'!C3"), {
    sheet: "Tom's costs",
    cell: 'C3'
  });
  assert.deepEqual(links.placeOf('#B5:C6'), { sheet: null, cell: 'B5' });
  assert.deepEqual(links.placeOf('#Budget'), { name: 'Budget' });
});

test('HYPERLINK shows its words, and its link can be found', () => {
  const calculate = text => formulas.calculateCell([[text, 'https://example.com/b']], 0, 0);
  assert.equal(calculate('=HYPERLINK("https://example.com","Our page")'), 'Our page');
  assert.equal(calculate('=HYPERLINK("https://example.com")'), 'https://example.com');
  const cell = name => ({ B1: 'https://example.com/b' })[name];
  assert.equal(links.ofFormula('=HYPERLINK("https://example.com/""a""","Our page")', cell), 'https://example.com/"a"');
  assert.equal(links.ofFormula('=hyperlink(B1)', cell), 'https://example.com/b');
  assert.equal(links.ofFormula('=SUM(A1:A2)', cell), null);
});

test('links stay with their cells, also in an Excel workbook', async () => {
  const kept = {
    links: {
      A1: { to: 'https://example.com/a?b=1&c=2', tip: 'Our "page"' },
      A2: { to: "#'Two & three'!B2" },
      B2: { to: 'mailto:ann@example.com' }
    }
  };
  assert.deepEqual(extras.check(kept), kept);
  assert.throws(() => extras.check({ links: { A1: { to: 'javascript:alert(1)' } } }));
  assert.deepEqual(extras.moveLines(kept, { change: 'insert', kind: 'row', at: 1, count: 2 }).links, {
    A1: kept.links.A1,
    A4: kept.links.A2,
    B4: kept.links.B2
  });
  await inFolder(async at => {
    const second = {
      id: 'two',
      name: 'Two & three',
      cells: [['x']],
      ...PLAIN,
      extras: {
        charts: [
          {
            id: 'chart-1',
            type: 'column',
            title: '',
            range: box(0, 0, 0, 0),
            place: { x: 90, y: 90, width: 300, height: 200 }
          }
        ],
        links: { A1: { to: '#One!A1' } }
      }
    };
    await exportOfficeFile(
      workbook(
        [
          ['Page', '1'],
          ['Costs', '42']
        ],
        kept,
        [second]
      ),
      at('a.xlsx')
    );
    const back = await openOfficeFile(at('a.xlsx'));
    assert.deepEqual(back.worksheets[0].extras.links, kept.links);
    assert.deepEqual(back.worksheets[1].extras.links, {
      A1: { to: '#One!A1' }
    });
    assert.equal(String(back.worksheets[0].cells[1][1]), '42');
    const zip = await JSZip.loadAsync(fs.readFileSync(at('a.xlsx')));
    const xml = await zip.file('xl/worksheets/sheet1.xml').async('string');
    assert.ok(xml.indexOf('<hyperlinks>') < xml.indexOf('<pageMargins'));
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(at('a.xlsx'));
    assert.equal(book.worksheets[0].getCell('A1').hyperlink, 'https://example.com/a?b=1&c=2');
  });
});

test('a workbook from Excel with a link on a number, or on words in several fonts, can be opened', async () => {
  await inFolder(async at => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('One');
    sheet.getCell('A1').value = {
      text: 'Page',
      hyperlink: 'https://example.com/'
    };
    sheet.getCell('A2').value = {
      text: {
        richText: [{ text: 'Two ' }, { text: 'fonts', font: { bold: true } }]
      },
      hyperlink: 'https://example.com/b'
    };
    sheet.getCell('A3').value = {
      text: 12,
      hyperlink: 'file:///C:/secret.txt'
    };
    await book.xlsx.writeFile(at('b.xlsx'));
    const back = await openOfficeFile(at('b.xlsx'));
    assert.deepEqual(
      back.worksheets[0].cells.map(row => String(row[0])),
      ['Page', 'Two fonts', '12']
    );
    // A link to a file on a computer is left out.
    assert.deepEqual(Object.keys(back.worksheets[0].extras.links), ['A1', 'A2']);
  });
});

test('a password locks an Excel workbook and a Brightdesk file, and leaves nothing open behind', async () => {
  await inFolder(async (at, folder) => {
    const password = randomUUID();
    const payload = workbook([['Quiet', '42']]);
    await exportOfficeFile(payload, at('a.xlsx'), { password });
    assert.notEqual(fs.readFileSync(at('a.xlsx')).subarray(0, 2).toString(), 'PK');
    await assert.rejects(openOfficeFile(at('a.xlsx')), {
      code: 'NEEDS_PASSWORD'
    });
    await assert.rejects(openOfficeFile(at('a.xlsx'), { password: randomUUID() }), { code: 'WRONG_PASSWORD' });
    assert.equal(String((await openOfficeFile(at('a.xlsx'), { password })).worksheets[0].cells[0][1]), '42');
    const project = {
      title: 'Work',
      docs: {
        sheets: {
          title: 'Work',
          cells: [['Quiet']],
          worksheets: payload.worksheets,
          activeWorksheetId: 'one'
        }
      }
    };
    await exportOfficeFile({ project }, at('a.bdesk'), { password });
    assert.ok(!fs.readFileSync(at('a.bdesk')).includes('Quiet'));
    assert.ok((await openOfficeFile(at('a.bdesk'), { password })).docs.sheets);
    await assert.rejects(exportOfficeFile(payload, at('a.csv'), { password }), /password/);
    assert.deepEqual(fs.readdirSync(folder).sort(), ['a.bdesk', 'a.xlsx']);
  });
});

function look(cells, more = {}) {
  const calculator = formulas.createCalculator(cells, {});
  return checker.check(cells, {
    valueAt: (row, col) => formulas.calculateCell(cells, row, col, new Set(), { calculator }),
    ...more
  });
}
const short = found => found.map(({ row, col, kind }) => [row, col, kind]);

test('the checker finds mistakes in formulas and says how to put them right', () => {
  const cells = [
    ['2', '3', '=A1*B1', '=1/0'],
    ['4', '5', '=A2*B2', ''],
    ['6', '7', '=A3+B3', ''],
    ['8', '9', '=A4*B4', ''],
    ['1', '1', '45', ''],
    ['1', '1', '=A6*B6', '']
  ];
  const found = look(cells);
  assert.deepEqual(short(found), [
    [0, 3, 'error'],
    [2, 2, 'differs'],
    [4, 2, 'typed']
  ]);
  assert.equal(found[1].fix, '=A3*B3');
  assert.equal(found[2].fix, '=A5*B5');
  assert.match(found[0].why, /nothing|zero/i);
  assert.deepEqual(short(look(cells, { ignored: ['D1', 'C3'] })), [[4, 2, 'typed']]);
});

test('the checker finds numbers that a sum leaves out', () => {
  const down = look([['1'], ['2'], ['3'], ['=SUM(A1:A2)']]);
  assert.deepEqual(short(down), [[3, 0, 'short']]);
  assert.equal(down[0].fix, '=SUM(A1:A3)');
  const across = look([['1', '2', '3', '=AVERAGE($A1:B1)']]);
  assert.equal(across[0].fix, '=AVERAGE($A1:C1)');
  assert.deepEqual(look([['1'], ['2'], ['Total'], ['=SUM(A1:A2)']]), []);
  assert.deepEqual(look([['1'], ['2'], ['=SUM(A1:A2)']]), []);
});

test('the checker finds amounts that are only words, and leaves phone numbers alone', () => {
  const found = look([['$1,200', '0412 345 678', '2,5', '007', '1,200.50', 'Room 5', '45%']]);
  assert.deepEqual(
    found.map(({ col, kind, fix }) => [col, kind, fix]),
    [
      [0, 'words', '1200'],
      [4, 'words', '1200.5'],
      [6, 'words', '0.45']
    ]
  );
});

test('the accessibility checker finds what some people cannot see or use', () => {
  const place = { x: 0, y: 0, width: 200, height: 150 };
  const sheet = {
    name: 'Sheet1',
    cells: [['Pale', 'Clear', 'here', '']],
    styles: {
      A1: { color: '#DDDDDD' },
      B1: { color: '#FFFFFF', fill: '#12703F' },
      D1: { color: '#DDDDDD' }
    },
    tables: [],
    extras: {
      pictures: [
        { id: 'picture-1', name: 'IMG_1234.png', src: '', place },
        { id: 'picture-2', name: 'Our shop in Byron', src: '', place }
      ],
      charts: [
        {
          id: 'chart-1',
          type: 'pie',
          title: '',
          range: box(0, 0, 1, 1),
          place
        },
        {
          id: 'chart-2',
          type: 'pie',
          title: 'Costs',
          range: box(0, 0, 1, 1),
          place
        }
      ],
      merges: [box(2, 0, 2, 3)],
      links: { C1: { to: 'https://example.com/' } },
      rules: [{ range: box(0, 0, 4, 0), type: 'icons', value: 'arrows3', only: true }]
    }
  };
  const found = care.check(sheet, 2);
  assert.deepEqual(
    found.map(({ kind, id, cell }) => [kind, id || cell || null]),
    [
      ['name', null],
      ['picture', 'picture-1'],
      ['chart', 'chart-1'],
      ['merged', 'A3'],
      ['contrast', 'A1'],
      ['link', 'C1'],
      ['icons', 'A1']
    ]
  );
  assert.ok(found.every(({ problem, why }) => problem && why));
  assert.equal(care.check({ ...sheet, name: 'Costs', styles: {}, extras: {} }, 2).length, 0);
  assert.ok(!care.check(sheet, 1).some(({ kind }) => kind === 'name'));
});

test('a view keeps how a sheet looks, and follows its rows', () => {
  const view = {
    name: 'For the boss',
    zoom: 120,
    cell: 'B4',
    filter: { enabled: true, filters: { 1: ['North'] } },
    parts: {
      hiddenRows: [5],
      frozen: { rows: 1, columns: 0 },
      titles: { rows: 1, columns: 0 }
    }
  };
  assert.deepEqual(extras.check({ views: [view] }), { views: [view] });
  const [moved] = extras.moveLines({ views: [view] }, { change: 'insert', kind: 'row', at: 2, count: 1 }).views;
  assert.equal(moved.cell, 'B5');
  assert.deepEqual(moved.parts.hiddenRows, [6]);
  const [wider] = extras.moveLines({ views: [view] }, { change: 'insert', kind: 'column', at: 0, count: 1 }).views;
  assert.deepEqual(wider.filter.filters, { 2: ['North'] });
  assert.equal(extras.clean({ views: [{ name: ' ', parts: {} }] }), null);
});

test('a link to a sheet follows its new name', () => {
  const book = model.normalizeWorkbook(
    {
      title: 'Work',
      cells: [['x']],
      worksheets: [
        { id: 'one', name: 'One', cells: [['x']], extras: { links: { A1: { to: '#Costs!B2' }, A2: { to: 'https://example.com/Costs!' } } } },
        { id: 'two', name: 'Costs', cells: [['y']] }
      ],
      activeWorksheetId: 'one'
    },
    [['']]
  );
  model.renameWorksheet(book, 'two', 'All costs');
  assert.deepEqual(book.extras.links, { A1: { to: "#'All costs'!B2" }, A2: { to: 'https://example.com/Costs!' } });
});

test('a link looks like a link in Excel, and has no look of its own when it comes back', async () => {
  await inFolder(async at => {
    const payload = workbook([['Page', 'Green']], { links: { A1: { to: 'https://example.com/' }, B1: { to: '#A1' } } });
    payload.worksheets[0].styles = { A1: { bold: true }, B1: { color: '#12703F' } };
    await exportOfficeFile(payload, at('a.xlsx'));
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(at('a.xlsx'));
    assert.equal(book.worksheets[0].getCell('A1').font.color.argb, 'FF0563C1');
    const { A1, B1 } = (await openOfficeFile(at('a.xlsx'))).worksheets[0].styles;
    assert.deepEqual([A1.bold, A1.color ?? null, A1.underline ?? false], [true, null, false]);
    assert.equal(B1.color, '#12703F');
  });
});
