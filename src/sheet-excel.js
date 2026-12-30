// Carries charts, merged cells, colour rules, lists, comments and the rest to and from Excel files.
'use strict';

const JSZip = require('jszip');
const formulas = require('./formula.js');
const charts = require('./sheet-charts.js');
const moreCharts = require('./sheet-more-charts.js');
const iconSets = require('./sheet-icon-sets.js');
const pageMarks = require('./sheet-paper.js');
const model = require('./sheet-extras.js');
const shapeRules = require('./sheet-shapes.js');
const themes = require('./sheet-themes.js');
const outline = require('./sheet-groups.js');
const { toIndex, toLetters } = require('./sheet-references.js');

const address = (row, col) => toLetters(col) + (row + 1);
const nameRange = ({ top, left, bottom, right }) => `${address(top, left)}:${address(bottom, right)}`;
const fixed = ({ top, left, bottom, right }) =>
  `$${toLetters(left)}$${top + 1}` + (top === bottom && left === right ? '' : `:$${toLetters(right)}$${bottom + 1}`);
function readRange(text) {
  const found = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(String(text));
  if (!found) return null;
  const [, left, top, right = left, bottom = top] = found;
  return {
    top: Number(top) - 1,
    left: toIndex(left),
    bottom: Number(bottom) - 1,
    right: toIndex(right)
  };
}

/* ---------- formulas ---------- */
// Excel marks functions that came after the file format was made. Without the mark it shows #NAME?.
const NEWER = new Set(
  'ACOT ACOTH AGGREGATE ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR BYCOL BYROW CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST CHOOSECOLS CHOOSEROWS COMBINA CONCAT CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DROP ERF.PRECISE ERFC.PRECISE EXPAND EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FLOOR.MATH FLOOR.PRECISE FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HSTACK HYPGEOM.DIST IFNA IFS IMCOSH IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ISFORMULA ISOWEEKNUM LAMBDA LET LOGNORM.DIST LOGNORM.INV MAKEARRAY MAP MAXIFS MINIFS MODE.MULT MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ REDUCE RRI SCAN SEC SECH SEQUENCE SKEW.P SORTBY STDEV.P STDEV.S SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE VAR.P VAR.S VSTACK WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR Z.TEST'.split(
    ' '
  )
);
const SHEET_FUNCTIONS = new Set(['SORT', 'FILTER']);
const PIECES = /"(?:[^"]|"")*"|'(?:[^']|'')*'|[A-Za-z_\u00c0-\uffff][\w.\u00c0-\uffff]*|[^]/g;

function toExcelFormula(formula) {
  const pieces = formula.match(PIECES) || [];
  const next = at => pieces.slice(at + 1).find(piece => piece.trim());
  const isWord = piece => /^[A-Za-z_\u00c0-\uffff]/.test(piece || '');
  // The names LET and LAMBDA make need a mark of their own.
  const made = new Set();
  pieces.forEach((piece, at) => {
    const name = piece.toUpperCase();
    if (!['LET', 'LAMBDA'].includes(name) || next(at) !== '(') return;
    const args = [];
    let depth = 0;
    let start = pieces.indexOf('(', at) + 1;
    for (let i = start - 1; i < pieces.length; i += 1) {
      if (pieces[i] === '(' || pieces[i] === '{') depth += 1;
      else if (pieces[i] === ')' || pieces[i] === '}') depth -= 1;
      if ((depth === 1 && pieces[i] === ',') || depth === 0) {
        args.push(pieces.slice(start, i).join('').trim());
        start = i + 1;
      }
      if (depth === 0) break;
    }
    args.slice(0, -1).forEach((arg, index) => {
      if ((name === 'LAMBDA' || index % 2 === 0) && isWord(arg)) made.add(arg.toLowerCase());
    });
  });
  return pieces
    .map((piece, at) => {
      if (!isWord(piece)) return piece;
      const name = piece.toUpperCase();
      if (next(at) === '(' && SHEET_FUNCTIONS.has(name)) return `_xlfn._xlws.${name}`;
      if (next(at) === '(' && NEWER.has(name)) return `_xlfn.${name}`;
      return made.has(piece.toLowerCase()) && next(at) !== '!' ? `_xlpm.${piece}` : piece;
    })
    .join('');
}
const fromExcelFormula = formula =>
  String(formula).replace(/"(?:[^"]|"")*"|_xlfn\.(?:_xlws\.)?|_xlws\.|_xlpm\./g, piece => (piece.startsWith('"') ? piece : ''));

// Gives every formula its answer, and the cells it fills.
function prepareFormulas(worksheets, formulaDefinitions) {
  const perSheet = new Map();
  return (sheet, row, col) => {
    if (!perSheet.has(sheet.id))
      perSheet.set(
        sheet.id,
        formulas.createCalculator(sheet.cells, {
          worksheets,
          activeWorksheetId: sheet.id,
          formulaDefinitions
        })
      );
    const calculator = perSheet.get(sheet.id);
    const formula = toExcelFormula(String(sheet.cells[row][col]).trim().slice(1));
    const answer = formulas.calculateCell(sheet.cells, row, col, new Set(), {
      calculator
    });
    const isError = typeof answer === 'string' && /^#[A-Z0-9/]+[!?]?$/.test(answer);
    // Excel has no names of its own for these two.
    const result = isError ? { error: { '#CYCLE!': '#REF!', '#ERROR!': '#NAME?' }[answer] || answer } : answer;
    const block = calculator.active.owners?.get(`${row}:${col}`);
    const isDate = formulas.resultKind(sheet.cells, row, col, { calculator }) === 'date';
    // Excel makes its data tables in another way, so it is given the answers.
    if (/\bDATATABLE\(/i.test(formula)) return { value: result, block: null, isDate };
    return { value: { formula, result }, block, isDate };
  };
}

/* ---------- colour rules ---------- */
const argb = colour => ({ argb: `FF${colour.slice(1).toUpperCase()}` });
const fromArgb = colour => (/^[0-9A-F]{8}$/i.test(colour?.argb || '') ? `#${colour.argb.slice(2).toUpperCase()}` : null);
const OPERATORS = {
  greater: 'greaterThan',
  less: 'lessThan',
  between: 'between',
  equal: 'equal'
};

function toExcelRule(rule, priority) {
  const style = {
    ...(rule.fill
      ? {
          fill: { type: 'pattern', pattern: 'solid', bgColor: argb(rule.fill) }
        }
      : {}),
    ...(rule.color ? { font: { color: argb(rule.color) } } : {})
  };
  const written = value => (value.trim() && Number.isFinite(Number(value)) ? value : `"${value.replace(/"/g, '""')}"`);
  if (OPERATORS[rule.type])
    return {
      type: 'cellIs',
      operator: OPERATORS[rule.type],
      formulae: [rule.value, rule.value2].filter(value => value !== undefined).map(written),
      style,
      priority
    };
  // Written as a formula, because not every program reads Excel's own kind.
  if (rule.type === 'contains') {
    return { type: 'expression', formulae: [`NOT(ISERROR(SEARCH(${written(rule.value)},${address(rule.range.top, rule.range.left)})))`], style, priority };
  }
  if (rule.type === 'duplicate')
    return {
      type: 'expression',
      formulae: [`COUNTIF(${fixed(rule.range)},${address(rule.range.top, rule.range.left)})>1`],
      style,
      priority
    };
  if (rule.type === 'top')
    return {
      type: 'top10',
      rank: Number(rule.value) || 10,
      percent: false,
      bottom: false,
      style,
      priority
    };
  if (rule.type === 'icons') {
    const { count, excel } = iconSets.SETS[rule.value];
    const type = rule.by === 'number' ? 'num' : 'percent';
    return {
      type: 'iconSet',
      iconSet: excel,
      // The lowest icon has no limit of its own, but Excel wants one written down.
      cfvo: [{ type: 'percent', value: 0 }, ...(rule.steps || iconSets.usualSteps(count)).map(value => ({ type, value }))],
      reverse: rule.reverse === true,
      showValue: rule.only !== true,
      priority
    };
  }
  const ends = [{ type: 'min' }, { type: 'max' }];
  if (rule.type === 'scale')
    return {
      type: 'colorScale',
      cfvo: ends,
      color: [argb('#FFFFFF'), argb(rule.fill || '#12703F')],
      priority
    };
  return {
    type: 'dataBar',
    cfvo: ends,
    color: argb(rule.fill || '#B7DFC8'),
    gradient: false,
    priority
  };
}
function fromExcelRule(rule, range) {
  const look = {
    fill: fromArgb(rule.style?.fill?.bgColor) || fromArgb(rule.style?.fill?.fgColor),
    color: fromArgb(rule.style?.font?.color)
  };
  const plain = value => String(value ?? '').replace(/^"([^]*)"$/, (_, words) => words.replace(/""/g, '"'));
  const made = (type, more = {}) => ({
    range,
    type,
    ...more,
    ...(look.fill ? { fill: look.fill } : {}),
    ...(look.color ? { color: look.color } : {})
  });
  const kind = Object.keys(OPERATORS).find(name => OPERATORS[name] === rule.operator);
  if (rule.type === 'cellIs' && kind)
    return made(kind, {
      value: plain(rule.formulae?.[0]),
      ...(kind === 'between' ? { value2: plain(rule.formulae?.[1]) } : {})
    });
  if (rule.type === 'expression' && /^NOT\(ISERROR\(SEARCH\(/.test(rule.formulae?.[0] || '')) {
    const words = /^NOT\(ISERROR\(SEARCH\((.*),\$?[A-Z]+\$?\d+\)\)\)$/.exec(rule.formulae[0])?.[1];
    return words ? made('contains', { value: plain(words) }) : null;
  }
  if (rule.type === 'containsText' && rule.operator === 'containsText') {
    const words = rule.text ?? /SEARCH\("((?:[^"]|"")*)"/.exec(rule.formulae?.[0] || '')?.[1];
    return words ? made('contains', { value: plain(words) }) : null;
  }
  if (rule.type === 'duplicateValues' || (rule.type === 'expression' && /^COUNTIF\(\$[^,]+,[A-Z]+\d+\)>1$/.test(rule.formulae?.[0] || '')))
    return made('duplicate');
  if (rule.type === 'top10' && !rule.percent && !rule.bottom) return made('top', { value: String(rule.rank) });
  if (rule.type === 'colorScale')
    return {
      range,
      type: 'scale',
      fill: fromArgb(rule.color?.at(-1)) || '#12703F'
    };
  if (rule.type === 'iconSet') {
    const value = iconSets.fromExcel(rule.iconSet);
    const limits = (rule.cfvo || []).slice(1);
    const kinds = new Set(limits.map(({ type }) => type));
    if (!value || limits.length !== iconSets.SETS[value].count - 1) return null;
    const steps = limits.map(limit => Number(limit.value));
    const isUsual = !kinds.has('num') && steps.every((step, at) => step === iconSets.usualSteps(steps.length + 1)[at]);
    // Limits from formulas or places in the row become the usual ones.
    const canKeep = kinds.size === 1 && (kinds.has('num') || kinds.has('percent')) && steps.every(Number.isFinite);
    return {
      range,
      type: 'icons',
      value,
      ...(canKeep && !isUsual ? { steps, ...(kinds.has('num') ? { by: 'number' } : {}) } : {}),
      ...(rule.reverse ? { reverse: true } : {}),
      ...(rule.showValue === false ? { only: true } : {})
    };
  }
  if (rule.type === 'dataBar') return { range, type: 'bars', fill: fromArgb(rule.color) || '#B7DFC8' };
  return null;
}

/* ---------- one sheet, through ExcelJS ---------- */
async function writeExtras(sheet, extras) {
  const { frozen, merges = [], rules = [], lists = [], comments = {}, groups = [], hiddenRows = [], heights = {}, breaks, paper, marks, titles, area, locked } = extras || {};
  if (frozen) sheet.views = [{ state: 'frozen', ySplit: frozen.rows, xSplit: frozen.columns }];
  for (const range of merges) sheet.mergeCells(nameRange(range));
  rules.forEach((rule, index) =>
    sheet.addConditionalFormatting({
      ref: nameRange(rule.range),
      rules: [toExcelRule(rule, index + 1)]
    })
  );
  for (const list of lists) {
    const words = list.source ? list.source.replace(/^=/, '') : `"${list.choices.join(',').replace(/"/g, '""')}"`;
    const rule = {
      type: 'list',
      allowBlank: true,
      formulae: [words],
      showErrorMessage: true,
      error: 'Choose one of the words in the list.'
    };
    for (let row = list.range.top; row <= list.range.bottom; row += 1) {
      for (let col = list.range.left; col <= list.range.right; col += 1) sheet.getCell(row + 1, col + 1).dataValidation = rule;
    }
  }
  for (const [place, words] of Object.entries(comments)) sheet.getCell(place).note = words;
  const deepest = kind => groups.filter(group => group.kind === kind).reduce((most, group) => Math.max(most, group.to), -1);
  for (const [kind, lineAt] of [
    ['row', line => sheet.getRow(line)],
    ['column', line => sheet.getColumn(line)]
  ]) {
    for (let line = 0; line <= Math.min(deepest(kind), kind === 'row' ? 1_048_575 : 16_383); line += 1) {
      const level = outline.levelAt(groups, kind, line);
      if (!level) continue;
      lineAt(line + 1).outlineLevel = level;
      if (outline.isHidden(groups, kind, line)) lineAt(line + 1).hidden = true;
    }
  }
  for (const row of hiddenRows) sheet.getRow(row + 1).hidden = true;
  // Only heights set by hand are written. Excel fits the other rows to their words itself.
  for (const [row, points] of Object.entries(heights)) sheet.getRow(Number(row) + 1).height = points;
  // A break in Excel comes after its row.
  for (const row of breaks?.rows || []) sheet.getRow(row).addPageBreak();
  if (paper) {
    const { MARGINS } = require('./vendor/brightdesk-printing/desktop/print-settings.js');
    const [, upright, sideways] = MARGINS[paper.margins];
    Object.assign(sheet.pageSetup, {
      ...(PAPER_NUMBERS[paper.paper] ? { paperSize: PAPER_NUMBERS[paper.paper] } : {}),
      orientation: paper.landscape ? 'landscape' : 'portrait',
      margins: { left: sideways, right: sideways, top: upright, bottom: upright, header: 0.3, footer: 0.3 },
      ...(paper.scaling ? { fitToPage: true, fitToWidth: 1, fitToHeight: paper.scaling === 'sheet' ? 1 : 0 } : {}),
      ...(paper.headings ? { showRowColHeaders: true } : {})
    });
  }
  if (marks) Object.assign(sheet.headerFooter, { oddHeader: pageMarks.toExcel(marks.header), oddFooter: pageMarks.toExcel(marks.footer) });
  if (titles?.rows) sheet.pageSetup.printTitlesRow = `1:${titles.rows}`;
  if (titles?.columns) sheet.pageSetup.printTitlesColumn = `A:${toLetters(titles.columns - 1)}`;
  if (area) sheet.pageSetup.printArea = `${toLetters(area.left)}$${area.top + 1}:${toLetters(area.right)}$${area.bottom + 1}`;
  // No password is set. It stops changes by accident, as it does in Brightdesk.
  if (locked)
    await sheet.protect('', {
      selectLockedCells: true,
      selectUnlockedCells: true
    });
}

function readLists(sheet) {
  const found = new Map();
  for (const [place, rule] of Object.entries(sheet.dataValidations?.model || {})) {
    const range = readRange(place);
    if (!range || rule?.type !== 'list' || !rule.formulae?.length) continue;
    const words = String(rule.formulae[0]);
    const key = `${words}|${range.left}|${range.right}`;
    if (!found.has(key)) found.set(key, { words, ranges: [] });
    found.get(key).ranges.push(range);
  }
  return [...found.values()].flatMap(({ words, ranges }) => {
    ranges.sort((a, b) => a.top - b.top);
    const joined = [];
    for (const range of ranges) {
      const last = joined.at(-1);
      if (last && range.top <= last.bottom + 1) last.bottom = Math.max(last.bottom, range.bottom);
      else joined.push({ ...range });
    }
    const text = /^"([^]*)"$/.exec(words)?.[1];
    if (text === undefined) return joined.map(range => ({ range, source: `=${words}` }));
    const choices = text
      .replace(/""/g, '"')
      .split(',')
      .map(choice => choice.trim())
      .filter(Boolean);
    return joined.map(range => ({ range, choices }));
  });
}
function readGroups(sheet) {
  const lines = (count, lineAt) =>
    Array.from({ length: count }, (_, index) => {
      const line = lineAt(index + 1);
      return { level: line?.outlineLevel || 0, hidden: Boolean(line?.hidden) };
    });
  return [
    ...outline.fromLevels(
      'row',
      lines(sheet.rowCount, line => sheet.findRow(line))
    ),
    ...outline.fromLevels(
      'column',
      lines(Math.min(sheet.columns?.length || 0, 16_384), line => sheet.getColumn(line))
    )
  ];
}
const PAPER_NUMBERS = { Letter: 1, Tabloid: 3, Legal: 5, A3: 8, A4: 9, A5: 11 };
function readPaper({ pageSetup = {} }) {
  const paper = Object.keys(PAPER_NUMBERS).find(name => PAPER_NUMBERS[name] === Number(pageSetup.paperSize));
  const { left, top } = pageSetup.margins || {};
  const { MARGINS } = require('./vendor/brightdesk-printing/desktop/print-settings.js');
  const margins = Object.keys(MARGINS).find(name => MARGINS[name][1] === top && MARGINS[name][2] === left);
  const landscape = pageSetup.orientation === 'landscape';
  const isFitted = pageSetup.fitToPage === true && Number(pageSetup.fitToWidth ?? 1) === 1;
  const scaling = isFitted ? (Number(pageSetup.fitToHeight ?? 1) === 0 ? 'columns' : Number(pageSetup.fitToHeight ?? 1) === 1 && 'sheet') : false;
  const headings = pageSetup.showRowColHeaders === true;
  // Only when something was chosen. Excel writes its own usual paper in every file.
  if (!((paper && (landscape || paper !== 'A4' || margins)) || scaling || headings)) return null;
  return { paper: paper || 'A4', landscape, margins: margins || 'normal', ...(scaling ? { scaling } : {}), ...(headings ? { headings } : {}) };
}
// Titles that begin lower on the sheet are taken from its first row on.
function readTitles({ pageSetup = {} }) {
  const rows = Number(/(\d+)\s*$/.exec(pageSetup.printTitlesRow || '')?.[1] || 0);
  const last = /([A-Z]+)\s*$/.exec(pageSetup.printTitlesColumn || '')?.[1];
  return { rows: Math.min(100, rows), columns: last ? Math.min(100, toIndex(last) + 1) : 0 };
}
// Only the breaks a person put in. A break after row 5 means that the next page begins with the sixth.
function readBreaks(xml) {
  const [rows, columns] = ['rowBreaks', 'colBreaks'].map(part => {
    const [inside = ''] = new RegExp(`<(?:\\w+:)?${part}\\b[^]*?</(?:\\w+:)?${part}>`).exec(xml) || [];
    return [...inside.matchAll(/<(?:\w+:)?brk\b([^>]*)>/g)]
      .filter(([, about]) => /\bman="(?:1|true)"/.test(about))
      .map(([, about]) => Number(/\bid="(\d+)"/.exec(about)?.[1]));
  });
  return rows.length || columns.length ? { rows, columns } : null;
}
// Row heights set by hand. ExcelJS reads every height, also the ones Excel worked out from the words.
function readHeights(xml) {
  const heights = {};
  for (const [, about] of xml.matchAll(/<(?:\w+:)?row\b([^>]*)>/g)) {
    if (!/\bcustomHeight="(?:1|true)"/.test(about)) continue;
    const row = Number(/\br="(\d+)"/.exec(about)?.[1]);
    const points = Number(/\bht="([\d.]+)"/.exec(about)?.[1]);
    if (row >= 1 && points > 0) heights[row - 1] = points;
  }
  return Object.keys(heights).length ? heights : null;
}
// ExcelJS writes breaks between rows only.
// ExcelJS writes 'Bob's budget'!A1 for the print area and the title rows. Excel wants the apostrophe twice, or it calls the file damaged.
async function mendPrintNames(buffer, names) {
  if (!names.some(name => name.includes("'"))) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const book = await zip.file('xl/workbook.xml').async('string');
  zip.file(
    'xl/workbook.xml',
    book.replace(/(<definedName name="_xlnm\.Print_(?:Area|Titles)" localSheetId="(\d+)">)([^<]*)/g, (all, tag, at, places) => {
      const name = names[at] || '';
      return tag + safe(unsafe(places).split(`'${name}'!`).join(`'${name.replace(/'/g, "''")}'!`));
    })
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
// The print area of each sheet, by its place in the workbook. Excel can keep several areas for one sheet.
// Those have no place here, so then the whole sheet is printed instead of only the first part.
function readAreas(book) {
  const areas = new Map();
  for (const [, about, formula] of book.matchAll(/<(?:\w+:)?definedName\b([^>]*)>([^<]*)</g)) {
    if (!/\bname="_xlnm\.Print_Area"/.test(about)) continue;
    const at = Number(/\blocalSheetId="(\d+)"/.exec(about)?.[1] ?? -1);
    const place = /^(?:'(?:[^']|'')*'|[^'!,]+)!([^!,]+)$/.exec(unsafe(formula))?.[1];
    areas.set(at, areas.has(at) || !place ? null : readRange(place));
  }
  return areas;
}
async function addColumnBreaks(buffer, sheets) {
  if (!sheets.some(columns => columns.length)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  for (const [index, columns] of sheets.entries()) {
    if (!columns.length) continue;
    const page = `xl/worksheets/sheet${index + 1}.xml`;
    const xml = await zip.file(page).async('string');
    const at = ['<customProperties', '<cellWatches', '<ignoredErrors', '<drawing', '<legacyDrawing', '<tableParts', '<extLst', '</worksheet>']
      .map(mark => xml.indexOf(mark))
      .find(place => place >= 0);
    const marks = columns.map(col => `<brk id="${col}" max="1048575" man="1"/>`).join('');
    zip.file(page, `${xml.slice(0, at)}<colBreaks count="${columns.length}" manualBreakCount="${columns.length}">${marks}</colBreaks>${xml.slice(at)}`);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
// Hidden rows that are not inside a group. Groups keep their own.
const readHiddenRows = sheet =>
  Array.from({ length: Math.min(sheet.rowCount, 100_000) }, (_, row) => row).filter(row => {
    const line = sheet.findRow(row + 1);
    return line?.hidden && !line.outlineLevel;
  });
function readExtras(sheet, sheetCharts = [], pictures = [], breaks = null, heights = null, area = null) {
  const view = sheet.views?.find(item => item.state === 'frozen');
  const comments = {};
  sheet.eachRow(row =>
    row.eachCell(cell => {
      const note = cell.note;
      const words = typeof note === 'string' ? note : note?.texts?.map(part => part.text).join('');
      if (words?.trim()) comments[cell.address] = words.trim();
    })
  );
  const rules = (sheet.conditionalFormattings || [])
    .flatMap(({ ref, rules: list }) =>
      String(ref)
        .split(' ')
        .flatMap(part =>
          list.map(rule => ({
            order: rule.priority || 0,
            rule: readRange(part) && fromExcelRule(rule, readRange(part))
          }))
        )
    )
    .filter(item => item.rule)
    .sort((a, b) => a.order - b.order)
    .map(item => item.rule);
  return model.clean({
    frozen: view ? { rows: view.ySplit || 0, columns: view.xSplit || 0 } : null,
    merges: (sheet.model.merges || []).map(readRange).filter(Boolean),
    rules,
    lists: readLists(sheet),
    comments,
    charts: sheetCharts,
    pictures,
    groups: readGroups(sheet),
    hiddenRows: readHiddenRows(sheet),
    heights,
    breaks,
    paper: readPaper(sheet),
    marks: { header: pageMarks.fromExcel(sheet.headerFooter?.oddHeader), footer: pageMarks.fromExcel(sheet.headerFooter?.oddFooter) },
    titles: readTitles(sheet),
    area,
    locked: Boolean(sheet.sheetProtection?.sheet ?? sheet.sheetProtection)
  });
}

/* ---------- charts ---------- */
const PIXEL = 9525;
const COLUMN = 84;
const ROW = 22;
const HEAD = 40;
const WIDEST = 280;
// The same widths as the window, so a chart lands beside the same cells.
function columnWidths(rows, columns, textAt) {
  const widths = Array(columns).fill(COLUMN);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) widths[col] = Math.max(widths[col], Math.min(WIDEST, Math.round(textAt(row, col).length * 8.6 + 14)));
  }
  return widths;
}
const toExcelWidth = pixels => Math.round(((pixels - 5) / 7) * 100) / 100;
function columnAt(widths, x) {
  let left = Math.max(0, x - HEAD);
  let col = 0;
  while (left >= (widths[col] ?? COLUMN)) {
    left -= widths[col] ?? COLUMN;
    col += 1;
  }
  return { col, left };
}
const leftOf = (widths, col) => Array.from({ length: col }, (_, index) => widths[index] ?? COLUMN).reduce((sum, width) => sum + width, HEAD);
const safe = text =>
  String(text).replace(
    /[&<>"']/g,
    sign =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;'
      })[sign]
  );
const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unsafe = text =>
  text.replace(
    /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,
    (match, name) => SIGNS[name.toLowerCase()] ?? String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1)))
  );
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const CHART = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const LINKS = 'http://schemas.openxmlformats.org/package/2006/relationships';

const TREND_KINDS = { linear: 'linear', exponential: 'exp', logarithmic: 'log', power: 'power', polynomial: 'poly', average: 'movingAvg' };
function trendXml({ trend, equation }, paint) {
  const more = { polynomial: '<c:order val="2"/>', average: '<c:period val="2"/>' }[trend] || '';
  const shown = equation && trend !== 'average' ? 1 : 0;
  return `<c:trendline><c:spPr><a:ln w="22225">${paint}<a:prstDash val="dash"/></a:ln></c:spPr><c:trendlineType val="${TREND_KINDS[trend]}"/>${more}<c:dispRSqr val="${shown}"/><c:dispEq val="${shown}"/></c:trendline>`;
}

function chartXml(chart, sheetName, valueAt) {
  const { categories, series } = charts.places(chart.range, valueAt);
  const sheet = `'${sheetName.replace(/'/g, "''")}'!`;
  const isRound = ['pie', 'doughnut'].includes(chart.type);
  const isScatter = chart.type === 'scatter';
  const isLine = index => chart.type === 'combo' && (chart.lines?.length ? chart.lines.includes(index) : series.length > 1 && index === series.length - 1);
  const isRadar = chart.type === 'radar';
  // Excel draws a stock chart from three or four columns only.
  const isStock = chart.type === 'stock' && [3, 4].includes(series.length);
  const hasLine = isScatter || chart.type === 'line' || chart.type === 'stock';
  const paint = index => `<a:solidFill><a:srgbClr val="${(chart.colours || charts.COLOURS)[index % charts.MAX_SERIES].slice(1)}"/></a:solidFill>`;
  const cellsOf = range => {
    const list = [];
    for (let row = range.top; row <= range.bottom; row += 1) for (let col = range.left; col <= range.right; col += 1) list.push(valueAt(row, col));
    return list;
  };
  const points = (list, use) =>
    `<c:ptCount val="${list.length}"/>${list.map((value, index) => (use(value) ? `<c:pt idx="${index}"><c:v>${safe(value)}</c:v></c:pt>` : '')).join('')}`;
  const words = range =>
    `<c:strRef><c:f>${safe(sheet + fixed(range))}</c:f><c:strCache>${points(cellsOf(range), value => value !== '')}</c:strCache></c:strRef>`;
  const numbers = range =>
    `<c:numRef><c:f>${safe(sheet + fixed(range))}</c:f><c:numCache><c:formatCode>General</c:formatCode>${points(cellsOf(range), value => typeof value === 'number')}</c:numCache></c:numRef>`;
  const isNumeric = categories && cellsOf(categories).every(value => typeof value === 'number');
  const oneSeries = (item, index) => {
    const name = item.name ? `<c:tx>${words(item.name)}</c:tx>` : '';
    let look = `<c:spPr>${paint(index)}</c:spPr>`;
    if (isRound) look = '';
    // One area must not hide the next.
    if (chart.type === 'area')
      look = `<c:spPr>${paint(index).replace('/></a:solidFill>', '><a:alpha val="35000"/></a:srgbClr></a:solidFill>')}<a:ln w="25400">${paint(index)}</a:ln></c:spPr>`;
    if (hasLine || isLine(index))
      look = `<c:spPr><a:ln w="28575">${isScatter ? '<a:noFill/>' : paint(index)}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${paint(index)}</c:spPr></c:marker>`;
    if (isRadar)
      look = `<c:spPr><a:ln w="28575">${paint(index)}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${paint(index)}</c:spPr></c:marker>`;
    if (isStock) look = '<c:spPr><a:ln w="28575"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>';
    if (isStock && series.length === 3 && index === 2)
      look = `<c:spPr><a:ln w="28575"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="dash"/><c:size val="7"/><c:spPr>${paint(0)}</c:spPr></c:marker>`;
    if (['column', 'bar', 'stacked', 'combo'].includes(chart.type) && !isLine(index)) look += '<c:invertIfNegative val="0"/>';
    if (isRound) {
      look += cellsOf(item.values)
        .map((_, place) => `<c:dPt><c:idx val="${place}"/><c:bubble3D val="0"/><c:spPr>${paint(place)}</c:spPr></c:dPt>`)
        .join('');
      look +=
        '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/></c:dLbls>';
    }
    if (chart.trend && !isRound && !isRadar && !isStock && chart.type !== 'stacked') look += trendXml(chart, paint(index));
    const [across, up] = isScatter ? ['xVal', 'yVal'] : ['cat', 'val'];
    const groups = categories ? `<c:${across}>${isScatter && isNumeric ? numbers(categories) : words(categories)}</c:${across}>` : '';
    return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/>${name}${look}${groups}<c:${up}>${numbers(item.values)}</c:${up}>${hasLine || isLine(index) ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  };
  const all = (isRound ? series.slice(0, 1) : series).map(oneSeries).join('');
  const axes = '<c:axId val="111111111"/><c:axId val="222222222"/>';
  const bars = (direction, grouping, overlap, list = all) =>
    `<c:barChart><c:barDir val="${direction}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${list}<c:gapWidth val="60"/>${overlap}${axes}</c:barChart>`;
  const lines = list => `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${list}<c:marker val="1"/>${axes}</c:lineChart>`;
  const plot = {
    column: () => bars('col', 'clustered', ''),
    stacked: () => bars('col', 'stacked', '<c:overlap val="100"/>'),
    bar: () => bars('bar', 'clustered', ''),
    line: () => lines(all),
    radar: () => `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${all}${axes}</c:radarChart>`,
    stock: () => {
      if (!isStock) return lines(all);
      const edge = `<a:ln w="9525">${'<a:solidFill><a:srgbClr val="666666"/></a:solidFill>'}</a:ln>`;
      const days =
        series.length === 4
          ? `<c:upDownBars><c:gapWidth val="80"/><c:upBars><c:spPr>${paint(5)}${edge}</c:spPr></c:upBars><c:downBars><c:spPr>${paint(7)}${edge}</c:spPr></c:downBars></c:upDownBars>`
          : '';
      return `<c:stockChart>${all}<c:hiLowLines><c:spPr>${edge}</c:spPr></c:hiLowLines>${days}${axes}</c:stockChart>`;
    },
    combo: () => {
      const some = wanted => series.map((item, index) => (isLine(index) === wanted ? oneSeries(item, index) : '')).join('');
      return (some(false) ? bars('col', 'clustered', '', some(false)) : '') + (some(true) ? lines(some(true)) : '');
    },
    area: () => `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${all}${axes}</c:areaChart>`,
    pie: () => `<c:pieChart><c:varyColors val="1"/>${all}<c:firstSliceAng val="0"/></c:pieChart>`,
    doughnut: () => `<c:doughnutChart><c:varyColors val="1"/>${all}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`,
    scatter: () => `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${all}${axes}</c:scatterChart>`
  }[chart.type]();
  const onSide = chart.type === 'bar';
  const grid = '<c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="E7E7E7"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
  const axis = (kind, id, other, place, more) => {
    const turned = onSide && kind === 'catAx' ? 'maxMin' : 'minMax';
    const crosses = onSide && kind === 'valAx' ? 'max' : 'autoZero';
    return `<c:${kind}><c:axId val="${id}"/><c:scaling><c:orientation val="${turned}"/></c:scaling><c:delete val="0"/><c:axPos val="${place}"/>${more}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${other}"/><c:crosses val="${crosses}"/></c:${kind}>`;
  };
  let frame =
    axis(isScatter ? 'valAx' : 'catAx', 111111111, 222222222, onSide ? 'l' : 'b', isRadar ? grid : '') +
    axis('valAx', 222222222, 111111111, onSide ? 'b' : 'l', grid);
  if (isRound) frame = '';
  const title = chart.title
    ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="en-AU" sz="1400" b="1"/><a:t>${safe(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`
    : '<c:autoTitleDeleted val="1"/>';
  const legend = isRound || series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : '';
  return `${HEADER}<c:chartSpace xmlns:c="${CHART}" xmlns:a="${MAIN}" xmlns:r="${RELATION}"><c:roundedCorners val="0"/><c:chart>${title}<c:plotArea><c:layout/>${plot}${frame}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
}

/* ---------- the newer chart kinds of Excel ---------- */
const CHART_EX = 'http://schemas.microsoft.com/office/drawing/2014/chartex';
const LAYOUTS = { treemap: 'treemap', sunburst: 'sunburst', funnel: 'funnel', waterfall: 'waterfall', histogram: 'clusteredColumn', box: 'boxWhisker' };
// `nameFor` gives a hidden name of the workbook for a place, because Excel points at the cells in that way.
function chartExXml(chart, sheetName, valueAt, nameFor) {
  const sheet = `'${sheetName.replace(/'/g, "''")}'!`;
  const { range, type } = chart;
  const cellsOf = part => {
    const list = [];
    for (let row = part.top; row <= part.bottom; row += 1) for (let col = part.left; col <= part.right; col += 1) list.push(valueAt(row, col));
    return list;
  };
  let names = null;
  let lists = [];
  if (['treemap', 'sunburst'].includes(type)) {
    const found = moreCharts.arrangeTree(range, valueAt);
    if (!found) return null;
    const col = range.left + found.amount;
    const top = range.top + found.first;
    if (found.amount) names = { top, bottom: range.bottom, left: range.left, right: col - 1 };
    lists = [
      { name: found.first ? { top: range.top, bottom: range.top, left: col, right: col } : null, values: { top, bottom: range.bottom, left: col, right: col } }
    ];
  } else {
    const places = charts.places(range, valueAt);
    names = type === 'histogram' ? null : places.categories;
    lists = type === 'box' ? places.series : places.series.slice(0, 1);
  }
  if (!lists.length) return null;
  const point = part => {
    const way = part.top === part.bottom && part.right > part.left ? ' dir="row"' : '';
    return `<cx:f${way}>${safe(nameFor(sheet + fixed(part)))}</cx:f>`;
  };
  const level = (values, more = '') =>
    `<cx:lvl ptCount="${values.length}"${more}>${values.map((value, at) => (value === '' ? '' : `<cx:pt idx="${at}">${safe(value)}</cx:pt>`)).join('')}</cx:lvl>`;
  const words = () => {
    if (!names) return '';
    // Excel wants the names nearest to the numbers first.
    const columns = [];
    if (names.top === names.bottom && names.right > names.left && !['treemap', 'sunburst'].includes(type)) columns.push(names);
    else for (let col = names.right; col >= names.left; col -= 1) columns.push({ ...names, left: col, right: col });
    return `<cx:strDim type="cat">${point(names)}${columns.map(part => level(cellsOf(part))).join('')}</cx:strDim>`;
  };
  const kind = ['treemap', 'sunburst'].includes(type) ? 'size' : 'val';
  const data = lists
    .map(({ values }, id) => {
      const amounts = cellsOf(values).map(value => (typeof value === 'number' ? value : ''));
      return `<cx:data id="${id}">${words()}<cx:numDim type="${kind}">${point(values)}${level(amounts, ' formatCode="General"')}</cx:numDim></cx:data>`;
    })
    .join('');
  const count = range.bottom - range.top + 1;
  const paint = index =>
    `<cx:spPr><a:solidFill><a:srgbClr val="${(chart.colours || charts.COLOURS)[index % charts.MAX_SERIES].slice(1)}"/></a:solidFill></cx:spPr>`;
  const labels = (place, { name = 0, value = 0 }) =>
    `<cx:dataLabels${place ? ` pos="${place}"` : ''}><cx:visibility seriesName="0" categoryName="${name}" value="${value}"/></cx:dataLabels>`;
  const oneSeries = ({ name, values }, id) => {
    const amounts = cellsOf(values);
    const isTotal = at => (chart.totals || []).some(total => total === at || total === at - amounts.length);
    const totals = amounts.map((_, at) => at).filter(isTotal);
    const points = amounts.map((value, at) => `<cx:dataPt idx="${at}">${paint(isTotal(at) ? 0 : value < 0 ? 7 : 5)}</cx:dataPt>`).join('');
    const [look, about, how] = {
      treemap: ['', labels('inEnd', { name: 1 }), '<cx:parentLabelLayout val="banner"/>'],
      sunburst: ['', labels('ctr', { name: 1 }), ''],
      funnel: [paint(0), labels('', { value: 1 }), ''],
      waterfall: [points, labels('outEnd', { value: 1 }), `<cx:subtotals>${totals.map(at => `<cx:idx val="${at}"/>`).join('')}</cx:subtotals>`],
      histogram: [paint(0), '', `<cx:binning intervalClosed="r">${chart.bins ? `<cx:binCount val="${chart.bins}"/>` : ''}</cx:binning>`],
      box: [paint(id), '', '<cx:visibility meanLine="0" meanMarker="1" nonoutliers="0" outliers="1"/><cx:statistics quartileMethod="exclusive"/>']
    }[type];
    const title = name ? `<cx:tx><cx:txData>${point(name)}<cx:v>${safe(cellsOf(name)[0])}</cx:v></cx:txData></cx:tx>` : '';
    const own = `{${crypto.randomUUID().toUpperCase()}}`;
    return `<cx:series layoutId="${LAYOUTS[type]}" uniqueId="${own}">${title}${look}${about}<cx:dataId val="${id}"/>${how ? `<cx:layoutPr>${how}</cx:layoutPr>` : ''}</cx:series>`;
  };
  const amounts = '<cx:axis id="1"><cx:valScaling/><cx:majorGridlines/><cx:tickLabels/></cx:axis>';
  const axes = {
    funnel: '<cx:axis id="1"><cx:catScaling gapWidth="0.06"/><cx:tickLabels/></cx:axis>',
    waterfall: `<cx:axis id="0"><cx:catScaling gapWidth="0.5"/><cx:tickLabels/></cx:axis>${amounts}`,
    histogram: `<cx:axis id="0"><cx:catScaling gapWidth="0"/><cx:tickLabels/></cx:axis>${amounts}`,
    box: `<cx:axis id="0"><cx:catScaling gapWidth="1"/><cx:tickLabels/></cx:axis>${amounts}`
  };
  const title = chart.title
    ? `<cx:title pos="t" align="ctr" overlay="0"><cx:tx><cx:txData><cx:v>${safe(chart.title)}</cx:v></cx:txData></cx:tx><cx:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-AU" sz="1400" b="1"/><a:t>${safe(chart.title)}</a:t></a:r></a:p></cx:txPr></cx:title>`
    : '';
  const legend = type === 'box' && lists.length > 1 ? '<cx:legend pos="b" align="ctr" overlay="0"/>' : '';
  return (
    count &&
    `${HEADER}<cx:chartSpace xmlns:a="${MAIN}" xmlns:r="${RELATION}" xmlns:cx="${CHART_EX}"><cx:chartData>${data}</cx:chartData><cx:chart>${title}<cx:plotArea><cx:plotAreaRegion>${lists.map(oneSeries).join('')}</cx:plotAreaRegion>${axes[type] || ''}</cx:plotArea>${legend}</cx:chart></cx:chartSpace>`
  );
}
// Programs that do not know these kinds show the words in the box instead.
function anchorExXml(chart, place, widths) {
  const [mark, day] = chart.type === 'funnel' ? ['cx2', '2015/10/21'] : ['cx1', '2015/9/8'];
  const about = `id="${place + 2}" name="Chart ${place + 1}" descr="${safe(chart.title || 'Chart')}"`;
  const size = `cx="${chart.place.width * PIXEL}" cy="${chart.place.height * PIXEL}"`;
  const real = `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr ${about}/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${CHART_EX}"><cx:chart xmlns:cx="${CHART_EX}" r:id="rId${place + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame>`;
  const words = `${chart.title ? `${chart.title}: t` : 'T'}his chart can be seen in Excel 2016 or newer, and in Brightdesk Sheets.`;
  const instead = `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr ${about}/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="C2C2C2"/></a:solidFill></a:ln></xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-AU" sz="1100"/><a:t>${safe(words)}</a:t></a:r></a:p></xdr:txBody></xdr:sp>`;
  return `<xdr:oneCellAnchor>${cornerXml(chart.place, widths)}<xdr:ext ${size}/><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:${mark}="http://schemas.microsoft.com/office/drawing/${day}/chartex" Requires="${mark}">${real}</mc:Choice><mc:Fallback>${instead}</mc:Fallback></mc:AlternateContent><xdr:clientData/></xdr:oneCellAnchor>`;
}
function readChartEx(xml, whereIs) {
  const layout = /<cx:series\b[^>]*\blayoutId="(\w+)"/.exec(xml)?.[1];
  const type = Object.keys(LAYOUTS).find(name => LAYOUTS[name] === layout);
  // A column chart with a line over it, in order of size, is a kind of its own.
  if (!type || /layoutId="paretoLine"/.test(xml)) return null;
  const range = joinPlaces([...xml.matchAll(/<cx:f\b[^>]*>([^<]*)<\/cx:f>/g)].map(([, text]) => whereIs(unsafe(text))));
  if (!range) return null;
  const title = /<cx:v>([^<]*)<\/cx:v>/.exec(inside(xml, 'title') || '')?.[1] || '';
  const points = Number(/<cx:numDim\b[^]*?ptCount="(\d+)"/.exec(xml)?.[1] || 0);
  const totals = [...(inside(xml, 'subtotals') || '').matchAll(/<cx:idx val="(\d+)"/g)].map(([, at]) => (Number(at) === points - 1 ? -1 : Number(at)));
  const bins = Number(/<cx:binCount val="(\d+)"/.exec(xml)?.[1] || 0);
  return { type, title: unsafe(title), range, ...(type === 'waterfall' && totals.length ? { totals } : {}), ...(type === 'histogram' && bins ? { bins } : {}) };
}

function cornerXml(spot, widths) {
  const { col, left } = columnAt(widths, spot.x);
  const top = Math.max(0, spot.y - ROW);
  return `<xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${left * PIXEL}</xdr:colOff><xdr:row>${Math.floor(top / ROW)}</xdr:row><xdr:rowOff>${(top % ROW) * PIXEL}</xdr:rowOff></xdr:from>`;
}
const PICTURE = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+=*)$/;
function pictureXml(picture, place, widths) {
  const size = `cx="${picture.place.width * PIXEL}" cy="${picture.place.height * PIXEL}"`;
  return `<xdr:oneCellAnchor>${cornerXml(picture.place, widths)}<xdr:ext ${size}/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${place + 2}" name="Picture ${place + 1}" descr="${safe(picture.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${place + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
}
function anchorXml(chart, place, widths) {
  return `<xdr:oneCellAnchor>${cornerXml(chart.place, widths)}<xdr:ext cx="${chart.place.width * PIXEL}" cy="${chart.place.height * PIXEL}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${place + 2}" name="Chart ${place + 1}" descr="${safe(chart.title || 'Chart')}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${CHART}"><c:chart xmlns:c="${CHART}" r:id="rId${place + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
}

// ExcelJS cannot write charts, so their parts are added to the finished file.
async function addCharts(buffer, sheets) {
  if (!sheets.some(sheet => sheet.charts.length || sheet.pictures?.length || sheet.shapes?.length)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const override = (part, type) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`;
  let types = '';
  let drawing = 0;
  let count = 0;
  let newCount = 0;
  const hidden = new Map();
  const nameFor = (formula, version) => {
    const key = `${version}|${formula}`;
    if (!hidden.has(key)) hidden.set(key, { name: `_xlchart.${version}.${hidden.size}`, formula });
    return hidden.get(key).name;
  };
  const kinds = new Set();
  let media = 0;
  for (const [index, { name, charts: list, pictures = [], shapes = [], valueAt, widths = [] }] of sheets.entries()) {
    if (!list.length && !pictures.length && !shapes.length) continue;
    const page = `xl/worksheets/sheet${index + 1}.xml`;
    if (!zip.file(page)) throw new Error('The charts could not be added to this Excel file.');
    drawing += 1;
    let links = '';
    const isNew = new Set();
    list.forEach((chart, place) => {
      const newer = LAYOUTS[chart.type] && chartExXml(chart, name, valueAt, formula => nameFor(formula, chart.type === 'funnel' ? 'v2' : 'v1'));
      if (newer) {
        isNew.add(chart);
        newCount += 1;
        zip.file(`xl/charts/chartEx${newCount}.xml`, newer);
        links += `<Relationship Id="rId${place + 1}" Type="http://schemas.microsoft.com/office/2014/relationships/chartEx" Target="../charts/chartEx${newCount}.xml"/>`;
        types += `<Override PartName="/xl/charts/chartEx${newCount}.xml" ContentType="application/vnd.ms-office.chartex+xml"/>`;
        return;
      }
      count += 1;
      zip.file(`xl/charts/chart${count}.xml`, chartXml(LAYOUTS[chart.type] ? { ...chart, type: 'column' } : chart, name, valueAt));
      links += `<Relationship Id="rId${place + 1}" Type="${RELATION}/chart" Target="../charts/chart${count}.xml"/>`;
      types += override(`/xl/charts/chart${count}.xml`, 'drawingml.chart');
    });
    pictures.forEach((picture, place) => {
      const [, kind, data] = PICTURE.exec(picture.src);
      media += 1;
      kinds.add(kind);
      zip.file(`xl/media/picture${media}.${kind}`, data, { base64: true });
      links += `<Relationship Id="rId${list.length + place + 1}" Type="${RELATION}/image" Target="../media/picture${media}.${kind}"/>`;
    });
    let id = list.length + pictures.length + 1;
    const nextId = () => (id += 1);
    const shapeXml = item =>
      `<xdr:oneCellAnchor>${cornerXml(item.place, widths)}<xdr:ext cx="${item.place.width * PIXEL}" cy="${item.place.height * PIXEL}"/>${shapeRules.toExcel(item, nextId)}<xdr:clientData/></xdr:oneCellAnchor>`;
    zip.file(
      `xl/drawings/drawing${drawing}.xml`,
      `${HEADER}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${MAIN}" xmlns:r="${RELATION}">${list.map((chart, place) => (isNew.has(chart) ? anchorExXml : anchorXml)(chart, place, widths)).join('')}${pictures.map((picture, place) => pictureXml(picture, list.length + place, widths)).join('')}${shapes.map(shapeXml).join('')}</xdr:wsDr>`
    );
    zip.file(`xl/drawings/_rels/drawing${drawing}.xml.rels`, `${HEADER}<Relationships xmlns="${LINKS}">${links}</Relationships>`);
    types += override(`/xl/drawings/drawing${drawing}.xml`, 'drawing');

    const relsName = `xl/worksheets/_rels/sheet${index + 1}.xml.rels`;
    const rels = (await zip.file(relsName)?.async('string')) || `${HEADER}<Relationships xmlns="${LINKS}"></Relationships>`;
    const link = `<Relationship Id="rIdBrightdeskCharts" Type="${RELATION}/drawing" Target="../drawings/drawing${drawing}.xml"/>`;
    zip.file(relsName, rels.replace(/<Relationships([^>]*)\/>/, '<Relationships$1></Relationships>').replace('</Relationships>', `${link}</Relationships>`));
    const xml = await zip.file(page).async('string');
    // Excel refuses the file when these parts are in another order.
    const at = ['<legacyDrawing', '<tableParts', '<extLst', '</worksheet>'].map(mark => xml.indexOf(mark)).find(place => place >= 0);
    zip.file(page, `${xml.slice(0, at)}<drawing xmlns:r="${RELATION}" r:id="rIdBrightdeskCharts"/>${xml.slice(at)}`);
  }
  if (hidden.size) {
    const book = await zip.file('xl/workbook.xml').async('string');
    const names = [...hidden.values()].map(({ name, formula }) => `<definedName name="${name}" hidden="1">${safe(formula)}</definedName>`).join('');
    zip.file(
      'xl/workbook.xml',
      book.includes('</definedNames>')
        ? book.replace('</definedNames>', () => `${names}</definedNames>`)
        : book.replace('</sheets>', () => `</sheets><definedNames>${names}</definedNames>`)
    );
  }
  const contents = await zip.file('[Content_Types].xml').async('string');
  const defaults = [...kinds]
    .filter(kind => !new RegExp(`Extension="${kind}"`, 'i').test(contents))
    .map(kind => `<Default Extension="${kind}" ContentType="image/${kind}"/>`)
    .join('');
  zip.file('[Content_Types].xml', contents.replace(/(<Types[^>]*>)/, `$1${defaults}`).replace('</Types>', `${types}</Types>`));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const relations = xml =>
  new Map([...(xml || '').matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [/\bId="([^"]*)"/.exec(tag)?.[1], /\bTarget="([^"]*)"/.exec(tag)?.[1] || '']));
function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}
const inside = (xml, name) => new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([^]*?)</(?:\\w+:)?${name}>`).exec(xml || '')?.[1];

// A chart made from another sheet, or from separate pieces, cannot be kept as one block of cells.
function placeOnSheet(place, sheetName) {
  const cut = place.lastIndexOf('!');
  const name = place
    .slice(0, Math.max(0, cut))
    .replace(/^'([^]*)'$/, '$1')
    .replace(/''/g, "'");
  return name.toLocaleLowerCase() === sheetName.toLocaleLowerCase() ? readRange(place.slice(cut + 1)) : null;
}
function joinPlaces(places) {
  if (!places.length || places.includes(null)) return null;
  return places.reduce((range, part) => ({
    top: Math.min(range.top, part.top),
    left: Math.min(range.left, part.left),
    bottom: Math.max(range.bottom, part.bottom),
    right: Math.max(range.right, part.right)
  }));
}
function readChart(xml, sheetName) {
  const kind = ['barChart', 'lineChart', 'areaChart', 'pieChart', 'doughnutChart', 'scatterChart', 'radarChart', 'stockChart'].find(name =>
    new RegExp(`<(?:\\w+:)?${name}\\b`).test(xml)
  );
  if (!kind) return null;
  let type = kind.replace('Chart', '');
  if (kind === 'barChart' && !/barDir val="bar"/.test(xml)) type = /grouping val="(?:stacked|percentStacked)"/.test(xml) ? 'stacked' : 'column';
  const range = joinPlaces([...xml.matchAll(/<(?:\w+:)?f>([^<]*)<\/(?:\w+:)?f>/g)].map(([, text]) => placeOnSheet(unsafe(text), sheetName)));
  if (!range) return null;
  const title = [...(inside(xml.split(/<(?:\w+:)?plotArea\b/)[0], 'title') || '').matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(([, words]) => unsafe(words)).join('');
  const hasLine = kind === 'barChart' && /<(?:\w+:)?lineChart\b/.test(xml);
  const lines = hasLine
    ? [...(inside(xml, 'lineChart') || '').matchAll(/<(?:\w+:)?order val="(\d+)"/g)].map(([, order]) => Number(order)).filter(order => order < 8)
    : [];
  const trendXmlText = inside(xml, 'trendline');
  const trend = Object.keys(TREND_KINDS).find(name => TREND_KINDS[name] === /trendlineType val="(\w+)"/.exec(trendXmlText || '')?.[1]);
  return {
    type: lines.length ? 'combo' : type,
    title,
    range,
    ...(lines.length ? { lines } : {}),
    ...(trend ? { trend } : {}),
    ...(trend && /dispEq val="1"/.test(trendXmlText) ? { equation: true } : {})
  };
}
function readPlace(anchor, widths) {
  const spot = part => {
    const number = name => Number(inside(part, name) || 0);
    return {
      x: leftOf(widths, number('col')) + Math.round(number('colOff') / PIXEL),
      y: ROW + number('row') * ROW + Math.round(number('rowOff') / PIXEL)
    };
  };
  const from = spot(inside(anchor, 'from'));
  const to = spot(inside(anchor, 'to'));
  const size = /<(?:\w+:)?ext cx="(\d+)" cy="(\d+)"/.exec(anchor.split(/<(?:\w+:)?(?:graphicFrame|pic)\b/)[0]);
  const [width, height] = size ? [Math.round(size[1] / PIXEL), Math.round(size[2] / PIXEL)] : [to.x - from.x, to.y - from.y];
  return { ...from, width, height };
}

const KINDS_BY_ENDING = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp' };
// Answers with the charts and pictures of each sheet, by the sheet's name.
async function addTheme(buffer, id) {
  if (!themes.has(id) || id === 'brightdesk') return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const page = 'xl/theme/theme1.xml';
  zip.file(page, themes.toExcel(await zip.file(page).async('string'), id));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/* ---------- links in cells ---------- */
// These parts come after the links. Excel refuses the file when they are in another order.
const AFTER_LINKS = ['printOptions', 'pageMargins', 'pageSetup', 'headerFooter', 'rowBreaks', 'colBreaks', 'customProperties'];
const AFTER_BREAKS = ['cellWatches', 'ignoredErrors', 'drawing', 'legacyDrawing', 'tableParts', 'extLst'];

async function addLinks(buffer, sheets) {
  if (!sheets.some(links => Object.keys(links).length)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  for (const [index, links] of sheets.entries()) {
    if (!Object.keys(links).length) continue;
    const page = `xl/worksheets/sheet${index + 1}.xml`;
    const relsName = `xl/worksheets/_rels/sheet${index + 1}.xml.rels`;
    const rels = (await zip.file(relsName)?.async('string')) || `${HEADER}<Relationships xmlns="${LINKS}"></Relationships>`;
    let outside = '';
    const list = Object.entries(links).map(([address, { to, tip }], at) => {
      const about = tip ? ` tooltip="${safe(tip)}"` : '';
      if (to.startsWith('#')) return `<hyperlink ref="${address}" location="${safe(to.slice(1))}"${about}/>`;
      outside += `<Relationship Id="rIdBrightdeskLink${at + 1}" Type="${RELATION}/hyperlink" Target="${safe(to)}" TargetMode="External"/>`;
      return `<hyperlink ref="${address}" r:id="rIdBrightdeskLink${at + 1}"${about}/>`;
    });
    if (outside)
      zip.file(
        relsName,
        rels.replace(/<Relationships([^>]*)\/>/, '<Relationships$1></Relationships>').replace('</Relationships>', () => `${outside}</Relationships>`)
      );
    const xml = await zip.file(page).async('string');
    const at = [...[...AFTER_LINKS, ...AFTER_BREAKS].map(mark => `<${mark}`), '</worksheet>'].map(mark => xml.indexOf(mark)).find(place => place >= 0);
    zip.file(page, `${xml.slice(0, at)}<hyperlinks xmlns:r="${RELATION}">${list.join('')}</hyperlinks>${xml.slice(at)}`);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
// Takes the links out of a file and gives both back. A formula or a number with a link would turn into words otherwise.
async function takeLinks(buffer) {
  const links = new Map();
  const zip = await JSZip.loadAsync(buffer);
  const read = name => zip.file(name)?.async('string');
  const relsOf = async name => relations(await read(name.replace(/([^/]+)$/, '_rels/$1.rels')));
  const bookLinks = await relsOf('xl/workbook.xml');
  for (const [tag] of ((await read('xl/workbook.xml')) || '').matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const page = resolve('xl/workbook.xml', bookLinks.get(/\br:id="([^"]*)"/.exec(tag)?.[1]) || '');
    const xml = (await read(page)) || '';
    const part = /<(?:\w+:)?hyperlinks\b[^>]*>[^]*?<\/(?:\w+:)?hyperlinks>/.exec(xml)?.[0];
    if (!part) continue;
    const targets = await relsOf(page);
    const found = {};
    for (const [item] of part.matchAll(/<(?:\w+:)?hyperlink\b[^>]*>/g)) {
      const value = name => unsafe(new RegExp(`\\b${name}="([^"]*)"`).exec(item)?.[1] || '');
      const target = unsafe(targets.get(value('r:id')) || '');
      const place = value('location');
      found[value('ref').split(':')[0].replace(/\$/g, '')] = { to: target + (place ? `#${place}` : ''), tip: value('tooltip').slice(0, 255) };
    }
    const kept = model.clean({ links: found })?.links;
    if (kept) links.set(unsafe(/\bname="([^"]*)"/.exec(tag)?.[1] || ''), kept);
    zip.file(
      page,
      xml.replace(part, () => '')
    );
    links.changed = true;
  }
  return { links, buffer: links.changed ? await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' }) : buffer };
}

async function readDrawings(buffer, widthsOf = () => []) {
  const found = new Map();
  const zip = await JSZip.loadAsync(buffer);
  found.left = 0;
  let room = model.MOST_PICTURE;
  const read = name => zip.file(name)?.async('string');
  const linksOf = async name => relations(await read(name.replace(/([^/]+)$/, '_rels/$1.rels')));
  const book = await read('xl/workbook.xml');
  found.theme = themes.fromExcel(await read('xl/theme/theme1.xml'));
  const bookLinks = await linksOf('xl/workbook.xml');
  const named = new Map(
    [...(book || '').matchAll(/<(?:\w+:)?definedName\b([^>]*)>([^<]*)</g)].map(([, about, formula]) => [/\bname="([^"]*)"/.exec(about)?.[1], unsafe(formula)])
  );
  const areas = readAreas(book || '');
  for (const [at, [tag]] of [...(book || '').matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].entries()) {
    const area = areas.get(at) || null;
    const name = unsafe(/\bname="([^"]*)"/.exec(tag)?.[1] || '');
    const page = resolve('xl/workbook.xml', bookLinks.get(/\br:id="([^"]*)"/.exec(tag)?.[1]) || '');
    const xmlOfPage = (await read(page)) || '';
    const breaks = readBreaks(xmlOfPage);
    const heights = readHeights(xmlOfPage);
    const link = /<(?:\w+:)?drawing\b[^>]*\br:id="([^"]*)"/.exec(xmlOfPage)?.[1];
    if (!link) {
      if (breaks || heights || area) found.set(name, { charts: [], pictures: [], breaks, heights, area });
      continue;
    }
    const drawing = resolve(page, (await linksOf(page)).get(link) || '');
    const links = await linksOf(drawing);
    const list = [];
    const pictures = [];
    const shapes = [];
    const widths = widthsOf(name);
    for (const [anchor] of ((await read(drawing)) || '').matchAll(/<(?:\w+:)?(oneCellAnchor|twoCellAnchor)\b[^]*?<\/(?:\w+:)?\1>/g)) {
      const id = /<(?:\w+:)?chart\b[^>]*\br:id="([^"]*)"/.exec(anchor)?.[1];
      const xml = id && (await read(resolve(drawing, links.get(id) || '')));
      const chart = xml && (xml.includes(CHART_EX) ? readChartEx(xml, text => placeOnSheet(named.get(text) || text, name)) : readChart(xml, name));
      if (chart)
        list.push({
          id: `chart-${list.length + 1}`,
          ...chart,
          place: readPlace(anchor, widths)
        });
      if (!/<(?:\w+:)?(?:graphicFrame|pic|AlternateContent)\b/.test(anchor) && /<(?:\w+:)?(?:sp|grpSp|cxnSp)\b/.test(anchor))
        shapes.push(...shapeRules.fromExcel(anchor, readPlace(anchor, widths)));
      const picture = /<(?:\w+:)?pic\b/.test(anchor) && /<a:blip\b[^>]*\br:embed="([^"]*)"/.exec(anchor)?.[1];
      if (!picture) continue;
      const file = resolve(drawing, links.get(picture) || '');
      const kind = KINDS_BY_ENDING[/\.(\w+)$/.exec(file)?.[1].toLowerCase()];
      const data = kind && (await zip.file(file)?.async('base64'));
      if (!data || data.length > room) {
        found.left += 1;
        continue;
      }
      room -= data.length;
      const label = /<(?:\w+:)?cNvPr\b([^>]*)>/.exec(anchor)?.[1] || '';
      pictures.push({
        id: `picture-${pictures.length + 1}`,
        name: unsafe(/\bdescr="([^"]*)"/.exec(label)?.[1] || /\bname="([^"]*)"/.exec(label)?.[1] || '').slice(0, 255),
        src: `data:image/${kind};base64,${data}`,
        place: readPlace(anchor, widths)
      });
    }
    const drawn = shapes.map((item, at) => ({ id: `shape-${at + 1}`, ...item }));
    if (list.length || pictures.length || drawn.length || breaks || heights || area) found.set(name, { charts: list, pictures, shapes: drawn, breaks, heights, area });
  }
  return found;
}

async function readCharts(buffer, widthsOf) {
  const drawings = await readDrawings(buffer, widthsOf);
  return new Map([...drawings].filter(([, { charts: list }]) => list.length).map(([name, { charts: list }]) => [name, list]));
}

module.exports = {
  mendPrintNames,
  addColumnBreaks,
  addLinks,
  addTheme,
  takeLinks,
  readDrawings,
  toExcelFormula,
  fromExcelFormula,
  prepareFormulas,
  writeExtras,
  readExtras,
  addCharts,
  readCharts,
  columnWidths,
  toExcelWidth
};
