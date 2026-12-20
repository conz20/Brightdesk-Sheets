// Finds the cells a formula uses, and the cells that use a cell.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences,
    inNode ? require('./sheet-names.js') : root.BrightdeskSheetNames
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetTrace = api;
})(typeof window === 'undefined' ? globalThis : window, (references, names) => {
  'use strict';

  const LAST_ROW = 1_048_575;
  const LAST_COLUMN = 16_383;
  const WORDS = /"(?:[^"]|"")*"|'(?:[^']|'')*'!?|[A-Za-z_][A-Za-z0-9_.]*/g;
  const same = (a, b) => String(a).toLocaleLowerCase() === String(b).toLocaleLowerCase();

  // Names are put in as the cells they stand for, so everything stays in the order it was written.
  function withoutNames(formula, library) {
    if (!library?.namedRanges?.length) return formula;
    return formula.replace(WORDS, (word, at) => {
      if (/^["']/.test(word) || /^\s*[(![]/.test(formula.slice(at + word.length)) || /[!$.\w]/.test(formula[at - 1] || '')) return word;
      return names.find(library, word)?.reference || word;
    });
  }
  function used(value, ownSheet, library) {
    const found = [];
    if (
      !String(value ?? '')
        .trimStart()
        .startsWith('=')
    )
      return found;
    references.mapReferences(withoutNames(String(value).trimStart(), library), ({ sheet = ownSheet, start, end, whole }) => {
      const last = end || start;
      const range = {
        top: whole === 'column' ? 0 : Math.min(start.row, last.row),
        left: whole === 'row' ? 0 : Math.min(start.col, last.col),
        bottom: whole === 'column' ? LAST_ROW : Math.max(start.row, last.row),
        right: whole === 'row' ? LAST_COLUMN : Math.max(start.col, last.col)
      };
      if (!found.some(other => same(other.sheet, sheet) && JSON.stringify(other.range) === JSON.stringify(range))) found.push({ sheet, range });
      return null;
    });
    return found;
  }
  function usedBy(worksheets, sheetId, row, col, library) {
    const target = worksheets.find(sheet => sheet.id === sheetId);
    return worksheets.flatMap(sheet =>
      sheet.cells.flatMap((line, lineRow) =>
        line.flatMap((value, lineCol) => {
          if (typeof value !== 'string' || !value.includes('=')) return [];
          const uses = used(value, sheet.name, library).some(
            ({ sheet: name, range }) => same(name, target.name) && row >= range.top && row <= range.bottom && col >= range.left && col <= range.right
          );
          return uses ? [{ sheet: sheet.name, row: lineRow, col: lineCol }] : [];
        })
      )
    );
  }

  return Object.freeze({ used, usedBy });
});
