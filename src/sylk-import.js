'use strict';

const MAX_SYLK_BYTES = 50 * 1024 * 1024;
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
const MAX_CELLS = 250_000;
const MAX_COLUMN_WIDTH_RECORDS = 1_024;

function decodeSylkText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    return buffer.toString('latin1').replace(/^\uFEFF/, '');
  }
}

function splitFields(line) {
  const fields = [''];
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === ';') {
      if (line[index + 1] === ';') {
        fields[fields.length - 1] += ';';
        index += 1;
      } else fields.push('');
    } else fields[fields.length - 1] += line[index];
  }
  return fields;
}

function readPosition(value, maximum) {
  if (!/^\d+$/.test(String(value).trim())) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 && number <= maximum ? number - 1 : null;
}

const ISO6937_SPACING = new Map([
  [0xA1, '¡'], [0xA2, '¢'], [0xA3, '£'], [0xA5, '¥'], [0xA7, '§'], [0xA8, '¤'],
  [0xA9, '‘'], [0xAA, '“'], [0xAB, '«'], [0xAC, '←'], [0xAD, '↑'], [0xAE, '→'],
  [0xAF, '↓'], [0xB0, '°'], [0xB1, '±'], [0xB2, '²'], [0xB3, '³'], [0xB4, '×'],
  [0xB5, 'µ'], [0xB6, '¶'], [0xB7, '·'], [0xB8, '÷'], [0xB9, '’'], [0xBA, '”'],
  [0xBB, '»'], [0xBC, '¼'], [0xBD, '½'], [0xBE, '¾'], [0xBF, '¿'], [0xD0, '―'],
  [0xD1, '¹'], [0xD2, '®'], [0xD3, '©'], [0xD4, '™'], [0xD5, '♪'], [0xD6, '¬'],
  [0xD7, '¦'], [0xDC, '⅛'], [0xDD, '⅜'], [0xDE, '⅝'], [0xDF, '⅞'], [0xE0, 'Ω'],
  [0xE1, 'Æ'], [0xE2, 'Đ'], [0xE3, 'ª'], [0xE4, 'Ħ'], [0xE6, 'Ĳ'], [0xE7, 'Ŀ'],
  [0xE8, 'Ł'], [0xE9, 'Ø'], [0xEA, 'Œ'], [0xEB, 'º'], [0xEC, 'Þ'], [0xED, 'Ŧ'],
  [0xEE, 'Ŋ'], [0xEF, 'ŉ'], [0xF0, 'ĸ'], [0xF1, 'æ'], [0xF2, 'đ'], [0xF3, 'ð'],
  [0xF4, 'ħ'], [0xF5, 'ı'], [0xF6, 'ĳ'], [0xF7, 'ŀ'], [0xF8, 'ł'], [0xF9, 'ø'],
  [0xFA, 'œ'], [0xFB, 'ß'], [0xFC, 'þ'], [0xFD, 'ŧ'], [0xFE, 'ŋ']
]);
const ISO6937_MARKS = new Map([
  [0xC1, '\u0300'], [0xC2, '\u0301'], [0xC3, '\u0302'], [0xC4, '\u0303'],
  [0xC5, '\u0304'], [0xC6, '\u0306'], [0xC7, '\u0307'], [0xC8, '\u0308'],
  [0xCA, '\u030A'], [0xCB, '\u0327'], [0xCD, '\u030B'], [0xCE, '\u0328'], [0xCF, '\u030C']
]);

function decodeSylkEscapes(value) {
  if (!value.includes('\u001b')) return value;
  const chars = Array.from(value);
  let output = '';
  for (let index = 0; index < chars.length; index += 1) {
    if (chars[index] !== '\u001b' || chars[index + 1] !== 'N' || !chars[index + 2]) {
      output += chars[index];
      continue;
    }
    const code = chars[index + 2].codePointAt(0) + 0x80;
    const mark = ISO6937_MARKS.get(code);
    if (mark && chars[index + 3] && !/\p{C}/u.test(chars[index + 3])) {
      output += (chars[index + 3] + mark).normalize('NFC');
      index += 3;
      continue;
    }
    const spacing = ISO6937_SPACING.get(code);
    if (spacing) {
      output += spacing;
      index += 2;
      continue;
    }
    output += chars[index];
  }
  return output;
}

function parseValue(raw) {
  if (raw.startsWith('"')) {
    const text = raw.endsWith('"') && raw.length > 1 ? raw.slice(1, -1) : raw.slice(1);
    return decodeSylkEscapes(text);
  }
  if (/^true$/i.test(raw)) return true;
  if (/^false$/i.test(raw)) return false;
  if (raw.startsWith('#')) return raw;
  const trimmed = raw.trim();
  if (trimmed) {
    const number = Number(trimmed);
    if (Number.isFinite(number)) return number;
  }
  return raw;
}

function isWordCharacter(character) {
  return /[\p{L}\p{N}_.?$\\]/u.test(character || '');
}

function parseReferencePart(characters, start) {
  if (characters[start] === '[') {
    const close = characters.indexOf(']', start + 1);
    if (close < 0) return null;
    const raw = characters.slice(start + 1, close).join('');
    if (!/^[+-]?\d+$/.test(raw)) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? { part: { kind: 'relative', value }, next: close + 1 } : null;
  }
  if (/\d/.test(characters[start] || '')) {
    let end = start;
    while (end < characters.length && /\d/.test(characters[end])) end += 1;
    const value = Number(characters.slice(start, end).join(''));
    return Number.isSafeInteger(value) ? { part: { kind: 'absolute', value }, next: end } : null;
  }
  return { part: { kind: 'relative', value: 0 }, next: start };
}

function resolveReferencePart(part, base, maximum) {
  const value = part.kind === 'absolute' ? part.value - 1 : base + part.value;
  if (!Number.isSafeInteger(value) || value < 0 || value >= maximum) return null;
  return { value, absolute: part.kind === 'absolute' };
}

function columnLetters(column) {
  let value = column + 1;
  let label = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
}

function referenceAt(characters, start, baseRow, baseColumn) {
  let index = start;
  let rowPart = null;
  let columnPart = null;
  if (/[Rr]/.test(characters[index] || '')) {
    const parsed = parseReferencePart(characters, index + 1);
    if (!parsed) return null;
    rowPart = parsed.part;
    index = parsed.next;
  }
  if (/[Cc]/.test(characters[index] || '')) {
    const parsed = parseReferencePart(characters, index + 1);
    if (!parsed) return null;
    columnPart = parsed.part;
    index = parsed.next;
  }
  if (!rowPart && !columnPart) return null;
  if (isWordCharacter(characters[index]) || ['(', '[', '!'].includes(characters[index])) return null;
  const previous = characters.slice(0, start).reverse().find(character => !/\s/.test(character));
  const following = characters.slice(index).find(character => !/\s/.test(character));
  const inRange = previous === ':' || following === ':';
  const row = rowPart ? resolveReferencePart(rowPart, baseRow, MAX_ROWS) : null;
  const column = columnPart ? resolveReferencePart(columnPart, baseColumn, MAX_COLUMNS) : null;
  if ((rowPart && !row) || (columnPart && !column)) return { text: '#REF!', next: index };
  if (row && column) {
    return {
      text: (column.absolute ? '$' : '') + columnLetters(column.value) + (row.absolute ? '$' : '') + String(row.value + 1),
      next: index
    };
  }
  if (row) {
    const label = (row.absolute ? '$' : '') + String(row.value + 1);
    return { text: inRange ? label : label + ':' + label, next: index };
  }
  const label = (column.absolute ? '$' : '') + columnLetters(column.value);
  return { text: inRange ? label : label + ':' + label, next: index };
}

function r1c1FormulaToA1(formula, row, column) {
  const characters = Array.from(formula);
  let output = '';
  let index = 0;
  while (index < characters.length) {
    const character = characters[index];
    if (character === '"' || character === "'") {
      const quote = character;
      let end = index + 1;
      while (end < characters.length && !(characters[end] === quote && characters[end + 1] !== quote)) {
        end += characters[end] === quote ? 2 : 1;
      }
      const stop = Math.min(end + 1, characters.length);
      output += characters.slice(index, stop).join('');
      index = stop;
      continue;
    }
    const startsWord = index === 0 || !isWordCharacter(characters[index - 1]);
    if (startsWord && /[RrCc]/.test(character)) {
      const reference = referenceAt(characters, index, row, column);
      if (reference) {
        output += reference.text;
        index = reference.next;
        continue;
      }
    }
    output += character;
    index += 1;
  }
  return output;
}

function numberFormatCategory(format) {
  const value = String(format || '').toLowerCase().replace(/"[^"]*"/g, '').replace(/\\./g, '');
  if (value.includes('%')) return 'percent';
  if (/[$€£¥]/.test(value) || value.includes('[$')) return 'currency';
  if (/[dy]/.test(value) || /m{1,4}[^a-z]*[dy]|[dy][^a-z]*m{1,4}/.test(value)) return 'date';
  if (/[0#?]/.test(value)) return 'number';
  return 'general';
}

function address(row, column) {
  return columnLetters(column) + String(row + 1);
}

function parseSylk(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length > MAX_SYLK_BYTES) throw new Error('The SYLK file is larger than the 50 MB import limit.');
  const text = decodeSylkText(buffer);
  if (!/^ID(?:;|$)/.test(text)) throw new Error('This file is not a valid SYLK spreadsheet (missing the ID record).');

  const cells = new Map();
  const formulas = new Map();
  const formats = [];
  const cellFormats = [];
  const columnWidths = [];
  let row = 0;
  let column = 0;
  let skipped = 0;

  for (const line of text.split(/\r\n|\n|\r/)) {
    if (!line) continue;
    const [kind, ...fields] = splitFields(line);
    if (kind === 'E') break;
    if (kind === 'P') {
      const entry = fields.find(field => field.startsWith('P'));
      if (entry) formats.push(entry.slice(1));
      continue;
    }
    if (kind === 'F') {
      let formatIndex = null;
      for (const field of fields) {
        const tag = field[0];
        const value = field.slice(1);
        if (tag === 'Y') row = readPosition(value, MAX_ROWS) ?? row;
        else if (tag === 'X') column = readPosition(value, MAX_COLUMNS) ?? column;
        else if (tag === 'P' && /^\d+$/.test(value)) formatIndex = Number(value);
        else if (tag === 'W' && columnWidths.length < MAX_COLUMN_WIDTH_RECORDS) {
          const parts = value.trim().split(/\s+/);
          if (parts.length >= 3) {
            const first = readPosition(parts[0], MAX_COLUMNS);
            const last = readPosition(parts[1], MAX_COLUMNS);
            const width = Number(parts[2]);
            if (first !== null && last !== null && first <= last && Number.isFinite(width) && width >= 0 && width <= 255) {
              columnWidths.push({ first, last, width });
            }
          }
        }
      }
      if (formatIndex !== null) cellFormats.push({ row, column, formatIndex });
      continue;
    }
    if (kind !== 'C') continue;

    let value;
    let formula;
    let shared = null;
    let invalidPosition = false;
    for (const field of fields) {
      const tag = field[0];
      const argument = field.slice(1);
      if (tag === 'Y') {
        const parsed = readPosition(argument, MAX_ROWS);
        if (parsed === null) invalidPosition = true;
        else row = parsed;
      } else if (tag === 'X') {
        const parsed = readPosition(argument, MAX_COLUMNS);
        if (parsed === null) invalidPosition = true;
        else column = parsed;
      } else if (tag === 'K') value = parseValue(argument);
      else if (tag === 'E') formula = argument;
      else if (tag === 'S') shared = { row: null, column: null };
      else if (tag === 'R' && shared) shared.row = readPosition(argument, MAX_ROWS);
      else if (tag === 'C' && shared) shared.column = readPosition(argument, MAX_COLUMNS);
    }
    if (invalidPosition) {
      skipped += 1;
      continue;
    }
    const key = row + ',' + column;
    if (shared && shared.row !== null && shared.column !== null) formula = formulas.get(shared.row + ',' + shared.column);
    const cell = cells.get(key) || { value: '' };
    if (value !== undefined) cell.value = value;
    if (formula !== undefined) {
      cell.formula = r1c1FormulaToA1(formula.trim(), row, column);
      formulas.set(key, formula.trim());
    }
    cells.set(key, cell);
    if (cells.size > MAX_CELLS) throw new Error('The imported SYLK spreadsheet exceeds the 250,000-cell limit.');
  }

  if (cells.size === 0) return { cells: [[]], styles: {}, skipped, columnWidths, warnings: [] };
  let maxRow = 0;
  let maxColumn = 0;
  for (const key of cells.keys()) {
    const [cellRow, cellColumn] = key.split(',').map(Number);
    maxRow = Math.max(maxRow, cellRow);
    maxColumn = Math.max(maxColumn, cellColumn);
  }
  const rowCount = maxRow + 1;
  const columnCount = maxColumn + 1;
  if (rowCount > Math.floor(MAX_CELLS / columnCount)) {
    throw new Error('The imported SYLK spreadsheet exceeds the 250,000-cell limit.');
  }
  const grid = Array.from({ length: rowCount }, () => Array(columnCount).fill(''));
  const styles = {};
  for (const [key, cell] of cells) {
    const [cellRow, cellColumn] = key.split(',').map(Number);
    grid[cellRow][cellColumn] = cell.formula !== undefined ? '=' + cell.formula : cell.value;
  }
  for (const item of cellFormats) {
    const format = formats[item.formatIndex];
    if (!format || !cells.has(item.row + ',' + item.column)) continue;
    const category = numberFormatCategory(format);
    if (category !== 'general') styles[address(item.row, item.column)] = { numberFormat: category };
  }
  const warnings = [];
  if (skipped > 0) warnings.push(skipped + ' SYLK cell record' + (skipped === 1 ? '' : 's') + ' outside the supported worksheet range were skipped.');
  if (columnWidths.length > 0) warnings.push('SYLK column widths are not imported; cell values, formulas and supported number formats are retained.');
  return { cells: grid, styles, skipped, columnWidths, warnings };
}

module.exports = { MAX_SYLK_BYTES, parseSylk, r1c1FormulaToA1 };
