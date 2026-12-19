// Opens binary Excel workbooks (.xlsb). Reads values, formulas, the look of cells, merged cells, groups and hidden sheets.
'use strict';

const JSZip = require('jszip');
const { toLetters } = require('./sheet-references.js');
const { fromLevels } = require('./sheet-groups.js');
const { fromExcelFormula } = require('./sheet-excel.js');
const { FUNCTIONS } = require('./xlsb-functions.js');

const MOST_CELLS = 250_000;
const MOST_BYTES = 200 * 1024 * 1024;
const PART = {
  rowHeader: 0,
  blank: 1,
  rk: 2,
  error: 3,
  bool: 4,
  real: 5,
  words: 6,
  shared: 7,
  formulaWords: 8,
  formulaReal: 9,
  formulaBool: 10,
  formulaError: 11,
  shortBlank: 12,
  shortShared: 18,
  sharedString: 19,
  name: 39,
  font: 43,
  format: 44,
  fill: 45,
  look: 47,
  columns: 60,
  richWords: 62,
  bookSettings: 153,
  sheet: 156,
  merged: 176,
  externalSheets: 362,
  arrayFormula: 426,
  sharedFormula: 427,
  looksBegin: 617,
  looksEnd: 618
};
const ERRORS = {
  0: '#NULL!',
  7: '#DIV/0!',
  15: '#VALUE!',
  23: '#REF!',
  29: '#NAME?',
  36: '#NUM!',
  42: '#N/A',
  43: '#N/A'
};
const OPERATORS = {
  3: '+',
  4: '-',
  5: '*',
  6: '/',
  7: '^',
  8: '&',
  9: '<',
  10: '<=',
  11: '=',
  12: '>=',
  13: '>',
  14: '<>',
  15: ' ',
  16: ',',
  17: ':'
};

/* ---------- records ---------- */
function* records(buffer) {
  let at = 0;
  const part = most => {
    let value = 0;
    for (let index = 0; index < most; index += 1) {
      const byte = buffer[at];
      at += 1;
      value += (byte & 0x7f) * 128 ** index;
      if (!(byte & 0x80)) break;
    }
    return value;
  };
  while (at < buffer.length) {
    const type = part(2);
    const size = part(4);
    if (at + size > buffer.length) throw new Error('This XLSB file is damaged and cannot be opened.');
    yield { type, data: buffer.subarray(at, at + size) };
    at += size;
  }
}
function wideString(data, at) {
  const length = data.readUInt32LE(at);
  if (length === 0xffffffff) return { text: '', end: at + 4 };
  return {
    text: data.toString('utf16le', at + 4, at + 4 + length * 2),
    end: at + 4 + length * 2
  };
}
// A short way to keep a number: 30 bits of it, and whether it was divided by 100.
function rkNumber(data, at) {
  const bits = data.readUInt32LE(at);
  let value;
  if (bits & 2) value = data.readInt32LE(at) >> 2;
  else {
    const whole = Buffer.alloc(8);
    whole.writeUInt32LE((bits & 0xfffffffc) >>> 0, 4);
    value = whole.readDoubleLE(0);
  }
  return bits & 1 ? value / 100 : value;
}

/* ---------- formulas ---------- */
const quoteSheet = name => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Z]{1,3}\d+$/i.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

// Turns the stored pieces of a formula back into words. Answers null for a piece that is not known.
function readFormula(bytes, book, base) {
  const stack = [];
  let at = 0;
  const point = (row, col, offsets) => {
    const freeCol = Boolean(col & 0x4000);
    const freeRow = Boolean(col & 0x8000);
    let [line, column] = [row, col & 0x3fff];
    if (offsets && freeRow) line = (base.row + row) % 1_048_576;
    if (offsets && freeCol) column = (base.col + column) % 16_384;
    return {
      row: (freeRow ? '' : '$') + (line + 1),
      col: (freeCol ? '' : '$') + toLetters(column)
    };
  };
  const cell = offsets => {
    const { row, col } = point(bytes.readUInt32LE(at), bytes.readUInt16LE(at + 4), offsets);
    at += 6;
    return col + row;
  };
  const area = offsets => {
    const from = point(bytes.readUInt32LE(at), bytes.readUInt16LE(at + 8), offsets);
    const to = point(bytes.readUInt32LE(at + 4), bytes.readUInt16LE(at + 10), offsets);
    const [first, last] = [bytes.readUInt32LE(at), bytes.readUInt32LE(at + 4)];
    const [left, right] = [bytes.readUInt16LE(at + 8) & 0x3fff, bytes.readUInt16LE(at + 10) & 0x3fff];
    at += 12;
    if (!offsets && first === 0 && last === 1_048_575) return `${from.col}:${to.col}`;
    if (!offsets && left === 0 && right === 16_383) return `${from.row}:${to.row}`;
    return `${from.col}${from.row}:${to.col}${to.row}`;
  };
  const sheetOf = () => {
    const name = book.external[bytes.readUInt16LE(at)];
    at += 2;
    return name === undefined ? null : `${quoteSheet(name)}!`;
  };
  const call = (name, count) => {
    if (stack.length < count) return false;
    stack.push(`${name}(${count ? stack.splice(-count).join(',') : ''})`);
    return true;
  };
  while (at < bytes.length) {
    const whole = bytes[at];
    // The same piece comes in three kinds, which only matter for working it out.
    const kind = whole >= 0x60 ? whole - 0x40 : whole >= 0x40 ? whole - 0x20 : whole;
    at += 1;
    if (OPERATORS[kind]) {
      if (stack.length < 2) return null;
      const [left, right] = stack.splice(-2);
      stack.push(left + OPERATORS[kind] + right);
    } else if (kind === 0x12 || kind === 0x13) stack.push((kind === 0x12 ? '+' : '-') + stack.pop());
    else if (kind === 0x14) stack.push(`${stack.pop()}%`);
    else if (kind === 0x15) stack.push(`(${stack.pop()})`);
    else if (kind === 0x16) stack.push('');
    else if (kind === 0x17) {
      const length = bytes.readUInt16LE(at);
      stack.push(`"${bytes.toString('utf16le', at + 2, at + 2 + length * 2).replace(/"/g, '""')}"`);
      at += 2 + length * 2;
    } else if (kind === 0x19) {
      const sort = bytes[at];
      if (sort === 0x04) at += 3 + 2 * (bytes.readUInt16LE(at + 1) + 1);
      else {
        at += 3;
        if (sort === 0x10 && !call('SUM', 1)) return null;
      }
    } else if (kind === 0x1c) stack.push(ERRORS[bytes[at++]] || '#VALUE!');
    else if (kind === 0x1d) stack.push(bytes[at++] ? 'TRUE' : 'FALSE');
    else if (kind === 0x1e) {
      stack.push(String(bytes.readUInt16LE(at)));
      at += 2;
    } else if (kind === 0x1f) {
      stack.push(String(bytes.readDoubleLE(at)));
      at += 8;
    } else if (kind === 0x21) {
      const known = FUNCTIONS.get(bytes.readUInt16LE(at));
      at += 2;
      if (!known || known.count === null || !call(known.name, known.count)) return null;
    } else if (kind === 0x22) {
      const count = bytes[at] & 0x7f;
      const number = bytes.readUInt16LE(at + 1) & 0x7fff;
      at += 3;
      if (number === 255) {
        if (stack.length < count || !count) return null;
        const [name, ...values] = stack.splice(-count);
        stack.push(`${name}(${values.join(',')})`);
      } else {
        const known = FUNCTIONS.get(number);
        if (!known || !call(known.name, count)) return null;
      }
    } else if (kind === 0x23) {
      const name = book.names[bytes.readUInt32LE(at) - 1]?.name;
      at += 4;
      if (!name) return null;
      stack.push(name);
    } else if (kind === 0x24) stack.push(cell(false));
    else if (kind === 0x25) stack.push(area(false));
    else if (kind === 0x26 || kind === 0x27 || kind === 0x28) at += 6;
    else if (kind === 0x29) at += 2;
    else if (kind === 0x2a || kind === 0x2b) {
      stack.push('#REF!');
      at += kind === 0x2a ? 6 : 12;
    } else if (kind === 0x2c) stack.push(cell(true));
    else if (kind === 0x2d) stack.push(area(true));
    else if (kind === 0x3a || kind === 0x3b) {
      const sheet = sheetOf();
      if (sheet === null) return null;
      stack.push(sheet + (kind === 0x3a ? cell(false) : area(false)));
    } else if (kind === 0x3c || kind === 0x3d) {
      stack.push('#REF!');
      at += kind === 0x3c ? 8 : 14;
    } else return null;
  }
  return stack.length === 1 ? fromExcelFormula(stack[0]) : null;
}

/* ---------- parts of the file ---------- */
const INDEXED = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF'.split(' ');
function colourAt(data, at) {
  const sort = data[at] >> 1;
  if (sort === 2 || (data[at] & 1 && sort !== 0)) return `#${[4, 5, 6].map(place => data[at + place].toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  const index = data[at + 1];
  if (sort === 1 && index < 16) return `#${INDEXED[index % 8]}`;
  return null;
}
const BUILT_IN = number =>
  [14, 15, 16, 17, 22].includes(number) || (number >= 27 && number <= 36) || (number >= 50 && number <= 58)
    ? 'date'
    : number === 9 || number === 10
      ? 'percent'
      : (number >= 5 && number <= 8) || number === 42 || number === 44
        ? 'currency'
        : (number >= 1 && number <= 4) || (number >= 37 && number <= 41) || number === 43
          ? 'number'
          : 'general';
function formatKind(words) {
  const format = words.toLowerCase().replace(/"[^"]*"|\[(?!\$)[^\]]*\]|\\./g, '');
  if (format.includes('%')) return 'percent';
  if (/[$£€¥]/.test(words)) return 'currency';
  if (/y/.test(format) || /d.*m|m.*d/.test(format)) return 'date';
  return /[0#]/.test(format) && !/[hs]/.test(format) ? 'number' : 'general';
}
function readLooks(buffer) {
  const formats = new Map();
  const [fonts, fills, looks] = [[], [], []];
  let inside = false;
  for (const { type, data } of records(buffer || Buffer.alloc(0))) {
    if (type === PART.format) formats.set(data.readUInt16LE(0), formatKind(wideString(data, 2).text));
    else if (type === PART.font) {
      const marks = data.readUInt16LE(2);
      fonts.push({
        size: data.readUInt16LE(0) / 20,
        italic: Boolean(marks & 2),
        strike: Boolean(marks & 8),
        bold: data.readUInt16LE(4) >= 600,
        underline: data[8] > 0,
        color: colourAt(data, 12),
        name: wideString(data, 21).text
      });
    } else if (type === PART.fill) fills.push(data.readUInt32LE(0) === 1 ? colourAt(data, 4) : null);
    else if (type === PART.looksBegin) inside = true;
    else if (type === PART.looksEnd) inside = false;
    else if (type === PART.look && inside) {
      const [format, font, fill] = [2, 4, 6].map(at => data.readUInt16LE(at));
      looks.push({
        format,
        font,
        fill,
        align: { 1: 'left', 2: 'center', 3: 'right' }[data[12] & 7]
      });
    }
  }
  const usual = fonts[0];
  return looks.map(({ format, font, fill, align }) => {
    const face = fonts[font] || {};
    const style = {};
    for (const key of ['bold', 'italic', 'underline', 'strike']) if (face[key]) style[key] = true;
    if (fills[fill]) style.fill = fills[fill];
    if (face.color && face.color !== '#000000' && face.color !== usual?.color) style.color = face.color;
    if (face.name && face.name !== usual?.name && /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,79}$/u.test(face.name)) style.fontFamily = face.name;
    if (face.size && face.size !== usual?.size && Number.isInteger(face.size * 2) && face.size >= 1 && face.size <= 409) style.fontSize = face.size;
    if (align) style.align = align;
    const kind = formats.get(format) || BUILT_IN(format);
    if (kind !== 'general') style.numberFormat = kind;
    return Object.keys(style).length ? style : null;
  });
}
function dateWords(serial, from1904) {
  const day = new Date(Date.UTC(1899, 11, 30) + Math.round((serial + (from1904 ? 1462 : 0)) * 86_400_000));
  return Number.isNaN(day.getTime()) ? String(serial) : day.toISOString().slice(0, 10);
}

function readBook(buffer, links) {
  const book = { sheets: [], names: [], external: [], from1904: false };
  const externals = [];
  for (const { type, data } of records(buffer)) {
    if (type === PART.bookSettings) book.from1904 = Boolean(data.readUInt32LE(0) & 1);
    else if (type === PART.sheet) {
      const link = wideString(data, 8);
      book.sheets.push({
        hidden: data.readUInt32LE(0) > 0,
        part: links.get(link.text),
        name: wideString(data, link.end).text
      });
    } else if (type === PART.name) {
      const { text, end } = wideString(data, 9);
      const size = data.readUInt32LE(end);
      const scope = data.readUInt32LE(5);
      book.names.push({
        name: text,
        hidden: Boolean(data.readUInt32LE(0) & 1),
        scope: scope === 0xffffffff ? null : scope,
        bytes: data.subarray(end + 4, end + 4 + size)
      });
    } else if (type === PART.externalSheets) {
      for (let at = 4; at + 12 <= data.length; at += 12) externals.push(data.readInt32LE(at + 4));
    }
  }
  book.external = externals.map(index => book.sheets[index]?.name);
  return book;
}

function readSheet(buffer, { book, strings, looks, count }) {
  const cells = [];
  const styles = {};
  const merges = [];
  const shared = new Map();
  const waiting = [];
  const rowLevels = [];
  const columnLevels = [];
  let row = 0;
  let missed = 0;
  let last = null;
  let lastCol = -1;
  const put = (col, value) => {
    while (cells.length <= row) cells.push([]);
    while (cells[row].length <= col) {
      cells[row].push('');
      if ((count.cells += 1) > MOST_CELLS) throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
    }
    cells[row][col] = value;
  };
  for (const item of records(buffer)) {
    let { type, data } = item;
    // A short cell leaves out its column, because it is the one after the cell before it.
    if (type >= PART.shortBlank && type <= PART.shortShared) {
      const column = Buffer.alloc(4);
      column.writeUInt32LE(lastCol + 1);
      type += PART.blank - PART.shortBlank;
      data = Buffer.concat([column, data]);
    }
    // Words with several looks in one cell are kept as plain words.
    if (type === PART.richWords) {
      type = PART.words;
      data = Buffer.concat([data.subarray(0, 8), data.subarray(9)]);
    }
    if (type === PART.rowHeader) {
      row = data.readUInt32LE(0);
      lastCol = -1;
      rowLevels[row] = {
        level: data[11] & 7,
        hidden: Boolean(data[11] & 0x10)
      };
    } else if (type >= PART.blank && type <= PART.formulaError) {
      const col = data.readUInt32LE(0);
      lastCol = col;
      const look = looks[data.readUIntLE(4, 3)];
      if (look) styles[toLetters(col) + (row + 1)] = look;
      if (type === PART.blank) continue;
      let value = '';
      let end = 9;
      const number = amount => {
        if (look?.numberFormat === 'date') return dateWords(amount, book.from1904);
        return String(amount);
      };
      if (type === PART.rk) value = number(rkNumber(data, 8));
      else if (type === PART.real || type === PART.formulaReal) {
        value = number(data.readDoubleLE(8));
        end = 16;
      } else if (type === PART.bool || type === PART.formulaBool) value = data[8] ? 'TRUE' : 'FALSE';
      else if (type === PART.error || type === PART.formulaError) value = ERRORS[data[8]] || '#VALUE!';
      else if (type === PART.shared) value = strings[data.readUInt32LE(8)] ?? '';
      else ({ text: value, end } = wideString(data, 8));
      if (type >= PART.formulaWords) {
        const size = data.readUInt32LE(end + 2);
        const bytes = data.subarray(end + 6, end + 6 + size);
        last = { row, col, value };
        // Formulas that are the same for many cells are kept once, after the first of them.
        if (bytes[0] === 1) {
          const extra = end + 6 + size;
          const home = `${bytes.readUInt32LE(1)}:${data.length >= extra + 8 ? data.readUInt32LE(extra + 4) : col}`;
          waiting.push({ row, col, home, value });
          put(col, value);
          continue;
        }
        const formula = readFormula(bytes, book, { row, col });
        if (formula === null) missed += 1;
        put(col, formula === null ? value : `=${formula}`);
      } else put(col, value);
    } else if (type === PART.sharedFormula || type === PART.arrayFormula) {
      const at = type === PART.sharedFormula ? 16 : 17;
      const size = data.readUInt32LE(at);
      const range = {
        top: data.readUInt32LE(0),
        bottom: data.readUInt32LE(4),
        left: data.readUInt32LE(8),
        right: data.readUInt32LE(12)
      };
      if (last)
        shared.set(`${last.row}:${last.col}`, {
          array: type === PART.arrayFormula,
          range,
          bytes: data.subarray(at + 4, at + 4 + size)
        });
    } else if (type === PART.merged) {
      const [top, bottom, left, right] = [0, 4, 8, 12].map(at => data.readUInt32LE(at));
      merges.push({ top, left, bottom, right });
    } else if (type === PART.columns) {
      const [first, end] = [data.readUInt32LE(0), Math.min(data.readUInt32LE(4), 16_383)];
      const flags = data.readUInt16LE(16);
      const level = (flags >> 8) & 7;
      if (level) for (let col = first; col <= end && col < first + 1000; col += 1) columnLevels[col] = { level, hidden: Boolean(flags & 1) };
    }
  }
  for (const { row: line, col, home } of waiting) {
    const own =
      shared.get(home) || [...shared.values()].find(({ range }) => line >= range.top && line <= range.bottom && col >= range.left && col <= range.right);
    const formula = own && readFormula(own.bytes, book, { row: line, col });
    if (!formula) {
      missed += 1;
      continue;
    }
    const isFirst = !own.array || (line === own.range.top && col === own.range.left);
    // A formula that fills other cells needs them free.
    cells[line][col] = isFirst ? `=${formula}` : '';
  }
  const lines = list => Array.from(list, line => line || { level: 0, hidden: false });
  const groups = [...fromLevels('row', lines(rowLevels)), ...fromLevels('column', lines(columnLevels))];
  return {
    cells: cells.map(line => line || []),
    styles,
    merges,
    groups,
    missed
  };
}

const inOrder = path => {
  const parts = [];
  for (const part of path.split('/')) part === '..' ? parts.pop() : part !== '.' && part && parts.push(part);
  return parts.join('/');
};
async function parseXlsb(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('This XLSB file is damaged and cannot be opened.');
  }
  if (Object.values(zip.files).reduce((total, file) => total + (file._data?.uncompressedSize || 0), 0) > MOST_BYTES)
    throw new Error('This spreadsheet holds too much to open safely.');
  const read = name => zip.file(name)?.async('nodebuffer');
  const workbook = await read('xl/workbook.bin');
  if (!workbook) throw new Error('This is not a binary Excel workbook.');
  const links = new Map();
  for (const [tag] of ((await zip.file('xl/_rels/workbook.bin.rels')?.async('string')) || '').matchAll(/<Relationship\b[^>]*>/g)) {
    const target = /\bTarget="([^"]*)"/.exec(tag)?.[1] || '';
    links.set(/\bId="([^"]*)"/.exec(tag)?.[1], target.startsWith('/') ? target.slice(1) : inOrder(`xl/${target}`));
  }
  const strings = [];
  for (const { type, data } of records((await read('xl/sharedStrings.bin')) || Buffer.alloc(0)))
    if (type === PART.sharedString) strings.push(wideString(data, 1).text);
  const book = readBook(workbook, links);
  const looks = readLooks(await read('xl/styles.bin'));
  const count = { cells: 0 };
  const worksheets = [];
  const warnings = [];
  for (const { name, part, hidden } of book.sheets) {
    const page = part && /worksheets\//.test(part) ? await read(part) : null;
    if (!page) {
      warnings.push(`The sheet ${name} is not a sheet of cells, so it was left out.`);
      continue;
    }
    const { cells, styles, merges, groups, missed } = readSheet(page, {
      book,
      strings,
      looks,
      count
    });
    if (missed) warnings.push(`${missed} formula${missed === 1 ? '' : 's'} on ${name} could not be read. The answer is there instead.`);
    const extras = {
      ...(merges.length ? { merges } : {}),
      ...(groups.length ? { groups } : {})
    };
    worksheets.push({
      id: `sheet-${worksheets.length + 1}`,
      name,
      cells,
      styles,
      ...(hidden ? { hidden: true } : {}),
      ...(Object.keys(extras).length ? { extras } : {})
    });
  }
  if (Object.keys(zip.files).some(name => /^xl\/(?:charts|media)\//.test(name))) warnings.push('Charts and pictures in this file were left out.');
  const namedRanges = book.names
    .filter(item => !item.hidden && !/^_/.test(item.name) && item.scope === null)
    .map(item => ({
      name: item.name,
      reference: readFormula(item.bytes, book, { row: 0, col: 0 })
    }))
    .filter(item => item.reference);
  return { worksheets, namedRanges, warnings };
}

module.exports = { parseXlsb, readFormula, rkNumber };
