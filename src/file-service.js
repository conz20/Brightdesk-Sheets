const sheetExcel = require('./sheet-excel.js');
const { calculateCell, createCalculator, textToNumber } = require('./formula.js');
const { check: checkSheetExtras, mergeAt } = require('./sheet-extras.js');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const appCatalog = require('./app-catalog');
const { applyTableStyles } = require('./sheet-tables');
const { parseSylk } = require('./sylk-import');
const rustEngine = require('./rust-engine');
const sheetNames = require('./sheet-names.js');
const officePassword = require('./office-password.js');
const sheetThemes = require('./sheet-themes.js');
const sheetRichText = require('./sheet-rich-text.js');
// Formulas with names in them ask this library what the names stand for.
require('./formula-library.js');

const RUST_CSV_THRESHOLD_BYTES = 64 * 1024;

const MAX_PROJECT_BYTES = 50 * 1024 * 1024;
const MAX_DOCUMENT_TEXT_BYTES = 10 * 1024 * 1024;
const MAX_SHEET_CELLS = 250_000;
const MAX_WORKSHEETS = 256;
// Any font on the person's computer or from Brightdesk's font list, as a plain name.
const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,79}$/u;
require('./excel-font-sizes');
const isFontName = name => typeof name === 'string' && FONT_NAME.test(name);
const MAX_SLIDES = 2_000;
const KNOWN_APP_IDS = new Set(appCatalog.map(app => app.id));
const EXCLUDED_APP_IDS = new Set(['teams', 'outlook', 'onedrive']);

/*
 * Load format-specific libraries only when the corresponding format is used.
 * This keeps lightweight project/CSV operations and unit tests usable before
 * the full desktop dependency set has been installed. Every package remains
 * declared in package.json for normal application installs and release builds.
 */

function decodeUtf8(buffer, errorMessage) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);
  } catch {
    throw new Error(errorMessage);
  }
}

function assertDocumentTextLimit(byteLength) {
  if (byteLength > MAX_DOCUMENT_TEXT_BYTES) {
    throw new Error('The imported document exceeds the 10 MB text limit.');
  }
}

function assertSheetDimensions(rowCount, columnCount) {
  if (!Number.isSafeInteger(rowCount) || !Number.isSafeInteger(columnCount) || rowCount < 0 || columnCount < 0) {
    throw new Error('The imported spreadsheet has invalid worksheet dimensions.');
  }
  const boundedRows = Math.max(1, rowCount);
  const boundedColumns = Math.max(1, columnCount);
  if (boundedRows > Math.floor(MAX_SHEET_CELLS / boundedColumns)) {
    throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
  }
}

function assertSheetCellLimit(rows) {
  if (!Array.isArray(rows)) throw new Error('The imported spreadsheet has an invalid cell grid.');
  let cellCount = 0;
  for (const row of rows) {
    if (!Array.isArray(row)) throw new Error('The imported spreadsheet contains an invalid row.');
    cellCount += row.length;
    if (cellCount > MAX_SHEET_CELLS) {
      throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
    }
  }
}
function assertWorksheetName(value, usedNames) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 31 || /[\\/?*:[\]]/.test(name)) {
    throw new Error('The workbook contains an invalid worksheet name.');
  }
  const key = name.toLocaleLowerCase();
  if (usedNames.has(key)) throw new Error('The workbook contains a duplicate worksheet name.');
  usedNames.add(key);
  return name;
}

// Every size Excel allows. The size menu is only where the choice starts.
const isCellFontSize = size => typeof size === 'number' && Number.isInteger(size * 2) && size >= 1 && size <= 409;
function assertCellStyles(styles) {
  if (styles === undefined) return {};
  if (!isPlainObject(styles) || Object.keys(styles).length > MAX_SHEET_CELLS) {
    throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
  }
  const supportedFormats = new Set(['general', 'number', 'currency', 'percent', 'date']);
  const allowedProperties = new Set(['bold', 'italic', 'underline', 'fill', 'color', 'numberFormat', 'fontFamily', 'align', 'fontSize', 'border']);
  for (const [address, style] of Object.entries(styles)) {
    if (!/^[A-Z]{1,3}[1-9]\d*$/i.test(address)) {
      throw new Error('The Brightdesk Sheets workbook contains an invalid cell address in its formatting.');
    }
    if (!isPlainObject(style) || Object.keys(style).some(key => !allowedProperties.has(key))) {
      throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
    }
    for (const key of ['bold', 'italic', 'underline']) {
      if (style[key] !== undefined && typeof style[key] !== 'boolean') {
        throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
      }
    }
    for (const key of ['fill', 'color']) {
      if (style[key] !== undefined && style[key] !== null && (typeof style[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(style[key]))) {
        throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
      }
    }
    if (
      (style.align !== undefined && !['left', 'center', 'right'].includes(style.align)) ||
      (style.fontSize !== undefined && !isCellFontSize(style.fontSize)) ||
      (style.border !== undefined && style.border !== 'all')
    ) {
      throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
    }
    if (style.numberFormat !== undefined && !supportedFormats.has(style.numberFormat)) {
      throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
    }
    if (style.fontFamily !== undefined && style.fontFamily !== null && !isFontName(style.fontFamily)) {
      throw new Error('The Brightdesk Sheets workbook contains invalid cell formatting.');
    }
  }
  return styles;
}

function hasExcelAutoFilterRange(value) {
  if (typeof value === 'string') {
    return /^\$?[A-Z]{1,3}\$?[1-9]\d*:\$?[A-Z]{1,3}\$?[1-9]\d*$/i.test(value);
  }
  if (!isPlainObject(value) || value.from == null || value.to == null) return false;
  const isAddress = item =>
    typeof item === 'string'
      ? /^\$?[A-Z]{1,3}\$?[1-9]\d*$/i.test(item)
      : isPlainObject(item) && Number.isInteger(item.row) && Number.isInteger(item.column) && item.row > 0 && item.column > 0;
  return isAddress(value.from) && isAddress(value.to);
}

function assertAutoFilterState(value) {
  if (value === undefined) return {};
  if (!isPlainObject(value) || typeof value.enabled !== 'boolean' || !isPlainObject(value.filters)) {
    throw new Error('The Brightdesk Sheets workbook contains invalid worksheet filter settings.');
  }
  let totalValues = 0;
  for (const [column, values] of Object.entries(value.filters)) {
    if (!/^(?:0|[1-9]\d*)$/.test(column) || !Number.isSafeInteger(Number(column)) || Number(column) >= 16_384 || !Array.isArray(values)) {
      throw new Error('The Brightdesk Sheets workbook contains invalid worksheet filter settings.');
    }
    for (const entry of values) {
      if (typeof entry !== 'string' || entry.length > 32_767 || ++totalValues > 250_000) {
        throw new Error('The Brightdesk Sheets workbook contains invalid worksheet filter settings.');
      }
    }
  }
  return value;
}

function assertTableCollection(tables, rows, options = {}) {
  if (tables === undefined) return [];
  if (!Array.isArray(tables) || tables.length > 1000) {
    throw new Error('The Brightdesk Sheets workbook contains an invalid table collection.');
  }
  const names = options.names || new Set();
  const ids = options.ids || new Set();
  const ranges = [];
  for (const table of tables) {
    if (
      !isPlainObject(table) ||
      typeof table.id !== 'string' ||
      !table.id.trim() ||
      table.id.length > 128 ||
      typeof table.name !== 'string' ||
      !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(table.name) ||
      /^[A-Z]{1,3}[1-9]\d*$/i.test(table.name) ||
      table.name.length > 255
    ) {
      throw new Error('The Brightdesk Sheets workbook contains an invalid table name or ID.');
    }
    const nameKey = table.name.toLocaleLowerCase();
    if (names.has(nameKey) || ids.has(table.id)) {
      throw new Error('The Brightdesk Sheets workbook contains a duplicate table name or ID.');
    }
    names.add(nameKey);
    ids.add(table.id);
    const range = table.range;
    if (
      !isPlainObject(range) ||
      !Number.isInteger(range.top) ||
      !Number.isInteger(range.left) ||
      !Number.isInteger(range.bottom) ||
      !Number.isInteger(range.right) ||
      range.top < 0 ||
      range.left < 0 ||
      range.bottom < range.top ||
      range.right < range.left ||
      range.bottom >= 1_048_576 ||
      range.right >= 16_384
    ) {
      throw new Error('The Brightdesk Sheets workbook contains an invalid table range.');
    }
    const rowCount = range.bottom - range.top + 1;
    const columnCount = range.right - range.left + 1;
    if (rowCount > Math.floor(MAX_SHEET_CELLS / columnCount)) {
      throw new Error('The Brightdesk Sheets workbook table exceeds the 250,000-cell limit.');
    }
    if (
      !Array.isArray(rows) ||
      range.bottom >= rows.length ||
      rows.slice(range.top, range.bottom + 1).some(row => !Array.isArray(row) || row.length <= range.right)
    ) {
      throw new Error('The Brightdesk Sheets table range must be inside the worksheet.');
    }
    if (
      !Array.isArray(table.columns) ||
      table.columns.length !== columnCount ||
      table.columns.some(column => typeof column !== 'string' || !column.trim() || column.length > 255)
    ) {
      throw new Error('The Brightdesk Sheets workbook contains invalid table columns.');
    }
    const columnNames = new Set();
    for (let index = 0; index < table.columns.length; index += 1) {
      const column = table.columns[index];
      const key = column.toLocaleLowerCase();
      if (columnNames.has(key)) throw new Error('The Brightdesk Sheets workbook contains duplicate table column names.');
      columnNames.add(key);
      const savedHeader = rows[range.top][range.left + index];
      if (String(savedHeader ?? '').trim() !== column) {
        throw new Error('The Brightdesk Sheets table columns must match their worksheet header cells.');
      }
    }
    if (table.headerRow !== undefined && table.headerRow !== true) {
      throw new Error('The Brightdesk Sheets workbook contains an invalid table header setting.');
    }
    if (table.totalsRow !== undefined && typeof table.totalsRow !== 'boolean') {
      throw new Error('The Brightdesk Sheets workbook contains an invalid table totals-row setting.');
    }
    if (table.style !== undefined && table.style !== 'brightdesk-green') {
      throw new Error('The Brightdesk Sheets workbook contains an invalid table style.');
    }
    for (const other of ranges) {
      const overlaps = range.top <= other.bottom && range.bottom >= other.top && range.left <= other.right && range.right >= other.left;
      if (overlaps) throw new Error('Brightdesk table ranges cannot overlap on the same worksheet.');
    }
    ranges.push(range);
  }
  return tables;
}

function excelColumnNumber(label) {
  let result = 0;
  for (const character of String(label).toUpperCase()) {
    result = result * 26 + character.charCodeAt(0) - 64;
  }
  return result;
}

function parseExcelCellAddress(value) {
  const match = String(value || '').match(/^\$?([A-Z]{1,3})\$?([1-9]\d*)$/i);
  if (!match) return null;
  return { row: Number(match[2]) - 1, column: excelColumnNumber(match[1]) - 1 };
}

function parseExcelRangeAddress(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(':');
  if (parts.length !== 2) return null;
  const start = parseExcelCellAddress(parts[0]);
  const end = parseExcelCellAddress(parts[1]);
  if (!start || !end || end.row < start.row || end.column < start.column) return null;
  return { top: start.row, left: start.column, bottom: end.row, right: end.column };
}

function columnLabel(number) {
  let value = number;
  let label = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
}

function excelColorToHex(colour) {
  const raw = String(colour?.argb || colour?.rgb || '').replace(/^#/, '');
  const hex = raw.length === 8 ? raw.slice(-6) : raw;
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : null;
}

function readExcelCellValue(cell) {
  // Only the first cell of a merged block holds something.
  if (cell.isMerged && cell.master !== cell) return '';
  if (cell.formula) return `=${sheetExcel.fromExcelFormula(cell.formula)}`;
  const value = cell.value;
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== 'object') return value;

  if (Array.isArray(value.richText)) {
    return value.richText.map(segment => String(segment?.text ?? '')).join('');
  }
  if (typeof value.text === 'string' && typeof value.hyperlink === 'string') {
    return value.text;
  }
  if (typeof value.error === 'string') return value.error;

  throw new Error('This XLSX file contains an unsupported cell value. Save the cell as text or a standard number and try again.');
}

function readExcelCellStyle(cell) {
  const style = {
    bold: cell.font?.bold === true,
    italic: cell.font?.italic === true,
    underline: cell.font?.underline === true,
    fill: cell.fill?.type === 'pattern' && cell.fill.pattern === 'solid' ? excelColorToHex(cell.fill.fgColor) : null,
    color: excelColorToHex(cell.font?.color),
    fontFamily: isFontName(cell.font?.name) ? cell.font.name : null,
    numberFormat: 'general'
  };
  const format = String(cell.numFmt || '').toLowerCase();
  if (format.includes('%')) style.numberFormat = 'percent';
  else if (format.includes('$')) style.numberFormat = 'currency';
  else if (/d{1,2}[^a-z]*m{1,4}[^a-z]*y{2,4}/i.test(format) || /y{2,4}[^a-z]*m{1,4}[^a-z]*d{1,2}/i.test(format)) style.numberFormat = 'date';
  else if (format.includes('0') || format.includes('#')) style.numberFormat = 'number';
  if (['left', 'center', 'right'].includes(cell.alignment?.horizontal)) style.align = cell.alignment.horizontal;
  if (isCellFontSize(cell.font?.size) && cell.font.size !== 11) style.fontSize = cell.font.size;
  if (['top', 'left', 'bottom', 'right'].every(side => cell.border?.[side]?.style)) style.border = 'all';
  const compact = Object.fromEntries(
    Object.entries(style).filter(([key, value]) => {
      if (key === 'numberFormat') return value !== 'general';
      if (key === 'fill' || key === 'color') return value !== null;
      if (key === 'fontFamily') return value !== null;
      if (['align', 'fontSize', 'border'].includes(key)) return true;
      return value === true;
    })
  );
  return Object.keys(compact).length ? style : null;
}
function applyExcelCellStyle(cell, style) {
  if (!cell || !style || typeof style !== 'object' || Array.isArray(style)) return;

  const font = {};
  for (const property of ['bold', 'italic', 'underline']) {
    if (typeof style[property] === 'boolean') font[property] = style[property];
  }
  if (typeof style.color === 'string' && /^#[0-9a-f]{6}$/i.test(style.color)) {
    font.color = { argb: 'FF' + style.color.slice(1).toUpperCase() };
  }
  if (isFontName(style.fontFamily)) font.name = style.fontFamily;
  if (isCellFontSize(style.fontSize)) font.size = style.fontSize;
  if (['left', 'center', 'right'].includes(style.align)) cell.alignment = { ...(cell.alignment || {}), horizontal: style.align };
  if (style.border === 'all') cell.border = Object.fromEntries(['top', 'left', 'bottom', 'right'].map(side => [side, { style: 'thin' }]));
  if (Object.keys(font).length) cell.font = { ...(cell.font || {}), ...font };

  if (typeof style.fill === 'string' && /^#[0-9a-f]{6}$/i.test(style.fill)) {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF' + style.fill.slice(1).toUpperCase() }
    };
  }

  const numberFormats = {
    general: 'General',
    number: '#,##0.00',
    currency: '$#,##0.00',
    percent: '0.00%',
    date: 'yyyy-mm-dd'
  };
  if (Object.hasOwn(numberFormats, style.numberFormat)) {
    cell.numFmt = numberFormats[style.numberFormat];
  }
}

function assertPresentationSlideLimit(slideCount) {
  if (slideCount > MAX_SLIDES) {
    throw new Error('The imported presentation exceeds the 2,000-slide limit.');
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validateProject(project) {
  if (!isPlainObject(project)) throw new Error('This Brightdesk project is not a valid project object.');
  if (project.docs !== undefined && !isPlainObject(project.docs)) throw new Error('This Brightdesk project has an invalid document collection.');
  const docs = project.docs || {};
  for (const [appId, doc] of Object.entries(docs)) {
    if (EXCLUDED_APP_IDS.has(appId) || !KNOWN_APP_IDS.has(appId)) throw new Error(`This project contains an unsupported app module: ${appId}.`);
    if (!isPlainObject(doc)) throw new Error(`The ${appId} document is not valid.`);
    if (doc.title !== undefined && (typeof doc.title !== 'string' || Buffer.byteLength(doc.title, 'utf8') > 1000)) {
      throw new Error(`The ${appId} document has an invalid title.`);
    }
    if (appId === 'pages' && doc.html !== undefined && (typeof doc.html !== 'string' || Buffer.byteLength(doc.html, 'utf8') > MAX_DOCUMENT_TEXT_BYTES)) {
      throw new Error('The Brightdesk Pages document content is invalid or exceeds the 10 MB limit.');
    }
    if (appId === 'notes' && doc.text !== undefined && (typeof doc.text !== 'string' || Buffer.byteLength(doc.text, 'utf8') > MAX_DOCUMENT_TEXT_BYTES)) {
      throw new Error('The Brightdesk Notes content is invalid or exceeds the 10 MB limit.');
    }
    if (appId === 'sheets') {
      const validateProjectGrid = rows => {
        if (!Array.isArray(rows)) throw new Error('The Brightdesk Sheets workbook has an invalid cell grid.');
        let count = 0;
        for (const row of rows) {
          if (!Array.isArray(row)) throw new Error('The Brightdesk Sheets workbook contains an invalid row.');
          count += row.length;
          if (count > MAX_SHEET_CELLS) throw new Error('The Brightdesk Sheets workbook exceeds the 250,000-cell project limit.');
          if (row.some(cell => cell !== null && !['string', 'number', 'boolean'].includes(typeof cell))) {
            throw new Error('The Brightdesk Sheets workbook contains an unsupported cell value.');
          }
        }
        return count;
      };
      if (doc.cells !== undefined) validateProjectGrid(doc.cells);
      if (doc.styles !== undefined) assertCellStyles(doc.styles);
      if (doc.autoFilter !== undefined) assertAutoFilterState(doc.autoFilter);
      if (doc.tables !== undefined) assertTableCollection(doc.tables, doc.cells || []);
      if (doc.worksheets !== undefined) {
        if (!Array.isArray(doc.worksheets) || doc.worksheets.length < 1 || doc.worksheets.length > MAX_WORKSHEETS) {
          throw new Error('The Brightdesk Sheets workbook has an invalid worksheet collection.');
        }
        const worksheetIds = new Set();
        const worksheetNames = new Set();
        const workbookTableNames = new Set();
        const workbookTableIds = new Set();
        let workbookCellCount = 0;
        for (const worksheet of doc.worksheets) {
          if (!isPlainObject(worksheet) || typeof worksheet.id !== 'string' || !worksheet.id.trim()) {
            throw new Error('The Brightdesk Sheets workbook contains an invalid worksheet.');
          }
          if (worksheetIds.has(worksheet.id)) throw new Error('The Brightdesk Sheets workbook contains a duplicate worksheet ID.');
          worksheetIds.add(worksheet.id);
          assertWorksheetName(worksheet.name, worksheetNames);
          workbookCellCount += validateProjectGrid(worksheet.cells);
          assertCellStyles(worksheet.styles);
          if (worksheet.hidden !== undefined && typeof worksheet.hidden !== 'boolean')
            throw new Error('The Brightdesk Sheets workbook contains an invalid worksheet.');
          if (worksheet.tabColour !== undefined && !/^#[0-9A-F]{6}$/i.test(worksheet.tabColour))
            throw new Error('The Brightdesk Sheets workbook contains an invalid tab colour.');
          if (worksheet.autoFilter !== undefined) assertAutoFilterState(worksheet.autoFilter);
          checkSheetExtras(worksheet.extras);
          if (worksheet.tables !== undefined) assertTableCollection(worksheet.tables, worksheet.cells, { names: workbookTableNames, ids: workbookTableIds });
          if (workbookCellCount > MAX_SHEET_CELLS) throw new Error('The Brightdesk Sheets workbook exceeds the 250,000-cell project limit.');
        }
        if (doc.activeWorksheetId !== undefined && (typeof doc.activeWorksheetId !== 'string' || !worksheetIds.has(doc.activeWorksheetId))) {
          throw new Error('The Brightdesk Sheets workbook refers to an unknown active worksheet.');
        }
      }
    }
    if (appId === 'slides' && doc.slides !== undefined) {
      if (!Array.isArray(doc.slides) || doc.slides.length > MAX_SLIDES) throw new Error('The Brightdesk Decks presentation has an invalid slide collection.');
      for (const slide of doc.slides) {
        if (
          !isPlainObject(slide) ||
          (slide.title !== undefined && typeof slide.title !== 'string') ||
          (slide.body !== undefined && typeof slide.body !== 'string')
        ) {
          throw new Error('The Brightdesk Decks presentation contains an invalid slide.');
        }
      }
      if (doc.current !== undefined && (!Number.isInteger(doc.current) || doc.current < 0 || (doc.slides.length && doc.current >= doc.slides.length))) {
        throw new Error('The Brightdesk Decks presentation has an invalid selected slide.');
      }
    }
  }
  let serialized;
  try {
    serialized = JSON.stringify(project);
  } catch {
    throw new Error('This Brightdesk project cannot be saved as JSON.');
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PROJECT_BYTES) throw new Error('This Brightdesk project exceeds the 50 MB size limit.');
  return project;
}

function cleanFileName(value) {
  return (
    String(value || 'Brightdesk file')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
      .slice(0, 120) || 'Brightdesk file'
  );
}
function parseDelimitedJavaScript(text, delimiter) {
  const rows = [];
  let row = [],
    cell = '',
    quoted = false,
    quoteClosed = false,
    fieldStarted = false,
    cellCount = 0;
  const pushCell = () => {
    cellCount++;
    if (cellCount > MAX_SHEET_CELLS) {
      throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
    }
    row.push(cell);
    cell = '';
    quoteClosed = false;
    fieldStarted = false;
  };
  const rejectMalformedQuotes = () => {
    throw new Error('This delimited file contains invalid quotation marks.');
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isNewline = ch === '\n' || ch === '\r';

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          quoteClosed = true;
        }
      } else cell += ch;
      continue;
    }

    if (quoteClosed) {
      if (ch === delimiter) {
        pushCell();
        continue;
      }
      if (isNewline) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        pushCell();
        rows.push(row);
        row = [];
        continue;
      }
      rejectMalformedQuotes();
    }

    if (ch === '"') {
      if (fieldStarted) rejectMalformedQuotes();
      quoted = true;
      fieldStarted = true;
    } else if (ch === delimiter) {
      pushCell();
    } else if (isNewline) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      pushCell();
      rows.push(row);
      row = [];
    } else {
      cell += ch;
      fieldStarted = true;
    }
  }

  if (quoted) rejectMalformedQuotes();
  if (fieldStarted || row.length) {
    pushCell();
    rows.push(row);
  }
  return rows;
}
function parseDelimited(text, delimiter) {
  if (rustEngine.available && Buffer.byteLength(text, 'utf8') >= RUST_CSV_THRESHOLD_BYTES) {
    try {
      return rustEngine.parseDelimited(text, delimiter);
    } catch (error) {
      // JavaScript reads the same file, and reports the same limits in the same words.
      console.warn('The Rust CSV import was not used.', error.message);
    }
  }
  return parseDelimitedJavaScript(text, delimiter);
}
function parseCsv(text) {
  return parseDelimited(text, ',');
}
function parseTsv(text) {
  return parseDelimited(text, '\t');
}
function ensureExtension(filePath, defaultExtension) {
  const extension = String(defaultExtension || '').replace(/^\./, '');
  if (!extension) return filePath;
  const currentExtension = path.extname(filePath);
  if (currentExtension && currentExtension !== '.') return filePath;
  const basePath = currentExtension === '.' ? filePath.slice(0, -1) : filePath;
  return `${basePath}.${extension}`;
}

function collectXmlText(value, output = []) {
  if (Array.isArray(value)) value.forEach(item => collectXmlText(item, output));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'a:t' || key === 't') {
        if (Array.isArray(child)) child.forEach(v => output.push(String(v)));
        else if (child !== undefined && typeof child !== 'object') output.push(String(child));
      } else collectXmlText(child, output);
    }
  }
  return output;
}
// Names for cells, as a workbook keeps them.
const libraryOf = list => ({
  version: 1,
  modules: [],
  namedRanges: list.flatMap(({ name, reference }) => {
    const place = sheetNames.read(reference);
    return place ? [{ name, reference: sheetNames.write(place.sheet, place.range) }] : [];
  })
});
async function openOtherWorkbook(ext, filePath, buffer) {
  const { worksheets, namedRanges, warnings } = await (ext === '.ods' ? require('./ods-import').parseOds(buffer) : require('./xlsb-import').parseXlsb(buffer));
  const title = path.basename(filePath, path.extname(filePath));
  if (worksheets.length > MAX_WORKSHEETS) throw new Error('The imported workbook exceeds the 256-worksheet limit.');
  if (!worksheets.length) return { kind: 'sheets', title, cells: [[]], warnings };
  const usedNames = new Set();
  worksheets.forEach(sheet => assertWorksheetName(sheet.name, usedNames));
  const shown = worksheets.find(sheet => !sheet.hidden) || worksheets[0];
  return {
    kind: 'sheets',
    title,
    cells: shown.cells,
    styles: shown.styles,
    extras: shown.extras,
    worksheets,
    activeWorksheetId: shown.id,
    formulaDefinitions: libraryOf(namedRanges),
    warnings
  };
}
const LINK_LOOK = { underline: true, color: '#0563C1' };

async function openOfficeFile(filePath, { password } = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const stat = await fs.stat(filePath);
  if (stat.size > 50 * 1024 * 1024) throw new Error('This file is over the 50 MB import limit.');
  let buffer = await fs.readFile(filePath);
  if (officePassword.isLocked(buffer)) buffer = officePassword.unlock(buffer, password);
  if (ext === '.docx') {
    const mammoth = require('mammoth');
    const result = await mammoth.convertToHtml({ buffer });
    assertDocumentTextLimit(Buffer.byteLength(result.value, 'utf8'));
    return { kind: 'pages', title: path.basename(filePath, ext), html: result.value, warnings: result.messages.map(m => m.message) };
  }
  if (ext === '.xlsx' || ext === '.xlsm') {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const taken = await sheetExcel.takeLinks(buffer);
    buffer = taken.buffer;
    await workbook.xlsx.load(buffer);
    const drawings = await sheetExcel.readDrawings(buffer, name => {
      const sheet = workbook.getWorksheet(name);
      const textAt = (row, col) => {
        const cell = sheet.getCell(row + 1, col + 1);
        return cell.isMerged ? '' : (cell.value?.result?.error ?? cell.text);
      };
      return sheet ? sheetExcel.columnWidths(Math.min(sheet.rowCount, MAX_SHEET_CELLS), Math.min(sheet.columnCount, 702), textAt) : [];
    });
    if (workbook.worksheets.length > MAX_WORKSHEETS) throw new Error('The imported workbook exceeds the 256-worksheet limit.');
    const usedNames = new Set();
    const worksheets = [];
    let workbookCellCount = 0;
    workbook.worksheets.forEach((sheet, index) => {
      assertSheetDimensions(sheet.rowCount, sheet.columnCount);
      const name = assertWorksheetName(sheet.name || `Sheet${index + 1}`, usedNames);
      const rows = [];
      const styles = {};
      const cellRuns = {};
      sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        rows[rowNumber - 1] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          rows[rowNumber - 1][colNumber - 1] = readExcelCellValue(cell);
          const style = readExcelCellStyle(cell);
          if (style) styles[`${columnLabel(colNumber)}${rowNumber}`] = style;
          // Words in the cell that look different from the rest of it.
          const runs = !cell.formula && !(cell.isMerged && cell.master !== cell) && sheetRichText.fromExcel(cell.value?.richText, cell.font);
          if (runs) cellRuns[`${columnLabel(colNumber)}${rowNumber}`] = runs;
        });
      });
      // A formula that fills other cells needs them free.
      sheet.eachRow(row =>
        row.eachCell(cell => {
          const block = cell.value?.shareType === 'array' && parseExcelRangeAddress(cell.value.ref);
          if (!block) return;
          for (let r = block.top; r <= block.bottom; r += 1) {
            for (let c = block.left; c <= block.right; c += 1) if ((r !== cell.row - 1 || c !== cell.col - 1) && rows[r]?.[c] !== undefined) rows[r][c] = '';
          }
        })
      );
      assertSheetCellLimit(rows);
      workbookCellCount += rows.reduce((count, row) => count + row.length, 0);
      if (workbookCellCount > MAX_SHEET_CELLS) throw new Error('The imported spreadsheet exceeds the 250,000-cell limit.');
      const importedWorksheet = {
        id: `sheet-${index + 1}`,
        name,
        cells: rows,
        styles,
        autoFilter: hasExcelAutoFilterRange(sheet.autoFilter) ? { enabled: true, filters: {} } : { enabled: false, filters: {} },
        tables: []
      };
      if (sheet.state === 'hidden' || sheet.state === 'veryHidden') importedWorksheet.hidden = true;
      const tabColour = sheet.properties?.tabColor?.argb;
      if (/^[0-9A-F]{8}$/i.test(tabColour)) importedWorksheet.tabColour = `#${tabColour.slice(2).toUpperCase()}`;
      const extras = sheetExcel.readExtras(
        sheet,
        drawings.get(sheet.name)?.charts,
        drawings.get(sheet.name)?.pictures,
        drawings.get(sheet.name)?.breaks,
        drawings.get(sheet.name)?.heights,
        drawings.get(sheet.name)?.area
      );
      const shapes = drawings.get(sheet.name)?.shapes || [];
      const links = taken.links.get(sheet.name);
      for (const address of Object.keys(links || {})) {
        if (styles[address]?.color !== LINK_LOOK.color) continue;
        const { color, underline, ...rest } = styles[address];
        if (Object.keys(rest).length) styles[address] = rest;
        else delete styles[address];
      }
      if (extras || links || shapes.length) importedWorksheet.extras = { ...extras, ...(links ? { links } : {}), ...(shapes.length ? { shapes } : {}) };
      if (Object.keys(cellRuns).length) importedWorksheet.extras = { ...importedWorksheet.extras, runs: cellRuns };
      for (const excelTable of sheet.getTables()) {
        const model = excelTable.model;
        const range = parseExcelRangeAddress(model.tableRef || model.autoFilterRef);
        const columns = Array.isArray(model.columns) ? model.columns.map(column => column.name) : [];
        if (
          !range ||
          model.headerRow === false ||
          model.totalsRow === true ||
          typeof model.name !== 'string' ||
          !columns.length ||
          range.bottom >= rows.length ||
          range.right - range.left + 1 !== columns.length
        ) {
          continue;
        }
        const importedTable = {
          id: `table-${workbookCellCount}-${importedWorksheet.tables.length + 1}`,
          name: model.name,
          range,
          columns,
          headerRow: true,
          totalsRow: false,
          style: 'brightdesk-green'
        };
        importedWorksheet.tables.push(importedTable);
        importedWorksheet.styles = applyTableStyles(importedWorksheet.styles, importedTable);
      }
      worksheets.push(importedWorksheet);
    });
    if (!worksheets.length) return { kind: 'sheets', title: path.basename(filePath, ext), cells: [[]] };
    const requestedActiveTab = Number(workbook.views?.[0]?.activeTab);
    const activeIndex = Number.isInteger(requestedActiveTab) && requestedActiveTab >= 0 && requestedActiveTab < worksheets.length ? requestedActiveTab : 0;
    const activeWorksheet = worksheets[activeIndex];
    return {
      kind: 'sheets',
      title: path.basename(filePath, ext),
      cells: activeWorksheet.cells,
      styles: activeWorksheet.styles,
      autoFilter: activeWorksheet.autoFilter,
      tables: activeWorksheet.tables,
      extras: activeWorksheet.extras,
      worksheets,
      activeWorksheetId: activeWorksheet.id,
      ...(drawings.theme ? { theme: drawings.theme } : {}),
      formulaDefinitions: libraryOf(
        (workbook.definedNames?.model || [])
          .filter(({ name, ranges }) => !name.startsWith('_') && ranges?.length === 1)
          .map(({ name, ranges }) => ({ name, reference: ranges[0] }))
      ),
      ...(drawings.left
        ? {
            warnings: [
              `${drawings.left} picture${drawings.left === 1 ? ' was' : 's were'} left out, because ${drawings.left === 1 ? 'it is' : 'they are'} too large or not a PNG, JPEG, GIF or WebP picture.`
            ]
          }
        : {})
    };
  }
  if (ext === '.ods' || ext === '.xlsb') return openOtherWorkbook(ext, filePath, buffer);
  if (ext === '.csv' || ext === '.tsv') {
    const text = decodeUtf8(buffer, 'This imported file is not valid UTF-8 text.').replace(/^\uFEFF/, '');
    const rows = ext === '.tsv' ? parseTsv(text) : parseCsv(text);
    assertSheetCellLimit(rows);
    return { kind: 'sheets', title: path.basename(filePath, ext), cells: rows };
  }
  if (ext === '.slk') {
    const imported = parseSylk(buffer);
    assertSheetCellLimit(imported.cells);
    return {
      kind: 'sheets',
      title: path.basename(filePath, ext),
      cells: imported.cells,
      styles: imported.styles,
      warnings: imported.warnings
    };
  }
  if (ext === '.pptx') {
    const JSZip = require('jszip');
    const { XMLParser } = require('fast-xml-parser');
    const zip = await JSZip.loadAsync(buffer);
    const slideEntries = Object.values(zip.files).filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry.name));
    const totalSlideBytes = slideEntries.reduce((total, entry) => total + (entry._data?.uncompressedSize || 0), 0);
    if (totalSlideBytes > 50 * 1024 * 1024) throw new Error('The presentation contains too much uncompressed slide XML to import safely.');
    const names = Object.keys(zip.files)
      .filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/slide(\d+)/)[1]) - Number(b.match(/slide(\d+)/)[1]));
    assertPresentationSlideLimit(names.length);
    const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: false });
    const slides = [];
    for (const name of names) {
      const xml = await zip.files[name].async('string');
      const texts = collectXmlText(parser.parse(xml)).filter(Boolean);
      slides.push({ title: texts[0] || `Slide ${slides.length + 1}`, body: texts.slice(1).join('\n') });
    }
    return { kind: 'slides', title: path.basename(filePath, ext), slides: slides.length ? slides : [{ title: 'Imported presentation', body: '' }] };
  }
  if (ext === '.txt' || ext === '.md' || ext === '.html') {
    assertDocumentTextLimit(buffer.byteLength);
    const text = decodeUtf8(buffer, 'This imported file is not valid UTF-8 text.');
    return { kind: ext === '.txt' ? 'notes' : 'pages', title: path.basename(filePath, ext), text, html: ext === '.html' ? text : undefined };
  }
  if (ext === '.bdesk') {
    const jsonText = decodeUtf8(buffer, 'This Brightdesk project file is not valid UTF-8 JSON.');
    let project;
    try {
      project = JSON.parse(jsonText);
    } catch {
      throw new Error('This Brightdesk project file is not valid JSON.');
    }
    return validateProject(project);
  }
  throw new Error(`Brightdesk cannot open ${ext || 'this file type'} yet. Supported: DOCX, XLSX, XLSB, ODS, CSV, TSV, SYLK, PPTX, TXT, MD, HTML and BDESK.`);
}
function htmlToBlocks(html) {
  const stripped = String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n');
  const noTags = stripped
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
  return noTags
    .split(/\n+/)
    .map(text => text.trim())
    .filter(Boolean);
}
// Reads the finished value of a cell, for the numbers stored inside a chart.
function valueReader(worksheets, index, formulaDefinitions) {
  const { id, cells } = worksheets[index];
  const calculator = createCalculator(cells, { worksheets, activeWorksheetId: id, formulaDefinitions });
  return (row, col) => {
    const value = calculateCell(cells, row, col, new Set(), { calculator });
    return typeof value === 'string' && /[$£€%,]/.test(value) ? (textToNumber(value) ?? value) : value;
  };
}

function toExcelCellValue(value) {
  if (value === '' || value == null) return null;
  if (typeof value !== 'string') return value;
  if (value.startsWith('=')) return { formula: value.slice(1) };

  const trimmed = value.trim();
  if (!trimmed) return value;

  // Keep identifiers and high-precision numbers as text rather than silently
  // stripping leading zeroes or rounding them to Excel's 15-digit precision.
  if (/^[+-]?0\d/.test(trimmed)) return value;
  const mantissa = trimmed.split(/[eE]/, 1)[0].replace(/^[+-]/, '');
  const significantDigits = mantissa.replace('.', '').replace(/^0+/, '').length;
  if (significantDigits > 15) return value;

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return value;
  const numeric = Number(value);
  if (numeric === 0 && significantDigits > 0) return value;
  return Number.isFinite(numeric) ? numeric : value;
}

// OF-005: a save writes a new file beside the old one, flushes it to the disk and only then gives
// it the old file's name, so a save that stops part way leaves the last saved file whole.
async function writeFileSafely(filePath, contents, io = fs) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('A file can only be saved to a full path.');
  const data = typeof contents === 'string' ? Buffer.from(contents, 'utf8') : contents;
  if (!Buffer.isBuffer(data) && !(data instanceof Uint8Array)) throw new Error('Only text or bytes can be saved.');
  const partial = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.part`);
  let handle;
  try {
    handle = await io.open(partial, 'wx', 0o666);
    let offset = 0;
    while (offset < data.length) {
      const { bytesWritten } = await handle.write(data, offset, data.length - offset, null);
      if (!bytesWritten) throw new Error('The file could not be written completely.');
      offset += bytesWritten;
    }
    await handle.sync();
    await handle.close();
    handle = null;
    await io.rename(partial, filePath);
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    await io.rm(partial, { force: true }).catch(() => {});
    throw error;
  }
  // Make the new name itself last. Not every system can open a folder for this, and the file is
  // already complete, so a failure here is not a failed save.
  let folder;
  try {
    folder = await io.open(path.dirname(filePath), 'r');
    await folder.sync();
  } catch {
    // Windows cannot flush a folder; the rename is already done.
  } finally {
    if (folder) await folder.close().catch(() => {});
  }
}

async function exportOfficeFile(payload, filePath, { password } = {}) {
  const kind = payload.kind;
  const ext = path.extname(filePath).toLowerCase();
  if (password && !['.xlsx', '.bdesk'].includes(ext)) throw new Error('Only an Excel workbook or a Brightdesk file can have a password.');
  const finish = data => (password ? officePassword.lock(Buffer.from(data), password) : data);
  if (ext === '.bdesk') {
    const project = validateProject(payload.project);
    await writeFileSafely(filePath, finish(JSON.stringify(project, null, 2)));
    return;
  }
  if (kind === 'pages' && ext === '.docx') {
    const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require('docx');
    const blocks = payload.blocks?.length ? payload.blocks : htmlToBlocks(payload.html).map(text => ({ text, type: 'paragraph' }));
    const children = blocks.map(
      block =>
        new Paragraph({
          heading: block.type === 'h1' ? HeadingLevel.HEADING_1 : block.type === 'h2' ? HeadingLevel.HEADING_2 : undefined,
          bullet: block.type === 'li' ? { indent: 360 } : undefined,
          children: [new TextRun({ text: block.text || '', bold: !!block.bold, italics: !!block.italic, underline: block.underline ? {} : undefined })]
        })
    );
    const doc = new Document({ sections: [{ children }] });
    await writeFileSafely(filePath, await Packer.toBuffer(doc));
    return;
  }
  if (kind === 'sheets' && (ext === '.xlsx' || ext === '.xlsm')) {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sourceSheets =
      Array.isArray(payload.worksheets) && payload.worksheets.length ? payload.worksheets : [{ name: payload.title || 'Sheet1', cells: payload.rows || [] }];
    if (sourceSheets.length > MAX_WORKSHEETS) throw new Error('The workbook exceeds the 256-worksheet limit.');
    const usedNames = new Set();
    let workbookCellCount = 0;
    let activeTab = 0;
    const workbookTableNames = new Set();
    const workbookTableIds = new Set();
    if (payload.activeWorksheetId) {
      const foundIndex = sourceSheets.findIndex(source => source?.id === payload.activeWorksheetId);
      if (foundIndex >= 0) activeTab = foundIndex;
    }
    const calculated = sourceSheets.map((source, index) => ({
      ...source,
      id: source?.id || `sheet-${index + 1}`,
      name: source?.name || payload.title || 'Sheet1',
      cells: source?.cells || (index === 0 ? payload.rows || [] : [])
    }));
    const formulaAt = sheetExcel.prepareFormulas(calculated, payload.formulaDefinitions);
    const chartSheets = [];
    for (const [index, source] of sourceSheets.entries()) {
      const name = assertWorksheetName(source?.name || (index === 0 ? payload.title || 'Sheet1' : `Sheet${index + 1}`), usedNames);
      const rows = source?.cells || (index === 0 ? payload.rows || [] : []);
      assertSheetCellLimit(rows);
      workbookCellCount += rows.reduce((count, row) => count + row.length, 0);
      if (workbookCellCount > MAX_SHEET_CELLS) throw new Error('The workbook exceeds the 250,000-cell limit.');
      const sheet = workbook.addWorksheet(name, {
        state: source?.hidden === true ? 'hidden' : 'visible',
        properties: source?.tabColour ? { tabColor: { argb: `FF${source.tabColour.slice(1)}` } } : {}
      });
      const sheetRuns = (source.extras ?? (index === activeTab ? payload.extras : undefined))?.runs;
      rows.forEach((row, r) =>
        row.forEach((value, c) => {
          const cell = sheet.getCell(r + 1, c + 1);
          const address = `${columnLabel(c + 1)}${r + 1}`;
          const given = source.styles?.[address] || (index === activeTab ? payload.styles?.[address] : null);
          // Excel does not show by itself that a cell has a link.
          const style = source.extras?.links?.[address] && !given?.color ? { ...given, ...LINK_LOOK } : given;
          if (typeof value === 'string' && value.trimStart().startsWith('=')) {
            const { value: formula, block, isDate } = formulaAt(calculated[index], r, c);
            cell.value = block ? { ...formula, shareType: 'array', ref: `${cell.address}:${columnLabel(c + block.width)}${r + block.height}` } : formula;
            if (block) {
              for (let down = 0; down < block.height; down += 1) {
                for (let across = 0; across < block.width; across += 1)
                  if (down || across) sheet.getCell(r + 1 + down, c + 1 + across).value = block.rows[down][across] ?? null;
              }
            }
            applyExcelCellStyle(cell, style);
            if (isDate && (!style?.numberFormat || style.numberFormat === 'general')) cell.numFmt = 'dd/mm/yyyy';
            return;
          }
          if (value !== '' && value != null) cell.value = toExcelCellValue(value);
          const runs = sheetRichText.fit(sheetRuns?.[address], String(value ?? ''));
          if (runs) cell.value = { richText: sheetRichText.toExcel(runs, style) };
          applyExcelCellStyle(cell, style);
        })
      );
      const worksheetTables = assertTableCollection(source.tables ?? (index === activeTab ? payload.tables : undefined), rows, {
        names: workbookTableNames,
        ids: workbookTableIds
      });
      let exportedTableCount = 0;
      for (const table of worksheetTables) {
        if (table.headerRow === false || table.totalsRow === true) continue;
        const tableRows = [];
        for (let row = table.range.top + 1; row <= table.range.bottom; row += 1) {
          tableRows.push(rows[row].slice(table.range.left, table.range.right + 1).map(toExcelCellValue));
        }
        sheet.addTable({
          name: table.name,
          ref: `${columnLabel(table.range.left + 1)}${table.range.top + 1}`,
          headerRow: true,
          totalsRow: false,
          style: { theme: 'TableStyleMedium4', showRowStripes: true },
          columns: table.columns.map(name => ({ name, filterButton: true })),
          rows: tableRows
        });
        exportedTableCount += 1;
      }

      const filterState = assertAutoFilterState(source.autoFilter ?? (index === activeTab ? payload.autoFilter : undefined));
      const filterColumnCount = rows.reduce((maximum, row) => Math.max(maximum, row.length), 0);
      if (filterState.enabled && rows.length > 0 && filterColumnCount > 0 && exportedTableCount === 0) {
        sheet.autoFilter = `A1:${columnLabel(filterColumnCount)}${rows.length}`;
      }
      const extras = checkSheetExtras(source.extras ?? (index === activeTab ? payload.extras : undefined));
      const valueAt = valueReader(calculated, index, payload.formulaDefinitions);
      const cells = calculated[index].cells;
      const widths = sheetExcel.columnWidths(
        cells.length,
        cells.reduce((most, row) => Math.max(most, row.length), 0),
        (row, col) => (mergeAt(extras?.merges, row, col) ? '' : String(valueAt(row, col) ?? ''))
      );
      widths.forEach((width, col) => {
        sheet.getColumn(col + 1).width = sheetExcel.toExcelWidth(width);
      });
      await sheetExcel.writeExtras(sheet, extras);
      const { colours } = sheetThemes.of(payload.theme);
      chartSheets.push({
        name,
        charts: (extras?.charts || []).map(chart => ({ ...chart, colours })),
        pictures: extras?.pictures || [],
        shapes: extras?.shapes || [],
        valueAt,
        widths
      });
    }
    for (const { name, reference } of payload.formulaDefinitions?.namedRanges || []) {
      const place = sheetNames.read(reference);
      if (place && sourceSheets.some(source => source?.name?.toLocaleLowerCase() === place.sheet.toLocaleLowerCase()))
        workbook.definedNames.add(sheetNames.write(place.sheet, place.range), name);
    }
    workbook.views = [{ activeTab, firstSheet: 0, visibility: 'visible' }];
    const written = await sheetExcel.mendPrintNames(
      await workbook.xlsx.writeBuffer(),
      workbook.worksheets.map(sheet => sheet.name)
    );
    const finished = await sheetExcel.addCharts(written, chartSheets);
    const broken = await sheetExcel.addColumnBreaks(
      finished,
      calculated.map(({ extras }) => extras?.breaks?.columns || [])
    );
    const linked = await sheetExcel.addLinks(
      broken,
      calculated.map(({ extras }) => extras?.links || {})
    );
    await writeFileSafely(filePath, finish(await sheetExcel.addTheme(linked, payload.theme)));
    return;
  }
  if (kind === 'sheets' && ext === '.csv') {
    const csv = (payload.rows || []).map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    await writeFileSafely(filePath, '\uFEFF' + csv);
    return;
  }
  if (kind === 'slides' && ext === '.pptx') {
    const PptxGenJS = require('pptxgenjs');
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'Brightdesk';
    pptx.subject = 'Brightdesk presentation';
    for (const data of payload.slides || []) {
      const slide = pptx.addSlide();
      slide.background = { color: 'F6F5FF' };
      slide.addText(data.title || '', { x: 0.8, y: 1.1, w: 11, h: 1.2, fontFace: 'Aptos Display', fontSize: 30, bold: true, color: '38356F' });
      slide.addText(data.body || '', { x: 0.85, y: 2.65, w: 10.8, h: 3.7, fontFace: 'Aptos', fontSize: 20, color: '55566B', breakLine: false, valign: 'top' });
    }
    await writeFileSafely(filePath, await pptx.write({ outputType: 'nodebuffer' }));
    return;
  }
  if (kind === 'pages' && ext === '.html') {
    await writeFileSafely(filePath, payload.html || '');
    return;
  }
  if (kind === 'notes' && (ext === '.md' || ext === '.txt')) {
    await writeFileSafely(filePath, payload.text || '');
    return;
  }
  throw new Error(`This export format is not available for ${kind}.`);
}
module.exports = {
  cleanFileName, parseCsv, parseTsv, ensureExtension, openOfficeFile, exportOfficeFile,
  validateProject, assertSheetDimensions, writeFileSafely,
  parseCsvJavaScriptForBenchmark: text => parseDelimitedJavaScript(text, ','),
};
