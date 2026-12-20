// Timelines for PivotTables: cuts the dates of a list into days, months, quarters or years, and keeps the rows of the chosen ones.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./formula.js') : root.BrightdeskFormula);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetTimeline = api;
})(typeof window === 'undefined' ? globalThis : window, formulas => {
  'use strict';

  const LEVELS = [
    ['years', 'Years'],
    ['quarters', 'Quarters'],
    ['months', 'Months'],
    ['days', 'Days']
  ];
  const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const MOST = 1500;
  const DAY = 86400000;
  // 1 January 1950 to 31 December 2199. A smaller or larger number is an amount, not a date.
  const isDay = serial => Number.isFinite(serial) && serial >= 18264 && serial <= 109574;
  function serialOf(value) {
    if (typeof value === 'number') return isDay(value) ? Math.floor(value) : null;
    if (typeof value !== 'string' || !/\d/.test(value) || !/\D/.test(value.trim())) return null;
    const serial = formulas.textToNumber(value);
    return isDay(serial) ? Math.floor(serial) : null;
  }
  const serial = (year, month, day) => Date.UTC(year, month, day) / DAY + 25569;

  function periods(values, level) {
    const days = values.map(serialOf).filter(day => day !== null);
    if (!days.length) throw new Error('There are no dates in this column.');
    const [first, last] = [days.reduce((a, b) => Math.min(a, b)), days.reduce((a, b) => Math.max(a, b))];
    const used = days.toSorted((a, b) => a - b);
    const start = new Date((first - 25569) * DAY);
    let [year, month, day] = [start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()];
    if (level !== 'days') day = 1;
    if (level === 'quarters') month -= month % 3;
    if (level === 'years') month = 0;
    const made = [];
    let seen = 0;
    for (;;) {
      const from = serial(year, month, day);
      if (from > last) return made;
      if (made.length >= MOST) throw new Error('The dates are too far apart for this. Choose months, quarters or years.');
      const name = {
        years: String(year),
        quarters: `Q${month / 3 + 1}`,
        months: MONTHS[month],
        days: String(day)
      }[level];
      const under = {
        years: '',
        quarters: String(year),
        months: String(year),
        days: `${MONTHS[month]} ${year}`
      }[level];
      if (level === 'days') day += 1;
      else month += { years: 12, quarters: 3, months: 1 }[level];
      const next = new Date(Date.UTC(year, month, day));
      [year, month, day] = [next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate()];
      const to = serial(year, month, day) - 1;
      const before = seen;
      while (seen < used.length && used[seen] <= to) seen += 1;
      made.push({ name, under, from, to, used: seen > before });
    }
  }
  // `rows` starts with the headings. A row without a date is left out as soon as a time is chosen.
  function keep(rows, timelines) {
    const chosen = (timelines || []).filter(item => Number.isFinite(item.from) && Number.isFinite(item.to));
    if (!chosen.length) return rows;
    return rows.filter(
      (row, at) =>
        at === 0 ||
        chosen.every(({ column, from, to }) => {
          const day = serialOf(row[column]);
          return day !== null && day >= from && day <= to;
        })
    );
  }

  return Object.freeze({ LEVELS, serialOf, periods, keep });
});
