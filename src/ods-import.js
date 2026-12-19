// Opens OpenDocument spreadsheets (.ods). Reads values, formulas, the look of cells, merged cells, groups, comments and names.
'use strict';

const JSZip = require('jszip');
const { toLetters } = require('./sheet-references.js');
const { add } = require('./sheet-groups.js');

const MOST_CELLS = 250_000;
const MOST_BYTES = 200 * 1024 * 1024;
const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = text =>
  text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (match, name) => {
    if (SIGNS[name.toLowerCase()]) return SIGNS[name.toLowerCase()];
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

// Goes through the file one tag at a time: { open, close, name, at(attribute) } or { text }.
function* tags(xml) {
  for (const [, comment, close, name, attributes, empty, text] of xml.matchAll(
    /(<!--[^]*?-->|<\?[^]*?\?>|<!\[CDATA\[[^]*?\]\]>|<!DOCTYPE[^>]*>)|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
  )) {
    if (comment) continue;
    if (text !== undefined) {
      yield { text: plain(text) };
      continue;
    }
    const at = key => {
      const found = new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes || '');
      return found ? plain(found[1] ?? found[2]) : undefined;
    };
    if (!close) yield { open: true, name, at };
    if (close || empty) yield { close: true, name };
  }
}

/* ---------- formulas ---------- */
const PIECES = /"(?:[^"]|"")*"|\[([^\]]*)\]|;|[^"[\];]+/g;
function cellName(words) {
  const found = /^(?:\$?('(?:[^']|'')*'|[^.']*))?\.(\$?[A-Z]{1,3}\$?\d+|\$?[A-Z]{1,3}|\$?\d+|#REF!)$/i.exec(words);
  return found ? { sheet: found[1] || '', cell: found[2] } : null;
}
function readReference(words) {
  const [first, second] = words.split(/:(?=\$?(?:'(?:[^']|'')*'|[^.:']*)\.)/);
  const from = cellName(first);
  const to = second === undefined ? null : cellName(second);
  if (!from || (second !== undefined && !to)) return '#REF!';
  return `${from.sheet ? `${from.sheet}!` : ''}${from.cell}${to ? `:${to.cell}` : ''}`;
}
function readFormula(words) {
  const body = words.replace(/^(?:of|oooc|msoxl):/, '').replace(/^=/, '');
  if (!/^of:|^oooc:/.test(words)) return body;
  let depth = 0;
  return body.replace(PIECES, (piece, reference) => {
    if (reference !== undefined) return readReference(reference);
    if (piece.startsWith('"')) return piece;
    if (piece === ';') return ',';
    // Lists written between { } use ; and | for their columns and rows.
    return piece
      .replace(/[{}|]/g, sign => {
        depth += sign === '{' ? 1 : sign === '}' ? -1 : 0;
        return sign === '|' && depth > 0 ? ';' : sign;
      })
      .replace(/\bCOM\.MICROSOFT\./g, '')
      .replace(/\bORG\.(?:LIBREOFFICE|OPENOFFICE)\./g, '');
  });
}

/* ---------- looks ---------- */
const colour = value => (/^#[0-9a-f]{6}$/i.test(value || '') ? value.toUpperCase() : null);
function readStyles(xml, styles, formats) {
  let now = null;
  let font = null;
  for (const tag of tags(xml)) {
    if (!tag.open) {
      if (tag.close && tag.name === 'style:style') now = null;
      continue;
    }
    const { name, at } = tag;
    if (name === 'style:style' || name === 'style:default-style') {
      now = {
        look: {},
        parent: at('style:parent-style-name'),
        format: at('style:data-style-name'),
        hidden: false
      };
      if (at('style:family') === 'table-cell' || at('style:family') === 'table') styles.set(at('style:name') || ' default', now);
    } else if (/^number:(?:currency|percentage|date|number)-style$/.test(name)) {
      const kind = {
        currency: 'currency',
        percentage: 'percent',
        date: 'date',
        number: 'number'
      }[name.slice(7, -6)];
      font = { name: at('style:name'), kind, plain: true };
      if (kind !== 'number') formats.set(font.name, kind);
    } else if (name === 'number:number' && font?.kind === 'number') {
      if (at('number:grouping') === 'true' || Number(at('number:decimal-places')) > 0) formats.set(font.name, 'number');
    } else if (name === 'number:currency-symbol' && font) formats.set(font.name, 'currency');
    else if (now && name === 'style:text-properties') {
      const { look } = now;
      if (at('fo:font-weight')) look.bold = at('fo:font-weight') === 'bold' || Number(at('fo:font-weight')) >= 600;
      if (at('fo:font-style')) look.italic = at('fo:font-style') === 'italic';
      if (at('style:text-underline-style')) look.underline = at('style:text-underline-style') !== 'none';
      if (at('style:text-line-through-style')) look.strike = at('style:text-line-through-style') !== 'none';
      if (colour(at('fo:color'))) look.color = colour(at('fo:color'));
      const face = at('style:font-name') || at('fo:font-family')?.replace(/^'|'$/g, '');
      if (face && /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,79}$/u.test(face)) look.fontFamily = face.replace(/(?<=[a-z])\d$/i, '');
      const size = /^([\d.]+)pt$/.exec(at('fo:font-size') || '')?.[1];
      if (size && Number.isInteger(size * 2) && size >= 1 && size <= 409) look.fontSize = Number(size);
    } else if (now && name === 'style:table-cell-properties') {
      if (at('fo:background-color')) now.look.fill = colour(at('fo:background-color'));
      if (at('fo:border')) now.look.border = at('fo:border') === 'none' ? null : 'all';
    } else if (now && name === 'style:paragraph-properties') {
      const align = {
        start: 'left',
        left: 'left',
        center: 'center',
        end: 'right',
        right: 'right'
      }[at('fo:text-align')];
      if (align) now.look.align = align;
    } else if (now && name === 'style:table-properties') now.hidden = at('table:display') === 'false';
  }
}
function lookOf(name, styles, formats, known) {
  if (known.has(name)) return known.get(name);
  let look = {};
  let kind;
  const seen = new Set();
  for (let at = name; at && styles.has(at) && !seen.has(at); at = styles.get(at).parent) {
    seen.add(at);
    look = { ...styles.get(at).look, ...look };
    kind ??= formats.get(styles.get(at).format);
  }
  const usual = {
    ...styles.get(' default')?.look,
    ...styles.get('Default')?.look
  };
  const kept = Object.fromEntries(
    Object.entries(look).filter(
      ([key, value]) => value && !(['fontFamily', 'fontSize', 'color'].includes(key) && value === usual[key]) && !(key === 'color' && value === '#000000')
    )
  );
  if (kind) kept.numberFormat = kind;
  const answer = Object.keys(kept).length ? kept : null;
  known.set(name, answer);
  return answer;
}

/* ---------- sheets ---------- */
function readValue(at, words) {
  const type = at('office:value-type');
  if (type === 'date') return (at('office:date-value') || words).slice(0, 10);
  if (type === 'boolean') return at('office:boolean-value') === 'true' ? 'TRUE' : 'FALSE';
  if (type === 'time') {
    const found = /^PT(\d+)H(\d+)M([\d.,]+)S$/.exec(at('office:time-value') || '');
    return found ? `${found[1]}:${found[2].padStart(2, '0')}` : words;
  }
  if (['float', 'percentage', 'currency'].includes(type)) return at('office:value') ?? words;
  return words;
}

function readContent(xml, styles, formats) {
  const known = new Map();
  const worksheets = [];
  const namedRanges = [];
  let total = 0;
  let sheet = null;
  let cell = null;
  let note = null;
  let words = null;
  let left = 0;
  let pictures = 0;
  const open = { row: [], column: [] };
  const times = (at, key) => Math.max(1, Math.min(1_048_576, Number(at(key)) || 1));

  const endCell = () => {
    const { at, repeat } = cell;
    const formula = at('table:formula');
    const value = formula ? `=${readFormula(formula)}` : readValue(at, cell.words.join('\n'));
    const look = lookOf(at('table:style-name') || sheet.rowStyle || sheet.columnStyles[sheet.col], styles, formats, known);
    const wide = times(at, 'table:number-columns-spanned');
    const high = times(at, 'table:number-rows-spanned');
    if (wide > 1 || high > 1)
      sheet.merges.push({
        top: sheet.row,
        left: sheet.col,
        bottom: sheet.row + high - 1,
        right: sheet.col + wide - 1
      });
    if (cell.note?.trim()) sheet.comments[toLetters(sheet.col) + (sheet.row + 1)] = cell.note.trim().slice(0, 8000);
    // Thousands of empty cells at the end of a row are written as one, and are not kept.
    const count = value !== '' || (look && repeat <= 256) ? repeat : 0;
    for (let index = 0; index < count; index += 1) sheet.line.push({ col: sheet.col + index, value, look });
    sheet.col += repeat;
    cell = null;
  };
  const endRow = () => {
    const { line, rowRepeat } = sheet;
    const filled = line.some(item => item.value !== '');
    const count = filled ? rowRepeat : line.length && rowRepeat <= 256 ? rowRepeat : 0;
    for (let index = 0; index < count; index += 1) {
      const row = sheet.row + index;
      for (const { col, value, look } of line) {
        if (look) sheet.styles[toLetters(col) + (row + 1)] = look;
        if (value === '') continue;
        while (sheet.cells.length <= row) sheet.cells.push([]);
        while (sheet.cells[row].length <= col) {
          sheet.cells[row].push('');
          if ((total += 1) > MOST_CELLS) throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
        }
        sheet.cells[row][col] = value;
      }
    }
    sheet.row += rowRepeat;
  };
  const endGroup = (kind, line) => {
    const group = open[kind].pop();
    if (!group || line <= group.from) return;
    try {
      const list = add(sheet.groups, { kind, from: group.from, to: line - 1 });
      if (group.closed) list.at(-1).closed = true;
      sheet.groups = list;
    } catch {
      // Two groups over exactly the same lines are one group here.
    }
  };

  for (const tag of tags(xml)) {
    if (tag.text !== undefined) {
      if (words !== null) words += tag.text;
      continue;
    }
    const { name, at } = tag;
    if (tag.open) {
      if (name === 'table:table' && !sheet) {
        sheet = {
          name: at('table:name') || `Sheet${worksheets.length + 1}`,
          hidden: styles.get(at('table:style-name'))?.hidden,
          cells: [],
          styles: {},
          merges: [],
          comments: {},
          groups: [],
          columnStyles: [],
          row: 0,
          col: 0,
          column: 0,
          line: []
        };
      } else if (name === 'table:table-column' && sheet) {
        const repeat = times(at, 'table:number-columns-repeated');
        const style = at('table:default-cell-style-name');
        if (style && style !== 'Default') for (let index = 0; index < Math.min(repeat, 256); index += 1) sheet.columnStyles[sheet.column + index] = style;
        sheet.column += repeat;
      } else if (name === 'table:table-row' && sheet) {
        Object.assign(sheet, {
          col: 0,
          line: [],
          rowRepeat: times(at, 'table:number-rows-repeated'),
          rowStyle: at('table:default-cell-style-name')
        });
      } else if (/^table:table-(row|column)-group$/.test(name) && sheet) {
        const kind = name.includes('row') ? 'row' : 'column';
        open[kind].push({
          from: kind === 'row' ? sheet.row : sheet.column,
          closed: at('table:display') === 'false'
        });
      } else if ((name === 'table:table-cell' || name === 'table:covered-table-cell') && sheet) {
        cell = {
          at: name === 'table:covered-table-cell' ? key => (key === 'table:style-name' ? at(key) : undefined) : at,
          repeat: times(at, 'table:number-columns-repeated'),
          words: [],
          note: null
        };
      } else if (name === 'office:annotation' && cell) note = [];
      else if (name === 'text:p' && cell) words = '';
      else if (name === 'text:s' && words !== null) words += ' '.repeat(times(at, 'text:c'));
      else if (name === 'text:tab' && words !== null) words += '\t';
      else if (name === 'text:line-break' && words !== null) words += '\n';
      else if (name === 'draw:frame' && sheet) pictures += 1;
      else if (name === 'table:named-range') {
        const [first, second] = (at('table:cell-range-address') || '').split(/:(?=\$?(?:'[^']*'|[^.:']*)\.)/);
        const reference = readReference(second && !/^\./.test(second) ? `${first}:.${second.split('.').pop()}` : at('table:cell-range-address') || '');
        if (!reference.includes('#REF!')) namedRanges.push({ name: at('table:name') || '', reference });
      }
      continue;
    }
    if (name === 'text:p' && words !== null) {
      if (note) note.push(words);
      else cell?.words.push(words);
      words = null;
    } else if (name === 'office:annotation' && note) {
      cell.note = note.join('\n');
      note = null;
    } else if ((name === 'table:table-cell' || name === 'table:covered-table-cell') && cell) endCell();
    else if (name === 'table:table-row' && sheet) endRow();
    else if (name === 'table:table-row-group' && sheet) endGroup('row', sheet.row);
    else if (name === 'table:table-column-group' && sheet) endGroup('column', sheet.column);
    else if (name === 'table:table' && sheet) {
      const { merges, comments, groups } = sheet;
      const extras = {
        ...(merges.length ? { merges } : {}),
        ...(Object.keys(comments).length ? { comments } : {}),
        ...(groups.length ? { groups } : {})
      };
      worksheets.push({
        id: `sheet-${worksheets.length + 1}`,
        name: sheet.name,
        cells: sheet.cells,
        styles: sheet.styles,
        ...(sheet.hidden ? { hidden: true } : {}),
        ...(Object.keys(extras).length ? { extras } : {})
      });
      sheet = null;
      left += 1;
    }
  }
  return { worksheets, namedRanges, pictures, left };
}

async function parseOds(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('This ODS file is damaged, or has a password, and cannot be opened.');
  }
  if (Object.values(zip.files).reduce((total, file) => total + (file._data?.uncompressedSize || 0), 0) > MOST_BYTES)
    throw new Error('This spreadsheet holds too much to open safely.');
  const read = async name => (await zip.file(name)?.async('string')) || '';
  if (/encryption-data/.test(await read('META-INF/manifest.xml')))
    throw new Error('This ODS file has a password. Take the password off in the program that made it, then open it again.');
  const content = await read('content.xml');
  if (!/<office:spreadsheet\b/.test(content)) throw new Error('This is not an OpenDocument spreadsheet.');
  const styles = new Map();
  const formats = new Map();
  readStyles(await read('styles.xml'), styles, formats);
  readStyles(content.split('<office:body')[0], styles, formats);
  const { worksheets, namedRanges, pictures } = readContent(content.slice(content.indexOf('<office:body')), styles, formats);
  return {
    worksheets,
    namedRanges,
    warnings: pictures ? ['Charts and pictures in this file were left out.'] : []
  };
}

module.exports = { parseOds, readFormula };
