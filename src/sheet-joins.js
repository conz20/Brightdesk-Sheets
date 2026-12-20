// Makes one table out of several: side by side through what they have in common, or under each other. The first row of each holds the headings.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetJoins = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MOST_CELLS = 250_000;
  // What is kept of the two tables.
  const KINDS = [
    ['first', 'Every row of the first table'],
    ['both', 'Only rows that are in both'],
    ['all', 'Every row of both tables'],
    ['missing', 'Rows of the first table that are not in the second']
  ];
  const isEmpty = value => value === undefined || value === null || String(value).trim() === '';
  // Spaces at the ends, capital letters and 1 or 1.0 make no difference.
  function plain(value) {
    const text = String(value ?? '')
      .trim()
      .toLocaleLowerCase();
    // 007 and 0800 are codes, not numbers.
    return text !== '' && !/^0\d/.test(text) && Number.isFinite(Number(text)) ? String(Number(text)) : text;
  }
  const widthOf = rows => rows.reduce((most, row) => Math.max(most, row.length), 0);
  const headingsOf = rows => Array.from({ length: widthOf(rows) }, (_, at) => String(rows[0]?.[at] ?? '').trim() || `Column ${at + 1}`);
  const fill = (row, width) => Array.from({ length: width }, (_, at) => row[at] ?? '');

  function join(left, right, { pairs, kind, take }) {
    if (!pairs.length) throw new Error('Choose what the tables have in common.');
    const [headings, others] = [headingsOf(left), headingsOf(right)];
    const keyOf = (row, side) => (pairs.some(pair => isEmpty(row[pair[side]])) ? null : JSON.stringify(pairs.map(pair => plain(row[pair[side]]))));
    const found = new Map();
    right.slice(1).forEach((row, at) => {
      const key = keyOf(row, 1);
      if (key !== null) found.set(key, [...(found.get(key) || []), at]);
    });
    if (kind === 'missing')
      return [
        headings,
        ...left
          .slice(1)
          .filter(row => !found.has(keyOf(row, 0)))
          .map(row => fill(row, headings.length))
      ];

    const taken = (take || others.map((_, at) => at)).filter(at => !pairs.some(pair => pair[1] === at));
    const names = new Set(headings.map(plain));
    const added = taken.map(at => {
      let name = others[at];
      for (let number = 2; names.has(plain(name)); number += 1) name = `${others[at]} ${number}`;
      names.add(plain(name));
      return name;
    });
    const made = [[...headings, ...added]];
    const put = row => {
      made.push(row);
      if (made.length * made[0].length > MOST_CELLS)
        throw new Error('This would make more than 250,000 cells. Many rows share the same words, so choose another column.');
    };
    const used = new Set();
    for (const row of left.slice(1)) {
      const matches = found.get(keyOf(row, 0)) || [];
      for (const at of matches) {
        used.add(at);
        put([...fill(row, headings.length), ...taken.map(col => right[at + 1][col] ?? '')]);
      }
      if (!matches.length && kind !== 'both') put([...fill(row, headings.length), ...taken.map(() => '')]);
    }
    if (kind === 'all')
      right.slice(1).forEach((row, at) => {
        if (used.has(at) || row.every(isEmpty)) return;
        const start = headings.map((_, col) => {
          const pair = pairs.find(item => item[0] === col);
          return pair ? (row[pair[1]] ?? '') : '';
        });
        put([...start, ...taken.map(col => row[col] ?? '')]);
      });
    return made;
  }

  function append(tables) {
    const headings = [];
    const places = new Map();
    const columns = tables.map(rows =>
      headingsOf(rows).map(name => {
        if (!places.has(plain(name))) places.set(plain(name), headings.push(name) - 1);
        return places.get(plain(name));
      })
    );
    const made = [headings];
    tables.forEach((rows, which) => {
      for (const row of rows.slice(1)) {
        if (row.every(isEmpty)) continue;
        const line = Array(headings.length).fill('');
        columns[which].forEach((to, from) => (line[to] = row[from] ?? ''));
        made.push(line);
      }
    });
    if (made.length * headings.length > MOST_CELLS) throw new Error('This would make more than 250,000 cells.');
    return made;
  }

  // The two columns most likely to belong together: the same heading, or else the most words in common.
  function guess(left, right) {
    const [first, second] = [headingsOf(left), headingsOf(right)];
    for (const [at, name] of first.entries()) {
      const other = second.findIndex(item => plain(item) === plain(name));
      if (other >= 0) return [at, other];
    }
    const wordsOf = (rows, at) =>
      new Set(
        rows
          .slice(1, 1000)
          .filter(row => !isEmpty(row[at]))
          .map(row => plain(row[at]))
      );
    const sets = second.map((_, at) => wordsOf(right, at));
    let best = [0, 0, 0];
    first.forEach((_, at) => {
      const words = [...wordsOf(left, at)];
      sets.forEach((set, other) => {
        const share = words.filter(word => set.has(word)).length / Math.max(1, Math.min(words.length, set.size));
        if (share > best[2]) best = [at, other, share];
      });
    });
    return best.slice(0, 2);
  }

  return Object.freeze({ KINDS, join, append, guess, headingsOf });
});
