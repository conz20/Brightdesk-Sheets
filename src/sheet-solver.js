// Solver: finds the values of several cells that make one answer as large, as small or as close to a number as possible, within limits.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetSolver = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const CLOSE = 1e-7;
  const MOST_CELLS = 60;
  const sizeOf = value => Math.max(1, Math.abs(value));
  const isNear = (a, b, within = CLOSE) => Math.abs(a - b) <= within * Math.max(sizeOf(a), sizeOf(b));
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  // Always the same "random" numbers, so the same question has the same answer.
  function dice(seed) {
    let now = seed;
    return () => {
      now = (now + 0x6d2b79f5) | 0;
      let mixed = Math.imul(now ^ (now >>> 15), 1 | now);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- straight-line questions: the simplex method ---------- */
  // Makes cost · x as small as possible, with rows { parts, sign, limit } and every x between low and high.
  function simplex(cost, rows, lows, highs) {
    const { length: count } = cost;
    // Every column is zero or more: x = low + a, or x = a − b without a lowest value.
    const columns = [];
    for (let at = 0; at < count; at += 1) {
      columns.push({ at, way: 1 });
      if (lows[at] === -Infinity) columns.push({ at, way: -1 });
    }
    const base = lows.map(low => (low === -Infinity ? 0 : low));
    const all = rows.map(({ parts, sign, limit }) => ({
      parts,
      sign,
      limit: limit - dot(parts, base)
    }));
    highs.forEach((high, at) => {
      if (high !== Infinity)
        all.push({
          parts: cost.map((_, index) => (index === at ? 1 : 0)),
          sign: '<=',
          limit: high - base[at]
        });
    });
    const table = [];
    const basis = [];
    let width = columns.length;
    const slack = all.map(({ sign }) => (sign === '=' ? null : width++));
    const helpers = [];
    all.forEach(({ parts, sign, limit }, index) => {
      const flip = limit < 0 ? -1 : 1;
      const line = columns.map(({ at, way }) => parts[at] * way * flip);
      line.length = width;
      line.fill(0, columns.length);
      const extra = (sign === '<=' ? 1 : -1) * flip;
      if (slack[index] !== null) line[slack[index]] = extra;
      table.push({ line, right: limit * flip });
      if (slack[index] !== null && extra === 1) basis.push(slack[index]);
      else {
        basis.push(null);
        helpers.push(index);
      }
    });
    for (const index of helpers) {
      table.forEach((row, at) => row.line.push(at === index ? 1 : 0));
      basis[index] = width;
      width += 1;
    }
    const firstHelper = width - helpers.length;

    function run(prices, usable) {
      const score = prices.slice();
      let total = 0;
      table.forEach(({ line, right }, row) => {
        const price = prices[basis[row]];
        if (!price) return;
        for (let at = 0; at < width; at += 1) score[at] -= price * line[at];
        total += price * right;
      });
      for (let turn = 0; turn < 20000; turn += 1) {
        // The largest gain first. After many turns the first gain, so it can never go round in circles.
        let enter = -1;
        for (let at = 0; at < usable; at += 1) {
          if (score[at] >= -1e-9) continue;
          if (enter < 0 || (turn < 5000 && score[at] < score[enter])) enter = at;
          if (turn >= 5000) break;
        }
        if (enter < 0) return total;
        let leave = -1;
        let least = Infinity;
        table.forEach(({ line, right }, row) => {
          if (line[enter] <= 1e-9) return;
          const ratio = right / line[enter];
          if (ratio < least - 1e-12 || (Math.abs(ratio - least) <= 1e-12 && basis[row] < basis[leave])) {
            least = ratio;
            leave = row;
          }
        });
        if (leave < 0) return -Infinity;
        turnOver(leave, enter);
        const price = score[enter];
        for (let at = 0; at < width; at += 1) score[at] -= price * table[leave].line[at];
        total += price * table[leave].right;
      }
      return null;
    }
    function turnOver(leave, enter) {
      const pivot = table[leave];
      const part = pivot.line[enter];
      pivot.line = pivot.line.map(value => value / part);
      pivot.right /= part;
      table.forEach((row, index) => {
        if (index === leave || !row.line[enter]) return;
        const times = row.line[enter];
        row.line = row.line.map((value, at) => value - times * pivot.line[at]);
        row.right -= times * pivot.right;
      });
      basis[leave] = enter;
    }

    if (helpers.length) {
      const start = run(
        Array.from({ length: width }, (_, at) => (at >= firstHelper ? 1 : 0)),
        width
      );
      const most = all.reduce((high, { limit }) => Math.max(high, Math.abs(limit)), 1);
      if (start === null || start > 1e-7 * most) return { state: 'none' };
      // A helper that is still in use is zero. It is swapped for a real column when there is one.
      basis.forEach((used, row) => {
        if (used < firstHelper) return;
        const other = table[row].line.findIndex((value, at) => at < firstHelper && Math.abs(value) > 1e-9);
        if (other >= 0) turnOver(row, other);
      });
    }
    const prices = Array.from({ length: width }, (_, at) => (at < columns.length ? cost[columns[at].at] * columns[at].way : 0));
    const best = run(prices, firstHelper);
    if (best === -Infinity) return { state: 'endless' };
    if (best === null) return { state: 'none' };
    const values = base.slice();
    basis.forEach((used, row) => {
      if (used < columns.length) values[columns[used].at] += columns[used].way * table[row].right;
    });
    return { state: 'found', values, cost: dot(cost, values) };
  }
  // Whole numbers: the question is cut in two around every value that is not whole.
  function wholeSimplex(cost, rows, lows, highs, isWhole) {
    let best = { state: 'none', cost: Infinity };
    let left = 4000;
    const open = [{ lows, highs }];
    while (open.length && left > 0) {
      left -= 1;
      const now = open.pop();
      const answer = simplex(cost, rows, now.lows, now.highs);
      if (answer.state === 'endless') return answer;
      if (answer.state !== 'found' || answer.cost >= best.cost - 1e-9) continue;
      const broken = answer.values.findIndex((value, at) => isWhole[at] && Math.abs(value - Math.round(value)) > 1e-6);
      if (broken < 0) {
        best = {
          ...answer,
          values: answer.values.map((value, at) => (isWhole[at] ? Math.round(value) : value))
        };
        continue;
      }
      const down = Math.floor(answer.values[broken]);
      open.push({ lows: now.lows.with(broken, down + 1), highs: now.highs }, { lows: now.lows, highs: now.highs.with(broken, down) });
    }
    return best;
  }

  // The straight-line form of the question, or null when an answer bends.
  function straighten(work, start, sides) {
    const { length: count } = start;
    const at = work(start);
    if (!at) return null;
    const steps = start.map((_, index) => work(start.with(index, start[index] + 1)));
    if (steps.some(step => !step)) return null;
    const line = read => {
      const parts = steps.map(step => read(step) - read(at));
      return { parts, rest: read(at) - dot(parts, start) };
    };
    const lines = [line(({ goal }) => goal), ...sides.map((_, index) => line(({ gaps }) => gaps[index]))];
    const random = dice(7);
    for (let round = 0; round < 4; round += 1) {
      const point = Array.from({ length: count }, (_, index) => start[index] + (random() - 0.4) * 20 * (round + 1));
      const real = work(point);
      if (!real) return null;
      const all = [real.goal, ...real.gaps];
      if (lines.some(({ parts, rest }, index) => !isNear(dot(parts, point) + rest, all[index], 1e-6))) return null;
    }
    return lines;
  }

  /* ---------- every other question ---------- */
  function search(work, { start, lows, highs, isWhole, sides, target }, until) {
    const { length: count } = start;
    const random = dice(11);
    const range = start.map((value, at) => {
      const far = 10 * Math.abs(value) + 100;
      return [
        lows[at] === -Infinity ? Math.min(value, highs[at] === Infinity ? value : highs[at]) - far : lows[at],
        highs[at] === Infinity ? Math.max(value, lows[at] === -Infinity ? value : lows[at]) + far : highs[at]
      ];
    });
    const within = values => values.map((value, at) => Math.min(highs[at], Math.max(lows[at], isWhole[at] ? Math.round(value) : value)));
    let tries = 0;
    const gapOf = (gap, sign) => (sign === '=' ? Math.abs(gap) : sign === '<=' ? Math.max(0, gap) : Math.max(0, -gap));
    function look(values) {
      tries += 1;
      const point = within(values);
      const real = work(point);
      if (!real) return { values: point, goal: Infinity, missed: Infinity, gaps: null };
      const missed = sides.reduce((sum, { sign }, index) => sum + gapOf(real.gaps[index], sign) / real.sizes[index], 0);
      return {
        values: point,
        goal: target(real.goal),
        missed: missed < 1e-9 ? 0 : missed,
        gaps: real.gaps,
        sizes: real.sizes
      };
    }
    // Inside the limits comes first, and then the better answer.
    const better = (a, b) => (a.missed !== b.missed ? a.missed < b.missed : a.goal < b.goal);
    const isOver = () => Date.now() > until;

    // Many guesses that learn from each other find the right neighbourhood, also when the answer jumps.
    const many = Math.min(60, 10 + count * 6);
    let herd = [look(start), ...Array.from({ length: many - 1 }, () => look(range.map(([low, high]) => low + random() * (high - low))))];
    const pick = () => herd[Math.floor(random() * many)];
    for (let round = 0; round < 160 && !isOver(); round += 1) {
      const leader = herd.reduce((a, b) => (better(b, a) ? b : a));
      herd = herd.map(one => {
        const [a, b] = [pick(), pick()];
        const from = random() < 0.5 ? leader : pick();
        const sure = Math.floor(random() * count);
        const next = one.values.map((value, at) =>
          at === sure || random() < 0.85 ? from.values[at] + (0.4 + random() * 0.5) * (a.values[at] - b.values[at]) : value
        );
        const made = look(next);
        return better(made, one) ? made : one;
      });
    }
    let best = herd.reduce((a, b) => (better(b, a) ? b : a));

    // Walks downhill from a good place, with a growing price for every limit that is broken.
    function walk(from) {
      const free = isWhole.map(whole => !whole);
      let here = from;
      const weights = sides.map(() => 0);
      let price = 10;
      const worth = seen => {
        if (!seen.gaps) return Infinity;
        return (
          seen.goal +
          sides.reduce((sum, { sign }, index) => {
            const gap = (sign === '>=' ? -1 : 1) * (seen.gaps[index] / seen.sizes[index]);
            const pressed = sign === '=' ? gap : Math.max(gap, -weights[index] / price);
            return sum + weights[index] * pressed + (price / 2) * pressed * pressed;
          }, 0)
        );
      };
      for (let turn = 0; turn < 12 && !isOver(); turn += 1) {
        let shape = start.map((_, row) => start.map((__, col) => (row === col ? 1 : 0)));
        let slope = null;
        for (let step = 0; step < 60 && !isOver(); step += 1) {
          const now = worth(here);
          const next = here.values.map((value, at) => {
            if (!free[at]) return 0;
            const little = 1e-5 * sizeOf(value);
            const up = worth(look(here.values.with(at, value + little)));
            const down = worth(look(here.values.with(at, value - little)));
            const real = Math.min(highs[at], value + little) - Math.max(lows[at], value - little);
            return Number.isFinite(up) && Number.isFinite(down) && real > 0 ? (up - down) / real : 0;
          });
          slope = next;
          let way = shape.map(row => -dot(row, slope));
          way = way.map((part, at) => ((here.values[at] <= lows[at] && part < 0) || (here.values[at] >= highs[at] && part > 0) ? 0 : part));
          if (dot(way, slope) >= 0)
            way = slope.map((part, at) => ((here.values[at] <= lows[at] && part > 0) || (here.values[at] >= highs[at] && part < 0) ? 0 : -part));
          if (Math.sqrt(dot(way, way)) < 1e-10) break;
          let far = 1;
          let found = null;
          for (let cut = 0; cut < 40; cut += 1) {
            const seen = look(here.values.map((value, at) => value + way[at] * far));
            if (worth(seen) < now - 1e-4 * far * Math.abs(dot(way, slope)) || (cut > 30 && worth(seen) < now)) {
              found = seen;
              break;
            }
            far /= 2;
          }
          if (!found) break;
          const moved = found.values.map((value, at) => value - here.values[at]);
          const after = found.values.map((value, at) => {
            if (!free[at]) return 0;
            const little = 1e-5 * sizeOf(value);
            return (worth(look(found.values.with(at, value + little))) - worth(look(found.values.with(at, value - little)))) / (2 * little);
          });
          const turned = after.map((value, at) => value - slope[at]);
          const along = dot(moved, turned);
          if (along > 1e-12 && turned.every(Number.isFinite)) {
            const bent = shape.map(row => dot(row, turned));
            const times = 1 + dot(turned, bent) / along;
            shape = shape.map((row, r) => row.map((value, c) => value + (times * moved[r] * moved[c] - bent[r] * moved[c] - moved[r] * bent[c]) / along));
          } else shape = shape.map((row, r) => row.map((_, c) => (r === c ? 1 : 0)));
          const gain = now - worth(found);
          here = found;
          if (gain < 1e-13 * sizeOf(now)) break;
        }
        if (!sides.length || !here.gaps) break;
        sides.forEach(({ sign }, index) => {
          const gap = (sign === '>=' ? -1 : 1) * (here.gaps[index] / here.sizes[index]);
          weights[index] = sign === '=' ? weights[index] + price * gap : Math.max(0, weights[index] + price * gap);
        });
        if (here.missed < 1e-9 && turn > 3) break;
        price *= 4;
      }
      return here;
    }
    const isGood = seen => seen.missed <= 1e-6;
    if (isWhole.some(whole => !whole)) {
      for (const from of [look(start), best]) {
        const seen = walk(from);
        if (isGood(seen) && (!isGood(best) || seen.goal < best.goal)) best = { ...seen, missed: 0 };
      }
    }
    // Small steps at the end, for whole numbers and for answers that jump.
    for (let step = 8; step >= (isWhole.every(Boolean) ? 1 : 1e-7) && !isOver();) {
      let isMoved = false;
      for (let at = 0; at < count; at += 1) {
        for (const way of [-1, 1]) {
          const seen = look(best.values.with(at, best.values[at] + way * (isWhole[at] ? Math.max(1, Math.round(step)) : step)));
          if (better(seen, best)) {
            best = seen;
            isMoved = true;
          }
        }
      }
      if (!isMoved) step /= 2;
    }
    return { best, tries, isGood: isGood(best) };
  }

  // `work(values)` answers with { goal, gaps, sizes }: a gap is the left side of a limit minus its right side. It answers null for a mistake.
  function solve({ work, start, aim, goal = 0, sides = [], lows, highs, whole = [], seconds = 8 }) {
    const { length: count } = start;
    if (!count) throw new Error('Choose at least one cell that may change.');
    if (count > MOST_CELLS) throw new Error(`Solver can change up to ${MOST_CELLS} cells.`);
    const low = start.map((_, at) => (whole[at] ? Math.ceil(lows?.[at] ?? -Infinity) : (lows?.[at] ?? -Infinity)));
    const high = start.map((_, at) => (whole[at] ? Math.floor(highs?.[at] ?? Infinity) : (highs?.[at] ?? Infinity)));
    if (low.some((value, at) => value > high[at])) return { state: 'none' };
    const isWhole = start.map((_, at) => whole[at] === true);
    const safe = values => {
      const real = work(values);
      return real && [real.goal, ...real.gaps].every(Number.isFinite) ? { sizes: real.gaps.map(() => 1), ...real } : null;
    };
    const lines = straighten(safe, start, sides);
    if (lines) {
      const [main, ...others] = lines;
      const rows = others.map(({ parts, rest }, index) => ({
        parts,
        sign: sides[index].sign,
        limit: -rest
      }));
      if (aim === 'value') rows.push({ parts: main.parts, sign: '=', limit: goal - main.rest });
      const cost = main.parts.map(part => (aim === 'max' ? -part : aim === 'min' ? part : 0));
      const answer = isWhole.some(Boolean) ? wholeSimplex(cost, rows, low, high, isWhole) : simplex(cost, rows, low, high);
      if (answer.state !== 'found') return { state: answer.state, way: 'straight' };
      return {
        state: 'found',
        way: 'straight',
        values: answer.values.map(value => Number(value.toPrecision(13)) || 0)
      };
    }
    const target = {
      max: value => -value,
      min: value => value,
      value: value => (value - goal) ** 2
    }[aim];
    const found = search(safe, { start, lows: low, highs: high, isWhole, sides, target }, Date.now() + seconds * 1000);
    if (!found.isGood || !Number.isFinite(found.best.goal)) return { state: 'none', way: 'search' };
    const isReached = aim !== 'value' || found.best.goal <= (1e-5 * sizeOf(goal)) ** 2;
    if (!isReached) return { state: 'none', way: 'search' };
    return {
      state: 'found',
      way: 'search',
      values: found.best.values.map(value => Number(value.toPrecision(10)) || 0)
    };
  }

  return Object.freeze({ MOST_CELLS, simplex, solve });
});
