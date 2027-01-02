// The Brightdesk Sheets window: ribbon, headings, sheet tabs and bottom bar, on top of the shared Brightdesk window.
// Loaded before app.js and shares its helpers. Nothing here runs on load.
/* global bringSheetLines, SHEET_CARE, SHEET_DRAW, SHEET_ANALYSIS, SHEET_VIEWS, SHEET_DATA, SHEET_OBJECTS, $, state, t, sheetWrap, activeDoc, currentSheetRange, selectedCellStyle, chosenWordsLook, applySelectedCellStyle, clearSelectedCellStyle, applySheetHistory, fillSelectedRangeDown, fillSelectedRangeRight, addSheetRow, addSheetColumn, insertColumnFormula, sortSheetColumn, toggleSheetAutoFilter, clearAllSheetFilters, selectedStructuredTable, createStructuredTable, renameStructuredTable, convertStructuredTableToRange, checkCurrentDocumentSpelling, changeSheetZoom, applySheetZoom, setCell, renderSheet, renderToolbar, cellNumeric, cellRaw, formattedCellValue, letter, jumpToSheetCell, storeDocuments, sheetNavigation, sheetRange, recordSheetHistory, persist, resetSheetSelection, updateSheetFormulaBar, setStatus, startSheetsMacros, addSheetsMacroTools */
/* exported startSheetsWindow, addSheetsRibbon, decorateSheetsGrid, updateSheetsStatus, SHEETS_WINDOW_ROWS, SHEETS_WINDOW_COLUMNS */

const SHEETS_WINDOW_ROWS = 50;
const SHEETS_WINDOW_COLUMNS = 26;
const SHEETS_FONTS = ['Inter', 'Roboto', 'Open Sans', 'IBM Plex Sans', 'Playfair Display', 'Archivo', 'Geist Mono', 'Carter One'];
const SHEETS_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const SHEETS_FILLS = [
  ['No fill', null],
  ['Soft green', '#EDF7F1'],
  ['Green', '#B7DFC8'],
  ['Soft yellow', '#FFF4CE'],
  ['Soft blue', '#DCE9FA'],
  ['Soft red', '#FADFDC'],
  ['Light grey', '#F1F3F5'],
  ['Dark green', '#12703F']
];
const SHEETS_COLOURS = [
  ['Automatic', null],
  ['Dark green', '#1E6847'],
  ['Navy', '#24334B'],
  ['Dark red', '#8A3434'],
  ['Blue', '#2B52C0'],
  ['Grey', '#5C5C66'],
  ['White', '#FFFFFF']
];
const SHEETS_FORMATS = [
  ['general', 'General'],
  ['number', 'Number'],
  ['currency', 'Currency'],
  ['percent', 'Percentage'],
  ['date', 'Date']
];
const SHEETS_FUNCTIONS = [
  ['SUM', 'Sum', 'Add the numbers'],
  ['AVERAGE', 'Average', 'The average of the numbers'],
  ['COUNT', 'Count numbers', 'How many cells hold a number'],
  ['COUNTA', 'Count filled', 'How many cells are not empty'],
  ['MIN', 'Smallest', 'The smallest number'],
  ['MAX', 'Largest', 'The largest number']
];

const SHEETS_TOTALS = [
  ['average', 'Average'],
  ['count', 'Count'],
  ['numbers', 'Numerical count', true],
  ['minimum', 'Minimum', true],
  ['maximum', 'Maximum', true],
  ['sum', 'Sum']
];

const sheetsTabName = id => ({ review: 'Review', developer: 'Developer', help: 'Help' })[id] || t(`ribbon.${id}`);

// Blank cells added only by looking around do not count as unsaved work.
function readSheetsForSaving() {
  const trim = cells => {
    const rows = (cells || []).map(row => row.slice(0, row.findLastIndex(value => value !== '') + 1));
    return rows.slice(0, rows.findLastIndex(row => row.length) + 1);
  };
  return JSON.stringify(state.docs, (key, value) => (key === 'cells' ? trim(value) : value));
}

const readWorkbookToPutAside = () => JSON.stringify(JSON.parse(readSheetsForSaving()).sheets);

function showWorkbook(workbook) {
  state.docs.sheets = workbookModel.normalizeWorkbook(workbook, defaults.sheets.cells);
  forgetSheetPlaces();
  resetSheetSelection();
  render();
}

function sheetsAsText() {
  const range = currentSheetRange();
  const cells = activeDoc().cells || [];
  const whole = range.cellCount === 1;
  const lines = [];
  for (let row = whole ? 0 : range.top; row <= (whole ? cells.length - 1 : range.bottom); row++) {
    const last = whole ? (cells[row]?.length || 0) - 1 : range.right;
    const line = [];
    for (let col = whole ? 0 : range.left; col <= last; col++) line.push(formattedCellValue(row, col));
    lines.push(line.join('\t').trimEnd());
  }
  return lines.join('\n').trimEnd();
}

function startSheetsWindow() {
  SHEET_TOOLS.begin();
  SHEET_CARE.begin();
  startSheetsMacros();
  const frame = window.BrightdeskFrame;
  const sheetsRibbon = {
    currentTab: () => state.ribbonTab,
    openTab: id => {
      state.ribbonTab = id;
      renderToolbar();
    }
  };
  frame.start({
    id: 'sheets',
    icon: 'assets/icons/sheets.svg',
    exportCaption: 'Save as Excel workbook…',
    exportItems: [
      {
        caption: 'File with a password',
        about: 'Locks a copy of the workbook, so only people with the password can open it.',
        drawing: 'pages',
        action: 'Lock',
        pick: () => SHEET_CARE.passwordDialog()
      }
    ],
    read: readSheetsForSaving,
    write: storeDocuments,
    scopes: () => [
      { id: 'sheet', caption: 'Print active sheet', note: activeDoc().extras?.area ? 'Print area' : 'Only the sheet that is open' },
      { id: 'workbook', caption: 'Print entire workbook', note: 'Every sheet that is not hidden' },
      { id: 'selection', caption: 'Print selection', note: 'Only the chosen cells' }
    ],
    chooseScope: id => {
      sheetsPrintArea = id;
    },
    scalings: [
      { id: 'none', caption: 'No scaling', note: 'Print at the actual size', drawing: 'onePage' },
      { id: 'sheet', caption: 'Fit sheet on one page', note: 'Shrink it to one page' },
      { id: 'columns', caption: 'Fit all columns on one page', note: 'Shrink it to one page wide' }
    ],
    chooseScaling: (id, choices) => {
      sheetsPrintPaper = id ? choices : null;
      sheetsPrintScaling = ['sheet', 'columns'].includes(id) ? { id, choices } : null;
    },
    paperChoices: SHEET_VIEWS.paperNow,
    keepPaperChoices: SHEET_VIEWS.keepPaper,
    facts: () => [
      ['Sheets', String(activeDoc().worksheets.length)],
      ['Open sheet', activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId)?.name || '']
    ],
    templates: {
      items: window.BrightdeskSheetsTemplates.items,
      build: window.BrightdeskSheetsTemplates.build,
      shape: '128 / 80',
      width: 250,
      first: 4,
      alwaysLight: true,
      // Templates someone imported. One opens as a new workbook, through the same checks as any Excel file.
      own: window.brightdesk.templates && {
        list: () => window.brightdesk.templates.list(),
        import: () => window.brightdesk.templates.import(),
        open: id => openFile(() => window.brightdesk.templates.open(id)),
        preview: id => window.brightdesk.templates.preview(id),
        remove: id => window.brightdesk.templates.remove(id),
        findOnline: () => window.brightdesk.templates.findOnline()
      }
    },
    documents: {
      store: 'brightdesk-sheets-documents',
      caption: 'Blank workbook',
      read: readWorkbookToPutAside,
      isBlank: text => {
        const { cells, worksheets } = JSON.parse(text);
        return [cells, ...worksheets.map(sheet => sheet.cells)].every(rows => rows.every(row => row.every(value => value === '')));
      },
      blank: () => showWorkbook(clone(defaults.sheets)),
      restore: text => showWorkbook(JSON.parse(text)),
      open: openFile
    },
    // Like Excel: the chosen cell is ready, so typing can start straight away.
    toWork: () => sheetWrap.querySelector(`input.grid-cell[data-row="${state.selectedCell.row}"][data-col="${state.selectedCell.col}"]`)?.focus({ preventScroll: true }),
    undo: () => applySheetHistory('undo'),
    redo: () => applySheetHistory('redo'),
    emailText: sheetsAsText,
    savePdf: async () => {
      const result = await window.brightdesk.exportPdf({
        title: $('doc-title').value
      });
      return result?.canceled !== true;
    },
    settings: [
      {
        title: 'View',
        group: 'Display',
        drawing: 'view',
        items: ['Show formulas', 'Gridlines', 'Formula bar'].map(caption => window.BrightdeskSettingsPages.fromRibbon(sheetsRibbon, 'view', caption))
      },
      sheetsDeveloperTab.setting()
    ],
    developerTab: sheetsDeveloperTab,
    ownRibbon: sheetsOwnRibbon,
    tabs: () => shownSheetsTabs().map(id => [id, sheetsTabName(id)]),
    currentTab: () => state.ribbonTab,
    openTab: id => {
      state.ribbonTab = id;
      renderToolbar();
    },
    renderRibbon: () => renderToolbar()
  });
  window.addEventListener('beforeprint', preparePrintedWork);
  window.addEventListener('afterprint', () => document.getElementById('sheets-print')?.remove());
  const selectAll = () => {
    const cells = activeDoc().cells || [];
    state.selectedRange = {
      top: 0,
      left: 0,
      bottom: Math.max(cells.length, 1) - 1,
      right: Math.max(1, ...cells.map(row => row.length)) - 1
    };
    decorateSheetsGrid();
  };
  sheetWrap.addEventListener('click', event => {
    const heading = event.target.closest('th');
    if (!heading) return;
    const rows = Math.max(SHEETS_WINDOW_ROWS, (activeDoc().cells || []).length);
    const row = heading.parentElement.dataset.row;
    const col = heading.cellIndex - 1;
    if (row !== undefined)
      chooseSheetsRange({
        top: Number(row),
        left: 0,
        bottom: Number(row),
        right: SHEETS_WINDOW_COLUMNS - 1
      });
    else if (col >= 0) chooseSheetsRange({ top: 0, left: col, bottom: rows - 1, right: col });
    else selectAll();
  });
  // Drag across cells to choose them.
  let dragged = false;
  sheetWrap.addEventListener('mouseover', event => {
    if (event.buttons !== 1 || !state.pendingMouseSelection || !event.target.matches('.grid-cell')) return;
    const { row, col } = event.target.dataset;
    const anchor = state.selectionAnchor;
    if (!dragged && Number(row) === anchor.row && Number(col) === anchor.col) return;
    dragged = true;
    state.selectedRange = sheetRange.rangeFromCells(anchor, { row: Number(row), col: Number(col) });
    decorateSheetsGrid();
  });
  document.addEventListener('mouseup', () => {
    if (!dragged) return;
    dragged = false;
    state.pendingMouseSelection = false;
    renderToolbar();
    updateSheetFormulaBar();
  });
  const check = frame.make('button', { type: 'button', id: 'sheets-enter', title: 'Enter' }, [frame.icon('check', 15)]);
  check.setAttribute('aria-label', 'Enter');
  check.addEventListener('click', () => $('formula-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  document.querySelector('.sheet-formula-symbol').before(check);
  addSheetTabStyles();
  const mode = frame.make('span', { id: 'sheets-mode', text: 'Ready' });
  $('sheet-status-selection').before(mode);
  followSheetsMode(mode);
  const sums = frame.make('span');
  sums.id = 'sheets-sums';
  sums.append(...SHEETS_TOTALS.map(([id]) => frame.make('span', { id: `sheets-total-${id}` })));
  $('sheet-status-selection').after(sums);
  const slider = frame.make('input', {
    type: 'range',
    min: 70,
    max: 160,
    step: 10,
    value: 100
  });
  slider.id = 'sheets-zoom';
  slider.setAttribute('aria-label', 'Zoom');
  slider.addEventListener('input', () => changeSheetZoom(Number(slider.value) - state.sheetZoom));
  $('sheet-zoom-out').after(slider);
  window.BrightdeskStatusMenu.attach({
    bar: $('sheet-status-bar'),
    key: 'sheets',
    locksAfter: $('sheet-status-selection'),
    items: [
      { id: 'mode', caption: 'Cell mode', parts: [mode], value: () => mode.textContent },
      { id: 'selection', caption: 'Selected cells', parts: [$('sheet-status-selection')], value: () => $('sheet-status-selection').textContent },
      {},
      { id: 'caps', caption: 'Caps Lock', lock: 'CapsLock', off: true },
      { id: 'num', caption: 'Num Lock', lock: 'NumLock', off: true },
      { id: 'scroll', caption: 'Scroll Lock', lock: 'ScrollLock', off: true },
      {},
      ...SHEETS_TOTALS.map(([id, caption, off]) => ({
        id,
        caption,
        off,
        parts: [$(`sheets-total-${id}`)],
        value: () => $(`sheets-total-${id}`).textContent.replace(/^.*: /, '')
      })),
      {},
      { id: 'slider', caption: 'Zoom slider', parts: [$('sheet-zoom-out'), slider, $('sheet-zoom-in')] },
      { id: 'zoom', caption: 'Zoom', parts: [$('sheet-zoom-reset')], value: () => $('sheet-zoom-value').textContent }
    ]
  });
}

// Excel's words for what typing will do now: Ready, Enter or Edit.
function followSheetsMode(place) {
  const isCell = target => target.matches?.('.grid-cell') || target.id === 'formula-input';
  // Kept here, because the bottom bar shows the word in the chosen language.
  let now = 'Ready';
  const say = word => {
    now = word;
    place.textContent = word;
  };
  document.addEventListener('input', event => {
    if (isCell(event.target) && now === 'Ready') say('Enter');
  });
  document.addEventListener('dblclick', event => isCell(event.target) && say('Edit'));
  document.addEventListener('focusin', () => say(document.activeElement.id === 'formula-input' ? 'Edit' : 'Ready'));
  document.addEventListener('focusout', event => isCell(event.target) && say('Ready'));
  document.addEventListener('keydown', event => {
    if (!isCell(event.target)) return;
    if (event.key === 'F2') say('Edit');
    if (event.key === 'Enter' || event.key === 'Escape') say('Ready');
  });
}

// Paper and PDF show the filled cells, without the window, headings or empty rows.
let sheetsPrintArea = null;
let sheetsPaperRules = null;

// The words above and below each page are rules for the paper. The window never shows them.
function setPaperWords() {
  if (!sheetsPaperRules) {
    sheetsPaperRules = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheetsPaperRules];
  }
  const doc = activeDoc();
  const now = new Date();
  sheetsPaperRules.replaceSync(
    window.BrightdeskSheetPaper.toCss(doc.extras?.marks, {
      date: now.toLocaleDateString(),
      time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      file: doc.title || '',
      sheet: doc.worksheets.find(sheet => sheet.id === doc.activeWorksheetId)?.name || ''
    })
  );
}

// Makes the printed sheet smaller, never larger, until it fits on one page or on the width of one page.
let sheetsPrintScaling = null;
// The paper chosen on the Print page. A whole workbook is printed on it, whatever paper each sheet has.
let sheetsPrintPaper = null;
function shrinkPrintedSheet(paper, { id, choices }) {
  const { PAPERS, MARGINS } = window.BrightdeskPrintSettings;
  const [, narrow, long] = PAPERS[choices.paper];
  const [width, height] = (choices.landscape ? [long, narrow] : [narrow, long]).map(size => (size / 25.4) * 96);
  const [, upright, sideways] = MARGINS[choices.margins] || [];
  const { top, bottom, left, right } = choices.margins === 'custom' ? choices.ownMargins : { top: upright, bottom: upright, left: sideways, right: sideways };
  paper.hidden = false;
  paper.classList.add('is-measured');
  paper.style.width = 'max-content';
  const natural = paper.getBoundingClientRect();
  let scale = Math.min(1, (width - (left + right) * 96) / natural.width);
  if (id === 'sheet') scale = Math.min(scale, (height - (top + bottom) * 96) / natural.height);
  paper.hidden = true;
  paper.classList.remove('is-measured');
  paper.style.width = '';
  // A hair smaller, so that rounding never pushes the last line to a new page.
  if (scale < 1) paper.style.zoom = String(Math.max(0.1, scale * 0.99));
}

const SHEET_HEADING_WIDTH = 44;
const printedHeading = text => Object.assign(document.createElement('th'), { textContent: text });
function preparePrintedSheet() {
  document.getElementById('sheets-print')?.remove();
  setPaperWords();
  const paper = document.createElement('div');
  paper.id = 'sheets-print';
  paper.hidden = true;
  const cells = activeDoc().cells || [];
  const filled = (row, col) => {
    const style = cellFormatting.normalizeCellStyle(activeDoc().styles?.[sheetNavigation.formatCellAddress(row, col)]);
    return cellRaw(row, col) !== '' || Boolean(style.fill || style.border);
  };
  const lastColumn = cells.map((line, row) => line.findLastIndex((value, col) => filled(row, col)));
  // The print area is kept with the sheet. Chosen cells go before it, as in Excel.
  const area = activeDoc().extras?.area;
  const isSelection = sheetsPrintArea === 'selection';
  const chosen = isSelection ? currentSheetRange() : area;
  const top = chosen ? chosen.top : 0;
  const left = chosen ? chosen.left : 0;
  const bottom = chosen ? chosen.bottom : lastColumn.findLastIndex(col => col >= 0);
  const right = chosen ? chosen.right : Math.max(-1, ...lastColumn);
  const merges = activeDoc().extras?.merges || [];
  const titles = activeDoc().extras?.titles || { rows: 0, columns: 0 };
  const visible = visibleSheetRowIndexes();
  const rowHeights = sheetRowHeightsNow();
  const shown = visible.filter(row => row >= top && row <= bottom);
  // Title rows come back on every page. With chosen cells they come along too.
  const heads = visible.filter(row => row < titles.rows);
  // Every part between two column breaks is a table of its own, on pages of its own.
  // Breaks are left out when the sheet has to fit on the page.
  const breaks = (!sheetsPrintScaling && activeDoc().extras?.breaks) || { rows: [], columns: [] };
  // Columns keep the width they have on screen. Columns that do not fit across the page
  // go on pages of their own, as in Excel, unless the sheet has to fit on the page.
  const widthOf = sheetColumnWidths();
  const isShownColumn = col => !window.BrightdeskSheetGroups.isHidden(activeDoc().extras?.groups, 'column', col);
  const titleColumns = Array.from({ length: titles.columns }, (_, col) => col).filter(isShownColumn);
  const titleWidth = titleColumns.reduce((sum, col) => sum + widthOf(col), 0);
  // Letters above the columns and numbers beside the rows, when they are asked for.
  const besides = SHEET_VIEWS.paperNow().headings ? SHEET_HEADING_WIDTH : 0;
  const pageWidth = sheetsPrintScaling ? Infinity : printableSheetWidth(sheetsPrintPaper || undefined) - besides;
  const cuts = sheetPrintCuts({ left, right, breaks: breaks.columns, titleColumns: titles.columns, titleWidth, pageWidth, widthOf, isShownColumn });
  for (let at = 0; at + 1 < cuts.length; at += 1) paper.append(drawPart(cuts[at], cuts[at + 1] - 1, at > 0));
  function drawPart(from, to, isNext) {
    const table = document.createElement('table');
    table.dataset.columns = `${from}-${to}`;
    if (isNext) table.style.breakBefore = 'page';
    const parts = Array.from({ length: to - from + 1 }, (_, at) => from + at).filter(isShownColumn);
    const columns = [...(from >= titles.columns && from > left ? titleColumns : []), ...parts];
    const group = table.appendChild(document.createElement('colgroup'));
    if (besides) group.appendChild(document.createElement('col')).style.width = `${besides}px`;
    columns.forEach(col => (group.appendChild(document.createElement('col')).style.width = `${widthOf(col)}px`));
    table.style.tableLayout = 'fixed';
    table.style.width = `${columns.reduce((sum, col) => sum + widthOf(col), besides)}px`;
    if (besides) {
      const names = table.createTHead().insertRow();
      names.append(document.createElement('th'), ...columns.map(col => printedHeading(sheetNavigation.formatCellAddress(0, col).replace(/\d+$/, ''))));
    }
    const body = shown.filter(row => row >= titles.rows);
    if (heads.length && body.length) {
      const head = table.createTHead();
      heads.forEach(row => drawLine(head, row, from, to, false));
    }
    const lines = body.length ? body : shown;
    lines.forEach((row, index) =>
      drawLine(table, row, from, to, index > 0 && breaks.rows.some(line => line === row || (line < row && line > lines[index - 1])))
    );
    return table;
  }
  function drawLine(table, row, from, to, isNewPage) {
    const line = (table.tagName === 'THEAD' ? table : table.tBodies[0] || table.createTBody()).insertRow();
    line.dataset.row = row;
    if (besides) line.append(printedHeading(String(row + 1)));
    if (rowHeights.has(row)) line.style.height = `${rowHeights.get(row)}px`;
    if (isNewPage) line.style.breakBefore = 'page';
    // A part after a break between columns begins with the title columns.
    if (from >= titles.columns && from > left) drawCells(line, row, 0, titles.columns - 1);
    drawCells(line, row, from, to);
  }
  function drawCells(line, row, from, to) {
    for (let col = from; col <= to; col++) {
      if (window.BrightdeskSheetGroups.isHidden(activeDoc().extras?.groups, 'column', col)) continue;
      const merged = window.BrightdeskSheetExtras.mergeAt(merges, row, col);
      if (merged && (row !== Math.max(merged.top, row < titles.rows ? (heads[0] ?? 0) : shown[0]) || col !== Math.max(merged.left, from))) continue;
      const cell = line.insertCell();
      if (merged) {
        cell.colSpan = Math.min(merged.right, to) - col + 1;
        cell.rowSpan = shown.filter(item => item >= row && item <= merged.bottom).length;
      }
      const isBox = (activeDoc().extras?.checks || []).some(range => window.BrightdeskSheetExtras.holds(range, row, col));
      if (isBox)
        cell.append(Object.assign(document.createElement('span'), { className: `print-check${/^true$/i.test(formattedCellValue(row, col)) ? ' is-on' : ''}` }));
      else cell.textContent = formattedCellValue(row, col);
      applyCellVisualStyle(cell, row, col);
      cell.classList.toggle('has-border', cell.style.outline !== '');
      cell.style.outline = '';
    }
  }
  // With a print area, only what lies on it is printed.
  const shownRows = new Set(visible);
  const heightOf = row => rowHeights.get(row) ?? 22;
  const isPrinted = place => !area || window.BrightdeskSheetPaper.isOnArea(place, area, { widthOf, heightOf, isShownRow: row => row >= cells.length || shownRows.has(row), isShownColumn });
  if (!isSelection) paper.append(...SHEET_TOOLS.chartsForPaper(isPrinted), ...SHEET_OBJECTS.picturesForPaper(isPrinted), ...SHEET_DRAW.shapesForPaper(isPrinted));
  document.body.append(paper);
  if (sheetsPrintScaling) shrinkPrintedSheet(paper, sheetsPrintScaling);
}

// Paper for the open sheet, or for every sheet of the workbook, one after another.
function preparePrintedWork() {
  if (sheetsPrintArea !== 'workbook') {
    withSheetCalculator(preparePrintedSheet);
    return;
  }
  const doc = activeDoc();
  const open = doc.activeWorksheetId;
  const ids = doc.worksheets.filter(sheet => !sheet.hidden).map(sheet => sheet.id);
  const chosen = sheetsPrintScaling;
  const papers = [];
  try {
    for (const id of ids) {
      workbookModel.activateWorksheet(doc, id);
      // Each sheet keeps its own fit. The one that is open follows the Print page.
      const { scaling } = SHEET_VIEWS.paperNow();
      if (id === open) sheetsPrintScaling = chosen;
      else sheetsPrintScaling = scaling === 'none' ? null : { id: scaling, choices: sheetsPrintPaper || SHEET_VIEWS.paperNow() };
      withSheetCalculator(preparePrintedSheet);
      const paper = document.getElementById('sheets-print');
      paper.remove();
      // An empty sheet takes no paper, as in Excel.
      if (paper.querySelector('td, figure')) papers.push(paper);
    }
  } finally {
    sheetsPrintScaling = chosen;
    workbookModel.activateWorksheet(doc, open);
  }
  setPaperWords();
  const whole = document.createElement('div');
  whole.id = 'sheets-print';
  whole.hidden = true;
  papers.forEach((paper, at) => {
    paper.removeAttribute('id');
    paper.hidden = false;
    if (at) paper.style.breakBefore = 'page';
  });
  whole.append(...papers);
  document.body.append(whole);
}

function chooseSheetsRange(range) {
  state.selectedCell = { row: range.top, col: range.left };
  state.selectionAnchor = { ...state.selectedCell };
  state.selectedRange = range;
  decorateSheetsGrid();
  renderToolbar();
  updateSheetFormulaBar();
}

/* ---------- rows and columns ---------- */
// Works on every row or column the chosen cells touch. Formulas on all sheets follow their cells.
function changeSheetLines(change, kind) {
  const range = currentSheetRange();
  const at = kind === 'row' ? range.top : range.left;
  const count = kind === 'row' ? range.rowCount : range.columnCount;
  try {
    workbookModel.syncActiveWorksheet(activeDoc());
    const worksheets = BrightdeskSheetStructure.changeLines(
      { ...activeDoc(), worksheets: JSON.parse(readWorkbookToPutAside()).worksheets },
      { change, kind, at, count }
    );
    recordSheetHistory();
    activeDoc().worksheets = worksheets;
    const sheet = worksheets.find(item => item.id === activeDoc().activeWorksheetId);
    if (activeDoc().formulaDefinitions)
      activeDoc().formulaDefinitions = window.BrightdeskSheetNames.moveLines(activeDoc().formulaDefinitions, sheet.name, { change, kind, at, count });
    ['cells', 'styles', 'tables', 'autoFilter'].forEach(part => (activeDoc()[part] = sheet[part]));
    if (sheet.extras) activeDoc().extras = sheet.extras;
    else delete activeDoc().extras;
    persist();
    renderSheet();
    chooseSheetsRange({ top: range.top, left: range.left, bottom: range.bottom, right: range.right });
    bringSheetLines([range.top]);
    $('sheet-wrap').querySelector(`input[data-row="${range.top}"][data-col="${range.left}"]`)?.focus({ preventScroll: true });
    const name = count === 1 ? kind : `${kind}s`;
    window.BrightdeskFrame.showMessage(`${change === 'insert' ? 'Inserted' : 'Deleted'} ${count} ${name}`);
  } catch (error) {
    window.BrightdeskFrame.showMessage(error.message);
  }
}

// Shows what was typed in every cell instead of the answers, so a formula can be checked.
let sheetsShowFormulas = false;
function toggleSheetFormulas() {
  sheetsShowFormulas = !sheetsShowFormulas;
  renderSheet();
  renderToolbar();
}

/* ---------- grid and bottom bar ---------- */
// Columns grow to show long words, up to a limit. Gives the width of each column in pixels.
function sheetColumnWidths() {
  const widths = [];
  const { mergeAt } = window.BrightdeskSheetExtras;
  const merges = activeDoc().extras?.merges;
  (activeDoc().cells || []).forEach((line, row) =>
    line.forEach((value, col) => {
      // A title over several columns does not make the first one wide.
      if (value !== '' && !mergeAt(merges, row, col)) widths[col] = Math.max(widths[col] || 0, formattedCellValue(row, col).length);
    })
  );
  return col => Math.min(280, Math.max(84, (widths[col] || 0) * 8.6 + 14));
}

function fitSheetsColumns() {
  const widthOf = sheetColumnWidths();
  sheetWrap.querySelectorAll('thead th').forEach((heading, index) => {
    if (!index) return;
    heading.style.minWidth = `${widthOf(index - 1)}px`;
  });
}

// Where the printed sheet is cut between columns: at each page break, and wherever the next
// column would no longer fit across the page. Every part after the first repeats the title columns.
function sheetPrintCuts({ left, right, breaks, titleColumns, titleWidth, pageWidth, widthOf, isShownColumn }) {
  const cuts = [left, ...breaks.filter(col => col > left && col <= right), right + 1];
  for (let at = 0; at + 1 < cuts.length; at += 1) {
    const from = cuts[at];
    let used = from >= titleColumns && from > left ? titleWidth : 0;
    for (let col = from; col < cuts[at + 1]; col += 1) {
      if (!isShownColumn(col)) continue;
      if (col > from && used + widthOf(col) > pageWidth) {
        cuts.splice(at + 1, 0, col);
        break;
      }
      used += widthOf(col);
    }
  }
  return cuts;
}

// How wide the printed part of a page is, in pixels, on the paper chosen for this sheet.
function printableSheetWidth(choices = SHEET_VIEWS.paperNow()) {
  const { PAPERS, MARGINS } = window.BrightdeskPrintSettings;
  const [, narrow, long] = PAPERS[choices.paper] || PAPERS.A4;
  const [, , sideways] = MARGINS[choices.margins] || MARGINS.normal;
  const sides = choices.margins === 'custom' && choices.ownMargins ? choices.ownMargins.left + choices.ownMargins.right : sideways * 2;
  return ((choices.landscape ? long : narrow) / 25.4) * 96 - sides * 96;
}

// Shows which cells of one row are chosen.
function showChosenSheetLine(line) {
  const range = currentSheetRange();
  const row = Number(line.dataset.row);
  const inRows = row >= range.top && row <= range.bottom;
  line.cells[0].classList.toggle('is-chosen', inRows);
  [...line.cells].slice(1).forEach((cell, col) => {
    const chosen = inRows && col >= range.left && col <= range.right;
    cell.classList.toggle('edge-top', chosen && row === range.top);
    cell.classList.toggle('edge-bottom', chosen && row === range.bottom);
    cell.classList.toggle('edge-left', chosen && col === range.left);
    cell.classList.toggle('edge-right', chosen && col === range.right);
    const input = cell.querySelector('.grid-cell');
    input.classList.toggle('in-selected-range', chosen);
    input.setAttribute('aria-selected', String(chosen));
    input.classList.toggle('is-active-cell', row === state.selectedCell.row && col === state.selectedCell.col);
  });
}

function decorateSheetsGrid() {
  fitSheetsColumns();
  const range = currentSheetRange();
  sheetWrap
    .querySelectorAll('thead th')
    .forEach((heading, index) => heading.classList.toggle('is-chosen', index - 1 >= range.left && index - 1 <= range.right));
  sheetWrap.querySelectorAll('tbody tr').forEach(showChosenSheetLine);
  SHEET_TOOLS.afterChoosing();
  updateSheetsStatus();
}

function updateSheetsStatus() {
  const place = $('sheets-sums');
  if (!place) return;
  $('sheets-zoom').value = String(state.sheetZoom);
  const range = currentSheetRange();
  const bottom = Math.min(range.bottom, (activeDoc().cells || []).length - 1);
  let filled = 0;
  const numbers = [];
  for (let row = range.top; row <= bottom; row++) {
    for (let col = range.left; col <= range.right; col++) {
      if (cellRaw(row, col) === '') continue;
      filled++;
      const value = String(cellNumeric(row, col) ?? '').trim();
      if (value !== '' && Number.isFinite(Number(value))) numbers.push(Number(value));
    }
  }
  const show = value => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  const sum = numbers.reduce((total, value) => total + value, 0);
  const several = filled > 1;
  const counted = several && numbers.length > 0;
  const totals = {
    average: counted && show(sum / numbers.length),
    count: several && String(filled),
    numbers: several && String(numbers.length),
    minimum: counted && show(numbers.reduce((low, value) => Math.min(low, value))),
    maximum: counted && show(numbers.reduce((high, value) => Math.max(high, value))),
    sum: counted && show(sum)
  };
  SHEETS_TOTALS.forEach(([id, caption]) => {
    $(`sheets-total-${id}`).textContent = totals[id] ? `${caption}: ${totals[id]}` : '';
  });
}

/* ---------- commands ---------- */
async function useSheetsClipboard(command) {
  const { row, col } = state.selectedCell;
  bringSheetLines([row]);
  const cell = sheetWrap.querySelector(`input[data-row="${row}"][data-col="${col}"]`);
  const range = state.selectedRange;
  if (document.activeElement !== cell) cell?.focus({ preventScroll: true });
  state.selectedRange = range;
  decorateSheetsGrid();
  await window.brightdesk.useClipboard(command);
}

function startSheetsFormula(name) {
  const formula = $('formula-input');
  formula.focus();
  formula.value = `=${name}()`;
  formula.setSelectionRange(formula.value.length - 1, formula.value.length - 1);
  formula.dispatchEvent(new Event('input', { bubbles: true }));
}

function typeSheetsPhrase(phrase) {
  const { row, col } = state.selectedCell;
  if (phrase.command) {
    jumpToSheetCell(sheetNavigation.formatCellAddress(row + 1, col));
    return;
  }
  const words = phrase.text.replace(/[.。]$/, '');
  // Other languages write 3,5 and 1.234 differently from English, so only whole numbers are read as numbers there.
  const english = document.querySelector('#bd-dictation select')?.value === 'en';
  const number = english ? words.replace(/,/g, '') : words;
  const isNumber = (english ? /^-?\d+(?:\.\d+)?$/ : /^-?\d+$/).test(number);
  const now = cellRaw(row, col);
  setCell(row, col, now ? `${now}${window.BrightdeskSpeechSegmenter.spaceBefore(String(now), words)}${words}` : isNumber ? number : words);
  renderSheet();
}

function findInSheet() {
  const frame = window.BrightdeskFrame;
  const words = frame.make('input', { type: 'text' });
  const swap = frame.make('input', { type: 'text' });
  const places = needle =>
    (activeDoc().cells || []).flatMap((line, row) => line.flatMap((value, col) => (String(value).toLowerCase().includes(needle) ? [{ row, col }] : [])));
  const replaceAll = frame.make('button', {
    type: 'button',
    text: 'Replace all'
  });
  const box = frame.dialog({
    title: 'Find and replace',
    content: [frame.make('label', {}, ['Find', words]), frame.make('label', {}, ['Replace with', swap]), replaceAll],
    action: 'Find next',
    onAction: () => {
      const needle = words.value.trim().toLowerCase();
      const found = places(needle);
      if (!needle || !found.length) return 'Nothing matches that.';
      const { row, col } = state.selectedCell;
      const next = found.find(place => place.row > row || (place.row === row && place.col > col)) || found[0];
      jumpToSheetCell(sheetNavigation.formatCellAddress(next.row, next.col));
      return `Found in ${found.length} cell${found.length === 1 ? '' : 's'}. Now at ${sheetNavigation.formatCellAddress(next.row, next.col)}.`;
    }
  });
  replaceAll.addEventListener('click', () => {
    const needle = words.value.trim();
    const found = needle ? places(needle.toLowerCase()) : [];
    if (found.length) {
      recordSheetHistory();
      const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      found.forEach(({ row, col }) => {
        activeDoc().cells[row][col] = String(activeDoc().cells[row][col]).replace(pattern, () => swap.value);
      });
      persist();
      renderSheet();
    }
    box.querySelector('.bd-problem').textContent = `${found.length} cell${found.length === 1 ? '' : 's'} changed.`;
  });
  words.focus();
}

/* ---------- ribbon ---------- */
function addSheetsHomeRibbon(toolbar) {
  const { tool, group, stack, choice, menu } = window.BrightdeskFrame;
  // The chosen characters' look, or the look waiting at the cursor, over the cell's own.
  const style = { ...selectedCellStyle(), ...(chosenWordsLook() || {}) };
  const clipboard = group(toolbar, 'Clipboard');
  tool(clipboard, {
    icon: 'paste',
    caption: 'Paste',
    size: 'large',
    action: () => useSheetsClipboard('paste')
  });
  const clips = stack(clipboard);
  tool(clips, {
    icon: 'cut',
    caption: 'Cut',
    size: 'small',
    action: () => useSheetsClipboard('cut')
  });
  tool(clips, {
    icon: 'copy',
    caption: 'Copy',
    size: 'small',
    action: () => useSheetsClipboard('copy')
  });
  tool(clips, {
    icon: 'eraser',
    caption: 'Clear formats',
    size: 'small',
    action: clearSelectedCellStyle
  });

  const font = stack(group(toolbar, 'Font'), 'bd-rows');
  const top = stack(font, 'bd-row');
  // The shared font list finds these two by this name, because their labels change with the language.
  choice(top, {
    caption: 'Font',
    width: 128,
    choices: [...new Set([style.fontFamily || 'Inter', ...SHEETS_FONTS])].map(name => [name, name]),
    value: style.fontFamily || 'Inter',
    pick: value => applySelectedCellStyle({ fontFamily: value })
  }).dataset.fontMenu = 'font';
  const size = style.fontSize || 11;
  choice(top, {
    caption: 'Font size',
    width: 76,
    choices: [...new Set([...SHEETS_SIZES, size])].sort((a, b) => a - b).map(value => [String(value), String(value)]),
    value: String(size),
    pick: value => applySelectedCellStyle({ fontSize: Number(value) })
  }).dataset.fontMenu = 'size';
  // Chosen characters of the words being written grow or shrink from their own size.
  const step = direction => {
    const now = chosenWordsLook()?.fontSize || size;
    const next = direction > 0 ? SHEETS_SIZES.find(value => value > now) : SHEETS_SIZES.findLast(value => value < now);
    if (next) applySelectedCellStyle({ fontSize: next });
  };
  tool(top, { mark: 'A+', caption: 'Larger text', action: () => step(1) });
  tool(top, {
    mark: 'A−',
    markClass: 'is-small',
    caption: 'Smaller text',
    action: () => step(-1)
  });
  const low = stack(font, 'bd-row');
  [
    ['B', 'Bold', 'bold'],
    ['I', 'Italic', 'italic'],
    ['U', 'Underline', 'underline'],
    ['ab', 'Strikethrough', 'strike']
  ].forEach(([mark, caption, key]) =>
    tool(low, {
      mark,
      markClass: `is-${key}`,
      caption,
      pressed: style[key] === true,
      action: () => applySelectedCellStyle({ [key]: !selectedCellStyle()[key] })
    })
  );
  tool(low, {
    icon: 'borders',
    caption: 'Borders',
    pressed: style.border === 'all',
    action: () =>
      applySelectedCellStyle({
        border: selectedCellStyle().border ? null : 'all'
      })
  });
  const paint = (caption, colours, key) => button =>
    menu(
      button,
      caption,
      colours.map(([name, value]) => ({
        caption: name,
        swatch: value,
        pick: () => applySelectedCellStyle({ [key]: value })
      })),
      'bd-menu-colours'
    );
  tool(low, {
    icon: 'fill',
    caption: 'Fill colour',
    action: paint('Fill colour', SHEETS_FILLS, 'fill')
  });
  tool(low, {
    mark: 'A',
    markClass: 'is-coloured',
    caption: 'Text colour',
    action: paint('Text colour', SHEETS_COLOURS, 'color')
  });

  const alignment = stack(group(toolbar, 'Alignment'), 'bd-row');
  [
    ['alignLeft', 'Align left', 'left'],
    ['alignCentre', 'Centre', 'center'],
    ['alignRight', 'Align right', 'right']
  ].forEach(([icon, caption, value]) =>
    tool(alignment, {
      icon,
      caption,
      pressed: style.align === value,
      action: () =>
        applySelectedCellStyle({
          align: selectedCellStyle().align === value ? null : value
        })
    })
  );
  SHEET_TOOLS.buttons.merge(alignment);

  const number = stack(group(toolbar, 'Number'), 'bd-rows');
  choice(number, {
    caption: 'Number format',
    width: 112,
    choices: SHEETS_FORMATS,
    value: style.numberFormat,
    pick: value => applySelectedCellStyle({ numberFormat: value })
  });
  const formats = stack(number, 'bd-row');
  [
    ['$', 'Currency', 'currency'],
    ['%', 'Percentage', 'percent'],
    [',', 'Number with commas', 'number']
  ].forEach(([mark, caption, value]) =>
    tool(formats, {
      mark,
      caption,
      pressed: style.numberFormat === value,
      action: () =>
        applySelectedCellStyle({
          numberFormat: selectedCellStyle().numberFormat === value ? 'general' : value
        })
    })
  );

  const styles = group(toolbar, 'Styles');
  SHEET_TOOLS.buttons.rules(styles);
  tool(styles, {
    icon: 'table',
    caption: 'Format as table',
    size: 'large',
    action: createStructuredTable
  });

  const cells = stack(group(toolbar, 'Cells'));
  tool(cells, {
    icon: 'rowAdd',
    caption: 'Insert',
    size: 'small',
    menu: true,
    hint: 'Insert rows or columns beside the chosen cells',
    action: button =>
      window.BrightdeskFrame.menu(button, 'Insert', [
        { caption: 'Insert rows above', pick: () => changeSheetLines('insert', 'row') },
        { caption: 'Insert columns on the left', pick: () => changeSheetLines('insert', 'column') },
        { caption: 'Insert a new sheet', pick: () => addSheetAt(activeDoc().worksheets.length) }
      ])
  });
  tool(cells, {
    icon: 'trash',
    caption: 'Delete',
    size: 'small',
    menu: true,
    hint: 'Delete the rows or columns of the chosen cells',
    action: button =>
      window.BrightdeskFrame.menu(button, 'Delete', [
        { caption: 'Delete rows', pick: () => changeSheetLines('delete', 'row') },
        { caption: 'Delete columns', pick: () => changeSheetLines('delete', 'column') }
      ])
  });

  const editing = group(toolbar, 'Editing');
  const sums = stack(editing);
  tool(sums, {
    icon: 'sum',
    caption: 'AutoSum',
    size: 'small',
    action: () => insertColumnFormula('SUM')
  });
  tool(sums, {
    icon: 'fillDown',
    caption: 'Fill down',
    size: 'small',
    action: fillSelectedRangeDown
  });
  tool(sums, {
    icon: 'fillRight',
    caption: 'Fill right',
    size: 'small',
    action: fillSelectedRangeRight
  });
  tool(editing, {
    icon: 'sort',
    caption: 'Sort & filter',
    size: 'large',
    menu: true,
    action: button => menu(button, 'Sort and filter', sheetsSortChoices())
  });
  tool(editing, {
    icon: 'find',
    caption: 'Find',
    hint: 'Find and replace',
    size: 'large',
    action: findInSheet
  });

  window.BrightdeskDictation.addTool(group(toolbar, 'Voice'), typeSheetsPhrase);
}

const sheetsSortChoices = () => [
  { caption: 'Sort A to Z', pick: () => sortSheetColumn(false) },
  { caption: 'Sort Z to A', pick: () => sortSheetColumn(true) },
  {
    caption: activeDoc().autoFilter?.enabled ? 'Turn filters off' : 'Filter',
    pick: toggleSheetAutoFilter
  },
  { caption: 'Advanced filter…', pick: () => SHEET_ANALYSIS.advancedFilter() },
  { caption: 'Show all rows', pick: showEverySheetRow }
];
function showEverySheetRow() {
  if (SHEET_ANALYSIS.hasHiddenRows()) SHEET_ANALYSIS.showAllRows();
  if (Object.keys(activeDoc().autoFilter?.filters || {}).length) clearAllSheetFilters();
}

function addSheetsRibbon(toolbar, tab) {
  const { tool, group, stack, menu, addAppearance, make, email } = window.BrightdeskFrame;
  const large = (place, icon, caption, action, more = {}) => tool(place, { icon, caption, size: 'large', action, ...more });
  const table = selectedStructuredTable();
  if (tab === 'insert') {
    const tables = group(toolbar, 'Tables');
    large(tables, 'table', 'Table', createStructuredTable, {
      hint: 'Make a table from the chosen cells'
    });
    SHEET_TOOLS.buttons.pivot(tables);
    SHEET_TOOLS.buttons.insert(toolbar);
    const cells = group(toolbar, 'Cells');
    large(cells, 'rowAdd', 'Rows', addSheetRow);
    large(cells, 'columnAdd', 'Columns', addSheetColumn);
    SHEET_VIEWS.buttons.cells(cells);
    SHEET_CARE.buttons.link(toolbar);
    const text = group(toolbar, 'Text');
    const write = value => {
      setCell(state.selectedCell.row, state.selectedCell.col, value);
      renderSheet();
    };
    large(text, 'calendar', 'Date', () => {
      const now = new Date();
      write(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
      applySelectedCellStyle({ numberFormat: 'date' });
    });
    large(
      text,
      'symbol',
      'Symbol',
      button =>
        menu(
          button,
          'Symbols',
          [...'©®™€£¥°±×÷≈≠≤≥½¼¾✓★→←↑↓•'].map(sign => ({
            caption: sign,
            pick: () => write(cellRaw(state.selectedCell.row, state.selectedCell.col) + sign)
          })),
          'bd-menu-symbols'
        ),
      { menu: true }
    );
  } else if (tab === 'formulas') {
    const library = group(toolbar, 'Function library');
    SHEET_TOOLS.buttons.functions(library);
    large(
      library,
      'sum',
      'AutoSum',
      button =>
        menu(
          button,
          'AutoSum',
          ['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX'].map(name => ({
            caption: name,
            pick: () => insertColumnFormula(name)
          }))
        ),
      { menu: true }
    );
    SHEETS_FUNCTIONS.forEach(([name, caption, hint]) => large(library, 'function', caption, () => startSheetsFormula(name), { hint: `${name}: ${hint}` }));
    SHEET_DATA.buttons.names(toolbar);
    SHEET_OBJECTS.buttons.trace(toolbar);
  } else if (tab === 'data') {
    SHEET_DATA.buttons.getData(toolbar);
    const sort = group(toolbar, 'Sort & filter');
    const order = stack(sort);
    const line = (icon, caption, action, more = {}) => tool(order, { icon, caption, size: 'small', action, ...more });
    line('sort', 'A to Z', () => sortSheetColumn(false), {
      hint: 'Sort this column A to Z'
    });
    line('sort', 'Z to A', () => sortSheetColumn(true), {
      hint: 'Sort this column Z to A'
    });
    large(sort, 'filter', 'Filter', toggleSheetAutoFilter, {
      pressed: activeDoc().autoFilter?.enabled === true
    });
    line('eraser', 'Show all rows', showEverySheetRow, {
      disabled: !Object.keys(activeDoc().autoFilter?.filters || {}).length && !SHEET_ANALYSIS.hasHiddenRows()
    });
    SHEET_ANALYSIS.buttons.filter(sort);
    const tables = group(toolbar, 'Table');
    const lines = stack(tables);
    const small = (icon, caption, action, more = {}) => tool(lines, { icon, caption, size: 'small', action, ...more });
    small('table', 'Format as table', createStructuredTable);
    small('rename', 'Rename table', renameStructuredTable, { disabled: !table });
    small('grid', 'Back to cells', convertStructuredTableToRange, { disabled: !table, hint: 'Keep the data and turn the table off' });
    SHEET_TOOLS.buttons.data(toolbar);
  } else if (tab === 'review') {
    const proofing = group(toolbar, 'Proofing');
    large(proofing, 'proofing', 'Spelling', checkCurrentDocumentSpelling, {
      disabled: !state.installedDictionaries.length,
      hint: state.installedDictionaries.length ? 'Check the spelling of this sheet' : 'No spelling dictionary is installed'
    });
    large(group(toolbar, 'Language'), 'language', 'Languages', () => $('manage-languages').click());
    SHEET_CARE.buttons.access(toolbar);
    SHEET_TOOLS.buttons.review(toolbar);
    const share = group(toolbar, 'Email');
    large(share, 'email', 'Email text', () => email(false), {
      hint: 'Open your email program with the chosen cells as text'
    });
    large(share, 'emailFile', 'Email as PDF', () => email(true), {
      hint: 'Save a PDF, then open your email program so you can attach it'
    });
  } else if (tab === 'view') {
    addAppearance(toolbar);
    const zoom = group(toolbar, 'Zoom');
    large(zoom, 'zoomOut', 'Zoom out', () => changeSheetZoom(-10));
    large(zoom, 'zoomFit', '100%', () => changeSheetZoom(100 - state.sheetZoom));
    large(zoom, 'zoomIn', 'Zoom in', () => changeSheetZoom(10));
    SHEET_TOOLS.buttons.view(toolbar);
    SHEET_CARE.buttons.views(toolbar);
    SHEET_DRAW.buttons.theme(group(toolbar, 'Theme'));
    const show = group(toolbar, 'Show');
    large(show, 'function', 'Show formulas', toggleSheetFormulas, {
      hint: 'Show the formulas instead of the answers',
      pressed: sheetsShowFormulas
    });
    large(
      show,
      'grid',
      'Gridlines',
      button => {
        const hidden = sheetWrap.classList.toggle('no-gridlines');
        button.setAttribute('aria-pressed', String(!hidden));
      },
      { pressed: !sheetWrap.classList.contains('no-gridlines') }
    );
    large(
      show,
      'function',
      'Formula bar',
      button => {
        const bar = $('sheet-formula-bar');
        bar.hidden = !bar.hidden;
        button.setAttribute('aria-pressed', String(!bar.hidden));
      },
      { pressed: !$('sheet-formula-bar').hidden }
    );
  } else if (tab === 'developer') {
    addSheetsMacroTools(toolbar);
    addSheetsControlTools(toolbar);
  } else if (tab === 'help') {
    const help = group(toolbar, 'Brightdesk Sheets');
    large(help, 'update', 'Check for updates', () => $('updates-button').click());
    large(help, 'language', 'Languages', () => $('manage-languages').click());
    help.append(
      make('p', {
        className: 'bd-about',
        text: `${$('version-label').textContent}. Free and independent. Your workbooks stay on this device.`
      })
    );
  } else addSheetsHomeRibbon(toolbar);
}
