// Works out the trend line through the points of a chart.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetTrends = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const KINDS = [
    ['linear', 'Straight'],
    ['exponential', 'Exponential'],
    ['logarithmic', 'Logarithmic'],
    ['power', 'Power'],
    ['polynomial', 'Curved (second order)'],
    ['average', 'Moving average of 2']
  ];
  const tidy = value => String(Number(value.toPrecision(4)));
  const plus = value => (value < 0 ? `− ${tidy(-value)}` : `+ ${tidy(value)}`);

  function straight(xs, ys) {
    const count = xs.length;
    const [middleX, middleY] = [xs, ys].map(list => list.reduce((sum, value) => sum + value, 0) / count);
    const spread = xs.reduce((sum, x) => sum + (x - middleX) ** 2, 0);
    if (!spread) return null;
    const slope = xs.reduce((sum, x, index) => sum + (x - middleX) * (ys[index] - middleY), 0) / spread;
    return [slope, middleY - slope * middleX];
  }
  // y = ax² + bx + c, from the three equations that make the misses smallest.
  function curve(xs, ys) {
    const sum = (power, list) => xs.reduce((total, x, index) => total + x ** power * (list ? list[index] : 1), 0);
    const rows = [4, 3, 2].map((power, index) => [sum(power), sum(power - 1), sum(power - 2), sum(2 - index, ys)]);
    for (let at = 0; at < 3; at += 1) {
      const best = [0, 1, 2].filter(row => row >= at).reduce((a, b) => (Math.abs(rows[b][at]) > Math.abs(rows[a][at]) ? b : a));
      [rows[at], rows[best]] = [rows[best], rows[at]];
      if (Math.abs(rows[at][at]) < 1e-12) return null;
      for (let row = 0; row < 3; row += 1) {
        if (row === at) continue;
        const part = rows[row][at] / rows[at][at];
        rows[row] = rows[row].map((value, index) => value - part * rows[at][index]);
      }
    }
    return rows.map((row, at) => row[3] / row[at]);
  }

  function workOut(kind, allX, allY) {
    const points = allX.map((x, index) => [x, allY[index]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    if (points.length < 2) return null;
    let at;
    let words = '';
    if (kind === 'average') {
      const middle = new Map(points.slice(1).map(([x, y], index) => [x, (y + points[index][1]) / 2]));
      return {
        at: x => middle.get(x) ?? null,
        words: '',
        closeness: null,
        onlyPoints: true
      };
    }
    if (kind === 'linear') {
      const line = straight(xs, ys);
      if (!line) return null;
      at = x => line[0] * x + line[1];
      words = `y = ${tidy(line[0])}x ${plus(line[1])}`;
    } else if (kind === 'logarithmic') {
      const line = xs.every(x => x > 0) && straight(xs.map(Math.log), ys);
      if (!line) return null;
      at = x => line[0] * Math.log(x) + line[1];
      words = `y = ${tidy(line[0])}ln(x) ${plus(line[1])}`;
    } else if (kind === 'exponential' || kind === 'power') {
      const line =
        ys.every(y => y > 0) && (kind === 'exponential' || xs.every(x => x > 0)) && straight(kind === 'power' ? xs.map(Math.log) : xs, ys.map(Math.log));
      if (!line) return null;
      const size = Math.exp(line[1]);
      at = x => (kind === 'power' ? size * x ** line[0] : size * Math.exp(line[0] * x));
      words = kind === 'power' ? `y = ${tidy(size)}x^${tidy(line[0])}` : `y = ${tidy(size)}e^(${tidy(line[0])}x)`;
    } else if (kind === 'polynomial') {
      const parts = points.length > 2 && curve(xs, ys);
      if (!parts) return null;
      at = x => parts[0] * x * x + parts[1] * x + parts[2];
      words = `y = ${tidy(parts[0])}x² ${plus(parts[1])}x ${plus(parts[2])}`;
    } else return null;
    const middle = ys.reduce((sum, y) => sum + y, 0) / ys.length;
    const whole = ys.reduce((sum, y) => sum + (y - middle) ** 2, 0);
    const missed = ys.reduce((sum, y, index) => sum + (y - at(xs[index])) ** 2, 0);
    return { at, words, closeness: whole ? 1 - missed / whole : 1 };
  }

  return Object.freeze({ KINDS, workOut });
});
