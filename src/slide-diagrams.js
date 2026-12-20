// Ready-made diagrams that draw themselves from a short list of words. A tab puts a line under the one above it.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSlideDiagrams = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MOST_LINES = 60;
  const MOST_LETTERS = 6000;
  const MANY = ['#B24A00', '#2B52C0', '#1E7B4F', '#8A3FA0', '#B3261E', '#0F6B78', '#8A5A00', '#4A4F5C'];

  /* ---------- words ---------- */
  // Answers with a tree. Lines that jump too far in are put right under the line above.
  function readLines(text) {
    const top = { under: [], level: -1 };
    const open = [top];
    String(text)
      .split('\n')
      .forEach((line, index) => {
        const words = line.trim();
        if (!words) return;
        const level = Math.min(/^\t*/.exec(line)[0].length, open.length - 1);
        const item = { words, index, level, under: [] };
        open.length = level + 1;
        open.at(-1).under.push(item);
        open.push(item);
      });
    return top.under;
  }
  const withUnder = (item, deep = 0) => [`${deep ? `${'   '.repeat(deep - 1)}• ` : ''}${item.words}`, ...item.under.flatMap(one => withUnder(one, deep + 1))];
  const linesOf = item => [item.index, ...item.under.flatMap(linesOf)];

  // The largest text that fits. A letter is a little over half as wide as it is high.
  function sizeFor(text, width, height, most = 26) {
    for (let size = most; size > 8; size -= 1) {
      const pixels = (size * 4) / 3;
      const perLine = Math.max(1, Math.floor((width - 18) / (pixels * 0.56)));
      const longest = Math.max(...text.split(/\s+/).map(word => word.length));
      const rows = text.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / perLine)), 0);
      if (longest <= perLine && rows * pixels * 1.22 + 8 <= height) return size;
    }
    return 8;
  }
  const mix = (colour, white) =>
    `#${[1, 3, 5]
      .map(at =>
        Math.round(parseInt(colour.slice(at, at + 2), 16) * (1 - white) + 255 * white)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`.toUpperCase();

  /* ---------- drawing ---------- */
  // Every layout gets the boxes, the size and a way to choose colours, and answers with parts.
  // A part is a ready-made shape, or a shape of its own with points from 0 to 1.
  const box = (item, place, more = {}) => ({
    corner: 12,
    ...place,
    text: withUnder(item).join('\n'),
    lines: linesOf(item),
    ...more
  });
  const spread = (count, whole, gap) => {
    const size = (whole - gap * (count - 1)) / count;
    return Array.from({ length: count }, (_, index) => ({
      at: index * (size + gap),
      size
    }));
  };
  const around = (cx, cy, rx, ry, turn) => [cx + rx * Math.cos((turn * Math.PI) / 180), cy + ry * Math.sin((turn * Math.PI) / 180)];

  function rows(items, width, height, colour, { wide = 260 } = {}) {
    const columns = Math.max(
      1,
      Math.min(items.length, Math.round(Math.sqrt((items.length * width) / Math.max(1, height) / 1.5)) || 1, Math.floor(width / Math.min(wide, width / 2)) || 1)
    );
    const lines = Math.ceil(items.length / columns);
    const across = spread(columns, width, 16);
    const down = spread(lines, height, 16);
    return items.map((item, index) => {
      const row = Math.floor(index / columns);
      const inRow = row === lines - 1 ? items.length - row * columns : columns;
      const shift = ((columns - inRow) * (across[0].size + 16)) / 2;
      const x = across[index % columns];
      return box(
        item,
        {
          x: x.at + shift,
          y: down[row].at,
          width: x.size,
          height: down[row].size
        },
        { form: 'Rectangle', fill: colour(index) }
      );
    });
  }

  function tree(items, width, height, colour) {
    const depthOf = list => (list.length ? 1 + Math.max(...list.map(item => depthOf(item.under))) : 0);
    const leavesOf = item => (item.under.length ? item.under.reduce((total, one) => total + leavesOf(one), 0) : 1);
    const levels = spread(depthOf(items), height, Math.min(60, height / (depthOf(items) * 2.5)));
    const leaves = items.reduce((total, item) => total + leavesOf(item), 0);
    const step = width / leaves;
    const gap = Math.min(18, step * 0.14);
    const parts = [];
    const lines = [];
    const line = (x1, y1, x2, y2) =>
      lines.push({
        form: 'Rectangle',
        x: Math.min(x1, x2) - 1.5,
        y: Math.min(y1, y2) - 1.5,
        width: Math.abs(x2 - x1) + 3,
        height: Math.abs(y2 - y1) + 3,
        fill: '#7A7A86',
        text: '',
        lines: []
      });
    const put = (item, from, deep, index) => {
      const { at, size } = levels[deep];
      const mine = leavesOf(item) * step;
      const own = Math.min(mine - gap, Math.max(150, step * 1.6 - gap));
      const middle = from + mine / 2;
      parts.push({
        corner: 12,
        x: middle - own / 2,
        y: at,
        width: own,
        height: size,
        fill: colour(deep ? index : 0, deep),
        text: item.words,
        lines: [item.index]
      });
      if (!item.under.length) return middle;
      const below = levels[deep + 1].at;
      const half = (at + size + below) / 2;
      line(middle, at + size, middle, half);
      let next = from;
      const middles = item.under.map((one, place) => {
        const spot = put(one, next, deep + 1, deep ? index : place);
        next += leavesOf(one) * step;
        line(spot, half, spot, below);
        return spot;
      });
      if (middles.length > 1) line(middles[0], half, middles.at(-1), half);
      return middle;
    };
    let from = 0;
    items.forEach((item, index) => {
      put(item, from, 0, index);
      from += leavesOf(item) * step;
    });
    return [...lines, ...parts];
  }

  const KINDS = {
    process: {
      name: 'Process',
      start: ['First step', 'Second step', 'Third step'],
      draw(items, width, height, colour) {
        const arrow = Math.min(56, width / (items.length * 5));
        const places = spread(items.length, width, arrow + 12);
        const high = Math.min(height, Math.max(90, places[0].size * 0.9));
        const y = (height - high) / 2;
        return items.flatMap((item, index) => {
          const { at, size } = places[index];
          const next = index < items.length - 1;
          return [
            box(item, { x: at, y, width: size, height: high }, { fill: colour(index) }),
            ...(next
              ? [
                  {
                    form: 'Right arrow',
                    x: at + size + 6,
                    y: (height - arrow) / 2,
                    width: arrow,
                    height: arrow,
                    fill: mix(colour(index), 0.45),
                    text: '',
                    lines: []
                  }
                ]
              : [])
          ];
        });
      }
    },
    chevrons: {
      name: 'Chevron steps',
      start: ['Plan', 'Build', 'Check', 'Share'],
      draw(items, width, height, colour) {
        const size = width / (items.length - (items.length - 1) * 0.1 || 1);
        const high = Math.min(height, Math.max(80, size * 0.55));
        const point = Math.min(0.2, (high * 0.35) / size);
        return items.map((item, index) =>
          box(
            item,
            {
              x: index * size * 0.9,
              y: (height - high) / 2,
              width: size,
              height: high
            },
            {
              points: [[0, 0], [1 - point, 0], [1, 0.5], [1 - point, 1], [0, 1], ...(index ? [[point, 0.5]] : [])],
              inset: size * point,
              fill: colour(index)
            }
          )
        );
      }
    },
    timeline: {
      name: 'Timeline',
      start: ['January\n\tStart', 'March\n\tFirst test', 'June\n\tOpening'],
      draw(items, width, height, colour) {
        const places = spread(items.length, width, 14);
        const middle = height / 2;
        return [
          {
            points: [
              [0, 0.3],
              [1 - 28 / width, 0.3],
              [1 - 28 / width, 0],
              [1, 0.5],
              [1 - 28 / width, 1],
              [1 - 28 / width, 0.7],
              [0, 0.7]
            ],
            x: 0,
            y: middle - 16,
            width,
            height: 32,
            fill: '#C9C9D1',
            text: '',
            lines: []
          },
          ...items.flatMap((item, index) => {
            const { at, size } = places[index];
            const isUp = index % 2 === 0;
            return [
              box(
                item,
                {
                  x: at,
                  y: isUp ? 0 : middle + 30,
                  width: size,
                  height: middle - 30
                },
                { fill: colour(index) }
              ),
              {
                form: 'Oval',
                x: at + size / 2 - 11,
                y: middle - 11,
                width: 22,
                height: 22,
                fill: colour(index),
                stroke: '#FFFFFF',
                strokeWidth: 3,
                text: '',
                lines: []
              }
            ];
          })
        ];
      }
    },
    blocks: {
      name: 'Block list',
      start: ['One', 'Two', 'Three', 'Four', 'Five'],
      draw: rows
    },
    bullets: {
      name: 'Headings with details',
      start: ['First heading\n\tA detail\n\tAnother detail', 'Second heading\n\tA detail'],
      draw(items, width, height, colour) {
        return spread(items.length, height, 12).flatMap(({ at, size }, index) => {
          const item = items[index];
          const head = width * 0.32;
          const details = item.under.flatMap(one => withUnder(one, 1)).join('\n');
          return [
            {
              form: 'Rectangle',
              x: 0,
              y: at,
              width: head,
              height: size,
              fill: colour(index),
              text: item.words,
              lines: [item.index]
            },
            {
              form: 'Rectangle',
              x: head,
              y: at,
              width: width - head,
              height: size,
              fill: mix(colour(index), 0.86),
              text: details,
              lines: item.under.flatMap(linesOf),
              align: 'left'
            }
          ];
        });
      }
    },
    cycle: {
      name: 'Cycle',
      start: ['Plan', 'Do', 'Check', 'Improve'],
      draw(items, width, height, colour) {
        const count = items.length;
        const wide = Math.min(width * 0.32, (width * 2.1) / Math.max(3, count));
        const high = Math.min(height * 0.28, wide * 0.6, (height * 1.5) / Math.max(3, count));
        const [cx, cy, rx, ry] = [width / 2, height / 2, (width - wide) / 2, (height - high) / 2];
        const step = 360 / count;
        const arrow = Math.min(38, high * 0.5);
        return items.flatMap((item, index) => {
          const turn = index * step - 90;
          const [x, y] = around(cx, cy, rx, ry, turn);
          const [ax, ay] = around(cx, cy, rx, ry, turn + step / 2);
          const [bx, by] = around(cx, cy, rx, ry, turn + step / 2 + 1);
          const rotation = Math.round((Math.atan2(by - ay, bx - ax) * 180) / Math.PI);
          return [
            box(item, { x: x - wide / 2, y: y - high / 2, width: wide, height: high }, { fill: colour(index) }),
            ...(count > 1
              ? [
                  {
                    form: 'Right arrow',
                    x: ax - arrow / 2,
                    y: ay - arrow / 2,
                    width: arrow,
                    height: arrow,
                    rotation,
                    fill: mix(colour(index), 0.45),
                    text: '',
                    lines: []
                  }
                ]
              : [])
          ];
        });
      }
    },
    hierarchy: {
      name: 'Organisation chart',
      start: ['Manager\n\tGarden\n\t\tPlanting\n\t\tWatering\n\tShop\n\t\tTill'],
      draw: tree
    },
    pyramid: {
      name: 'Pyramid',
      start: ['Top', 'Middle', 'Bottom'],
      draw(items, width, height, colour) {
        const count = items.length;
        return items.map((item, index) => {
          const [top, low] = [index / count, (index + 1) / count];
          const own = width * low;
          const cut = (1 - top / low) / 2;
          const high = height / count;
          return box(
            item,
            {
              x: (width - own) / 2,
              y: index * high + 2,
              width: own,
              height: high - 4
            },
            {
              points: index
                ? [
                    [cut, 0],
                    [1 - cut, 0],
                    [1, 1],
                    [0, 1]
                  ]
                : [
                    [0.5, 0],
                    [1, 1],
                    [0, 1]
                  ],
              inset: own * cut * (index ? 0.55 : 0.5),
              isLow: index === 0,
              fill: colour(index)
            }
          );
        });
      }
    },
    funnel: {
      name: 'Funnel',
      start: ['Visitors', 'Questions', 'Orders'],
      draw(items, width, height, colour) {
        const count = items.length;
        return items.map((item, index) => {
          const share = at => 1 - (at / count) * 0.68;
          const own = width * share(index);
          const cut = (1 - share(index + 1) / share(index)) / 2;
          const high = height / count;
          return box(
            item,
            {
              x: (width - own) / 2,
              y: index * high + 2,
              width: own,
              height: high - 4
            },
            {
              points: [
                [0, 0],
                [1, 0],
                [1 - cut, 1],
                [cut, 1]
              ],
              inset: own * cut,
              fill: colour(index)
            }
          );
        });
      }
    },
    circles: {
      name: 'Overlapping circles',
      start: ['Good', 'Quick', 'Cheap'],
      draw(items, width, height, colour) {
        const count = items.length;
        const size =
          count === 1 ? Math.min(width, height) : Math.min(height * (count === 2 ? 0.9 : count === 3 ? 0.56 : 0.5), width * (count === 2 ? 0.58 : 0.5));
        const far = count === 1 ? 0 : count === 2 ? size * 0.36 : Math.min((height - size) / (count === 3 ? 1.5 : 2), (width - size) / 2);
        return items.map((item, index) => {
          const turn = count === 2 ? index * 180 + 180 : (index * 360) / count - 90;
          const [x, y] = around(width / 2, height / 2 + (count === 3 ? far * 0.25 : 0), far, far, turn);
          return box(
            item,
            { x: x - size / 2, y: y - size / 2, width: size, height: size },
            {
              form: 'Oval',
              inset: size * 0.2,
              fill: colour(index),
              seeThrough: 0.72
            }
          );
        });
      }
    },
    matrix: {
      name: 'Four fields',
      start: ['Strong points', 'Weak points', 'Chances', 'Dangers'],
      most: 4,
      draw: (items, width, height, colour) =>
        items.map((item, index) => {
          const [wide, high] = [(width - 12) / 2, (height - 12) / 2];
          return box(
            item,
            {
              x: (index % 2) * (wide + 12),
              y: Math.floor(index / 2) * (high + 12),
              width: wide,
              height: high
            },
            { fill: colour(index) }
          );
        })
    }
  };
  const NAMES = Object.freeze(Object.entries(KINDS).map(([id, { name }]) => [id, name]));
  const has = kind => Object.hasOwn(KINDS, kind);

  function check(text) {
    if (typeof text !== 'string' || text.length > MOST_LETTERS || text.split('\n').length > MOST_LINES) return false;
    return readLines(text).length > 0;
  }

  // The parts of a diagram, each with its place, colours, words and the numbers of the lines they come from.
  function partsOf({ kind, text, accent, colours, width, height }) {
    const { draw, most = Infinity } = KINDS[kind];
    const all = readLines(text);
    // A layout with few places puts the rest into the last one.
    const items =
      all.length > most
        ? [
            ...all.slice(0, most - 1),
            {
              ...all[most - 1],
              under: [...all[most - 1].under, ...all.slice(most)]
            }
          ]
        : all;
    const colour = (index, deep = 0) => (colours === 'many' ? MANY[index % MANY.length] : mix(accent, deep ? Math.min(0.55, deep * 0.22) : 0));
    const round = value => Math.round(value * 10) / 10;
    const parts = draw(items, width, height, colour).map(part => ({
      rotation: 0,
      stroke: null,
      strokeWidth: 0,
      align: 'center',
      inset: 0,
      ...part,
      ...Object.fromEntries(['x', 'y', 'width', 'height'].map(name => [name, round(part[name])]))
    }));
    // Boxes of one diagram share one size of text, as far as it stays easy to read.
    const sizes = parts.filter(part => part.text).map(part => sizeFor(part.text, part.width - part.inset * 2, part.height * (part.isLow ? 0.6 : 1)));
    const usual = Math.max(10, Math.min(...sizes));
    let next = 0;
    return parts.map(part => (part.text ? { ...part, size: Math.min(sizes[next++], Math.max(usual, 10)) } : part));
  }

  // The outline of a part that is not a ready-made shape, from 0 to 100 each way.
  function wayOf({ form, points, corner, width, height }) {
    if (points) return `M${points.map(([x, y]) => `${x * 100} ${y * 100}`).join('L')}Z`;
    if (form || !corner) return null;
    const own = Math.min(corner, width / 2, height / 2);
    const [x, y] = [(own / width) * 100, (own / height) * 100];
    const [bx, by] = [x * 0.45, y * 0.45];
    return `M${x} 0L${100 - x} 0C${100 - bx} 0 100 ${by} 100 ${y}L100 ${100 - y}C100 ${100 - by} ${100 - bx} 100 ${100 - x} 100L${x} 100C${bx} 100 0 ${100 - by} 0 ${100 - y}L0 ${y}C0 ${by} ${bx} 0 ${x} 0Z`;
  }

  // Words that were changed in another program are put back into the list. Answers null when they no longer belong together.
  function takeWords(diagram, words) {
    const parts = partsOf(diagram).filter(part => part.text);
    if (parts.length !== words.length) return null;
    const lines = diagram.text.split('\n');
    for (const [index, part] of parts.entries()) {
      const given = words[index].split('\n');
      if (given.length !== part.lines.length) return null;
      part.lines.forEach((line, at) => {
        const plain = given[at].replace(/^\s*•\s*/, '').trim();
        lines[line] = `${/^\t*/.exec(lines[line])[0]}${plain || ' '}`;
      });
    }
    const text = lines.join('\n');
    return check(text) ? text : null;
  }

  return Object.freeze({
    NAMES,
    MANY,
    has,
    check,
    readLines,
    partsOf,
    wayOf,
    takeWords,
    startOf: kind => KINDS[kind].start.join('\n')
  });
});
