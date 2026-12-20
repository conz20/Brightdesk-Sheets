// Carries a row of numbers on into the future, with its trend and its seasons (triple exponential smoothing, as Excel's forecast sheet).
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetForecast = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const sum = list => list.reduce((total, value) => total + value, 0);
  const mean = list => sum(list) / list.length;

  // Dates or numbers with the same step between them. Months and years count as equal steps too.
  function readSteps(times) {
    if (times.length < 3) throw new Error('A forecast needs at least three dates and numbers.');
    const gaps = times.slice(1).map((time, index) => time - times[index]);
    if (gaps.some(gap => !(gap > 0))) throw new Error('The dates must go up, one after the other.');
    const dateOf = serial => new Date(Math.round((serial - 25569) * 86400000));
    const parts = times.map(time => dateOf(time)).map(date => [date.getUTCFullYear() * 12 + date.getUTCMonth(), date.getUTCDate()]);
    const months = parts.slice(1).map(([month], index) => month - parts[index][0]);
    const isEnd = ([month, day]) => day === new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).getUTCDate();
    const isMonthly =
      gaps.every(gap => gap >= 28) &&
      months.every(step => step === months[0] && step > 0) &&
      (parts.every(([, day]) => day === parts[0][1]) || parts.every(isEnd));
    if (isMonthly) {
      const [last, day] = parts.at(-1);
      const ends = parts.every(isEnd) && !parts.every(([, one]) => one === parts[0][1] && one < 29);
      return {
        kind: 'months',
        size: months[0],
        after: count => {
          const month = last + months[0] * count;
          const most = new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).getUTCDate();
          return Date.UTC(Math.floor(month / 12), month % 12, ends ? most : Math.min(day, most)) / 86400000 + 25569;
        }
      };
    }
    const size = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)];
    const isEven = gaps.every(gap => Math.abs(gap - size) <= size * 0.3);
    if (!isEven) throw new Error('The steps between the dates are not the same size.');
    return {
      kind: 'steps',
      size,
      after: count => times.at(-1) + size * count
    };
  }

  // How many steps a season has, or 1 when nothing comes back.
  function findSeason(values) {
    const { length: count } = values;
    const middle = (count - 1) / 2;
    const slope = sum(values.map((value, at) => (at - middle) * value)) / sum(values.map((_, at) => (at - middle) ** 2));
    const level = mean(values);
    const flat = values.map((value, at) => value - level - slope * (at - middle));
    const size = sum(flat.map(value => value * value));
    if (size < 1e-9 * Math.max(1, sum(values.map(value => value * value)))) return 1;
    const likeness = gap => sum(flat.slice(gap).map((value, at) => value * flat[at])) / size;
    let best = { gap: 1, like: 0 };
    for (let gap = 2; gap <= Math.min(Math.floor(count / 2), 60); gap += 1) {
      const like = (likeness(gap) * count) / (count - gap);
      const isTop = likeness(gap) >= likeness(gap - 1) && likeness(gap) >= (gap + 1 < count ? likeness(gap + 1) : -1);
      if (isTop && like > best.like + 0.05) best = { gap, like };
    }
    return best.like > 0.5 ? best.gap : 1;
  }

  function smooth(values, season, [alpha, beta, gamma]) {
    const hasSeason = season > 1;
    let level;
    let trend;
    let seasons = [];
    if (hasSeason) {
      const [first, second] = [values.slice(0, season), values.slice(season, 2 * season)];
      trend = (mean(second) - mean(first)) / season;
      level = mean(first) + (trend * (season - 1)) / 2 - trend * (season - 1);
      seasons = first.map((value, at) => value - (level + trend * at));
      const rest = mean(seasons);
      seasons = seasons.map(value => value - rest);
      level += rest - trend;
    } else {
      trend = values.length > 3 ? (values[3] - values[0]) / 3 : values[1] - values[0];
      level = values[0] - trend;
    }
    const misses = values.map((value, at) => {
      const part = hasSeason ? seasons[at % season] : 0;
      const miss = value - (level + trend + part);
      const next = level + trend + alpha * miss;
      trend += alpha * beta * miss;
      level = next;
      if (hasSeason) seasons[at % season] = part + gamma * (1 - alpha) * miss;
      return miss;
    });
    return {
      level,
      trend,
      seasons,
      misses,
      size: sum(misses.map(miss => miss * miss))
    };
  }
  function tune(values, season) {
    let best = { size: Infinity, parts: [0.5, 0.1, 0.1] };
    const look = parts => {
      const { size } = smooth(values, season, parts);
      if (size < best.size) best = { size, parts };
    };
    const ladder = [0.02, 0.15, 0.35, 0.6, 0.85, 0.98];
    for (const alpha of ladder) for (const beta of [0.001, ...ladder]) for (const gamma of season > 1 ? [0.001, ...ladder] : [0]) look([alpha, beta, gamma]);
    for (let step = 0.1; step > 0.0005; step /= 2) {
      for (let again = true; again;) {
        const { size, parts } = best;
        for (let at = 0; at < (season > 1 ? 3 : 2); at += 1)
          for (const way of [-step, step]) look(parts.with(at, Math.min(0.999, Math.max(0.0001, parts[at] + way))));
        again = best.size < size * (1 - 1e-9);
      }
    }
    return best.parts;
  }
  // How many times the usual miss the real number may lie away. 0.95 is about 1.96.
  function widthFor(sure) {
    const part = (1 + sure) / 2;
    const t = Math.sqrt(-2 * Math.log(1 - part));
    const start = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3);
    // Two steps closer, with the bell curve itself.
    const bell = x => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
    const under = x => {
      let total = x;
      let term = x;
      for (let n = 1; n < 200; n += 1) {
        term *= (-x * x * (2 * n - 1)) / (2 * n * (2 * n + 1));
        total += term;
        if (Math.abs(term) < 1e-16) break;
      }
      return 0.5 + total / Math.sqrt(2 * Math.PI);
    };
    return [0, 1].reduce(x => x - (under(x) - part) / bell(x), start);
  }

  function forecast(values, { count, season = 0, sure = 0.95 }) {
    if (values.length < 3) throw new Error('A forecast needs at least three numbers.');
    if (!(sure > 0 && sure < 1)) throw new Error('Choose a certainty between 1 and 99 percent.');
    if (season > 1 && values.length < 2 * season) throw new Error(`A season of ${season} steps needs at least ${2 * season} numbers.`);
    const used = season || findSeason(values);
    const parts = tune(values, used);
    const { level, trend, seasons, size } = smooth(values, used, parts);
    const [alpha, beta, gamma] = [parts[0], parts[0] * parts[1], parts[2] * (1 - parts[0])];
    const spread = Math.sqrt(size / Math.max(1, values.length - (used > 1 ? 3 : 2)));
    const times = widthFor(sure);
    let grown = 0;
    const points = Array.from({ length: count }, (_, index) => {
      const ahead = index + 1;
      if (index) grown += (alpha + beta * index + (used > 1 && index % used === 0 ? gamma : 0)) ** 2;
      const value = level + trend * ahead + (used > 1 ? seasons[(values.length + index) % used] : 0);
      const far = times * spread * Math.sqrt(1 + grown);
      return { value, low: value - far, high: value + far };
    });
    return { season: used, points };
  }

  return Object.freeze({ readSteps, findSeason, widthFor, forecast });
});
