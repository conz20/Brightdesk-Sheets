// Advanced filter, subtotals and consolidate: three ways to look at a long list.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetSummaries = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const isBlank = value => value === '' || value === null || value === undefined;
  const lower = value => String(value ?? '').toLocaleLowerCase();
  const keyOf = value => lower(value).trim();
  const isNumber = value => typeof value === 'number';

  /* ---------- advanced filter ---------- */
  // One cell of the conditions, such as >100, <>Paris, =Anna or Ann*. Plain words also find longer words that start with them, as in Excel.
  function testFor(condition) {
    if (isBlank(condition)) return () => true;
    if (isNumber(condition)) return value => value === condition;
    const [, sign = '', rest] = /^(<>|<=|>=|=|<|>)?([^]*)$/.exec(String(condition));
    const number = rest.trim() !== '' && Number.isFinite(Number(rest)) ? Number(rest) : null;
    if (['<', '>', '<=', '>='].includes(sign)) {
      const compare = {
        '<': way => way < 0,
        '>': way => way > 0,
        '<=': way => way <= 0,
        '>=': way => way >= 0
      }[sign];
      if (number !== null) return value => isNumber(value) && compare(value - number);
      return value => !isBlank(value) && !isNumber(value) && compare(lower(value).localeCompare(lower(rest)));
    }
    const pattern = new RegExp(
      `^${lower(rest).replace(/~([*?~])|[.+^${}()|[\]\\]|[*?]/g, (found, plain) =>
        plain ? `\\${plain}` : { '*': '[^]*', '?': '[^]' }[found] || `\\${found}`
      )}${sign ? '$' : ''}`,
      'u'
    );
    const isSame = value => (number !== null && isNumber(value) ? value === number : rest === '' ? isBlank(value) : pattern.test(lower(value)));
    return sign === '<>' ? value => !isSame(value) : isSame;
  }
  // Conditions on one line must all be true. One of the lines is enough.
  function advancedFilter(rows, conditions, { unique = false } = {}) {
    const [headings, ...lines] = rows;
    const [wanted, ...choices] = conditions.length ? conditions : [[]];
    const places = wanted.map(name => {
      if (isBlank(name)) return -1;
      const at = headings.findIndex(heading => keyOf(heading) === keyOf(name));
      if (at < 0) throw new Error(`The list has no column called “${name}”. Write the headings of the conditions as they are in the list.`);
      return at;
    });
    const tests = choices.map(line =>
      line
        .map((cell, index) => ({
          at: places[index],
          test: testFor(cell),
          isUsed: !isBlank(cell)
        }))
        .filter(({ at, isUsed }) => at >= 0 && isUsed)
    );
    const seen = new Set();
    return lines.flatMap((line, index) => {
      if (line.every(isBlank)) return [];
      if (tests.length && !tests.some(all => all.every(({ at, test }) => test(line[at])))) return [];
      if (unique) {
        const key = JSON.stringify(line.map(cell => (isNumber(cell) ? cell : keyOf(cell))));
        if (seen.has(key)) return [];
        seen.add(key);
      }
      return [index + 1];
    });
  }

  /* ---------- subtotals ---------- */
  const WORK = {
    sum: [9, 'Total'],
    count: [3, 'Count'],
    average: [1, 'Average'],
    max: [4, 'Largest'],
    min: [5, 'Smallest'],
    product: [6, 'Product']
  };
  // Where lines must be put in. `keys` holds the value of the group column for every line of the list, without its heading.
  // Answers with { after, from, to, key } in lines of the list, the last line of each group first.
  function groupsOf(keys) {
    const groups = [];
    keys.forEach((key, index) => {
      const last = groups.at(-1);
      if (last && keyOf(last.key) === keyOf(key)) last.to = index;
      else groups.push({ key, from: index, to: index });
    });
    return groups;
  }
  // The new lines and the groups that fold, for a list whose first line (without heading) is on `top`.
  function subtotals(keys, { top, by, nameOf, columns, keyColumn }) {
    const [number, word] = WORK[by];
    const groups = groupsOf(keys);
    const lines = [];
    const folds = [];
    let moved = 0;
    for (const { key, from, to } of groups) {
      const [first, last] = [top + from + moved, top + to + moved];
      lines.push({
        before: top + to + 1,
        cells: {
          [keyColumn]: `${isBlank(key) ? '(blank)' : key} ${word}`,
          ...Object.fromEntries(columns.map(col => [col, `=SUBTOTAL(${number},${nameOf(first, col)}:${nameOf(last, col)})`]))
        }
      });
      folds.push({ kind: 'row', from: first, to: last });
      moved += 1;
    }
    const end = top + keys.length + moved - 1;
    lines.push({
      before: top + keys.length,
      cells: {
        [keyColumn]: `Grand ${word === 'Total' ? 'total' : word.toLowerCase()}`,
        ...Object.fromEntries(columns.map(col => [col, `=SUBTOTAL(${number},${nameOf(top, col)}:${nameOf(end, col)})`]))
      }
    });
    folds.unshift({ kind: 'row', from: top, to: end });
    return { lines, folds, end: end + 1 };
  }

  /* ---------- consolidate ---------- */
  const JOIN = {
    sum: list => list.reduce((total, value) => total + value, 0),
    count: list => list.length,
    average: list => list.reduce((total, value) => total + value, 0) / list.length,
    max: list => list.reduce((a, b) => Math.max(a, b)),
    min: list => list.reduce((a, b) => Math.min(a, b)),
    product: list => list.reduce((total, value) => total * value, 1)
  };
  // Several blocks become one. With labels, what belongs together is found by its words, else by its place.
  function consolidate(blocks, by, { topLabels = false, leftLabels = false } = {}) {
    const [down, across] = [new Map(), new Map()];
    const found = new Map();
    for (const block of blocks) {
      const heads = topLabels ? block[0] : null;
      block.slice(topLabels ? 1 : 0).forEach((line, row) => {
        const title = leftLabels ? line[0] : row;
        if (leftLabels && isBlank(title)) return;
        const rowKey = leftLabels ? keyOf(title) : row;
        if (!down.has(rowKey)) down.set(rowKey, title);
        line.slice(leftLabels ? 1 : 0).forEach((value, col) => {
          const head = heads ? heads[col + (leftLabels ? 1 : 0)] : col;
          if (heads && isBlank(head)) return;
          const colKey = heads ? keyOf(head) : col;
          if (!across.has(colKey)) across.set(colKey, head);
          if (by === 'count' ? isBlank(value) : !isNumber(value)) return;
          const key = JSON.stringify([rowKey, colKey]);
          found.set(key, [...(found.get(key) || []), value]);
        });
      });
    }
    const body = [...down].map(([rowKey, title]) => [
      ...(leftLabels ? [title] : []),
      ...[...across.keys()].map(colKey => {
        const list = found.get(JSON.stringify([rowKey, colKey]));
        return list ? JOIN[by](list) : '';
      })
    ]);
    return topLabels ? [[...(leftLabels ? [''] : []), ...across.values()], ...body] : body;
  }

  return Object.freeze({
    WORK,
    testFor,
    advancedFilter,
    groupsOf,
    subtotals,
    consolidate
  });
});
