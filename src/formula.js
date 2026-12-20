// The Brightdesk Sheets formula engine: reads a formula, works it out and returns a number, words, TRUE or FALSE, or an error name.
((root, factory) => {
  const load = name => {
    try {
      return require(name);
    } catch {
      return null;
    }
  };
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(root, () => (inNode ? load('./vendor/formulajs/formula.min.js') : root.formulajs));
  if (inNode) module.exports = api;
  root.BrightdeskFormula = api;
})(typeof window === 'undefined' ? globalThis : window, (root, extraLibrary) => {
  'use strict';

  const MAX_ROWS = 1_048_576;
  const MAX_COLUMNS = 16_384;
  const MAX_RANGE_CELLS = 250_000;
  const DAY = 86_400_000;
  const EPOCH = 25569; // The day number of 1 January 1970.

  class FormulaError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }
  const fail = code => {
    throw new FormulaError(code);
  };
  const VALUE = '#VALUE!';
  const isError = value => value instanceof FormulaError;

  // A block of cells: rows of values.
  class Matrix {
    constructor(rows) {
      this.rows = rows;
    }
    get height() {
      return this.rows.length;
    }
    get width() {
      return this.rows[0]?.length || 0;
    }
  }
  const column = values => new Matrix(values.map(value => [value]));
  const toMatrix = value => (value instanceof Matrix ? value : new Matrix([[value]]));

  function columnIndex(label) {
    let value = 0;
    for (const letter of label.toUpperCase()) value = value * 26 + letter.charCodeAt(0) - 64;
    return value - 1;
  }
  function columnLabel(index) {
    let text = '';
    for (let left = index + 1; left > 0; left = Math.floor((left - 1) / 26)) text = String.fromCharCode(65 + ((left - 1) % 26)) + text;
    return text;
  }

  /* ---------- what a typed cell means ---------- */
  function numericCellValue(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
    // Codes such as 0123, and numbers too long to keep exactly, stay as words.
    if (/^[+-]?0\d/.test(text)) return null;
    const digits = text
      .split(/e/i, 1)[0]
      .replace(/[+\-.]/g, '')
      .replace(/^0+/, '').length;
    if (digits > 15) return null;
    const number = Number(text);
    return !Number.isFinite(number) || (number === 0 && digits > 0) ? null : number;
  }

  const serialOf = (year, month, day) => Date.UTC(year, month, day) / DAY + EPOCH;
  function datePartsToSerial(year, month, day) {
    const full = year < 100 ? year + (year < 30 ? 2000 : 1900) : year;
    if (month < 1 || month > 12 || day < 1 || full < 1900 || full > 9999) return null;
    const date = new Date(Date.UTC(full, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? serialOf(full, month - 1, day) : null;
  }
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function dateFromText(text, order = 'dmy') {
    let found = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (found) return datePartsToSerial(+found[1], +found[2], +found[3]);
    found = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text);
    if (found) return order === 'mdy' ? datePartsToSerial(+found[3], +found[1], +found[2]) : datePartsToSerial(+found[3], +found[2], +found[1]);
    found = /^(\d{1,2})[ -]([a-z]{3,9})[ -](\d{2}|\d{4})$/i.exec(text);
    const month = found ? MONTHS.findIndex(name => name.startsWith(found[2].toLowerCase())) : -1;
    return month < 0 ? null : datePartsToSerial(+found[3], month + 1, +found[1]);
  }
  function timeFromText(text) {
    const found = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text);
    if (!found) return null;
    let hours = +found[1];
    if (found[4]) {
      if (hours < 1 || hours > 12) return null;
      hours = (hours % 12) + (/pm/i.test(found[4]) ? 12 : 0);
    }
    return hours > 23 || +found[2] > 59 || +(found[3] || 0) > 59 ? null : (hours * 3600 + +found[2] * 60 + +(found[3] || 0)) / 86400;
  }
  // Money, percentages and numbers with commas.
  function signedNumber(text) {
    const found = /^(-)?\s*[$£€]?\s*(-)?(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?\s*(%)?$/.exec(text);
    if (!found || (!found[3] && !found[4]) || !/[$£€,%]/.test(text)) return null;
    const number = Number(`${(found[3] || '0').replace(/,/g, '')}${found[4] || ''}`) / (found[5] ? 100 : 1);
    return found[1] || found[2] ? -number : number;
  }
  const textToNumber = (text, order) => numericCellValue(text) ?? signedNumber(text.trim()) ?? dateFromText(text.trim(), order) ?? timeFromText(text.trim());
  function typedValue(raw, order) {
    const text = raw.trim();
    if (!text) return null;
    if (/^true$/i.test(text)) return true;
    if (/^false$/i.test(text)) return false;
    return textToNumber(text, order) ?? raw;
  }

  /* ---------- reading a formula ---------- */
  const CELL = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i;
  const TOKENS = [
    ['space', /\s+/y],
    ['number', /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?![A-Z_])/iy],
    ['text', /"(?:[^"]|"")*"/y],
    ['error', /#(?:REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|SPILL!|CALC!)/iy],
    ['sheet', /(?:'(?:[^']|'')+'|[A-Z_\u00c0-\uffff][\w.\u00c0-\uffff]*)!/iy],
    ['columns', /\$?[A-Z]{1,3}:\$?[A-Z]{1,3}(?![\w(.])/iy],
    ['rows', /\$?[1-9]\d{0,6}:\$?[1-9]\d{0,6}(?![\w.])/iy],
    ['cell', /\$?[A-Z]{1,3}\$?[1-9]\d{0,6}(?![\w(.[])/iy],
    ['name', /[A-Z_\u00c0-\uffff\\][\w.\u00c0-\uffff]*/iy],
    ['table', /\[(?:[^[\]]|\[[^[\]]*\])*\]/y],
    ['sign', /<>|<=|>=|[+\-*/^&=<>%(),;{}:#]/y]
  ];

  function tokenise(source) {
    const tokens = [];
    let at = 0;
    while (at < source.length) {
      let token = null;
      for (const [type, pattern] of TOKENS) {
        // 1:3 is rows 1 to 3, so it must be tried before the plain number 1.
        if (type === 'number') {
          const rows = TOKENS.find(entry => entry[0] === 'rows')[1];
          rows.lastIndex = at;
          if (rows.test(source)) continue;
        }
        pattern.lastIndex = at;
        const found = pattern.exec(source);
        if (found) {
          token = { type, text: found[0] };
          break;
        }
      }
      if (!token) fail('#ERROR!');
      at += token.text.length;
      if (token.type !== 'space') tokens.push(token);
    }
    return tokens;
  }

  const POWER = {
    '=': 1,
    '<>': 1,
    '<': 1,
    '>': 1,
    '<=': 1,
    '>=': 1,
    '&': 2,
    '+': 3,
    '-': 3,
    '*': 4,
    '/': 4,
    '^': 5
  };

  function parse(source) {
    const tokens = tokenise(source);
    let at = 0;
    const peek = text => tokens[at]?.type === 'sign' && tokens[at].text === text;
    const take = text => {
      if (!peek(text)) fail('#ERROR!');
      at += 1;
    };
    const cellOf = text => {
      const found = CELL.exec(text);
      const place = found && {
        row: Number(found[2]) - 1,
        col: columnIndex(found[1])
      };
      if (!place || place.row >= MAX_ROWS || place.col >= MAX_COLUMNS) fail('#REF!');
      return place;
    };
    const block = (sheet, a, b) => ({
      type: 'ref',
      sheet,
      top: Math.min(a.row, b.row),
      bottom: Math.max(a.row, b.row),
      left: Math.min(a.col, b.col),
      right: Math.max(a.col, b.col),
      single: a === b
    });

    function reference(sheet) {
      const token = tokens[at++];
      if (token?.type === 'error') return { type: 'error', code: token.text.toUpperCase() };
      if (token?.type === 'columns') {
        const [a, b] = token.text.replace(/\$/g, '').split(':').map(columnIndex);
        if (Math.max(a, b) >= MAX_COLUMNS) fail('#REF!');
        return {
          type: 'ref',
          sheet,
          top: 0,
          bottom: Infinity,
          left: Math.min(a, b),
          right: Math.max(a, b)
        };
      }
      if (token?.type === 'rows') {
        const [a, b] = token.text.replace(/\$/g, '').split(':').map(Number);
        return {
          type: 'ref',
          sheet,
          top: Math.min(a, b) - 1,
          bottom: Math.max(a, b) - 1,
          left: 0,
          right: Infinity
        };
      }
      if (token?.type !== 'cell') fail('#ERROR!');
      const start = cellOf(token.text);
      if (peek('#')) {
        at += 1;
        return { type: 'spill', sheet, row: start.row, col: start.col };
      }
      if (!peek(':')) return block(sheet, start, start);
      at += 1;
      if (tokens[at]?.type !== 'cell') fail('#ERROR!');
      return block(sheet, start, cellOf(tokens[at++].text));
    }

    function list(close) {
      const items = [];
      if (!peek(close)) {
        for (;;) {
          items.push(peek(',') || peek(close) ? { type: 'missing' } : expression(0));
          if (!peek(',')) break;
          at += 1;
        }
      }
      take(close);
      return items;
    }

    function arrayConstant() {
      const rows = [[]];
      for (;;) {
        const node = prefix();
        const value =
          node.type === 'value'
            ? node.value
            : node.type === 'error'
              ? new FormulaError(node.code)
              : node.type === 'minus' && node.value.type === 'value'
                ? -node.value.value
                : fail('#ERROR!');
        rows[rows.length - 1].push(value);
        if (peek(',')) at += 1;
        else if (peek(';')) {
          at += 1;
          rows.push([]);
        } else break;
      }
      take('}');
      if (rows.some(row => row.length !== rows[0].length)) fail('#ERROR!');
      return { type: 'value', value: new Matrix(rows) };
    }

    function prefix() {
      const token = tokens[at];
      if (!token) fail('#ERROR!');
      if (token.type === 'sign') {
        at += 1;
        if (token.text === '-') return { type: 'minus', value: postfix(prefix()) };
        if (token.text === '+') return { type: 'plus', value: postfix(prefix()) };
        if (token.text === '{') return arrayConstant();
        if (token.text !== '(') fail('#ERROR!');
        const inner = expression(0);
        take(')');
        return inner;
      }
      if (token.type === 'number') {
        at += 1;
        const number = Number(token.text);
        const digits = token.text.split(/e/i, 1)[0].replace('.', '').replace(/^0+/, '').length;
        if (!Number.isFinite(number) || digits > 15 || (number === 0 && digits > 0)) fail(VALUE);
        return { type: 'value', value: number };
      }
      if (token.type === 'text') {
        at += 1;
        return {
          type: 'value',
          value: token.text.slice(1, -1).replace(/""/g, '"')
        };
      }
      if (token.type === 'sheet') {
        at += 1;
        const name = token.text.slice(0, -1);
        return reference(name.startsWith("'") ? name.slice(1, -1).replace(/''/g, "'") : name);
      }
      if (['cell', 'columns', 'rows', 'error'].includes(token.type)) return reference(null);
      if (token.type !== 'name') fail('#ERROR!');
      at += 1;
      if (tokens[at]?.type === 'table')
        return {
          type: 'table',
          name: token.text,
          part: tokens[at++].text.slice(1, -1)
        };
      if (!peek('(')) return /^(true|false)$/i.test(token.text) ? { type: 'value', value: /^true$/i.test(token.text) } : { type: 'name', name: token.text };
      at += 1;
      return {
        type: 'call',
        name: token.text.toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, ''),
        args: list(')')
      };
    }

    function postfix(start) {
      let node = start;
      for (;;) {
        if (peek('%')) {
          at += 1;
          node = { type: 'percent', value: node };
        } else if (peek('(') && ['call', 'name', 'apply'].includes(node.type)) {
          at += 1;
          node = { type: 'apply', target: node, args: list(')') };
        } else return node;
      }
    }

    function expression(least) {
      let left = postfix(prefix());
      while (tokens[at]?.type === 'sign' && POWER[tokens[at].text] > least) {
        const sign = tokens[at++].text;
        left = { type: 'sum', sign, left, right: expression(POWER[sign]) };
      }
      return left;
    }

    const tree = expression(0);
    if (at !== tokens.length) fail('#ERROR!');
    return tree;
  }

  const parsed = new Map();
  function parseCached(source) {
    let tree = parsed.get(source);
    if (!tree) {
      try {
        tree = parse(source);
      } catch (error) {
        if (!isError(error)) throw error;
        tree = { type: 'error', code: error.code };
      }
      if (parsed.size > 20_000) parsed.clear();
      parsed.set(source, tree);
    }
    return tree;
  }

  /* ---------- turning one kind of value into another ---------- */
  let order = 'dmy';
  const single = value => {
    const one = value instanceof Matrix ? (value.height === 1 && value.width === 1 ? value.rows[0][0] : fail(VALUE)) : value;
    if (isError(one)) throw one;
    return one;
  };
  function num(value) {
    const one = single(value);
    if (typeof one === 'number') return one;
    if (one === null || one === undefined) return 0;
    if (typeof one === 'boolean') return Number(one);
    return (typeof one === 'string' ? textToNumber(one, order) : null) ?? fail(VALUE);
  }
  function str(value) {
    const one = single(value);
    if (one === null || one === undefined) return '';
    if (typeof one === 'boolean') return one ? 'TRUE' : 'FALSE';
    return typeof one === 'number' ? String(tidy(one)) : String(one);
  }
  function bool(value) {
    const one = single(value);
    if (typeof one === 'string') return /^true$/i.test(one) ? true : /^false$/i.test(one) ? false : fail(VALUE);
    return Boolean(one);
  }
  const tidy = number => (Number.isFinite(number) ? Number(number.toPrecision(15)) : fail('#NUM!'));
  const given = value => value !== undefined && value !== null;
  const int = (value, otherwise) => (given(value) ? Math.trunc(num(value)) : otherwise);
  const cellsOf = value => (value instanceof Matrix ? value.rows.flat() : [value]);
  const everything = args => args.flatMap(cellsOf);

  // Numbers for SUM and its family: words and TRUE in cells are skipped, but count when typed into the formula itself.
  function numbers(args) {
    const found = [];
    for (const arg of args) {
      if (arg instanceof Matrix) {
        for (const value of arg.rows.flat()) {
          if (isError(value)) throw value;
          if (typeof value === 'number') found.push(value);
        }
      } else if (given(arg)) found.push(num(arg));
    }
    return found;
  }
  const add = values => {
    // Keeps the small parts that plain adding loses.
    let total = 0;
    let lost = 0;
    for (const value of values) {
      const next = total + value;
      lost += Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total;
      total = next;
    }
    return total + lost;
  };

  function compare(a, b) {
    const left = single(a);
    const right = single(b);
    const fill = (value, other) => (given(value) ? value : typeof other === 'string' ? '' : typeof other === 'boolean' ? false : 0);
    const x = fill(left, right);
    const y = fill(right, left);
    const rank = value => (typeof value === 'number' ? 0 : typeof value === 'string' ? 1 : 2);
    if (rank(x) !== rank(y)) return rank(x) - rank(y);
    if (typeof x === 'string') {
      const p = x.toLocaleLowerCase();
      const q = y.toLocaleLowerCase();
      return p === q ? 0 : p.localeCompare(q) || (p < q ? -1 : 1);
    }
    if (typeof x === 'number') return tidy(x) === tidy(y) ? 0 : x - y;
    return Number(x) - Number(y);
  }

  const SUMS = {
    '+': (a, b) => num(a) + num(b),
    '-': (a, b) => {
      const answer = num(a) - num(b);
      return Math.abs(answer) < Math.abs(num(a)) * 1e-15 ? 0 : answer;
    },
    '*': (a, b) => num(a) * num(b),
    '/': (a, b) => {
      const [top, below] = [num(a), num(b)];
      return below === 0 ? fail('#DIV/0!') : top / below;
    },
    '^': (a, b) => {
      const [base, power] = [num(a), num(b)];
      return base === 0 && power === 0 ? fail('#NUM!') : base === 0 && power < 0 ? fail('#DIV/0!') : tidy(base ** power);
    },
    '&': (a, b) => str(a) + str(b),
    '=': (a, b) => compare(a, b) === 0,
    '<>': (a, b) => compare(a, b) !== 0,
    '<': (a, b) => compare(a, b) < 0,
    '>': (a, b) => compare(a, b) > 0,
    '<=': (a, b) => compare(a, b) <= 0,
    '>=': (a, b) => compare(a, b) >= 0
  };

  const attempt = work => {
    try {
      return work();
    } catch (error) {
      if (isError(error)) return error;
      throw error;
    }
  };
  // Does the work for each cell when it is given a block of cells.
  function spread(work, args) {
    const blocks = args.filter(arg => arg instanceof Matrix);
    if (!blocks.length) return work(...args);
    const height = Math.max(...blocks.map(block => block.height));
    const width = Math.max(...blocks.map(block => block.width));
    if (height * width > MAX_RANGE_CELLS) fail('#NUM!');
    const pick = (arg, r, c) => {
      if (!(arg instanceof Matrix)) return arg;
      const row = arg.height === 1 ? 0 : r;
      const col = arg.width === 1 ? 0 : c;
      return row < arg.height && col < arg.width ? arg.rows[row][col] : new FormulaError('#N/A');
    };
    const rows = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => attempt(() => work(...args.map(arg => pick(arg, r, c))))));
    return height === 1 && width === 1 ? single(rows[0][0]) : new Matrix(rows);
  }

  /* ---------- number formats ---------- */
  const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dateOf = serial => new Date(Math.round((serial - EPOCH) * 86400) * 1000);
  const capital = word => word[0].toUpperCase() + word.slice(1);

  function formatDate(serial, pattern) {
    if (serial < 0) fail(VALUE);
    const date = dateOf(serial);
    const half = /am\/pm|a\/p/i.test(pattern);
    const pieces = pattern.match(/"[^"]*"|\\.|am\/pm|a\/p|y+|m+|d+|h+|s+|\[h+\]|[^]/gi) || [];
    const two = number => String(number).padStart(2, '0');
    return pieces
      .map((piece, index) => {
        const key = piece.toLowerCase();
        if (piece.startsWith('"')) return piece.slice(1, -1);
        if (piece.startsWith('\\')) return piece[1];
        if (/^y+$/.test(key)) return key.length <= 2 ? two(date.getUTCFullYear() % 100) : String(date.getUTCFullYear());
        if (/^d+$/.test(key)) {
          const day = date.getUTCDay();
          return key.length === 1 ? String(date.getUTCDate()) : key.length === 2 ? two(date.getUTCDate()) : key.length === 3 ? SHORT_DAYS[day] : LONG_DAYS[day];
        }
        if (/^h+$/.test(key)) {
          const hours = half ? date.getUTCHours() % 12 || 12 : date.getUTCHours();
          return key.length === 1 ? String(hours) : two(hours);
        }
        if (/^\[h+\]$/.test(key)) return String(Math.floor(serial * 24 + 1e-9));
        if (/^s+$/.test(key)) return key.length === 1 ? String(date.getUTCSeconds()) : two(date.getUTCSeconds());
        if (key === 'am/pm') return date.getUTCHours() < 12 ? 'AM' : 'PM';
        if (key === 'a/p') return date.getUTCHours() < 12 ? 'A' : 'P';
        if (/^m+$/.test(key)) {
          const letters = pieces.map(item => item.toLowerCase());
          const before = letters.slice(0, index).findLast(item => /^\[?[ymdhs]+\]?$/.test(item));
          const after = letters.slice(index + 1).find(item => /^\[?[ymdhs]+\]?$/.test(item));
          if (key.length <= 2 && (/h/.test(before || '') || /^s/.test(after || '')))
            return key.length === 1 ? String(date.getUTCMinutes()) : two(date.getUTCMinutes());
          const month = date.getUTCMonth();
          return key.length === 1
            ? String(month + 1)
            : key.length === 2
              ? two(month + 1)
              : key.length === 3
                ? capital(MONTHS[month]).slice(0, 3)
                : capital(MONTHS[month]);
        }
        return piece;
      })
      .join('');
  }

  function formatValue(value, format) {
    const sections = format.match(/(?:"[^"]*"|\\.|[^;])+|(?<=;)(?=;|$)/g) || [''];
    if (typeof value === 'string') return sections.length > 3 ? sections[3].replace(/"([^"]*)"/g, '$1').replace('@', value) : value;
    const number = num(value);
    let pattern = sections[0];
    let shown = number;
    if (number < 0 && sections[1]) {
      pattern = sections[1];
      shown = -number;
    } else if (number === 0 && sections[2]) pattern = sections[2];
    pattern = pattern.replace(/\[(?:\$([^\]-]*)[^\]]*|[a-z]+\d*)\]/gi, (match, money) => (/^\[h+\]$/i.test(match) ? match : money ? `"${money}"` : ''));
    if (/^general$/i.test(pattern)) return str(number);
    const bare = pattern.replace(/"[^"]*"|\\./g, '');
    if (/[ymdhs]/i.test(bare)) return formatDate(number, pattern);
    if (!/[0#?]/.test(bare)) return pattern.replace(/"([^"]*)"|\\(.)/g, (_, words, letter) => words ?? letter).replace('@', str(number));
    const percent = (bare.match(/%/g) || []).length;
    const body = /[0#?][0#?,.]*(?:E[+-]0+)?/i.exec(pattern.replace(/"[^"]*"|\\./g, hidden => '\u0001'.repeat(hidden.length)));
    const mask = body[0];
    const scale = /,+(?=$|\.)/.exec(mask.replace(/E.*$/i, ''));
    const amount = (Math.abs(shown) * 100 ** percent) / 1000 ** (scale ? scale[0].length : 0);
    let text;
    const power = /E([+-])(0+)$/i.exec(mask);
    const [whole, part = ''] = mask
      .replace(/E.*$/i, '')
      .replace(/,+(?=$|\.)/, '')
      .split('.');
    if (power) {
      const places = part.length;
      const [digits, exponent] = amount.toExponential(places).split('e');
      text = `${digits}E${Number(exponent) < 0 ? '-' : power[1] === '+' ? '+' : ''}${String(Math.abs(Number(exponent))).padStart(power[2].length, '0')}`;
    } else {
      let [left, right = ''] = round(amount, part.length).toFixed(part.length).split('.');
      const least = (whole.match(/0/g) || []).length;
      left = left === '0' && !least ? '' : left.padStart(least, '0');
      if (whole.includes(',')) left = left.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const keep = part.lastIndexOf('0') + 1;
      while (right.length > keep && right.endsWith('0')) right = right.slice(0, -1);
      text = left + (right ? `.${right}` : part && !part.includes('#') ? '.' : '');
    }
    const words = piece => piece.replace(/"([^"]*)"|\\(.)|_./g, (_, quoted, letter) => quoted ?? letter ?? ' ').replace(/\*./g, '');
    const negative = shown < 0 && /[1-9]/.test(text) ? '-' : '';
    return negative + words(pattern.slice(0, body.index)) + text + words(pattern.slice(body.index + mask.length));
  }

  /* ---------- helpers for the functions ---------- */
  function round(value, places) {
    if (places > 14) return value;
    const [digits, exponent = 0] = String(Math.abs(tidy(value))).split('e');
    const moved = Math.round(Number(`${digits}e${Number(exponent) + places}`));
    return Math.sign(value) * Number(`${moved}e${-places}`) || 0;
  }
  function roundTowards(value, places, way) {
    const moved = tidy(Number(`${tidy(Math.abs(value))}`) * 10 ** places);
    return (Math.sign(value) * way(moved)) / 10 ** places || 0;
  }

  const wildcard = (text, whole = true) =>
    new RegExp(
      (whole ? '^' : '') +
        text.replace(/~([*?~])|[*?]|[.+^${}()|[\]\\]/g, (match, plain) =>
          plain ? `\\${plain}` : match === '*' ? '[^]*' : match === '?' ? '[^]' : `\\${match}`
        ) +
        (whole ? '$' : ''),
      'i'
    );
  function matcher(condition) {
    const rule = single(condition);
    if (typeof rule !== 'string')
      return value =>
        given(value) &&
        !isError(value) &&
        (given(rule) ? typeof value === typeof rule && compare(value, rule) === 0 : compare(value, 0) === 0 && typeof value === 'number');
    const [, sign, rest] = /^(<>|<=|>=|=|<|>)?([^]*)$/.exec(rule);
    const number = rest.trim() ? textToNumber(rest, order) : null;
    const truth = /^(true|false)$/i.test(rest) ? /^true$/i.test(rest) : null;
    const target = number ?? truth ?? rest;
    if (sign && !['=', '<>'].includes(sign)) return value => given(value) && !isError(value) && typeof value === typeof target && SUMS[sign](value, target);
    let same;
    if (typeof target !== 'string') same = value => !isError(value) && typeof value === typeof target && compare(value, target) === 0;
    else if (target === '') same = sign === '=' ? value => !given(value) : value => !given(value) || value === '';
    else {
      const pattern = wildcard(target);
      same = value => typeof value === 'string' && pattern.test(value);
    }
    return sign === '<>' ? value => !same(value) : same;
  }
  // Which places pass every pair of block and condition.
  function chosen(pairs) {
    if (pairs.length < 2) fail(VALUE);
    const tests = [];
    for (let index = 0; index < pairs.length; index += 2) {
      if (index + 1 >= pairs.length) fail(VALUE);
      const block = toMatrix(pairs[index]);
      if (tests.length && (block.height !== tests[0].block.height || block.width !== tests[0].block.width)) fail(VALUE);
      tests.push({ block, test: matcher(pairs[index + 1]) });
    }
    const places = [];
    tests[0].block.rows.forEach((row, r) => row.forEach((_, c) => tests.every(({ block, test }) => test(block.rows[r][c])) && places.push([r, c])));
    return places;
  }
  const pickNumbers = (block, places) =>
    places
      .map(([r, c]) => block.rows[r]?.[c])
      .filter(value => {
        if (isError(value)) throw value;
        return typeof value === 'number';
      });
  const ifs =
    work =>
    (block, ...pairs) =>
      work(pickNumbers(toMatrix(block), chosen(pairs)));
  const mean = values => (values.length ? add(values) / values.length : fail('#DIV/0!'));

  function lookupPlace(wanted, values, mode = 0, back = false) {
    const target = single(wanted);
    const pattern = mode === 2 && typeof target === 'string' ? wildcard(target) : null;
    const indexes = [...values.keys()];
    if (back) indexes.reverse();
    const hit = indexes.find(index => {
      const value = values[index];
      if (isError(value) || !given(value)) return false;
      return pattern ? typeof value === 'string' && pattern.test(value) : typeof value === typeof (target ?? 0) && compare(value, target) === 0;
    });
    if (hit !== undefined || mode === 0 || mode === 2) return hit ?? -1;
    let best = -1;
    for (const index of indexes) {
      const value = values[index];
      if (isError(value) || !given(value) || typeof value !== typeof target) continue;
      const away = compare(value, target);
      if ((mode < 0 ? away < 0 : away > 0) && (best < 0 || (mode < 0 ? compare(value, values[best]) > 0 : compare(value, values[best]) < 0))) best = index;
    }
    return best;
  }
  // The last value that is not past the one wanted, for lists in order.
  function orderedPlace(wanted, values) {
    const target = single(wanted);
    let best = -1;
    values.forEach((value, index) => {
      if (!isError(value) && given(value) && typeof value === typeof target && compare(value, target) <= 0) best = index;
    });
    return best;
  }
  const line = block => {
    const cells = toMatrix(block);
    return cells.height === 1 ? cells.rows[0] : cells.width === 1 ? cells.rows.map(row => row[0]) : fail(VALUE);
  };
  const turn = block => new Matrix(Array.from({ length: block.width }, (_, c) => block.rows.map(row => row[c])));
  const keepRows = (block, rows) => (rows.length ? new Matrix(rows) : fail('#CALC!'));
  const sorted = (rows, keyOf, way) =>
    rows
      .map((row, index) => ({ row, index, keys: keyOf(row, index) }))
      .sort((a, b) => {
        for (let k = 0; k < a.keys.length; k += 1) {
          const [x, y] = [a.keys[k], b.keys[k]];
          // Empty cells go last whichever way the list runs.
          if (!given(x) || !given(y)) {
            if (given(x) !== given(y)) return given(x) ? -1 : 1;
            continue;
          }
          const answer = compare(x, y) * way[k];
          if (answer) return answer;
        }
        return a.index - b.index;
      })
      .map(item => item.row);

  const addMonths = (serial, months) => {
    const date = dateOf(Math.floor(serial));
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return serialOf(first.getUTCFullYear(), first.getUTCMonth(), Math.min(date.getUTCDate(), last));
  };
  const weekday = serial => (((Math.floor(serial) - 1) % 7) + 7) % 7; // 0 is Sunday.
  const holidays = value =>
    new Set(
      given(value)
        ? cellsOf(value)
            .filter(given)
            .map(item => Math.floor(num(item)))
        : []
    );
  function weekendDays(value) {
    if (!given(value)) return new Set([0, 6]);
    const one = single(value);
    if (typeof one === 'string')
      return /^[01]{7}$/.test(one) ? new Set([...one].flatMap((flag, index) => (flag === '1' ? [(index + 1) % 7] : []))) : fail(VALUE);
    const code = num(one);
    if (code >= 1 && code <= 7) return new Set([(code + 5) % 7, (code + 6) % 7]);
    return code >= 11 && code <= 17 ? new Set([code - 11]) : fail('#NUM!');
  }
  const nowSerial = () => {
    const now = new Date();
    return serialOf(now.getFullYear(), now.getMonth(), now.getDate()) + (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
  };
  const deviation = values => {
    const middle = mean(values);
    return add(values.map(value => (value - middle) ** 2));
  };
  const quantile = (values, part) => {
    const list = values.toSorted((a, b) => a - b);
    if (!list.length || part < 0 || part > 1) fail('#NUM!');
    const place = part * (list.length - 1);
    const low = Math.floor(place);
    return list[low] + (place - low) * ((list[low + 1] ?? list[low]) - list[low]);
  };
  const truths = args => {
    const found = [];
    for (const arg of args) {
      if (arg instanceof Matrix) {
        for (const value of arg.rows.flat()) {
          if (isError(value)) throw value;
          if (typeof value === 'number' || typeof value === 'boolean') found.push(Boolean(value));
        }
      } else if (arg !== undefined) found.push(bool(arg));
    }
    return found.length ? found : fail(VALUE);
  };
  const nth = (values, place) => (place >= 1 && place <= values.length ? values[Math.ceil(place) - 1] : fail('#NUM!'));
  const split = (text, marks) => {
    let parts = [text];
    for (const mark of marks) parts = parts.flatMap(part => (mark ? part.split(mark) : fail(VALUE)));
    return parts;
  };
  function around(text, mark, place, before) {
    const [source, sign] = [str(text), str(mark)];
    const wanted = int(place, 1);
    if (!wanted) fail(VALUE);
    const places = [];
    for (let at = source.indexOf(sign); sign && at >= 0; at = source.indexOf(sign, at + sign.length)) places.push(at);
    const at = places[wanted > 0 ? wanted - 1 : places.length + wanted];
    if (at === undefined) fail('#N/A');
    return before ? source.slice(0, at) : source.slice(at + sign.length);
  }
  const limit = text => (text.length > 32767 ? fail(VALUE) : text);

  /* ---------- functions that work on one value at a time ---------- */
  const EACH = {
    ABS: v => Math.abs(num(v)),
    SIGN: v => Math.sign(num(v)),
    SQRT: v => (num(v) < 0 ? fail('#NUM!') : Math.sqrt(num(v))),
    EXP: v => tidy(Math.exp(num(v))),
    LN: v => (num(v) <= 0 ? fail('#NUM!') : Math.log(num(v))),
    LOG10: v => (num(v) <= 0 ? fail('#NUM!') : Math.log10(num(v))),
    LOG: (v, base) =>
      num(v) <= 0 || (given(base) && num(base) <= 0)
        ? fail('#NUM!')
        : given(base) && num(base) === 1
          ? fail('#DIV/0!')
          : Math.log(num(v)) / Math.log(given(base) ? num(base) : 10),
    POWER: (a, b) => SUMS['^'](a, b),
    INT: v => Math.floor(tidy(num(v))),
    TRUNC: (v, p) => roundTowards(num(v), int(p, 0), Math.floor),
    ROUND: (v, p) => round(num(v), int(p, 0)),
    ROUNDUP: (v, p) => roundTowards(num(v), int(p, 0), Math.ceil),
    ROUNDDOWN: (v, p) => roundTowards(num(v), int(p, 0), Math.floor),
    MOD: (a, b) => (num(b) === 0 ? fail('#DIV/0!') : tidy(num(a) - num(b) * Math.floor(tidy(num(a) / num(b))))),
    QUOTIENT: (a, b) => (num(b) === 0 ? fail('#DIV/0!') : Math.trunc(num(a) / num(b))),
    MROUND: (a, b) => (num(b) === 0 ? 0 : num(a) * num(b) < 0 ? fail('#NUM!') : tidy(round(num(a) / num(b), 0) * num(b))),
    CEILING: (a, b) => {
      const [value, step] = [num(a), given(b) ? num(b) : 1];
      return step === 0 ? 0 : value > 0 && step < 0 ? fail('#NUM!') : tidy(Math.ceil(tidy(value / step)) * step);
    },
    FLOOR: (a, b) => {
      const [value, step] = [num(a), given(b) ? num(b) : 1];
      return step === 0 ? (value === 0 ? 0 : fail('#DIV/0!')) : value > 0 && step < 0 ? fail('#NUM!') : tidy(Math.floor(tidy(value / step)) * step);
    },
    EVEN: v => Math.sign(num(v)) * Math.ceil(Math.abs(num(v)) / 2) * 2 || 0,
    ODD: v => (num(v) === 0 ? 1 : Math.sign(num(v)) * (Math.ceil((Math.abs(num(v)) + 1) / 2) * 2 - 1)),
    FACT: v => {
      const top = int(v);
      if (top < 0 || top > 170) fail('#NUM!');
      let answer = 1;
      for (let n = 2; n <= top; n += 1) answer *= n;
      return answer;
    },
    COMBIN: (a, b) => {
      const [n, k] = [int(a), int(b)];
      if (n < 0 || k < 0 || k > n) fail('#NUM!');
      let answer = 1;
      for (let i = 1; i <= Math.min(k, n - k); i += 1) answer = (answer * (n - Math.min(k, n - k) + i)) / i;
      return Math.round(answer);
    },
    PERMUT: (a, b) => {
      const [n, k] = [int(a), int(b)];
      if (n <= 0 || k < 0 || k > n) fail('#NUM!');
      let answer = 1;
      for (let i = 0; i < k; i += 1) answer *= n - i;
      return answer;
    },
    RADIANS: v => (num(v) * Math.PI) / 180,
    DEGREES: v => (num(v) * 180) / Math.PI,
    SIN: v => Math.sin(num(v)),
    COS: v => Math.cos(num(v)),
    TAN: v => Math.tan(num(v)),
    ASIN: v => tidy(Math.asin(num(v))),
    ACOS: v => tidy(Math.acos(num(v))),
    ATAN: v => Math.atan(num(v)),
    ATAN2: (x, y) => (num(x) === 0 && num(y) === 0 ? fail('#DIV/0!') : Math.atan2(num(y), num(x))),
    RANDBETWEEN: (a, b) => {
      const [low, high] = [Math.ceil(num(a)), Math.floor(num(b))];
      return low > high ? fail('#NUM!') : low + Math.floor(Math.random() * (high - low + 1));
    },
    NOT: v => !bool(v),
    N: v => (typeof single(v) === 'string' ? 0 : num(v)),
    T: v => (typeof single(v) === 'string' ? single(v) : ''),
    HYPERLINK: (to, text) => (text === undefined ? str(to) : single(text)),
    LEN: v => str(v).length,
    LEFT: (v, n) => (int(n, 1) < 0 ? fail(VALUE) : str(v).slice(0, int(n, 1))),
    RIGHT: (v, n) => (int(n, 1) < 0 ? fail(VALUE) : int(n, 1) === 0 ? '' : str(v).slice(-int(n, 1))),
    MID: (v, start, n) => (int(start) < 1 || int(n) < 0 ? fail(VALUE) : str(v).substr(int(start) - 1, int(n))),
    UPPER: v => str(v).toLocaleUpperCase(),
    LOWER: v => str(v).toLocaleLowerCase(),
    PROPER: v =>
      str(v)
        .toLocaleLowerCase()
        .replace(/(?<![\p{L}])\p{L}/gu, letter => letter.toLocaleUpperCase()),
    TRIM: v => str(v).replace(/ +/g, ' ').replace(/^ | $/g, ''),
    // eslint-disable-next-line no-control-regex
    CLEAN: v => str(v).replace(/[\u0000-\u001f]/g, ''),
    CHAR: v => (int(v) < 1 || int(v) > 255 ? fail(VALUE) : String.fromCharCode(int(v))),
    UNICHAR: v => (int(v) < 1 || int(v) > 0x10ffff ? fail(VALUE) : String.fromCodePoint(int(v))),
    CODE: v => (str(v) ? str(v).charCodeAt(0) : fail(VALUE)),
    UNICODE: v => (str(v) ? str(v).codePointAt(0) : fail(VALUE)),
    EXACT: (a, b) => str(a) === str(b),
    REPT: (v, n) => (int(n) < 0 || str(v).length * int(n) > 32767 ? fail(VALUE) : str(v).repeat(int(n))),
    SUBSTITUTE: (v, from, to, place) => {
      const [text, old, fresh] = [str(v), str(from), str(to)];
      if (!old) return text;
      if (!given(place)) return limit(text.split(old).join(fresh));
      if (int(place) < 1) fail(VALUE);
      const parts = text.split(old);
      return parts.length <= int(place) ? text : parts.slice(0, int(place)).join(old) + fresh + parts.slice(int(place)).join(old);
    },
    REPLACE: (v, start, n, fresh) =>
      int(start) < 1 || int(n) < 0 ? fail(VALUE) : str(v).slice(0, int(start) - 1) + str(fresh) + str(v).slice(int(start) - 1 + int(n)),
    FIND: (what, v, from) => {
      const at = int(from, 1) < 1 ? -1 : str(v).indexOf(str(what), int(from, 1) - 1);
      return at < 0 ? fail(VALUE) : at + 1;
    },
    SEARCH: (what, v, from) => {
      const start = int(from, 1) - 1;
      const at =
        start < 0 || start > str(v).length
          ? -1
          : str(v)
              .slice(start)
              .search(wildcard(str(what), false));
      return at < 0 ? fail(VALUE) : at + start + 1;
    },
    VALUE: v => (str(v).trim() ? num(v) : fail(VALUE)),
    NUMBERVALUE: (v, point, group) => {
      const text = str(v)
        .replaceAll(given(group) ? str(group) : ',', '')
        .replace(given(point) ? str(point) : '.', '.')
        .trim();
      return text ? num(text) : 0;
    },
    TEXT: (v, format) => formatValue(single(v) ?? 0, str(format)),
    FIXED: (v, places, plain) =>
      formatValue(round(num(v), int(places, 2)), `${given(plain) && bool(plain) ? '0' : '#,##0'}${int(places, 2) > 0 ? `.${'0'.repeat(int(places, 2))}` : ''}`),
    DOLLAR: (v, places) => formatValue(round(num(v), int(places, 2)), `$#,##0${int(places, 2) > 0 ? `.${'0'.repeat(int(places, 2))}` : ''}`),
    TEXTBEFORE: (v, mark, place) => around(v, mark, place, true),
    TEXTAFTER: (v, mark, place) => around(v, mark, place, false),
    DATE: (y, m, d) => {
      const year = int(y) < 1900 ? int(y) + 1900 : int(y);
      const serial = serialOf(year, int(m) - 1, int(d));
      return int(y) < 0 || year > 9999 || serial < 0 ? fail('#NUM!') : serial;
    },
    TIME: (h, m, s) => {
      const total = int(h) * 3600 + int(m) * 60 + int(s);
      return total < 0 ? fail('#NUM!') : (total % 86400) / 86400;
    },
    DATEVALUE: v => dateFromText(str(v).trim(), order) ?? fail(VALUE),
    TIMEVALUE: v => timeFromText(str(v).trim()) ?? fail(VALUE),
    YEAR: v => (num(v) < 0 ? fail('#NUM!') : dateOf(num(v)).getUTCFullYear()),
    MONTH: v => (num(v) < 0 ? fail('#NUM!') : dateOf(num(v)).getUTCMonth() + 1),
    DAY: v => (num(v) < 0 ? fail('#NUM!') : dateOf(num(v)).getUTCDate()),
    HOUR: v => dateOf(num(v)).getUTCHours(),
    MINUTE: v => dateOf(num(v)).getUTCMinutes(),
    SECOND: v => dateOf(num(v)).getUTCSeconds(),
    WEEKDAY: (v, kind) => {
      const day = weekday(num(v));
      const way = int(kind, 1);
      if (way === 1) return day + 1;
      if (way === 2) return day || 7;
      if (way === 3) return (day + 6) % 7;
      return way >= 11 && way <= 17 ? ((day - (way - 10) + 7) % 7) + 1 : fail('#NUM!');
    },
    ISOWEEKNUM: v => {
      const thursday = Math.floor(num(v)) - ((weekday(num(v)) + 6) % 7) + 3;
      return Math.floor((thursday - serialOf(dateOf(thursday).getUTCFullYear(), 0, 1)) / 7) + 1;
    },
    WEEKNUM: (v, kind) => {
      const way = int(kind, 1);
      if (way === 21) return EACH.ISOWEEKNUM(v);
      const first = serialOf(dateOf(num(v)).getUTCFullYear(), 0, 1);
      const start = way === 1 ? 0 : way === 2 ? 1 : way >= 11 && way <= 17 ? (way - 10) % 7 : fail('#NUM!');
      return Math.floor((Math.floor(num(v)) - first + ((weekday(first) - start + 7) % 7)) / 7) + 1;
    },
    EDATE: (v, months) => addMonths(num(v), int(months)),
    EOMONTH: (v, months) => {
      const date = dateOf(num(v));
      return serialOf(date.getUTCFullYear(), date.getUTCMonth() + int(months) + 1, 0);
    },
    DAYS: (end, start) => Math.floor(num(end)) - Math.floor(num(start)),
    DATEDIF: (a, b, unit) => {
      const [from, to] = [Math.floor(num(a)), Math.floor(num(b))];
      if (from > to) fail('#NUM!');
      const [x, y] = [dateOf(from), dateOf(to)];
      const months = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth() - (y.getUTCDate() < x.getUTCDate() ? 1 : 0);
      const kind = str(unit).toUpperCase();
      if (kind === 'D') return to - from;
      if (kind === 'M') return months;
      if (kind === 'Y') return Math.floor(months / 12);
      if (kind === 'YM') return months % 12;
      if (kind === 'MD') return to - addMonths(from, months);
      if (kind === 'YD') return to - addMonths(from, Math.floor(months / 12) * 12);
      return fail('#NUM!');
    }
  };

  /* ---------- functions that use whole blocks ---------- */
  const unique = (block, byColumn, once) => {
    const cells = given(byColumn) && bool(byColumn) ? turn(toMatrix(block)) : toMatrix(block);
    const groups = new Map();
    for (const row of cells.rows) {
      const key = JSON.stringify(row.map(value => (typeof value === 'string' ? value.toLocaleLowerCase() : isError(value) ? value.code : value)));
      groups.set(key, [...(groups.get(key) || []), row]);
    }
    const rows = [...groups.values()].filter(group => !(given(once) && bool(once)) || group.length === 1).map(group => group[0]);
    const answer = keepRows(cells, rows);
    return given(byColumn) && bool(byColumn) ? turn(answer) : answer;
  };
  const part = (block, rows, cols, take) => {
    const cells = toMatrix(block);
    const cut = (list, count) => {
      if (!given(count)) return list;
      const n = int(count);
      const found = take ? (n >= 0 ? list.slice(0, n) : list.slice(n)) : n >= 0 ? list.slice(n) : list.slice(0, n);
      return found.length ? found : fail('#CALC!');
    };
    return new Matrix(cut(cells.rows, rows).map(row => cut(row, cols)));
  };
  const stack = blocks => {
    const list = blocks.map(toMatrix);
    const width = Math.max(...list.map(block => block.width));
    return new Matrix(
      list.flatMap(block => block.rows.map(row => Array.from({ length: width }, (_, c) => (c < row.length ? row[c] : new FormulaError('#N/A')))))
    );
  };
  const chooseLines = (block, args) => {
    const list = everything(args).map(value => int(value));
    return new Matrix(list.map(n => block.rows[n > 0 ? n - 1 : block.height + n] ?? fail(VALUE)));
  };
  const flatten = (block, skip, byColumn) => {
    const cells = given(byColumn) && bool(byColumn) ? turn(toMatrix(block)) : toMatrix(block);
    const kind = int(skip, 0);
    return cells.rows.flat().filter(value => !((kind & 1 && !given(value)) || (kind & 2 && isError(value))));
  };
  const wrap = (block, size, filler) => {
    const [list, width] = [line(block), int(size)];
    if (width < 1) fail('#NUM!');
    const rows = [];
    for (let at = 0; at < list.length; at += width)
      rows.push(Array.from({ length: width }, (_, c) => (at + c < list.length ? list[at + c] : given(filler) ? single(filler) : new FormulaError('#N/A'))));
    return new Matrix(rows);
  };
  const rank = (value, block, up) => {
    const list = numbers([toMatrix(block)]);
    const target = num(value);
    return list.includes(target) ? list.filter(item => (given(up) && num(up) ? item < target : item > target)).length + 1 : fail('#N/A');
  };
  const subtotal = {
    1: args => mean(numbers(args)),
    2: args => numbers(args).length,
    3: args => everything(args).filter(given).length,
    4: args => numbers(args).reduce((a, b) => Math.max(a, b), -Infinity),
    5: args => numbers(args).reduce((a, b) => Math.min(a, b), Infinity),
    6: args => numbers(args).reduce((a, b) => a * b, 1),
    7: args => BLOCKS.STDEV(...args),
    8: args => BLOCKS.STDEVP(...args),
    9: args => add(numbers(args)),
    10: args => BLOCKS.VAR(...args),
    11: args => BLOCKS.VARP(...args)
  };

  const BLOCKS = {
    SUM: (...args) => add(numbers(args)),
    SUMSQ: (...args) => add(numbers(args).map(value => value * value)),
    AVERAGE: (...args) => mean(numbers(args)),
    AVERAGEA: (...args) =>
      mean(
        everything(args)
          .filter(given)
          .map(value => (typeof value === 'string' ? 0 : num(value)))
      ),
    COUNT: (...args) =>
      args.reduce(
        (total, arg) =>
          total +
          cellsOf(arg).filter(value => typeof value === 'number' || (!(arg instanceof Matrix) && given(value) && !isError(attempt(() => num(value))))).length,
        0
      ),
    COUNTA: (...args) => everything(args).filter(given).length,
    COUNTBLANK: block => cellsOf(block).filter(value => !given(value) || value === '').length,
    MIN: (...args) => numbers(args).reduce((a, b) => Math.min(a, b), Infinity),
    MAX: (...args) => numbers(args).reduce((a, b) => Math.max(a, b), -Infinity),
    PRODUCT: (...args) => {
      const list = numbers(args);
      return list.length ? list.reduce((a, b) => a * b, 1) : 0;
    },
    MEDIAN: (...args) => quantile(numbers(args), 0.5),
    MODE: (...args) => {
      const counts = new Map();
      numbers(args).forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
      const most = Math.max(0, ...counts.values());
      return most < 2 ? fail('#N/A') : [...counts].find(([, count]) => count === most)[0];
    },
    VAR: (...args) => (numbers(args).length < 2 ? fail('#DIV/0!') : deviation(numbers(args)) / (numbers(args).length - 1)),
    VARP: (...args) => deviation(numbers(args)) / numbers(args).length,
    STDEV: (...args) => Math.sqrt(BLOCKS.VAR(...args)),
    STDEVP: (...args) => Math.sqrt(BLOCKS.VARP(...args)),
    LARGE: (block, k) =>
      nth(
        numbers([toMatrix(block)]).sort((a, b) => b - a),
        num(k)
      ),
    SMALL: (block, k) =>
      nth(
        numbers([toMatrix(block)]).sort((a, b) => a - b),
        num(k)
      ),
    RANK: rank,
    PERCENTILE: (block, p) => quantile(numbers([toMatrix(block)]), num(p)),
    QUARTILE: (block, q) => quantile(numbers([toMatrix(block)]), int(q) / 4),
    GCD: (...args) =>
      numbers(args).reduce((a, b) => {
        let [x, y] = [Math.trunc(a), Math.trunc(b)];
        if (x < 0 || y < 0) fail('#NUM!');
        while (y) [x, y] = [y, x % y];
        return x;
      }, 0),
    LCM: (...args) => numbers(args).reduce((a, b) => (b === 0 ? 0 : (a * Math.trunc(b)) / BLOCKS.GCD(a, b)), 1),
    SUMPRODUCT: (...args) => {
      const blocks = args.map(toMatrix);
      if (blocks.some(block => block.height !== blocks[0].height || block.width !== blocks[0].width)) fail(VALUE);
      return add(
        blocks[0].rows.flatMap((row, r) =>
          row.map((_, c) =>
            blocks.reduce((total, block) => {
              const value = block.rows[r][c];
              if (isError(value)) throw value;
              return total * (typeof value === 'number' ? value : 0);
            }, 1)
          )
        )
      );
    },
    SUMIF: (block, rule, target) => add(pickNumbers(toMatrix(given(target) ? target : block), chosen([block, rule]))),
    AVERAGEIF: (block, rule, target) => mean(pickNumbers(toMatrix(given(target) ? target : block), chosen([block, rule]))),
    COUNTIF: (block, rule) => chosen([block, rule]).length,
    COUNTIFS: (...pairs) => chosen(pairs).length,
    SUMIFS: ifs(add),
    AVERAGEIFS: ifs(mean),
    MAXIFS: ifs(list => list.reduce((a, b) => Math.max(a, b), list.length ? -Infinity : 0)),
    MINIFS: ifs(list => list.reduce((a, b) => Math.min(a, b), list.length ? Infinity : 0)),
    SUBTOTAL: (kind, ...args) => (subtotal[int(kind) % 100] || (() => fail(VALUE)))(args),
    AGGREGATE: (kind, skip, ...args) => {
      const clean =
        int(skip) >= 4 || [2, 3].includes(int(skip))
          ? args.map(arg => (arg instanceof Matrix ? new Matrix(arg.rows.map(row => row.map(value => (isError(value) ? null : value)))) : arg))
          : args;
      const more = {
        12: 'MEDIAN',
        13: 'MODE',
        14: 'LARGE',
        15: 'SMALL',
        16: 'PERCENTILE',
        17: 'QUARTILE'
      }[int(kind)];
      return more ? BLOCKS[more](...clean) : BLOCKS.SUBTOTAL(kind, ...clean);
    },
    AND: (...args) => truths(args).every(Boolean),
    OR: (...args) => truths(args).some(Boolean),
    XOR: (...args) => truths(args).filter(Boolean).length % 2 === 1,
    TRUE: () => true,
    FALSE: () => false,
    NA: () => fail('#N/A'),
    PI: () => Math.PI,
    RAND: () => Math.random(),
    NOW: nowSerial,
    TODAY: () => Math.floor(nowSerial()),
    CONCAT: (...args) => limit(everything(args).map(str).join('')),
    CONCATENATE: (...args) => limit(args.map(str).join('')),
    TEXTJOIN: (mark, skip, ...args) => {
      const words = everything(args).map(str);
      const marks = cellsOf(mark).map(str);
      const list = bool(skip) ? words.filter(Boolean) : words;
      return limit(list.reduce((text, word, index) => text + (index ? marks[(index - 1) % marks.length] : '') + word, ''));
    },
    TEXTSPLIT: (text, across, down) => {
      const rows = given(down) ? split(str(text), cellsOf(down).map(str)) : [str(text)];
      const cells = rows.map(row => (given(across) ? split(row, cellsOf(across).map(str)) : [row]));
      return stack(cells.map(row => new Matrix([row])));
    },
    VLOOKUP: (wanted, block, place, near) => {
      const cells = toMatrix(block);
      const col = int(place);
      if (col < 1) fail(VALUE);
      if (col > cells.width) fail('#REF!');
      const keys = cells.rows.map(row => row[0]);
      const row = near === undefined || bool(near) ? orderedPlace(wanted, keys) : lookupPlace(wanted, keys, 2);
      return row < 0 ? fail('#N/A') : cells.rows[row][col - 1];
    },
    HLOOKUP: (wanted, block, place, near) => BLOCKS.VLOOKUP(wanted, turn(toMatrix(block)), place, near),
    LOOKUP: (wanted, block, answers) => {
      const cells = toMatrix(block);
      const keys = cells.height >= cells.width ? cells.rows.map(row => row[0]) : cells.rows[0];
      const found = orderedPlace(wanted, keys);
      if (found < 0) fail('#N/A');
      if (given(answers)) return line(answers)[found];
      return cells.height >= cells.width ? cells.rows[found][cells.width - 1] : cells.rows[cells.height - 1][found];
    },
    MATCH: (wanted, block, kind) => {
      const way = int(kind, 1);
      const list = line(block);
      const at =
        way === 0
          ? lookupPlace(wanted, list, 2)
          : way > 0
            ? orderedPlace(wanted, list)
            : list.findLastIndex(value => given(value) && typeof value === typeof single(wanted) && compare(value, wanted) >= 0);
      return at < 0 ? fail('#N/A') : at + 1;
    },
    XMATCH: (wanted, block, mode, way) => {
      const at = lookupPlace(wanted, line(block), int(mode, 0), int(way, 1) < 0);
      return at < 0 ? fail('#N/A') : at + 1;
    },
    XLOOKUP: (wanted, keys, answers, missing, mode, way) => {
      const list = line(keys);
      const cells = toMatrix(answers);
      const at = lookupPlace(wanted, list, int(mode, 0), int(way, 1) < 0);
      if (at < 0) return given(missing) ? missing : fail('#N/A');
      const upright = toMatrix(keys).width === 1;
      if ((upright ? cells.height : cells.width) !== list.length) fail(VALUE);
      const found = upright ? new Matrix([cells.rows[at]]) : new Matrix(cells.rows.map(row => [row[at]]));
      return found.height === 1 && found.width === 1 ? found.rows[0][0] : found;
    },
    INDEX: (block, r, c) => {
      const cells = toMatrix(block);
      let [row, col] = [int(r, 0), int(c, 0)];
      if (c === undefined && cells.height === 1) [row, col] = [1, row];
      if (row < 0 || col < 0) fail(VALUE);
      if (row > cells.height || col > cells.width) fail('#REF!');
      if (c === undefined && cells.width === 1) col = 1;
      const rows = row ? [cells.rows[row - 1]] : cells.rows;
      const found = new Matrix(col ? rows.map(item => [item[col - 1]]) : rows);
      return found.height === 1 && found.width === 1 ? found.rows[0][0] : found;
    },
    ROWS: block => toMatrix(block).height,
    COLUMNS: block => toMatrix(block).width,
    ADDRESS: (r, c, kind, letters, sheet) => {
      const way = int(kind, 1);
      const place = `${way === 1 || way === 3 ? '$' : ''}${columnLabel(int(c) - 1)}${way <= 2 ? '$' : ''}${int(r)}`;
      return (given(sheet) ? `'${str(sheet)}'!` : '') + place;
    },
    TRANSPOSE: block => turn(toMatrix(block)),
    FILTER: (block, keep, none) => {
      const cells = toMatrix(block);
      const flags = toMatrix(keep);
      const across = flags.height === 1 && flags.width === cells.width && cells.height !== 1;
      const source = across ? turn(cells) : cells;
      const list = line(flags);
      if (list.length !== source.height) fail(VALUE);
      const rows = source.rows.filter((_, index) => bool(list[index]));
      if (!rows.length) return none === undefined ? fail('#CALC!') : none;
      return across ? turn(new Matrix(rows)) : new Matrix(rows);
    },
    SORT: (block, by, way, across) => {
      const cells = given(across) && bool(across) ? turn(toMatrix(block)) : toMatrix(block);
      const keys = given(by) ? cellsOf(by).map(value => int(value) - 1) : [0];
      const ways = given(way) ? cellsOf(way).map(num) : [1];
      if (keys.some(key => key < 0 || key >= cells.width)) fail(VALUE);
      const answer = new Matrix(
        sorted(
          cells.rows,
          row => keys.map(key => row[key]),
          keys.map((_, k) => ways[k] ?? ways[0])
        )
      );
      return given(across) && bool(across) ? turn(answer) : answer;
    },
    SORTBY: (block, ...pairs) => {
      const cells = toMatrix(block);
      const keys = [];
      const ways = [];
      for (let k = 0; k < pairs.length; k += 2) {
        keys.push(line(pairs[k]));
        ways.push(given(pairs[k + 1]) ? num(pairs[k + 1]) : 1);
      }
      if (keys.some(key => key.length !== cells.height)) fail(VALUE);
      return new Matrix(sorted(cells.rows, (_, index) => keys.map(key => key[index]), ways));
    },
    UNIQUE: unique,
    SEQUENCE: (r, c, start, step) => {
      const [rows, cols, first, by] = [int(r, 1), int(c, 1), given(start) ? num(start) : 1, given(step) ? num(step) : 1];
      if (rows < 1 || cols < 1 || rows * cols > MAX_RANGE_CELLS) fail('#NUM!');
      return new Matrix(Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => first + (y * cols + x) * by)));
    },
    RANDARRAY: (r, c, low, high, whole) => {
      const [least, most] = [given(low) ? num(low) : 0, given(high) ? num(high) : 1];
      const one = () => (given(whole) && bool(whole) ? least + Math.floor(Math.random() * (most - least + 1)) : least + Math.random() * (most - least));
      return new Matrix(BLOCKS.SEQUENCE(r, c).rows.map(row => row.map(one)));
    },
    VSTACK: (...blocks) => stack(blocks),
    HSTACK: (...blocks) => turn(stack(blocks.map(block => turn(toMatrix(block))))),
    TAKE: (block, rows, cols) => part(block, rows, cols, true),
    DROP: (block, rows, cols) => part(block, rows, cols, false),
    CHOOSEROWS: (block, ...list) => chooseLines(toMatrix(block), list),
    CHOOSECOLS: (block, ...list) => turn(chooseLines(turn(toMatrix(block)), list)),
    TOCOL: (block, skip, byColumn) => column(flatten(block, skip, byColumn)),
    TOROW: (block, skip, byColumn) => new Matrix([flatten(block, skip, byColumn)]),
    WRAPROWS: wrap,
    WRAPCOLS: (block, size, filler) => turn(wrap(block, size, filler)),
    NETWORKDAYS: (a, b, free) => BLOCKS['NETWORKDAYS.INTL'](a, b, undefined, free),
    'NETWORKDAYS.INTL': (a, b, weekend, free) => {
      const [from, to] = [Math.floor(num(a)), Math.floor(num(b))];
      const [rest, off] = [weekendDays(weekend), holidays(free)];
      if (Math.abs(to - from) > 200_000) fail('#NUM!');
      let count = 0;
      for (let day = Math.min(from, to); day <= Math.max(from, to); day += 1) if (!rest.has(weekday(day)) && !off.has(day)) count += 1;
      return from > to ? -count : count;
    },
    WORKDAY: (a, days, free) => BLOCKS['WORKDAY.INTL'](a, days, undefined, free),
    'WORKDAY.INTL': (a, days, weekend, free) => {
      const [rest, off] = [weekendDays(weekend), holidays(free)];
      let [day, left] = [Math.floor(num(a)), int(days)];
      if (rest.size > 6 || Math.abs(left) > 200_000) fail('#NUM!');
      const way = Math.sign(left);
      while (left) {
        day += way;
        if (!rest.has(weekday(day)) && !off.has(day)) left -= way;
      }
      return day;
    }
  };
  for (const name of ['MIN', 'MAX']) {
    const work = BLOCKS[name];
    BLOCKS[name] = (...args) => {
      const answer = work(...args);
      return Number.isFinite(answer) ? answer : 0;
    };
  }
  const ALSO = {
    'STDEV.S': 'STDEV',
    'STDEV.P': 'STDEVP',
    'VAR.S': 'VAR',
    'VAR.P': 'VARP',
    'MODE.SNGL': 'MODE',
    'RANK.EQ': 'RANK',
    'PERCENTILE.INC': 'PERCENTILE',
    'QUARTILE.INC': 'QUARTILE'
  };
  for (const [name, same] of Object.entries(ALSO)) BLOCKS[name] = BLOCKS[same];
  const NO_WORDS = new Set(['TRUE', 'FALSE', 'NA', 'PI', 'RAND', 'NOW', 'TODAY', 'RANDARRAY']);
  // In these, a word or TRUE in one cell is skipped, just as it is in a longer range.
  const RANGES = new Set(
    'SUM SUMSQ AVERAGE AVERAGEA COUNT COUNTA COUNTBLANK MIN MAX PRODUCT MEDIAN MODE VAR VARP STDEV STDEVP GCD LCM AND OR XOR SUBTOTAL'.split(' ')
  );
  for (const [name, same] of Object.entries(ALSO)) if (RANGES.has(same)) RANGES.add(name);
  const KINDS = {
    ISNUMBER: value => typeof value === 'number',
    ISTEXT: value => typeof value === 'string',
    ISNONTEXT: value => typeof value !== 'string',
    ISLOGICAL: value => typeof value === 'boolean',
    ISBLANK: value => !given(value),
    ISERROR: isError,
    ISERR: value => isError(value) && value.code !== '#N/A',
    ISNA: value => isError(value) && value.code === '#N/A',
    ISEVEN: value => Math.trunc(num(value)) % 2 === 0,
    ISODD: value => Math.trunc(num(value)) % 2 !== 0,
    'ERROR.TYPE': value => (isError(value) ? ['#NULL!', '#DIV/0!', VALUE, '#REF!', '#NAME?', '#NUM!', '#N/A'].indexOf(value.code) + 1 || 14 : fail('#N/A')),
    TYPE: value => (value instanceof Matrix ? 64 : isError(value) ? 16 : typeof value === 'boolean' ? 4 : typeof value === 'string' ? 2 : 1)
  };

  // The free FormulaJS library adds the rarer finance, statistics and engineering functions.
  const NOT_FROM_LIBRARY =
    /^(FIND_FIELD|ARGS2ARRAY|REFERENCE|UNIQUE|FLATTEN|JOIN|NUMBERS|COUNTIN|HTML2TEXT|HUMANIZE|INTERVAL|MINUTE|REGEX|SPLIT|UTILS|DATE|LAMBDA|HYPERLINK|INFO|CELL)/;
  let library = null;
  function extraFunctions() {
    if (library) return library;
    const source = extraLibrary();
    const found = new Map();
    const visit = (part, path) => {
      for (const [key, value] of Object.entries(part)) {
        const name = path + key;
        if (!/^[A-Z][A-Z0-9.]*$/.test(name) || NOT_FROM_LIBRARY.test(name)) continue;
        if (typeof value === 'function') found.set(name, value);
        if (value && (typeof value === 'object' || typeof value === 'function')) visit(value, `${name}.`);
      }
    };
    if (source) {
      visit(source, '');
      library = found;
    }
    return found;
  }
  function fromLibrary(work, args, name) {
    const plain = args.map(arg => {
      if (arg instanceof Matrix) {
        const rows = arg.rows.map(row =>
          row.map(value => {
            if (isError(value)) throw value;
            return value;
          })
        );
        return rows;
      }
      if (isError(arg)) throw arg;
      return arg === null ? undefined : arg;
    });
    let answer;
    try {
      answer = work(...plain);
    } catch {
      return fail(VALUE);
    }
    const convert = value => {
      if (value instanceof Error) return new FormulaError(/^#(N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|REF!)$/.test(value.message) ? value.message : VALUE);
      if (value instanceof Date) return serialOf(value.getFullYear(), value.getMonth(), value.getDate());
      return value === undefined ? new FormulaError(VALUE) : value;
    };
    if (name.endsWith('2HEX') && typeof answer === 'string') answer = answer.toUpperCase();
    if (!Array.isArray(answer)) return single(convert(answer));
    return new Matrix(Array.isArray(answer[0]) ? answer.map(row => row.map(convert)) : [answer.map(convert)]);
  }

  /* ---------- working out a workbook ---------- */
  const SPILLS = new Set(
    'SEQUENCE RANDARRAY FILTER SORT SORTBY UNIQUE TRANSPOSE VSTACK HSTACK TAKE DROP CHOOSEROWS CHOOSECOLS TOCOL TOROW WRAPROWS WRAPCOLS TEXTSPLIT MAP BYROW BYCOL SCAN MAKEARRAY MMULT MUNIT FREQUENCY LET XLOOKUP INDEX OFFSET INDIRECT LAMBDA'.split(
      ' '
    )
  );
  const CHOICES = new Set(['IF', 'IFERROR', 'IFNA', 'IFS', 'SWITCH', 'CHOOSE']);
  // Only these can fill more than one cell.
  function mayFillMany(node) {
    if (node.type === 'ref') return !node.single;
    if (node.type === 'value') return node.value instanceof Matrix;
    if (node.type === 'spill' || node.type === 'table' || node.type === 'apply') return true;
    if (node.type === 'sum') return mayFillMany(node.left) || mayFillMany(node.right);
    if (['minus', 'plus', 'percent'].includes(node.type)) return mayFillMany(node.value);
    if (node.type !== 'call') return false;
    if (SPILLS.has(node.name)) return true;
    return Boolean(EACH[node.name] || KINDS[node.name] || CHOICES.has(node.name)) && node.args.some(mayFillMany);
  }

  class Calculator {
    constructor(cells, context = {}) {
      this.context = context;
      this.order = context.dateOrder || 'dmy';
      this.activeId = context.activeWorksheetId || '__current__';
      const listed = Array.isArray(context.worksheets) ? context.worksheets : [];
      this.sheets = listed.map(sheet => ({
        id: sheet.id || sheet.name,
        name: String(sheet.name || ''),
        cells: sheet.id === this.activeId ? cells : sheet.cells || [],
        tables: sheet.tables || []
      }));
      this.active = this.sheets.find(sheet => sheet.id === this.activeId);
      if (!this.active) {
        this.active = {
          id: this.activeId,
          name: String(context.activeWorksheetName || ''),
          cells,
          tables: []
        };
        this.sheets.push(this.active);
      }
      this.known = new Map();
      this.open = new Set();
    }
    sheetOf(name, home) {
      if (name === null || name === undefined) return home;
      return this.sheets.find(sheet => sheet.name.toLocaleLowerCase() === name.toLocaleLowerCase()) || fail('#REF!');
    }
    raw(sheet, row, col) {
      return String(sheet.cells[row]?.[col] ?? '');
    }
    tree(sheet, raw) {
      const source = raw.trim().slice(1).trim();
      const expand = root.BrightdeskFormulaLibrary?.expandFormula;
      if (!expand || !this.context.formulaDefinitions) return parseCached(source);
      const full = attempt(() => {
        try {
          return expand(source, this.context.formulaDefinitions, sheet.id);
        } catch (error) {
          return fail(/circular|itself|loop/i.test(error.message) ? '#CYCLE!' : '#NAME?');
        }
      });
      return isError(full) ? { type: 'error', code: full.code } : parseCached(full);
    }

    // Cells filled by a formula in another cell.
    spills(sheet) {
      if (sheet.spills) return sheet.spills;
      sheet.spills = new Map();
      sheet.owners = new Map();
      for (let row = 0; row < sheet.cells.length; row += 1) {
        const line = sheet.cells[row] || [];
        for (let col = 0; col < line.length; col += 1) {
          const raw = this.raw(sheet, row, col);
          if (raw.trimStart().startsWith('=') && mayFillMany(this.tree(sheet, raw))) this.value(sheet, row, col);
        }
      }
      return sheet.spills;
    }

    value(sheet, row, col) {
      const raw = this.raw(sheet, row, col);
      if (!raw.trim()) return this.spills(sheet).get(`${row}:${col}`) ?? null;
      if (!raw.trimStart().startsWith('=')) return typedValue(raw, this.order);
      const start = `${sheet.id}:${row}:${col}`;
      if (this.known.has(start)) return this.known.get(start);
      if (this.open.has(start)) return new FormulaError('#CYCLE!');
      // The cells a formula needs are worked out first, from a list, so a long chain cannot run out of room.
      const jobs = [{ key: start, sheet, row, col, raw, ready: false }];
      while (jobs.length) {
        const job = jobs[jobs.length - 1];
        if (this.known.has(job.key)) {
          jobs.pop();
          continue;
        }
        if (!job.ready) {
          if (this.open.has(job.key)) {
            jobs.pop();
            continue;
          }
          job.ready = true;
          this.open.add(job.key);
          this.needs(job.sheet, this.tree(job.sheet, job.raw), jobs);
          continue;
        }
        jobs.pop();
        this.known.set(job.key, this.work(job.sheet, job.row, job.col, job.raw));
        this.open.delete(job.key);
      }
      return this.known.get(start);
    }

    needs(sheet, node, jobs) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'ref' && Number.isFinite(node.bottom) && Number.isFinite(node.right)) {
        const target = attempt(() => this.sheetOf(node.sheet, sheet));
        if (isError(target)) return;
        for (let row = node.top; row <= Math.min(node.bottom, target.cells.length - 1); row += 1) {
          const line = target.cells[row] || [];
          for (let col = node.left; col <= Math.min(node.right, line.length - 1); col += 1) {
            const raw = this.raw(target, row, col);
            const key = `${target.id}:${row}:${col}`;
            if (raw.trimStart().startsWith('=') && !this.known.has(key) && !this.open.has(key)) jobs.push({ key, sheet: target, row, col, raw, ready: false });
          }
        }
        return;
      }
      for (const part of [node.left, node.right, node.value, node.target, ...(node.args || [])]) if (part?.type) this.needs(sheet, part, jobs);
    }

    work(sheet, row, col, raw) {
      const before = order;
      order = this.order;
      try {
        const tree = this.tree(sheet, raw);
        const answer = this.read(tree, { sheet, row, col, names: null });
        if (typeof answer === 'function') return fail('#CALC!');
        if (!(answer instanceof Matrix)) return this.finish(answer);
        if (!answer.height || !answer.width) return fail('#CALC!');
        if (answer.height === 1 && answer.width === 1) return this.finish(single(answer));
        return this.spill(sheet, row, col, answer);
      } catch (error) {
        if (isError(error)) return error;
        if (error instanceof RangeError) return new FormulaError('#NUM!');
        throw error;
      } finally {
        order = before;
      }
    }
    finish(value) {
      return typeof value === 'number' ? tidy(value) : value;
    }
    spill(sheet, row, col, block) {
      if (!sheet.spills) sheet.spills = new Map();
      if (!sheet.owners) sheet.owners = new Map();
      for (let r = 0; r < block.height; r += 1) {
        for (let c = 0; c < block.width; c += 1) {
          if ((r || c) && (this.raw(sheet, row + r, col + c).trim() || sheet.spills.has(`${row + r}:${col + c}`))) return new FormulaError('#SPILL!');
        }
      }
      block.rows.forEach((line, r) =>
        line.forEach((value, c) => {
          if (r || c) sheet.spills.set(`${row + r}:${col + c}`, typeof value === 'number' ? tidy(value) : (value ?? 0));
        })
      );
      sheet.owners.set(`${row}:${col}`, block);
      return this.finish(block.rows[0][0] ?? 0);
    }

    block(node, at) {
      const sheet = this.sheetOf(node.sheet, at.sheet);
      const used = sheet.cells.reduce((most, row) => Math.max(most, row?.length || 0), 1);
      const bottom = Number.isFinite(node.bottom) ? node.bottom : Math.max(node.top, sheet.cells.length - 1);
      const right = Number.isFinite(node.right) ? node.right : Math.max(node.left, used - 1);
      if ((bottom - node.top + 1) * (right - node.left + 1) > MAX_RANGE_CELLS) fail(VALUE);
      const rows = [];
      for (let row = node.top; row <= bottom; row += 1) {
        const line = [];
        for (let col = node.left; col <= right; col += 1) line.push(this.value(sheet, row, col));
        rows.push(line);
      }
      return new Matrix(rows);
    }
    table(node, at) {
      let found = null;
      for (const sheet of this.sheets) {
        const table = sheet.tables.find(item => item.name.toLocaleLowerCase() === node.name.toLocaleLowerCase());
        if (table) found = { sheet, table };
      }
      if (!found) fail('#REF!');
      const { range, columns, headerRow, totalsRow } = found.table;
      const part = node.part.replace(/^\[|\]$/g, '').trim();
      const area = {
        type: 'ref',
        sheet: found.sheet.name,
        top: range.top + (headerRow === false ? 0 : 1),
        bottom: range.bottom - (totalsRow ? 1 : 0),
        left: range.left,
        right: range.right
      };
      if (/^#all$/i.test(part)) Object.assign(area, { top: range.top, bottom: range.bottom });
      else if (/^#headers$/i.test(part)) Object.assign(area, { top: range.top, bottom: range.top });
      else if (part && !/^#data$/i.test(part)) {
        const thisRow = part.startsWith('@');
        const name = part.replace(/^@\s*/, '').replace(/^\[|\]$/g, '');
        const index = columns.findIndex(item => item.toLocaleLowerCase() === name.toLocaleLowerCase());
        if (index < 0) fail('#REF!');
        area.left = range.left + index;
        area.right = area.left;
        if (thisRow) Object.assign(area, { top: at.row, bottom: at.row, single: true });
      }
      return area.bottom < area.top ? fail('#REF!') : area;
    }

    read(node, at) {
      switch (node.type) {
        case 'value':
          return node.value;
        case 'missing':
          return undefined;
        case 'error':
          return fail(node.code);
        case 'ref': {
          if (!node.single) return this.block(node, at);
          const value = this.value(this.sheetOf(node.sheet, at.sheet), node.top, node.left);
          if (isError(value)) throw value;
          return value;
        }
        case 'table':
          return this.read(this.table(node, at), at);
        case 'spill': {
          const sheet = this.sheetOf(node.sheet, at.sheet);
          const value = this.value(sheet, node.row, node.col);
          if (isError(value)) throw value;
          return sheet.owners?.get(`${node.row}:${node.col}`) || fail('#REF!');
        }
        case 'name': {
          for (let names = at.names; names; names = names.up) if (names.name === node.name.toLocaleLowerCase()) return names.value;
          return fail('#NAME?');
        }
        case 'minus':
          return spread(value => -num(value), [this.read(node.value, at)]);
        case 'plus':
          return this.read(node.value, at);
        case 'percent':
          return spread(value => num(value) / 100, [this.read(node.value, at)]);
        case 'sum':
          return spread(SUMS[node.sign], [this.read(node.left, at), this.read(node.right, at)]);
        case 'apply': {
          const work = this.read(node.target, at);
          return typeof work === 'function' ? work(...node.args.map(arg => this.read(arg, at))) : fail('#REF!');
        }
        default:
          return this.call(node, at);
      }
    }

    // A block without the cells that hold a subtotal of their own, so nothing is counted twice.
    plainBlock(node, at) {
      const place = node.type === 'table' ? this.table(node, at) : node;
      const sheet = this.sheetOf(place.sheet, at.sheet);
      const { rows } = this.block(place, at);
      return new Matrix(
        rows.map((line, row) =>
          line.map((value, col) => (/^\s*=[^]*\b(?:SUBTOTAL|AGGREGATE)\(/i.test(this.raw(sheet, place.top + row, place.left + col)) ? null : value))
        )
      );
    }
    call({ name, args }, at) {
      const read = node => (node ? this.read(node, at) : undefined);
      if (name === 'SUBTOTAL' || name === 'AGGREGATE')
        return args.length > 1
          ? BLOCKS[name](...args.map(node => (['ref', 'table'].includes(node.type) ? this.plainBlock(node, at) : read(node))))
          : fail(VALUE);
      const lazy = LAZY[name];
      if (lazy) return lazy.call(this, args, at, read);
      if (KINDS[name]) {
        if (args.length !== 1) fail(VALUE);
        const value = attempt(() => read(args[0]));
        if (value instanceof Matrix && name !== 'TYPE') return new Matrix(value.rows.map(row => row.map(KINDS[name])));
        return KINDS[name](value);
      }
      if (EACH[name]) return args.length ? spread(EACH[name], args.map(read)) : fail(VALUE);
      if (BLOCKS[name]) {
        if (!args.length && !NO_WORDS.has(name)) fail(VALUE);
        return BLOCKS[name](...args.map(node => (RANGES.has(name) && node.type === 'ref' ? this.block(node, at) : read(node))));
      }
      const extra = extraFunctions().get(name);
      if (extra) return fromLibrary(extra, args.map(read), name);
      for (let names = at.names; names; names = names.up)
        if (names.name === name.toLocaleLowerCase() && typeof names.value === 'function') return names.value(...args.map(read));
      return fail('#NAME?');
    }
    // A single cell or a block, as a place and not as its value.
    place(node, at) {
      if (node?.type === 'ref') return node;
      if (node?.type === 'table') return this.table(node, at);
      if (node?.type === 'call' && ['OFFSET', 'INDIRECT'].includes(node.name))
        return PLACES[node.name].call(this, node.args, at, item => (item ? this.read(item, at) : undefined));
      return fail(VALUE);
    }
  }

  const PLACES = {
    OFFSET(args, at, read) {
      const base = this.place(args[0], at);
      const [down, across] = [int(read(args[1]), 0), int(read(args[2]), 0)];
      const height = int(read(args[3]), base.bottom - base.top + 1);
      const width = int(read(args[4]), base.right - base.left + 1);
      const top = base.top + down;
      const left = base.left + across;
      if (top < 0 || left < 0 || height < 1 || width < 1) fail('#REF!');
      return {
        type: 'ref',
        sheet: base.sheet,
        top,
        left,
        bottom: top + height - 1,
        right: left + width - 1,
        single: height === 1 && width === 1
      };
    },
    INDIRECT(args, at, read) {
      const tree = parseCached(str(read(args[0])));
      if (tree.type !== 'ref' && tree.type !== 'table') fail('#REF!');
      return tree.type === 'table' ? this.table(tree, at) : tree;
    }
  };

  const lambda = (calculator, names, body, at) => {
    if (names.some(node => node.type !== 'name')) fail(VALUE);
    return (...values) => {
      if (values.length > names.length) fail(VALUE);
      const scope = names.reduce(
        (up, node, index) => ({
          up,
          name: node.name.toLocaleLowerCase(),
          value: values[index]
        }),
        at.names
      );
      return calculator.read(body, { ...at, names: scope });
    };
  };
  const worker = value => (typeof value === 'function' ? value : fail(VALUE));
  const LAZY = {
    // Works a formula out with another number in one or two other cells: what data tables are made of.
    DATATABLE(args, at, read) {
      if (![3, 5].includes(args.length)) fail(VALUE);
      if (this.context.isTrying) fail('#CYCLE!');
      const asked = this.place(args[0], at);
      const home = this.sheetOf(asked.sheet, at.sheet);
      const cells = at.sheet.cells.slice();
      for (let index = 1; index < args.length; index += 2) {
        const { sheet, top, left } = this.place(args[index], at);
        if (this.sheetOf(sheet, at.sheet) !== at.sheet) fail('#REF!');
        const value = read(args[index + 1]) ?? '';
        while (cells.length <= top) cells.push([]);
        cells[top] = [...cells[top]];
        while (cells[top].length < left) cells[top].push('');
        cells[top][left] =
          typeof value === 'boolean'
            ? String(value).toUpperCase()
            : typeof value === 'string' && value.startsWith('=')
              ? `="${value.replace(/"/g, '""')}"`
              : String(value);
      }
      const worksheets = this.sheets.map(({ id, name, cells: own, tables }) => ({ id, name, tables, cells: id === at.sheet.id ? cells : own }));
      const trying = new Calculator(home === at.sheet ? cells : home.cells, { ...this.context, worksheets, activeWorksheetId: home.id, isTrying: true });
      const answer = trying.value(trying.active, asked.top, asked.left);
      return isError(answer) ? fail(answer.code) : answer;
    },
    IF(args, at, read) {
      if (args.length < 2 || args.length > 3) fail(VALUE);
      const test = read(args[0]);
      const branch = index => (args[index] ? (read(args[index]) ?? 0) : false);
      if (!(test instanceof Matrix)) return bool(test) ? branch(1) : branch(2);
      return spread((flag, yes, no) => (bool(flag) ? yes : no), [test, attempt(() => branch(1)), attempt(() => branch(2))]);
    },
    IFS(args, at, read) {
      for (let index = 0; index + 1 < args.length; index += 2) if (bool(read(args[index]))) return read(args[index + 1]);
      return args.length ? fail('#N/A') : fail(VALUE);
    },
    SWITCH(args, at, read) {
      if (args.length < 3) fail(VALUE);
      const value = read(args[0]);
      let index = 1;
      for (; index + 1 < args.length; index += 2) if (compare(value, read(args[index])) === 0) return read(args[index + 1]);
      return index < args.length ? read(args[index]) : fail('#N/A');
    },
    CHOOSE(args, at, read) {
      const place = args.length > 1 ? int(read(args[0])) : fail(VALUE);
      return place >= 1 && place < args.length ? read(args[place]) : fail(VALUE);
    },
    IFERROR(args, at, read) {
      if (args.length !== 2) fail(VALUE);
      const value = attempt(() => read(args[0]));
      if (value instanceof Matrix) return new Matrix(value.rows.map(row => row.map(item => (isError(item) ? read(args[1]) : item))));
      return isError(value) ? read(args[1]) : value;
    },
    IFNA(args, at, read) {
      if (args.length !== 2) fail(VALUE);
      const value = attempt(() => read(args[0]));
      if (isError(value) && value.code !== '#N/A') throw value;
      return isError(value) ? read(args[1]) : value;
    },
    ROW(args, at) {
      if (!args.length) return at.row + 1;
      const place = this.place(args[0], at);
      return place.bottom === place.top || !Number.isFinite(place.bottom)
        ? place.top + 1
        : column(Array.from({ length: place.bottom - place.top + 1 }, (_, index) => place.top + index + 1));
    },
    COLUMN(args, at) {
      if (!args.length) return at.col + 1;
      const place = this.place(args[0], at);
      return place.right === place.left || !Number.isFinite(place.right)
        ? place.left + 1
        : new Matrix([Array.from({ length: place.right - place.left + 1 }, (_, index) => place.left + index + 1)]);
    },
    OFFSET(args, at, read) {
      return this.read(PLACES.OFFSET.call(this, args, at, read), at);
    },
    INDIRECT(args, at, read) {
      return this.read(PLACES.INDIRECT.call(this, args, at, read), at);
    },
    FORMULATEXT(args, at) {
      const place = this.place(args[0], at);
      const raw = this.raw(this.sheetOf(place.sheet, at.sheet), place.top, place.left);
      return raw.startsWith('=') ? raw : fail('#N/A');
    },
    ISFORMULA(args, at) {
      const place = this.place(args[0], at);
      return this.raw(this.sheetOf(place.sheet, at.sheet), place.top, place.left).startsWith('=');
    },
    LET(args, at) {
      if (args.length < 3 || args.length % 2 === 0) fail(VALUE);
      let names = at.names;
      for (let index = 0; index + 1 < args.length; index += 2) {
        if (args[index].type !== 'name') fail(VALUE);
        names = {
          up: names,
          name: args[index].name.toLocaleLowerCase(),
          value: this.read(args[index + 1], { ...at, names })
        };
      }
      return this.read(args.at(-1), { ...at, names });
    },
    LAMBDA(args, at) {
      return args.length ? lambda(this, args.slice(0, -1), args.at(-1), at) : fail(VALUE);
    },
    MAP(args, at, read) {
      if (args.length < 2) fail(VALUE);
      return spread(worker(read(args.at(-1))), args.slice(0, -1).map(read));
    },
    REDUCE(args, at, read) {
      if (args.length !== 3) fail(VALUE);
      return cellsOf(read(args[1])).reduce((total, value) => worker(read(args[2]))(total, value), read(args[0]));
    },
    SCAN(args, at, read) {
      if (args.length !== 3) fail(VALUE);
      let total = read(args[0]);
      const work = worker(read(args[2]));
      return new Matrix(toMatrix(read(args[1])).rows.map(row => row.map(value => (total = single(work(total, value))))));
    },
    BYROW(args, at, read) {
      if (args.length !== 2) fail(VALUE);
      return column(toMatrix(read(args[0])).rows.map(row => attempt(() => single(worker(read(args[1]))(new Matrix([row]))))));
    },
    BYCOL(args, at, read) {
      if (args.length !== 2) fail(VALUE);
      return new Matrix([turn(toMatrix(read(args[0]))).rows.map(values => attempt(() => single(worker(read(args[1]))(column(values)))))]);
    },
    MAKEARRAY(args, at, read) {
      if (args.length !== 3) fail(VALUE);
      const work = worker(read(args[2]));
      return new Matrix(BLOCKS.SEQUENCE(read(args[0]), read(args[1])).rows.map((row, r) => row.map((_, c) => attempt(() => single(work(r + 1, c + 1))))));
    }
  };

  /* ---------- what the rest of Sheets uses ---------- */
  const DATES = new Set(['DATE', 'TODAY', 'NOW', 'EDATE', 'EOMONTH', 'WORKDAY', 'WORKDAY.INTL', 'DATEVALUE']);
  const KEEPS_KIND = new Set(['MAX', 'MIN', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'INDEX', 'LARGE', 'SMALL', 'IF', 'IFERROR', 'SORT', 'FILTER', 'UNIQUE']);

  function createCalculator(cells, context) {
    return new Calculator(cells, context);
  }
  function calculateCell(cells, row, col, stack, context = {}) {
    const calculator = context.calculator || new Calculator(cells, context);
    const raw = String(cells?.[row]?.[col] ?? '').trim();
    if (raw && !raw.startsWith('=')) return numericCellValue(raw) ?? raw;
    const value = calculator.value(calculator.active, row, col);
    return isError(value) ? value.code : (value ?? (raw ? 0 : ''));
  }

  // Tells whether an answer should be shown as a date.
  function resultKind(cells, row, col, context = {}) {
    const calculator = context.calculator || new Calculator(cells, context);
    const seen = new Set();
    const isDateCell = (sheet, r, c) => {
      const key = `${sheet.id}:${r}:${c}`;
      const raw = calculator.raw(sheet, r, c).trim();
      if (!raw.startsWith('=')) return dateFromText(raw, calculator.order) !== null;
      if (seen.has(key)) return false;
      seen.add(key);
      return isDate(calculator.tree(sheet, raw), sheet);
    };
    const isDate = (node, sheet) => {
      if (node.type === 'ref') {
        const target = attempt(() => calculator.sheetOf(node.sheet, sheet));
        return !isError(target) && isDateCell(target, node.top, node.left);
      }
      if (node.type === 'plus') return isDate(node.value, sheet);
      if (node.type === 'sum') {
        const [left, right] = [isDate(node.left, sheet), isDate(node.right, sheet)];
        return node.sign === '+' ? left !== right : node.sign === '-' && left && !right;
      }
      if (node.type !== 'call') return false;
      if (DATES.has(node.name)) return true;
      if (!KEEPS_KIND.has(node.name)) return false;
      const answer = { IF: 1, XLOOKUP: 2 }[node.name] ?? 0;
      return Boolean(node.args[answer]) && isDate(node.args[answer], sheet);
    };
    return isDateCell(calculator.active, row, col) ? 'date' : 'general';
  }

  /* ---------- step by step ---------- */
  const needsMarks = name => !/^[A-Z_\u00c0-\uffff][\w.\u00c0-\uffff]*$/i.test(name) || CELL.test(name);
  const wordsOf = value => {
    if (value === null || value === undefined) return '0';
    if (isError(value)) return value.code;
    if (value instanceof Matrix) return `{${value.rows.map(row => row.map(wordsOf).join(',')).join(';')}}`;
    if (typeof value === 'function') return 'LAMBDA';
    return typeof value === 'string' ? `"${value.replace(/"/g, '""')}"` : String(value).toUpperCase();
  };
  const strengthOf = node =>
    node.type === 'sum'
      ? POWER[node.sign]
      : ['minus', 'plus'].includes(node.type) || (node.type === 'value' && node.value < 0)
        ? 6
        : node.type === 'percent'
          ? 7
          : 9;
  // Writes a formula again. The marked part is put between two signs that no formula has.
  function write(node, marked) {
    const inner = (part, least) => (strengthOf(part) < least ? `(${write(part, marked)})` : write(part, marked));
    const list = args => args.map(part => write(part, marked)).join(',');
    const sheet = node.sheet ? `${needsMarks(node.sheet) ? `'${node.sheet.replace(/'/g, "''")}'` : node.sheet}!` : '';
    const name = (row, col) => `${columnLabel(col)}${row + 1}`;
    const text = {
      value: () => wordsOf(node.value),
      missing: () => '',
      error: () => node.code,
      name: () => node.name,
      table: () => `${node.name}[${node.part}]`,
      spill: () => `${sheet}${name(node.row, node.col)}#`,
      ref: () => {
        if (!Number.isFinite(node.bottom)) return `${sheet}${columnLabel(node.left)}:${columnLabel(node.right)}`;
        if (!Number.isFinite(node.right)) return `${sheet}${node.top + 1}:${node.bottom + 1}`;
        return `${sheet}${name(node.top, node.left)}${node.single ? '' : `:${name(node.bottom, node.right)}`}`;
      },
      minus: () => `-${inner(node.value, 6)}`,
      plus: () => `+${inner(node.value, 6)}`,
      percent: () => `${inner(node.value, 7)}%`,
      sum: () => `${inner(node.left, POWER[node.sign])}${node.sign}${inner(node.right, POWER[node.sign] + 1)}`,
      apply: () => `${write(node.target, marked)}(${list(node.args)})`,
      call: () => `${node.name}(${list(node.args)})`
    }[node.type]();
    return node === marked ? `\u0001${text}\u0002` : text;
  }
  // These look at places or make names of their own, so they are worked out in one go.
  const AT_ONCE = new Set(
    'ROW ROWS COLUMN COLUMNS OFFSET INDIRECT ISREF ISFORMULA FORMULATEXT SHEET SHEETS AREAS CELL LET LAMBDA MAP REDUCE SCAN BYROW BYCOL MAKEARRAY ISOMITTED DATATABLE SUBTOTAL AGGREGATE IFS'.split(
      ' '
    )
  );
  // The part that is worked out next, or null when nothing is left.
  function nextPart(node, isInside = false) {
    const first = parts => parts.reduce((found, part) => found || nextPart(part, true), null);
    switch (node.type) {
      case 'value':
      case 'error':
      case 'missing':
        return null;
      case 'ref':
        return node.single || !isInside ? node : null;
      case 'table':
      case 'spill':
        return isInside ? null : node;
      case 'minus':
      case 'plus':
      case 'percent':
        return nextPart(node.value, true) || node;
      case 'sum':
        return first([node.left, node.right]) || node;
      case 'call':
        if (AT_ONCE.has(node.name)) return node;
        if (CHOICES.has(node.name)) return (node.args[0] && nextPart(node.args[0], true)) || node;
        return first(node.args.filter(part => !(RANGES.has(node.name) && part.type === 'ref'))) || node;
      default:
        return node;
    }
  }
  const copyTree = node => {
    const next = { ...node };
    for (const name of ['left', 'right', 'value', 'target']) if (next[name]?.type && typeof next[name].type === 'string') next[name] = copyTree(next[name]);
    if (next.args) next.args = next.args.map(copyTree);
    return next;
  };
  // Every step from the formula to its answer: the text, which part of it is worked out, and what that part gives.
  function explain(cells, row, col, context = {}) {
    const calculator = new Calculator(cells, context);
    const sheet = calculator.active;
    const raw = calculator.raw(sheet, row, col);
    if (!raw.trimStart().startsWith('=')) throw new Error('There is no formula in this cell.');
    let tree = copyTree(calculator.tree(sheet, raw));
    const at = { sheet, row, col, names: null };
    const steps = [];
    const before = order;
    order = calculator.order;
    const valueOf = node =>
      attempt(() => {
        try {
          return calculator.finish(calculator.read(node, at));
        } catch (error) {
          if (error instanceof RangeError) return fail('#NUM!');
          throw error;
        }
      });
    const asNode = value => (isError(value) ? { type: 'error', code: value.code } : { type: 'value', value });
    try {
      for (let part = nextPart(tree); part && steps.length < 500; part = nextPart(tree)) {
        const marked = write(tree, part);
        const [from, to] = [marked.indexOf('\u0001'), marked.indexOf('\u0002') - 1];
        let next;
        if (part.type === 'call' && part.name === 'IF' && part.args.length > 1 && part.args[0].type === 'value' && !(part.args[0].value instanceof Matrix)) {
          const isTrue = attempt(() => bool(part.args[0].value));
          next = isError(isTrue) ? asNode(isTrue) : (part.args[isTrue ? 1 : 2] ?? { type: 'value', value: false });
          if (next.type === 'missing') next = { type: 'value', value: 0 };
        } else if (
          part.type === 'call' &&
          ['IFERROR', 'IFNA'].includes(part.name) &&
          part.args.length === 2 &&
          part.args[0].type === 'error' &&
          (part.name === 'IFERROR' || part.args[0].code === '#N/A')
        )
          [, next] = part.args;
        else next = asNode(valueOf(part));
        const target = part.type === 'ref' && part.single ? attempt(() => calculator.sheetOf(part.sheet, sheet)) : null;
        const hasFormula = target && !isError(target) && calculator.raw(target, part.top, part.left).trimStart().startsWith('=');
        steps.push({
          text: marked.replace(/[\u0001\u0002]/g, ''),
          from,
          to,
          value: write(next),
          ...(hasFormula ? { cell: { sheet: target.id, row: part.top, col: part.left } } : {})
        });
        if (part === tree) tree = next;
        else {
          for (const name of Object.keys(part)) delete part[name];
          Object.assign(part, next);
        }
      }
      return { steps, answer: write(tree) };
    } finally {
      order = before;
    }
  }

  function functionNames() {
    return [...new Set([...Object.keys(EACH), ...Object.keys(BLOCKS), ...Object.keys(KINDS), ...Object.keys(LAZY), ...extraFunctions().keys()])].sort();
  }
  const arithmetic = expression => {
    const answer = calculateCell([[`=${expression}`]], 0, 0);
    if (typeof answer !== 'number') throw new Error(answer === VALUE ? 'Invalid number' : 'Invalid formula');
    return answer;
  };

  return Object.freeze({
    columnIndex,
    arithmetic,
    calculateCell,
    createCalculator,
    resultKind,
    explain,
    functionNames,
    formatValue,
    textToNumber
  });
});
