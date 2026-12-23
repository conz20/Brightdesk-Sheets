'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const JSZip = require('jszip');
const charts = require('../src/sheet-charts.js');
const more = require('../src/sheet-more-charts.js');
const icons = require('../src/sheet-icon-sets.js');
const extras = require('../src/sheet-extras.js');
const { exportOfficeFile, openOfficeFile } = require('../src/file-service.js');

const box = (top, left, bottom, right) => ({ top, left, bottom, right });
const grid = rows => (row, col) => rows[row]?.[col] ?? '';
const size = { width: 460, height: 280 };
const draw = (chart, rows, range = box(0, 0, rows.length - 1, rows[0].length - 1)) =>
  charts.draw({ title: '', ...chart, range }, charts.readFor({ ...chart, range }, grid(rows)), size);

async function thereAndBack(cells, kept, look) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-charts-'));
  const file = path.join(folder, 'work.xlsx');
  const worksheets = [
    {
      id: 'one',
      name: "Tom's numbers",
      cells,
      styles: {},
      tables: [],
      autoFilter: { enabled: false, filters: {} },
      extras: kept
    }
  ];
  try {
    await exportOfficeFile(
      {
        kind: 'sheets',
        title: 'Work',
        rows: cells,
        worksheets,
        activeWorksheetId: 'one'
      },
      file
    );
    await look?.(await JSZip.loadAsync(fs.readFileSync(file)));
    return await openOfficeFile(file);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('a waterfall goes up and down from where the last column ended, and a total starts again at nothing', () => {
  assert.deepEqual(more.waterfall([10, -4, 6, 12], [3]), [
    { from: 0, to: 10, kind: 'up' },
    { from: 10, to: 6, kind: 'down' },
    { from: 6, to: 12, kind: 'up' },
    { from: 0, to: 12, kind: 'total' }
  ]);
  assert.deepEqual(more.waterfall([5, 9], [-1])[1], { from: 0, to: 9, kind: 'total' });
  assert.deepEqual(more.waterfall([5, null, 1], [0])[2], {
    from: 5,
    to: 6,
    kind: 'up'
  });
});

test('a histogram puts every number in one group, also the highest and the lowest', () => {
  const numbers = [1, 2, 2, 3, 3, 3, 4, 4, 5, 10];
  const bins = more.histogram(numbers);
  assert.equal(
    bins.reduce((sum, bin) => sum + bin.count, 0),
    numbers.length
  );
  assert.ok(bins[0].from <= 1 && bins.at(-1).to >= 10);
  const three = more.histogram(numbers, 3);
  assert.equal(three.length, 3);
  assert.deepEqual(
    three.map(bin => bin.count),
    [8, 1, 1]
  );
  assert.deepEqual(more.histogram([4, 4, 4]), [{ from: 4, to: 5, count: 3 }]);
  assert.deepEqual(more.histogram([]), []);
});

test('a box shows the middle half, the whiskers and what lies far outside', () => {
  const found = more.boxOf([1, 2, 3, 4, 5, 6, 7, 40]);
  assert.deepEqual([found.low, found.middle, found.high], [2.25, 4.5, 6.75]);
  assert.deepEqual([found.from, found.to], [1, 7]);
  assert.deepEqual(found.outside, [40]);
  assert.equal(found.mean, 8.5);
  assert.deepEqual(more.boxOf([3]), {
    low: 3,
    middle: 3,
    high: 3,
    from: 3,
    to: 3,
    mean: 3,
    outside: []
  });
  assert.equal(more.boxOf([]), null);
});

test('groups inside groups are read from columns of names, and an empty name is the one above it', () => {
  const rows = [
    ['Area', 'Shop', 'Sold'],
    ['North', 'Byron', 10],
    ['', 'Ballina', 5],
    ['South', 'Eden', 7],
    ['West', '', 3],
    ['South', 'Eden', 1],
    ['East', 'None', -4]
  ];
  const tree = more.readTree(box(0, 0, 6, 2), grid(rows));
  assert.deepEqual(
    tree.children.map(({ name, value, children }) => [name, value, children.map(child => [child.name, child.value])]),
    [
      [
        'North',
        15,
        [
          ['Byron', 10],
          ['Ballina', 5]
        ]
      ],
      ['South', 8, [['Eden', 8]]],
      ['West', 3, []]
    ]
  );
  assert.equal(tree.value, 26);
  assert.equal(tree.depth, 2);
});

test('the tiles of a treemap fill the room without covering each other', () => {
  const place = { x: 10, y: 20, width: 300, height: 180 };
  const tiles = more.tiles(
    [40, 25, 12, 9, 6, 5, 3].map(value => ({ value })),
    place
  );
  const areas = tiles.map(tile => tile.width * tile.height);
  assert.ok(Math.abs(areas.reduce((a, b) => a + b, 0) - 54000) < 0.01);
  assert.ok(Math.abs(areas[0] - 21600) < 0.01);
  for (const a of tiles) {
    assert.ok(a.x >= 9.999 && a.y >= 19.999 && a.x + a.width <= 310.001 && a.y + a.height <= 200.001);
    for (const b of tiles)
      if (a !== b) assert.ok(a.x + a.width <= b.x + 0.001 || b.x + b.width <= a.x + 0.001 || a.y + a.height <= b.y + 0.001 || b.y + b.height <= a.y + 0.001);
  }
});

test('every new chart draws its own cells, and says what is missing when they do not fit', () => {
  const months = [
    ['', 'High', 'Low', 'Close'],
    ['Mon', 12, 8, 11],
    ['Tue', 13, 9, 9.5],
    ['Wed', 14, 10, 13]
  ];
  assert.equal((draw({ type: 'stock' }, months).match(/<title>/g) || []).length, 3);
  assert.match(
    draw({ type: 'stock' }, [
      ['', 'A'],
      ['x', 1],
      ['y', 2],
      ['z', 3]
    ]),
    /high, low and close/
  );
  assert.match(draw({ type: 'radar' }, months), /Close/);
  assert.match(draw({ type: 'radar' }, months.slice(0, 3), box(0, 0, 2, 1)), /at least three/);
  assert.match(
    draw({ type: 'funnel' }, [
      ['Seen', 100],
      ['Asked', 40],
      ['Bought', 10]
    ]),
    /40%/
  );
  assert.match(
    draw({ type: 'waterfall', totals: [2] }, [
      ['Start', 100],
      ['Costs', -40],
      ['Left', 60]
    ]),
    /Left: 60/
  );
  for (const type of ['treemap', 'sunburst']) {
    const svg = draw({ type }, [
      ['Area <x>', 'Shop', 'Sold'],
      ['North', 'Byron', 10],
      ['', 'Ballina', 5],
      ['South', 'Eden', 7]
    ]);
    assert.match(svg, /North › Byron: 10/, type);
    assert.doesNotMatch(svg, /NaN|undefined|<x>/, type);
  }
  const repeated = [
    ['Class', 'Mark'],
    ['A', 5],
    ['A', 7],
    ['B', 6],
    ['A', 9],
    ['B', 8]
  ];
  assert.equal((draw({ type: 'box' }, repeated).match(/data-box/g) || []).length, 2);
  assert.match(draw({ type: 'histogram', bins: 2 }, [['Mark'], [5], [7], [9]]), /: 2</);
});

test('all the new charts stay in the workbook file', () => {
  const kept = extras.check({
    charts: charts.TYPES.map(([type], index) => ({
      id: `chart-${index + 1}`,
      type,
      title: '',
      range: box(0, 0, 4, 1),
      ...(type === 'waterfall' ? { totals: [4] } : {}),
      ...(type === 'histogram' ? { bins: 6 } : {}),
      place: { x: 10, y: 10, width: 400, height: 260 }
    }))
  });
  assert.equal(kept.charts.length, charts.TYPES.length);
  assert.deepEqual(kept.charts.find(chart => chart.type === 'waterfall').totals, [4]);
  assert.throws(() => extras.check({ charts: [{ ...kept.charts[0], type: 'evil' }] }));
});

test('the new charts go into Excel as its own kinds and come back', async () => {
  const cells = [
    ['Area', 'Shop', 'High', 'Low', 'Close'],
    ['North', 'Byron', '12', '8', '11'],
    ['', 'Ballina', '13', '9', '9.5'],
    ['South', 'Eden', '14', '10', '13'],
    ['West', 'Perth', '15', '11', '12']
  ];
  const place = { x: 520, y: 40, width: 460, height: 280 };
  const wanted = [
    { type: 'radar', range: box(0, 1, 4, 4) },
    { type: 'stock', range: box(0, 1, 4, 4) },
    { type: 'treemap', range: box(0, 0, 4, 2) },
    { type: 'sunburst', range: box(0, 0, 4, 2) },
    { type: 'funnel', range: box(0, 1, 4, 2) },
    { type: 'waterfall', range: box(0, 1, 4, 2), totals: [1, -1] },
    { type: 'histogram', range: box(0, 2, 4, 2), bins: 3 },
    { type: 'box', range: box(0, 2, 4, 4) }
  ].map((chart, index) => ({
    id: `chart-${index + 1}`,
    title: `Chart & ${chart.type}`,
    ...chart,
    place
  }));
  const back = await thereAndBack(cells, { charts: wanted }, async zip => {
    const names = Object.keys(zip.files);
    assert.equal(names.filter(name => /charts\/chart\d+\.xml$/.test(name)).length, 2);
    assert.equal(names.filter(name => /charts\/chartEx\d+\.xml$/.test(name)).length, 6);
    const all = await Promise.all(names.filter(name => name.startsWith('xl/charts/chart')).map(name => zip.file(name).async('string')));
    for (const mark of [
      '<c:radarChart>',
      '<c:stockChart>',
      'layoutId="treemap"',
      'layoutId="sunburst"',
      'layoutId="funnel"',
      'layoutId="waterfall"',
      'layoutId="clusteredColumn"',
      'layoutId="boxWhisker"'
    ])
      assert.ok(
        all.some(xml => xml.includes(mark)),
        mark
      );
    const types = await zip.file('[Content_Types].xml').async('string');
    assert.equal((types.match(/application\/vnd\.ms-office\.chartex\+xml/g) || []).length, 6);
    const drawing = await zip.file('xl/drawings/drawing1.xml').async('string');
    assert.equal((drawing.match(/<mc:Fallback>/g) || []).length, 6);
    // Every place a chart points at is a name that the workbook holds.
    const book = await zip.file('xl/workbook.xml').async('string');
    const used = all.flatMap(xml => [...xml.matchAll(/<cx:f[^>]*>([^<]+)</g)].map(([, name]) => name));
    assert.ok(used.length > 8);
    for (const name of used) assert.ok(book.includes(`name="${name}" hidden="1"`), name);
  });
  const { charts: found } = back.worksheets[0].extras;
  assert.deepEqual(
    found.map(({ type, title, range, totals, bins }) => ({
      type,
      title,
      range,
      ...(totals ? { totals } : {}),
      ...(bins ? { bins } : {})
    })),
    wanted.map(({ id: _id, place: _place, ...chart }) => chart)
  );
  // The hidden names are not shown as names of the person.
  assert.ok(!JSON.stringify(back.formulaDefinitions || {}).includes('_xlchart'));
});

test('icon sets choose an icon by how high a number is', () => {
  for (const [name, set] of Object.entries(icons.SETS)) {
    for (let at = 0; at < set.count; at += 1) {
      const svg = icons.draw(name, at);
      assert.match(svg, /^<svg /);
      assert.doesNotMatch(svg, /NaN|undefined/);
    }
  }
  const look = extras.prepareRules([{ range: box(0, 0, 4, 0), type: 'icons', value: 'arrows3' }], grid([[0], [33], [67], [100], ['no']]));
  assert.deepEqual(
    [0, 1, 2, 3].map(row => look(row, 0).icon.at),
    [0, 1, 2, 2]
  );
  assert.equal(look(4, 0), null);
  const own = extras.prepareRules(
    [
      {
        range: box(0, 0, 2, 0),
        type: 'icons',
        value: 'lights',
        steps: [5, 10],
        by: 'number',
        reverse: true,
        only: true
      }
    ],
    grid([[4], [5], [10]])
  );
  assert.deepEqual(
    [0, 1, 2].map(row => own(row, 0).icon),
    [
      { set: 'lights', at: 2, only: true },
      { set: 'lights', at: 1, only: true },
      { set: 'lights', at: 0, only: true }
    ]
  );
});

test('an icon set goes with a colour from another rule, and is kept in Excel', async () => {
  const rules = [
    { range: box(0, 0, 4, 0), type: 'icons', value: 'arrows5' },
    {
      range: box(0, 1, 4, 1),
      type: 'icons',
      value: 'lights',
      steps: [5, 10],
      by: 'number',
      reverse: true,
      only: true
    },
    {
      range: box(0, 0, 4, 0),
      type: 'greater',
      value: '2',
      fill: '#FADFDC',
      color: '#8A3434'
    }
  ];
  const look = extras.prepareRules(rules, grid([[1], [2], [3], [4], [5]]));
  assert.deepEqual(look(4, 0), {
    fill: '#FADFDC',
    color: '#8A3434',
    icon: { set: 'arrows5', at: 4 }
  });
  const back = await thereAndBack(
    [
      ['1', '3'],
      ['2', '6'],
      ['3', '9'],
      ['4', '12'],
      ['5', '15']
    ],
    { rules }
  );
  assert.deepEqual(back.worksheets[0].extras.rules, rules);
});

test('bars and icons are put over the colour of a cell, and never take it away', () => {
  const paint = look => {
    const style = { backgroundColor: '#FFEE00' };
    Object.assign(style, icons.background(look));
    return style;
  };
  for (const look of [
    null,
    { fill: '#DDF1E4' },
    { bar: 0.4, barColour: '#B7DFC8' },
    { icon: { set: 'flags', at: 1 } },
    { bar: 0.4, barColour: '#B7DFC8', icon: { set: 'flags', at: 1 } }
  ]) {
    const style = paint(look);
    assert.equal(style.backgroundColor, '#FFEE00');
    assert.ok(!('background' in style));
  }
  assert.equal(paint(null).backgroundImage, '');
  assert.equal(paint(null).paddingLeft, '');
  // A bar is one plain colour with the width of its part. A see-through end printed with a dark edge.
  const bar = paint({ bar: 0.4, barColour: '#B7DFC8' });
  assert.equal(bar.backgroundImage, 'linear-gradient(#B7DFC8, #B7DFC8)');
  assert.equal(bar.backgroundSize, '40% 100%');
  const both = paint({ bar: 0.4, barColour: '#B7DFC8', icon: { set: 'flags', at: 1 } });
  assert.match(both.backgroundImage, /^url\(.*\), linear-gradient/);
  assert.equal(both.backgroundSize, '15px 15px, 40% 100%');
  assert.equal(both.paddingLeft, '23px');
  assert.equal(paint({ icon: { set: 'flags', at: 1, only: true } }).paddingLeft, '');
});
