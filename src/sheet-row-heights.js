// How tall each row is drawn, as Excel does it: a row grows to fit the largest words in it,
// and a height set by hand in an Excel file is kept. Heights are kept in points, as Excel keeps them.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./sheet-rich-text.js') : root.BrightdeskSheetRichText);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetRowHeights = api;
})(typeof window === 'undefined' ? globalThis : window, richText => {
  'use strict';

  const MAX_ROWS = 1_048_576;
  // Excel's tallest row.
  const MOST_POINTS = 409;
  const MOST_ROWS_KEPT = 100_000;
  const DEFAULT_SIZE = 11;
  // A row's height on screen when nothing in it is larger than usual, with its line.
  const DEFAULT_PX = 22;
  const ADDRESS = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
  const ROW = /^(?:0|[1-9]\d{0,6})$/;

  const pxOfPoints = points => Math.round((points * 4) / 3);
  // Words of this size in points, at a line height of 1.2, with room above and below.
  const fitPx = size => Math.ceil(((size * 4) / 3) * 1.2 + 4);

  // Heights set by hand, by row from 0, in points. Anything else is left out.
  function clean(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value)
        .filter(([row, points]) => ROW.test(row) && Number(row) < MAX_ROWS && Number.isFinite(points) && points > 0 && points <= MOST_POINTS)
        .slice(0, MOST_ROWS_KEPT)
        .map(([row, points]) => [row, Math.round(points * 100) / 100])
    );
  }

  const spotOf = address => {
    const found = ADDRESS.exec(address);
    if (!found) return null;
    let col = 0;
    for (const letter of found[1]) col = col * 26 + letter.charCodeAt(0) - 64;
    return { row: Number(found[2]) - 1, col: col - 1 };
  };

  // The largest font size in each row that holds words larger than usual. Only cells with something in them count,
  // and only cells with their own size or with runs are looked at, so a large sheet stays quick.
  function largestSizes({ cells, styles, runs }) {
    const sizes = new Map();
    const wordsAt = spot => String(cells?.[spot.row]?.[spot.col] ?? '');
    const note = (row, size) => {
      if (size > (sizes.get(row) ?? DEFAULT_SIZE)) sizes.set(row, size);
    };
    for (const [address, style] of Object.entries(styles || {})) {
      const spot = spotOf(address);
      if (spot && typeof style?.fontSize === 'number' && wordsAt(spot) !== '') note(spot.row, style.fontSize);
    }
    for (const [address, list] of Object.entries(runs || {})) {
      const spot = spotOf(address);
      if (!spot) continue;
      const own = styles?.[address]?.fontSize ?? DEFAULT_SIZE;
      for (const run of richText.fit(list, wordsAt(spot)) || []) note(spot.row, run.fontSize ?? own);
    }
    return sizes;
  }

  // The height of each row that is not the usual height, in pixels on screen.
  // A height set by hand wins; other rows grow to fit their largest words and never shrink below the usual height.
  function rowHeights({ cells, styles, runs, heights }) {
    const drawn = new Map();
    for (const [row, size] of largestSizes({ cells, styles, runs })) {
      const px = fitPx(size);
      if (px > DEFAULT_PX) drawn.set(row, px);
    }
    for (const [row, points] of Object.entries(clean(heights))) drawn.set(Number(row), pxOfPoints(points));
    return drawn;
  }

  // Heights move with rows put in or taken out, like everything else on the sheet.
  function move(heights, { change, at, count }) {
    const moved = {};
    for (const [row, points] of Object.entries(clean(heights))) {
      const index = Number(row);
      if (change === 'delete' && index >= at && index < at + count) continue;
      const next = change === 'insert' ? (index >= at ? index + count : index) : index >= at + count ? index - count : index;
      if (next < MAX_ROWS) moved[next] = points;
    }
    return moved;
  }

  return Object.freeze({ DEFAULT_PX, DEFAULT_SIZE, MOST_POINTS, clean, fitPx, pxOfPoints, largestSizes, rowHeights, move });
});
