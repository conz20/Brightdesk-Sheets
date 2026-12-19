// Adds up a list by its groups, for PivotTables.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetPivot = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const NAMES = {
    sum: 'Sum',
    count: 'Count',
    average: 'Average',
    min: 'Smallest',
    max: 'Largest'
  };
  const WORK = {
    sum: list => list.reduce((total, value) => total + value, 0),
    count: list => list.length,
    average: list => list.reduce((total, value) => total + value, 0) / list.length,
    min: list => list.reduce((a, b) => Math.min(a, b)),
    max: list => list.reduce((a, b) => Math.max(a, b))
  };
  const isBlank = value => value === '' || value === null || value === undefined;
  const inOrder = (a, b) =>
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), undefined, {
          numeric: true,
          sensitivity: 'base'
        });

  // `rows` starts with the headings. Answers with the rows of the finished table.
  function summarise(rows, { row, column, value, by }) {
    const [headings, ...lines] = rows;
    const used = lines.filter(line => line.some(cell => !isBlank(cell)));
    const label = cell => (isBlank(cell) ? '(blank)' : cell);
    const groups = place => [...new Map(used.map(line => [String(label(line[place])).toLocaleLowerCase(), label(line[place])])).values()].sort(inOrder);
    const same = (cell, group) => String(label(cell)).toLocaleLowerCase() === String(group).toLocaleLowerCase();
    const total = chosen => {
      const list = chosen.map(line => line[value]).filter(cell => (by === 'count' ? !isBlank(cell) : typeof cell === 'number'));
      return list.length ? WORK[by](list) : by === 'count' && chosen.length ? 0 : '';
    };
    const name = `${NAMES[by]} of ${headings[value]}`;
    const down = groups(row);
    if (column === null || column === undefined) {
      return [[headings[row], name], ...down.map(group => [group, total(used.filter(line => same(line[row], group)))]), ['Total', total(used)]];
    }
    const across = groups(column);
    const line = (title, chosen) => [title, ...across.map(group => total(chosen.filter(item => same(item[column], group)))), total(chosen)];
    return [
      [name, ...across, 'Total'],
      ...down.map(group =>
        line(
          group,
          used.filter(item => same(item[row], group))
        )
      ),
      line('Total', used)
    ];
  }

  return Object.freeze({ NAMES, summarise });
});
