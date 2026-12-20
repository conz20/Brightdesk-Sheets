// Ready-made shapes, drawn by Brightdesk in a box of 100 by 100 and stretched to the size that is asked for.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskShapeLibrary = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const tidy = value => Math.round(value * 100) / 100;
  const at = ([x, y]) => `${tidy(x)} ${tidy(y)}`;
  const way = (...points) => `M${points.map(at).join('L')}`;
  const poly = (...points) => `${way(...points)}Z`;
  const rect = (x, y, w, h) => poly([x, y], [x + w, y], [x + w, y + h], [x, y + h]);
  const spot = (cx, cy, rx, ry, turn) => [cx + rx * Math.cos((turn * Math.PI) / 180), cy + ry * Math.sin((turn * Math.PI) / 180)];
  // Part of an oval, in degrees that run clockwise from the right, as smooth curves.
  function bend(cx, cy, rx, ry, from, to) {
    const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 90));
    const step = ((to - from) / steps) * (Math.PI / 180);
    const pull = (4 / 3) * Math.tan(step / 4);
    let out = '';
    for (let n = 0; n < steps; n += 1) {
      const a = (from * Math.PI) / 180 + n * step;
      const b = a + step;
      const first = [cx + rx * (Math.cos(a) - pull * Math.sin(a)), cy + ry * (Math.sin(a) + pull * Math.cos(a))];
      const second = [cx + rx * (Math.cos(b) + pull * Math.sin(b)), cy + ry * (Math.sin(b) - pull * Math.cos(b))];
      out += `C${at(first)} ${at(second)} ${at([cx + rx * Math.cos(b), cy + ry * Math.sin(b)])}`;
    }
    return out;
  }
  const oval = (cx, cy, rx, ry = rx) => `M${at([cx + rx, cy])}${bend(cx, cy, rx, ry, 0, 360)}Z`;
  const part = (cx, cy, r, from, to) => `M${at(spot(cx, cy, r, r, from))}${bend(cx, cy, r, r, from, to)}Z`;
  // Moves every point of a shape, so one drawing can also be turned or mirrored.
  const move = (d, change) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => at(change(Number(x), Number(y))));
  const mirror = d => move(d, (x, y) => [100 - x, y]);
  const upsideDown = d => move(d, (x, y) => [x, 100 - y]);
  const quarter = d => move(d, (x, y) => [100 - y, x]);
  // Stretched so the points touch all four sides of the box.
  function full(points) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return poly(...points.map(([x, y]) => [((x - l) / (r - l)) * 100, ((y - t) / (b - t)) * 100]));
  }
  const around = (count, far, turn = -90) => Array.from({ length: count }, (_, n) => spot(50, 50, far(n), far(n), turn + (360 / count) * n));
  const sides = (count, turn) => full(around(count, () => 50, turn));
  const star = (count, inner) => full(around(count * 2, n => (n % 2 ? inner : 50)));
  // Corners, from the top left and clockwise: 0 is sharp, more than 0 is round, less than 0 is cut off.
  function box([tl, tr, br, bl], x = 0, y = 0, w = 100, h = 100) {
    const s = Math.abs;
    const [r, b] = [x + w, y + h];
    return [
      `M${at([x + s(tl), y])}L${at([r - s(tr), y])}`,
      tr > 0 ? bend(r - tr, y + tr, tr, tr, -90, 0) : `L${at([r, y - tr])}`,
      `L${at([r, b - s(br)])}`,
      br > 0 ? bend(r - br, b - br, br, br, 0, 90) : `L${at([r + br, b])}`,
      `L${at([x + s(bl), b])}`,
      bl > 0 ? bend(x + bl, b - bl, bl, bl, 90, 180) : `L${at([x, b + bl])}`,
      `L${at([x, y + s(tl)])}`,
      tl > 0 ? bend(x + tl, y + tl, tl, tl, 180, 270) : '',
      'Z'
    ].join('');
  }

  const head = way([78, 4], [100, 0], [96, 22]);
  const elbowHead = way([84, 84], [100, 92], [84, 100]);
  const LINES = {
    Line: { d: way([0, 100], [100, 0]), open: true },
    Arrow: { d: way([0, 100], [100, 0]) + head, open: true },
    'Arrow at both ends': {
      d: way([0, 100], [100, 0]) + head + way([22, 96], [0, 100], [4, 78]),
      open: true
    },
    Elbow: { d: way([0, 0], [50, 0], [50, 100], [100, 100]), open: true },
    'Elbow arrow': {
      d: way([0, 0], [50, 0], [50, 92], [98, 92]) + elbowHead,
      open: true
    },
    Curve: { d: 'M0 0C60 0 40 100 100 100', open: true },
    'Curved line arrow': { d: `M0 0C60 0 40 92 98 92${elbowHead}`, open: true }
  };
  const RECTANGLES = {
    Rectangle: { d: rect(0, 0, 100, 100) },
    'Rounded rectangle': { d: box([16, 16, 16, 16]) },
    'One corner cut': { d: box([0, -18, 0, 0]) },
    'Top corners cut': { d: box([-18, -18, 0, 0]) },
    'Opposite corners cut': { d: box([-18, 0, -18, 0]) },
    'One corner cut, one round': { d: box([18, -18, 0, 0]) },
    'One corner round': { d: box([0, 18, 0, 0]) },
    'Top corners round': { d: box([18, 18, 0, 0]) },
    'Opposite corners round': { d: box([18, 0, 18, 0]) }
  };
  const cloud = 'M18 86C2 88 -4 60 8 50C-2 28 14 10 26 22C32 -6 54 -6 60 12C76 -2 94 16 88 38C104 50 98 82 80 78C72 102 50 102 42 88C36 98 24 96 18 86Z';
  const cloudFit = move(cloud, (x, y) => [2 + x * 0.96, 4 + y * 0.94]);
  const sunRay = turn => poly(spot(50, 50, 50, 50, turn), spot(50, 50, 32, 32, turn - 13), spot(50, 50, 32, 32, turn + 13));
  const BASIC = {
    Oval: { d: oval(50, 50, 50) },
    Triangle: { d: poly([50, 0], [100, 100], [0, 100]) },
    'Right-angled triangle': { d: poly([0, 0], [100, 100], [0, 100]) },
    Parallelogram: { d: poly([25, 0], [100, 0], [75, 100], [0, 100]) },
    Trapezium: { d: poly([22, 0], [78, 0], [100, 100], [0, 100]) },
    Diamond: { d: sides(4) },
    Pentagon: { d: sides(5) },
    Hexagon: { d: sides(6, 0) },
    Heptagon: { d: sides(7) },
    Octagon: { d: sides(8, 22.5) },
    Decagon: { d: sides(10, 0) },
    Dodecagon: { d: sides(12, 15) },
    'Pie with a slice out': {
      d: `M50 50L100 50${bend(50, 50, 50, 50, 0, 270)}Z`
    },
    Chord: { d: part(50, 50, 50, 45, 270) },
    Teardrop: { d: `M100 0L100 50${bend(50, 50, 50, 50, 0, 270)}Z` },
    Frame: { d: rect(0, 0, 100, 100) + rect(14, 14, 72, 72) },
    'Half frame': {
      d: poly([0, 0], [100, 0], [76, 24], [24, 24], [24, 76], [0, 100])
    },
    'L shape': {
      d: poly([0, 0], [45, 0], [45, 55], [100, 55], [100, 100], [0, 100])
    },
    'Slanted stripe': { d: poly([50, 0], [100, 0], [0, 100], [0, 50]) },
    Cross: {
      d: poly([30, 0], [70, 0], [70, 30], [100, 30], [100, 70], [70, 70], [70, 100], [30, 100], [30, 70], [0, 70], [0, 30], [30, 30])
    },
    Plaque: {
      d: `M16 0L84 0${bend(100, 0, 16, 16, 180, 90)}L100 84${bend(100, 100, 16, 16, 270, 180)}L16 100${bend(0, 100, 16, 16, 360, 270)}L0 16${bend(0, 0, 16, 16, 90, 0)}Z`
    },
    Can: {
      d: `M0 12${bend(50, 12, 50, 12, 180, 360)}L100 88${bend(50, 88, 50, 12, 0, 180)}Z`,
      more: `M0 12${bend(50, 12, 50, 12, 180, 0)}`
    },
    Cube: {
      d: poly([24, 0], [100, 0], [100, 76], [76, 100], [0, 100], [0, 24]),
      more: way([0, 24], [76, 24], [100, 0]) + way([76, 24], [76, 100])
    },
    Bevel: {
      d: rect(0, 0, 100, 100),
      more: rect(14, 14, 72, 72) + way([0, 0], [14, 14]) + way([100, 0], [86, 14]) + way([100, 100], [86, 86]) + way([0, 100], [14, 86])
    },
    Ring: { d: oval(50, 50, 50) + oval(50, 50, 27) },
    'Not allowed': {
      d: oval(50, 50, 50) + part(50, 50, 34, 62, 208) + part(50, 50, 34, 242, 388)
    },
    'Half ring': {
      d: `M0 100${bend(50, 100, 50, 100, 180, 360)}L72 100${bend(50, 100, 22, 46, 0, -180)}Z`
    },
    'Folded corner': {
      d: poly([0, 0], [100, 0], [100, 78], [78, 100], [0, 100]),
      more: way([78, 100], [82, 82], [100, 78])
    },
    'Smiling face': {
      d: oval(50, 50, 50),
      more: `${oval(34, 36, 5)}${oval(66, 36, 5)}M24 60${bend(50, 60, 26, 18, 180, 0)}`
    },
    Heart: {
      d: 'M50 100C22 76 0 56 0 30C0 10 16 0 28 0C38 0 47 7 50 18C53 7 62 0 72 0C84 0 100 10 100 30C100 56 78 76 50 100Z'
    },
    'Lightning bolt': {
      d: poly([40, 0], [64, 32], [54, 36], [78, 62], [68, 66], [100, 100], [46, 74], [56, 69], [26, 48], [38, 42], [0, 18])
    },
    Sun: {
      d: oval(50, 50, 24) + Array.from({ length: 8 }, (_, n) => sunRay(n * 45)).join('')
    },
    Moon: {
      d: 'M100 0C40 4 0 24 0 50C0 76 40 96 100 100C66 84 50 68 50 50C50 32 66 16 100 0Z'
    },
    Cloud: { d: cloudFit },
    Arc: { d: `M0 0${bend(0, 100, 100, 100, -90, 0)}`, open: true },
    'Pair of brackets': {
      d: 'M16 0C4 0 0 4 0 16L0 84C0 96 4 100 16 100M84 0C96 0 100 4 100 16L100 84C100 96 96 100 84 100',
      open: true
    },
    'Pair of braces': {
      d: 'M16 0C8 0 8 4 8 16L8 38C8 46 6 50 0 50C6 50 8 54 8 62L8 84C8 96 8 100 16 100M84 0C92 0 92 4 92 16L92 38C92 46 94 50 100 50C94 50 92 54 92 62L92 84C92 96 92 100 84 100',
      open: true
    },
    'Left bracket': {
      d: 'M100 0C30 0 0 4 0 12L0 88C0 96 30 100 100 100',
      open: true
    },
    'Right bracket': {
      d: 'M0 0C70 0 100 4 100 12L100 88C100 96 70 100 0 100',
      open: true
    },
    'Left brace': {
      d: 'M100 0C50 0 50 4 50 12L50 40C50 47 40 50 0 50C40 50 50 53 50 60L50 88C50 96 50 100 100 100',
      open: true
    },
    'Right brace': {
      d: 'M0 0C50 0 50 4 50 12L50 40C50 47 60 50 100 50C60 50 50 53 50 60L50 88C50 96 50 100 0 100',
      open: true
    }
  };

  const arrow = poly([0, 30], [60, 30], [60, 5], [100, 50], [60, 95], [60, 70], [0, 70]);
  const bothWays = poly([0, 50], [28, 5], [28, 30], [72, 30], [72, 5], [100, 50], [72, 95], [72, 70], [28, 70], [28, 95]);
  const boxArrow = poly([0, 0], [60, 0], [60, 38], [78, 38], [78, 22], [100, 50], [78, 78], [78, 62], [60, 62], [60, 100], [0, 100]);
  const curl = `M0 62${bend(38, 62, 38, 62, 180, 360)}L100 62L66 100L36 62L54 62${bend(38, 62, 16, 36, 0, -180)}Z`;
  const ARROWS = {
    'Right arrow': { d: arrow },
    'Left arrow': { d: mirror(arrow) },
    'Up arrow': { d: upsideDown(quarter(arrow)) },
    'Down arrow': { d: quarter(arrow) },
    'Left and right arrow': { d: bothWays },
    'Up and down arrow': { d: quarter(bothWays) },
    'Arrow four ways': {
      d: poly(
        ...[
          [50, 0],
          [68, 20],
          [58, 20],
          [58, 42],
          [80, 42],
          [80, 32],
          [100, 50],
          [80, 68],
          [80, 58],
          [58, 58],
          [58, 80],
          [68, 80]
        ],
        ...[
          [50, 100],
          [32, 80],
          [42, 80],
          [42, 58],
          [20, 58],
          [20, 68],
          [0, 50],
          [20, 32],
          [20, 42],
          [42, 42],
          [42, 20],
          [32, 20]
        ]
      )
    },
    'Arrow three ways': {
      d: poly(
        ...[
          [50, 0],
          [70, 28],
          [59, 28],
          [59, 62],
          [80, 62],
          [80, 46],
          [100, 73],
          [80, 100],
          [80, 84]
        ],
        ...[
          [20, 84],
          [20, 100],
          [0, 73],
          [20, 46],
          [20, 62],
          [41, 62],
          [41, 28],
          [30, 28]
        ]
      )
    },
    'Bent arrow': {
      d: `M0 100L0 46${bend(40, 46, 40, 34, 180, 270)}L70 12L70 0L100 25L70 50L70 38L40 38${bend(40, 54, 16, 16, 270, 180)}L24 100Z`
    },
    'Turn-back arrow': {
      d: `M0 100L0 38${bend(38, 38, 38, 38, 180, 360)}L76 50L100 50L64 84L28 50L52 50L52 38${bend(38, 38, 14, 14, 0, -180)}L24 100Z`
    },
    'Left and up arrow': {
      d: poly([0, 72], [26, 44], [26, 60], [60, 60], [60, 26], [44, 26], [72, 0], [100, 26], [84, 26], [84, 84], [26, 84], [26, 100])
    },
    'Corner arrow up': {
      d: poly([0, 72], [58, 72], [58, 28], [42, 28], [71, 0], [100, 28], [84, 28], [84, 100], [0, 100])
    },
    'Curved arrow down': { d: curl },
    'Curved arrow up': { d: upsideDown(curl) },
    'Curved arrow left': { d: quarter(curl) },
    'Curved arrow right': { d: mirror(quarter(curl)) },
    'Striped arrow': {
      d: rect(0, 30, 5, 40) + rect(10, 30, 8, 40) + poly([23, 30], [60, 30], [60, 5], [100, 50], [60, 95], [60, 70], [23, 70])
    },
    'Notched arrow': {
      d: poly([0, 30], [60, 30], [60, 5], [100, 50], [60, 95], [60, 70], [0, 70], [16, 50])
    },
    'Pointed box': { d: poly([0, 0], [72, 0], [100, 50], [72, 100], [0, 100]) },
    Chevron: {
      d: poly([0, 0], [72, 0], [100, 50], [72, 100], [0, 100], [28, 50])
    },
    'Box with right arrow': { d: boxArrow },
    'Box with left arrow': { d: mirror(boxArrow) },
    'Box with down arrow': { d: quarter(boxArrow) },
    'Box with up arrow': { d: upsideDown(quarter(boxArrow)) },
    'Box with two arrows': {
      d: poly(
        ...[
          [26, 10],
          [74, 10],
          [74, 42],
          [84, 42],
          [84, 28],
          [100, 50],
          [84, 72],
          [84, 58],
          [74, 58]
        ],
        ...[
          [74, 90],
          [26, 90],
          [26, 58],
          [16, 58],
          [16, 72],
          [0, 50],
          [16, 28],
          [16, 42],
          [26, 42]
        ]
      )
    },
    'Round arrow': {
      d: `M0 54${bend(46, 54, 46, 46, 180, 345)}L100 38L84 66L60 50L72 47${bend(46, 54, 27, 27, 345, 180)}Z`
    }
  };
  const SIGNS = {
    Plus: {
      d: poly([38, 0], [62, 0], [62, 38], [100, 38], [100, 62], [62, 62], [62, 100], [38, 100], [38, 62], [0, 62], [0, 38], [38, 38])
    },
    Minus: { d: rect(0, 36, 100, 28) },
    Times: {
      d: poly([18, 0], [50, 32], [82, 0], [100, 18], [68, 50], [100, 82], [82, 100], [50, 68], [18, 100], [0, 82], [32, 50], [0, 18])
    },
    Divide: { d: rect(0, 39, 100, 22) + oval(50, 14, 14) + oval(50, 86, 14) },
    Equals: { d: rect(0, 16, 100, 26) + rect(0, 58, 100, 26) },
    'Not equal': {
      d: poly(
        ...[
          [0, 22],
          [50, 22],
          [62, 0],
          [80, 8],
          [73, 22],
          [100, 22],
          [100, 42],
          [63, 42],
          [55, 58],
          [100, 58]
        ],
        ...[
          [100, 78],
          [45, 78],
          [33, 100],
          [15, 92],
          [22, 78],
          [0, 78],
          [0, 58],
          [32, 58],
          [40, 42],
          [0, 42]
        ]
      )
    }
  };
  const FLOW = {
    Process: { d: rect(0, 10, 100, 80) },
    'Other process': { d: box([14, 14, 14, 14], 0, 10, 100, 80) },
    Decision: { d: poly([50, 8], [100, 50], [50, 92], [0, 50]) },
    Data: { d: poly([20, 10], [100, 10], [80, 90], [0, 90]) },
    'Ready-made process': {
      d: rect(0, 10, 100, 80),
      more: way([12, 10], [12, 90]) + way([88, 10], [88, 90])
    },
    'Internal storage': {
      d: rect(0, 0, 100, 100),
      more: way([14, 0], [14, 100]) + way([0, 14], [100, 14])
    },
    Document: { d: 'M0 8L100 8L100 82C66 78 52 98 26 98C14 98 6 94 0 90Z' },
    'Many documents': {
      d: 'M14 4L100 4L100 72L93 72L93 80L86 80L86 84C58 82 46 100 24 100C12 100 6 97 0 94L0 20L7 20L7 12L14 12Z',
      more: way([7, 20], [86, 20], [86, 80]) + way([14, 12], [93, 12], [93, 72])
    },
    'Start or end': {
      d: `M28 22L72 22${bend(72, 50, 28, 28, -90, 90)}L28 78${bend(28, 50, 28, 28, 90, 270)}Z`
    },
    Preparation: {
      d: poly([20, 12], [80, 12], [100, 50], [80, 88], [20, 88], [0, 50])
    },
    'Typed by hand': { d: poly([0, 28], [100, 8], [100, 92], [0, 92]) },
    'Done by hand': { d: poly([0, 8], [100, 8], [80, 92], [20, 92]) },
    Connector: { d: oval(50, 50, 40) },
    'Connector to another page': {
      d: poly([8, 0], [92, 0], [92, 72], [50, 100], [8, 72])
    },
    Card: { d: poly([22, 10], [100, 10], [100, 90], [0, 90], [0, 32]) },
    'Punched tape': {
      d: 'M0 14C12 26 38 26 50 16C62 6 88 6 100 16L100 86C88 74 62 74 50 84C38 94 12 94 0 84Z'
    },
    'Summing junction': {
      d: oval(50, 50, 50),
      more: way([15, 15], [85, 85]) + way([85, 15], [15, 85])
    },
    'Either or': {
      d: oval(50, 50, 50),
      more: way([50, 0], [50, 100]) + way([0, 50], [100, 50])
    },
    Collate: { d: poly([10, 0], [90, 0], [10, 100], [90, 100]) },
    Sort: {
      d: poly([50, 0], [100, 50], [50, 100], [0, 50]),
      more: way([0, 50], [100, 50])
    },
    Extract: { d: poly([50, 6], [98, 94], [2, 94]) },
    Merge: { d: poly([2, 6], [98, 6], [50, 94]) },
    'Stored data': {
      d: 'M16 10L100 10C88 30 88 70 100 90L16 90C-5 70 -5 30 16 10Z'
    },
    Delay: { d: `M0 10L50 10${bend(50, 50, 50, 40, -90, 90)}L0 90Z` },
    'Tape storage': {
      d: `M50 100${bend(50, 50, 50, 50, 90, 405)}L96 85L96 100Z`
    },
    'Magnetic disk': {
      d: `M0 18${bend(50, 18, 50, 16, 180, 360)}L100 82${bend(50, 82, 50, 16, 0, 180)}Z`,
      more: `M0 18${bend(50, 18, 50, 16, 180, 0)}`
    },
    'Direct storage': {
      d: `M18 8L82 8${bend(82, 50, 18, 42, -90, 90)}L18 92${bend(18, 50, 18, 42, 90, 270)}Z`,
      more: `M82 8${bend(82, 50, 18, 42, 270, 90)}`
    },
    Display: {
      d: 'M18 10L78 10C92 20 100 34 100 50C100 66 92 80 78 90L18 90L0 50Z'
    }
  };

  const ribbon = 'M0 8L26 8L26 26L74 26L74 8L100 8L86 38L100 68L74 68L74 92L26 92L26 68L0 68L14 38Z';
  const bow = 'M0 8L22 14L22 26C40 32 60 32 78 26L78 14L100 8L90 42L100 76L78 82L78 92C60 98 40 98 22 92L22 82L0 76L10 42Z';
  const scroll =
    'M24 0L92 0C97 0 100 3 100 8C100 13 97 16 92 16L84 16L84 92C84 97 80 100 76 100L8 100C3 100 0 97 0 92C0 87 3 84 8 84L16 84L16 8C16 3 19 0 24 0Z';
  const rolls = 'M84 16L24 16C29 16 32 13 32 8C32 3 29 0 24 0M8 84C13 84 16 87 16 92C16 97 13 100 8 100';
  const ribbonFolds = way([26, 26], [26, 68]) + way([74, 26], [74, 68]);
  const bowFolds = way([22, 26], [22, 82]) + way([78, 26], [78, 82]);
  const STARS = {
    'Burst with few points': {
      d: full([
        ...[
          [50, 22],
          [66, 0],
          [65, 26],
          [92, 12],
          [80, 34],
          [100, 40],
          [84, 52],
          [98, 72],
          [75, 66],
          [76, 92],
          [60, 70]
        ],
        ...[
          [48, 100],
          [42, 72],
          [22, 88],
          [28, 64],
          [0, 66],
          [22, 50],
          [4, 32],
          [28, 34],
          [22, 10],
          [42, 26]
        ]
      ])
    },
    'Burst with many points': {
      d: full(around(36, n => (n % 2 ? 31 + (n % 5) * 1.4 : 43 + (n % 7))))
    },
    'Star with 4 points': { d: star(4, 19) },
    'Star with 5 points': { d: star(5, 19.1) },
    'Star with 6 points': { d: star(6, 28.9) },
    'Star with 7 points': { d: star(7, 32) },
    'Star with 8 points': { d: star(8, 36) },
    'Star with 10 points': { d: star(10, 39) },
    'Star with 12 points': { d: star(12, 40) },
    'Star with 16 points': { d: star(16, 41) },
    'Star with 24 points': { d: star(24, 43) },
    'Star with 32 points': { d: star(32, 44) },
    'Ribbon down': { d: ribbon, more: ribbonFolds },
    'Ribbon up': { d: upsideDown(ribbon), more: upsideDown(ribbonFolds) },
    'Banner with a curve down': { d: bow, more: bowFolds },
    'Banner with a curve up': {
      d: upsideDown(bow),
      more: upsideDown(bowFolds)
    },
    'Tall scroll': { d: scroll, more: rolls },
    'Wide scroll': { d: quarter(scroll), more: quarter(rolls) },
    Wave: { d: 'M0 14C30 -14 66 42 100 14L100 86C66 114 30 58 0 86Z' },
    'Double wave': {
      d: 'M0 14C20 -2 34 30 50 14C66 -2 80 30 100 14L100 86C80 102 66 70 50 86C34 102 20 70 0 86Z'
    }
  };

  // A box, or only room for words, with a line that points at something.
  const STEPS = [
    [
      '',
      [
        [28, 20],
        [0, 100]
      ]
    ],
    [
      ', one bend',
      [
        [28, 20],
        [14, 20],
        [0, 100]
      ]
    ],
    [
      ', two bends',
      [
        [28, 20],
        [12, 20],
        [12, 70],
        [0, 100]
      ]
    ]
  ];
  const pointers = (name, border, bar) =>
    STEPS.map(([ending, points]) => {
      const line = way(...points) + (bar ? way([border ? 34 : 28, 0], [border ? 34 : 28, 62]) : '');
      return [name + ending, border ? { d: rect(28, 0, 72, 62), more: line } : { d: line, open: true }];
    });
  const CALLOUTS = {
    'Speech box': {
      d: poly([0, 0], [100, 0], [100, 76], [42, 76], [12, 100], [22, 76], [0, 76])
    },
    'Rounded speech box': {
      d: `M14 0L86 0${bend(86, 14, 14, 14, -90, 0)}L100 62${bend(86, 62, 14, 14, 0, 90)}L42 76L12 100L22 76L14 76${bend(14, 62, 14, 14, 90, 180)}L0 14${bend(14, 14, 14, 14, 180, 270)}Z`
    },
    'Speech bubble': {
      d: `M${at(spot(50, 41, 50, 41, 112))}${bend(50, 41, 50, 41, 112, -218)}L10 100Z`
    },
    'Thought bubble': {
      d: move(cloudFit, (x, y) => [x, y * 0.8]) + oval(20, 86, 6) + oval(9, 96, 4)
    },
    ...Object.fromEntries([
      ...pointers('Box with a line', true, false),
      ...pointers('Box with a line and bar', true, true),
      ...pointers('Line for a note', false, false),
      ...pointers('Line and bar for a note', false, true)
    ])
  };

  const GROUPS = {
    Lines: LINES,
    Rectangles: RECTANGLES,
    'Basic shapes': BASIC,
    Arrows: ARROWS,
    'Number signs': SIGNS,
    Flowchart: FLOW,
    'Stars and banners': STARS,
    Callouts: CALLOUTS
  };
  const all = new Map(
    Object.entries(GROUPS).flatMap(([group, shapes]) => Object.entries(shapes).map(([name, shape]) => [name, Object.freeze({ name, group, ...shape })]))
  );

  const SAFE = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  const safe = words => String(words).replace(/[&<>"']/g, sign => SAFE[sign]);
  // The path of a shape for a real size. The line stays inside the picture.
  function pathsOf(name, width, height, line = 0) {
    const shape = all.get(name) || all.get('Rectangle');
    const fit = d => move(d, (x, y) => [line / 2 + (x / 100) * (width - line), line / 2 + (y / 100) * (height - line)]);
    return {
      d: fit(shape.d),
      more: shape.more ? fit(shape.more) : '',
      open: Boolean(shape.open)
    };
  }
  function inside(name, { width, height, fill = '#dfe7fb', line = '#2f5fd0', weight = 2 }) {
    const { d, more, open } = pathsOf(name, width, height, weight);
    const look = `stroke="${safe(line)}" stroke-width="${weight}" stroke-linejoin="round" stroke-linecap="round"`;
    return `<path d="${d}" fill="${open ? 'none' : safe(fill)}" fill-rule="evenodd" ${look}/>${more ? `<path d="${more}" fill="none" ${look}/>` : ''}`;
  }
  const draw = (name, size) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">${inside(name, size)}</svg>`;

  return Object.freeze({
    GROUPS: Object.freeze(Object.keys(GROUPS)),
    names: group => [...all.values()].filter(shape => !group || shape.group === group).map(shape => shape.name),
    has: name => all.has(name),
    get: name => all.get(name),
    pathsOf,
    inside,
    draw
  });
});
