// Tools for lists: repeated rows, splitting text into columns, and finding the value that gives a wanted answer.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetListTools = api;
})(typeof window === 'undefined' ? globalThis : window, references => {
  'use strict';

  /* ---------- repeated rows ---------- */
  const plain = value =>
    String(value ?? '')
      .trim()
      .toLocaleLowerCase();
  // Answers with the places of the rows to keep. `columns` are the ones that are compared.
  function keepRows(rows, columns, hasHeadings) {
    const seen = new Set();
    return rows.flatMap((row, index) => {
      if (hasHeadings && index === 0) return [index];
      const values = columns.map(column => plain(row[column]));
      if (values.every(value => !value)) return [index];
      const key = JSON.stringify(values);
      if (seen.has(key)) return [];
      seen.add(key);
      return [index];
    });
  }
  // Moves the kept rows of a block together. Only the block changes; a formula that uses a moved row of the block follows it.
  function closeRows(cells, range, kept) {
    const moved = new Map(kept.map((from, to) => [range.top + from, range.top + to]));
    const next = cells.map(row => row.slice());
    const follow = value =>
      references.mapReferences(value, ({ start, end, sheet, whole }) => {
        if (sheet !== undefined || whole || start.col < range.left || start.col > range.right) return null;
        if (end) {
          // A block of cells keeps the rows that are left of it.
          if (start.row < range.top || end.row > range.bottom) return null;
          const left = [...moved.keys()].filter(row => row >= start.row && row <= end.row);
          return left.length ? { start: { ...start, row: moved.get(left[0]) }, end: { ...end, row: moved.get(left.at(-1)) } } : null;
        }
        if (!moved.has(start.row)) return null;
        return { start: { ...start, row: moved.get(start.row) } };
      });
    for (let row = range.top; row <= range.bottom; row += 1) {
      const from = kept[row - range.top];
      for (let col = range.left; col <= range.right; col += 1) {
        const value = from === undefined ? '' : follow(cells[range.top + from]?.[col] ?? '');
        if (next[row]?.[col] !== undefined || value !== '') {
          while (next.length <= row) next.push([]);
          while (next[row].length <= col) next[row].push('');
          next[row][col] = value;
        }
      }
    }
    return next;
  }

  /* ---------- text to columns ---------- */
  function splitText(text, { signs = [], together = false, places = null }) {
    const words = String(text ?? '');
    if (places) {
      const cuts = [0, ...places.toSorted((a, b) => a - b), Math.max(words.length, ...places)];
      return cuts.slice(0, -1).map((cut, index) => words.slice(cut, cuts[index + 1]).trim());
    }
    const parts = [];
    let part = '';
    let quoted = false;
    for (let at = 0; at < words.length; at += 1) {
      const sign = words[at];
      if (quoted) {
        if (sign !== '"') part += sign;
        else if (words[at + 1] === '"') part += words[(at += 1)];
        else quoted = false;
      } else if (sign === '"' && part === '' && words.indexOf('"', at + 1) > 0) quoted = true;
      else if (signs.includes(sign)) {
        if (!(together && part === '' && parts.length)) parts.push(part);
        part = '';
      } else part += sign;
    }
    if (part !== '' || !together || !parts.length) parts.push(part);
    return parts;
  }
  // The sign that cuts every line into the same number of parts, and into the most of them.
  function guessSign(lines) {
    const filled = lines.filter(line => String(line).trim()).slice(0, 50);
    let best = { sign: ',', score: 0 };
    for (const sign of ['\t', ';', '|', ',', ' ']) {
      const counts = filled.map(line => splitText(line, { signs: [sign] }).length - 1);
      const cut = counts.filter(Boolean);
      // A title or a note above the table may have none of the signs in it.
      if (!cut.length || cut.length < filled.length * 0.6) continue;
      const usual = Math.max(...cut.map(count => cut.filter(other => other === count).length));
      const score = ((usual / filled.length) * 100 + Math.min(...cut)) / (sign === ' ' ? 50 : 1);
      if (score > best.score) best = { sign, score };
    }
    return best.sign;
  }

  /* ---------- goal seek ---------- */
  // Looks for x so that `work(x)` is `wanted`. Answers null when it cannot be found.
  function goalSeek(work, start, wanted) {
    const miss = x => {
      const answer = Number(work(x));
      return Number.isFinite(answer) ? answer - wanted : Number.NaN;
    };
    const close = Math.max(1e-9, Math.abs(wanted) * 1e-10);
    const done = (value, tries) => ({
      value: Math.abs(value - Math.round(value)) < 1e-9 && Math.abs(miss(Math.round(value))) <= close ? Math.round(value) : value,
      tries
    });
    let x = Number(start) || 0;
    let off = miss(x);
    if (Math.abs(off) <= close) return done(x, 0);
    // First two places on both sides of the answer are looked for, going further away each time.
    let pair = null;
    let step = Math.max(Math.abs(x) * 0.1, 1);
    let [low, high] = [x, x];
    let [lowOff, highOff] = [off, off];
    for (let tries = 0; tries < 200 && !pair; tries += 1) {
      const [nextLow, nextHigh] = [low - step, high + step];
      const [a, b] = [miss(nextLow), miss(nextHigh)];
      if (Number.isFinite(b) && Number.isFinite(highOff) && Math.sign(b) !== Math.sign(highOff)) pair = [high, highOff, nextHigh, b];
      else if (Number.isFinite(a) && Number.isFinite(lowOff) && Math.sign(a) !== Math.sign(lowOff)) pair = [low, lowOff, nextLow, a];
      [low, high, lowOff, highOff] = [nextLow, nextHigh, Number.isFinite(a) ? a : lowOff, Number.isFinite(b) ? b : highOff];
      step *= 1.4;
      if (step > 1e15) break;
    }
    if (!pair) return null;
    let [left, leftOff, right, rightOff] = pair;
    for (let tries = 1; tries <= 300; tries += 1) {
      // A straight guess, or the middle when the guess would hardly move.
      const guess = right - (rightOff * (right - left)) / (rightOff - leftOff);
      const inside = guess > Math.min(left, right) && guess < Math.max(left, right);
      x = tries % 3 && inside ? guess : (left + right) / 2;
      off = miss(x);
      if (!Number.isFinite(off)) return null;
      if (Math.abs(off) <= close || Math.abs(right - left) <= Math.abs(x) * 1e-15)
        return Math.abs(off) <= Math.max(1e-4, Math.abs(wanted) * 1e-6) ? done(x, tries) : null;
      if (Math.sign(off) === Math.sign(leftOff)) [left, leftOff] = [x, off];
      else [right, rightOff] = [x, off];
    }
    return Math.abs(off) <= Math.max(1e-4, Math.abs(wanted) * 1e-6) ? done(x, 300) : null;
  }

  return Object.freeze({ keepRows, closeRows, splitText, guessSign, goalSeek });
});
