// Words above and below every printed page. Each side has three places: left, middle and right.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetPaper = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const PLACES = ['left', 'center', 'right'];
  // What can be filled in, with the sign Excel uses for it.
  const FILLED = [
    ['[Page]', 'P', 'Page number'],
    ['[Pages]', 'N', 'Number of pages'],
    ['[Date]', 'D', 'Date'],
    ['[Time]', 'T', 'Time'],
    ['[File]', 'F', 'Name of the workbook'],
    ['[Sheet]', 'A', 'Name of the sheet']
  ];
  const PIECES = /\[(?:Pages?|Date|Time|File|Sheet)\]/g;
  const isEmpty = marks => ![...(marks?.header || []), ...(marks?.footer || [])].some(words => words.trim());

  // A text in quotes for a style sheet. "<" is written as a number, so the text can never end a style element.
  const quoted = words => `"${words.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\3c ').replace(/\r?\n/g, '\\a ')}"`;
  function content(words, facts) {
    const known = {
      '[Date]': facts.date,
      '[Time]': facts.time,
      '[File]': facts.file,
      '[Sheet]': facts.sheet
    };
    const parts = [];
    let text = '';
    const flush = () => {
      if (text) parts.push(quoted(text));
      text = '';
    };
    let last = 0;
    for (const { 0: piece, index } of words.matchAll(PIECES)) {
      text += words.slice(last, index);
      last = index + piece.length;
      if (piece in known) text += known[piece];
      else {
        flush();
        parts.push(`counter(${piece === '[Page]' ? 'page' : 'pages'})`);
      }
    }
    text += words.slice(last);
    flush();
    return parts.join(' ');
  }
  function toCss(marks, facts) {
    if (isEmpty(marks)) return '';
    const boxes = [
      ['top', marks.header],
      ['bottom', marks.footer]
    ].flatMap(([side, list]) =>
      list.flatMap((words, at) =>
        words.trim() ? [`@${side}-${PLACES[at]}{content:${content(words, facts)};font:12px Inter,system-ui,sans-serif;color:#1f1f24;white-space:pre-wrap}`] : []
      )
    );
    return `@page{${boxes.join('')}}`;
  }

  function toExcel(list) {
    return list
      .map((words, at) => {
        if (!words.trim()) return '';
        const signs = words.replace(/&/g, '&&').replace(PIECES, piece => `&${FILLED.find(([name]) => name === piece)[1]}`);
        return `&${'LCR'[at]}${signs}`;
      })
      .join('');
  }
  // Excel can also set fonts and colours for parts of the words. Those are left out.
  function fromExcel(signs) {
    const list = ['', '', ''];
    let at = 1;
    for (const [piece, sign] of String(signs || '').matchAll(/&("[^"]*"|K[0-9A-F]{6}|K\d{2}[+-]?\d{3}|\d+|[^])|[^&]+/g)) {
      if (sign === undefined) list[at] += piece;
      else if ('LCR'.includes(sign)) at = 'LCR'.indexOf(sign);
      else if (sign === '&') list[at] += '&';
      else list[at] += FILLED.find(([, letter]) => letter === sign)?.[0] || '';
    }
    return list.map(words => words.slice(0, 255));
  }

  // Is a chart, picture or shape on the cells of the print area? The sheet has a bar of letters and a bar of numbers.
  const [LETTERS, NUMBERS, ROW] = [22, 40, 22];
  function isOnArea({ x, y, width, height }, area, { widthOf, heightOf = () => ROW, isShownRow = () => true, isShownColumn = () => true }) {
    const sum = (from, to, isShown, sizeOf) => {
      let total = 0;
      for (let line = from; line < to; line += 1) if (isShown(line)) total += sizeOf(line);
      return total;
    };
    const left = NUMBERS + sum(0, area.left, isShownColumn, widthOf);
    const top = LETTERS + sum(0, area.top, isShownRow, heightOf);
    const right = left + sum(area.left, area.right + 1, isShownColumn, widthOf);
    const bottom = top + sum(area.top, area.bottom + 1, isShownRow, heightOf);
    return x < right && x + width > left && y < bottom && y + height > top;
  }

  return Object.freeze({ isOnArea, FILLED, isEmpty, toCss, toExcel, fromExcel });
});
