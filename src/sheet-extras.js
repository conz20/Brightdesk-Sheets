// What a worksheet can hold besides its cells: merged cells, frozen lines, colour rules, drop-down lists,
// comments, charts, small in-cell charts, a PivotTable and protection.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences,
    inNode ? require('./sheet-import.js') : root.BrightdeskSheetImport,
    inNode ? require('./sheet-icon-sets.js') : root.BrightdeskSheetIconSets,
    inNode ? require('./sheet-more-charts.js') : root.BrightdeskSheetMoreCharts,
    inNode ? require('./sheet-links.js') : root.BrightdeskSheetLinks,
    inNode ? require('./sheet-shapes.js') : root.BrightdeskSheetShapes,
    inNode ? require('./sheet-controls.js') : root.BrightdeskSheetControls,
    inNode ? require('./sheet-rich-text.js') : root.BrightdeskSheetRichText,
    inNode ? require('./sheet-row-heights.js') : root.BrightdeskSheetRowHeights
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetExtras = api;
})(typeof window === 'undefined' ? globalThis : window, (references, imports, iconSets, moreCharts, links, shapes, controls, richText, rowHeights) => {
  'use strict';

  const MAX_ROWS = 1_048_576;
  const MAX_COLUMNS = 16_384;
  const MOST = 1000;
  const COLOUR = /^#[0-9a-f]{6}$/i;
  const CHARTS = ['column', 'stacked', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'combo', ...moreCharts.TYPES.map(([id]) => id)];
  const TRENDS = ['linear', 'exponential', 'logarithmic', 'power', 'polynomial', 'average'];
  const PICTURE = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/;
  const MOST_PICTURE = 4_000_000;
  const RULES = ['greater', 'less', 'between', 'equal', 'contains', 'duplicate', 'top', 'scale', 'bars', 'icons'];
  const TOTALS = ['sum', 'count', 'average', 'min', 'max'];
  const PAPERS = ['A4', 'A3', 'A5', 'Letter', 'Legal', 'Tabloid'];
  const PAPER_MARGINS = ['normal', 'narrow', 'moderate', 'wide', 'none'];
  const ADDRESS = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
  const MAX_RUN_CELLS = 250_000;
  const VIEW_PARTS = ['frozen', 'groups', 'hiddenRows', 'paper', 'breaks', 'marks', 'titles', 'area'];

  const whole = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
  const words = (value, most = 2000) => typeof value === 'string' && value.length <= most;
  const isRange = range =>
    range &&
    whole(range.top, 0, MAX_ROWS - 1) &&
    whole(range.left, 0, MAX_COLUMNS - 1) &&
    whole(range.bottom, range.top, MAX_ROWS - 1) &&
    whole(range.right, range.left, MAX_COLUMNS - 1);
  const copyRange = ({ top, left, bottom, right }) => ({
    top,
    left,
    bottom,
    right
  });
  const touches = (a, b) => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;
  const holds = (range, row, col) => row >= range.top && row <= range.bottom && col >= range.left && col <= range.right;
  const isOneCell = range => range.top === range.bottom && range.left === range.right;

  const CLEANERS = {
    frozen: value => {
      const rows = whole(value?.rows, 0, 100) ? value.rows : 0;
      const columns = whole(value?.columns, 0, 100) ? value.columns : 0;
      return rows || columns ? { rows, columns } : null;
    },
    merges: list => {
      const kept = [];
      for (const range of listOf(list)) if (isRange(range) && !isOneCell(range) && !kept.some(other => touches(other, range))) kept.push(copyRange(range));
      return kept;
    },
    rules: list =>
      listOf(list)
        .filter(rule => isRange(rule?.range) && RULES.includes(rule.type) && (rule.type !== 'icons' || Object.hasOwn(iconSets.SETS, rule.value)))
        .map(rule => ({
          range: copyRange(rule.range),
          type: rule.type,
          ...(words(rule.value) ? { value: rule.value } : {}),
          ...(words(rule.value2) ? { value2: rule.value2 } : {}),
          ...(COLOUR.test(rule.fill) ? { fill: rule.fill.toUpperCase() } : {}),
          ...(COLOUR.test(rule.color) ? { color: rule.color.toUpperCase() } : {}),
          ...(rule.type === 'icons' ? iconChoices(rule) : {})
        })),
    lists: list =>
      listOf(list)
        .filter(
          item =>
            isRange(item?.range) &&
            (words(item.source) || (Array.isArray(item.choices) && item.choices.length <= MOST && item.choices.every(choice => words(choice, 255))))
        )
        .map(item => ({
          range: copyRange(item.range),
          ...(words(item.source) ? { source: item.source } : { choices: item.choices.slice() })
        })),
    comments: value =>
      Object.fromEntries(
        Object.entries(value && typeof value === 'object' ? value : {}).filter(([address, text]) => ADDRESS.test(address) && words(text, 8000) && text.trim())
      ),
    charts: list =>
      listOf(list)
        .filter(chart => words(chart?.id, 100) && chart.id && CHARTS.includes(chart.type) && isRange(chart.range))
        .map(chart => ({
          id: chart.id,
          type: chart.type,
          title: words(chart.title, 255) ? chart.title : '',
          range: copyRange(chart.range),
          ...(chart.type === 'combo' && Array.isArray(chart.lines) ? { lines: chart.lines.filter(line => whole(line, 0, 7)).slice(0, 8) } : {}),
          ...(chart.type === 'waterfall' && Array.isArray(chart.totals) ? { totals: chart.totals.filter(at => whole(at, -1, 999)).slice(0, 100) } : {}),
          ...(chart.type === 'histogram' && whole(chart.bins, 1, 100) ? { bins: chart.bins } : {}),
          ...(TRENDS.includes(chart.trend) ? { trend: chart.trend } : {}),
          ...(TRENDS.includes(chart.trend) && chart.equation === true ? { equation: true } : {}),
          ...(chart.pivot === true ? { pivot: true } : {}),
          place: placeOf(chart.place, [180, 130, 460, 280])
        })),
    pictures: list =>
      listOf(list)
        .filter(
          picture => words(picture?.id, 100) && picture.id && typeof picture.src === 'string' && picture.src.length <= MOST_PICTURE && PICTURE.test(picture.src)
        )
        .map(picture => ({
          id: picture.id,
          name: words(picture.name, 255) ? picture.name : '',
          src: picture.src,
          place: placeOf(picture.place, [16, 16, 240, 160])
        })),
    slicers: list =>
      listOf(list)
        .filter(slicer => words(slicer?.id, 100) && slicer.id && whole(slicer.column, 0, MAX_COLUMNS - 1))
        .map(slicer => ({ id: slicer.id, column: slicer.column, place: placeOf(slicer.place, [120, 90, 180, 220]) })),
    groups: list =>
      listOf(list)
        .filter(group => ['row', 'column'].includes(group?.kind) && whole(group.from, 0, MAX_ROWS - 1) && whole(group.to, group.from, MAX_ROWS - 1))
        .map(group => ({ kind: group.kind, from: group.from, to: group.to, ...(group.closed === true ? { closed: true } : {}) })),
    recipe: value =>
      value && words(value.name, 255) && ['text', 'json', 'xml'].includes(value.kind) && whole(value.rows, 0, MAX_ROWS) && whole(value.columns, 0, MAX_COLUMNS)
        ? {
            name: value.name,
            kind: value.kind,
            ...(words(value.sign, 1) && value.sign ? { sign: value.sign } : {}),
            rows: value.rows,
            columns: value.columns,
            steps: imports.tidySteps(value.steps)
          }
        : null,
    sparks: list =>
      listOf(list)
        .filter(
          spark => whole(spark?.row, 0, MAX_ROWS - 1) && whole(spark.col, 0, MAX_COLUMNS - 1) && isRange(spark.range) && ['line', 'column'].includes(spark.type)
        )
        .map(spark => ({
          row: spark.row,
          col: spark.col,
          range: copyRange(spark.range),
          type: spark.type
        })),
    pivot: value =>
      value &&
      words(value.sheet, 100) &&
      isRange(value.range) &&
      whole(value.row, 0, MAX_COLUMNS) &&
      (value.column === null || whole(value.column, 0, MAX_COLUMNS)) &&
      whole(value.value, 0, MAX_COLUMNS) &&
      TOTALS.includes(value.by)
        ? {
            sheet: value.sheet,
            range: copyRange(value.range),
            row: value.row,
            column: value.column,
            value: value.value,
            by: value.by
          }
        : null,
    checks: list => listOf(list).filter(isRange).map(copyRange),
    breaks: value => {
      const tidy = (list, most) =>
        [...new Set((Array.isArray(list) ? list : []).filter(line => whole(line, 1, most - 1)))].sort((a, b) => a - b).slice(0, 1000);
      const [rows, columns] = [tidy(value?.rows, MAX_ROWS), tidy(value?.columns, MAX_COLUMNS)];
      return rows.length || columns.length ? { rows, columns } : null;
    },
    // Words above and below each printed page, and how many rows and columns come back on every page.
    marks: value => {
      const sides = ['header', 'footer'].map(side =>
        Array.isArray(value?.[side]) && value[side].length === 3 && value[side].every(text => words(text, 255)) ? value[side].slice() : ['', '', '']
      );
      return sides.flat().some(text => text.trim()) ? { header: sides[0], footer: sides[1] } : null;
    },
    titles: value => {
      const [rows, columns] = [value?.rows, value?.columns].map(count => (whole(count, 0, 100) ? count : 0));
      return rows || columns ? { rows, columns } : null;
    },
    // The cells that are printed, when only a part of the sheet belongs on paper.
    area: value => (isRange(value) ? copyRange(value) : null),
    paper: value =>
      value && PAPERS.includes(value.paper) && PAPER_MARGINS.includes(value.margins) && typeof value.landscape === 'boolean'
        ? {
            paper: value.paper,
            landscape: value.landscape,
            margins: value.margins,
            // The sheet is made smaller to fit on one page, or on the width of one page.
            ...(['sheet', 'columns'].includes(value.scaling) ? { scaling: value.scaling } : {}),
            ...(value.headings === true ? { headings: true } : {})
          }
        : null,
    scenarios: list =>
      listOf(list)
        .slice(0, 100)
        .filter(item => words(item?.name, 100) && item.name.trim() && item.values && typeof item.values === 'object')
        .map(item => ({
          name: item.name.trim(),
          ...(words(item.note, 1000) && item.note.trim() ? { note: item.note.trim() } : {}),
          values: Object.fromEntries(
            Object.entries(item.values)
              .filter(([address, value]) => ADDRESS.test(address) && words(value, 32767))
              .slice(0, 32)
          )
        })),
    watches: list => [...new Set(listOf(list).filter(address => typeof address === 'string' && ADDRESS.test(address)))],
    // Where the words in a cell lead, and what is said about it.
    links: value =>
      Object.fromEntries(
        Object.entries(value && typeof value === 'object' ? value : {})
          .filter(([address, link]) => ADDRESS.test(address) && links.isLink(link?.to))
          .slice(0, 10000)
          .map(([address, { to, tip }]) => [address, { to, ...(words(tip, 255) && tip.trim() ? { tip: tip.trim() } : {}) }])
      ),
    shapes: list => objectsOf(list, shapes.clean, [4, 4, 200, 120]),
    controls: list => objectsOf(list, controls.clean, [24, 22, 150, 34]),
    timelines: list =>
      objectsOf(
        list,
        item =>
          whole(item.column, 0, MAX_COLUMNS - 1) && ['years', 'quarters', 'months', 'days'].includes(item.level)
            ? {
                column: item.column,
                level: item.level,
                ...(whole(item.from, 0, 200000) && whole(item.to, item.from, 200000) ? { from: item.from, to: item.to } : {})
              }
            : null,
        [260, 110, 460, 130]
      ),
    // Cells the checker does not talk about again.
    ignored: list => [...new Set(listOf(list).filter(address => typeof address === 'string' && ADDRESS.test(address)))],
    views: list =>
      listOf(list)
        .slice(0, 100)
        .filter(view => words(view?.name, 100) && view.name.trim())
        .map(view => ({
          name: view.name.trim(),
          zoom: size(view.zoom, 10, 400, 100),
          ...(typeof view.cell === 'string' && ADDRESS.test(view.cell) ? { cell: view.cell } : {}),
          filter: filterOf(view.filter),
          parts: Object.fromEntries(
            VIEW_PARTS.map(name => [name, view.parts?.[name] === undefined ? null : CLEANERS[name](view.parts[name])]).filter(([, part]) => !isEmpty(part))
          )
        })),
    hiddenRows: list => [...new Set((Array.isArray(list) ? list : []).filter(row => whole(row, 0, MAX_ROWS - 1)))].sort((a, b) => a - b),
    locked: value => value === true,
    // Words in a cell that look different from the rest of it. Whether they still match the cell's words is checked with the cells.
    runs: value =>
      Object.fromEntries(
        Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
          .filter(([address]) => ADDRESS.test(address))
          .slice(0, MAX_RUN_CELLS)
          .map(([address, list]) => [address, richText.cleanRuns(list)])
          .filter(([, list]) => list)
      ),
    // Row heights set by hand, in points by row from 0. Other rows fit their words.
    heights: value => rowHeights.clean(value)
  };
  function filterOf(value) {
    const isColumn = column => /^(?:0|[1-9]\d*)$/.test(column) && Number(column) < MAX_COLUMNS;
    return {
      enabled: value?.enabled === true,
      filters: Object.fromEntries(
        Object.entries(value?.filters && typeof value.filters === 'object' ? value.filters : {}).filter(
          ([column, kept]) => isColumn(column) && Array.isArray(kept) && kept.length <= 10000 && kept.every(text => words(text, 32767))
        )
      )
    };
  }
  function iconChoices({ value, steps, by, reverse, only }) {
    const isRight =
      Array.isArray(steps) &&
      steps.length === iconSets.SETS[value].count - 1 &&
      steps.every((step, at) => Number.isFinite(step) && (!at || step >= steps[at - 1]));
    return {
      ...(isRight ? { steps: steps.slice(), ...(by === 'number' ? { by } : {}) } : {}),
      ...(reverse === true ? { reverse } : {}),
      ...(only === true ? { only } : {})
    };
  }
  function objectsOf(list, tidy, sizes) {
    return listOf(list).flatMap(item => {
      const kept = words(item?.id, 100) && item.id ? tidy(item) : null;
      return kept ? [{ id: item.id, ...kept, place: placeOf(item.place, sizes) }] : [];
    });
  }
  function placeOf(place, [leastWide, leastHigh, wide, high]) {
    return {
      x: size(place?.x, 0, 1e6, 40),
      y: size(place?.y, 0, 1e7, 40),
      width: size(place?.width, leastWide, 4000, wide),
      height: size(place?.height, leastHigh, 4000, high)
    };
  }
  function listOf(value) {
    return Array.isArray(value) ? value.slice(0, MOST) : [];
  }
  function size(value, low, high, otherwise) {
    return Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : otherwise;
  }
  const isEmpty = value =>
    !value || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length);

  // Gives back only what is right and in use, or null when there is nothing.
  function clean(value) {
    if (!value || typeof value !== 'object') return null;
    const kept = {};
    for (const [name, tidy] of Object.entries(CLEANERS)) {
      const part = value[name] === undefined ? null : tidy(value[name]);
      if (!isEmpty(part)) kept[name] = part;
    }
    return Object.keys(kept).length ? kept : null;
  }
  // For files from disk: anything wrong stops the file from opening instead of being thrown away quietly.
  function check(value) {
    if (value === undefined || value === null) return null;
    const kept = clean(value);
    // Runs and row heights that are wrong are left out quietly: the cell keeps its words, only their looks go.
    const withoutRuns = item => Object.fromEntries(Object.entries(item ?? {}).filter(([name]) => name !== 'runs' && name !== 'heights'));
    const inOrder = item =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map(key => [key, inOrder(item[key])])
          )
        : Array.isArray(item)
          ? item.map(inOrder)
          : item;
    if (JSON.stringify(inOrder(withoutRuns(kept))) !== JSON.stringify(inOrder(withoutRuns(value))))
      throw new Error(
        'The Brightdesk Sheets workbook contains an invalid chart, picture, rule, list, comment, link, view, shape, control, group or merged cell.'
      );
    return kept;
  }

  /* ---------- merged cells ---------- */
  const mergeAt = (merges, row, col) => (merges || []).find(range => holds(range, row, col)) || null;
  function merge(merges, range) {
    let next = copyRange(range);
    let rest = (merges || []).slice();
    for (let touching = rest.filter(other => touches(other, next)); touching.length; touching = rest.filter(other => touches(other, next))) {
      for (const other of touching)
        next = {
          top: Math.min(next.top, other.top),
          left: Math.min(next.left, other.left),
          bottom: Math.max(next.bottom, other.bottom),
          right: Math.max(next.right, other.right)
        };
      rest = rest.filter(other => !touching.includes(other));
    }
    return isOneCell(next) ? rest : [...rest, next];
  }
  const split = (merges, range) => (merges || []).filter(other => !touches(other, range));

  /* ---------- colour rules ---------- */
  const number = value =>
    typeof value === 'number' ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
  const lower = value => String(value ?? '').toLocaleLowerCase();
  const mix = (colour, part) =>
    `#${[1, 3, 5]
      .map(at =>
        Math.round(255 + (parseInt(colour.slice(at, at + 2), 16) - 255) * part)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`.toUpperCase();

  function prepareRules(rules, valueAt) {
    const ready = (rules || []).map(rule => {
      const first = number(rule.value);
      const second = number(rule.value2);
      const look = { fill: rule.fill || null, color: rule.color || null };
      const all = [];
      if (['duplicate', 'top', 'scale', 'bars', 'icons'].includes(rule.type)) {
        for (let row = rule.range.top; row <= rule.range.bottom; row += 1)
          for (let col = rule.range.left; col <= rule.range.right; col += 1) all.push(valueAt(row, col));
      }
      const numbers = all.map(number).filter(value => value !== null);
      const high = numbers.reduce((a, b) => Math.max(a, b), -Infinity);
      const low = numbers.reduce((a, b) => Math.min(a, b), Infinity);
      const seen = new Map();
      all.forEach(value => seen.set(lower(value), (seen.get(lower(value)) || 0) + 1));
      const least = numbers.toSorted((a, b) => b - a)[Math.max(1, first || 10) - 1] ?? low;
      const tests = {
        greater: value => number(value) !== null && first !== null && number(value) > first,
        less: value => number(value) !== null && first !== null && number(value) < first,
        between: value =>
          number(value) !== null && first !== null && second !== null && number(value) >= Math.min(first, second) && number(value) <= Math.max(first, second),
        equal: value => (first !== null && number(value) !== null ? number(value) === first : lower(value) !== '' && lower(value) === lower(rule.value)),
        contains: value => Boolean(rule.value) && lower(value).includes(lower(rule.value)),
        duplicate: value => lower(value) !== '' && seen.get(lower(value)) > 1,
        top: value => number(value) !== null && number(value) >= least
      };
      return {
        range: rule.range,
        look: value => {
          const amount = number(value);
          if (rule.type === 'scale')
            return amount === null
              ? null
              : {
                  fill: mix(rule.fill || '#12703F', high === low ? 1 : (amount - low) / (high - low)),
                  scaled: true
                };
          if (rule.type === 'bars')
            return amount === null
              ? null
              : {
                  bar: high > 0 ? Math.max(0, amount / high) : 0,
                  barColour: rule.fill || '#B7DFC8'
                };
          if (rule.type === 'icons') {
            if (amount === null) return null;
            const { count } = iconSets.SETS[rule.value];
            const steps = rule.steps || iconSets.usualSteps(count);
            const at = steps.filter(step => amount >= (rule.by === 'number' ? step : low + ((high - low) * step) / 100)).length;
            return { icon: { set: rule.value, at: rule.reverse ? count - 1 - at : at, ...(rule.only ? { only: true } : {}) } };
          }
          return tests[rule.type](value) ? look : null;
        }
      };
    });
    return (row, col) => {
      let answer = null;
      for (const rule of ready) {
        if (!holds(rule.range, row, col)) continue;
        const look = rule.look(valueAt(row, col));
        // The first rule that fits wins, as in other programs.
        if (look)
          answer = {
            ...look,
            ...Object.fromEntries(Object.entries(answer || {}).filter(([, value]) => value))
          };
      }
      return answer;
    };
  }

  /* ---------- drop-down lists ---------- */
  function choicesAt(lists, row, col, read) {
    const list = (lists || []).findLast(item => holds(item.range, row, col));
    if (!list) return null;
    const choices = list.source ? read(list.source) : list.choices;
    return [...new Set(choices.map(String).filter(choice => choice.trim()))];
  }
  const accepts = (choices, value) => !String(value ?? '').trim() || String(value).startsWith('=') || choices.some(choice => lower(choice) === lower(value));

  /* ---------- moving with rows and columns ---------- */
  function moveLines(value, { change, kind, at, count }) {
    if (!value) return null;
    const [from, to, part] = kind === 'row' ? ['top', 'bottom', 'row'] : ['left', 'right', 'col'];
    const isGone = index => change === 'delete' && index >= at && index < at + count;
    const moved = index => (change === 'insert' ? (index >= at ? index + count : index) : index >= at + count ? index - count : index);
    const moveRange = range => {
      const low = isGone(range[from]) ? at : moved(range[from]);
      const high = isGone(range[to]) ? at - 1 : moved(range[to]);
      return high < low ? null : { ...range, [from]: low, [to]: high };
    };
    const follow = list => (list || []).map(item => ({ ...item, range: moveRange(item.range) })).filter(item => item.range);
    const moveText = text =>
      references.mapReferences(text, ({ whole: line, start, end, sheet }) => {
        if (sheet || (line && line !== kind)) return null;
        const range = moveRange({
          [from]: start[part],
          [to]: (end || start)[part]
        });
        return range
          ? {
              start: { ...start, [part]: range[from] },
              end: end && { ...end, [part]: range[to] }
            }
          : references.GONE;
      });
    // The new address of one cell, or null when it is gone.
    const moveAddress = address => {
      const [, letters, digits] = ADDRESS.exec(address);
      const spot = {
        row: Number(digits) - 1,
        col: references.toIndex(letters)
      };
      if (isGone(spot[part])) return null;
      spot[part] = moved(spot[part]);
      return references.toLetters(spot.col) + (spot.row + 1);
    };
    const moveKeys = item =>
      Object.fromEntries(
        Object.entries(item)
          .map(([address, text]) => [moveAddress(address), text])
          .filter(([address]) => address)
      );
    const titleLines = lines => {
      if (change === 'insert') return at < lines ? lines + count : lines;
      return lines - Math.max(0, Math.min(lines, at + count) - Math.min(lines, at));
    };
    const comments = moveKeys(value.comments || {});
    const moveFilter = ({ enabled, filters }) => ({
      enabled,
      filters:
        kind === 'row'
          ? filters
          : Object.fromEntries(
              Object.entries(filters)
                .filter(([column]) => !isGone(Number(column)))
                .map(([column, kept]) => [moved(Number(column)), kept])
            )
    });
    const moveView = view => {
      const { cell, ...rest } = view;
      const next = cell && moveAddress(cell);
      return {
        ...rest,
        ...(next ? { cell: next } : {}),
        filter: moveFilter(view.filter),
        parts: moveLines(view.parts, { change, kind, at, count }) || {}
      };
    };
    return clean({
      ...value,
      merges: (value.merges || []).map(moveRange).filter(Boolean),
      rules: follow(value.rules),
      lists: follow(value.lists).map(list => (list.source ? { ...list, source: moveText(list.source) } : list)),
      charts: follow(value.charts),
      groups: (value.groups || []).flatMap(group => {
        if (group.kind !== kind) return [group];
        const low = isGone(group.from) ? at : moved(group.from);
        const high = isGone(group.to) ? at - 1 : moved(group.to);
        return high < low ? [] : [{ ...group, from: low, to: high }];
      }),
      slicers: (value.slicers || []).flatMap(slicer => {
        if (kind === 'row') return [slicer];
        return isGone(slicer.column) ? [] : [{ ...slicer, column: moved(slicer.column) }];
      }),
      sparks: follow((value.sparks || []).filter(spark => !isGone(spark[part]))).map(spark => ({ ...spark, [part]: moved(spark[part]) })),
      comments,
      scenarios: (value.scenarios || []).map(item => ({ ...item, values: moveKeys(item.values) })),
      watches: (value.watches || []).map(moveAddress).filter(Boolean),
      ignored: (value.ignored || []).map(moveAddress).filter(Boolean),
      links: moveKeys(value.links || {}),
      runs: moveKeys(value.runs || {}),
      heights: kind === 'row' ? rowHeights.move(value.heights, { change, at, count }) : value.heights,
      controls: (value.controls || []).map(control => {
        const link = control.link && moveText(`=${control.link}`).slice(1);
        return { ...control, link: link.includes('#') ? '' : link };
      }),
      views: (value.views || []).map(moveView),
      checks: (value.checks || []).map(moveRange).filter(Boolean),
      breaks: value.breaks && {
        ...value.breaks,
        [kind === 'row' ? 'rows' : 'columns']: value.breaks[kind === 'row' ? 'rows' : 'columns'].filter(line => !isGone(line)).map(moved)
      },
      titles: value.titles && { ...value.titles, [kind === 'row' ? 'rows' : 'columns']: titleLines(value.titles[kind === 'row' ? 'rows' : 'columns']) },
      area: value.area && moveRange(value.area),
      hiddenRows: kind === 'row' ? (value.hiddenRows || []).filter(row => !isGone(row)).map(moved) : value.hiddenRows
    });
  }

  return Object.freeze({
    CHARTS,
    RULES,
    VIEW_PARTS,
    TOTALS,
    MOST_PICTURE,
    clean,
    check,
    holds,
    touches,
    merge,
    mergeAt,
    split,
    prepareRules,
    choicesAt,
    accepts,
    moveLines
  });
});
