// Looks through a sheet for mistakes: formulas that fail or differ from their neighbours, sums that miss a number, and amounts that are only words.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./sheet-fill.js') : root.BrightdeskSheetFill,
    inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetChecker = api;
})(typeof window === 'undefined' ? globalThis : window, (fill, references) => {
  'use strict';

  const ERRORS = {
    '#DIV/0!': ['This formula divides by nothing', 'The cell it divides by is empty or zero. Fill that cell in, or use IFERROR to show something else.'],
    '#N/A': ['This formula did not find a match', 'What it looks for is not in the list. Look for spelling, or spaces at the end.'],
    '#NAME?': ['This formula uses a word it does not know', 'Look for a spelling mistake in a function or a name. Words need quotes around them.'],
    '#NULL!': ['These places have no cells in common', 'Put a comma or a colon between the places.'],
    '#NUM!': ['This number cannot be worked out', 'A number is too large, too small or not allowed here.'],
    '#REF!': ['This formula points at a cell that is gone', 'A row, column or sheet it used was deleted. Choose the cells again.'],
    '#VALUE!': ['This formula got words where it needs a number', 'Look at the cells it uses for words, or for spaces.'],
    '#SPILL!': ['The list of answers has no room', 'Make the cells below and beside this one empty.'],
    '#CYCLE!': ['This formula uses its own answer', 'Change it so that it does not point at itself, also not through other cells.']
  };
  const MOST = 500;
  const isError = value => typeof value === 'string' && /^#[A-Z0-9/]+[!?]?$/.test(value);
  const isFormula = text => String(text ?? '').startsWith('=');
  const isFilled = text => text !== '' && text !== null && text !== undefined;
  // Spaces and small letters make no difference, outside of words in quotes.
  const tidy = formula => formula.replace(/"(?:[^"]|"")*"|[^"]+/g, part => (part.startsWith('"') ? part : part.replace(/\s+/g, '').toUpperCase()));
  function moved(formula, rows, columns) {
    try {
      return fill.translateFormulaReferences(formula, rows, columns);
    } catch {
      return null;
    }
  }
  // $1,200 or 45% or 1,200.50. A phone number, a code such as 007 or a date is left alone.
  function amountIn(text) {
    const found = /^\s*([$£€]?)\s*(-?)([$£€]?)((?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?)\s*(%?)\s*$/.exec(text);
    if (!found) return null;
    const amount = Number(found[4].replace(/,/g, '')) * (found[2] ? -1 : 1);
    return found[5] ? Number((amount / 100).toPrecision(12)) : amount;
  }

  // `valueAt` gives the answer of a cell. `ignored` holds the names of cells a person does not want to hear about again.
  function check(cells, { valueAt, ignored = [] }) {
    const found = [];
    const quiet = new Set(ignored);
    const at = (row, col) => cells[row]?.[col] ?? '';
    const isNumberAt = (row, col) => isFilled(at(row, col)) && !isFormula(at(row, col)) && typeof valueAt(row, col) === 'number';
    const same = (a, b) => a !== null && b !== null && tidy(a) === tidy(b);

    // The formula that the cells on both sides have in common, as it would be here.
    function neighbours(row, col) {
      for (const [down, right] of [
        [1, 0],
        [0, 1]
      ]) {
        const [before, after] = [at(row - down, col - right), at(row + down, col + right)];
        if (!isFormula(before) || !isFormula(after)) continue;
        const [one, two] = [moved(before, down, right), moved(after, -down, -right)];
        if (same(one, two)) return one;
      }
      return null;
    }
    // A sum beside its numbers that stops before the last of them.
    function missed(formula, row, col) {
      const simple = /^=\s*(SUM|AVERAGE|COUNT|MAX|MIN|PRODUCT|MEDIAN)\(\s*[^(),]+\)\s*$/i.test(formula);
      if (!simple) return null;
      let better = null;
      const next = references.mapReferences(formula, ({ sheet, whole, start, end }) => {
        if (sheet || whole || !end) return null;
        const isDown = start.col === col && end.col === col && end.row < row - 1;
        const isAcross = start.row === row && end.row === row && end.col < col - 1;
        if (!isDown && !isAcross) return null;
        for (let line = (isDown ? end.row : end.col) + 1; line < (isDown ? row : col); line += 1)
          if (!(isDown ? isNumberAt(line, col) : isNumberAt(row, line))) return null;
        better = true;
        return {
          start,
          end: isDown ? { ...end, row: row - 1 } : { ...end, col: col - 1 }
        };
      });
      return better && next;
    }

    for (let row = 0; row < cells.length && found.length < MOST; row += 1) {
      for (let col = 0; col < cells[row].length; col += 1) {
        const text = String(at(row, col));
        if (!text || quiet.has(references.toLetters(col) + (row + 1))) continue;
        const report = (kind, problem, why, fix) => found.push({ row, col, kind, problem, why, ...(fix ? { fix } : {}) });
        if (isFormula(text)) {
          const answer = valueAt(row, col);
          if (isError(answer)) {
            const [problem, why] = ERRORS[answer] || ['This formula has a mistake', 'Look for a missing bracket, comma or quote.'];
            report('error', problem, why);
            continue;
          }
          const usual = neighbours(row, col);
          if (usual && !same(usual, text)) {
            report('differs', 'This formula is not like the ones beside it', `The cells on both sides work this out as ${usual}.`, usual);
            continue;
          }
          const better = missed(text, row, col);
          if (better) report('short', 'This formula leaves out numbers beside it', `${better} uses all of them.`, better);
          continue;
        }
        const value = valueAt(row, col);
        const usual = value === '' ? null : neighbours(row, col);
        if (usual && typeof value === 'number') {
          report('typed', 'A number was typed over a formula', `The cells on both sides work this out as ${usual}.`, usual);
          continue;
        }
        const amount = typeof value === 'string' ? amountIn(text) : null;
        if (amount !== null) report('words', 'This amount is only words', 'Formulas leave it out. Make it a number to count it.', String(amount));
      }
    }
    return found;
  }

  return Object.freeze({ check });
});
