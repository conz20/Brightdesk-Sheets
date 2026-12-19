// Reads tables from text, JSON and XML files, and cleans them in steps that can be used again.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./sheet-list-tools.js') : root.BrightdeskSheetListTools);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetImport = api;
})(typeof window === 'undefined' ? globalThis : window, tools => {
  'use strict';

  const MOST_CELLS = 250_000;
  const KINDS = [
    ['', 'As it is'],
    ['text', 'Words'],
    ['number', 'Number'],
    ['dayFirst', 'Date, day first'],
    ['monthFirst', 'Date, month first']
  ];
  const tooMany = () => new Error('This file holds more than 250,000 cells, which is the most a workbook can hold.');

  /* ---------- reading ---------- */
  function readText(text, chosen = null) {
    const words = String(text).replace(/^\uFEFF/, '');
    const sign =
      chosen ||
      tools.guessSign(
        words
          .slice(0, 20000)
          .split(/\r\n|\n|\r/)
          .slice(0, 50)
      );
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    let count = 0;
    const endCell = () => {
      row.push(cell);
      cell = '';
      if ((count += 1) > MOST_CELLS) throw tooMany();
    };
    for (let at = 0; at < words.length; at += 1) {
      const letter = words[at];
      if (quoted) {
        if (letter !== '"') cell += letter;
        else if (words[at + 1] === '"') cell += words[(at += 1)];
        else quoted = false;
      } else if (letter === '"' && cell === '') quoted = true;
      else if (letter === sign) endCell();
      else if (letter === '\n' || letter === '\r') {
        if (letter === '\r' && words[at + 1] === '\n') at += 1;
        endCell();
        rows.push(row);
        row = [];
      } else cell += letter;
    }
    if (cell !== '' || row.length) {
      endCell();
      rows.push(row);
    }
    return { sign, rows };
  }

  // Every name gets its own column, in the order the names are first met.
  function tableOf(records) {
    const headings = new Map();
    records.forEach(record => Object.keys(record).forEach(name => headings.has(name) || headings.set(name, headings.size)));
    if ((records.length + 1) * headings.size > MOST_CELLS) throw tooMany();
    return [[...headings.keys()], ...records.map(record => [...headings.keys()].map(name => record[name] ?? ''))];
  }
  const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
  function flatten(value, name = '', into = {}) {
    for (const [key, part] of Object.entries(value)) {
      const full = name ? `${name}.${key}` : key;
      if (isRecord(part)) flatten(part, full, into);
      else if (Array.isArray(part)) into[full] = part.map(item => (item && typeof item === 'object' ? JSON.stringify(item) : String(item ?? ''))).join(', ');
      else into[full] = part === null || part === undefined ? '' : String(part);
    }
    return into;
  }
  // The longest list anywhere near the top is taken as the table.
  function longestList(value, deep = 0) {
    if (Array.isArray(value)) return value;
    if (!isRecord(value) || deep > 4) return null;
    return Object.values(value)
      .map(part => longestList(part, deep + 1))
      .filter(Boolean)
      .reduce((best, list) => (best && best.length >= list.length ? best : list), null);
  }
  function readJson(text) {
    let value;
    try {
      value = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('This is not a JSON file that can be read.');
    }
    const list = longestList(value) || [value];
    if (list.length && list.every(Array.isArray)) {
      if (list.reduce((sum, row) => sum + row.length, 0) > MOST_CELLS) throw tooMany();
      return list.map(row => row.map(cell => (cell === null || cell === undefined ? '' : typeof cell === 'object' ? JSON.stringify(cell) : String(cell))));
    }
    return tableOf(list.map(item => (isRecord(item) ? flatten(item) : { value: String(item ?? '') })));
  }
  // `tree` is { name, text, attributes, parts }. The name that is there most often, next to itself, is the row.
  function readXml(tree) {
    let best = [];
    const look = part => {
      const byName = Map.groupBy(part.parts, item => item.name);
      for (const list of byName.values()) if (list.length > best.length || (list.length === best.length && !best.length)) best = list;
      part.parts.forEach(look);
    };
    look(tree);
    const record = (part, name = '', into = {}) => {
      for (const [key, value] of Object.entries(part.attributes || {})) into[name ? `${name}.${key}` : key] = String(value);
      for (const item of part.parts) {
        const full = name ? `${name}.${item.name}` : item.name;
        if (item.parts.length || Object.keys(item.attributes || {}).length) record(item, full, into);
        if (!item.parts.length && item.text?.trim()) into[full] = into[full] ? `${into[full]}, ${item.text.trim()}` : item.text.trim();
      }
      if (!part.parts.length && part.text?.trim() && !name) into.value = part.text.trim();
      return into;
    };
    return tableOf(best.length ? best.map(part => record(part)) : [record(tree)]);
  }

  /* ---------- cleaning ---------- */
  function toNumber(value) {
    const words = value.trim();
    const minus = /^\(.*\)$/.test(words) || /^[-−]/.test(words) || /-$/.test(words);
    const digits = words.replace(/[^\d.eE%+]/g, '');
    const number = Number(digits.replace('%', ''));
    if (!digits || !/\d/.test(digits) || !Number.isFinite(number)) return value;
    return String(Number(((minus ? -number : number) / (digits.includes('%') ? 100 : 1)).toPrecision(15)));
  }
  function toDate(value, dayFirst) {
    const words = value.trim();
    const own = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(words);
    const other = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})\b/.exec(words);
    let parts = own && own.slice(1).map(Number);
    if (!parts && other) {
      const [first, second, year] = other.slice(1).map(Number);
      parts = [year < 100 ? year + (year < 50 ? 2000 : 1900) : year, dayFirst ? second : first, dayFirst ? first : second];
    }
    if (!parts) {
      const named = /^(\d{1,2}) ([a-z]{3})[a-z]*\.? (\d{4})/i.exec(words);
      const month = named && 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(named[2].toLowerCase()) + 1;
      if (month) parts = [Number(named[3]), month, Number(named[1])];
    }
    if (!parts) return value;
    const day = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const right = day.getUTCMonth() === parts[1] - 1 && day.getUTCDate() === parts[2];
    return right ? day.toISOString().slice(0, 10) : value;
  }
  // A file may hold words that look like a formula. They stay words.
  const asWords = value => (value.trimStart().startsWith('=') ? `'${value}` : value);
  const compare = (a, b) => {
    if (!a || !b) return a === b ? 0 : a ? -1 : 1;
    const [x, y] = [Number(a), Number(b)];
    return Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  };

  function clean(source, steps) {
    const columns = steps.columns || [];
    let rows = source.slice(steps.skip || 0).map(row => row.map(value => String(value ?? '')));
    const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
    rows = rows.map(row => [...row, ...Array(width - row.length).fill('')]);
    if (steps.trim) rows = rows.map(row => row.map(value => value.replace(/\s+/g, ' ').trim()));
    let headings = steps.headings ? rows.shift() : null;
    if (steps.emptyRows) rows = rows.filter(row => row.some(value => value.trim()));
    rows = rows.map(row =>
      row.map((value, at) => {
        const kind = columns[at]?.kind;
        if (!kind || !value.trim() || kind === 'text') return value;
        return kind === 'number' ? toNumber(value) : toDate(value, kind === 'dayFirst');
      })
    );
    if (steps.holds?.words) {
      const words = steps.holds.words.toLocaleLowerCase();
      rows = rows.filter(row => (row[steps.holds.column] || '').toLocaleLowerCase().includes(words));
    }
    if (steps.repeats) {
      const kept = tools.keepRows(rows, rows[0]?.map((_, at) => at).filter(at => !columns[at]?.leave) || [], false);
      rows = kept.map(at => rows[at]);
    }
    if (steps.order) {
      const { column, down } = steps.order;
      rows = rows.toSorted((a, b) => compare(a[column], b[column]) * (down ? -1 : 1));
    }
    if (headings) rows.unshift((headings = headings.map((value, at) => columns[at]?.name || value)));
    return rows.map(row => row.filter((_, at) => !columns[at]?.leave).map(asWords));
  }

  // The steps as they are kept in a sheet. Anything that is not right is left out.
  function tidySteps(steps) {
    const whole = (value, high) => Number.isInteger(value) && value >= 0 && value <= high;
    const kept = {};
    if (!isRecord(steps)) return kept;
    if (whole(steps.skip, 100_000) && steps.skip) kept.skip = steps.skip;
    for (const name of ['headings', 'trim', 'emptyRows', 'repeats']) if (steps[name] === true) kept[name] = true;
    if (Array.isArray(steps.columns))
      kept.columns = steps.columns.slice(0, 1000).map(column => ({
        ...(typeof column?.name === 'string' && column.name && column.name.length <= 255 ? { name: column.name } : {}),
        ...(KINDS.some(([kind]) => kind && kind === column?.kind) ? { kind: column.kind } : {}),
        ...(column?.leave === true ? { leave: true } : {})
      }));
    if (
      isRecord(steps.holds) &&
      whole(steps.holds.column, 16_383) &&
      typeof steps.holds.words === 'string' &&
      steps.holds.words &&
      steps.holds.words.length <= 255
    )
      kept.holds = { column: steps.holds.column, words: steps.holds.words };
    if (isRecord(steps.order) && whole(steps.order.column, 16_383))
      kept.order = {
        column: steps.order.column,
        ...(steps.order.down === true ? { down: true } : {})
      };
    return kept;
  }

  return Object.freeze({
    KINDS,
    readText,
    readJson,
    readXml,
    clean,
    tidySteps
  });
});
