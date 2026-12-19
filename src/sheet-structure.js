// Inserts and deletes whole rows and columns. Formulas, styles, filters and tables follow their cells.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetStructure = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MAX_CELLS = 250_000;
  const GONE = '#REF!';
  // Words in quotes come first so nothing inside them is taken for a cell.
  const PIECES =
    /"(?:[^"]|"")*"|(?<![A-Z0-9_.])(?:(?:'((?:[^']|'')+)'|([A-Z_][A-Z0-9_.]*))!)?([A-Z]{1,3})([1-9]\d*)(?::([A-Z]{1,3})([1-9]\d*))?(?![A-Z0-9_(])/gi;

  const toIndex = letters => [...letters.toUpperCase()].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  function toLetters(index) {
    let left = index + 1;
    let letters = '';
    while (left > 0) {
      letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters;
      left = Math.floor((left - 1) / 26);
    }
    return letters;
  }
  const address = (row, col) => toLetters(col) + (row + 1);
  const widest = cells => cells.reduce((most, row) => Math.max(most, row.length), 0);

  function eachReference(value, use) {
    const formula = String(value ?? '');
    if (!formula.startsWith('=')) return formula;
    return formula.replace(PIECES, (match, quoted, plain, column, row, lastColumn, lastRow) => {
      if (!column) return match;
      const prefix = quoted === undefined ? (plain ? `${plain}!` : '') : `'${quoted}'!`;
      const start = { row: Number(row) - 1, col: toIndex(column) };
      const end = lastColumn ? { row: Number(lastRow) - 1, col: toIndex(lastColumn) } : null;
      const moved = use({
        sheet: quoted === undefined ? plain : quoted.replace(/''/g, "'"),
        start,
        end
      });
      if (!moved) return match;
      if (moved === GONE) return GONE;
      return prefix + address(moved.start.row, moved.start.col) + (moved.end ? `:${address(moved.end.row, moved.end.col)}` : '');
    });
  }

  const shiftDown = value =>
    eachReference(value, ({ start, end }) => ({
      start: { ...start, row: start.row + 1 },
      end: end && { ...end, row: end.row + 1 }
    }));

  function changeLines(workbook, { change, kind, at, count }) {
    if (!['insert', 'delete'].includes(change) || !['row', 'column'].includes(kind)) throw new TypeError('Choose rows or columns to insert or delete.');
    if (!Number.isInteger(at) || at < 0 || !Number.isInteger(count) || count < 1) throw new RangeError('Choose at least one row or column.');
    const part = kind === 'row' ? 'row' : 'col';
    const inserting = change === 'insert';
    const isDeleted = index => !inserting && index >= at && index < at + count;
    const moved = index => (inserting ? (index >= at ? index + count : index) : index >= at + count ? index - count : index);
    const active = workbook.worksheets.find(sheet => sheet.id === workbook.activeWorksheetId);

    function moveReference({ start, end }) {
      if (!end) return isDeleted(start[part]) ? GONE : { start: { ...start, [part]: moved(start[part]) } };
      const from = isDeleted(start[part]) ? at : moved(start[part]);
      const to = isDeleted(end[part]) ? at - 1 : moved(end[part]);
      return to < from ? GONE : { start: { ...start, [part]: from }, end: { ...end, [part]: to } };
    }

    function moveCells(source) {
      const cells = source.map(row => row.slice());
      if (kind === 'row') {
        if (!inserting) cells.splice(at, count);
        else if (at < cells.length) {
          if ((cells.length + count) * Math.max(1, widest(cells)) > MAX_CELLS) throw new RangeError('A workbook can hold 250,000 cells. Choose fewer rows.');
          const width = widest(cells);
          cells.splice(at, 0, ...Array.from({ length: count }, () => Array(width).fill('')));
        }
        return cells.length ? cells : [['']];
      }
      if (inserting && cells.length * (widest(cells) + count) > MAX_CELLS) throw new RangeError('A workbook can hold 250,000 cells. Choose fewer columns.');
      for (const row of cells) {
        if (!inserting) row.splice(at, count);
        else if (at < row.length) row.splice(at, 0, ...Array(count).fill(''));
      }
      return cells;
    }

    function moveTable(table) {
      const { range } = table;
      const [first, last] = kind === 'row' ? ['top', 'bottom'] : ['left', 'right'];
      const end = at + count - 1;
      if (inserting) {
        if (at > range[last]) return table;
        if (at <= range[first])
          return {
            ...table,
            range: {
              ...range,
              [first]: range[first] + count,
              [last]: range[last] + count
            }
          };
        if (kind === 'column') throw new Error(`Columns cannot be added inside the table ${table.name}. Turn it back into cells first.`);
        return { ...table, range: { ...range, bottom: range.bottom + count } };
      }
      if (at <= range[first] && end >= range[last]) return null;
      if (at > range[last]) return table;
      if (end < range[first])
        return {
          ...table,
          range: {
            ...range,
            [first]: range[first] - count,
            [last]: range[last] - count
          }
        };
      if (kind === 'column' || at <= range.top) throw new Error(`Part of the table ${table.name} would be lost. Turn it back into cells first.`);
      return {
        ...table,
        range: {
          ...range,
          bottom: range.bottom - (Math.min(end, range.bottom) - at + 1)
        }
      };
    }

    function moveStyles(styles) {
      const result = {};
      for (const [cell, style] of Object.entries(styles || {})) {
        const [, letters, digits] = /^([A-Z]+)(\d+)$/i.exec(cell) || [];
        if (!letters) continue;
        const place = { row: Number(digits) - 1, col: toIndex(letters) };
        if (isDeleted(place[part])) continue;
        place[part] = moved(place[part]);
        result[address(place.row, place.col)] = style;
      }
      return result;
    }

    function moveFilters(filter) {
      if (!filter?.filters || kind === 'row') return filter;
      const filters = Object.entries(filter.filters).filter(([column]) => !isDeleted(Number(column)));
      return {
        ...filter,
        filters: Object.fromEntries(filters.map(([column, values]) => [moved(Number(column)), values]))
      };
    }

    const activeName = active.name.toLocaleLowerCase();
    return workbook.worksheets.map(sheet => {
      const own = sheet === active;
      const cells = (own ? moveCells(sheet.cells) : sheet.cells).map(row =>
        row.map(value =>
          eachReference(value, reference => {
            const target = reference.sheet === undefined ? own : reference.sheet.toLocaleLowerCase() === activeName;
            return target ? moveReference(reference) : null;
          })
        )
      );
      if (!own) return { ...sheet, cells };
      return {
        ...sheet,
        cells,
        styles: moveStyles(sheet.styles),
        autoFilter: moveFilters(sheet.autoFilter),
        tables: (sheet.tables || []).map(moveTable).filter(Boolean)
      };
    });
  }

  const isFilled = (cells, row, col) => String(cells[row]?.[col] ?? '') !== '';

  function lastCell(cells) {
    let lastRow = 0;
    let lastCol = 0;
    cells.forEach((row, rowIndex) =>
      row.forEach((value, col) => {
        if (String(value ?? '') === '') return;
        lastRow = Math.max(lastRow, rowIndex);
        lastCol = Math.max(lastCol, col);
      })
    );
    return [lastRow, lastCol];
  }

  // Goes to the end of the filled cells, or over the gap to the next filled cell.
  function edgeOfBlock(cells, { row, col }, down, right) {
    const [lastRow, lastCol] = lastCell(cells);
    const inside = (r, c) => r >= 0 && c >= 0 && r <= Math.max(lastRow, row) && c <= Math.max(lastCol, col);
    let next = [row + down, col + right];
    if (!inside(...next)) return { row, col };
    const along = isFilled(cells, row, col) && isFilled(cells, ...next);
    while (inside(next[0] + down, next[1] + right) && (along ? isFilled(cells, next[0] + down, next[1] + right) : !isFilled(cells, ...next))) {
      next = [next[0] + down, next[1] + right];
    }
    return { row: next[0], col: next[1] };
  }

  return Object.freeze({ changeLines, shiftDown, lastCell, edgeOfBlock });
});
