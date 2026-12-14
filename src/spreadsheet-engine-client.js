(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrightdeskSpreadsheetEngineClient = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const API_VERSION = 1;
  const MAX_WORKSHEETS = 256;
  const MAX_WORKBOOK_CELLS = 250000;
  const MAX_REQUEST_BYTES = 50 * 1024 * 1024;
  const MAX_CELL_TEXT_UNITS = 32767;
  // Keep the first local GridCraft pilot deliberately small until Engine-level
  // cooperative cancellation and performance budgets are independently verified.
  const MAX_FORMULA_CELLS = 512;
  const MAX_FORMULA_TEXT_UNITS = 65536;
  const MAX_FORMULA_RANGE_CELLS = 250000;
  const MAX_FORMULA_REFERENCE_CELLS = 1000000;
  const MAX_ROWS = 1048576;
  const MAX_COLUMNS = 16384;
  const DYNAMIC_ARRAY_FUNCTION = /=(?:SEQUENCE|FILTER|UNIQUE|SORT|SORTBY|RANDARRAY|TRANSPOSE|TOCOL|TOROW|TAKE|DROP|CHOOSECOLS|CHOOSEROWS|HSTACK|VSTACK|WRAPROWS|WRAPCOLS)\s*\(/i;

  const PILOT_FUNCTIONS = new Set(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA']);
  const PILOT_RANGE_REFERENCE = /(?:(?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?\$?([A-Z]{1,3})\$?([1-9]\d*):\$?([A-Z]{1,3})\$?([1-9]\d*)/gi;
  const PILOT_CELL_REFERENCE = /(?:(?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?\$?([A-Z]{1,3})\$?([1-9]\d*)/gi;
  const PILOT_FUNCTION_CALL = /([A-Za-z_][A-Za-z0-9_.]*)\s*\(/g;

  function columnNumber(label) {
    let value = 0;
    for (const character of label.toUpperCase()) value = value * 26 + character.charCodeAt(0) - 64;
    return value;
  }

  function maskQuotedTextLiterals(formula) {
    let masked = '';
    let inText = false;
    for (let index = 0; index < formula.length; index += 1) {
      const character = formula[index];
      if (!inText && character === '"') {
        inText = true;
        masked += ' ';
      } else if (inText && character === '"') {
        masked += ' ';
        if (formula[index + 1] === '"') {
          masked += ' ';
          index += 1;
        } else {
          inText = false;
        }
      } else {
        masked += inText ? ' ' : character;
      }
    }
    return inText ? null : masked;
  }

  function nativeFormulaReferenceCost(formula) {
    if (typeof formula !== 'string' || !formula.startsWith('=')) return null;
    const maskedFormula = maskQuotedTextLiterals(formula);
    if (maskedFormula === null) return null;
    // The first native pilot intentionally supports only the arithmetic and
    // aggregate syntax already present in Brightdesk Sheets. Quoted text is
    // treated as a literal, never as a worksheet or cell reference.
    if (!/^=[A-Za-z0-9_.$!'():,+\-*/\s]+$/.test(maskedFormula)) return null;
    if (/\$?[A-Z]{1,3}\s*:\s*\$?[A-Z]{1,3}(?:[),]|$)/i.test(maskedFormula)) return null;
    if (/\$?[1-9]\d*\s*:\s*\$?[1-9]\d*(?:[),]|$)/.test(maskedFormula)) return null;

    for (const match of maskedFormula.matchAll(PILOT_FUNCTION_CALL)) {
      if (!PILOT_FUNCTIONS.has(match[1].toUpperCase())) return null;
    }

    let referenceCells = 0;
    const ranges = [];
    for (const match of maskedFormula.matchAll(PILOT_RANGE_REFERENCE)) {
      const firstColumn = columnNumber(match[1]);
      const firstRow = Number(match[2]);
      const lastColumn = columnNumber(match[3]);
      const lastRow = Number(match[4]);
      if (firstColumn < 1 || lastColumn < 1 || firstColumn > MAX_COLUMNS || lastColumn > MAX_COLUMNS ||
          firstRow < 1 || lastRow < 1 || firstRow > MAX_ROWS || lastRow > MAX_ROWS) return null;
      const cells = (Math.abs(lastRow - firstRow) + 1) * (Math.abs(lastColumn - firstColumn) + 1);
      if (cells > MAX_FORMULA_RANGE_CELLS) return null;
      referenceCells += cells;
      ranges.push([match.index, match.index + match[0].length]);
    }

    // Count standalone cell references separately without counting the two
    // endpoints of a range a second time.
    let remaining = '';
    let offset = 0;
    for (const [start, end] of ranges) {
      remaining += maskedFormula.slice(offset, start) + ' '.repeat(end - start);
      offset = end;
    }
    remaining += maskedFormula.slice(offset);
    for (const match of remaining.matchAll(PILOT_CELL_REFERENCE)) {
      const column = columnNumber(match[1]);
      const row = Number(match[2]);
      if (column < 1 || column > MAX_COLUMNS || row < 1 || row > MAX_ROWS) return null;
      referenceCells += 1;
    }
    return referenceCells;
  }

  function hasCustomFormulaDefinitions(value) {
    if (!value || typeof value !== 'object') return false;
    return (Array.isArray(value.namedRanges) && value.namedRanges.length > 0) ||
      (Array.isArray(value.modules) && value.modules.length > 0);
  }

  const ISO_DATE_TIME_VALUE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

  function hasDateTimeCellFormat(styles) {
    if (!styles || typeof styles !== 'object' || Array.isArray(styles)) return false;
    return Object.values(styles).some(style =>
      style && typeof style === 'object' && style.numberFormat === 'datetime'
    );
  }

  function createCalculationRequest(document) {
    if (!document || typeof document !== 'object') return null;
    if (hasCustomFormulaDefinitions(document.formulaDefinitions)) return null;
    if (hasDateTimeCellFormat(document.styles)) return null;

    const worksheets = Array.isArray(document.worksheets) && document.worksheets.length
      ? document.worksheets
      : [{ name: 'Sheet1', cells: document.cells || [] }];
    if (!worksheets.length || worksheets.length > MAX_WORKSHEETS) return null;

    const requestWorksheets = [];
    let inputCellCount = 0;
    let formulaCount = 0;
    let formulaTextUnits = 0;
    let formulaReferenceCells = 0;
    for (const worksheet of worksheets) {
      if (hasDateTimeCellFormat(worksheet?.styles)) return null;
      if (!worksheet || typeof worksheet.name !== 'string' || !worksheet.name.trim() ||
          [...worksheet.name].length > 31 || /[:\\/?*\[\]]/.test(worksheet.name) ||
          worksheet.name.startsWith("'") || worksheet.name.endsWith("'")) return null;
      if (!Array.isArray(worksheet.cells)) return null;
      const cells = [];
      for (let row = 0; row < worksheet.cells.length; row += 1) {
        const values = worksheet.cells[row];
        if (!Array.isArray(values)) return null;
        if (row >= MAX_ROWS && values.some(value => value !== '' && value !== null && value !== undefined)) return null;
        for (let column = 0; column < values.length; column += 1) {
          const raw = values[column];
          if (raw === '' || raw === null || raw === undefined) continue;
          // Date-time cells are stored as UTC ISO text. GridCraft's current pilot
          // does not yet share Brightdesk's date-time serial/display contract.
          if (typeof raw === 'string' && ISO_DATE_TIME_VALUE.test(raw)) return null;
          if (row >= MAX_ROWS || column >= MAX_COLUMNS) return null;
          const input = String(raw);
          if (input.length > MAX_CELL_TEXT_UNITS || DYNAMIC_ARRAY_FUNCTION.test(input)) return null;
          if (input.startsWith('=')) {
            formulaCount += 1;
            formulaTextUnits += input.length;
            const referenceCost = nativeFormulaReferenceCost(input);
            if (referenceCost === null) return null;
            formulaReferenceCells += referenceCost;
            if (formulaCount > MAX_FORMULA_CELLS || formulaTextUnits > MAX_FORMULA_TEXT_UNITS ||
                formulaReferenceCells > MAX_FORMULA_REFERENCE_CELLS) return null;
          }
          inputCellCount += 1;
          if (inputCellCount > MAX_WORKBOOK_CELLS) return null;
          cells.push({ row, column, input });
        }
      }
      requestWorksheets.push({ name: worksheet.name, cells });
    }

    const request = {
      api_version: API_VERSION,
      date_system: document.dateSystem === 'excel_1904' ? 'excel_1904' : 'excel_1900',
      worksheets: requestWorksheets
    };
    const json = JSON.stringify(request);
    if (new TextEncoder().encode(json).byteLength > MAX_REQUEST_BYTES) return null;
    return { request, json };
  }

  function primitiveValue(value) {
    if (!value || typeof value !== 'object') return { supported: false };
    switch (value.type) {
      case 'empty': return { supported: true, value: '' };
      case 'number':
        return Number.isFinite(value.value) ? { supported: true, value: value.value } : { supported: false };
      case 'text':
      case 'error':
        return typeof value.value === 'string' ? { supported: true, value: value.value } : { supported: false };
      case 'boolean':
        return typeof value.value === 'boolean' ? { supported: true, value: value.value } : { supported: false };
      // The current Sheets grid does not yet render spill ranges. Keep its proven
      // JavaScript calculation path until that UI support is implemented.
      case 'array':
      default:
        return { supported: false };
    }
  }

  function decodeCalculationResult(value) {
    let result = value;
    if (typeof result === 'string') {
      try { result = JSON.parse(result); } catch { return null; }
    }
    if (!result || result.api_version !== API_VERSION || !Array.isArray(result.worksheets)) return null;

    const sheets = new Map();
    for (const worksheet of result.worksheets) {
      if (!worksheet || typeof worksheet.name !== 'string' || !Array.isArray(worksheet.cells) ||
          sheets.has(worksheet.name)) return null;
      const cells = new Map();
      for (const cell of worksheet.cells) {
        if (!cell || !Number.isInteger(cell.row) || !Number.isInteger(cell.column) ||
            cell.row < 0 || cell.row >= MAX_ROWS || cell.column < 0 || cell.column >= MAX_COLUMNS) return null;
        const converted = primitiveValue(cell.value);
        if (!converted.supported) return null;
        const key = cell.row + ':' + cell.column;
        if (cells.has(key)) return null;
        cells.set(key, converted.value);
      }
      sheets.set(worksheet.name, cells);
    }
    return { apiVersion: API_VERSION, worksheets: sheets };
  }

  function getCellValue(calculation, worksheetName, row, column) {
    const cells = calculation?.worksheets?.get(worksheetName);
    const key = row + ':' + column;
    return cells && cells.has(key) ? cells.get(key) : undefined;
  }

  // A native result is eligible for display only when the current Brightdesk
  // calculator independently produces exactly the same value for every input
  // cell. This intentionally favours a safe fallback over native-only results.
  function matchesJavaScriptCalculation(document, calculation, calculateCell) {
    if (!document || typeof document !== 'object' || typeof calculateCell !== 'function' ||
        !(calculation?.worksheets instanceof Map)) return false;

    const hasWorksheetCollection = Array.isArray(document.worksheets) && document.worksheets.length > 0;
    const sourceWorksheets = hasWorksheetCollection
      ? document.worksheets
      : [{ id: document.activeWorksheetId || 'brightdesk-active-sheet', name: 'Sheet1', cells: document.cells || [] }];
    const formulaWorksheets = hasWorksheetCollection ? document.worksheets : [];
    if (calculation.worksheets.size !== sourceWorksheets.length) return false;

    const seenNames = new Set();
    for (const worksheet of sourceWorksheets) {
      if (!worksheet || typeof worksheet.name !== 'string' || !Array.isArray(worksheet.cells) ||
          seenNames.has(worksheet.name)) return false;
      seenNames.add(worksheet.name);

      const nativeCells = calculation.worksheets.get(worksheet.name);
      if (!(nativeCells instanceof Map)) return false;
      let expectedCellCount = 0;

      for (let row = 0; row < worksheet.cells.length; row += 1) {
        const values = worksheet.cells[row];
        if (!Array.isArray(values)) return false;
        for (let column = 0; column < values.length; column += 1) {
          const raw = values[column];
          if (raw === '' || raw === null || raw === undefined) continue;

          const key = row + ':' + column;
          expectedCellCount += 1;
          if (!nativeCells.has(key)) return false;

          let javascriptValue;
          try {
            javascriptValue = calculateCell(worksheet.cells, row, column, new Set(), {
              worksheets: formulaWorksheets,
              activeWorksheetId: worksheet.id || document.activeWorksheetId,
              formulaDefinitions: document.formulaDefinitions
            });
          } catch {
            return false;
          }
          if (!Object.is(nativeCells.get(key), javascriptValue)) return false;
        }
      }

      // Extra native cells can represent spill output or unsupported behaviour
      // that the current Brightdesk grid cannot safely display.
      if (nativeCells.size !== expectedCellCount) return false;
    }

    return true;
  }

  return {
    API_VERSION,
    MAX_WORKSHEETS,
    MAX_WORKBOOK_CELLS,
    MAX_REQUEST_BYTES,
    MAX_CELL_TEXT_UNITS,
    MAX_FORMULA_CELLS,
    MAX_FORMULA_TEXT_UNITS,
    MAX_FORMULA_RANGE_CELLS,
    MAX_FORMULA_REFERENCE_CELLS,
    createCalculationRequest,
    decodeCalculationResult,
    getCellValue,
    matchesJavaScriptCalculation
  };
});
