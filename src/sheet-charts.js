// Reads a chart's numbers from its cells and draws it.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./sheet-trends.js') : root.BrightdeskSheetTrends,
    inNode ? require('./sheet-more-charts.js') : root.BrightdeskSheetMoreCharts
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetCharts = api;
})(typeof window === 'undefined' ? globalThis : window, (trends, moreCharts) => {
  'use strict';

  const TYPES = [
    ['column', 'Column'],
    ['stacked', 'Stacked column'],
    ['bar', 'Bar'],
    ['line', 'Line'],
    ['area', 'Area'],
    ['pie', 'Pie'],
    ['doughnut', 'Doughnut'],
    ['scatter', 'Scatter'],
    ['combo', 'Columns and a line'],
    ...moreCharts.TYPES
  ];
  // The order is fixed, and was checked so people who see fewer colours can tell neighbours apart.
  const COLOURS = ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'];
  const MAX_SERIES = COLOURS.length;
  const MAX_POINTS = 1000;

  const safe = text =>
    String(text).replace(
      /[&<>"']/g,
      sign =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        })[sign]
    );
  const isNumber = value => typeof value === 'number' && Number.isFinite(value);
  const isBlank = value => value === '' || value === null || value === undefined;
  const short = (text, most) => (String(text).length > most ? `${String(text).slice(0, most - 1)}…` : String(text));
  const round = value => Math.round(value * 10) / 10;
  const colour = index => `var(--chart-${(index % MAX_SERIES) + 1}, ${COLOURS[index % MAX_SERIES]})`;
  const say = value => (value === null ? '' : value.toLocaleString(undefined, { maximumFractionDigits: 2 }));

  // Finds which cells are names, groups and numbers. Each line across is one series when there are more columns than rows.
  function arrange(range, valueAt) {
    let rows = [];
    for (let row = range.top; row <= range.bottom; row += 1) {
      const line = [];
      for (let col = range.left; col <= range.right; col += 1) line.push(valueAt(row, col));
      rows.push(line);
    }
    const inRows = rows.length < rows[0].length;
    if (inRows) rows = rows[0].map((_, col) => rows.map(row => row[col]));
    const body = rows.length > 1 ? rows.slice(1) : rows;
    const hasGroups = rows[0].length > 1 && (isBlank(rows[0][0]) || body.some(row => !isBlank(row[0]) && !isNumber(row[0])));
    const first = hasGroups ? 1 : 0;
    const hasNames = rows.length > 1 && rows[0].slice(first).some(value => !isBlank(value) && !isNumber(value));
    return { rows, inRows, hasGroups, hasNames, first };
  }
  function readData(range, valueAt, mostPoints = MAX_POINTS) {
    const { rows, inRows, hasGroups, hasNames, first } = arrange(range, valueAt);
    const lines = (hasNames ? rows.slice(1) : rows).slice(0, mostPoints);
    const series = rows[0].slice(first, first + MAX_SERIES).map((name, index) => ({
      name: hasNames && !isBlank(name) ? String(name) : `Series ${index + 1}`,
      values: lines.map(row => (isNumber(row[first + index]) ? row[first + index] : null))
    }));
    return {
      categories: lines.map((row, index) => (hasGroups ? String(row[0] ?? '') : String(index + 1))),
      series: series.filter(item => item.values.some(isNumber)),
      inRows
    };
  }
  // Everything one chart needs. Charts that count numbers take many more of them.
  function readFor(chart, valueAt) {
    const data = readData(chart.range, valueAt, ['histogram', 'box'].includes(chart.type) ? 100_000 : MAX_POINTS);
    return ['treemap', 'sunburst'].includes(chart.type) ? { ...data, tree: moreCharts.readTree(chart.range, valueAt) } : data;
  }
  // The same, as places in the sheet, for saving a chart in another program's file.
  function places(range, valueAt) {
    const { rows, inRows, hasGroups, hasNames, first } = arrange(range, valueAt);
    const from = hasNames ? 1 : 0;
    const strip = (line, start, end) =>
      inRows
        ? { top: range.top + line, bottom: range.top + line, left: range.left + start, right: range.left + end }
        : { left: range.left + line, right: range.left + line, top: range.top + start, bottom: range.top + end };
    const series = rows[0]
      .slice(first, first + MAX_SERIES)
      .map((_, index) => first + index)
      .filter(line => rows.slice(from).some(row => isNumber(row[line])))
      .map(line => ({ name: hasNames ? strip(line, 0, 0) : null, values: strip(line, from, rows.length - 1) }));
    return { categories: hasGroups ? strip(0, from, rows.length - 1) : null, series };
  }

  function niceScale(least, most) {
    let low = Math.min(0, least);
    let high = Math.max(0, most);
    if (low === high) high = 1;
    const rough = (high - low) / 5;
    const size = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find(part => part * size >= rough - size * 1e-9) * size;
    low = Math.floor(low / step + 1e-9) * step;
    high = Math.ceil(high / step - 1e-9) * step;
    const tidy = value => Number(value.toPrecision(12)) || 0;
    return { low: tidy(low), high: tidy(high), step: tidy(step) };
  }

  const text = (x, y, words, more = '') => `<text x="${round(x)}" y="${round(y)}" ${more}>${safe(words)}</text>`;
  const tip = words => `<title>${safe(words)}</title>`;

  function draw(chart, data, { width, height }) {
    const parts = [];
    const { series, categories } = data;
    const ink = 'fill="var(--chart-ink, #191919)"';
    const quiet = 'fill="var(--chart-quiet, #666666)"';
    const top = chart.title ? 34 : 12;
    if (chart.title) parts.push(text(width / 2, 22, short(chart.title, Math.floor(width / 8)), `${ink} text-anchor="middle" font-size="14" font-weight="600"`));
    const finish = () =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${safe(chart.title || 'Chart')}" font-family="Inter, system-ui, sans-serif" font-size="11">${parts.join('')}</svg>`;
    if (!series.length) {
      parts.push(text(width / 2, height / 2, 'These cells hold no numbers to draw.', `${quiet} text-anchor="middle" font-size="13"`));
      return finish();
    }
    const round_ = ['pie', 'doughnut'].includes(chart.type);
    const isMore = moreCharts.has(chart.type);
    const names_ = round_ ? categories : series.map(item => item.name);
    const keys = isMore ? moreCharts.keysOf(chart, data) : names_.map((name, index) => [name, index]);
    const hasLegend = isMore ? keys.length > 0 : round_ || series.length > 1;
    let bottom = height - 12;
    if (hasLegend) {
      // The legend wraps onto as many lines as it needs, up to three.
      const lines = [[]];
      let used = 0;
      keys.slice(0, 24).forEach(([key, index]) => {
        const name = short(key, 22);
        const room = 24 + name.length * 6.2;
        if (used + room > width - 24 && lines.at(-1).length) {
          lines.push([]);
          used = 0;
        }
        lines.at(-1).push({ name, index, at: used, room });
        used += room;
      });
      const shown = lines.slice(0, 3);
      bottom = height - 10 - shown.length * 17;
      shown.forEach((line, row) => {
        const start = (width - line.at(-1).at - line.at(-1).room) / 2;
        const y = bottom + 14 + row * 17;
        line.forEach(({ name, index, at }) => {
          parts.push(`<rect x="${round(start + at)}" y="${round(y - 9)}" width="10" height="10" rx="2" fill="${colour(index)}"/>`);
          parts.push(text(start + at + 14, y, name, quiet));
        });
      });
      bottom -= 6;
    }

    if (isMore) {
      const kit = { colour, text, tip, short, say, round, niceScale };
      parts.push(...moreCharts.draw(kit, chart, data, { left: 12, right: width - 14, top, bottom }));
      return finish();
    }

    if (round_) {
      const values = categories.map((_, index) => Math.max(0, series[0].values[index] || 0));
      const total = values.reduce((a, b) => a + b, 0);
      const [cx, cy] = [width / 2, (top + bottom) / 2];
      const radius = Math.max(20, Math.min(width / 2, (bottom - top) / 2) - 8);
      const inner = chart.type === 'doughnut' ? radius * 0.58 : 0;
      let turn = -Math.PI / 2;
      const spot = (angle, far) => `${round(cx + Math.cos(angle) * far)} ${round(cy + Math.sin(angle) * far)}`;
      values.forEach((value, index) => {
        if (!value) return;
        const share = value / total;
        const end = turn + Math.min(share * Math.PI * 2, Math.PI * 2 - 0.0001);
        const far = share > 0.5 ? 1 : 0;
        const shape = inner
          ? `M${spot(turn, radius)}A${round(radius)} ${round(radius)} 0 ${far} 1 ${spot(end, radius)}L${spot(end, inner)}A${round(inner)} ${round(inner)} 0 ${far} 0 ${spot(turn, inner)}Z`
          : `M${cx} ${round(cy)}L${spot(turn, radius)}A${round(radius)} ${round(radius)} 0 ${far} 1 ${spot(end, radius)}Z`;
        const percent = `${Math.round(share * 100)}%`;
        parts.push(
          `<path d="${shape}" fill="${colour(index)}" stroke="var(--chart-surface, #ffffff)" stroke-width="2">${tip(`${categories[index]}: ${say(value)} (${percent})`)}</path>`
        );
        if (share >= 0.07) {
          const middle = (turn + end) / 2;
          const away = inner ? (radius + inner) / 2 : radius * 0.66;
          parts.push(
            text(
              cx + Math.cos(middle) * away,
              cy + Math.sin(middle) * away + 4,
              percent,
              `fill="${index % MAX_SERIES === 3 ? '#0b0b0b' : '#ffffff'}" text-anchor="middle" font-weight="600" pointer-events="none"`
            )
          );
        }
        turn += share * Math.PI * 2;
      });
      return finish();
    }

    const scatter = chart.type === 'scatter';
    const stacked = chart.type === 'stacked';
    const onSide = chart.type === 'bar';
    const totals = sign =>
      categories.map((_, index) => series.reduce((total, item) => total + (Math.sign(item.values[index] || 0) === sign ? item.values[index] : 0), 0));
    const every = stacked ? [...totals(1), ...totals(-1)] : series.flatMap(item => item.values.filter(isNumber));
    const scale = niceScale(
      every.reduce((a, b) => Math.min(a, b), 0),
      every.reduce((a, b) => Math.max(a, b), 0)
    );
    const ticks = [];
    for (let value = scale.low; value <= scale.high + scale.step / 2; value += scale.step) ticks.push(Number(value.toPrecision(12)) || 0);
    const names = categories.map(name => short(name, onSide ? 18 : 14));
    const side = onSide
      ? Math.min(width * 0.35, Math.max(...names.map(name => name.length)) * 6.2 + 14)
      : Math.max(...ticks.map(value => say(value).length)) * 6.6 + 16;
    const area = { left: side, right: width - 14, top, bottom: bottom - 18 };
    const along = onSide ? area.right - area.left : area.bottom - area.top;
    const reach = value => ((value - scale.low) / (scale.high - scale.low)) * along;
    const place = value => (onSide ? area.left + reach(value) : area.bottom - reach(value));
    for (const value of ticks) {
      const at = round(place(value));
      const look = value === 0 ? 'var(--chart-axis, #c2c2c2)' : 'var(--chart-grid, #e7e7e7)';
      parts.push(
        onSide
          ? `<line x1="${at}" x2="${at}" y1="${area.top}" y2="${area.bottom}" stroke="${look}"/>`
          : `<line x1="${area.left}" x2="${area.right}" y1="${at}" y2="${at}" stroke="${look}"/>`
      );
      parts.push(
        onSide ? text(at, area.bottom + 14, say(value), `${quiet} text-anchor="middle"`) : text(area.left - 6, at + 4, say(value), `${quiet} text-anchor="end"`)
      );
    }
    const span = onSide ? area.bottom - area.top : area.right - area.left;
    const slot = span / categories.length;

    let acrossAt = index => (onSide ? area.top : area.left) + slot * (index + 0.5);
    const groups = categories.map(Number);
    const numeric = scatter && categories.every(name => name.trim() && Number.isFinite(Number(name)));
    if (numeric) {
      const [least, most] = [Math.min(...groups), Math.max(...groups)];
      const room = niceScale(least, most);
      const wide = room.high - room.low;
      acrossAt = index => area.left + ((groups[index] - room.low) / wide) * span;
      for (let value = room.low; value <= room.high + room.step / 2; value += room.step)
        parts.push(text(area.left + ((value - room.low) / wide) * span, area.bottom + 14, say(Number(value.toPrecision(12))), `${quiet} text-anchor="middle"`));
    } else {
      const every_ = onSide ? Math.ceil(14 / slot) : Math.ceil((Math.max(...names.map(name => name.length)) * 6.2 + 8) / slot);
      names.forEach((name, index) => {
        if (index % every_) return;
        parts.push(
          onSide
            ? text(area.left - 6, acrossAt(index) + 4, name, `${quiet} text-anchor="end"`)
            : text(acrossAt(index), area.bottom + 14, name, `${quiet} text-anchor="middle"`)
        );
      });
    }

    const bar = (start, end, at, thick, fill, words) => {
      const [low, high] = [Math.min(start, end), Math.max(start, end)];
      const long = Math.max(high - low, 0.5);
      const corner = Math.min(4, thick / 2, long);
      const forward = onSide ? end >= start : end <= start;
      const [x, y, w, h] = onSide ? [low, at, long, thick] : [at, low, thick, long];
      const r = round(corner);
      // Only the end away from the line is rounded.
      const shape = onSide
        ? forward
          ? `M${round(x)} ${round(y)}h${round(w - r)}q${r} 0 ${r} ${r}v${round(h - 2 * r)}q0 ${r} -${r} ${r}h-${round(w - r)}z`
          : `M${round(x + w)} ${round(y)}h-${round(w - r)}q-${r} 0 -${r} ${r}v${round(h - 2 * r)}q0 ${r} ${r} ${r}h${round(w - r)}z`
        : forward
          ? `M${round(x)} ${round(y + h)}v-${round(h - r)}q0 -${r} ${r} -${r}h${round(w - 2 * r)}q${r} 0 ${r} ${r}v${round(h - r)}z`
          : `M${round(x)} ${round(y)}v${round(h - r)}q0 ${r} ${r} ${r}h${round(w - 2 * r)}q${r} 0 ${r} -${r}v-${round(h - r)}z`;
      parts.push(`<path d="${shape}" fill="${fill}">${tip(words)}</path>`);
    };
    // Without a choice of its own, the last series of a chart of two kinds is the line.
    const isLine = s => chart.type === 'combo' && (chart.lines?.length ? chart.lines.includes(s) : series.length > 1 && s === series.length - 1);
    const about = (item, index) => `${item.name}, ${categories[index]}: ${say(item.values[index])}`;

    // A dashed line through the points of each series, in its own colour.
    function drawTrends() {
      const xs = categories.map((_, index) => (numeric ? groups[index] : index + 1));
      const inOrder = xs.map((_, index) => index).sort((a, b) => xs[a] - xs[b]);
      const [first, last] = [inOrder[0], inOrder.at(-1)];
      series.forEach((item, s) => {
        const trend = trends.workOut(
          chart.trend,
          xs,
          item.values.map(value => (isNumber(value) ? value : Number.NaN))
        );
        if (!trend) return;
        const spots = [];
        if (trend.onlyPoints) inOrder.forEach(index => trend.at(xs[index]) !== null && spots.push([acrossAt(index), trend.at(xs[index])]));
        else
          for (let step = 0; step <= 40; step += 1) {
            const part = step / 40;
            spots.push([acrossAt(first) + (acrossAt(last) - acrossAt(first)) * part, trend.at(xs[first] + (xs[last] - xs[first]) * part)]);
          }
        const shown = spots.filter(([, value]) => Number.isFinite(value) && value >= scale.low && value <= scale.high);
        if (shown.length < 2) return;
        const path = shown.map(([at, value]) => (onSide ? `${round(place(value))} ${round(at)}` : `${round(at)} ${round(place(value))}`)).join('L');
        const words = trend.words ? `${trend.words}   R² = ${trend.closeness.toFixed(3)}` : 'Moving average';
        // A pale edge keeps the line clear where it goes over a column of the same colour.
        parts.push(`<path d="M${path}" fill="none" stroke="var(--chart-surface, #ffffff)" stroke-width="5" stroke-opacity="0.85"/>`);
        parts.push(`<path d="M${path}" fill="none" stroke="${colour(s)}" stroke-width="2" stroke-dasharray="6 4">${tip(`${item.name}: ${words}`)}</path>`);
        if (chart.equation && trend.words)
          parts.push(text(area.right, area.top + 10 + s * 14, series.length > 1 ? `${short(item.name, 14)}: ${words}` : words, `${ink} text-anchor="end"`));
      });
    }

    if (['column', 'bar', 'combo'].includes(chart.type)) {
      const standing = series.map((item, s) => ({ item, s })).filter(({ s }) => !isLine(s));
      const group = Math.min(slot * 0.74, 64 * standing.length);
      const thick = Math.max(1, group / standing.length - 2);
      standing.forEach(({ item, s }, place_) =>
        item.values.forEach(
          (value, index) =>
            isNumber(value) &&
            bar(place(0), place(value), acrossAt(index) - group / 2 + (place_ * group) / standing.length + 1, thick, colour(s), about(item, index))
        )
      );
    } else if (stacked) {
      const thick = Math.max(1, Math.min(slot * 0.66, 64));
      categories.forEach((_, index) => {
        const sums = { 1: 0, '-1': 0 };
        series.forEach((item, s) => {
          const value = item.values[index];
          if (!value) return;
          const start = sums[Math.sign(value)];
          sums[Math.sign(value)] += value;
          const gap = start ? (value > 0 ? -2 : 2) : 0;
          bar(place(start) + gap, place(start + value), acrossAt(index) - thick / 2, thick, colour(s), about(item, index));
        });
      });
    }
    if (!['column', 'bar', 'stacked'].includes(chart.type)) {
      series.forEach((item, s) => {
        if (chart.type === 'combo' && !isLine(s)) return;
        const spots = item.values.map((value, index) => (isNumber(value) ? { x: round(acrossAt(index)), y: round(place(value)), index } : null));
        if (!scatter) {
          // A gap in the numbers is a gap in the line.
          const runs = [[]];
          spots.forEach(spot => (spot ? runs.at(-1).push(spot) : runs.push([])));
          for (const run of runs.filter(list => list.length)) {
            const path = `M${run.map(spot => `${spot.x} ${spot.y}`).join('L')}`;
            if (chart.type === 'area')
              parts.push(`<path d="${path}L${run.at(-1).x} ${round(place(0))}L${run[0].x} ${round(place(0))}Z" fill="${colour(s)}" fill-opacity="0.22"/>`);
            parts.push(`<path d="${path}" fill="none" stroke="${colour(s)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
          }
        }
        const dots = scatter || categories.length <= 24;
        spots.filter(Boolean).forEach(spot => {
          if (dots) parts.push(`<circle cx="${spot.x}" cy="${spot.y}" r="4" fill="${colour(s)}" stroke="var(--chart-surface, #ffffff)" stroke-width="1.5"/>`);
          parts.push(`<circle cx="${spot.x}" cy="${spot.y}" r="10" fill="transparent">${tip(about(item, spot.index))}</circle>`);
        });
      });
    }
    if (chart.trend && !stacked) drawTrends();
    return finish();
  }

  // The small chart inside one cell.
  function drawSpark(type, values, width, height) {
    const numbers = values.filter(isNumber);
    if (!numbers.length) return '';
    const low = Math.min(...numbers, type === 'column' ? 0 : Infinity);
    const high = Math.max(...numbers, type === 'column' ? 0 : -Infinity);
    const at = value => round(height - 3 - (high === low ? 0.5 : (value - low) / (high - low)) * (height - 6));
    const slot = (width - 6) / values.length;
    const shapes =
      type === 'column'
        ? values
            .map((value, index) =>
              isNumber(value)
                ? `<rect x="${round(3 + index * slot + 0.5)}" y="${Math.min(at(value), at(0))}" width="${round(Math.max(1, slot - 1.5))}" height="${round(Math.max(1, Math.abs(at(0) - at(value))))}" fill="${COLOURS[value < 0 ? 7 : 0]}"/>`
                : ''
            )
            .join('')
        : `<polyline points="${values.flatMap((value, index) => (isNumber(value) ? [`${round(3 + (index + 0.5) * slot)},${at(value)}`] : [])).join(' ')}" fill="none" stroke="${COLOURS[0]}" stroke-width="1.5" stroke-linejoin="round"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shapes}</svg>`;
  }

  return Object.freeze({
    TYPES,
    COLOURS,
    MAX_SERIES,
    readData,
    readFor,
    places,
    niceScale,
    draw,
    drawSpark
  });
});
