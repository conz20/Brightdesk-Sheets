// The Data Analysis tools. Each gives back finished rows: names in the first column and numbers beside them.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetStatistics = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const sum = list => list.reduce((total, value) => total + value, 0);
  const mean = list => sum(list) / list.length;
  const spread = (list, middle = mean(list)) => sum(list.map(value => (value - middle) ** 2));
  const variance = list => spread(list) / (list.length - 1);
  const percent = part => `${Number((part * 100).toPrecision(6))}%`;
  function needs(columns, least) {
    for (const { name, values } of columns) if (values.length < least) throw new Error(`“${name}” needs at least ${least} numbers.`);
  }

  /* ---------- chances ---------- */
  const GAMMA = [
    676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6,
    1.5056327351493116e-7
  ];
  function lnGamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
    const t = x + 6.5;
    const series = GAMMA.reduce((total, part, at) => total + part / (x + at), 0.9999999999998099);
    return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(t) - t + Math.log(series);
  }
  // The share of a beta distribution below x, as a continued fraction.
  function beta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - beta(1 - x, b, a);
    const tiny = 1e-300;
    const safe = value => (Math.abs(value) < tiny ? tiny : value);
    let c = 1;
    let d = 1 / safe(1 - ((a + b) * x) / (a + 1));
    let result = d;
    for (let m = 1; m <= 1000; m += 1) {
      const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
      d = 1 / safe(1 + even * d);
      c = safe(1 + even / c);
      result *= d * c;
      const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
      d = 1 / safe(1 + odd * d);
      c = safe(1 + odd / c);
      result *= d * c;
      if (Math.abs(d * c - 1) < 1e-15) break;
    }
    return (Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) * result) / a;
  }
  const tBoth = (t, free) => beta(free / (free + t * t), free / 2, 0.5);
  const fAbove = (f, over, under) => (f <= 0 ? 1 : beta(under / (under + over * f), under / 2, over / 2));
  function normalAbove(z) {
    if (z < 0) return 1 - normalAbove(-z);
    const height = Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
    if (z < 3) {
      let part = z;
      let total = z;
      for (let n = 1; n < 200 && part > 1e-18; n += 1) total += part *= (z * z) / (2 * n + 1);
      return 0.5 - height * total;
    }
    let under = 0;
    for (let n = 60; n > 0; n -= 1) under = n / (z + under);
    return height / (z + under);
  }
  // Where the chance of something higher is `chance`.
  function limit(above, chance) {
    let [low, high] = [0, 1];
    while (above(high) > chance && high < 1e15) high *= 2;
    for (let step = 0; step < 200; step += 1) {
      const middle = (low + high) / 2;
      if (above(middle) > chance) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }
  const tLimit = (chance, free) => limit(t => tBoth(t, free), chance);

  /* ---------- one or more columns ---------- */
  function describe(columns, sure) {
    needs(columns, 2);
    const lines = [
      ['Mean', mean],
      ['Standard error', list => Math.sqrt(variance(list) / list.length)],
      ['Median', median],
      ['Most common', mostCommon],
      ['Standard deviation', list => Math.sqrt(variance(list))],
      ['Variance', variance],
      ['Kurtosis', kurtosis],
      ['Skewness', skewness],
      ['Range', list => top(list) - bottom(list)],
      ['Smallest', bottom],
      ['Largest', top],
      ['Sum', sum],
      ['Count', list => list.length],
      [`Certainty of the mean (${percent(sure)})`, list => tLimit(1 - sure, list.length - 1) * Math.sqrt(variance(list) / list.length)]
    ];
    return [['', ...columns.map(({ name }) => name)], ...lines.map(([name, work]) => [name, ...columns.map(({ values }) => work(values))])];
  }
  const top = list => list.reduce((a, b) => Math.max(a, b));
  const bottom = list => list.reduce((a, b) => Math.min(a, b));
  function median(list) {
    const sorted = list.toSorted((a, b) => a - b);
    const half = sorted.length >> 1;
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  }
  function mostCommon(list) {
    const counts = new Map();
    list.forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
    const [value, count] = [...counts].reduce((best, item) => (item[1] > best[1] ? item : best));
    return count > 1 ? value : 'None';
  }
  const power = (list, raised) => {
    const [middle, size] = [mean(list), Math.sqrt(variance(list))];
    return sum(list.map(value => ((value - middle) / size) ** raised));
  };
  function skewness(list) {
    const n = list.length;
    return n < 3 || !variance(list) ? 'Too few' : (n / ((n - 1) * (n - 2))) * power(list, 3);
  }
  function kurtosis(list) {
    const n = list.length;
    if (n < 4 || !variance(list)) return 'Too few';
    return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * power(list, 4) - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3));
  }

  function together(a, b) {
    const [one, two] = [mean(a), mean(b)];
    return sum(a.map((value, at) => (value - one) * (b[at] - two)));
  }
  function sameLength(columns) {
    if (columns.some(({ values }) => values.length !== columns[0].values.length)) throw new Error('These columns need the same number of numbers.');
  }
  function pairs(columns, work) {
    needs(columns, 2);
    sameLength(columns);
    return [
      ['', ...columns.map(({ name }) => name)],
      ...columns.map(({ name, values }, row) => [
        name,
        ...columns.slice(0, row + 1).map((other, col) => (work === correlate && col === row ? 1 : work(values, other.values)))
      ])
    ];
  }
  const correlate = (a, b) => together(a, b) / Math.sqrt(spread(a) * spread(b));
  const correlation = columns => {
    if (columns.some(({ values }) => !spread(values))) throw new Error('A column where every number is the same has no correlation.');
    return pairs(columns, correlate);
  };
  const covariance = columns => pairs(columns, (a, b) => together(a, b) / a.length);

  /* ---------- tests with two columns ---------- */
  const about = (a, b) => [
    ['', a.name, b.name],
    ['Mean', mean(a.values), mean(b.values)],
    ['Variance', variance(a.values), variance(b.values)],
    ['Count', a.values.length, b.values.length]
  ];
  function tTest(a, b, { kind, gap = 0, sure }) {
    needs([a, b], 2);
    const [n, m] = [a.values.length, b.values.length];
    const rows = about(a, b);
    const apart = mean(a.values) - mean(b.values) - gap;
    let [size, free] = [0, 0];
    if (kind === 'paired') {
      sameLength([a, b]);
      size = Math.sqrt(variance(a.values.map((value, at) => value - b.values[at])) / n);
      free = n - 1;
    } else if (kind === 'equal') {
      free = n + m - 2;
      const shared = (spread(a.values) + spread(b.values)) / free;
      rows.push(['Shared variance', shared]);
      size = Math.sqrt(shared * (1 / n + 1 / m));
    } else {
      const [one, two] = [variance(a.values) / n, variance(b.values) / m];
      size = Math.sqrt(one + two);
      free = (one + two) ** 2 / (one ** 2 / (n - 1) + two ** 2 / (m - 1));
    }
    if (!size) throw new Error('The numbers do not differ enough for this test.');
    const t = apart / size;
    return [
      ...rows,
      ['Difference to test', gap],
      ['Degrees of freedom', free],
      ['t', t],
      ['Chance, one side', tBoth(t, free) / 2],
      ['t needed, one side', tLimit(2 * (1 - sure), free)],
      ['Chance, both sides', tBoth(t, free)],
      ['t needed, both sides', tLimit(1 - sure, free)]
    ];
  }
  function zTest(a, b, { varianceA, varianceB, gap = 0, sure }) {
    needs([a, b], 1);
    if (!(varianceA > 0 && varianceB > 0)) throw new Error('Write the known variance of both columns.');
    const z = (mean(a.values) - mean(b.values) - gap) / Math.sqrt(varianceA / a.values.length + varianceB / b.values.length);
    const one = normalAbove(Math.abs(z));
    return [
      ['', a.name, b.name],
      ['Mean', mean(a.values), mean(b.values)],
      ['Known variance', varianceA, varianceB],
      ['Count', a.values.length, b.values.length],
      ['Difference to test', gap],
      ['z', z],
      ['Chance, one side', one],
      ['z needed, one side', limit(normalAbove, 1 - sure)],
      ['Chance, both sides', 2 * one],
      ['z needed, both sides', limit(normalAbove, (1 - sure) / 2)]
    ];
  }
  function fTest(a, b, { sure }) {
    needs([a, b], 2);
    if (!spread(b.values)) throw new Error(`Every number in “${b.name}” is the same.`);
    const [over, under] = [a.values.length - 1, b.values.length - 1];
    const f = variance(a.values) / variance(b.values);
    // Below 1 the other side is meant.
    const above = f >= 1;
    return [
      ...about(a, b),
      ['Degrees of freedom', over, under],
      ['F', f],
      ['Chance, one side', above ? fAbove(f, over, under) : 1 - fAbove(f, over, under)],
      ['F needed, one side', limit(value => fAbove(value, over, under), above ? 1 - sure : sure)]
    ];
  }

  /* ---------- analysis of variance ---------- */
  const HEADS = ['Where it comes from', 'Sum of squares', 'Degrees of freedom', 'Mean square', 'F', 'Chance', 'F needed'];
  function source(name, squares, free, error, errorFree, sure) {
    if (!(error > 0)) throw new Error('The numbers do not differ enough for this test.');
    const f = squares / free / (error / errorFree);
    return [name, squares, free, squares / free, f, fAbove(f, free, errorFree), limit(value => fAbove(value, free, errorFree), 1 - sure)];
  }
  function anova(columns, { sure }) {
    if (columns.length < 2) throw new Error('Choose at least two columns.');
    needs(columns, 2);
    const all = columns.flatMap(({ values }) => values);
    const within = sum(columns.map(({ values }) => spread(values)));
    const between = spread(all) - within;
    const [free, rest] = [columns.length - 1, all.length - columns.length];
    return [
      ['Group', 'Count', 'Sum', 'Mean', 'Variance'],
      ...columns.map(({ name, values }) => [name, values.length, sum(values), mean(values), variance(values)]),
      [],
      HEADS,
      source('Between groups', between, free, within, rest, sure),
      ['Within groups', within, rest, within / rest],
      ['Total', between + within, all.length - 1]
    ];
  }
  const columnOf = (grid, at) => grid.map(row => row[at]);
  function isGrid(grid, rows) {
    if (grid.length < rows || grid[0].length < 2 || grid.some(row => row.length !== grid[0].length || !row.every(Number.isFinite)))
      throw new Error('Choose a block of at least two rows and two columns with a number in every cell.');
  }
  function anovaTwo(grid, { sure }) {
    isGrid(grid, 2);
    const [down, across] = [grid.length, grid[0].length];
    const middle = mean(grid.flat());
    const rows = across * sum(grid.map(row => (mean(row) - middle) ** 2));
    const columns = down * sum(grid[0].map((_, at) => (mean(columnOf(grid, at)) - middle) ** 2));
    const total = spread(grid.flat());
    const error = total - rows - columns;
    const free = (down - 1) * (across - 1);
    return [
      HEADS,
      source('Rows', rows, down - 1, error, free, sure),
      source('Columns', columns, across - 1, error, free, sure),
      ['Error', error, free, error / free],
      ['Total', total, down * across - 1]
    ];
  }
  // Each group takes `repeats` rows.
  function anovaRepeated(grid, repeats, { sure }) {
    isGrid(grid, 4);
    if (!Number.isInteger(repeats) || repeats < 2 || grid.length % repeats || grid.length / repeats < 2)
      throw new Error('Every group needs the same number of rows, at least two, and there must be at least two groups.');
    const groups = Array.from({ length: grid.length / repeats }, (_, at) => grid.slice(at * repeats, (at + 1) * repeats));
    const across = grid[0].length;
    const middle = mean(grid.flat());
    const total = spread(grid.flat());
    const rows = across * repeats * sum(groups.map(group => (mean(group.flat()) - middle) ** 2));
    const columns = grid.length * sum(grid[0].map((_, at) => (mean(columnOf(grid, at)) - middle) ** 2));
    const within = sum(groups.flatMap(group => grid[0].map((_, at) => spread(columnOf(group, at)))));
    const both = total - within - rows - columns;
    const free = groups.length * across * (repeats - 1);
    return [
      HEADS,
      source('Rows', rows, groups.length - 1, within, free, sure),
      source('Columns', columns, across - 1, within, free, sure),
      source('Together', both, (groups.length - 1) * (across - 1), within, free, sure),
      ['Within', within, free, within / free],
      ['Total', total, grid.length * across - 1]
    ];
  }

  /* ---------- regression ---------- */
  function regression(y, xs, { sure }) {
    sameLength([y, ...xs]);
    const [n, k] = [y.values.length, xs.length];
    const free = n - k - 1;
    if (free < 1) throw new Error(`There are too few rows. ${k} column${k === 1 ? '' : 's'} need at least ${k + 2}.`);
    const middles = xs.map(({ values }) => mean(values));
    const sizes = xs.map(({ values }) => Math.sqrt(spread(values)) || 1);
    const tidy = xs.map(({ values }, at) => values.map(value => (value - middles[at]) / sizes[at]));
    const inverse = invert(tidy.map(a => tidy.map(b => sum(a.map((value, at) => value * b[at])))));
    if (!inverse) throw new Error('Two of these columns say the same thing, or every number in one is the same. Leave one out.');
    const centre = mean(y.values);
    const sides = tidy.map(a => sum(a.map((value, at) => value * (y.values[at] - centre))));
    const slopes = inverse.map((row, at) => sum(row.map((value, col) => value * sides[col])) / sizes[at]);
    const start = centre - sum(slopes.map((slope, at) => slope * middles[at]));
    const guess = y.values.map((_, row) => start + sum(slopes.map((slope, at) => slope * xs[at].values[row])));
    const missed = y.values.map((value, row) => value - guess[row]);
    const error = sum(missed.map(value => value ** 2));
    const total = spread(y.values);
    if (!total) throw new Error(`Every number in “${y.name}” is the same.`);
    const square = error / free;
    const startError = Math.sqrt(
      square * (1 / n + sum(inverse.map((row, a) => sum(row.map((value, b) => (value * middles[a] * middles[b]) / (sizes[a] * sizes[b]))))))
    );
    const far = tLimit(1 - sure, free);
    const line = (name, size, off) => [name, size, off, size / off, off ? tBoth(size / off, free) : 0, size - far * off, size + far * off];
    const share = 1 - error / total;
    const f = (total - error) / k / square;
    return [
      ['Regression of', y.name],
      ['R', Math.sqrt(Math.max(0, share))],
      ['R squared', share],
      ['Adjusted R squared', 1 - ((1 - share) * (n - 1)) / free],
      ['Standard error', Math.sqrt(square)],
      ['Count', n],
      [],
      HEADS.slice(0, 6),
      ['Regression', total - error, k, (total - error) / k, f, fAbove(f, k, free)],
      ['Left over', error, free, square],
      ['Total', total, n - 1],
      [],
      ['Column', 'Size', 'Standard error', 't', 'Chance', `Lowest (${percent(sure)})`, `Highest (${percent(sure)})`],
      line('Start', start, startError),
      ...xs.map(({ name }, at) => line(name, slopes[at], Math.sqrt(square * inverse[at][at]) / sizes[at])),
      [],
      ['Row', y.name, 'Worked out', 'Difference'],
      ...y.values.map((value, row) => [row + 1, value, guess[row], missed[row]])
    ];
  }
  function invert(given) {
    const size = given.length;
    const rows = given.map((row, at) => [...row, ...Array.from({ length: size }, (_, col) => Number(col === at))]);
    for (let col = 0; col < size; col += 1) {
      let best = col;
      for (let row = col + 1; row < size; row += 1) if (Math.abs(rows[row][col]) > Math.abs(rows[best][col])) best = row;
      if (Math.abs(rows[best][col]) < 1e-11) return null;
      [rows[col], rows[best]] = [rows[best], rows[col]];
      const lead = rows[col][col];
      rows[col] = rows[col].map(value => value / lead);
      rows.forEach((row, at) => {
        if (at === col) return;
        const times = row[col];
        rows[at] = row.map((value, place) => value - times * rows[col][place]);
      });
    }
    return rows.map(row => row.slice(size));
  }

  /* ---------- rows of numbers ---------- */
  function moving(values, size) {
    if (!Number.isInteger(size) || size < 2 || size > values.length) throw new Error(`Choose between 2 and ${values.length} numbers for each average.`);
    return values.map((_, at) => (at < size - 1 ? null : mean(values.slice(at - size + 1, at + 1))));
  }
  function smoothing(values, damping) {
    if (!(damping >= 0 && damping < 1)) throw new Error('Damping is a number from 0 up to 1, for example 0.3.');
    const made = [null];
    for (let at = 1; at < values.length; at += 1) made.push(at === 1 ? values[0] : (1 - damping) * values[at - 1] + damping * made[at - 1]);
    return made;
  }
  function rank({ name, values }) {
    needs([{ name, values }], 2);
    const sorted = values.toSorted((a, b) => a - b);
    const rows = values.map((value, at) => {
      const below = sorted.findIndex(item => item >= value);
      return [at + 1, value, values.filter(other => other > value).length + 1, below / (values.length - 1)];
    });
    return [['Place in the list', name, 'Rank', 'Percent'], ...rows.sort((a, b) => a[2] - b[2] || a[0] - b[0])];
  }
  function histogram(values, edges) {
    const limits = edges?.length ? edges.toSorted((a, b) => a - b) : usualEdges(values);
    let before = 0;
    const rows = [...limits, Infinity].map((edge, at) => {
      const count = values.filter(value => value <= edge && (at === 0 || value > limits[at - 1])).length;
      before += count;
      return [edge === Infinity ? 'More' : edge, count, before / values.length];
    });
    return [['Up to', 'How many', 'Share so far'], ...rows];
  }
  function usualEdges(values) {
    const [low, high] = [bottom(values), top(values)];
    const count = Math.max(1, Math.ceil(Math.sqrt(values.length)));
    if (low === high) return [low];
    return Array.from({ length: count }, (_, at) => Number((low + ((high - low) * (at + 1)) / count).toPrecision(12)));
  }
  function fourier(values, back = false) {
    const n = values.length;
    if (n < 2 || n > 4096 || n & (n - 1)) throw new Error('This needs 2, 4, 8, 16 … up to 4,096 numbers.');
    const turn = ((back ? 2 : -2) * Math.PI) / n;
    return values.map((_, wave) => {
      const parts = values.reduce(
        ([re, im], value, at) => {
          const angle = turn * ((wave * at) % n);
          return [re + value * Math.cos(angle), im + value * Math.sin(angle)];
        },
        [0, 0]
      );
      return back ? parts.map(part => part / n) : parts;
    });
  }
  function sample(values, { every, count }, dice = Math.random) {
    if (every !== undefined) {
      if (!Number.isInteger(every) || every < 1 || every > values.length) throw new Error(`Choose a step between 1 and ${values.length}.`);
      return values.filter((_, at) => (at + 1) % every === 0);
    }
    if (!Number.isInteger(count) || count < 1 || count > 100000) throw new Error('Choose between 1 and 100,000 numbers.');
    return Array.from({ length: count }, () => values[Math.floor(dice() * values.length)]);
  }
  function random({ kind, count, low = 0, high = 1, mean: middle = 0, spread: size = 1, chance = 0.5 }, dice = Math.random) {
    if (!Number.isInteger(count) || count < 1 || count > 100000) throw new Error('Choose between 1 and 100,000 numbers.');
    const make = {
      even: () => {
        if (!(high > low)) throw new Error('The highest number must be more than the lowest.');
        return () => low + dice() * (high - low);
      },
      normal: () => {
        if (!(size > 0)) throw new Error('The standard deviation must be more than 0.');
        return () => middle + size * Math.sqrt(-2 * Math.log(1 - dice())) * Math.cos(2 * Math.PI * dice());
      },
      yesno: () => {
        if (!(chance >= 0 && chance <= 1)) throw new Error('A chance is a number from 0 to 1.');
        return () => Number(dice() < chance);
      },
      poisson: () => {
        if (!(middle > 0 && middle <= 500)) throw new Error('The mean must be more than 0, and at most 500.');
        return () => {
          const stop = Math.exp(-middle);
          let found = 0;
          for (let left = dice(); left > stop; left *= dice()) found += 1;
          return found;
        };
      }
    }[kind]();
    return Array.from({ length: count }, make);
  }

  return Object.freeze({
    describe,
    correlation,
    covariance,
    tTest,
    zTest,
    fTest,
    anova,
    anovaTwo,
    anovaRepeated,
    regression,
    moving,
    smoothing,
    rank,
    histogram,
    fourier,
    sample,
    random
  });
});
