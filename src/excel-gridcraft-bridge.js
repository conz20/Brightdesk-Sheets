'use strict';

const MAX_XLSX_BYTES = 50 * 1024 * 1024;
const MAX_WORKSHEET_COUNT = 256;
const MAX_WORKBOOK_CELLS = 250_000;
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;

const XLSX_ERROR_CODES = new Set([
  '#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A',
  '#SPILL!', '#CALC!', '#GETTING_DATA'
]);

function excelCellInput(cell) {
  const value = cell?.value;
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    // The first pilot maps date-only cells through the workbook date system.
    // Do not silently discard an Excel time-of-day (fractional day) value.
    if (value.getUTCHours() !== 0 || value.getUTCMinutes() !== 0 ||
        value.getUTCSeconds() !== 0 || value.getUTCMilliseconds() !== 0) return null;
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'boolean') return String(value);

  if (typeof value === 'object' && !Array.isArray(value)) {
    if (typeof value.formula === 'string') {
      if (value.sharedFormula || value.shareType || value.ref) return null;
      return value.formula.startsWith('=') ? value.formula : '=' + value.formula;
    }
    if (Array.isArray(value.richText)) {
      return value.richText.map(part => String(part?.text ?? '')).join('');
    }
    if (typeof value.text === 'string' && typeof value.hyperlink === 'string') {
      return value.text;
    }
    if (typeof value.error === 'string' && XLSX_ERROR_CODES.has(value.error)) {
      return value.error;
    }
  }

  return null;
}

function formulaResultForExcel(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return typeof value === 'string' && XLSX_ERROR_CODES.has(value)
      ? { error: value }
      : value;
  }
  return null;
}

const UNSUPPORTED_XLSX_PART_MARKERS = [
  'xl/charts/',
  'xl/drawings/',
  'xl/pivotTables/',
  'xl/pivotCache/',
  'xl/slicers/',
  'xl/externalLinks/',
  'xl/embeddings/',
  'xl/activeX/',
  'xl/ctrlProps/',
  'xl/queryTables/',
  'xl/connections.xml',
  'xl/vbaProject.bin',
  'xl/threadedComments/',
  'xl/persons/',
  'xl/comments',
  'xl/metadata.xml',
  'xl/printerSettings/',
  'customXml/',
  'customUI/'
];

function hasUnsupportedXlsxPackageParts(buffer) {
  // ZIP central-directory entry names are stored as plain bytes. Checking the
  // original package before ExcelJS rewrites it lets the pilot fail closed when
  // it sees workbook parts that this first round-trip proof does not preserve.
  const packageDirectory = buffer.toString('latin1');
  return UNSUPPORTED_XLSX_PART_MARKERS.some(marker => packageDirectory.includes(marker));
}

function hasUnsupportedExcelJsFeatures(workbook) {
  if ((workbook.media || []).length > 0) return true;
  if ((workbook.definedNames?.model || []).length > 0) return true;

  for (const sheet of workbook.worksheets || []) {
    if (typeof sheet.getImages === 'function' && sheet.getImages().length > 0) return true;
    if (typeof sheet.getTables === 'function' && sheet.getTables().length > 0) return true;
    if ((sheet.conditionalFormattings || []).length > 0) return true;
    if (Object.keys(sheet.dataValidations?.model || {}).length > 0) return true;
    if (Object.keys(sheet._merges || {}).length > 0) return true;
  }

  return false;
}

function unavailable(reason) {
  return { available: false, verified: false, reason };
}

function createExcelGridCraftBridge({
  ExcelJS,
  engineHost,
  spreadsheetEngineClient,
  calculateCell,
  maxFileBytes = MAX_XLSX_BYTES
}) {
  if (!ExcelJS?.Workbook || typeof engineHost?.calculate !== 'function' ||
      typeof spreadsheetEngineClient?.createCalculationRequest !== 'function' ||
      typeof spreadsheetEngineClient?.decodeCalculationResult !== 'function' ||
      typeof spreadsheetEngineClient?.matchesJavaScriptCalculation !== 'function' ||
      typeof calculateCell !== 'function') {
    throw new TypeError('The Excel–GridCraft bridge requires ExcelJS, the local Engine host, the Brightdesk calculation client and calculator.');
  }

  async function recalculateXlsxBuffer(input) {
    let source;
    try {
      source = Buffer.isBuffer(input) ? Buffer.from(input) : Buffer.from(input || []);
    } catch {
      return unavailable('The Excel workbook input must be a byte buffer.');
    }
    if (source.length === 0) return unavailable('The Excel workbook is empty.');
    if (source.length > maxFileBytes) return unavailable('The Excel workbook exceeds the 50 MiB interchange limit.');

    try {
      if (hasUnsupportedXlsxPackageParts(source)) {
        return unavailable('The workbook contains charts, drawings, PivotTables, external links, macros or other package parts outside the safe XLSX interchange pilot.');
      }
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(source);
      if (hasUnsupportedExcelJsFeatures(workbook)) {
        return unavailable('The workbook contains defined names, images, tables, merged cells, data validation or conditional formatting outside the safe XLSX interchange pilot.');
      }
      if (workbook.worksheets.length === 0 || workbook.worksheets.length > MAX_WORKSHEET_COUNT) {
        return unavailable('The workbook must contain between 1 and 256 worksheets.');
      }

      const worksheets = [];
      let denseCellCount = 0;
      for (let index = 0; index < workbook.worksheets.length; index += 1) {
        const sheet = workbook.worksheets[index];
        const rowCount = sheet.rowCount;
        const columnCount = sheet.columnCount;
        if (rowCount > MAX_ROWS || columnCount > MAX_COLUMNS) {
          return unavailable('The workbook exceeds Excel worksheet dimensions.');
        }
        const area = rowCount * columnCount;
        if (area > MAX_WORKBOOK_CELLS - denseCellCount) {
          return unavailable('The workbook exceeds the 250,000-cell interchange limit.');
        }
        denseCellCount += area;

        const cells = Array.from({ length: rowCount }, () => Array(columnCount).fill(''));
        let unsupportedCell = false;
        sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
          row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
            const value = excelCellInput(cell);
            if (value === null) {
              unsupportedCell = true;
              return;
            }
            cells[rowNumber - 1][columnNumber - 1] = value;
          });
        });
        if (unsupportedCell) {
          return unavailable('The workbook contains a cell value or formula type outside the first interchange pilot.');
        }
        worksheets.push({
          id: 'excel-sheet-' + (index + 1),
          name: sheet.name,
          cells
        });
      }

      const document = {
        dateSystem: workbook.properties?.date1904 === true ? 'excel_1904' : 'excel_1900',
        worksheets
      };
      const calculationRequest = spreadsheetEngineClient.createCalculationRequest(document);
      if (!calculationRequest) {
        return unavailable('The workbook contains formulas or data outside the approved GridCraft calculation pilot.');
      }
      const formulaCount = calculationRequest.request.worksheets.reduce(
        (total, sheet) => total + sheet.cells.filter(cell => cell.input.startsWith('=')).length,
        0
      );
      if (formulaCount === 0) {
        return unavailable('The workbook has no supported formulas to exchange with GridCraft.');
      }

      const response = await engineHost.calculate(calculationRequest.json);
      if (!response?.available || typeof response.resultJson !== 'string') {
        return unavailable(response?.reason || 'The local GridCraft calculation engine is not available.');
      }
      const calculation = spreadsheetEngineClient.decodeCalculationResult(response.resultJson);
      if (!calculation || !spreadsheetEngineClient.matchesJavaScriptCalculation(
        document,
        calculation,
        calculateCell
      )) {
        return unavailable('GridCraft results did not exactly match Brightdesk calculations; the original Excel workbook was left unchanged.');
      }

      for (let index = 0; index < workbook.worksheets.length; index += 1) {
        const sheet = workbook.worksheets[index];
        const sourceSheet = worksheets[index];
        for (let row = 0; row < sourceSheet.cells.length; row += 1) {
          const values = sourceSheet.cells[row];
          for (let column = 0; column < values.length; column += 1) {
            const inputValue = values[column];
            if (typeof inputValue !== 'string' || !inputValue.startsWith('=')) continue;
            const cell = sheet.getCell(row + 1, column + 1);
            const original = cell.value;
            if (!original || typeof original !== 'object' || typeof original.formula !== 'string') {
              return unavailable('The workbook formula structure changed during interchange; no results were written.');
            }
            const resultValue = spreadsheetEngineClient.getCellValue(
              calculation,
              sourceSheet.name,
              row,
              column
            );
            if (resultValue === undefined) {
              return unavailable('GridCraft omitted a formula result; no results were written.');
            }
            cell.value = {
              formula: original.formula.replace(/^=/, ''),
              result: formulaResultForExcel(resultValue)
            };
          }
        }
      }

      const output = Buffer.from(await workbook.xlsx.writeBuffer());
      if (output.length === 0 || output.length > maxFileBytes) {
        return unavailable('The recalculated Excel workbook exceeded the interchange output limit.');
      }
      return {
        available: true,
        verified: true,
        buffer: output,
        resultJson: response.resultJson,
        worksheetCount: worksheets.length,
        formulaCount,
        inputBytes: source.length,
        outputBytes: output.length,
        dateSystem: document.dateSystem
      };
    } catch (error) {
      return unavailable(error?.message || 'The Excel–GridCraft interchange failed safely.');
    }
  }

  return { recalculateXlsxBuffer };
}

module.exports = {
  createExcelGridCraftBridge,
  MAX_XLSX_BYTES,
  MAX_WORKSHEET_COUNT,
  MAX_WORKBOOK_CELLS,
  excelCellInput,
  formulaResultForExcel
};
