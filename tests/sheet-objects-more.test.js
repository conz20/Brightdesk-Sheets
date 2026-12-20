'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const JSZip = require('jszip');
const shapes = require('../src/sheet-shapes.js');
const library = require('../src/shape-library.js');
const themes = require('../src/sheet-themes.js');
const controls = require('../src/sheet-controls.js');
const timeline = require('../src/sheet-timeline.js');
const extras = require('../src/sheet-extras.js');
const model = require('../src/workbook-model.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const PLAIN = {
  styles: {},
  tables: [],
  autoFilter: { enabled: false, filters: {} }
};
const place = { x: 180, y: 90, width: 200, height: 100 };
const BOX = {
  id: 'shape-1',
  kind: 'shape',
  form: 'Rectangle',
  text: 'Hello & <you>\nagain',
  fill: '#DFE7FB',
  line: '#2F5FD0',
  ink: '#1F1F24',
  size: 14,
  align: 'center',
  place
};
const DIAGRAM = {
  id: 'shape-2',
  kind: 'diagram',
  type: 'process',
  words: 'Plan\nMake\nCheck',
  colour: '#12703F',
  place: { x: 180, y: 300, width: 480, height: 200 }
};
const CELLS = [
  ['a', '1'],
  ['b', '2']
];
async function roundTrip(extra, more = {}, work = () => {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-objects-'));
  try {
    const file = path.join(folder, 'a.xlsx');
    const worksheets = [{ id: 'one', name: 'One', cells: CELLS, ...PLAIN, extras: extra }];
    await exportOfficeFile(
      {
        kind: 'sheets',
        title: 'Work',
        rows: CELLS,
        worksheets,
        activeWorksheetId: 'one',
        ...more
      },
      file
    );
    await work(await JSZip.loadAsync(fs.readFileSync(file)));
    return await openOfficeFile(file);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('shapes and diagrams keep only what is right', () => {
  assert.ok(library.names().length >= 150);
  assert.deepEqual(extras.check({ shapes: [BOX, DIAGRAM] }), {
    shapes: [BOX, DIAGRAM]
  });
  for (const wrong of [
    { ...BOX, form: 'Nothing' },
    { ...BOX, fill: 'url(x)' },
    { ...DIAGRAM, type: 'toString' },
    { ...DIAGRAM, words: ' ' }
  ])
    assert.throws(() => extras.check({ shapes: [wrong] }));
  const drawn = shapes.draw(BOX);
  assert.doesNotMatch(drawn.svg, /Hello/);
  assert.deepEqual(
    drawn.texts.map(({ text }) => text),
    ['Hello & <you>\nagain']
  );
  assert.equal(shapes.draw(DIAGRAM).texts.length, 3);
});

test('shapes and diagrams go to Excel as real shapes and come back', async () => {
  const star = {
    ...BOX,
    id: 'shape-2',
    form: 'Star with 7 points',
    text: '',
    fill: null,
    place: { ...place, y: 260 }
  };
  const line = {
    ...BOX,
    id: 'shape-3',
    form: 'Curved line arrow',
    text: '',
    fill: null,
    place: { ...place, y: 400 }
  };
  const diagram = {
    ...DIAGRAM,
    id: 'shape-4',
    many: true,
    place: { ...DIAGRAM.place, y: 560 }
  };
  const chart = {
    id: 'chart-1',
    type: 'treemap',
    title: 'T',
    range: { top: 0, left: 0, bottom: 1, right: 1 },
    place: { x: 500, y: 90, width: 300, height: 200 }
  };
  const kept = { shapes: [BOX, star, line, diagram], charts: [chart] };
  const back = await roundTrip(kept, {}, async zip => {
    const xml = await zip.file('xl/drawings/drawing1.xml').async('string');
    assert.match(xml, /<a:t>Hello &amp; &lt;you&gt;<\/a:t>/);
    assert.match(xml, /<xdr:grpSp>/);
    // The chart and its note for older programs share one number. Nothing else does.
    const ids = [...xml.matchAll(/<xdr:cNvPr id="(\d+)"/g)].map(([, id]) => id);
    assert.equal(new Set(ids).size, ids.length - 1);
  });
  assert.deepEqual(back.worksheets[0].extras.shapes, kept.shapes);
  assert.equal(back.worksheets[0].extras.charts.length, 1);
});

test('a shape drawn in Excel itself is read too', () => {
  const xml =
    '<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="2" name="Oval 1"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="1" y="1"/><a:ext cx="952500" cy="476250"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom></xdr:spPr><xdr:style><a:lnRef idx="2"><a:schemeClr val="accent1"/></a:lnRef></xdr:style><xdr:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="l"/><a:r><a:rPr lang="en-AU" sz="1800"/><a:t>Two </a:t></a:r><a:r><a:t>parts</a:t></a:r></a:p></xdr:txBody></xdr:sp>';
  const [read] = shapes.fromExcel(xml, place);
  assert.equal(read.form, 'Oval');
  assert.equal(read.text, 'Two parts');
  assert.equal(read.size, 18);
  assert.equal(read.align, 'left');
  assert.match(read.fill, /^#[0-9A-F]{6}$/);
  assert.deepEqual(read.place, place);
});

test('a theme changes the colours that came from the theme before, and no others', () => {
  assert.ok(Object.keys(themes.THEMES).length >= 6);
  for (const [id, { colours, name }] of Object.entries(themes.THEMES)) {
    assert.equal(colours.length, 8, id);
    assert.ok(name && colours.every(colour => /^#[0-9A-F]{6}$/.test(colour)));
  }
  const [from, to] = [themes.THEMES.brightdesk, themes.THEMES.ocean];
  const styles = {
    A1: { bold: true, fill: from.heading.fill, color: from.heading.ink },
    A2: { fill: '#123456' },
    A3: { color: from.colours[1] }
  };
  assert.deepEqual(themes.recolour(styles, 'brightdesk', 'ocean'), {
    A1: { bold: true, fill: to.heading.fill, color: to.heading.ink },
    A2: { fill: '#123456' },
    A3: { color: to.colours[1] }
  });
  const [shape] = themes.recolourShapes([{ line: from.colours[0], fill: themes.pale(from.colours[0]), ink: '#1F1F24' }], 'brightdesk', 'ocean');
  assert.deepEqual(shape, { line: to.colours[0], fill: themes.pale(to.colours[0]), ink: '#1F1F24' });
  const book = { title: 'x', cells: [['a']], theme: 'ocean' };
  assert.equal(model.normalizeWorkbook(book).theme, 'ocean');
  assert.equal(model.normalizeWorkbook({ ...book, theme: 'constructor' }).theme, undefined);
});

test('a theme goes into an Excel workbook, with its charts', async () => {
  const chart = {
    id: 'chart-1',
    type: 'column',
    title: '',
    range: { top: 0, left: 0, bottom: 1, right: 1 },
    place: { x: 180, y: 90, width: 300, height: 200 }
  };
  const first = themes.THEMES.ocean.colours[0].slice(1);
  const back = await roundTrip({ charts: [chart] }, { theme: 'ocean' }, async zip => {
    assert.match(await zip.file('xl/theme/theme1.xml').async('string'), new RegExp(`<a:accent1>\\s*<a:srgbClr val="${first}"/>`));
    assert.match(await zip.file('xl/charts/chart1.xml').async('string'), new RegExp(first));
  });
  assert.equal(back.theme, 'ocean');
  assert.equal((await roundTrip({})).theme, undefined);
});

test('controls change the cells they belong to', () => {
  const spinner = {
    id: 'control-1',
    kind: 'spinner',
    caption: 'Count',
    link: 'B2',
    low: 0,
    high: 10,
    step: 0.1,
    place
  };
  assert.deepEqual(extras.check({ controls: [spinner] }), {
    controls: [spinner]
  });
  assert.equal(controls.step(spinner, 0.2, 1), 0.3);
  assert.equal(controls.step(spinner, 10, 1), 10);
  assert.equal(controls.step(spinner, 'words', -1), 0);
  const button = (action, more = {}) => ({
    id: 'control-2',
    kind: 'button',
    caption: 'Go',
    action,
    link: 'A1',
    place,
    ...more
  });
  const moment = new Date(2026, 11, 20, 15, 4);
  assert.deepEqual(
    controls.press(button('add', { step: 2 }), () => 5, moment),
    [['A1', '7']]
  );
  assert.deepEqual(
    controls.press(button('add', { step: 0.1 }), () => 0.2, moment),
    [['A1', '0.3']]
  );
  assert.deepEqual(
    controls.press(button('set', { value: 'Done' }), () => '', moment),
    [['A1', 'Done']]
  );
  assert.deepEqual(
    controls.press(button('date'), () => '', moment),
    [['A1', '2026-12-20']]
  );
  assert.deepEqual(
    controls.press(button('clear', { link: 'A1:B2' }), () => '', moment),
    [
      ['A1', ''],
      ['B1', ''],
      ['A2', ''],
      ['B2', '']
    ]
  );
  assert.deepEqual(
    controls.press(button('go'), () => '', moment),
    []
  );
  assert.throws(() => extras.check({ controls: [{ ...spinner, link: 'javascript' }] }));
  assert.throws(() => extras.check({ controls: [button('run')] }));
  const both = { controls: [spinner, button('clear', { link: 'A1:B2' })] };
  assert.deepEqual(
    extras.moveLines(both, { change: 'insert', kind: 'row', at: 1, count: 1 }).controls.map(({ link }) => link),
    ['B3', 'A1:B3']
  );
  assert.equal(extras.moveLines({ controls: [spinner] }, { change: 'delete', kind: 'row', at: 1, count: 1 }).controls[0].link, '');
});

test('a timeline cuts dates into days, months, quarters and years', () => {
  assert.equal(timeline.serialOf('2026-12-01'), 46357);
  assert.equal(timeline.serialOf(46357), 46357);
  for (const wrong of ['', 'words', 12, null, true]) assert.equal(timeline.serialOf(wrong), null);
  const dates = ['2025-11-30', '2026-02-01', '', 'x'];
  const months = timeline.periods(dates, 'months');
  assert.deepEqual(
    months.map(({ name, under, used }) => [name, under, used]),
    [
      ['Nov', '2025', true],
      ['Dec', '2025', false],
      ['Jan', '2026', false],
      ['Feb', '2026', true]
    ]
  );
  assert.equal(months[0].to + 1, months[1].from);
  assert.deepEqual(
    timeline.periods(dates, 'quarters').map(({ name, under }) => `${name} ${under}`),
    ['Q4 2025', 'Q1 2026']
  );
  assert.equal(timeline.periods(dates, 'years').length, 2);
  assert.equal(timeline.periods(dates, 'days').length, 64);
  assert.throws(() => timeline.periods(['x'], 'months'), /date/);
  const rows = [['Day', 'Sum'], ...dates.map((date, at) => [date, at])];
  assert.deepEqual(timeline.keep(rows, [{ column: 0, from: months[3].from, to: months[3].to }]), [rows[0], rows[2]]);
  assert.equal(timeline.keep(rows, [{ column: 0 }]).length, rows.length);
  const kept = {
    timelines: [
      {
        id: 'timeline-1',
        column: 0,
        level: 'months',
        from: 46054,
        to: 46081,
        place: { x: 400, y: 60, width: 420, height: 130 }
      }
    ]
  };
  assert.deepEqual(extras.check(kept), kept);
});
