'use strict';

const MAX_PRINT_CELLS = 250000;
const MAX_PRINT_COLUMNS = 16384;
const MAX_PRINT_ROWS = 1048576;
const MAX_CELL_TEXT_LENGTH = 32768;
const MAX_TOTAL_TEXT_LENGTH = 4 * 1024 * 1024;

const SAFE_FONT_FAMILIES = new Set([
  'Inter', 'Roboto', 'Open Sans', 'IBM Plex Sans', 'Playfair Display',
  'Archivo', 'Geist Mono', 'Carter One', 'Aptos', 'Aptos Display',
  'Aptos Mono', 'Aptos Narrow', 'Aptos Serif'
]);
const SAFE_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function columnLabel(index) {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

function normalizeCellStyle(style) {
  if (!style || typeof style !== 'object' || Array.isArray(style)) return {};
  return {
    bold: style.bold === true,
    italic: style.italic === true,
    underline: style.underline === true,
    fontFamily: SAFE_FONT_FAMILIES.has(style.fontFamily) ? style.fontFamily : '',
    fill: typeof style.fill === 'string' && SAFE_COLOR.test(style.fill) ? style.fill : '',
    color: typeof style.color === 'string' && SAFE_COLOR.test(style.color) ? style.color : ''
  };
}

function styleAttribute(style) {
  const safe = normalizeCellStyle(style);
  const rules = [];
  if (safe.bold) rules.push('font-weight:700');
  if (safe.italic) rules.push('font-style:italic');
  if (safe.underline) rules.push('text-decoration:underline');
  if (safe.fontFamily) rules.push(`font-family:&quot;${safe.fontFamily}&quot;,Inter,system-ui,sans-serif`);
  if (safe.fill) rules.push(`background-color:${safe.fill}`);
  if (safe.color) rules.push(`color:${safe.color}`);
  return rules.length ? ` style="${rules.join(';')}"` : '';
}

function assertText(value, label, maxLength) {
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string.`);
  if (value.length > maxLength) throw new RangeError(`${label} is too long for a print document.`);
  return value;
}

function createSheetPrintHtml(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('A worksheet print document object is required.');
  }
  const title = assertText(input.title, 'Document title', 4096);
  const subtitle = assertText(input.subtitle, 'Worksheet name', 1024);
  if (!Number.isInteger(input.columns) || input.columns < 1 || input.columns > MAX_PRINT_COLUMNS) {
    throw new RangeError(`Print columns must be a whole number from 1 to ${MAX_PRINT_COLUMNS}.`);
  }
  if (!Array.isArray(input.rows) || input.rows.length > MAX_PRINT_ROWS) {
    throw new TypeError('Print rows must be a valid worksheet row array.');
  }
  if (input.rows.length * input.columns > MAX_PRINT_CELLS) {
    throw new RangeError('The worksheet exceeds Brightdesk’s 250,000-cell print limit.');
  }

  let totalTextLength = title.length + subtitle.length;
  const rowMarkup = Array.from({ length: input.rows.length }, (_, rowIndex) => {
    const row = input.rows[rowIndex];
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || !Number.isInteger(row.number) || row.number < 1 || row.number > MAX_PRINT_ROWS) {
      throw new TypeError(`Print row ${rowIndex + 1} must have a valid worksheet row number.`);
    }
    if (!Array.isArray(row.cells) || row.cells.length !== input.columns) {
      throw new TypeError(`Print row ${row.number} must contain exactly ${input.columns} cells.`);
    }

    const cells = Array.from({ length: input.columns }, (_, columnIndex) => {
      const cell = row.cells[columnIndex];
      if (!cell || typeof cell !== 'object' || Array.isArray(cell)) {
        throw new TypeError(`Print cell ${columnLabel(columnIndex)}${row.number} must be an object.`);
      }
      const text = assertText(cell.text, `Print cell ${columnLabel(columnIndex)}${row.number}`, MAX_CELL_TEXT_LENGTH);
      totalTextLength += text.length;
      if (totalTextLength > MAX_TOTAL_TEXT_LENGTH) {
        throw new RangeError('The worksheet contains too much text to prepare safely for printing.');
      }
      return `<td${styleAttribute(cell.style)}>${escapeHtml(text)}</td>`;
    }).join('');

    return `<tr><th class="row-header" scope="row">${row.number}</th>${cells}</tr>`;
  }).join('');

  const headings = Array.from({ length: input.columns }, (_, index) =>
    `<th scope="col">${columnLabel(index)}</th>`
  ).join('');

  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none'">
<title>${escapeHtml(title)}</title>
<style>
html,body{display:block;width:auto;min-width:0;min-height:0;margin:0;padding:0;background:#fff;color:#202338;font-family:Inter,system-ui,sans-serif}
body{padding:0}
h1{margin:0 0 3mm;font-size:16pt;font-weight:700}
.subtitle{margin:0 0 5mm;font-size:9pt;color:#616678}
table{width:100%;min-width:0;border-collapse:collapse;table-layout:fixed;font-size:8.5pt;white-space:normal}
thead{display: table-header-group}
tr{break-inside:avoid;page-break-inside:avoid}
th,td{min-width:0;height:auto;padding:2mm 1.5mm;border:.25mm solid #c9ced7;vertical-align:top;overflow-wrap:anywhere;word-break:normal}
thead th,.row-header{background:#f0f2f5;color:#40465a;font-weight:650}
thead th:first-child,.row-header{width:9mm;text-align:center}
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="subtitle">${escapeHtml(subtitle)}</p>
<table>
<thead><tr><th scope="col"></th>${headings}</tr></thead>
<tbody>${rowMarkup}</tbody>
</table>
</body>
</html>`;
}

module.exports = {
  MAX_PRINT_CELLS,
  createSheetPrintHtml
};
