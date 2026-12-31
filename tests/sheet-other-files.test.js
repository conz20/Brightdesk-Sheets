'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const JSZip = require('jszip');
const { openOfficeFile, exportOfficeFile } = require('../src/file-service.js');

async function within(work) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-files-'));
  try {
    return await work(folder);
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}
const open = (name, bytes) =>
  within(async folder => {
    const file = path.join(folder, name);
    await fs.writeFile(file, bytes);
    return openOfficeFile(file);
  });
const zipOf = async files => {
  const zip = new JSZip();
  Object.entries(files).forEach(([name, data]) => zip.file(name, data));
  return zip.generateAsync({ type: 'nodebuffer' });
};

/* ---------- OpenDocument ---------- */
const ods = (body, styles = '', more = '') =>
  zipOf({
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'content.xml': `<?xml version="1.0"?><office:document-content><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet>${body}${more}</office:spreadsheet></office:body></office:document-content>`
  });
const word = (text, more = '') => `<table:table-cell office:value-type="string"${more}><text:p>${text}</text:p></table:table-cell>`;
const amount = (value, more = '') => `<table:table-cell office:value-type="float" office:value="${value}"${more}><text:p>${value}</text:p></table:table-cell>`;

test('an ODS file opens with its values, formulas, look and sheets', async () => {
  const opened = await open(
    'Costs.ods',
    await ods(
      `<table:table table:name="Costs" table:style-name="ta1"><table:table-column table:number-columns-repeated="3"/>
        <table:table-row>${word('Item &amp; size', ' table:style-name="head"')}${word('Cost')}<table:table-cell office:value-type="date" office:date-value="2026-12-20" table:style-name="day"><text:p>20/12/26</text:p></table:table-cell></table:table-row>
        <table:table-row>${word('Pens')}${amount('12.5')}<table:table-cell table:number-columns-repeated="1000"/></table:table-row>
        <table:table-row table:number-rows-repeated="2">${word('Ink')}${amount('3')}</table:table-row>
        <table:table-row><table:table-cell table:number-columns-spanned="2" table:number-rows-spanned="1" office:value-type="string"><office:annotation><text:p>Ask Ana</text:p></office:annotation><text:p>Total</text:p></table:table-cell><table:covered-table-cell/><table:table-cell table:formula="of:=SUM([.B2:.B4];IF([.A2]=&quot;a;b&quot;;1;0))*[$'My sheet'.$A$1]" office:value-type="float" office:value="18.5"><text:p>18.5</text:p></table:table-cell></table:table-row>
        <table:table-row table:number-rows-repeated="1048570"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>
      </table:table>
      <table:table table:name="My sheet" table:style-name="ta2"><table:table-row>${amount('1')}</table:table-row></table:table>`,
      `<style:style style:name="ta1" style:family="table"><style:table-properties table:display="true"/></style:style><style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style>
       <style:style style:name="head" style:family="table-cell"><style:table-cell-properties fo:background-color="#eeffee"/><style:text-properties fo:font-weight="bold" fo:color="#112233"/><style:paragraph-properties fo:text-align="center"/></style:style>
       <number:date-style style:name="N1"><number:day/></number:date-style><style:style style:name="day" style:family="table-cell" style:data-style-name="N1"/>`,
      `<table:named-expressions><table:named-range table:name="Prices" table:cell-range-address="$Costs.$B$2:.$B$4"/></table:named-expressions>`
    )
  );
  assert.equal(opened.kind, 'sheets');
  assert.equal(opened.title, 'Costs');
  const [costs, hidden] = opened.worksheets;
  assert.deepEqual(costs.cells, [
    ['Item & size', 'Cost', '2026-12-20'],
    ['Pens', '12.5'],
    ['Ink', '3'],
    ['Ink', '3'],
    ['Total', '', `=SUM(B2:B4,IF(A2="a;b",1,0))*'My sheet'!$A$1`]
  ]);
  assert.deepEqual(costs.styles.A1, {
    bold: true,
    color: '#112233',
    fill: '#EEFFEE',
    align: 'center'
  });
  assert.equal(costs.styles.C1.numberFormat, 'date');
  assert.deepEqual(costs.extras.merges, [{ top: 4, left: 0, bottom: 4, right: 1 }]);
  assert.deepEqual(costs.extras.comments, { A5: 'Ask Ana' });
  assert.equal(hidden.hidden, true);
  assert.deepEqual(opened.formulaDefinitions.namedRanges, [{ name: 'Prices', reference: "'Costs'!$B$2:$B$4" }]);
});
test('groups of rows in an ODS file stay groups', async () => {
  const opened = await open(
    'g.ods',
    await ods(
      `<table:table table:name="A"><table:table-row>${word('top')}</table:table-row><table:table-row-group table:display="false"><table:table-row>${word('a')}</table:table-row><table:table-row>${word('b')}</table:table-row></table:table-row-group><table:table-row>${word('end')}</table:table-row></table:table>`
    )
  );
  assert.deepEqual(opened.worksheets[0].extras.groups, [{ kind: 'row', from: 1, to: 2, closed: true }]);
});
test('a damaged or locked ODS file is refused in plain words', async () => {
  await assert.rejects(open('x.ods', Buffer.from('not a zip')), /cannot be opened/);
  const locked = await zipOf({
    'content.xml': 'x',
    'META-INF/manifest.xml': '<manifest:encryption-data/>'
  });
  await assert.rejects(open('x.ods', locked), /password/);
  await assert.rejects(open('x.ods', await zipOf({ 'content.xml': '<office:text/>' })), /not an OpenDocument spreadsheet/);
});

/* ---------- binary Excel ---------- */
const u32 = value => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value >>> 0);
  return bytes;
};
const u16 = value => Buffer.from([value & 255, value >> 8]);
const real = value => {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleLE(value);
  return bytes;
};
const wide = text => Buffer.concat([u32(text.length), Buffer.from(text, 'utf16le')]);
const record = (type, ...parts) => {
  const data = Buffer.concat(parts);
  const head = type < 128 ? [type] : [(type & 127) | 128, type >> 7];
  const size = [];
  let left = data.length;
  do {
    size.push((left & 127) | (left > 127 ? 128 : 0));
    left >>= 7;
  } while (left);
  return Buffer.concat([Buffer.from(head), Buffer.from(size), data]);
};
const FREE = 0xc000;
const ref = (row, col, kind = 0x44) => Buffer.concat([Buffer.from([kind]), u32(row), u16(col | FREE)]);
const area = (top, left, bottom, right) => Buffer.concat([Buffer.from([0x25]), u32(top), u32(bottom), u16(left | FREE), u16(right | FREE)]);
const formula = (...parts) => {
  const bytes = Buffer.concat(parts);
  return Buffer.concat([u16(0), u32(bytes.length), bytes, u32(0)]);
};
const cell = (col, look = 0) => Buffer.concat([u32(col), u32(look)]);
const line = (row, level = 0, hidden = false) => record(0, u32(row), u32(0), u16(300), Buffer.from([0, level | (hidden ? 16 : 0), 0]), u32(0));
async function xlsb(sheet, { second = [], names = [] } = {}) {
  const looks = [
    [0, 0, 0, 0],
    [14, 1, 1, 2]
  ].map(([format, font, fill, align]) => record(47, u16(0), u16(format), u16(font), u16(fill), u16(0), Buffer.from([0, 0, align, 0]), u16(0)));
  const font = (size, weight, name) =>
    record(
      43,
      u16(size * 20),
      u16(0),
      u16(weight),
      u16(0),
      Buffer.from([0, 2, 0, 0]),
      Buffer.from([5, 0, 0, 0, 0x11, 0x22, 0x33, 255]),
      Buffer.from([0]),
      wide(name)
    );
  return zipOf({
    'xl/workbook.bin': Buffer.concat([
      record(156, u32(0), u32(1), wide('rId1'), wide('Costs')),
      record(156, u32(1), u32(2), wide('rId2'), wide('My sheet')),
      record(362, u32(1), u32(0), u32(1), u32(1)),
      ...names
    ]),
    'xl/_rels/workbook.bin.rels':
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.bin"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.bin"/></Relationships>',
    'xl/sharedStrings.bin': record(19, Buffer.from([0]), wide('Pens')),
    'xl/styles.bin': Buffer.concat([
      font(11, 400, 'Calibri'),
      font(14, 700, 'Calibri'),
      record(45, u32(0)),
      record(45, u32(1), Buffer.from([5, 0, 0, 0, 0xee, 0xff, 0xee, 255])),
      record(617, u32(2)),
      ...looks,
      record(618)
    ]),
    'xl/worksheets/sheet1.bin': Buffer.concat(sheet),
    'xl/worksheets/sheet2.bin': Buffer.concat(second)
  });
}
test('an XLSB file opens with its values, look, groups and hidden sheets', async () => {
  const opened = await open(
    'Costs.XLSB',
    await xlsb(
      [
        line(0),
        record(7, cell(0), u32(0)),
        record(2, cell(1), u32((1250 << 2) | 3)),
        record(16, u32(1), real(46376)),
        line(1, 1, true),
        record(62, cell(0), Buffer.from([1]), wide('Ink')),
        record(4, cell(1), Buffer.from([1])),
        line(2, 1, true),
        record(3, cell(0), Buffer.from([7])),
        record(176, u32(4), u32(5), u32(0), u32(1))
      ],
      { second: [line(0), record(5, cell(0), real(0.1))] }
    )
  );
  const [costs, hidden] = opened.worksheets;
  assert.deepEqual(costs.cells, [['Pens', '12.5', '2026-12-20'], ['Ink', 'TRUE'], ['#DIV/0!']]);
  assert.deepEqual(costs.styles, {
    C1: {
      bold: true,
      fill: '#EEFFEE',
      fontSize: 14,
      align: 'center',
      numberFormat: 'date'
    }
  });
  assert.deepEqual(costs.extras, {
    merges: [{ top: 4, left: 0, bottom: 5, right: 1 }],
    groups: [{ kind: 'row', from: 1, to: 2, closed: true }]
  });
  assert.equal(hidden.hidden, true);
  assert.deepEqual(hidden.cells, [['0.1']]);
  assert.deepEqual(opened.warnings, []);
});
test('formulas in an XLSB file are turned back into words', async () => {
  const sum = Buffer.concat([area(0, 0, 2, 0), Buffer.from([0x42, 1]), u16(4)]);
  const choice = Buffer.concat([
    ref(0, 0),
    Buffer.from([0x1e]),
    u16(5),
    Buffer.from([0x0d]),
    Buffer.from([0x17]),
    u16(3),
    Buffer.from('a"b', 'utf16le'),
    Buffer.from([0x1d, 0]),
    Buffer.from([0x42, 3]),
    u16(1)
  ]);
  const away = Buffer.concat([Buffer.from([0x5a]), u16(0), u32(0), u16(0), Buffer.from([0x14]), Buffer.from([0x41]), u16(24)]);
  const round = Buffer.concat([Buffer.from([0x1f]), real(2.75), Buffer.from([0x1e]), u16(1), Buffer.from([0x41]), u16(27)]);
  const named = Buffer.concat([Buffer.from([0x23]), u32(2), ref(0, 0), Buffer.from([0x42, 2]), u16(255)]);
  const strange = Buffer.from([0x18, 0x19, 0, 0, 0]);
  const same = Buffer.concat([u32(2), u32(3), u32(6), u32(6), u32(9), Buffer.from([0x4c]), u32(1_048_575), u16(0x3fff | FREE), Buffer.from([0x14, 0x15])]);
  const points = home => Buffer.concat([u16(0), u32(5), Buffer.from([1]), u32(home), u32(4), u32(6)]);
  const opened = await open(
    'f.xlsb',
    await xlsb(
      [
        line(0),
        record(9, cell(1), real(6), formula(sum)),
        record(8, cell(2), wide('x'), formula(choice)),
        record(9, cell(3), real(1), formula(away)),
        record(9, cell(4), real(2.8), formula(round)),
        record(9, cell(5), real(7), formula(named)),
        record(9, cell(6), real(42), formula(strange)),
        line(2),
        record(9, cell(6), real(0.42), points(2)),
        record(427, same),
        line(3),
        record(9, cell(6), real(0.0042), points(2))
      ],
      {
        names: [
          record(39, u32(0), Buffer.from([0]), u32(0xffffffff), wide('Rate'), u32(9), Buffer.from([0x3a]), u16(0), u32(0), u16(0)),
          record(39, u32(1), Buffer.from([0]), u32(0xffffffff), wide('_xlfn.SEC'), u32(0))
        ]
      }
    )
  );
  const [first, , third, fourth] = opened.worksheets[0].cells;
  assert.deepEqual(first, ['', '=SUM(A1:A3)', '=IF(A1>5,"a""b",FALSE)', "=ABS('My sheet'!$A$1%)", '=ROUND(2.75,1)', '=SEC(A1)', '42']);
  assert.equal(third[6], '=(F2%)');
  assert.equal(fourth[6], '=(F3%)');
  assert.deepEqual(opened.formulaDefinitions.namedRanges, [{ name: 'Rate', reference: "'My sheet'!$A$1" }]);
  assert.match(opened.warnings[0], /answers are shown instead: Costs \(1\)$/);
});
test('a damaged XLSB file is refused in plain words', async () => {
  await assert.rejects(open('x.xlsb', Buffer.from('no')), /cannot be opened/);
  await assert.rejects(open('x.xlsb', await zipOf({ a: 'b' })), /not a binary Excel workbook/);
  await assert.rejects(open('x.xlsb', await zipOf({ 'xl/workbook.bin': Buffer.from([156, 1, 100, 1]) })), /damaged/);
});

/* ---------- Excel keeps the new things ---------- */
test('pictures, groups, names, trends and charts of two kinds come back from an Excel workbook', async () => {
  const picture = `data:image/png;base64,${Buffer.from('a small picture').toString('base64')}`;
  const extras = {
    charts: [
      {
        id: 'chart-1',
        type: 'combo',
        title: 'Sales',
        range: { top: 0, left: 0, bottom: 3, right: 2 },
        lines: [1],
        trend: 'linear',
        equation: true,
        place: { x: 400, y: 60, width: 460, height: 280 }
      }
    ],
    pictures: [
      {
        id: 'picture-1',
        name: 'Logo & words',
        src: picture,
        place: { x: 40, y: 200, width: 120, height: 90 }
      },
      {
        id: 'picture-2',
        name: 'Again',
        src: picture,
        place: { x: 300, y: 400, width: 60, height: 50 }
      }
    ],
    groups: [
      { kind: 'row', from: 1, to: 3 },
      { kind: 'row', from: 2, to: 2, closed: true },
      { kind: 'column', from: 1, to: 1, closed: true }
    ]
  };
  const cells = [
    ['Month', 'Sales', 'Goal'],
    ['Jan', '10', '12'],
    ['Feb', '14', '13'],
    ['Mar', '18', '=SUM(Sales_list)']
  ];
  const payload = {
    kind: 'sheets',
    title: 'Book',
    activeWorksheetId: 'a',
    worksheets: [
      { id: 'a', name: 'My costs', cells, styles: {}, tables: [], extras },
      {
        id: 'b',
        name: 'Two',
        cells: [['1']],
        styles: {},
        tables: [],
        extras: { pictures: [extras.pictures[0]] }
      }
    ],
    formulaDefinitions: {
      version: 1,
      modules: [],
      namedRanges: [{ name: 'Sales_list', reference: "'My costs'!$B$2:$B$4" }]
    }
  };
  await within(async folder => {
    const file = path.join(folder, 'Book.xlsx');
    await exportOfficeFile(payload, file);
    const opened = await openOfficeFile(file);
    assert.deepEqual(opened.worksheets[0].extras, extras);
    assert.deepEqual(opened.worksheets[1].extras.pictures, [extras.pictures[0]]);
    assert.equal(opened.worksheets[0].cells[3][2], '=SUM(Sales_list)');
    assert.deepEqual(opened.formulaDefinitions.namedRanges, payload.formulaDefinitions.namedRanges);
  });
});
