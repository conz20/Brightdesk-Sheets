// Radar, stock, treemap, sunburst, funnel, waterfall, histogram and box charts.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetMoreCharts = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const TYPES = [
    ['radar', 'Radar'],
    ['stock', 'Stock'],
    ['treemap', 'Treemap'],
    ['sunburst', 'Sunburst'],
    ['funnel', 'Funnel'],
    ['waterfall', 'Waterfall'],
    ['histogram', 'Histogram'],
    ['box', 'Box and whiskers']
  ];
  const IDS = new Set(TYPES.map(([id]) => id));
  const isNumber = value => typeof value === 'number' && Number.isFinite(value);
  const isBlank = value => value === '' || value === null || value === undefined;
  const least = list => list.reduce((a, b) => Math.min(a, b), Infinity);
  const most = list => list.reduce((a, b) => Math.max(a, b), -Infinity);

  /* ---------- sums ---------- */
  function waterfall(values, totals = []) {
    let sum = 0;
    return values.map((value, at) => {
      const amount = isNumber(value) ? value : 0;
      // -1 is the last one, also when rows are added later.
      if (totals.includes(at) || totals.includes(at - values.length)) {
        sum = amount;
        return { from: 0, to: amount, kind: 'total' };
      }
      const from = sum;
      sum = Number((sum + amount).toPrecision(12));
      return { from, to: sum, kind: amount < 0 ? 'down' : 'up' };
    });
  }
  const tidy = value => Number(value.toPrecision(10)) || 0;
  // Without a wish, the width of a group follows how far the numbers lie apart.
  function histogram(numbers, wish) {
    if (!numbers.length) return [];
    const [low, high] = [least(numbers), most(numbers)];
    if (low === high) return [{ from: low, to: low + 1, count: numbers.length }];
    let [from, step, many] = [low, (high - low) / (wish || 1), wish];
    if (!wish) {
      const mean = numbers.reduce((a, b) => a + b, 0) / numbers.length;
      const spread = Math.sqrt(numbers.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, numbers.length - 1));
      const rough = Math.max((3.49 * spread) / Math.cbrt(numbers.length), (high - low) / 50);
      const power = 10 ** Math.floor(Math.log10(rough));
      step = [1, 2, 5, 10].find(part => part * power >= rough * 0.75) * power;
      from = Math.floor(low / step + 1e-9) * step;
      many = Math.max(1, Math.ceil((high - from) / step - 1e-9));
    }
    const bins = Array.from({ length: many }, (_, at) => ({
      from: tidy(from + at * step),
      to: tidy(from + (at + 1) * step),
      count: 0
    }));
    // A number on a line belongs to the group that ends there.
    for (const value of numbers) bins[Math.min(many - 1, Math.max(0, Math.ceil((value - from) / step - 1e-9) - 1))].count += 1;
    return bins;
  }
  function boxOf(numbers) {
    if (!numbers.length) return null;
    const sorted = numbers.toSorted((a, b) => a - b);
    const spot = part => {
      const at = Math.min(sorted.length, Math.max(1, part * (sorted.length + 1)));
      const below = sorted[Math.floor(at) - 1];
      return below + ((sorted[Math.ceil(at) - 1] ?? below) - below) * (at % 1);
    };
    const [low, middle, high] = [0.25, 0.5, 0.75].map(spot);
    const room = (high - low) * 1.5;
    const inside = sorted.filter(value => value >= low - room && value <= high + room);
    return {
      low,
      middle,
      high,
      from: Math.min(inside[0], low),
      to: Math.max(inside.at(-1), high),
      mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
      outside: sorted.filter(value => value < low - room || value > high + room)
    };
  }

  /* ---------- groups inside groups ---------- */
  // The columns before the numbers are the names. Answers with where they are, too, for other programs' files.
  function arrangeTree(range, valueAt) {
    const columns = [];
    const ofColumn = col => {
      const values = [];
      for (let row = range.top; row <= range.bottom; row += 1) values.push(valueAt(row, col));
      return values;
    };
    for (let col = range.left; col <= range.right; col += 1) columns.push(ofColumn(col));
    const isAmounts = values => values.slice(1).some(isNumber) && values.slice(1).every(value => isNumber(value) || isBlank(value));
    const only = columns.length > 1 && range.top === range.bottom;
    let amount = columns.findIndex((values, at) => (at || columns.length === 1) && (only ? values.some(isNumber) : isAmounts(values)));
    if (amount < 0) amount = columns.findIndex(values => values.some(isNumber));
    if (amount < 0) return null;
    const hasHead = range.bottom > range.top && !isNumber(columns[amount][0]);
    return {
      names: columns.slice(0, amount),
      amounts: columns[amount],
      amount,
      first: hasHead ? 1 : 0
    };
  }
  function readTree(range, valueAt) {
    const top = { name: '', value: 0, children: [], depth: 0 };
    const found = arrangeTree(range, valueAt);
    if (!found) return top;
    const { names, amounts, first } = found;
    const before = names.map(() => '');
    for (let row = first; row < amounts.length; row += 1) {
      const line = names.map(values => (isBlank(values[row]) ? '' : String(values[row])));
      const last = line.findLastIndex(Boolean);
      const path = names.length ? line.slice(0, last + 1).map((name, at) => name || before[at]) : [String(row - first + 1)];
      path.forEach((name, at) => (before[at] = name));
      const value = amounts[row];
      if (!isNumber(value) || value <= 0 || !path.length) continue;
      top.value += value;
      top.depth = Math.max(top.depth, path.length);
      let spot = top;
      for (const name of path) {
        let next = spot.children.find(child => child.name === name);
        if (!next) spot.children.push((next = { name, value: 0, children: [] }));
        next.value += value;
        spot = next;
      }
    }
    return top;
  }
  // Tiles as near to squares as they can be, the largest first.
  function tiles(items, { x, y, width, height }) {
    const list = items.filter(item => item.value > 0).toSorted((a, b) => b.value - a.value);
    const total = list.reduce((sum, item) => sum + item.value, 0);
    const scale = (width * height) / (total || 1);
    const made = [];
    let room = { x, y, width, height };
    let line = [];
    const worst = (some, side) => {
      const sum = some.reduce((all, item) => all + item.value * scale, 0);
      const deep = sum / side;
      return most(some.map(item => Math.max((item.value * scale) / deep / deep, (deep * deep) / (item.value * scale))));
    };
    const lay = () => {
      const isWide = room.width >= room.height;
      const side = isWide ? room.height : room.width;
      const deep = line.reduce((all, item) => all + item.value * scale, 0) / side;
      let along = isWide ? room.y : room.x;
      for (const item of line) {
        const long = (item.value * scale) / deep;
        made.push(isWide ? { item, x: room.x, y: along, width: deep, height: long } : { item, x: along, y: room.y, width: long, height: deep });
        along += long;
      }
      room = isWide ? { ...room, x: room.x + deep, width: room.width - deep } : { ...room, y: room.y + deep, height: room.height - deep };
      line = [];
    };
    for (const item of list) {
      const side = Math.min(room.width, room.height);
      if (line.length && worst([...line, item], side) > worst(line, side)) lay();
      line.push(item);
    }
    if (line.length) lay();
    return made;
  }

  /* ---------- drawing ---------- */
  // What the legend shows, or nothing when the names are in the drawing itself.
  function keysOf(chart, { series }) {
    if (chart.type === 'waterfall') return [['Up', 5], ['Down', 7], ...(chart.totals?.length ? [['Total', 0]] : [])];
    if (['radar', 'box'].includes(chart.type) && series.length > 1) return series.map(({ name }, at) => [name, at]);
    return [];
  }
  const SURFACE = 'var(--chart-surface, #ffffff)';
  const INK = 'fill="var(--chart-ink, #191919)"';
  const QUIET = 'fill="var(--chart-quiet, #666666)"';

  // `kit` holds the small helpers of sheet-charts.js, `room` is the place between the title and the legend.
  function draw(kit, chart, data, room) {
    const { colour, text, tip, short, say, round, niceScale } = kit;
    const { categories, series } = data;
    const parts = [];
    const first = series[0];
    const onFill = index => `fill="${index % 8 === 3 ? '#0b0b0b' : '#ffffff'}"`;
    const missing = words => text((room.left + room.right) / 2, (room.top + room.bottom) / 2, words, `${QUIET} text-anchor="middle" font-size="13"`);
    const wide = room.right - room.left;

    // Lines for the amounts and names along the bottom.
    function axes(low, high, names, fromZero = true) {
      let scale = niceScale(low, high);
      if (!fromZero) {
        const spread = niceScale(0, high - low || Math.abs(high) || 1).step;
        scale = {
          low: tidy(Math.floor(low / spread) * spread),
          high: tidy(Math.ceil(high / spread) * spread),
          step: spread
        };
        if (scale.low === scale.high) scale.high += spread;
      }
      const ticks = [];
      for (let value = scale.low; value <= scale.high + scale.step / 2; value += scale.step) ticks.push(tidy(value));
      const left = room.left + Math.max(...ticks.map(value => say(value).length)) * 6.6 + 16;
      const bottom = room.bottom - 18;
      const place = value => bottom - ((value - scale.low) / (scale.high - scale.low)) * (bottom - room.top);
      for (const value of ticks) {
        const at = round(place(value));
        parts.push(
          `<line x1="${round(left)}" x2="${room.right}" y1="${at}" y2="${at}" stroke="var(--chart-${value === 0 ? 'axis, #c2c2c2' : 'grid, #e7e7e7'})"/>`
        );
        parts.push(text(left - 6, at + 4, say(value), `${QUIET} text-anchor="end"`));
      }
      const slot = (room.right - left) / Math.max(1, names.length);
      const across = at => left + slot * (at + 0.5);
      const shown = names.map(name => short(name, 14));
      const every = Math.ceil((most([...shown.map(name => name.length), 1]) * 6.2 + 8) / slot);
      shown.forEach((name, at) => at % every || parts.push(text(across(at), bottom + 14, name, `${QUIET} text-anchor="middle"`)));
      return { place, slot, across, left, bottom };
    }

    const drawings = {
      radar() {
        if (categories.length < 3) return parts.push(missing('A radar chart needs at least three names with numbers.'));
        const amounts = series.flatMap(({ values }) => values.filter(isNumber));
        const scale = niceScale(least(amounts), most(amounts));
        const [cx, cy] = [(room.left + room.right) / 2, (room.top + room.bottom) / 2 + 2];
        const radius = Math.max(20, Math.min(wide / 2 - 60, (room.bottom - room.top) / 2 - 16));
        const turn = at => (at / categories.length) * Math.PI * 2 - Math.PI / 2;
        const far = value => ((value - scale.low) / (scale.high - scale.low)) * radius;
        const spot = (at, value) => [round(cx + Math.cos(turn(at)) * far(value)), round(cy + Math.sin(turn(at)) * far(value))];
        const ring = value => `M${categories.map((_, at) => spot(at, value).join(' ')).join('L')}Z`;
        for (let value = scale.low + scale.step; value <= scale.high + scale.step / 2; value += scale.step)
          parts.push(`<path d="${ring(value)}" fill="none" stroke="var(--chart-grid, #e7e7e7)"/>`);
        const every = Math.ceil(categories.length / 24);
        categories.forEach((name, at) => {
          const [x, y] = spot(at, scale.high);
          parts.push(`<line x1="${round(cx)}" y1="${round(cy)}" x2="${x}" y2="${y}" stroke="var(--chart-grid, #e7e7e7)"/>`);
          if (at % every) return;
          const way = Math.cos(turn(at));
          const anchor = Math.abs(way) < 0.2 ? 'middle' : way > 0 ? 'start' : 'end';
          parts.push(text(cx + way * (radius + 8), cy + Math.sin(turn(at)) * (radius + 10) + 4, short(name, 12), `${QUIET} text-anchor="${anchor}"`));
        });
        // The highest number would lie on the first name.
        for (let value = scale.low; value < scale.high - scale.step / 2; value += scale.step)
          parts.push(text(cx - 4, cy - far(tidy(value)) + 4, say(tidy(value)), `${QUIET} text-anchor="end" font-size="10"`));
        series.forEach((item, s) => {
          const spots = item.values.map((value, at) => (isNumber(value) ? spot(at, value) : null));
          const full = spots.filter(Boolean);
          const path = `M${full.map(point => point.join(' ')).join('L')}${full.length === categories.length ? 'Z' : ''}`;
          parts.push(
            `<path d="${path}" fill="${full.length === categories.length ? colour(s) : 'none'}" fill-opacity="0.1" stroke="${colour(s)}" stroke-width="2" stroke-linejoin="round"/>`
          );
          spots.forEach((point, at) => {
            if (!point) return;
            parts.push(`<circle cx="${point[0]}" cy="${point[1]}" r="4" fill="${colour(s)}" stroke="${SURFACE}" stroke-width="1.5"/>`);
            parts.push(
              `<circle cx="${point[0]}" cy="${point[1]}" r="10" fill="transparent">${tip(`${item.name}, ${categories[at]}: ${say(item.values[at])}`)}</circle>`
            );
          });
        });
      },

      stock() {
        if (![3, 4].includes(series.length)) return parts.push(missing('Choose columns for high, low and close, or for open, high, low and close.'));
        const [open, high, low, close] = series.length === 4 ? series : [null, ...series];
        const days = categories.map((name, at) => ({
          name,
          open: open?.values[at],
          high: high.values[at],
          low: low.values[at],
          close: close.values[at]
        }));
        const full = days.filter(day => [day.high, day.low, day.close].every(isNumber));
        if (!full.length) return parts.push(missing('Every day needs a high, a low and a close.'));
        const all = full.flatMap(day => [day.high, day.low, day.close, ...(isNumber(day.open) ? [day.open] : [])]);
        const { place, slot, across } = axes(least(all), most(all), categories, false);
        const thick = Math.max(2, Math.min(18, slot * 0.6));
        days.forEach((day, at) => {
          if (![day.high, day.low, day.close].every(isNumber)) return;
          const x = round(across(at));
          const words = `${day.name}: ${isNumber(day.open) ? `open ${say(day.open)}, ` : ''}high ${say(day.high)}, low ${say(day.low)}, close ${say(day.close)}`;
          const isDown = isNumber(day.open) && day.close < day.open;
          const paint = isNumber(day.open) ? colour(isDown ? 7 : 5) : colour(0);
          let mark = `<line x1="${x}" x2="${round(x + thick / 2)}" y1="${round(place(day.close))}" y2="${round(place(day.close))}" stroke="${paint}" stroke-width="2"/>`;
          if (isNumber(day.open)) {
            const [from, to] = [place(Math.max(day.open, day.close)), place(Math.min(day.open, day.close))];
            // A day that went up is open in the middle, so the two are not told apart by colour only.
            mark = `<rect x="${round(x - thick / 2)}" y="${round(from)}" width="${round(thick)}" height="${round(Math.max(1, to - from))}" fill="${isDown ? paint : SURFACE}" stroke="${paint}" stroke-width="1.5"/>`;
          }
          const line = `<line x1="${x}" x2="${x}" y1="${round(place(day.high))}" y2="${round(place(day.low))}" stroke="${paint}" stroke-width="1.5"/>`;
          const touch = `<rect x="${round(x - slot / 2)}" y="${round(place(day.high) - 4)}" width="${round(slot)}" height="${round(place(day.low) - place(day.high) + 8)}" fill="transparent"/>`;
          parts.push(`<g>${line}${mark}${touch}${tip(words)}</g>`);
        });
      },

      treemap() {
        const tree = data.tree || flat();
        const words = (x, y, name, room_, look) => {
          const fits = Math.floor((room_ - 10) / 6.4);
          if (fits > 2) parts.push(text(x + 6, y, short(name, fits), `${look} pointer-events="none"`));
        };
        const lay = (list, place, at, path) => {
          for (const tile of tiles(list, place)) {
            const index = at ?? tree.children.indexOf(tile.item);
            const { item, x, y } = tile;
            const [width, height] = [Math.max(0.5, tile.width - 2), Math.max(0.5, tile.height - 2)];
            const own = [...path, item.name];
            const about = tip(`${own.join(' › ')}: ${say(item.value)} (${Math.round((item.value / tree.value) * 100)}%)`);
            parts.push(
              `<rect x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}" rx="2" fill="${colour(index)}">${about}</rect>`
            );
            const hasRoom = height > 44 && width > 40;
            if (item.children.length && hasRoom) {
              words(x, y + 13, item.name, width, `${onFill(index)} font-weight="700"`);
              parts.push(`<rect x="${round(x)}" y="${round(y + 18)}" width="${round(width)}" height="${round(height - 18)}" fill="${SURFACE}"/>`);
              lay(item.children, { x, y: y + 20, width: tile.width, height: tile.height - 20 }, index, own);
            } else if (item.children.length) lay(item.children, tile, index, own);
            else if (height > 16) {
              words(x, y + 14, item.name, width, onFill(index));
              if (height > 32) words(x, y + 28, say(item.value), width, `${onFill(index)} font-weight="600"`);
            }
          }
        };
        lay(
          tree.children,
          {
            x: room.left,
            y: room.top,
            width: wide + 2,
            height: room.bottom - room.top + 2
          },
          null,
          []
        );
      },

      sunburst() {
        const tree = data.tree || flat();
        const [cx, cy] = [(room.left + room.right) / 2, (room.top + room.bottom) / 2];
        const radius = Math.max(20, Math.min(wide, room.bottom - room.top) / 2);
        const inner = radius * 0.2;
        const deep = (radius - inner) / Math.max(1, tree.depth);
        const spot = (angle, far) => `${round(cx + Math.cos(angle) * far)} ${round(cy + Math.sin(angle) * far)}`;
        const ring = (list, from, level, at, path) => {
          let turn = from;
          for (const item of list.toSorted((a, b) => b.value - a.value)) {
            const index = at ?? tree.children.indexOf(item);
            const wide_ = Math.min((item.value / tree.value) * Math.PI * 2, Math.PI * 2 - 0.0001);
            const end = turn + wide_;
            const [near, far] = [inner + level * deep, inner + (level + 1) * deep];
            const large = wide_ > Math.PI ? 1 : 0;
            const own = [...path, item.name];
            const shape = `M${spot(turn, far)}A${round(far)} ${round(far)} 0 ${large} 1 ${spot(end, far)}L${spot(end, near)}A${round(near)} ${round(near)} 0 ${large} 0 ${spot(turn, near)}Z`;
            parts.push(
              `<path d="${shape}" fill="${colour(index)}" stroke="${SURFACE}" stroke-width="2">${tip(`${own.join(' › ')}: ${say(item.value)} (${Math.round((item.value / tree.value) * 100)}%)`)}</path>`
            );
            const middle = (turn + end) / 2;
            const halfway = (near + far) / 2;
            const fits = Math.floor((deep - 8) / 6);
            if (wide_ * halfway > 14 && fits > 2) {
              // The name lies along the line from the middle, and is never upside down.
              const turned = (middle * 180) / Math.PI;
              const flipped = Math.cos(middle) < 0 ? turned + 180 : turned;
              const [x, y] = [round(cx + Math.cos(middle) * halfway), round(cy + Math.sin(middle) * halfway)];
              parts.push(
                text(
                  x,
                  y + 4,
                  short(item.name, fits),
                  `${onFill(index)} text-anchor="middle" pointer-events="none" transform="rotate(${round(flipped)} ${x} ${y})"`
                )
              );
            }
            ring(item.children, turn, level + 1, index, own);
            turn = end;
          }
        };
        ring(tree.children, -Math.PI / 2, 0, null, []);
      },

      funnel() {
        const steps = categories.map((name, at) => ({
          name,
          value: Math.max(0, first.values[at] || 0)
        }));
        const top = most(steps.map(step => step.value)) || 1;
        const names = Math.min(wide * 0.35, most(steps.map(step => Math.min(18, step.name.length))) * 6.4 + 14);
        const [left, space] = [room.left + names, wide - names];
        const high = (room.bottom - room.top) / steps.length;
        steps.forEach((step, at) => {
          const long = Math.max(1, (step.value / top) * space);
          const y = room.top + at * high;
          const share = `${Math.round((step.value / top) * 100)}%`;
          parts.push(text(left - 8, y + high / 2 + 4, short(step.name, 18), `${QUIET} text-anchor="end"`));
          parts.push(
            `<rect x="${round(left + (space - long) / 2)}" y="${round(y + 1)}" width="${round(long)}" height="${round(Math.max(1, high - 3))}" rx="3" fill="${colour(0)}">${tip(`${step.name}: ${say(step.value)} (${share})`)}</rect>`
          );
          const words = `${say(step.value)}  ${share}`;
          const isInside = long > words.length * 6.4 + 10;
          if (high > 13)
            parts.push(
              text(
                left + space / 2 + (isInside ? 0 : long / 2 + 8),
                y + high / 2 + 4,
                words,
                `${isInside ? onFill(0) : INK} text-anchor="${isInside ? 'middle' : 'start'}" pointer-events="none"`
              )
            );
        });
      },

      waterfall() {
        const bars = waterfall(first.values, chart.totals);
        const ends = bars.flatMap(({ from, to }) => [from, to]);
        const { place, slot, across } = axes(least(ends), most(ends), categories);
        const thick = Math.max(1, Math.min(slot * 0.7, 64));
        bars.forEach(({ from, to, kind }, at) => {
          const [y, high] = [place(Math.max(from, to)), Math.max(1, Math.abs(place(from) - place(to)))];
          const x = across(at) - thick / 2;
          if (at + 1 < bars.length)
            parts.push(
              `<line x1="${round(x + thick)}" x2="${round(across(at + 1) - thick / 2)}" y1="${round(place(to))}" y2="${round(place(to))}" stroke="var(--chart-axis, #c2c2c2)"/>`
            );
          const value = first.values[at];
          if (!isNumber(value)) return;
          const paint = colour({ up: 5, down: 7, total: 0 }[kind]);
          const words = kind === 'total' ? `${categories[at]}: ${say(value)}` : `${categories[at]}: ${value > 0 ? '+' : ''}${say(value)}, now ${say(to)}`;
          parts.push(
            `<rect x="${round(x)}" y="${round(y)}" width="${round(thick)}" height="${round(high)}" rx="${Math.min(2, round(high / 2))}" fill="${paint}">${tip(words)}</rect>`
          );
          if (slot > say(value).length * 6.4 + 4)
            parts.push(text(across(at), to >= from ? y - 4 : y + high + 12, say(value), `${INK} text-anchor="middle" font-size="10"`));
        });
      },

      histogram() {
        const bins = histogram(first.values.filter(isNumber), chart.bins);
        const names = bins.map(({ from, to }, at) => `${at ? '>' : ''}${say(from)}–${say(to)}`);
        const { place, slot, across } = axes(0, most(bins.map(({ count }) => count)), names);
        bins.forEach(({ count }, at) => {
          const y = place(count);
          if (count)
            parts.push(
              `<rect x="${round(across(at) - slot / 2 + 0.75)}" y="${round(y)}" width="${round(Math.max(1, slot - 1.5))}" height="${round(place(0) - y)}" fill="${colour(0)}">${tip(`${names[at]}: ${count}`)}</rect>`
            );
        });
      },

      box() {
        // Names that come back are groups. Otherwise each column of numbers has a box of its own.
        const groups = new Set(categories).size < categories.length ? [...new Set(categories)] : null;
        const boxes = groups
          ? groups.flatMap((name, at) =>
              series.map((item, s) => ({
                at,
                s,
                name: series.length > 1 ? `${name}, ${item.name}` : name,
                numbers: item.values.filter((value, row) => isNumber(value) && categories[row] === name)
              }))
            )
          : series.map((item, s) => ({
              at: s,
              s,
              name: item.name,
              numbers: item.values.filter(isNumber)
            }));
        const all = boxes.flatMap(({ numbers }) => numbers);
        const { place, slot, across } = axes(least(all), most(all), groups || series.map(({ name }) => name), false);
        const beside = groups ? series.length : 1;
        const own = Math.min(slot * 0.7, 70 * beside) / beside;
        boxes.forEach(({ at, s, name, numbers }) => {
          const found = boxOf(numbers);
          if (!found) return;
          const thick = Math.max(3, own - 4);
          const x = across(at) + (groups ? (s - (beside - 1) / 2) * own : 0);
          const y = value => round(place(value));
          const flatLine = (value, long, width = 1.5) =>
            `<line x1="${round(x - long / 2)}" x2="${round(x + long / 2)}" y1="${y(value)}" y2="${y(value)}" stroke="${colour(s)}" stroke-width="${width}"/>`;
          const words = `${name}: middle ${say(found.middle)}, half of them from ${say(found.low)} to ${say(found.high)}, all from ${say(found.from)} to ${say(found.to)}${found.outside.length ? `, and ${found.outside.length} far outside` : ''}`;
          const cross = `M${round(x - 4)} ${round(place(found.mean) - 4)}l8 8m0 -8l-8 8`;
          parts.push(
            `<g data-box="${s}"><line x1="${round(x)}" x2="${round(x)}" y1="${y(found.from)}" y2="${y(found.to)}" stroke="${colour(s)}" stroke-width="1.5"/>${flatLine(found.from, thick / 2)}${flatLine(found.to, thick / 2)}<rect x="${round(x - thick / 2)}" y="${y(found.high)}" width="${round(thick)}" height="${round(Math.max(1, place(found.low) - place(found.high)))}" fill="${SURFACE}"/><rect x="${round(x - thick / 2)}" y="${y(found.high)}" width="${round(thick)}" height="${round(Math.max(1, place(found.low) - place(found.high)))}" fill="${colour(s)}" fill-opacity="0.35" stroke="${colour(s)}" stroke-width="1.5"/>${flatLine(found.middle, thick, 2.5)}<path d="${cross}" stroke="var(--chart-ink, #191919)" stroke-width="1.5"/>${tip(words)}</g>`
          );
          for (const value of found.outside.slice(0, 200))
            parts.push(`<circle cx="${round(x)}" cy="${y(value)}" r="3.5" fill="${colour(s)}">${tip(`${name}: ${say(value)}`)}</circle>`);
        });
      }
    };
    // One level, from the names and the first numbers.
    function flat() {
      const children = categories
        .map((name, at) => ({
          name,
          value: Math.max(0, first.values[at] || 0),
          children: []
        }))
        .filter(({ value }) => value);
      return {
        children,
        depth: 1,
        value: children.reduce((sum, { value }) => sum + value, 0)
      };
    }
    drawings[chart.type]();
    return parts;
  }

  return Object.freeze({
    TYPES,
    has: type => IDS.has(type),
    waterfall,
    histogram,
    boxOf,
    arrangeTree,
    readTree,
    tiles,
    keysOf,
    draw
  });
});
