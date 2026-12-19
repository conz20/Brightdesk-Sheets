// Finds the cells a formula points to, so filling, inserting and deleting can move them.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetReferences = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const GONE = '#REF!';
  // Words in quotes and table names come first so nothing inside them is taken for a cell.
  const PIECES =
    /"(?:[^"]|"")*"|[A-Z_][A-Z0-9_.]*\[(?:[^[\]]|\[[^[\]]*\])*\]|(?<![A-Z0-9_.$])((?:'(?:[^']|'')+'|[A-Z_][A-Z0-9_.]*)!)?(?:(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)(?::(\$?)([A-Z]{1,3})(\$?)([1-9]\d*))?(?![A-Z0-9_(.])|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![A-Z0-9_(.])|(\$?)([1-9]\d*):(\$?)([1-9]\d*)(?![A-Z0-9_.]))/gi;

  const toIndex = letters => [...letters.toUpperCase()].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  function toLetters(index) {
    let letters = '';
    for (let left = index + 1; left > 0; left = Math.floor((left - 1) / 26)) letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters;
    return letters;
  }

  // `use` is given each place and answers with its new place, GONE, or nothing to leave it as it is.
  function mapReferences(value, use) {
    const formula = String(value ?? '');
    if (!formula.startsWith('=')) return formula;
    return formula.replace(PIECES, (match, prefix = '', ...found) => {
      const [fixA, colA, fixRowA, rowA, fixB, colB, fixRowB, rowB, fixC, firstCol, fixD, lastCol, fixE, firstRow, fixF, lastRow] = found;
      const name = prefix.slice(0, -1);
      const sheet = !prefix ? undefined : name.startsWith("'") ? name.slice(1, -1).replace(/''/g, "'") : name;
      const point = (fixedCol, col, fixedRow, row) => ({
        row: row ? Number(row) - 1 : 0,
        col: col ? toIndex(col) : 0,
        fixedCol: Boolean(fixedCol),
        fixedRow: Boolean(fixedRow)
      });
      let place;
      if (colA)
        place = {
          sheet,
          whole: null,
          start: point(fixA, colA, fixRowA, rowA),
          end: colB ? point(fixB, colB, fixRowB, rowB) : null
        };
      else if (firstCol)
        place = {
          sheet,
          whole: 'column',
          start: point(fixC, firstCol),
          end: point(fixD, lastCol)
        };
      else if (firstRow)
        place = {
          sheet,
          whole: 'row',
          start: point('', '', fixE, firstRow),
          end: point('', '', fixF, lastRow)
        };
      else return match;
      const moved = use(place);
      if (!moved) return match;
      if (moved === GONE) return GONE;
      const write = spot => {
        const col = (spot.fixedCol ? '$' : '') + toLetters(spot.col);
        const row = (spot.fixedRow ? '$' : '') + (spot.row + 1);
        return place.whole === 'column' ? col : place.whole === 'row' ? row : col + row;
      };
      return prefix + write(moved.start) + (moved.end ? `:${write(moved.end)}` : '');
    });
  }

  // Goes from A1 to $A$1, A$1, $A1 and back, for the reference beside the typing place.
  function turnFixed(text, caret) {
    if (!String(text).startsWith('=')) return null;
    let answer = null;
    for (const found of text.matchAll(PIECES)) {
      if (!found[3] || caret < found.index || caret > found.index + found[0].length) continue;
      const next = {
        $$: ['', '$'],
        $: found[2] ? ['', ''] : ['$', ''],
        '': ['$', '$']
      }[found[2] + found[4]];
      const write = (col, row) => next[0] + col + next[1] + row;
      const fresh = (found[1] || '') + write(found[3], found[5]) + (found[7] ? `:${write(found[7], found[9])}` : '');
      answer = {
        text: text.slice(0, found.index) + fresh + text.slice(found.index + found[0].length),
        caret: found.index + fresh.length
      };
      break;
    }
    return answer;
  }

  return Object.freeze({ GONE, mapReferences, turnFixed, toIndex, toLetters });
});
