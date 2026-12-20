// Looks at the chosen cells and says which charts suit them, the best one first. Also works out where printed pages end.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetChartIdeas = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MONTH = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:[ -]?\d{2,4})?$/i;
  const DATE =
    /^(?:\d{4}-\d{1,2}(?:-\d{1,2})?|\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|q[1-4](?:[ -]?\d{2,4})?|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|(?:19|20)\d{2}|(?:week|day|year)\s?\d+)$/i;
  const isTime = words => MONTH.test(words.trim()) || DATE.test(words.trim());

  // `data` is what a chart is drawn from: { categories, series: [{ name, values }] }.
  function chartIdeas({ categories, series }) {
    const { length: many } = series;
    const { length: points } = categories;
    if (!many || !points) return [];
    const all = series.flatMap(({ values }) => values).filter(value => value !== null);
    const ideas = [];
    const add = (type, why, worth, more = {}) => ideas.push({ type, why, worth, ...more });
    const filled = categories.filter(words => words.trim() !== '');
    const isOverTime = filled.length > 2 && filled.filter(isTime).length >= filled.length * 0.8;
    const isCounted = categories.every((words, at) => words === String(at + 1));
    const isNumeric = !isCounted && !isOverTime && points > 3 && filled.length === points && filled.every(words => Number.isFinite(Number(words)));
    const isPositive = all.every(value => value >= 0);
    const longest = categories.reduce((most, words) => Math.max(most, words.length), 0);
    const words = series.map(({ name }) => name.trim().toLowerCase());
    const tops = series.map(({ values }) => Math.max(...values.filter(value => value !== null).map(Math.abs)));

    const prices = words.slice(-3).map((name, at) => [/^high/, /^low/, /^(?:close|last)/][at].test(name));
    if (words.length === prices.length + (/^open/.test(words[0]) ? 1 : 0) && prices.length === 3 && prices.every(Boolean))
      add('stock', 'Shows the high, the low and the close of each day', 11);
    if (many === 1 && isCounted && points >= 12) add('histogram', 'Counts how many numbers lie in each group', 8.6);
    if (new Set(categories).size <= points / 3 && points >= 9) add('box', 'Compares how far the numbers of each group lie apart', 9.2);
    if (many === 1 && !isOverTime && !isNumeric && points > 7 && points <= 40 && isPositive) add('treemap', 'Shows many parts of a whole', 7.2);
    if (isNumeric) add('scatter', 'Shows how one number goes with the other', 10);
    if (isOverTime || (isCounted && points > 8)) {
      add('line', isOverTime ? 'Shows how it changes over time' : 'Shows how it goes up and down', 9);
      if (isPositive && many === 1) add('area', 'Shows the change, with the amount filled in', 6);
    }
    if (many > 1 && Math.max(...tops) > 8 * Math.min(...tops.filter(top => top > 0))) {
      const small = tops.indexOf(Math.min(...tops));
      add('combo', `Columns, with “${series[small].name}” as a line over them`, 6, { lines: [small] });
    }
    if (many === 1 && isPositive && points >= 2 && points <= 7 && !isOverTime && all.some(value => value > 0)) {
      add('pie', 'Shows how big each part of the whole is', 7.5);
      add('doughnut', 'The parts of the whole, with an open middle', 5);
    }
    if (longest > 14 || points > 12) add('bar', 'Long names are easy to read on the side', isOverTime ? 3 : 8.5);
    add('column', many > 1 ? 'Compares them next to each other' : 'Compares them one by one', points > 25 ? 4 : isOverTime || isNumeric ? 7 : 8);
    if (many > 1 && isPositive) add('stacked', 'Shows the parts and the total', 6.5);
    if (!ideas.some(({ type }) => type === 'bar')) add('bar', 'Compares them from the side', 4.5);
    return ideas
      .sort((a, b) => b.worth - a.worth)
      .slice(0, 6)
      .map(({ worth: _worth, ...idea }) => idea);
  }

  // Which page every row lands on. `heights` are the heights of the rows on paper, `room` is the height of a page,
  // `breaks` are the rows that always begin a page, and the first `titles` rows come back on every page.
  function pagesOf(heights, room, breaks = [], titles = 0) {
    const again = heights.slice(0, titles).reduce((sum, height) => sum + height, 0);
    const begins = new Set(breaks);
    const pages = [];
    let used = 0;
    let page = 0;
    heights.forEach((height, at) => {
      if (at && (begins.has(at) || used + height > room + 0.5)) {
        page += 1;
        used = at >= titles ? again : 0;
      }
      used += height;
      pages.push(page);
    });
    return pages;
  }

  return Object.freeze({ chartIdeas, pagesOf });
});
