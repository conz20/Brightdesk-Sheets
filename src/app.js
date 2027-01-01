const $ = (id) => document.getElementById(id);
const t = (key) => window.BrightdeskI18n.t(key);
// True the first time Sheets opens, before anybody has chosen a language.
let firstLanguageChoice = false;
const defaults = {
  pages: { title: 'Untitled document', html: '' },
  sheets: { title: 'Untitled spreadsheet', cells: Array.from({ length: 20 }, () => Array(12).fill('')) },
  slides: { title: 'Untitled presentation', slides: [{ title: 'Your presentation title', body: 'Add a subtitle or a few words to introduce your idea.' }], current: 0 },
  notes: { title: 'Untitled note', text: '' },
  todo: { title: 'My tasks', tasks: [] },
  lists: { title: 'My lists', lists: [] },
  forms: { title: 'My forms' },
  planner: { title: 'My plans' },
  database: { title: 'My database' },
  loop: { title: 'My workspace' }
};
const configs = {
  pages: { title: 'Brightdesk Pages', heading: 'Make room for your ideas.', desc: 'Write letters, reports and documents.' },
  sheets: { title: 'Brightdesk Sheets', heading: 'Make numbers make sense.', desc: 'Organise information, use formulas and build tables.' },
  slides: { title: 'Brightdesk Decks', heading: 'Bring your ideas to life.', desc: 'Build a presentation one slide at a time.' },
  notes: { title: 'Brightdesk Notes', heading: 'Catch that thought.', desc: 'Keep quick notes and reminders together.' },
  todo: { title: 'Brightdesk To Do', heading: 'Make time for what matters.', desc: 'Plan your day, keep track of tasks and celebrate what you finish.' },
  lists: { title: 'Brightdesk Lists', heading: 'Track the details that matter.', desc: 'Create structured lists, custom columns and records.' },
  forms: { title: 'Brightdesk Forms', heading: 'Ask. Collect. Understand.', desc: 'Create forms and surveys, then review responses.' },
  planner: { title: 'Brightdesk Planner', heading: 'Turn plans into progress.', desc: 'Organise work into buckets, tasks and priorities.' },
  database: { title: 'Brightdesk Database', heading: 'Give your information structure.', desc: 'Build tables, define fields and manage records on your device.' },
  loop: { title: 'Brightdesk Workspace', heading: 'Bring your work together.', desc: 'Create pages, notes, checklists and project information in one place.' }
};
const genericConfigs = Object.fromEntries((window.BrightdeskAppCatalog || []).filter(item => !['pages','sheets','slides','notes'].includes(item.id)).map(item => [item.id, { title: item.name, heading: item.name, desc: item.description }]));
const fullCatalog = window.BrightdeskAppCatalog || [];
const launchAppId = window.brightdesk.launchAppId || null;
const catalog = fullCatalog;
const installableCatalog = catalog.filter(item => item.availability === 'available');
const state = {
  app: launchAppId || 'pages', view: 'workspace', docs: structuredClone(defaults),
  todoView: 'my-day', todoQuery: '',
  selectedCell: { row: 0, col: 0 },
  selectionAnchor: { row: 0, col: 0 },
  selectedRange: { top: 0, left: 0, bottom: 0, right: 0, rowCount: 1, columnCount: 1, cellCount: 1 },
  pendingMouseSelection: false, extendSelectionOnClick: false, cellEntry: null,
  sheetFilterMenuColumn: null, sheetFilterValues: [], sheetPendingFilterValues: new Set(), sheetFilterSearch: '',
  update: null, ribbonTab: 'home',
  installedApps: [], setupComplete: false, firstRunSelection: new Set(installableCatalog.map(item => item.id)),
  slideTheme: 'lavender', focusMode: false, editorZoom: 100, sheetZoom: 100,
  languageCatalog: [], installedLanguagePacks: [], spellCheckerLanguages: [], usesNativeMacSpellChecker: false,
  displayLanguage: 'en-AU', proofingLanguage: 'en-AU',
  installedDictionaries: [], dictionaryCatalogue: [], selectedDictionary: localStorage.getItem('brightdesk-selected-dictionary') || '',
  languageCatalogue: [], computerLanguages: null, computerLanguage: null, fontFamilies: [], typingFont: localStorage.getItem('brightdesk-typing-font') || ''
};
const editor = $('editor'), sheetWrap = $('sheet-wrap'), slideWrap = $('slide-wrap'), notesWrap = $('notes-wrap');
const pageLayout = window.BrightdeskPageLayout;
const commonJsonStorage = window.BrightdeskCommonLibs;
const workbookModel = window.BrightdeskWorkbookModel;
const sheetNavigation = window.BrightdeskSheetNavigation;
const sheetHistory = window.BrightdeskSheetHistory;
const cellFormatting = window.BrightdeskCellFormatting;
const sheetRichText = window.BrightdeskSheetRichText;
const sheetRowHeights = window.BrightdeskSheetRowHeights;
const sheetClipboard = window.BrightdeskSheetClipboard;
const sheetRange = window.BrightdeskSheetRange;
const sheetDataTools = window.BrightdeskSheetDataTools;
const sheetTables = window.BrightdeskSheetTables;
const sheetFill = window.BrightdeskSheetFill;
if (!commonJsonStorage) throw new Error('Brightdesk common storage helper was not loaded.');
if (!workbookModel) throw new Error('Brightdesk worksheet model was not loaded.');
if (!sheetNavigation) throw new Error('Brightdesk sheet navigation helpers were not loaded.');
if (!sheetHistory) throw new Error('Brightdesk sheet history helpers were not loaded.');
if (!cellFormatting) throw new Error('Brightdesk cell formatting helpers were not loaded.');
if (!sheetClipboard) throw new Error('Brightdesk sheet clipboard helpers were not loaded.');
if (!sheetRange) throw new Error('Brightdesk worksheet range helpers were not loaded.');
if (!sheetDataTools) throw new Error('Brightdesk worksheet filter and sort helpers were not loaded.');
if (!sheetTables) throw new Error('Brightdesk structured table helpers were not loaded.');
if (!sheetFill) throw new Error('Brightdesk Fill Down/Right helpers were not loaded.');
const workbookHistory = sheetHistory.createHistory({ limit: 100, clone });

function clone(value) { return commonJsonStorage.cloneJsonValue(value); }
function activeDoc() { return state.docs[state.app]; }
function setStatus(message) {
  if (window.BrightdeskFrame?.isStarted()) window.BrightdeskFrame.showMessage(message);
  else $('save-status').textContent = message;
  const sheetMessage = $('sheet-status-message');
  if (sheetMessage) sheetMessage.textContent = message;
}
function recordSheetHistory(kind = 'sheet') {
  if (state.app !== 'sheets') return;
  if (launchAppId === 'sheets' && kind !== 'workbook') SHEET_TOOLS.stopWhenLocked();
  const recorded = sheetHistory.capture(workbookHistory, activeDoc());
  if (!recorded) setStatus('Undo history is paused for this large workbook to protect memory.');
}
function applySheetHistory(direction) {
  if (state.app !== 'sheets') return;
  const current = clone(activeDoc());
  const restored = direction === 'undo'
    ? sheetHistory.undo(workbookHistory, current)
    : sheetHistory.redo(workbookHistory, current);
  if (!restored) { setStatus(direction === 'undo' ? 'Nothing to undo' : 'Nothing to redo'); return; }
  state.docs.sheets = workbookModel.normalizeWorkbook(restored, defaults.sheets.cells);
  resetSheetSelection();
  persist();
  renderSheet();
  renderToolbar();
  setStatus(direction === 'undo' ? 'Change undone' : 'Change redone');
}
function persist() {
  // The separate Sheets window has the AutoSave switch. Everywhere else changes are always saved.
  if (window.BrightdeskFrame?.isStarted()) return window.BrightdeskFrame.changed();
  return storeDocuments();
}
function storeDocuments() {
  try {
    if (state.docs.sheets && Array.isArray(state.docs.sheets.worksheets)) {
      sheetTables.synchronizeWorkbookTableHeaders(state.docs.sheets);
      workbookModel.syncActiveWorksheet(state.docs.sheets);
    }
    commonJsonStorage.writeJsonValue(localStorage, 'brightdesk-docs-v3', state.docs);
    setStatus('Saved on this device');
    return true;
  } catch (error) { setStatus('Could not save locally'); console.error(error); return false; }
}
function loadLocal() {
  try {
    const stored = commonJsonStorage.readJsonValue(localStorage, 'brightdesk-docs-v3', { fallbackKeys: ['brightdesk-docs-v2'], fallbackValue: null });
    if (stored && typeof stored === 'object') state.docs = { ...clone(defaults), ...stored };
    state.docs.sheets = workbookModel.normalizeWorkbook(state.docs.sheets, defaults.sheets.cells);
    const appSetup = commonJsonStorage.readJsonValue(localStorage, 'brightdesk-app-setup-v1', { fallbackValue: null });
    if (appSetup && Array.isArray(appSetup.installedApps)) {
      state.installedApps = launchAppId ? [launchAppId] : appSetup.installedApps.filter(id => installableCatalog.some(item => item.id === id));
      state.setupComplete = launchAppId ? true : appSetup.setupComplete === true && state.installedApps.length > 0;
    } else {
      // Fresh installs start with every app that is already bundled in Brightdesk.
      // Users should not have to complete a second app-selection wizard after setup.
      state.installedApps = launchAppId ? [launchAppId] : installableCatalog.map(item => item.id);
      state.setupComplete = state.installedApps.length > 0;
      if (!launchAppId) saveAppSetup();
    }
    if (launchAppId) { state.app = launchAppId; state.view = 'workspace'; }
    else if (!state.setupComplete) state.view = 'manager';
    else if (!installedApp(state.app)) state.app = state.installedApps[0] || 'pages';
    firstLanguageChoice = !localStorage.getItem('brightdesk-display-language');
    state.displayLanguage = localStorage.getItem('brightdesk-display-language') || 'en-AU';
    state.proofingLanguage = localStorage.getItem('brightdesk-proofing-language') || state.displayLanguage;
  } catch (error) { console.warn('Local project or app settings could not be read.', error); state.view = 'manager'; }
}
function saveAppSetup() {
  commonJsonStorage.writeJsonValue(localStorage, 'brightdesk-app-setup-v1', { installedApps: state.installedApps, setupComplete: state.setupComplete });
}
function installedApp(id) { return state.installedApps.includes(id); }
function appLabel(id) { return catalog.find(item => item.id === id)?.name || id; }

function safeHtml(html) {
  const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const allowed = new Set(['P','DIV','H1','H2','H3','STRONG','B','EM','I','U','UL','OL','LI','BLOCKQUOTE','BR','SPAN','TABLE','THEAD','TBODY','TFOOT','TR','TD','TH','HR']);
  const walk = (node) => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (!allowed.has(child.tagName)) { child.replaceWith(document.createTextNode(child.textContent || '')); return; }
        [...child.attributes].forEach(attr => {
          const isCell = child.tagName === 'TD' || child.tagName === 'TH';
          const isSpan = isCell && (attr.name === 'colspan' || attr.name === 'rowspan') && /^[1-9]\d{0,2}$/.test(attr.value) && Number(attr.value) <= 100;
          if (!isSpan) child.removeAttribute(attr.name);
        });
        walk(child);
      } else if (child.nodeType !== Node.TEXT_NODE) child.remove();
    });
  };
  walk(parsed.body); return parsed.body.innerHTML;
}
function letter(n) { let result = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result; return result; }
function cellRaw(row, col) { return String(activeDoc().cells?.[row]?.[col] ?? ''); }
function sheetFormulaContext() {
  const doc = activeDoc();
  return {
    worksheets: Array.isArray(doc.worksheets) ? doc.worksheets : [],
    activeWorksheetId: doc.activeWorksheetId,
    formulaDefinitions: doc.formulaDefinitions
  };
}
// While the sheet is drawn every answer is worked out once and then shared.
let sheetCalculator = null;
function withSheetCalculator(work) {
  if (sheetCalculator) return work();
  if (launchAppId === 'sheets') SHEET_TOOLS.forgetRules();
  sheetCalculator = window.BrightdeskFormula.createCalculator(activeDoc().cells || [], sheetFormulaContext());
  try {
    return work();
  } finally {
    sheetCalculator = null;
  }
}
function cellNumeric(row, col) {
  const context = sheetCalculator ? { calculator: sheetCalculator } : sheetFormulaContext();
  return window.BrightdeskFormula.calculateCell(activeDoc().cells || [], row, col, new Set(), context);
}
function colIndex(label) { return window.BrightdeskFormula.columnIndex(label); }
function selectedCellAddress() {
  return sheetNavigation.formatCellAddress(state.selectedCell.row, state.selectedCell.col);
}
function selectedCellStyle() {
  return cellFormatting.normalizeCellStyle(activeDoc().styles?.[selectedCellAddress()]);
}
function formattedCellValue(row, col) {
  if (launchAppId === 'sheets' && sheetsShowFormulas) return cellRaw(row, col);
  const style = activeDoc().styles?.[sheetNavigation.formatCellAddress(row, col)];
  const value = cellNumeric(row, col);
  if (typeof value === 'boolean') return String(value).toUpperCase();
  const raw = cellRaw(row, col);
  if (typeof value === 'number' && (!raw || raw.trimStart().startsWith('='))) {
    const format = cellFormatting.normalizeCellStyle(style).numberFormat;
    const context = sheetCalculator ? { calculator: sheetCalculator } : sheetFormulaContext();
    const isDate = format === 'date' || (format === 'general' && window.BrightdeskFormula.resultKind(activeDoc().cells, row, col, context) === 'date');
    if (isDate && value >= 0) return window.BrightdeskFormula.formatValue(value, value % 1 ? 'dd/mm/yyyy h:mm' : 'dd/mm/yyyy');
    if (format === 'general') return String(Number(value.toPrecision(11)));
  }
  return cellFormatting.formatCellDisplay(String(value ?? ''), style);
}
function applyCellVisualStyle(input, row, col) {
  const address = sheetNavigation.formatCellAddress(row, col);
  const style = cellFormatting.normalizeCellStyle(activeDoc().styles?.[address]);
  input.style.fontWeight = style.bold ? '700' : '';
  input.style.fontStyle = style.italic ? 'italic' : '';
  input.style.textDecoration = [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' ');
  input.style.fontFamily = style.fontFamily
    ? `"${style.fontFamily}", Inter, system-ui, sans-serif`
    : '';
  input.style.backgroundColor = style.fill || '';
  input.style.color = style.color || (launchAppId === 'sheets' && style.fill ? cellFormatting.textColourOn(style.fill) : '');
  input.style.textAlign = style.align || '';
  input.style.fontSize = style.fontSize ? `${(style.fontSize * 4) / 3}px` : '';
  input.style.outline = style.border === 'all' ? '1px solid currentColor' : '';
  const shown = cellNumeric(row, col);
  if (launchAppId === 'sheets') SHEET_TOOLS.paintRule(input, row, col);
  if (launchAppId === 'sheets') paintCellRuns(input, row, col, style);
  input.classList.toggle('is-number', shown !== '' && shown !== null && typeof shown !== 'boolean' && Number.isFinite(Number(shown)));
}
// How tall each row is drawn, in pixels, for rows that are not the usual height.
function sheetRowHeightsNow() {
  if (launchAppId !== 'sheets') return new Map();
  const doc = activeDoc();
  return sheetRowHeights.rowHeights({ cells: doc.cells, styles: doc.styles, runs: doc.extras?.runs, heights: doc.extras?.heights });
}
// Each row is drawn at its height. The row heading is in the same row, so it stays level with it.
function paintSheetRowHeights() {
  const heights = sheetRowHeightsNow();
  sheetWrap.querySelectorAll('.sheet tbody tr').forEach(line => {
    const px = heights.get(Number(line.dataset.row));
    line.classList.toggle('has-height', px !== undefined);
    if (px === undefined) line.style.removeProperty('--row-height');
    else line.style.setProperty('--row-height', `${px}px`);
  });
}
// Words in a cell that look different from the rest of it are drawn over the cell, each in its own look.
function paintCellRuns(element, row, col, style) {
  const raw = cellRaw(row, col);
  const isInput = element.tagName === 'INPUT';
  const holder = isInput ? element.parentElement : element;
  if (!holder) return;
  const runs = sheetsShowFormulas ? null : sheetRichText.fit(activeDoc().extras?.runs?.[sheetNavigation.formatCellAddress(row, col)], raw);
  const pieces = runs && formattedCellValue(row, col) === raw && (isInput || holder.textContent === raw) ? sheetRichText.pieces(runs, style) : null;
  let layer = isInput ? holder.querySelector(':scope > .cell-runs') : null;
  holder.classList.toggle('has-runs', Boolean(pieces));
  if (!pieces) {
    layer?.remove();
    return;
  }
  if (isInput && !layer) {
    layer = Object.assign(document.createElement('span'), { className: 'cell-runs' });
    layer.setAttribute('aria-hidden', 'true');
    holder.append(layer);
  }
  if (layer) Object.assign(layer.style, { justifyContent: { center: 'center', right: 'flex-end' }[style.align] || 'flex-start', color: element.style.color });
  (layer || holder).replaceChildren(
    ...pieces.map(runSpan)
  );
}
// Words that look different keep their looks when the cell's words change around them.
function keepRunsAfterEdit(row, col, before, after) {
  const extras = activeDoc().extras;
  const address = sheetNavigation.formatCellAddress(row, col);
  if (!extras?.runs?.[address]) return;
  const runs = { ...extras.runs };
  const next = sheetRichText.afterEdit(runs[address], before, after);
  if (next) runs[address] = next;
  else delete runs[address];
  activeDoc().extras = { ...extras, runs };
}
/* ---------- the chosen characters of the words being written ---------- */
// While words are written in a cell or in the formula bar, the ribbon's font, size, bold, italic, underline and colour
// reach only the chosen characters, as Excel does. The place is kept while a ribbon control or its menu is used.
let keptWords = null;
const wordsSurface = element => (element?.matches?.('input.grid-cell, #formula-input') ? element : null);
function noteChosenWords(surface) {
  const bar = surface.id === 'formula-input';
  keptWords = {
    bar,
    row: bar ? state.selectedCell.row : Number(surface.dataset.row),
    col: bar ? state.selectedCell.col : Number(surface.dataset.col),
    text: surface.value,
    start: Math.min(surface.selectionStart ?? 0, surface.selectionEnd ?? 0),
    end: Math.max(surface.selectionStart ?? 0, surface.selectionEnd ?? 0),
    // Writing in the cell, as in Excel's Edit mode: in the formula bar, or after typing in the cell.
    writing: bar || surface.dataset?.edited === 'true'
  };
}
// The chosen characters now, or null when no characters are chosen in words that can have their own looks.
function chosenWords() {
  const surface = wordsSurface(document.activeElement);
  if (surface) noteChosenWords(surface);
  const words = keptWords;
  if (!words || words.start === words.end || !sheetRichText.canHoldRuns(words.text)) return null;
  // Every character chosen is the whole cell.
  if (words.start === 0 && words.end >= words.text.length) return null;
  const range = currentSheetRange();
  if (range.top !== words.row || range.bottom !== words.row || range.left !== words.col || range.right !== words.col) return null;
  return words;
}
// The words' runs as they are being written: the stored runs follow the characters typed since.
function runsOfWords(words) {
  const stored = activeDoc().extras?.runs?.[sheetNavigation.formatCellAddress(words.row, words.col)];
  return sheetRichText.afterEdit(stored, cellRaw(words.row, words.col), words.text) || [{ text: words.text }];
}
// What the chosen characters look like, or null when the ribbon works on the whole cell.
function chosenWordsLook() {
  const words = chosenWords();
  if (words) return sheetRichText.lookOfRange(runsOfWords(words), selectedCellStyle(), words.start, words.end);
  const spot = cursorInWords();
  return spot && sameSpot(waitingLook?.spot, spot) ? lookAtCursor(spot) : null;
}
// Gives the chosen characters a new look. False when the change is for the whole cell instead.
function styleChosenWords(changes) {
  const keys = Object.keys(changes || {});
  if (!keys.length || !keys.every(key => sheetRichText.LOOK_KEYS.includes(key))) return false;
  const words = chosenWords();
  if (!words) return false;
  const { row, col, text, start, end } = words;
  const address = sheetNavigation.formatCellAddress(row, col);
  const runs = runsOfWords(words);
  noteCellEntry(row, col);
  // The words written so far are entered first, as when the cell is left.
  setCell(row, col, text);
  if (cellRaw(row, col) !== text) return true;
  // The ribbon's bold, italic and underline buttons turn the look on unless every chosen character has it.
  const wanted = { ...changes };
  for (const key of ['bold', 'italic', 'underline']) if (key in wanted) wanted[key] = 'toggle';
  const next = sheetRichText.applyToRange(runs, selectedCellStyle(), start, end, wanted);
  const extras = activeDoc().extras || {};
  if (JSON.stringify(next) !== JSON.stringify(extras.runs?.[address] ?? null)) {
    recordSheetHistory();
    const all = { ...(extras.runs || {}) };
    if (next) all[address] = next;
    else delete all[address];
    const rest = { ...extras };
    delete rest.runs;
    activeDoc().extras = Object.keys(all).length ? { ...rest, runs: all } : rest;
    persist();
  }
  renderSheet();
  returnToWords(words);
  renderToolbar();
  setStatus(`Formatted the chosen words in ${address}`);
  return true;
}
/* ---------- a look waiting at the cursor ---------- */
// While words are written, a font, size, bold, italic, underline or colour picked with no characters chosen waits at
// the cursor, as in Excel: the characters typed there next take it. Moving the cursor or writing anywhere else first
// lets it go. A cell only chosen, not being written in, still takes the look as a whole.
let waitingLook = null;
const sameSpot = (a, b) => Boolean(a && b) && a.bar === b.bar && a.row === b.row && a.col === b.col && a.start === b.start && a.text === b.text;
// The cursor in the words being written, with no characters chosen, or null.
function cursorInWords() {
  const surface = wordsSurface(document.activeElement);
  if (surface) noteChosenWords(surface);
  const words = keptWords;
  if (!words || words.start !== words.end || !sheetRichText.canHoldRuns(words.text)) return null;
  // A look already waiting here means the person is still writing, even after the cell took the words so far.
  if (!words.writing && !sameSpot(waitingLook?.spot, words)) return null;
  const range = currentSheetRange();
  if (range.top !== words.row || range.bottom !== words.row || range.left !== words.col || range.right !== words.col) return null;
  return words;
}
// How the words look at the cursor: the character before it, or the cell's own look at the start, with what waits there.
function lookAtCursor(words) {
  const runs = runsOfWords(words);
  const look = sheetRichText.lookOfRange(runs, selectedCellStyle(), Math.max(0, words.start - 1), words.start);
  return sameSpot(waitingLook?.spot, words) ? { ...look, ...waitingLook.look } : look;
}
// Keeps a look at the cursor for the characters typed next. False when the look is for the whole cell instead.
function lookWaitsAtCursor(changes) {
  const keys = Object.keys(changes || {});
  if (!keys.length || !keys.every(key => sheetRichText.LOOK_KEYS.includes(key))) return false;
  const words = cursorInWords();
  if (!words) return false;
  const now = lookAtCursor(words);
  const look = sameSpot(waitingLook?.spot, words) ? { ...waitingLook.look } : {};
  // The ribbon's bold, italic and underline buttons turn the look on or off from how the words at the cursor look.
  for (const key of keys) look[key] = ['bold', 'italic', 'underline'].includes(key) ? !now[key] : changes[key];
  waitingLook = { spot: { ...words }, look };
  returnToWords(words);
  renderToolbar();
  setStatus('The characters you type next take this look');
  return true;
}
// After a change in the words: characters typed where a look waits take it; anything else lets the look go.
function typeIntoWaitingLook(surface) {
  const waiting = waitingLook;
  if (!waiting) return;
  const { spot } = waiting;
  const bar = surface.id === 'formula-input';
  const here = bar === spot.bar && (bar || (Number(surface.dataset.row) === spot.row && Number(surface.dataset.col) === spot.col));
  const text = surface.value;
  if (here && text === spot.text) {
    // Only the cursor moved, or nothing did. The look goes once the cursor leaves its place.
    if (surface.selectionStart !== spot.start || surface.selectionEnd !== spot.start) waitingLook = null;
    return;
  }
  waitingLook = null;
  const count = here ? sheetRichText.typedAt(spot.text, text, spot.start) : 0;
  if (!count || !sheetRichText.canHoldRuns(text)) return;
  const { row, col } = spot;
  const address = sheetNavigation.formatCellAddress(row, col);
  const caret = surface.selectionStart ?? spot.start + count;
  const runs = sheetRichText.afterEdit(activeDoc().extras?.runs?.[address], cellRaw(row, col), text) || [{ text }];
  noteCellEntry(row, col);
  // The words written so far are entered first, as when chosen words take a look.
  setCell(row, col, text);
  if (cellRaw(row, col) !== text) return;
  const next = sheetRichText.applyToRange(runs, selectedCellStyle(), spot.start, spot.start + count, waiting.look);
  const extras = activeDoc().extras || {};
  if (JSON.stringify(next) !== JSON.stringify(extras.runs?.[address] ?? null)) {
    recordSheetHistory();
    const all = { ...(extras.runs || {}) };
    if (next) all[address] = next;
    else delete all[address];
    const rest = { ...extras };
    delete rest.runs;
    activeDoc().extras = Object.keys(all).length ? { ...rest, runs: all } : rest;
    persist();
  }
  renderSheet();
  returnToWords({ ...spot, text, start: caret, end: caret, writing: true });
  renderToolbar();
}
// Back to the words, with the same characters chosen, so writing goes on.
function returnToWords(words) {
  const surface = words.bar ? $('formula-input') : sheetWrap.querySelector(`input.grid-cell[data-row="${words.row}"][data-col="${words.col}"]`);
  if (!surface) return;
  surface.focus({ preventScroll: true });
  if (surface.value !== words.text) surface.value = words.text;
  surface.setSelectionRange(words.start, words.end);
  keptWords = { ...words };
  if (!words.bar) paintWordsBeingWritten(surface);
}
// A piece of words drawn in its own look.
function runSpan(piece) {
  const span = Object.assign(document.createElement('span'), { textContent: piece.text });
  if (piece.fontFamily) span.style.fontFamily = `"${piece.fontFamily}", Inter, system-ui, sans-serif`;
  if (piece.fontSize) span.style.fontSize = `${(piece.fontSize * 4) / 3}px`;
  span.style.fontWeight = piece.bold ? '700' : '400';
  span.style.fontStyle = piece.italic ? 'italic' : 'normal';
  span.style.textDecoration = piece.underline ? 'underline' : 'none';
  if (piece.color) span.style.color = piece.color;
  return span;
}
// While words with their own looks are written in the cell, they are drawn in their looks over the cell, with the
// caret and the chosen characters. The input underneath still takes every key, so typing, moving, pasting, undo and
// IME work as for any cell; only its own letters are hidden. A formula or a number is written as plain words.
function paintWordsBeingWritten(input) {
  const holder = input.parentElement;
  if (!holder) return;
  const row = Number(input.dataset.row);
  const col = Number(input.dataset.col);
  const address = sheetNavigation.formatCellAddress(row, col);
  const writing = document.activeElement === input && !sheetsShowFormulas;
  const runs = writing ? sheetRichText.afterEdit(activeDoc().extras?.runs?.[address], cellRaw(row, col), input.value) : null;
  const wasWriting = holder.classList.contains('is-writing-runs');
  holder.classList.toggle('is-writing-runs', Boolean(runs));
  if (!runs) {
    if (wasWriting) paintCellRuns(input, row, col, cellFormatting.normalizeCellStyle(activeDoc().styles?.[address]));
    return;
  }
  let layer = holder.querySelector(':scope > .cell-runs');
  if (!layer) {
    layer = Object.assign(document.createElement('span'), { className: 'cell-runs' });
    layer.setAttribute('aria-hidden', 'true');
    holder.append(layer);
  }
  if (!layer.dataset.pointer) {
    layer.dataset.pointer = 'true';
    layer.addEventListener('mousedown', event => chooseWordsWithPointer(input, layer, event));
    layer.addEventListener('dblclick', event => {
      const { start, end } = sheetRichText.wordAt(input.value, wordsOffsetAt(layer, event));
      input.setSelectionRange(start, end);
      paintWordsBeingWritten(input);
    });
  }
  const style = cellFormatting.normalizeCellStyle(activeDoc().styles?.[address]);
  const start = Math.min(input.selectionStart ?? 0, input.selectionEnd ?? 0);
  const end = Math.max(input.selectionStart ?? 0, input.selectionEnd ?? 0);
  layer.style.justifyContent = { center: 'safe center', right: 'safe flex-end' }[style.align] || 'flex-start';
  layer.style.color = input.style.color;
  const drawn = sheetRichText.editPieces(runs, style, start, end);
  const spans = drawn.map(piece => {
    const span = runSpan(piece);
    span.dataset.from = String(piece.from);
    if (piece.chosen) span.classList.add('is-chosen');
    return span;
  });
  if (start === end) {
    const caret = Object.assign(document.createElement('span'), { className: 'cell-caret' });
    const after = drawn.findIndex(piece => piece.from === start);
    const beside = drawn[after >= 0 ? after : drawn.length - 1];
    if (beside?.fontSize) caret.style.fontSize = `${(beside.fontSize * 4) / 3}px`;
    spans.splice(after >= 0 ? after : spans.length, 0, caret);
  }
  layer.replaceChildren(...spans);
  // The caret, or the end of the chosen characters, stays in sight in long words.
  const mark = layer.querySelector('.cell-caret') || [...layer.querySelectorAll('.is-chosen')].pop();
  if (mark) {
    if (mark.offsetLeft + mark.offsetWidth > layer.scrollLeft + layer.clientWidth - 4) layer.scrollLeft = mark.offsetLeft + mark.offsetWidth - layer.clientWidth + 4;
    else if (mark.offsetLeft < layer.scrollLeft) layer.scrollLeft = Math.max(0, mark.offsetLeft - 4);
  }
}
// The place in the words under the pointer.
function wordsOffsetAt(layer, event) {
  const spot = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const range = spot ? null : document.caretRangeFromPoint?.(event.clientX, event.clientY);
  const node = spot ? spot.offsetNode : range?.startContainer;
  const offset = spot ? spot.offset : range?.startOffset;
  const span = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  const spans = [...layer.querySelectorAll('span[data-from]')];
  const drawn = spans.map(piece => ({ from: Number(piece.dataset.from), text: piece.textContent }));
  const index = spans.indexOf(span);
  if (index >= 0) return sheetRichText.offsetAt(drawn, { piece: index, offset });
  return sheetRichText.offsetAt(drawn, { before: Boolean(spans[0]) && event.clientX < spans[0].getBoundingClientRect().left });
}
// Pressing and dragging over the drawn words chooses characters, as in any text box. Shift extends the choice.
function chooseWordsWithPointer(input, layer, event) {
  if (event.button !== 0) return;
  event.preventDefault();
  if (document.activeElement !== input) input.focus({ preventScroll: true });
  const at = wordsOffsetAt(layer, event);
  const from = input.selectionDirection === 'backward' ? input.selectionEnd : input.selectionStart;
  const anchor = event.shiftKey ? from ?? at : at;
  const choose = to => {
    input.setSelectionRange(Math.min(anchor, to), Math.max(anchor, to), to < anchor ? 'backward' : 'forward');
    paintWordsBeingWritten(input);
  };
  choose(at);
  const move = moved => choose(wordsOffsetAt(layer, moved));
  const stop = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', stop);
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', stop);
}
// The chosen characters are kept while a ribbon control or its menu is used, and chosen again on the way back to the
// words. Using anything else forgets them.
function followChosenWords() {
  const note = event => {
    const surface = wordsSurface(document.activeElement);
    if (!surface) return;
    if (!event?.isComposing) typeIntoWaitingLook(surface);
    if (wordsSurface(document.activeElement) !== surface) return;
    noteChosenWords(surface);
    if (surface.classList.contains('grid-cell')) paintWordsBeingWritten(surface);
  };
  ['selectionchange', 'select', 'keyup', 'mouseup', 'input', 'compositionend'].forEach(name => document.addEventListener(name, note, true));
  document.addEventListener('focusout', event => {
    if (wordsSurface(event.target) && keptWords) keptWords.away = true;
  });
  document.addEventListener('focusin', event => {
    const surface = wordsSurface(event.target);
    if (!surface) {
      if (!event.target.closest?.('#toolbar, .bd-menu')) {
        keptWords = null;
        waitingLook = null;
      }
      return;
    }
    const kept = keptWords;
    const bar = surface.id === 'formula-input';
    const same = kept && kept.bar === bar && (bar || (kept.row === Number(surface.dataset.row) && kept.col === Number(surface.dataset.col)));
    if (same && kept.away && surface.value === kept.text) surface.setSelectionRange(kept.start, kept.end);
    if (kept) kept.away = false;
  });
}
// A change to the whole cell's look reaches every word in it, as Excel does: the cell's runs let go of what changed.
// With no keys (Clear formats) the runs go and the words stay. Null when the runs do not change.
function runsAfterCellLook(range, keys, styles) {
  const extras = activeDoc().extras;
  if (!extras?.runs) return null;
  const runs = sheetRichText.afterCellLook(extras.runs, range, keys, styles);
  if (JSON.stringify(runs) === JSON.stringify(extras.runs)) return null;
  const rest = { ...extras };
  delete rest.runs;
  return runs ? { ...rest, runs } : rest;
}
function applySelectedCellStyle(changes) {
  if (launchAppId === 'sheets' && (styleChosenWords(changes) || lookWaitsAtCursor(changes))) return;
  const range = currentSheetRange();
  const currentStyles = activeDoc().styles || {};
  const nextStyles = cellFormatting.updateCellStylesInRange(currentStyles, range, changes);
  const nextExtras = runsAfterCellLook(range, Object.keys(changes || {}), nextStyles);
  if (!nextExtras && JSON.stringify(nextStyles) === JSON.stringify(currentStyles)) return;
  recordSheetHistory();
  activeDoc().styles = nextStyles;
  if (nextExtras) activeDoc().extras = nextExtras;
  persist();
  renderSheet();
  renderToolbar();
  setStatus(selectedRangeStatus('Formatted', range));
}
function currentSheetRange() {
  return sheetRange.normalizeRange(state.selectedRange || {
    top: state.selectedCell.row, left: state.selectedCell.col,
    bottom: state.selectedCell.row, right: state.selectedCell.col
  });
}
function applySheetRangeHighlight() {
  if (launchAppId === 'sheets') { withSheetCalculator(decorateSheetsGrid); return; }
  const range = currentSheetRange();
  sheetWrap.querySelectorAll('input.grid-cell').forEach(input => {
    const row = Number(input.dataset.row), col = Number(input.dataset.col);
    const selected = row >= range.top && row <= range.bottom && col >= range.left && col <= range.right;
    input.classList.toggle('in-selected-range', selected);
    input.setAttribute('aria-selected', String(selected));
  });
}
function resetSheetSelection(row = 0, col = 0) {
  state.selectedCell = { row, col };
  state.selectionAnchor = { row, col };
  state.selectedRange = sheetRange.rangeFromCells(state.selectedCell, state.selectedCell);
  state.pendingMouseSelection = false;
  state.extendSelectionOnClick = false;
}
function selectedSheetClipboardGrid() {
  const range = currentSheetRange();
  const grid = sheetRange.extractRangeValues(activeDoc().cells || [], range);
  const active = document.activeElement;
  if (active && active.classList && active.classList.contains('grid-cell') && active.dataset.edited === 'true') {
    const row = Number(active.dataset.row), col = Number(active.dataset.col);
    if (row >= range.top && row <= range.bottom && col >= range.left && col <= range.right) {
      grid[row - range.top][col - range.left] = active.value;
    }
  }
  return grid;
}
function selectedRangeStatus(verb, range) {
  return range.rowCount === 1 && range.columnCount === 1
    ? verb + ' ' + sheetNavigation.formatCellAddress(range.top, range.left)
    : verb + ' ' + range.rowCount + ' rows × ' + range.columnCount + ' columns';
}
function selectedCellClipboardValue() {
  const { row, col } = state.selectedCell;
  const active = document.activeElement;
  if (active?.classList?.contains('grid-cell') &&
      Number(active.dataset.row) === row && Number(active.dataset.col) === col) {
    return active.value;
  }
  return cellRaw(row, col);
}
function writeSelectedCellToClipboard(event, value = selectedSheetClipboardGrid()) {
  if (state.app !== 'sheets' || !event.clipboardData) return false;
  event.clipboardData.setData('text/plain', sheetClipboard.serializeClipboardGrid(value));
  event.preventDefault();
  return true;
}
function cutSelectedSheetCell(event) {
  const range = currentSheetRange();
  const values = selectedSheetClipboardGrid();
  if (!writeSelectedCellToClipboard(event, values)) return;
  const active = document.activeElement;
  if (active && active.classList && active.classList.contains('grid-cell') && active.dataset.edited === 'true') {
    const row = Number(active.dataset.row), col = Number(active.dataset.col);
    activeDoc().cells[row][col] = active.value;
    active.dataset.edited = 'false';
  }
  recordSheetHistory();
  activeDoc().cells = sheetRange.clearRangeValues(activeDoc().cells || [], range);
  persist();
  refreshSheetAfterFilterableEdit();
  renderToolbar();
  updateSheetFormulaBar();
  setStatus(selectedRangeStatus('Cut', range));
}
function pasteIntoSelectedSheetCell(event) {
  if (state.app !== 'sheets' || !event.clipboardData) return;
  event.preventDefault();
  const clipboardTypes = Array.from(event.clipboardData.types || []);
  if (!clipboardTypes.includes('text/plain')) return;
  const text = event.clipboardData.getData('text/plain');
  try {
    const clipboardGrid = sheetClipboard.parseClipboardGrid(text);
    const range = currentSheetRange();
    const row = range.top, col = range.left;
    const activeInput = document.activeElement;
    const editedCell = activeInput?.classList?.contains('grid-cell') && activeInput.dataset.edited === 'true'
      ? { row: Number(activeInput.dataset.row), col: Number(activeInput.dataset.col), value: activeInput.value }
      : null;
    const sourceCells = activeDoc().cells.map(line => line.slice());
    if (editedCell) sourceCells[editedCell.row][editedCell.col] = editedCell.value;
    const nextCells = sheetClipboard.pasteClipboardGrid(sourceCells, row, col, clipboardGrid);
    const activeId = activeDoc().activeWorksheetId;
    const otherCellCount = activeDoc().worksheets
      .filter(sheet => sheet.id !== activeId)
      .reduce((total, sheet) => total + (sheet.cells || []).reduce((count, line) => count + line.length, 0), 0);
    const nextCellCount = nextCells.reduce((count, line) => count + line.length, 0);
    if (otherCellCount + nextCellCount > sheetNavigation.MAX_SHEET_CELLS) {
      throw new RangeError('The paste would exceed the 250,000-cell workbook limit.');
    }
    if (editedCell) activeDoc().cells[editedCell.row][editedCell.col] = editedCell.value;
    recordSheetHistory();
    if (editedCell) activeInput.dataset.edited = 'false';
    activeDoc().cells = nextCells;
    persist();
    renderSheet();
    renderToolbar();
    // The first row of a tall selection may be far from the screen.
    bringSheetLines([row]);
    const targetInput = sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`);
    targetInput?.focus({ preventScroll: true });
    const columns = clipboardGrid.reduce((maximum, line) => Math.max(maximum, line.length), 0);
    setStatus(`Pasted ${clipboardGrid.length} rows × ${columns} columns at ${sheetNavigation.formatCellAddress(row, col)}`);
  } catch (error) {
    setStatus(`Paste failed: ${error.message}`);
  }
}
function clearSelectedCellStyle() {
  const range = currentSheetRange();
  const currentStyles = activeDoc().styles || {};
  const nextStyles = cellFormatting.removeCellStylesInRange(currentStyles, range);
  const nextExtras = runsAfterCellLook(range, null, nextStyles);
  if (!nextExtras && Object.keys(nextStyles).length === Object.keys(currentStyles).length) return;
  recordSheetHistory();
  activeDoc().styles = nextStyles;
  if (nextExtras) activeDoc().extras = nextExtras;
  persist();
  renderSheet();
  renderToolbar();
  setStatus(selectedRangeStatus('Formatting cleared from', range));
}
function addCellStyleSelect(container, labelText, options, value, onChange) {
  const wrapper = document.createElement('label');
  wrapper.className = 'sheet-format-control';
  wrapper.textContent = labelText;
  const select = document.createElement('select');
  select.setAttribute('aria-label', labelText);
  options.forEach(([optionValue, optionLabel]) => {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = optionLabel;
    select.append(option);
  });
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  wrapper.append(select);
  container.append(wrapper);
  return select;
}
function updateSheetFormulaBar() {
  if (state.app !== 'sheets') return;
  const nameBox = $('sheet-name-box');
  const formula = $('formula-input');
  const address = sheetNavigation.formatCellAddress(state.selectedCell.row, state.selectedCell.col);
  if (nameBox && document.activeElement !== nameBox) nameBox.value = address;
  if (formula && document.activeElement !== formula) formula.value = cellRaw(state.selectedCell.row, state.selectedCell.col);
  const selection = $('sheet-status-selection');
  if (selection) {
    const range = currentSheetRange();
    const start = sheetNavigation.formatCellAddress(range.top, range.left);
    const end = sheetNavigation.formatCellAddress(range.bottom, range.right);
    selection.textContent = range.cellCount > 1 ? `Range ${start}:${end} · ${range.cellCount} cells` : `Cell ${address}`;
  }
  const dimensions = $('sheet-status-size');
  if (dimensions) {
    const rows = activeDoc().cells || [];
    dimensions.textContent = `${rows.length} rows × ${rows.reduce((maximum, row) => Math.max(maximum, row.length), 12)} columns`;
  }
  const zoom = $('sheet-zoom-value');
  if (zoom) zoom.textContent = `${state.sheetZoom}%`;
}
function jumpToSheetCell(reference) {
  if (launchAppId === 'sheets' && SHEET_DATA.goToName(reference)) return true;
  let target;
  try {
    target = sheetNavigation.parseCellAddress(reference);
    sheetNavigation.ensureCellExists(activeDoc().cells, target.row, target.col);
  } catch (error) {
    setStatus(error.message);
    return false;
  }
  resetSheetSelection(target.row, target.col);
  persist();
  renderSheet();
  renderToolbar();
  const input = sheetWrap.querySelector(`input[data-row="${target.row}"][data-col="${target.col}"]`);
  if (input) {
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  updateSheetFormulaBar();
  setStatus(`Selected ${sheetNavigation.formatCellAddress(target.row, target.col)}`);
  return true;
}
const ribbonTabs = {
  pages: ['home', 'insert', 'layout', 'review', 'view'],
  sheets: launchAppId === 'sheets' ? ['home', 'insert', 'formulas', 'data', 'review', 'view', 'help'] : ['home', 'insert', 'formulas', 'data', 'view'],
  slides: ['home', 'insert', 'design', 'slideShow', 'view'],
  notes: ['home', 'insert', 'view']
};
function ribbonGroup(toolbar, label) {
  const group = document.createElement('div'); group.className = 'ribbon-group';
  const commands = document.createElement('div'); commands.className = 'ribbon-command-row';
  const caption = document.createElement('span'); caption.className = 'ribbon-group-label'; caption.textContent = label;
  group.append(commands, caption); toolbar.append(group); return commands;
}
function renderRibbonTabs() {
  const tabs = $('ribbon-tabs'); tabs.innerHTML = '';
  (ribbonTabs[state.app] || ['home']).forEach(tabKey => {
    const tab = launchAppId === 'sheets' ? sheetsTabName(tabKey) : t(`ribbon.${tabKey}`);
    const button = document.createElement('button'); button.className = 'ribbon-tab'; button.textContent = tab;
    button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(state.ribbonTab === tabKey));
    button.classList.toggle('active', state.ribbonTab === tabKey);
    button.addEventListener('click', () => { state.ribbonTab = tabKey; renderToolbar(); }); tabs.append(button);
  });
}
function renderToolbar() {
  const toolbar = $('toolbar'); toolbar.innerHTML = ''; renderRibbonTabs();
  if (launchAppId === 'sheets' && state.app === 'sheets') { addSheetsRibbon(toolbar, state.ribbonTab); return; }
  const label = (key) => t(`common.${key}`);
  const group = (key) => ribbonGroup(toolbar, label(key));
  const addButton = (container, label, action, title = label) => {
    const button = document.createElement('button'); button.className = 'tool'; button.textContent = label; button.title = title;
    button.addEventListener('click', action); container.append(button); return button;
  };
  const app = state.app, tab = state.ribbonTab;
  if (app === 'pages') {
    if (tab === 'home') {
      const font = group('text');
      [[label('bold'),'bold'],[label('italic'),'italic'],[label('underline'),'underline'],[label('heading1'),'heading'],[label('heading2'),'subheading']].forEach(([label, cmd]) => addButton(font, label, () => {
        editor.focus(); if (cmd === 'heading') document.execCommand('formatBlock', false, 'H1'); else if (cmd === 'subheading') document.execCommand('formatBlock', false, 'H2'); else document.execCommand(cmd); persist();
      }, label));
      const para = group('paragraph');
      addButton(para, label('bullets'), () => { editor.focus(); document.execCommand('insertUnorderedList'); persist(); });
      addButton(para, label('numbering'), () => { editor.focus(); document.execCommand('insertOrderedList'); persist(); });
      addButton(para, label('quote'), () => { editor.focus(); document.execCommand('formatBlock', false, 'BLOCKQUOTE'); persist(); });
      const edit = group('editing');
      addButton(edit, label('undo'), () => { editor.focus(); document.execCommand('undo'); persist(); });
      addButton(edit, label('redo'), () => { editor.focus(); document.execCommand('redo'); persist(); });
      addButton(group('export'), label('pdf'), exportPdf, 'Export as PDF');
    } else if (tab === 'insert') {
      const insert = group('tools');
      addButton(insert, label('table'), () => { editor.focus(); document.execCommand('insertHTML', false, '<table><tbody><tr><td> </td><td> </td></tr><tr><td> </td><td> </td></tr></tbody></table><p></p>'); persist(); });
      addButton(insert, label('horizontalLine'), () => { editor.focus(); document.execCommand('insertHorizontalRule'); persist(); });
      addButton(insert, label('date'), () => { editor.focus(); document.execCommand('insertText', false, new Date().toLocaleDateString()); persist(); });
    } else if (tab === 'layout') {
      const layout = group('paragraph');
      [[label('alignLeft'),'justifyLeft'],[label('centre'),'justifyCenter'],[label('alignRight'),'justifyRight'],[label('justify'),'justifyFull']].forEach(([label, command]) => addButton(layout, label, () => { editor.focus(); document.execCommand(command); persist(); }));
      const page = group('Page setup');
      const addPageSelect = (caption, key, options) => {
        const wrap = document.createElement('label'); wrap.className = 'page-setting'; wrap.textContent = caption;
        const select = document.createElement('select'); select.className = 'page-setting-select'; select.setAttribute('aria-label', caption);
        options.forEach(([value, text]) => { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); });
        const current = pageLayout.normalizePageLayout(activeDoc().pageSettings || {}); select.value = current[key];
        select.addEventListener('change', () => { const next = pageLayout.normalizePageLayout({ ...activeDoc().pageSettings, [key]: select.value }); activeDoc().pageSettings = next; applyPageLayout(); persist(); });
        wrap.append(select); page.append(wrap);
      };
      addPageSelect('Paper', 'size', [['A4','A4'],['Letter','US Letter'],['Legal','US Legal']]);
      addPageSelect('Orientation', 'orientation', [['portrait','Portrait'],['landscape','Landscape']]);
      addPageSelect('Margins', 'margin', [['normal','Normal'],['narrow','Narrow'],['moderate','Moderate'],['wide','Wide']]);
    } else if (tab === 'review') {
      const review = group('proofing');
      addButton(review, label('wordCount'), () => { const count = (editor.innerText.trim().match(/\S+/g) || []).length; setStatus(`${count} ${t('common.words')}`); });
      addButton(review, label('spellCheck'), () => { editor.spellcheck = !editor.spellcheck; setStatus(`Spell check ${editor.spellcheck ? 'on' : 'off'}`); });
    } else {
      const view = group('zoom');
      addButton(view, label('zoomOut'), () => changeEditorZoom(-10)); addButton(view, '100%', () => { state.editorZoom = 100; applyEditorZoom(); }); addButton(view, label('zoomIn'), () => changeEditorZoom(10));
      addButton(view, label('focusMode'), () => { state.focusMode = !state.focusMode; $('workspace').classList.toggle('focus-mode', state.focusMode);
    $('workspace').classList.toggle('todo-mode', state.app === 'todo'); });
    }
  } else if (app === 'sheets') {
    if (tab === 'home') {
      const grid = group('cells'); addButton(grid, `+ ${label('row')}`, () => addSheetRow()); addButton(grid, `+ ${label('column')}`, () => addSheetColumn());
      const style = selectedCellStyle();
      const formatting = ribbonGroup(toolbar, 'Cell formatting');
      for (const [caption, property] of [['B', 'bold'], ['I', 'italic'], ['U', 'underline']]) {
        const button = addButton(formatting, caption, () => applySelectedCellStyle({ [property]: !selectedCellStyle()[property] }), property[0].toUpperCase() + property.slice(1));
        button.setAttribute('aria-pressed', String(style[property]));
        button.classList.toggle('active', style[property]);
      }
      addCellStyleSelect(formatting, 'Font family', [
        ['', 'Default (Inter)'],
        ['Inter', 'Inter'],
        ['Roboto', 'Roboto'],
        ['Open Sans', 'Open Sans'],
        ['IBM Plex Sans', 'IBM Plex Sans'],
        ['Playfair Display', 'Playfair Display'],
        ['Archivo', 'Archivo'],
        ['Geist Mono', 'Geist Mono'],
        ['Carter One', 'Carter One'],
        ['Aptos', 'Aptos — local font only'],
        ['Aptos Display', 'Aptos Display — local font only'],
        ['Aptos Mono', 'Aptos Mono — local font only'],
        ['Aptos Narrow', 'Aptos Narrow — local font only'],
        ['Aptos Serif', 'Aptos Serif — local font only']
      ], style.fontFamily || '', value => applySelectedCellStyle({ fontFamily: value || null }));
      addCellStyleSelect(formatting, 'Fill', [
        ['', 'None'], ['#EDF7F1', 'Soft green'], ['#FFF4CE', 'Soft yellow'], ['#F1F3F5', 'Light grey']
      ], style.fill || '', value => applySelectedCellStyle({ fill: value || null }));
      addCellStyleSelect(formatting, 'Text', [
        ['', 'Default'], ['#1E6847', 'Dark green'], ['#24334B', 'Navy'], ['#8A3434', 'Dark red']
      ], style.color || '', value => applySelectedCellStyle({ color: value || null }));
      addCellStyleSelect(formatting, 'Number', [
        ['general', 'General'], ['number', 'Number'], ['currency', 'Currency (AUD)'], ['percent', 'Percentage'], ['date', 'Date']
      ], style.numberFormat, value => applySelectedCellStyle({ numberFormat: value }));
      addButton(formatting, 'Clear format', clearSelectedCellStyle, 'Clear formatting on the selected cell');
      const editing = group('editing');
      addButton(editing, 'Undo', () => applySheetHistory('undo'), 'Undo the last spreadsheet change');
      addButton(editing, 'Redo', () => applySheetHistory('redo'), 'Redo the last undone spreadsheet change');
      const fill = group('fill');
      addButton(fill, 'Fill Down', fillSelectedRangeDown, 'Repeat the first selected row down the selected range');
      addButton(fill, 'Fill Right', fillSelectedRangeRight, 'Repeat the first selected column across the selected range');
    } else if (tab === 'insert') {
      const insert = group('tools');
      addButton(insert, label('newRow'), addSheetRow);
      addButton(insert, label('newColumn'), addSheetColumn);
      addButton(insert, 'Table', createStructuredTable, 'Create a formatted table from the selected cell range');
    } else if (tab === 'formulas') {
      const fn = group('functions');
      ['SUM','AVERAGE','MIN','MAX','COUNT'].forEach(name => addButton(fn, name, () => insertColumnFormula(name), `Insert ${name} formula for the selected column`));
    } else if (tab === 'data') {
      const data = group('sort');
      addButton(data, label('sortAZ'), () => sortSheetColumn(false));
      addButton(data, label('sortZA'), () => sortSheetColumn(true));
      const filterButton = addButton(data, 'Filter', toggleSheetAutoFilter, 'Turn worksheet filters on or off');
      filterButton.setAttribute('aria-pressed', String(activeDoc().autoFilter?.enabled === true));
      filterButton.classList.toggle('active', activeDoc().autoFilter?.enabled === true);
      const clearFilters = addButton(data, 'Clear all filters', clearAllSheetFilters, 'Show all rows on this worksheet');
      clearFilters.disabled = !Object.keys(activeDoc().autoFilter?.filters || {}).length;
      const table = selectedStructuredTable();
      addButton(data, 'Format as Table', createStructuredTable, 'Create a structured table from the selected cell range');
      const renameTable = addButton(data, 'Rename Table', renameStructuredTable, 'Rename the table containing the selected cell');
      renameTable.disabled = !table;
      const convertTable = addButton(data, 'Convert to Range', convertStructuredTableToRange, 'Keep the table data and formatting but remove table behaviour');
      convertTable.disabled = !table;
    } else {
      const view = group('zoom');
      addButton(view, label('zoomOut'), () => changeSheetZoom(-10)); addButton(view, `${state.sheetZoom}%`, () => { state.sheetZoom = 100; applySheetZoom(); }); addButton(view, label('zoomIn'), () => changeSheetZoom(10));
    }
  } else if (app === 'slides') {
    if (tab === 'home') {
      const slides = group('slides'); addButton(slides, label('newSlide'), addSlide); addButton(slides, label('duplicate'), duplicateSlide); addButton(slides, label('delete'), deleteSlide);
    } else if (tab === 'insert') {
      const insert = group('slideContent'); addButton(insert, label('titleSlide'), () => addSlideWithContent('Title', 'Add a subtitle')); addButton(insert, label('textSlide'), () => addSlideWithContent('New section', 'Add your points here'));
    } else if (tab === 'design') {
      const design = group('themes');
      [['Lavender','lavender'],['Midnight','midnight'],['Paper','paper']].forEach(([label, theme]) => addButton(design, label, () => setSlideTheme(theme)));
    } else if (tab === 'slideShow') {
      const show = group('startPresentation'); addButton(show, label('fromCurrentSlide'), presentSlides);
    } else {
      const view = group('zoom'); addButton(view, label('fitSlide'), () => { slideWrap.scrollTop = 0; setStatus('Slide fitted to workspace'); });
      addButton(view, label('slideCount'), () => setStatus(`${activeDoc().slides.length} slides`));
    }
  } else if (app === 'notes') {
    if (tab === 'home') {
      const note = group('note'); addButton(note, label('exportNote'), exportCurrent);
      addButton(note, label('clearNote'), () => { if (confirm('Clear this note?')) { $('notes-editor').value = ''; activeDoc().text = ''; persist(); } });
    } else if (tab === 'insert') {
      const insert = group('tools');
      addButton(insert, label('date'), () => insertNoteText(new Date().toLocaleDateString()));
      addButton(insert, label('divider'), () => insertNoteText('\n\n---\n\n'));
      addButton(insert, label('checklistItem'), () => insertNoteText('\n☐ '));
    } else {
      const view = group('zoom'); addButton(view, label('focusMode'), () => { state.focusMode = !state.focusMode; $('workspace').classList.toggle('focus-mode', state.focusMode); });
    }
  } else if (genericConfigs[app]) {
    const tools = group('tools');
    addButton(tools, 'New section', () => { editor.focus(); document.execCommand('insertHTML', false, '<h2>New section</h2><p>Start writing here.</p>'); persist(); });
    addButton(tools, 'Checklist', () => { editor.focus(); document.execCommand('insertHTML', false, '<p>☐ Task</p>'); persist(); });
    addButton(tools, 'Date', () => { editor.focus(); document.execCommand('insertText', false, new Date().toLocaleDateString()); persist(); });
    addButton(tools, 'Export PDF', exportPdf, 'Export the current Brightdesk module document as PDF');
  }
  if (state.installedDictionaries.length) {
    const dictionaryTools = ribbonGroup(toolbar, 'Dictionary');
    addButton(dictionaryTools, 'Check spelling', checkCurrentDocumentSpelling, 'Check this document with the selected open-source dictionary');
  }
}
// The filled cells take the word looks of the cell they copy, as Excel does. Null when the runs do not change.
function runsAfterFill(range, direction, cells) {
  const extras = activeDoc().extras;
  if (!extras?.runs) return null;
  const runs = sheetRichText.afterFill(extras.runs, range, direction, cells);
  if (JSON.stringify(runs) === JSON.stringify(extras.runs)) return null;
  const rest = { ...extras };
  delete rest.runs;
  return runs ? { ...rest, runs } : rest;
}
function fillSelectedRangeDown() {
  const range = currentSheetRange();
  if (range.rowCount < 2) { setStatus('Select at least two rows to Fill Down.'); return; }
  try {
    const cells = sheetFill.fillRangeDown(activeDoc().cells || [], range);
    const styles = cellFormatting.fillCellStylesDown(activeDoc().styles || {}, range);
    const extras = runsAfterFill(range, 'down', cells);
    const otherCellCount = activeDoc().worksheets
      .filter(sheet => sheet.id !== activeDoc().activeWorksheetId)
      .reduce((total, sheet) => total + (sheet.cells || []).reduce((count, line) => count + line.length, 0), 0);
    const nextCellCount = cells.reduce((count, line) => count + line.length, 0);
    if (otherCellCount + nextCellCount > sheetNavigation.MAX_SHEET_CELLS) {
      throw new RangeError('Fill Down would exceed the 250,000-cell workbook limit.');
    }
    recordSheetHistory();
    activeDoc().cells = cells;
    activeDoc().styles = styles;
    if (extras) activeDoc().extras = extras;
    persist();
    renderSheet();
    renderToolbar();
    setStatus(selectedRangeStatus('Filled down', range));
  } catch (error) { setStatus('Fill Down failed: ' + error.message); }
}
function fillSelectedRangeRight() {
  const range = currentSheetRange();
  if (range.columnCount < 2) { setStatus('Select at least two columns to Fill Right.'); return; }
  try {
    const cells = sheetFill.fillRangeRight(activeDoc().cells || [], range);
    const styles = cellFormatting.fillCellStylesRight(activeDoc().styles || {}, range);
    const extras = runsAfterFill(range, 'right', cells);
    const otherCellCount = activeDoc().worksheets
      .filter(sheet => sheet.id !== activeDoc().activeWorksheetId)
      .reduce((total, sheet) => total + (sheet.cells || []).reduce((count, line) => count + line.length, 0), 0);
    const nextCellCount = cells.reduce((count, line) => count + line.length, 0);
    if (otherCellCount + nextCellCount > sheetNavigation.MAX_SHEET_CELLS) {
      throw new RangeError('Fill Right would exceed the 250,000-cell workbook limit.');
    }
    recordSheetHistory();
    activeDoc().cells = cells;
    activeDoc().styles = styles;
    if (extras) activeDoc().extras = extras;
    persist();
    renderSheet();
    renderToolbar();
    setStatus(selectedRangeStatus('Filled right', range));
  } catch (error) { setStatus('Fill Right failed: ' + error.message); }
}
function addSheetRow() {
  try {
    const cells = sheetNavigation.appendSheetRow(activeDoc().cells || []);
    recordSheetHistory();
    activeDoc().cells = cells;
    renderSheet();
    persist();
  } catch (error) { setStatus('Could not add row: ' + error.message); }
}
function addSheetColumn() {
  try {
    const cells = sheetNavigation.appendSheetColumn(activeDoc().cells || []);
    recordSheetHistory();
    activeDoc().cells = cells;
    renderSheet();
    persist();
  } catch (error) { setStatus('Could not add column: ' + error.message); }
}
function insertColumnFormula(name) {
  const { row, col } = state.selectedCell; const column = letter(col);
  const start = row > 0 ? 1 : 2; const end = row > 0 ? row : Math.max(6, row + 6);
  const value = `=${name}(${column}${start}:${column}${end})`; setCell(row, col, value); renderSheet();
}
function resolveSheetFilterValue({ row, col }) {
  return cellNumeric(row, col);
}
function visibleSheetRowIndexes() {
  const rows = sheetDataTools.getVisibleRowIndexes(activeDoc().cells || [], activeDoc().autoFilter || sheetDataTools.createAutoFilterState(), {
    resolveValue: resolveSheetFilterValue
  });
  return launchAppId === 'sheets' ? SHEET_OBJECTS.shownRows(rows) : rows;
}
function keepSelectedSheetCellVisible() {
  const visibleRows = visibleSheetRowIndexes();
  if (visibleRows.includes(state.selectedCell.row)) return false;
  const nextRow = visibleRows.find(row => row > 0) ?? visibleRows[0] ?? 0;
  resetSheetSelection(nextRow, state.selectedCell.col);
  return true;
}
function refreshSheetAfterFilterableEdit() {
  if (!activeDoc().autoFilter?.enabled) {
    refreshSheetValues();
    return false;
  }
  const moved = keepSelectedSheetCellVisible();
  if (moved) {
    renderSheet();
    renderToolbar();
    const target = sheetWrap.querySelector(
      'input.grid-cell[data-row="' + state.selectedCell.row + '"][data-col="' + state.selectedCell.col + '"]'
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    updateSheetFormulaBar();
    return true;
  }
  refreshSheetValues();
  return false;
}
function toggleSheetAutoFilter() {
  const current = sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter);
  recordSheetHistory();
  activeDoc().autoFilter = sheetDataTools.setAutoFilterEnabled(current, !current.enabled);
  state.sheetFilterMenuColumn = null;
  if (current.enabled) state.sheetFilterSearch = '';
  keepSelectedSheetCellVisible();
  persist();
  renderSheet();
  renderToolbar();
  setStatus(activeDoc().autoFilter.enabled ? 'Filters are on for this worksheet' : 'Filters are off for this worksheet');
}
function clearAllSheetFilters() {
  const current = sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter);
  if (!Object.keys(current.filters).length) {
    setStatus('There are no active column filters to clear');
    return;
  }
  recordSheetHistory();
  activeDoc().autoFilter = sheetDataTools.clearAllColumnFilters(current);
  state.sheetFilterMenuColumn = null;
  state.sheetFilterSearch = '';
  keepSelectedSheetCellVisible();
  persist();
  renderSheet();
  renderToolbar();
  setStatus('All column filters cleared');
}
function clearSheetColumnFilter(column) {
  recordSheetHistory();
  activeDoc().autoFilter = sheetDataTools.clearColumnFilter(activeDoc().autoFilter, column);
  state.sheetFilterMenuColumn = null;
  state.sheetFilterSearch = '';
  keepSelectedSheetCellVisible();
  persist();
  renderSheet();
  renderToolbar();
  focusSheetFilterTrigger(column);
  setStatus('Filter cleared for column ' + letter(column));
}
function applySheetColumnFilter(column) {
  const values = state.sheetFilterValues;
  const selected = [...state.sheetPendingFilterValues];
  const allSelected = selected.length === values.length && values.every(value => state.sheetPendingFilterValues.has(value));
  recordSheetHistory();
  activeDoc().autoFilter = allSelected
    ? sheetDataTools.clearColumnFilter(activeDoc().autoFilter, column)
    : sheetDataTools.setColumnFilter(activeDoc().autoFilter, column, selected);
  state.sheetFilterMenuColumn = null;
  state.sheetFilterSearch = '';
  keepSelectedSheetCellVisible();
  persist();
  renderSheet();
  renderToolbar();
  focusSheetFilterTrigger(column);
  const activeFilters = Object.keys(activeDoc().autoFilter.filters).length;
  const visibleCount = Math.max(0, visibleSheetRowIndexes().length - 1);
  const dataCount = Math.max(0, (activeDoc().cells || []).length - 1);
  setStatus('Showing ' + visibleCount + ' of ' + dataCount + ' data rows · ' + activeFilters + ' column filter' + (activeFilters === 1 ? '' : 's'));
}
function openSheetFilterMenu(column) {
  if (!activeDoc().autoFilter?.enabled) {
    setStatus('Turn on Filter from the Data tab first');
    return;
  }
  const values = sheetDataTools.getUniqueColumnValues(activeDoc().cells || [], column, {
    resolveValue: resolveSheetFilterValue
  });
  const filters = sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter).filters;
  const hasSelection = Object.prototype.hasOwnProperty.call(filters, String(column));
  state.sheetFilterMenuColumn = column;
  state.sheetFilterValues = values;
  state.sheetPendingFilterValues = new Set(hasSelection ? filters[String(column)] : values);
  state.sheetFilterSearch = '';
  renderSheet();
  const search = sheetWrap.querySelector('.sheet-filter-search');
  search?.focus({ preventScroll: true });
}
function focusSheetFilterTrigger(column) {
  const trigger = sheetWrap.querySelector('.sheet-filter-trigger[data-column="' + column + '"]');
  trigger?.focus({ preventScroll: true });
}
function closeSheetFilterMenu() {
  const column = state.sheetFilterMenuColumn;
  state.sheetFilterMenuColumn = null;
  state.sheetFilterSearch = '';
  renderSheet();
  if (column !== null) focusSheetFilterTrigger(column);
}
function renderSheetFilterMenu(cell, column) {
  if (state.sheetFilterMenuColumn !== column) return;
  const menu = document.createElement('div');
  menu.className = 'sheet-filter-menu';
  // The grid always runs from left to right. The menu runs the way its language is read.
  menu.dir = document.documentElement.dir || 'ltr';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', 'Filter options for column ' + letter(column));
  menu.addEventListener('click', event => event.stopPropagation());
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheetFilterMenu();
    }
  });

  const heading = document.createElement('div');
  heading.className = 'sheet-filter-heading';
  heading.textContent = 'Filter column ' + letter(column);
  const search = document.createElement('input');
  search.className = 'sheet-filter-search';
  search.type = 'search';
  search.placeholder = 'Search values';
  search.setAttribute('aria-label', 'Search values in column ' + letter(column));
  search.value = state.sheetFilterSearch;
  const actions = document.createElement('div');
  actions.className = 'sheet-filter-selection-actions';
  const selectAll = document.createElement('button');
  selectAll.type = 'button';
  selectAll.className = 'sheet-filter-link';
  selectAll.textContent = 'Select all';
  const selectNone = document.createElement('button');
  selectNone.type = 'button';
  selectNone.className = 'sheet-filter-link';
  selectNone.textContent = 'Clear selection';
  actions.append(selectAll, selectNone);

  const status = document.createElement('div');
  status.className = 'sheet-filter-count';
  status.setAttribute('role', 'status');
  const options = document.createElement('div');
  options.className = 'sheet-filter-options';
  const footer = document.createElement('div');
  footer.className = 'sheet-filter-footer';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'sheet-filter-menu-button secondary';
  clear.textContent = 'Clear filter';
  clear.disabled = !Object.prototype.hasOwnProperty.call(activeDoc().autoFilter?.filters || {}, String(column));
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'sheet-filter-menu-button secondary';
  cancel.textContent = 'Cancel';
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'sheet-filter-menu-button primary';
  apply.textContent = 'Apply';
  footer.append(clear, cancel, apply);

  function updateStatus(matchCount) {
    status.textContent = state.sheetPendingFilterValues.size + ' selected · ' + matchCount + ' values';
  }
  function renderOptions() {
    options.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const matches = state.sheetFilterValues.filter(value =>
      (value === '' ? window.BrightdeskWindowWords.say('(Blanks)') : value).toLocaleLowerCase().includes(query)
    );
    matches.slice(0, 200).forEach(value => {
      const label = document.createElement('label');
      label.className = 'sheet-filter-option';
      // What is in the cells is never translated. Only the name for empty cells is.
      if (value !== '') label.dataset.ownWords = '';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = state.sheetPendingFilterValues.has(value);
      checkbox.setAttribute('aria-label', value === '' ? '(Blanks)' : value);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) state.sheetPendingFilterValues.add(value);
        else state.sheetPendingFilterValues.delete(value);
        updateStatus(matches.length);
      });
      const optionLabel = document.createElement('span');
      optionLabel.dir = 'auto';
      optionLabel.textContent = value === '' ? '(Blanks)' : value;
      label.append(checkbox, optionLabel);
      options.append(label);
    });
    if (matches.length > 200) {
      const limit = document.createElement('div');
      limit.className = 'sheet-filter-limit';
      limit.textContent = 'Showing 200 of ' + matches.length + ' matches. Search to narrow the list.';
      options.append(limit);
    }
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'sheet-filter-empty';
      empty.textContent = 'No matching values';
      options.append(empty);
    }
    updateStatus(matches.length);
  }
  search.addEventListener('input', () => {
    state.sheetFilterSearch = search.value;
    renderOptions();
  });
  selectAll.addEventListener('click', () => {
    state.sheetPendingFilterValues = new Set(state.sheetFilterValues);
    renderOptions();
  });
  selectNone.addEventListener('click', () => {
    state.sheetPendingFilterValues = new Set();
    renderOptions();
  });
  clear.addEventListener('click', () => clearSheetColumnFilter(column));
  cancel.addEventListener('click', closeSheetFilterMenu);
  apply.addEventListener('click', () => applySheetColumnFilter(column));

  menu.append(heading, search, actions, status, options, footer);
  cell.append(menu);
  renderOptions();
  // The menu is inside the grid, which is not translated, so it asks for its own words.
  window.BrightdeskWindowWords.show(menu);
}
function allOtherWorksheetTables(doc, activeWorksheetId = doc.activeWorksheetId) {
  return (doc.worksheets || [])
    .filter(sheet => sheet.id !== activeWorksheetId)
    .flatMap(sheet => Array.isArray(sheet.tables) ? sheet.tables : []);
}
function selectedStructuredTable() {
  return sheetTables.findTableAtCell(
    activeDoc().tables || [],
    state.selectedCell.row,
    state.selectedCell.col
  );
}
async function createStructuredTable() {
  const doc = activeDoc();
  const range = currentSheetRange();
  if (range.rowCount < 2) {
    setStatus('Select a header row and at least one data row before formatting as a table');
    return;
  }
  const existingTables = allOtherWorksheetTables(doc);
  const defaultName = 'Table' + (existingTables.length + (doc.tables || []).length + 1);
  const requestedName = await window.BrightdeskFrame.ask('Table name', defaultName);
  if (requestedName === null) return;
  try {
    recordSheetHistory();
    const table = sheetTables.createWorkbookTable(doc, range, requestedName);
    persist();
    renderSheet();
    renderToolbar();
    setStatus('Created table ' + table.name + ' · ' + table.columns.length + ' columns');
  } catch (error) {
    setStatus(error.message);
  }
}
async function renameStructuredTable() {
  const doc = activeDoc();
  const table = selectedStructuredTable();
  if (!table) {
    setStatus('Select a cell inside a table first');
    return;
  }
  const requestedName = await window.BrightdeskFrame.ask('Table name', table.name);
  if (requestedName === null) return;
  try {
    recordSheetHistory();
    const renamed = sheetTables.renameWorkbookTable(doc, table.id, requestedName);
    persist();
    renderSheet();
    renderToolbar();
    setStatus('Renamed table to ' + renamed.name);
  } catch (error) {
    setStatus(error.message);
  }
}
function convertStructuredTableToRange() {
  const doc = activeDoc();
  const table = selectedStructuredTable();
  if (!table) {
    setStatus('Select a cell inside a table first');
    return;
  }
  if (!window.confirm('Convert ' + table.name + ' to a normal cell range? Your cell values and formatting will remain.')) return;
  recordSheetHistory();
  sheetTables.removeWorkbookTable(doc, table.id);
  persist();
  renderSheet();
  renderToolbar();
  setStatus('Converted ' + table.name + ' to a normal range. Cell values and formatting were kept.');
}
function sortSheetColumn(descending) {
  if (activeDoc().extras?.merges?.length) {
    setStatus('Split the merged cells before sorting.');
    return;
  }
  recordSheetHistory();
  const doc = activeDoc();
  const worksheet = doc.worksheets?.find(sheet => sheet.id === doc.activeWorksheetId);
  const sorted = sheetDataTools.sortWorksheet(doc.cells || [], doc.styles || {}, state.selectedCell.col, {
    descending,
    worksheetName: worksheet?.name,
    resolveValue: resolveSheetFilterValue
  });
  doc.cells = sorted.cells;
  doc.styles = sorted.styles;
  if (worksheet?.name && sorted.destinationBySourceRow instanceof Map) {
    for (const otherWorksheet of doc.worksheets || []) {
      if (otherWorksheet.id === doc.activeWorksheetId || !Array.isArray(otherWorksheet.cells)) continue;
      otherWorksheet.cells = otherWorksheet.cells.map(row => Array.isArray(row)
        ? row.map(value => typeof value === 'string'
          ? sheetDataTools.translateExternalFormulaRow(value, sorted.destinationBySourceRow, worksheet.name)
          : value)
        : row);
    }
  }
  persist();
  keepSelectedSheetCellVisible();
  renderSheet();
  renderToolbar();
  setStatus('Sorted column ' + letter(state.selectedCell.col) + (descending ? ' Z to A' : ' A to Z'));
}
function applyPageLayout() {
  if (!pageLayout || state.app !== 'pages') return;
  const settings = pageLayout.normalizePageLayout(activeDoc().pageSettings || {});
  activeDoc().pageSettings = settings;
  Object.assign(editor.style, pageLayout.getPageStyle(settings));
  editor.style.maxWidth = 'calc(100% - 40px)';
}
function changeEditorZoom(delta) { state.editorZoom = Math.max(70, Math.min(160, state.editorZoom + delta)); applyEditorZoom(); }
function applyEditorZoom() { editor.style.fontSize = `${14 * state.editorZoom / 100}px`; setStatus(`Document zoom ${state.editorZoom}%`); }
function changeSheetZoom(delta) { state.sheetZoom = Math.max(70, Math.min(160, state.sheetZoom + delta)); applySheetZoom(); }
function applySheetZoom() { sheetWrap.style.zoom = `${state.sheetZoom}%`; setStatus(`Sheet zoom ${state.sheetZoom}%`); if (launchAppId === 'sheets') updateSheetsStatus(); }
function insertNoteText(value) { const input = $('notes-editor'); const start = input.selectionStart, end = input.selectionEnd; input.setRangeText(value, start, end, 'end'); activeDoc().text = input.value; persist(); input.focus(); }
function addSlideWithContent(title, body) { activeDoc().slides.push({ title, body }); activeDoc().current = activeDoc().slides.length - 1; renderSlides(); renderToolbar(); persist(); }
function setSlideTheme(theme) { state.slideTheme = theme; renderSlides(); setStatus(`${theme[0].toUpperCase()}${theme.slice(1)} theme selected`); }
function setCell(row,col,value) {
  const cells = activeDoc().cells;
  const current = String(cells?.[row]?.[col] ?? '');
  if (current === String(value ?? '')) return;
  if (launchAppId === 'sheets' && state.app === 'sheets' && SHEET_TOOLS.refuses(row, col, value)) return;
  recordSheetHistory();
  if (state.app === 'sheets') globalThis.BrightdeskMacros?.note({ do: 'cell', row, col, value: String(value ?? '') });
  if (state.app === 'sheets') keepRunsAfterEdit(row, col, current, String(value ?? ''));
  const updatedTableHeader = state.app === 'sheets'
    ? sheetTables.updateWorkbookTableHeader(activeDoc(), row, col, value)
    : null;
  if (!updatedTableHeader) {
    while (activeDoc().cells.length <= row) activeDoc().cells.push([]);
    while (activeDoc().cells[row].length <= col) activeDoc().cells[row].push('');
    activeDoc().cells[row][col] = String(value ?? '');
  }
  persist();
}
function renameWorksheetFromPrompt(worksheetId) {
  const worksheet = activeDoc().worksheets.find(sheet => sheet.id === worksheetId);
  if (!worksheet) return;
  // The name is typed on the tab itself.
  editSheetTabName(worksheet, requestedName => {
    recordSheetHistory('workbook');
    workbookModel.renameWorksheet(activeDoc(), worksheetId, requestedName);
    renderSheetTabs();
    renderSheet();
    renderToolbar();
    persist();
  });
}
function deleteWorksheetWithConfirmation(worksheetId) {
  const worksheet = activeDoc().worksheets.find(sheet => sheet.id === worksheetId);
  if (!worksheet) return;
  if (!window.confirm(`Delete the worksheet “${worksheet.name}”?`)) return;
  try {
    recordSheetHistory('workbook');
    workbookModel.deleteWorksheet(activeDoc(), worksheetId);
    resetSheetSelection();
    renderSheet();
    renderToolbar();
    persist();
  } catch (error) { window.alert(error.message); }
}
function renderSheetTabs() {
  const container = $('sheet-tabs');
  if (!container) return;
  const doc = activeDoc();
  const worksheets = Array.isArray(doc.worksheets) ? doc.worksheets : [];
  container.innerHTML = '';
  const list = document.createElement('div');
  list.className = 'sheet-tab-list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Worksheets');
  let draggedWorksheetId = '';
  worksheets.forEach((worksheet, index) => {
    if (worksheet.hidden) return;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'sheet-tab';
    tab.dataset.sheet = worksheet.id;
    if (worksheet.tabColour) {
      tab.classList.add('has-colour');
      tab.style.setProperty('--tab-colour', worksheet.tabColour);
    }
    tab.addEventListener('contextmenu', event => {
      event.preventDefault();
      openSheetTabMenu(worksheet.id, tab);
    });
    tab.textContent = worksheet.name;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(worksheet.id === doc.activeWorksheetId));
    tab.setAttribute('aria-controls', 'sheet-wrap');
    tab.title = 'Drag to move. Double-click to rename. Right-click for more.';
    tab.draggable = true;
    tab.addEventListener('click', () => {
      if (worksheet.id === doc.activeWorksheetId) return;
      workbookModel.activateWorksheet(doc, worksheet.id);
      resetSheetSelection();
      renderSheet();
      renderToolbar();
      persist();
    });
    tab.addEventListener('dblclick', () => renameWorksheetFromPrompt(worksheet.id));
    tab.addEventListener('keydown', event => {
      if (event.key === 'F2') { event.preventDefault(); renameWorksheetFromPrompt(worksheet.id); }
    });
    tab.addEventListener('dragstart', event => {
      draggedWorksheetId = worksheet.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', worksheet.id);
      tab.classList.add('dragging');
    });
    tab.addEventListener('dragend', () => { draggedWorksheetId = ''; tab.classList.remove('dragging'); });
    tab.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; });
    tab.addEventListener('drop', event => {
      event.preventDefault();
      const movedId = draggedWorksheetId || event.dataTransfer.getData('text/plain');
      if (!movedId || movedId === worksheet.id) return;
      const from = doc.worksheets.findIndex(item => item.id === movedId);
      if (from < 0) return;
      recordSheetHistory('workbook');
      workbookModel.moveWorksheet(doc, movedId, index);
      renderSheetTabs();
      persist();
    });
    list.append(tab);
  });
  container.append(...makeSheetTabTools(list, worksheets.length < workbookModel.MAX_WORKSHEETS));
  container.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function refreshSheetValues() {
  withSheetCalculator(showSheetValues);
}
function showSheetValues() {
  sheetWrap.querySelectorAll('input.grid-cell').forEach(input => {
    if (document.activeElement === input) return;
    const row = Number(input.dataset.row), col = Number(input.dataset.col);
    input.value = formattedCellValue(row, col);
    applyCellVisualStyle(input, row, col);
  });
  paintSheetRowHeights();
  if (launchAppId === 'sheets') SHEET_TOOLS.refresh();
  updateSheetFormulaBar();
}
// The cell as it was before the person started writing in it and gave chosen words a look. Escape puts it back.
function noteCellEntry(row, col) {
  const entry = state.cellEntry;
  if (entry && entry.row === row && entry.col === col) return;
  const runs = activeDoc().extras?.runs?.[sheetNavigation.formatCellAddress(row, col)];
  state.cellEntry = { row, col, raw: cellRaw(row, col), runs: runs ? structuredClone(runs) : null };
}
// Escape while writing in a cell takes back what was written and any looks given to chosen words, as in Excel.
// `bar` is the cell written in through the formula bar. False when there is nothing to take back.
function cancelCellEntry(input, bar) {
  const row = bar ? bar.row : Number(input.dataset.row);
  const col = bar ? bar.col : Number(input.dataset.col);
  const entry = state.cellEntry && state.cellEntry.row === row && state.cellEntry.col === col ? state.cellEntry : null;
  state.cellEntry = null;
  const written = bar ? input.value !== cellRaw(row, col) : input.dataset.edited === 'true';
  if (!entry && !written) return false;
  if (!bar) input.dataset.edited = 'false';
  if (!entry) {
    input.value = cellRaw(row, col);
    if (bar) sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`)?.focus({ preventScroll: true });
    return true;
  }
  setCell(row, col, entry.raw);
  const address = sheetNavigation.formatCellAddress(row, col);
  const extras = activeDoc().extras || {};
  const all = { ...(extras.runs || {}) };
  if (entry.runs) all[address] = entry.runs;
  else delete all[address];
  const rest = { ...extras };
  delete rest.runs;
  activeDoc().extras = Object.keys(all).length ? { ...rest, runs: all } : rest;
  persist();
  renderSheet();
  renderToolbar();
  const cell = sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`);
  input.value = entry.raw;
  if (cell) cell.focus({ preventScroll: true });
  return true;
}
function navigateSheetCell(input, event) {
  if (launchAppId === 'sheets' && event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey && cancelCellEntry(input)) {
    event.preventDefault();
    return true;
  }
  if (launchAppId === 'sheets' && event.key === ' ' && !event.ctrlKey && !event.shiftKey && !event.metaKey && input.dataset.edited !== 'true' && SHEET_VIEWS.tickChosen()) {
    event.preventDefault();
    return true;
  }
  const row = Number(input.dataset.row);
  const col = Number(input.dataset.col);
  if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    if (input.dataset.edited === 'true') {
      setCell(row, col, input.value);
      input.dataset.edited = 'false';
    }
    applySheetHistory(event.key.toLowerCase() === 'z' && !event.shiftKey ? 'undo' : 'redo');
    return true;
  }
  const target = sheetNavigation.getKeyboardNavigationTarget({
    row,
    col,
    key: event.key,
    shiftKey: event.shiftKey,
    value: input.value,
    selectionStart: input.selectionStart,
    selectionEnd: input.selectionEnd
  });
  if (!target) return false;

  event.preventDefault();
  state.cellEntry = null;
  if (input.dataset.edited === 'true') {
    setCell(row, col, input.value);
    input.dataset.edited = 'false';
  }

  const nextTarget = launchAppId === 'sheets' ? SHEET_TOOLS.landOn({ row, col }, target) : { ...target };
  const filterState = sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter);
  if (filterState.enabled) {
    const visibleRows = visibleSheetRowIndexes();
    if (!visibleRows.includes(nextTarget.row)) {
      const direction = nextTarget.row > row ? 1 : -1;
      let candidates = direction > 0
        ? visibleRows.filter(visibleRow => visibleRow > row)
        : visibleRows.filter(visibleRow => visibleRow < row).reverse();
      if (!candidates.length && nextTarget.row === row) {
        candidates = visibleRows
          .filter(visibleRow => visibleRow > 0)
          .sort((left, right) => Math.abs(left - row) - Math.abs(right - row));
      }
      if (!candidates.length) {
        event.preventDefault();
        keepSelectedSheetCellVisible();
        renderSheet();
        setStatus('No more visible rows in that direction');
        return true;
      }
      nextTarget.row = candidates[0];
    }
  }

  try {
    sheetNavigation.ensureCellExists(activeDoc().cells, nextTarget.row, nextTarget.col);
  } catch (error) {
    setStatus(error.message);
    return true;
  }

  resetSheetSelection(nextTarget.row, nextTarget.col);
  let next = sheetWrap.querySelector('input.grid-cell[data-row="' + nextTarget.row + '"][data-col="' + nextTarget.col + '"]');
  if (!next) {
    renderSheet();
    next = sheetWrap.querySelector('input.grid-cell[data-row="' + nextTarget.row + '"][data-col="' + nextTarget.col + '"]');
  }
  persist();
  renderToolbar();
  if (next) {
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  updateSheetFormulaBar();
  return true;
}

function renderSheet() {
  withSheetCalculator(drawSheet);
}
// Each sheet opens where it was left, and a new one opens at the top.
const sheetPlaces = new Map();
let drawnSheetId = null;
function keepSheetPlace() {
  const id = activeDoc().activeWorksheetId;
  if (id === drawnSheetId) return;
  if (drawnSheetId !== null) sheetPlaces.set(drawnSheetId, [sheetWrap.scrollTop, sheetWrap.scrollLeft]);
  drawnSheetId = id;
  [sheetWrap.scrollTop, sheetWrap.scrollLeft] = sheetPlaces.get(id) || [0, 0];
}
function forgetSheetPlaces() {
  sheetPlaces.clear();
  drawnSheetId = null;
}
// A long sheet has every row in its place, at its height, but only the rows near the screen have their cells.
// Drawing the cells of ten thousand rows takes many seconds and a lot of memory. Shorter sheets are drawn whole.
const LONG_SHEET_ROWS = 400;
const MOST_DRAWN_ROWS = 500;
const USUAL_ROW_HEIGHT = 22;
const sheetLines = new Map();
const sheetLinesNear = new Set();
let sheetLineWatch = null;
const isDrawnLine = ({ line }) => line.cells.length > 1;
function isLongSheet(count) {
  if (launchAppId !== 'sheets' || count <= LONG_SHEET_ROWS || SHEET_VIEWS.needsEveryRow()) return false;
  // Merged cells are drawn whole, so one that is very tall needs the whole sheet.
  return !(activeDoc().extras?.merges || []).some(({ top, bottom }) => bottom - top > LONG_SHEET_ROWS / 2);
}
// Frozen rows, the row being worked in and a screen or two from where the sheet was left.
function firstSheetLines(visible) {
  const id = activeDoc().activeWorksheetId;
  const top = id === drawnSheetId ? sheetWrap.scrollTop : (sheetPlaces.get(id)?.[0] ?? 0);
  const from = Math.max(0, Math.floor(top / USUAL_ROW_HEIGHT) - 20);
  const frozen = activeDoc().extras?.frozen?.rows || 0;
  return [0, state.selectedCell.row, ...visible.filter(row => row < frozen), ...visible.slice(from, from + 100)];
}
// Draws the cells of these rows and returns the rows that did not have them yet.
function drawSheetLines(wanted) {
  const rows = new Set(wanted);
  const merges = activeDoc().extras?.merges || [];
  for (let before = -1; before !== rows.size; ) {
    before = rows.size;
    for (const { top, bottom } of merges) {
      const all = Array.from({ length: bottom - top + 1 }, (_, index) => top + index);
      if (all.some(row => rows.has(row))) all.forEach(row => rows.add(row));
    }
  }
  const fresh = [...rows].map(row => sheetLines.get(row)).filter(entry => entry && !isDrawnLine(entry));
  fresh.forEach(entry => entry.drawCells());
  return fresh.map(({ line }) => line);
}
// Call this before looking for a cell that may be far from the screen.
function bringSheetLines(rows) {
  withSheetCalculator(() => {
    const fresh = drawSheetLines(rows);
    if (!fresh.length) return;
    SHEET_TOOLS.dressCells();
    fresh.forEach(showChosenSheetLine);
  });
}
const bringEverySheetLine = () => bringSheetLines(sheetLines.keys());
// Rows far from the screen give their cells back. A merged cell stays whole, and so does the row being written in.
function clearFarSheetLines() {
  const drawn = [...sheetLines].filter(([, entry]) => isDrawnLine(entry));
  if (drawn.length <= MOST_DRAWN_ROWS) return;
  const frozen = activeDoc().extras?.frozen?.rows || 0;
  const merges = activeDoc().extras?.merges || [];
  for (const [row, { line }] of drawn) {
    if (row === 0 || row < frozen || row === state.selectedCell.row || sheetLinesNear.has(line) || line.contains(document.activeElement)) continue;
    if (merges.some(({ top, bottom }) => row >= top && row <= bottom)) continue;
    line.replaceChildren(line.cells[0]);
  }
}
function watchSheetLines(isLong) {
  sheetLineWatch?.disconnect();
  sheetLineWatch = null;
  sheetLinesNear.clear();
  if (!isLong) return;
  sheetLineWatch = new IntersectionObserver(
    entries => {
      for (const { target, isIntersecting } of entries) sheetLinesNear[isIntersecting ? 'add' : 'delete'](target);
      if (SHEET_VIEWS.needsEveryRow()) return;
      bringSheetLines([...sheetLinesNear].map(line => Number(line.dataset.row)));
      clearFarSheetLines();
    },
    { root: sheetWrap, rootMargin: '900px 0px' }
  );
  for (const { line } of sheetLines.values()) sheetLineWatch.observe(line);
}
function drawSheet() {
  const rows = activeDoc().cells || (activeDoc().cells = clone(defaults.sheets.cells));
  const maxCols = rows.reduce((maximum, row) => Math.max(maximum, row.length), launchAppId === 'sheets' ? SHEETS_WINDOW_COLUMNS : 12);
  let visibleRowIndexes = visibleSheetRowIndexes();
  // Empty rows fill the window. They are only kept once something is typed in them.
  if (launchAppId === 'sheets' && !Object.keys(activeDoc().autoFilter?.filters || {}).length) {
    for (let rowIndex = rows.length; rowIndex < SHEETS_WINDOW_ROWS; rowIndex += 1) visibleRowIndexes.push(rowIndex);
    visibleRowIndexes = SHEET_OBJECTS.shownRows(visibleRowIndexes);
  }
  const autoFilter = sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter);
  const table = document.createElement('table'); table.className = 'sheet';
  const thead = document.createElement('thead'), head = document.createElement('tr');
  const corner = document.createElement('th'); corner.textContent = ''; head.append(corner);
  for (let c = 0; c < maxCols; c += 1) {
    const th = document.createElement('th'); th.textContent = letter(c); head.append(th);
  }
  thead.append(head); table.append(thead);
  const tbody = document.createElement('tbody');
  const isLong = isLongSheet(visibleRowIndexes.length);
  sheetLines.clear();
  visibleRowIndexes.forEach(rowIndex => {
    const row = rows[rowIndex];
    const tr = document.createElement('tr');
    tr.dataset.row = rowIndex;
    const rowHeader = document.createElement('th');
    rowHeader.textContent = String(rowIndex + 1);
    rowHeader.setAttribute('scope', 'row');
    tr.append(rowHeader);
    const drawCells = () => {
      for (let c = 0; c < maxCols; c += 1) {
        const td = document.createElement('td');
        const input = document.createElement('input');
        input.className = 'grid-cell';
        input.value = formattedCellValue(rowIndex, c);
        input.dataset.row = rowIndex;
        input.dataset.col = c;
        input.setAttribute('aria-label', letter(c) + (rowIndex + 1));
        input.lang = state.proofingLanguage;
        applyCellVisualStyle(input, rowIndex, c);
        input.addEventListener('mousedown', event => {
          state.pendingMouseSelection = true;
          state.extendSelectionOnClick = Boolean(event.shiftKey && state.selectionAnchor);
          if (!state.extendSelectionOnClick) state.selectionAnchor = { row: rowIndex, col: c };
        });
        input.addEventListener('focus', () => {
          if (state.cellEntry && (state.cellEntry.row !== rowIndex || state.cellEntry.col !== c)) state.cellEntry = null;
          state.selectedCell = { row: rowIndex, col: c };
          if (!state.pendingMouseSelection) {
            state.selectionAnchor = { row: rowIndex, col: c };
            state.selectedRange = sheetRange.rangeFromCells(state.selectionAnchor, state.selectedCell);
          }
          input.value = cellRaw(rowIndex, c);
          applySheetRangeHighlight();
          renderToolbar();
          updateSheetFormulaBar();
        });
        input.addEventListener('click', () => {
          const focus = { row: rowIndex, col: c };
          if (!state.extendSelectionOnClick) state.selectionAnchor = focus;
          state.selectedCell = focus;
          state.selectedRange = sheetRange.rangeFromCells(state.selectionAnchor, focus);
          state.pendingMouseSelection = false;
          state.extendSelectionOnClick = false;
          applySheetRangeHighlight();
          renderToolbar();
          updateSheetFormulaBar();
        });
        input.addEventListener('blur', () => {
          if (input.dataset.edited !== 'true') input.value = formattedCellValue(rowIndex, c);
        });
        input.addEventListener('input', () => { input.dataset.edited = 'true'; });
        // Words with their own looks are drawn in their looks while they are written.
        if (launchAppId === 'sheets') {
          input.addEventListener('focus', () => paintWordsBeingWritten(input));
          input.addEventListener('blur', () => paintWordsBeingWritten(input));
        }
        input.addEventListener('change', () => {
          const changed = input.dataset.edited === 'true';
          if (changed) setCell(rowIndex, c, input.value);
          input.dataset.edited = 'false';
          if (changed) refreshSheetAfterFilterableEdit();
          else refreshSheetValues();
        });
        input.addEventListener('keydown', event => navigateSheetCell(input, event));
        td.append(input);
        // Runs are drawn in the cell, so only once the cell holds the input.
        if (launchAppId === 'sheets') paintCellRuns(input, rowIndex, c, cellFormatting.normalizeCellStyle(activeDoc().styles?.[sheetNavigation.formatCellAddress(rowIndex, c)]));
        if (rowIndex === 0 && autoFilter.enabled) {
          td.classList.add('sheet-filter-cell');
          input.classList.add('has-filter-button');
          const filterButton = document.createElement('button');
          filterButton.type = 'button';
          filterButton.className = 'sheet-filter-trigger';
          const activeColumnFilter = Object.prototype.hasOwnProperty.call(autoFilter.filters, String(c));
          filterButton.classList.toggle('has-filter', activeColumnFilter);
          filterButton.textContent = '▾';
          filterButton.title = window.BrightdeskWindowWords.say('Filter column ' + letter(c));
          filterButton.dataset.column = String(c);
          filterButton.setAttribute('aria-label', window.BrightdeskWindowWords.say((activeColumnFilter ? 'Edit active filter for column ' : 'Filter column ') + letter(c)));
          filterButton.setAttribute('aria-expanded', String(state.sheetFilterMenuColumn === c));
          filterButton.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            if (state.sheetFilterMenuColumn === c) closeSheetFilterMenu();
            else openSheetFilterMenu(c);
          });
          td.append(filterButton);
          renderSheetFilterMenu(td, c);
        }
        tr.append(td);
      }
    };
    sheetLines.set(rowIndex, { line: tr, drawCells });
    if (!isLong) drawCells();
    tbody.append(tr);
  });
  table.append(tbody);
  const place = [sheetWrap.scrollTop, sheetWrap.scrollLeft];
  if (isLong) drawSheetLines(firstSheetLines(visibleRowIndexes));
  sheetWrap.replaceChildren(table);
  [sheetWrap.scrollTop, sheetWrap.scrollLeft] = place;
  paintSheetRowHeights();
  keepSheetPlace();
  if (launchAppId === 'sheets') SHEET_TOOLS.placeAll();
  applySheetRangeHighlight();
  renderSheetTabs();
  updateSheetFormulaBar();
  watchSheetLines(isLong);
}

function renderSlides() {
  const doc=activeDoc(); if(!Array.isArray(doc.slides)||!doc.slides.length)doc.slides=[{title:t('common.newSlide'),body:''}];
  doc.current=Math.min(Math.max(0,doc.current||0),doc.slides.length-1); const slide=doc.slides[doc.current];
  slideWrap.innerHTML='';
  const stage=document.createElement('div');stage.className=`slide-stage theme-${state.slideTheme}`;
  const title=document.createElement('textarea');title.className='slide-title';title.value=slide.title||'';title.setAttribute('aria-label','Slide title');title.lang=state.proofingLanguage;
  const body=document.createElement('textarea');body.className='slide-body';body.value=slide.body||'';body.setAttribute('aria-label','Slide text');body.lang=state.proofingLanguage;
  title.addEventListener('input',()=>{slide.title=title.value;persist();});body.addEventListener('input',()=>{slide.body=body.value;persist();});
  stage.append(title,body);
  const controls=document.createElement('div');controls.className='slide-controls';
  const prev=document.createElement('button');prev.textContent='← Previous';prev.disabled=doc.current===0;prev.onclick=()=>{doc.current--;renderSlides();renderToolbar();};
  const count=document.createElement('span');count.textContent=`Slide ${doc.current+1} of ${doc.slides.length}`;
  const next=document.createElement('button');next.textContent='Next →';next.disabled=doc.current===doc.slides.length-1;next.onclick=()=>{doc.current++;renderSlides();renderToolbar();};
  controls.append(prev,count,next);slideWrap.append(stage,controls);
}
function addSlide(){activeDoc().slides.push({title:`Slide ${activeDoc().slides.length+1}`,body:''});activeDoc().current=activeDoc().slides.length-1;renderSlides();renderToolbar();persist();}
function duplicateSlide(){const d=activeDoc(),copy=clone(d.slides[d.current]);d.slides.splice(d.current+1,0,copy);d.current++;renderSlides();renderToolbar();persist();}
function deleteSlide(){const d=activeDoc();if(d.slides.length===1){alert('A presentation needs at least one slide.');return;}d.slides.splice(d.current,1);d.current=Math.max(0,d.current-1);renderSlides();renderToolbar();persist();}
function presentSlides() {
  const d = activeDoc();
  let i = d.current;
  const overlay = document.createElement('div');
  overlay.className = 'presentation-overlay bd-motion-overlay';
  overlay.dataset.state = 'closed';

  const slide = document.createElement('div');
  slide.className = 'presentation-slide';
  const title = document.createElement('h1');
  const body = document.createElement('p');
  const footer = document.createElement('div');
  footer.className = 'presentation-footer';
  footer.textContent = 'Click or press an arrow key to move · Esc to exit';
  slide.append(title, body, footer);
  overlay.append(slide);
  document.body.append(overlay);

  const draw = () => {
    title.textContent = d.slides[i].title;
    body.textContent = d.slides[i].body;
  };

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    overlay.dataset.state = 'closed';
    document.removeEventListener('keydown', key);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      overlay.remove();
      return;
    }

    const finish = event => {
      if (event.target !== overlay || event.propertyName !== 'opacity') return;
      overlay.removeEventListener('transitionend', finish);
      overlay.remove();
    };
    overlay.addEventListener('transitionend', finish);
    window.setTimeout(() => {
      overlay.removeEventListener('transitionend', finish);
      overlay.remove();
    }, 240);
  };

  const key = event => {
    if (event.key === 'Escape') {
      close();
    } else if (event.key === 'ArrowRight') {
      i = Math.min(d.slides.length - 1, i + 1);
      draw();
    } else if (event.key === 'ArrowLeft') {
      i = Math.max(0, i - 1);
      draw();
    }
  };

  requestAnimationFrame(() => {
    if (!closing && overlay.isConnected) overlay.dataset.state = 'open';
  });
  overlay.addEventListener('click', () => {
    if (closing || overlay.dataset.state !== 'open') return;
    i = Math.min(d.slides.length - 1, i + 1);
    draw();
  });
  document.addEventListener('keydown', key);
  draw();
}
function todoTasks() { return Array.isArray(activeDoc().tasks) ? activeDoc().tasks : (activeDoc().tasks = []); }
function saveTodoTasks() { persist(); $('todo-status').textContent = 'Saved on this device'; }
function replaceTodoTask(id, patch) {
  const tasks = todoTasks();
  const index = tasks.findIndex(task => task.id === id);
  if (index < 0) return;
  tasks[index] = window.BrightdeskTodoService.updateTask(tasks[index], patch);
  saveTodoTasks(); renderTodoWorkspace();
}
function renderTodoWorkspace() {
  const view = state.todoView || 'my-day';
  const titles = { 'my-day': 'My Day', important: 'Important', planned: 'Planned', tasks: 'Tasks', completed: 'Completed' };
  const descriptions = { 'my-day': 'Focus on what you want to get done today.', important: 'Keep your most important tasks close.', planned: 'See tasks that have a due date.', tasks: 'Everything you still need to do.', completed: 'Look back at what you have finished.' };
  $('todo-view-title').textContent = titles[view] || 'Tasks';
  $('todo-view-description').textContent = descriptions[view] || descriptions.tasks;
  $('todo-search').value = state.todoQuery || '';
  document.querySelectorAll('[data-todo-view]').forEach(button => button.classList.toggle('active', button.dataset.todoView === view));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const tasks = window.BrightdeskTodoService.filterTasks(todoTasks(), { view, query: state.todoQuery, today });
  $('todo-task-count').textContent = `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`;
  const list = $('todo-task-list'); list.innerHTML = '';
  if (!tasks.length) {
    const empty = document.createElement('div'); empty.className = 'todo-empty';
    const heading = document.createElement('b'); heading.textContent = state.todoQuery ? 'No matching tasks' : (view === 'completed' ? 'Nothing completed yet' : 'All clear for now');
    const message = document.createElement('p'); message.textContent = state.todoQuery ? 'Try another search.' : (view === 'my-day' ? 'Add a task above to start your day.' : 'Tasks that match this view will appear here.');
    empty.append(heading, message); list.append(empty); return;
  }
  tasks.forEach(task => {
    const card = document.createElement('article'); card.className = 'todo-task-card'; card.setAttribute('role','listitem');
    const main = document.createElement('div'); main.className = 'todo-task-main';
    const check = document.createElement('input'); check.type = 'checkbox'; check.checked = task.completed; check.className = 'todo-complete'; check.setAttribute('aria-label', task.completed ? `Restore ${task.title}` : `Complete ${task.title}`);
    check.addEventListener('change', () => { const tasksNow = todoTasks(); const i = tasksNow.findIndex(item => item.id === task.id); if (i >= 0) { tasksNow[i] = window.BrightdeskTodoService.setCompleted(tasksNow[i], check.checked); saveTodoTasks(); renderTodoWorkspace(); } });
    const textWrap = document.createElement('div'); textWrap.className = 'todo-task-text';
    const title = document.createElement('b'); title.className = task.completed ? 'completed' : ''; title.textContent = task.title;
    textWrap.append(title);
    if (task.notes) { const notes = document.createElement('p'); notes.textContent = task.notes; textWrap.append(notes); }
    const meta = document.createElement('div'); meta.className = 'todo-task-meta';
    if (task.dueDate) { const due = document.createElement('span'); due.textContent = `Due ${new Date(`${task.dueDate}T12:00:00`).toLocaleDateString()}`; if (!task.completed && task.dueDate < today) due.classList.add('overdue'); meta.append(due); }
    if (task.priority !== 'normal') { const priority = document.createElement('span'); priority.className = `todo-priority ${task.priority}`; priority.textContent = `${task.priority[0].toUpperCase()}${task.priority.slice(1)} priority`; meta.append(priority); }
    if (task.myDay) { const day = document.createElement('span'); day.textContent = 'My Day'; meta.append(day); }
    if (meta.childNodes.length) textWrap.append(meta);
    main.append(check, textWrap); card.append(main);
    const actions = document.createElement('div'); actions.className = 'todo-task-actions';
    const important = document.createElement('button'); important.type = 'button'; important.className = task.important ? 'todo-icon-button selected' : 'todo-icon-button'; important.textContent = task.important ? '★' : '☆'; important.title = task.important ? 'Remove from Important' : 'Mark as Important'; important.setAttribute('aria-label', important.title); important.addEventListener('click', () => replaceTodoTask(task.id, { important: !task.important })); actions.append(important);
    const myDay = document.createElement('button'); myDay.type = 'button'; myDay.className = 'todo-icon-button'; myDay.textContent = task.myDay ? '−' : '+'; myDay.title = task.myDay ? 'Remove from My Day' : 'Add to My Day'; myDay.setAttribute('aria-label', myDay.title); myDay.addEventListener('click', () => replaceTodoTask(task.id, { myDay: !task.myDay })); actions.append(myDay);
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'todo-text-button'; edit.textContent = 'Edit'; edit.addEventListener('click', () => { const form = card.querySelector('.todo-edit-form'); if (form) { form.hidden = !form.hidden; return; } const editForm = document.createElement('form'); editForm.className = 'todo-edit-form';
      const titleInput = document.createElement('input'); titleInput.type = 'text'; titleInput.maxLength = 240; titleInput.required = true; titleInput.value = task.title; titleInput.setAttribute('aria-label','Task title');
      const notesInput = document.createElement('textarea'); notesInput.value = task.notes || ''; notesInput.placeholder = 'Add notes'; notesInput.setAttribute('aria-label','Task notes');
      const dueInput = document.createElement('input'); dueInput.type = 'date'; dueInput.value = task.dueDate || ''; dueInput.setAttribute('aria-label','Due date');
      const priorityInput = document.createElement('select'); priorityInput.setAttribute('aria-label','Priority'); [['low','Low'],['normal','Normal'],['high','High']].forEach(([value,label]) => { const option = document.createElement('option'); option.value=value; option.textContent=label; priorityInput.append(option); }); priorityInput.value=task.priority;
      const save = document.createElement('button'); save.type='submit'; save.className='primary small-action'; save.textContent='Save'; const cancel = document.createElement('button'); cancel.type='button'; cancel.className='secondary small-action'; cancel.textContent='Cancel'; cancel.addEventListener('click',()=>editForm.remove());
      editForm.append(titleInput,notesInput,dueInput,priorityInput,save,cancel); editForm.addEventListener('submit',event=>{event.preventDefault();try{replaceTodoTask(task.id,{title:titleInput.value,notes:notesInput.value,dueDate:dueInput.value,priority:priorityInput.value});}catch(error){$('todo-status').textContent=error.message;}}); card.append(editForm); titleInput.focus(); }); actions.append(edit);
    const remove = document.createElement('button'); remove.type='button'; remove.className='todo-text-button danger'; remove.textContent='Delete'; remove.addEventListener('click',()=>{if(!window.confirm(`Delete “${task.title}”?`))return; activeDoc().tasks=window.BrightdeskTodoService.deleteTask(todoTasks(),task.id); saveTodoTasks(); renderTodoWorkspace();}); actions.append(remove);
    card.append(actions); list.append(card);
  });
}
function createTodoTask(event) {
  event.preventDefault();
  try {
    const input = $('todo-new-title');
    const task = window.BrightdeskTodoService.createTask({ title: input.value, myDay: state.todoView === 'my-day' });
    todoTasks().push(task); saveTodoTasks(); input.value = ''; renderTodoWorkspace(); input.focus();
  } catch (error) { $('todo-status').textContent = error.message; }
}

let selectedListId = null;
let listQuery = '';
let listStatusFilter = '';
function allLists() { const doc = activeDoc(); if (!Array.isArray(doc.lists)) doc.lists = []; return doc.lists; }
function currentList() { return allLists().find(list => list.id === selectedListId) || null; }
function saveLists() { persist(); const status = $('lists-status'); if (status) status.textContent = 'Saved on this device'; }
function renderListsWorkspace() {
  const lists = allLists();
  if (!selectedListId || !lists.some(list => list.id === selectedListId)) selectedListId = lists[0]?.id || null;
  const sidebar = $('lists-sidebar-items'); sidebar.innerHTML = '';
  lists.forEach(list => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'lists-side-item' + (list.id === selectedListId ? ' active' : '');
    button.textContent = list.title; button.addEventListener('click', () => { selectedListId = list.id; renderListsWorkspace(); }); sidebar.append(button);
  });
  const list = currentList();
  $('lists-empty').hidden = Boolean(list);
  $('lists-detail').hidden = !list;
  if (!list) { $('lists-title').textContent = 'Your lists'; $('lists-record-count').textContent = '0 records'; return; }
  $('lists-title').textContent = list.title;
  $('lists-description').textContent = list.description || 'Keep your records organised in one place.';
  const filtered = window.BrightdeskListsService.filterItems(list, { query: listQuery, status: listStatusFilter });
  $('lists-record-count').textContent = `${filtered.length} of ${list.items.length} records`;
  const table = $('lists-table'); table.innerHTML = '';
  const head = document.createElement('thead'), headRow = document.createElement('tr');
  list.columns.forEach(column => { const th = document.createElement('th'); th.textContent = column.name; headRow.append(th); });
  const actionsHead = document.createElement('th'); actionsHead.textContent = 'Actions'; headRow.append(actionsHead); head.append(headRow); table.append(head);
  const body = document.createElement('tbody');
  filtered.forEach(item => {
    const tr = document.createElement('tr');
    list.columns.forEach(column => { const td = document.createElement('td'); td.textContent = item.values[column.id] || '—'; tr.append(td); });
    const actions = document.createElement('td');
    const edit = document.createElement('button'); edit.type='button'; edit.className='lists-row-action'; edit.textContent='Edit'; edit.addEventListener('click',()=>openListRecordForm(item)); actions.append(edit);
    const remove = document.createElement('button'); remove.type='button'; remove.className='lists-row-action danger'; remove.textContent='Delete'; remove.addEventListener('click',()=>{if(!confirm('Delete this record?'))return;const next=window.BrightdeskListsService.deleteItem(list,item.id);replaceCurrentList(next);}); actions.append(remove);
    tr.append(actions); body.append(tr);
  });
  if (!filtered.length) { const tr=document.createElement('tr'),td=document.createElement('td'); td.colSpan=list.columns.length+1; td.className='lists-no-records'; td.textContent=listQuery||listStatusFilter?'No records match these filters.':'No records yet. Add your first record above.'; tr.append(td); body.append(tr); }
  table.append(body);
  const columnSelect=$('lists-sort-column'); columnSelect.innerHTML='';
  list.columns.forEach(column=>{const option=document.createElement('option');option.value=column.id;option.textContent=column.name;columnSelect.append(option);});
}
function replaceCurrentList(next) { const lists=allLists(),i=lists.findIndex(item=>item.id===next.id); if(i>=0)lists[i]=next; saveLists(); renderListsWorkspace(); }
function createBrightdeskList(event) {
  event.preventDefault();
  try { const title=$('lists-new-name').value; const description=$('lists-new-description').value; const list=window.BrightdeskListsService.createList({title,description}); allLists().push(list); selectedListId=list.id; $('lists-new-list-form').reset(); saveLists(); renderListsWorkspace(); }
  catch(error) { $('lists-status').textContent=error.message; }
}
function openListRecordForm(item=null) {
  const list=currentList(); if(!list)return;
  const form=$('lists-record-form'); form.innerHTML='';
  list.columns.forEach(column=>{
    const label=document.createElement('label'); label.className='lists-field'; label.textContent=column.name;
    let input;
    if(column.type==='choice'){input=document.createElement('select');(column.options||[]).forEach(value=>{const option=document.createElement('option');option.value=value;option.textContent=value;input.append(option);});}
    else {input=document.createElement('input');input.type=column.type==='date'?'date':'text';}
    input.name=column.id; input.value=item?.values?.[column.id]||''; if(column.required)input.required=true; label.append(input); form.append(label);
  });
  const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent=item?'Save changes':'Add record';form.append(save);
  const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='Cancel';cancel.addEventListener('click',()=>{form.hidden=true;});form.append(cancel);
  form.dataset.itemId=item?.id||'';form.hidden=false;
}
function saveListRecord(event) {
  event.preventDefault();const list=currentList();if(!list)return;
  try { const values={};list.columns.forEach(column=>{values[column.id]=$('lists-record-form').elements.namedItem(column.id)?.value||'';});
    const itemId=$('lists-record-form').dataset.itemId;
    const next=itemId?window.BrightdeskListsService.updateItem(list,itemId,{values}):window.BrightdeskListsService.addItem(list,{values});
    $('lists-record-form').hidden=true;replaceCurrentList(next);
  } catch(error) {$('lists-status').textContent=error.message;}
}
function addBrightdeskListColumn(event) {
  event.preventDefault();const list=currentList();if(!list)return;
  try { const name=$('lists-column-name').value;const type=$('lists-column-type').value;const options=$('lists-column-options').value.split(',').map(v=>v.trim()).filter(Boolean);
    const next=window.BrightdeskListsService.addColumn(list,{name,type,options});$('lists-column-form').reset();replaceCurrentList(next);
  } catch(error) {$('lists-status').textContent=error.message;}
}
function renameCurrentList() { const list=currentList();if(!list)return;const title=prompt('List name',list.title);if(title===null)return;try{replaceCurrentList(window.BrightdeskListsService.renameList(list,title));}catch(error){$('lists-status').textContent=error.message;} }
function deleteCurrentList() { const list=currentList();if(!list||!confirm(`Delete the list “${list.title}” and all its records?`))return;const lists=allLists();activeDoc().lists=lists.filter(item=>item.id!==list.id);selectedListId=null;saveLists();renderListsWorkspace(); }

function renderGenericWorkspace() {
  const doc = activeDoc();
  editor.hidden = false; sheetWrap.hidden = true; slideWrap.hidden = true; notesWrap.hidden = true;
  editor.contentEditable = 'true';
  editor.innerHTML = safeHtml(doc.html || `<h2>${escapeHtml(genericConfigs[state.app]?.heading || state.app)}</h2><p>${escapeHtml(genericConfigs[state.app]?.desc || 'Work locally in Brightdesk.')}</p><p></p>`);
  editor.oninput = () => { doc.html = editor.innerHTML; persist(); };
}

function renderAppManager() {
  const grid = $('app-manager-grid'); grid.innerHTML = '';
  $('manager-title').textContent = state.setupComplete ? t('manager.manageTitle') : t('manager.chooseTitle');
  $('manager-description').textContent = state.setupComplete
    ? t('manager.manageDesc')
    : t('manager.chooseDesc');
  $('manager-note').textContent = t('manager.note');
  $('finish-app-setup').textContent = state.setupComplete ? t('manager.done') : t('manager.installSelected');
  catalog.forEach(item => {
    const canInstall = item.availability === 'available';
    const selected = state.firstRunSelection.has(item.id);
    const isInstalled = installedApp(item.id);
    const card = document.createElement('article'); card.className = 'app-card';
    const preview = document.createElement('img'); preview.className = 'app-preview'; preview.src = `assets/apps/${item.id}.svg`; preview.alt = `${item.name} example screen`;
    preview.addEventListener('error', () => {
      const fallback = window.BrightdeskPlaceholder && window.BrightdeskPlaceholder.createPlaceholder({
        kind: 'image', size: 'compact', decorative: true, className: 'app-preview'
      });
      if (fallback) preview.replaceWith(fallback);
    }, { once: true });
    const header = document.createElement('div'); header.className = 'app-card-header';
    let icon;
    if (item.id === 'sheets') {
      icon = document.createElement('img');
      icon.className = 'app-icon-image app-card-app-icon';
      icon.src = 'assets/icons/sheets.svg';
      icon.alt = `${item.name} icon`;
      icon.width = 48; icon.height = 48;
    } else {
      icon = document.createElement('span');
      icon.className = `app-icon ${item.className}`;
      icon.textContent = item.icon;
    }
    const heading = document.createElement('div'); heading.className = 'app-card-heading';
    const name = document.createElement('b'); name.textContent = item.name;
    const subtitle = document.createElement('small'); subtitle.textContent = item.subtitle;
    heading.append(name, subtitle); header.append(icon, heading);
    const description = document.createElement('p'); description.textContent = item.description;
    const footer = document.createElement('div'); footer.className = 'app-card-footer';
    const version = document.createElement('span'); version.className = 'module-version'; version.textContent = `Module ${item.moduleVersion}`;
    footer.append(version);
    if (!canInstall) {
      const comingSoon = document.createElement('span'); comingSoon.className = 'app-state'; comingSoon.textContent = 'In development'; footer.append(comingSoon);
    } else if (!state.setupComplete) {
      const label = document.createElement('label'); label.className = 'app-select-label';
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = selected; check.addEventListener('change', () => {
        if (check.checked) state.firstRunSelection.add(item.id); else state.firstRunSelection.delete(item.id);
        renderAppManager();
      });
      label.append(check, document.createTextNode(` ${t('manager.includeApp')}`)); footer.append(label);
    } else {
      const action = document.createElement('button'); action.className = isInstalled ? 'secondary small-action' : 'primary small-action';
      action.textContent = isInstalled ? t('manager.remove') : t('manager.install');
      action.addEventListener('click', () => toggleAppInstall(item.id)); footer.append(action);
      const stateTag = document.createElement('span'); stateTag.className = isInstalled ? 'app-state installed' : 'app-state'; stateTag.textContent = isInstalled ? t('manager.inWorkspace') : t('manager.notInstalled');
      footer.append(stateTag);
    }

    card.append(preview, header, description, footer); grid.append(card);
  });
}
function toggleAppInstall(id) {
  if (!installableCatalog.some(item => item.id === id) || launchAppId) return;
  if (installedApp(id)) {
    if (state.installedApps.length === 1) { alert('Keep at least one product in your Brightdesk workspace.'); return; }
    state.installedApps = state.installedApps.filter(appId => appId !== id);
    if (state.app === id) { state.app = state.installedApps[0]; state.ribbonTab = 'home'; }
  } else { state.installedApps.push(id); }
  saveAppSetup(); render();
}
function completeAppSetup() {
  const selected = [...state.firstRunSelection].filter(id => installableCatalog.some(item => item.id === id));
  if (!selected.length) { alert('Choose at least one product.'); return; }
  state.installedApps = selected; state.setupComplete = true; state.app = selected[0]; state.view = 'workspace';
  saveAppSetup(); render();
}

function installedPack(code) { return state.installedLanguagePacks.find(pack => pack.code === code) || null; }
function proofingPack() { return installedPack(state.proofingLanguage) || installedPack(state.displayLanguage) || installedPack('en-AU'); }
function updateDocumentLanguage() {
  const lang = state.proofingLanguage || state.displayLanguage || 'en-AU';
  editor.lang = lang; $('notes-editor').lang = lang;
  sheetWrap.querySelectorAll('input').forEach(input => { input.lang = lang; });
  slideWrap.querySelectorAll('textarea').forEach(input => { input.lang = lang; });
}
function syncAppNavigation() {
  const host = $('dynamic-app-nav'); if (!host) return;
  host.innerHTML = '';
  catalog.filter(item => !['pages','sheets','slides','notes'].includes(item.id) && installedApp(item.id)).forEach(item => {
    const button=document.createElement('button'); button.className='nav'; button.dataset.app=item.id;
    const icon=document.createElement('span'); icon.className=`app-icon ${item.className}`; icon.textContent=item.icon;
    const label=document.createElement('span'); const name=document.createElement('b'); name.textContent=item.name; const sub=document.createElement('small'); sub.textContent=item.subtitle;
    label.append(name,sub); button.append(icon,label);
    button.addEventListener('click',()=>setApp(item.id)); host.append(button);
  });
}

// Every word somebody typed: cells, headings, and the names of sheets and tables.
function wordsInWorkbook() {
  const found = new Set();
  JSON.stringify(activeDoc(), (key, value) => {
    if (typeof value === 'string') found.add(value.trim());
    return value;
  });
  return found;
}
function showDisplayLanguage() {
  window.BrightdeskI18n.setPacks(state.installedLanguagePacks, state.displayLanguage);
  const pack = installedPack(state.displayLanguage);
  const english = installedPack('en-AU')?.translations || {};
  // Labels such as Bold come from the language pack itself, so their English names are read from there.
  const names = Object.entries(pack?.translations || {}).filter(([key]) => /^(?:common|ribbon)\./.test(key) && english[key]);
  // The question before closing is asked by the computer, so the desktop side needs the language too.
  void window.brightdesk.setWindowLanguage?.(state.displayLanguage)?.catch(error => console.warn('The question before closing stays in English.', error));
  window.BrightdeskWindowWords.setWords(pack?.windowWords, Object.fromEntries(names.map(([key, shown]) => [shown, english[key]])), wordsInWorkbook);
}
// The language of this computer sets the menus, spelling, dictation and typing font the first time
// Sheets opens. Only this computer's own settings are read, and nothing is sent anywhere. A setting the
// person changes themselves is remembered and never changed by this again.
const DICTATION_LANGUAGE_KEY = 'brightdesk-dictation-language';
const TYPING_FONT_KEY = 'brightdesk-typing-font';
const languageDetection = () => window.BrightdeskLanguageDetection;
function dictationLanguageCodes() {
  // The list of dictation languages is there only in a copy whose Dictate offers more than English.
  const listed = window['BrightdeskDictationLanguages']?.LANGUAGES;
  return Array.isArray(listed) && listed.length ? listed.map(language => language.code) : ['en'];
}
function spellingLanguageCodes() {
  // macOS checks spelling itself in the language of the text. Elsewhere only the dictionaries on this computer count.
  if (state.usesNativeMacSpellChecker) return state.languageCatalog.map(pack => pack.code);
  return state.installedDictionaries.map(item => item.locale);
}
async function readFontFamilies() {
  if (!window.brightdeskFonts) return [];
  try {
    // The font list on this computer. Reading it never uses the network.
    const { value } = await window.brightdeskFonts.call('getLibrary', {});
    return Array.isArray(value?.families) ? value.families : [];
  } catch { return []; }
}
function languageName(tag) {
  if (!tag) return '';
  // The language and its way of writing, without the place: "Welsh", not "Welsh (United Kingdom)".
  try { const locale = new Intl.Locale(tag); tag = locale.script ? `${locale.language}-${locale.script}` : locale.language; } catch { /* Keep the tag as it is. */ }
  try { return new Intl.DisplayNames([state.displayLanguage, 'en'], { type: 'language' }).of(tag) || tag; }
  catch { return state.languageCatalogue?.find(item => item.tag === tag)?.name || tag; }
}
function applyTypingFont() {
  document.getElementById('bd-typing-font-style')?.remove();
  document.body.classList.remove('bd-typing-font');
  // Only a font that is already on this computer. A font that needs a download is never loaded by this.
  if (!state.typingFont || !state.fontFamilies.some(item => item.family === state.typingFont && item.status === 'ready')) return;
  const usual = getComputedStyle(document.body).fontFamily;
  const style = document.createElement('style'); style.id = 'bd-typing-font-style';
  // Text the person types. Text that already has its own font keeps it.
  style.textContent = `.bd-typing-font :is([contenteditable="true"], textarea, input[type="text"], input:not([type])) { font-family: "${state.typingFont.replace(/["\\<>{};]/g, '')}", ${usual}; }`;
  document.head.append(style);
  document.body.classList.add('bd-typing-font');
}
function changeTypingFont(family, byPerson = true) {
  const ready = !family || state.fontFamilies.some(item => item.family === family && item.status === 'ready');
  if (!ready) return;
  state.typingFont = family || '';
  if (state.typingFont) localStorage.setItem(TYPING_FONT_KEY, state.typingFont); else localStorage.removeItem(TYPING_FONT_KEY);
  if (byPerson) languageDetection().markChosen(localStorage, 'font');
  applyTypingFont();
  renderLanguageManager();
}
async function useSpellingLanguage(code) {
  const pack = languageDetection().matchTag([code], state.languageCatalog.map(item => item.code));
  if (pack) {
    if (!installedPack(pack)) await window.brightdesk.installLanguagePack(pack);
    await refreshLanguageData();
    await changeProofingLanguage(pack, false);
  }
  // The exact dictionary, such as British rather than American English, when it is on this computer.
  if (state.installedDictionaries.some(item => item.locale === code)) {
    state.selectedDictionary = code;
    localStorage.setItem('brightdesk-selected-dictionary', code);
  }
}
async function followComputerLanguage({ again = false, fonts = true } = {}) {
  if (launchAppId !== 'sheets') return;
  const detection = languageDetection();
  if (again) { detection.followComputerAgain(localStorage); localStorage.removeItem(DICTATION_LANGUAGE_KEY); localStorage.removeItem(TYPING_FONT_KEY); state.typingFont = ''; }
  if (!detection.needsDetection(localStorage)) return;
  // Somebody who used Sheets before this change already has the languages they want. Keep them.
  if (!firstLanguageChoice && !again) {
    for (const setting of detection.SETTINGS) detection.markChosen(localStorage, setting);
  }
  const chosen = detection.readChosen(localStorage);
  if (localStorage.getItem(DICTATION_LANGUAGE_KEY)) chosen.dictation = true;
  const computer = state.computerLanguages || { languages: [...(navigator.languages || [navigator.language])], region: '' };
  const result = detection.detectLanguageChoices({
    systemLanguages: computer.languages, region: computer.region, catalogue: state.languageCatalogue,
    menuLanguages: state.languageCatalog.map(pack => pack.code), spellingLanguages: spellingLanguageCodes(),
    dictationLanguages: dictationLanguageCodes(), fontFamilies: state.fontFamilies
  });
  state.computerLanguage = result;
  const changes = detection.applyDetected(result, chosen);
  if (changes.menu && changes.menu !== state.displayLanguage) await changeDisplayLanguage(changes.menu, false);
  // Without a dictionary here, the text is still marked as written in the computer's language, as before.
  const textLanguage = changes.spelling || (!chosen.spelling && !result.menu.fallback ? result.menu.code : null);
  if (textLanguage) await useSpellingLanguage(textLanguage);
  if (changes.dictation) localStorage.setItem(DICTATION_LANGUAGE_KEY, changes.dictation);
  // Before the fonts are listed there is no font to choose yet. The next call finishes the job.
  if (!fonts) return;
  if (changes.font) changeTypingFont(changes.font, false);
  detection.markDetected(localStorage, result);
}
function renderComputerLanguageStatus() {
  const result = state.computerLanguage;
  const notes = [];
  if (result) {
    const name = languageName(result.language || result.detected);
    if (result.menu.fallback) notes.push(t('language.menuFallback').replace('{name}', name));
    if (!result.dictation.available) notes.push(t('language.dictationUnavailable').replace('{name}', name));
  }
  $('computer-language-status').textContent = notes.join(' ');
}
function renderTypingFontSetting() {
  const select = $('typing-font'); if (!select) return;
  select.innerHTML = '';
  select.append(new Option(t('language.typingFontUsual'), ''));
  const language = languageDetection().matchTag([state.proofingLanguage, state.displayLanguage], (state.languageCatalogue || []).map(item => item.tag));
  const writingSystems = state.languageCatalogue?.find(item => item.tag === language)?.writingSystems || ['Latin'];
  const suits = family => family.status === 'ready' && Array.isArray(family.scripts) && writingSystems.every(system => family.scripts.includes(system));
  const families = state.fontFamilies.filter(family => suits(family) || family.family === state.typingFont);
  for (const family of families) select.append(new Option(family.family, family.family));
  select.value = state.typingFont || '';
  const { suggestion } = languageDetection().fontFor(writingSystems, state.fontFamilies, language);
  $('typing-font-status').textContent = suggestion ? t('language.fontSuggestion').replace('{name}', languageName(language)).replace('{name2}', suggestion) : '';
}
async function refreshLanguageData() {
  const data = await window.brightdesk.listLanguagePacks();
  state.languageCatalog = data.available || [];
  state.installedLanguagePacks = data.installed || [];
  state.spellCheckerLanguages = data.spellCheckerLanguages || [];
  state.usesNativeMacSpellChecker = data.usesNativeMacSpellChecker === true;
  state.languageCatalogue = Array.isArray(data.catalogue) ? data.catalogue : [];
  if (data.computer) state.computerLanguages = data.computer;
  if (!installedPack(state.displayLanguage)) state.displayLanguage = 'en-AU';
  if (!installedPack(state.proofingLanguage)) state.proofingLanguage = state.displayLanguage;
  showDisplayLanguage();
  updateDocumentLanguage();
  try { await window.brightdesk.setProofingLanguage(state.proofingLanguage); } catch (error) { console.warn('Could not configure the proofing dictionary.', error); }
  localStorage.setItem('brightdesk-display-language', state.displayLanguage);
  localStorage.setItem('brightdesk-proofing-language', state.proofingLanguage);
}
function languageCard(pack, installed) {
  const card = document.createElement('article'); card.className = 'app-card language-card';
  const header = document.createElement('div'); header.className = 'app-card-header';
  const icon = document.createElement('span'); icon.className = 'language-code-mark'; icon.textContent = pack.code.split('-')[0].toUpperCase();
  const heading = document.createElement('div'); heading.className = 'app-card-heading';
  const name = document.createElement('b'); name.textContent = pack.name;
  const subtitle = document.createElement('small'); subtitle.textContent = `${pack.nativeName} · ${pack.code}`;
  heading.append(name, subtitle); header.append(icon, heading);
  const description = document.createElement('p'); description.textContent = installed ? t('language.installed') : t('language.install');
  const footer = document.createElement('div'); footer.className = 'app-card-footer';
  const stateLabel = document.createElement('span'); stateLabel.className = installed ? 'app-state installed' : 'app-state';
  stateLabel.textContent = pack.code === 'en-AU' ? 'Default · protected' : (installed ? 'Installed · protected' : ''); footer.append(stateLabel);
  if (installed) {
    // Installed language resources are bundled catalogue data and remain read-only.
  } else {
    const install = document.createElement('button'); install.className = 'primary small-action'; install.textContent = t('language.install');
    install.addEventListener('click', () => installLanguagePack(pack.code)); footer.append(install);
  }
  card.append(header, description, footer); return card;
}
function renderLanguageManager() {
  const installedGrid = $('installed-language-grid'), availableGrid = $('available-language-grid');
  installedGrid.innerHTML = ''; availableGrid.innerHTML = '';
  const display = $('display-language'), proofing = $('proofing-language');
  display.innerHTML = ''; proofing.innerHTML = '';
  const displayPlaceholder = document.createElement('option'); displayPlaceholder.value = ''; displayPlaceholder.textContent = t('language.selectDisplay'); display.append(displayPlaceholder);
  const proofingPlaceholder = document.createElement('option'); proofingPlaceholder.value = ''; proofingPlaceholder.textContent = t('language.selectProofing'); proofing.append(proofingPlaceholder);
  // All languages are in the list. Choosing one that is not installed yet installs it.
  for (const pack of [...state.languageCatalog].sort((left, right) => left.nativeName.localeCompare(right.nativeName))) {
    const displayOption = document.createElement('option'); displayOption.value = pack.code; displayOption.textContent = pack.nativeName; displayOption.lang = pack.code; display.append(displayOption);
  }
  for (const pack of state.installedLanguagePacks) {
    const proofingOption = document.createElement('option'); proofingOption.value = pack.code; proofingOption.textContent = `${pack.nativeName} (${pack.code})`; proofing.append(proofingOption);
    installedGrid.append(languageCard(pack, true));
  }
  display.value = state.displayLanguage; proofing.value = state.proofingLanguage;
  const installedCodes = new Set(state.installedLanguagePacks.map(pack => pack.code));
  state.languageCatalog.filter(pack => !installedCodes.has(pack.code)).forEach(pack => availableGrid.append(languageCard(pack, false)));
  if (!availableGrid.children.length) {
    const empty = document.createElement('p'); empty.className = 'language-empty'; empty.textContent = t('language.allInstalled'); availableGrid.append(empty);
  }
  $('proofing-status').textContent = state.usesNativeMacSpellChecker ? t('language.proofingNative') : (state.spellCheckerLanguages.includes(proofingPack()?.proofingCode || state.proofingLanguage) ? t('language.proofingSupported') : t('language.proofingUnavailable'));
  renderTypingFontSetting();
  renderComputerLanguageStatus();
  window.BrightdeskI18n.localizeStaticElements($('language-manager'));
  renderDictionaryManager();
}
async function refreshDictionaries() {
  const [installed, catalogue] = await Promise.all([
    window.brightdesk.listDictionaries(),
    window.brightdesk.listDictionaryCatalogue()
  ]);
  state.installedDictionaries = installed;
  state.dictionaryCatalogue = catalogue;
  if (!state.installedDictionaries.some(item => item.locale === state.selectedDictionary)) {
    const matching = state.installedDictionaries.find(item => item.locale.toLowerCase() === state.proofingLanguage.toLowerCase());
    state.selectedDictionary = matching?.locale || state.installedDictionaries[0]?.locale || '';
  }
  localStorage.setItem('brightdesk-selected-dictionary', state.selectedDictionary);
}
function renderDictionaryManager() {
  const grid = $('installed-dictionary-grid');
  const select = $('proofing-dictionary');
  if (!grid || !select) return;
  grid.innerHTML = ''; select.innerHTML = '';
  const placeholder = document.createElement('option'); placeholder.value = '';
  placeholder.textContent = state.installedDictionaries.length ? 'Choose a spelling dictionary' : 'No dictionaries installed';
  select.append(placeholder);
  for (const item of state.installedDictionaries) {
    const option = document.createElement('option'); option.value = item.locale;
    option.textContent = `${item.nativeName} (${item.locale})`; select.append(option);
    const card = document.createElement('article'); card.className = 'app-card language-card';
    const header = document.createElement('div'); header.className = 'app-card-header';
    const mark = document.createElement('span'); mark.className = 'language-code-mark'; mark.textContent = item.locale.split('-')[0].toUpperCase();
    const heading = document.createElement('div'); heading.className = 'app-card-heading';
    const name = document.createElement('b'); name.textContent = item.name;
    const subtitle = document.createElement('small'); subtitle.textContent = `${item.nativeName} · ${item.locale}`;
    heading.append(name, subtitle); header.append(mark, heading);
    const description = document.createElement('p'); description.textContent = `Licence: ${item.license} · Engine: ${item.engine}`;
    const source = document.createElement('small'); source.className = 'dictionary-source'; source.textContent = `Source: ${item.sourceUrl}`;
    const footer = document.createElement('div'); footer.className = 'app-card-footer';
    const status = document.createElement('span'); status.className = 'app-state installed'; status.textContent = 'Installed · protected'; footer.append(status);
    card.append(header, description, source, footer); grid.append(card);
  }
  select.value = state.selectedDictionary;
  $('dictionary-status').textContent = state.installedDictionaries.length
    ? `${state.installedDictionaries.length} spelling dictionary/dictionaries installed and available offline. The built-in OS spell checker remains available too.`
    : 'No additional dictionaries are installed. The built-in OS spell checker remains available; additional dictionary files are supplied only through official Brightdesk updates.';
  renderAvailableDictionaryCatalogue();
  renderToolbar();
}

function renderAvailableDictionaryCatalogue() {
  const grid = $('available-dictionary-grid');
  const search = $('dictionary-search');
  const count = $('dictionary-catalogue-count');
  if (!grid || !search || !count) return;
  const query = search.value.trim().toLocaleLowerCase();
  const matching = state.dictionaryCatalogue.filter(item =>
    `${item.name} ${item.nativeName} ${item.locale} ${item.license}`.toLocaleLowerCase().includes(query)
  );
  const visible = query ? matching.slice(0, 30) : matching.slice(0, 18);
  grid.innerHTML = '';
  count.textContent = query
    ? `${matching.length} matching catalogue entries${matching.length > visible.length ? ` · showing first ${visible.length}` : ''}`
    : `Showing ${visible.length} of ${matching.length} catalogue entries. Search to find more.`;

  for (const item of visible) {
    const card = document.createElement('article'); card.className = 'app-card language-card';
    const header = document.createElement('div'); header.className = 'app-card-header';
    const mark = document.createElement('span'); mark.className = 'language-code-mark'; mark.textContent = item.locale.split('-')[0].toUpperCase();
    const heading = document.createElement('div'); heading.className = 'app-card-heading';
    const name = document.createElement('b'); name.textContent = item.name;
    const subtitle = document.createElement('small'); subtitle.textContent = `${item.nativeName} · ${item.locale}`;
    heading.append(name, subtitle); header.append(mark, heading);
    const description = document.createElement('p'); description.textContent = `Licence: ${item.license} · Compatibility: Hunspell subset; advanced rules may need review`;
    const source = document.createElement('small'); source.className = 'dictionary-source'; source.textContent = `Source: ${item.upstream} · revision ${item.upstreamRevision.slice(0, 8)}`;
    const footer = document.createElement('div'); footer.className = 'app-card-footer';
    const status = document.createElement('span'); status.className = item.installed ? 'app-state installed' : 'app-state';
    status.textContent = item.installed ? 'Installed' : 'Not included in this build'; footer.append(status);
    card.append(header, description, source, footer); grid.append(card);
  }
  if (!visible.length) {
    const empty = document.createElement('p'); empty.className = 'language-empty'; empty.textContent = 'No dictionaries match that search.'; grid.append(empty);
  }
}

function currentDocumentText() {
  if (state.app === 'pages') return editor.innerText || '';
  if (state.app === 'notes') return $('notes-editor').value || '';
  if (state.app === 'slides') return (activeDoc().slides || []).map(slide => `${slide.title || ''}\n${slide.body || ''}`).join('\n');
  if (state.app === 'sheets') return (activeDoc().cells || []).flat().filter(value => !String(value ?? '').startsWith('=')).map(value => String(value ?? '')).join('\n');
  return '';
}
async function checkCurrentDocumentSpelling() {
  const locale = state.selectedDictionary;
  if (!locale) { $('dictionary-status').textContent = 'Choose or install a spelling dictionary first.'; return; }
  try {
    const result = await window.brightdesk.checkSpelling({ locale, text: currentDocumentText() });
    const issues = result.misspellings || [];
    $('dictionary-status').textContent = issues.length
      ? `${issues.length} possible misspelling(s) found using ${locale}.`
      : `No possible misspellings found using ${locale}.`;
    if (!issues.length) { alert(`Spelling check complete. No possible misspellings were found using ${locale}.`); return; }
    const lines = issues.slice(0, 40).map(item => `${item.word} (${item.occurrences})${item.suggestions.length ? ` — Suggestions: ${item.suggestions.join(', ')}` : ''}`);
    const extra = issues.length > 40 ? `\n…and ${issues.length - 40} more.` : '';
    const capped = result.truncated ? '\nOnly the first 200 unique words are shown.' : '';
    alert(`Possible spelling issues (${locale}):\n\n${lines.join('\n')}${extra}${capped}\n\nThis check reports suggestions only; it does not change your document.`);
  } catch (error) { $('dictionary-status').textContent = `Spell check failed: ${error.message}`; }
}
async function openLanguageManager() {
  state.view = 'languages';
  try { await refreshLanguageData(); await refreshDictionaries(); } catch (error) { console.error(error); $('language-status').textContent = error.message; }
  render();
}
async function installLanguagePack(code) {
  try {
    await window.brightdesk.installLanguagePack(code);
    await refreshLanguageData(); render(); $('language-status').textContent = t('language.packInstalled');
  } catch (error) { $('language-status').textContent = error.message; }
}
async function changeDisplayLanguage(code, byPerson = true) {
  if (!state.languageCatalog.some(pack => pack.code === code)) return;
  if (byPerson) window.BrightdeskLanguageDetection.markChosen(localStorage, 'menu');
  if (!installedPack(code)) {
    try { await window.brightdesk.installLanguagePack(code); }
    catch (error) { renderLanguageManager(); $('language-status').textContent = error.message; return; }
  }
  state.displayLanguage = code; localStorage.setItem('brightdesk-display-language', code);
  await refreshLanguageData();
  // At start-up this follows the computer's language while a person may already be typing in the chosen cell.
  drawKeepingWords(render);
}
async function changeProofingLanguage(code, byPerson = true) {
  if (!installedPack(code)) return;
  if (byPerson) window.BrightdeskLanguageDetection.markChosen(localStorage, 'spelling');
  state.proofingLanguage = code; localStorage.setItem('brightdesk-proofing-language', code); updateDocumentLanguage();
  const languageBase = code.split('-')[0].toLowerCase();
  const matchingDictionary = state.installedDictionaries.find(item => item.locale.toLowerCase() === code.toLowerCase()) ||
    state.installedDictionaries.find(item => item.locale.split('-')[0].toLowerCase() === languageBase);
  state.selectedDictionary = matchingDictionary ? matchingDictionary.locale : '';
  localStorage.setItem('brightdesk-selected-dictionary', state.selectedDictionary);
  const dictionarySelect = $('proofing-dictionary');
  if (dictionarySelect) dictionarySelect.value = state.selectedDictionary;
  try {
    const result = await window.brightdesk.setProofingLanguage(code);
    $('proofing-status').textContent = state.usesNativeMacSpellChecker ? t('language.proofingNative') : (result?.supported ? t('language.proofingSupported') : t('language.proofingUnavailable'));
  } catch (error) { $('proofing-status').textContent = error.message; }
}

// Draws the window again without losing the words of a person who is already typing while Sheets is still starting.
function drawKeepingWords(draw) {
  const surface = wordsSurface(document.activeElement);
  if (!surface) return draw();
  noteChosenWords(surface);
  const words = keptWords;
  const isEdited = surface.dataset.edited === 'true';
  draw();
  returnToWords(words);
  const now = wordsSurface(document.activeElement);
  if (now && isEdited) now.dataset.edited = 'true';
}
function render() {
  window.BrightdeskI18n.localizeStaticElements();
  document.querySelectorAll('.nav[data-app]').forEach(btn => {
    const appId = btn.dataset.app;
    const name = btn.querySelector('b'); if (name) name.textContent = t(`apps.${appId}`);
  });
  const manager = state.view === 'manager';
  const languages = state.view === 'languages';
  $('app-manager').hidden = !manager; $('language-manager').hidden = !languages;
  $('workspace').hidden = manager || languages; $('welcome').hidden = manager || languages || ['todo','lists','forms','planner','database','loop'].includes(state.app);
  $('app-title').textContent = manager ? t('sidebar.getApps') : (languages ? t('language.title') : (catalog.find(item => item.id === state.app)?.name || state.app));
  $('top-actions').hidden = manager || languages;
  if (manager) {
    $('save-status').textContent = t('manager.manageTitle'); renderAppManager();
  } else if (languages) {
    $('save-status').textContent = t('language.title'); renderLanguageManager();
  } else {
    const configKey = state.app;
    const coreWelcome = ['pages','sheets','slides','notes'].includes(configKey); $('welcome-title').textContent = coreWelcome ? t(`welcome.${configKey}Heading`) : (genericConfigs[configKey]?.heading || configKey); $('welcome-desc').textContent = coreWelcome ? t(`welcome.${configKey}Desc`) : (genericConfigs[configKey]?.desc || '');
    editor.setAttribute('data-placeholder', t('common.startTyping'));
    const doc = activeDoc();
    $('doc-title').value = doc.title || defaults[state.app].title;
    const isTodo = state.app === 'todo';
    const isLists = state.app === 'lists';
    const isForms = state.app === 'forms';
    const isPlanner = state.app === 'planner';
    const isDatabase = state.app === 'database';
    const isWorkspace = state.app === 'loop';
    $('todo-wrap').hidden = !isTodo; $('lists-wrap').hidden = !isLists; $('forms-wrap').hidden = !isForms; $('planner-wrap').hidden = !isPlanner; $('database-wrap').hidden = !isDatabase; $('workspace-app-wrap').hidden = !isWorkspace;
    $('sheet-formula-bar').hidden = state.app !== 'sheets';
    $('sheet-tabs').hidden = state.app !== 'sheets';
    $('sheet-status-bar').hidden = state.app !== 'sheets';
    $('open-button').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace; $('save-project').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace; $('export-button').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace;
    document.querySelector('.document-bar').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace; $('ribbon-tabs').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace; $('toolbar').hidden = isTodo || isLists || isForms || isPlanner || isDatabase || isWorkspace;
    editor.hidden = !['pages'].includes(state.app); sheetWrap.hidden = state.app !== 'sheets'; slideWrap.hidden = state.app !== 'slides'; notesWrap.hidden = !['notes'].includes(state.app);
    editor.innerHTML = state.app === 'pages' ? safeHtml(doc.html) : '';
    if (state.app === 'pages') applyPageLayout(); else editor.removeAttribute('style');
    $('notes-editor').value = state.app === 'notes' ? (doc.text || '') : '';
    updateDocumentLanguage();
    if (state.app === 'sheets') { renderSheet(); applySheetZoom(); updateSheetFormulaBar(); }
    if (state.app === 'slides') renderSlides();
    if (isTodo) renderTodoWorkspace();
    else if (isLists) renderListsWorkspace();
    else if (isForms) window.BrightdeskFormsUI.render();
    else if (isPlanner) window.BrightdeskPlannerUI.render();
    else if (isDatabase) window.BrightdeskDatabaseUI.render();
    else if (isWorkspace) window.BrightdeskWorkspaceUI.render();
    else if (!['pages','sheets','slides','notes'].includes(state.app)) renderGenericWorkspace();
    renderToolbar();
    $('workspace').classList.toggle('focus-mode', state.focusMode);
  }
  syncAppNavigation();
  document.querySelectorAll('.nav[data-app]').forEach(btn => {
    const visible = launchAppId ? btn.dataset.app === launchAppId : installedApp(btn.dataset.app); btn.hidden = !visible; btn.classList.toggle('active', !manager && !languages && btn.dataset.app === state.app);
  });
  $('manage-apps').hidden = Boolean(launchAppId);
  $('manage-apps').classList.toggle('active', manager);
  $('manage-languages').classList.toggle('active', languages);
}
function collectDocxBlocks() {
  const blocks=[];
  const walk=(el,type='paragraph')=>{
    if(el.nodeType===Node.TEXT_NODE){if(el.textContent.trim())blocks.push({type,text:el.textContent.trim()});return;}
    if(el.nodeType!==Node.ELEMENT_NODE)return;
    const tag=el.tagName.toLowerCase();const blockType=tag==='h1'?'h1':tag==='h2'?'h2':tag==='li'?'li':type;
    if(['p','div','h1','h2','h3','li','blockquote'].includes(tag)){
      const runs=[];const run=(node,style={})=>{if(node.nodeType===Node.TEXT_NODE){if(node.textContent)runs.push({text:node.textContent,...style});}else if(node.nodeType===Node.ELEMENT_NODE){const next={...style,bold:style.bold||['b','strong'].includes(node.tagName.toLowerCase()),italic:style.italic||['i','em'].includes(node.tagName.toLowerCase()),underline:style.underline||node.tagName.toLowerCase()==='u'};node.childNodes.forEach(n=>run(n,next));}};
      el.childNodes.forEach(n=>run(n));const text=runs.map(r=>r.text).join('').trim();if(text)blocks.push({type:blockType,text,bold:runs.length>0&&runs.every(r=>r.bold),italic:runs.length>0&&runs.every(r=>r.italic),underline:runs.length>0&&runs.every(r=>r.underline)});
    } else el.childNodes.forEach(n=>walk(n,type));
  };
  editor.childNodes.forEach(n=>walk(n));return blocks;
}
function exportPayload(){
  const doc=activeDoc(),title=$('doc-title').value||'Brightdesk file';doc.title=title;
  if(state.app==='pages')return {kind:'pages',title,html:editor.innerHTML,blocks:collectDocxBlocks()};
  if(state.app==='sheets') {
    workbookModel.syncActiveWorksheet(doc);
    return { kind: 'sheets', title, rows: doc.cells || [], worksheets: doc.worksheets, activeWorksheetId: doc.activeWorksheetId, formulaDefinitions: doc.formulaDefinitions, theme: doc.theme };
  }
  if(state.app==='slides')return {kind:'slides',title,slides:doc.slides||[]};
  return {kind:'notes',title,text:$('notes-editor').value||''};
}
async function exportCurrent(){try{const result=await window.brightdesk.exportFile(exportPayload());if(result?.canceled)return;setStatus('Exported successfully');}catch(error){alert(`Export failed: ${error.message}`);}}
async function exportPdf(){try{const result=await window.brightdesk.exportPdf({title:$('doc-title').value});if(!result?.canceled)setStatus('PDF exported');}catch(error){alert(`PDF export failed: ${error.message}`);}}
function importProject(data){
  if (launchAppId && data?.kind && data.kind !== launchAppId) throw new Error(`This Brightdesk ${appLabel(launchAppId)} installation opens ${appLabel(launchAppId)} files only.`);
  if(data?.docs && typeof data.docs === 'object'){
    state.docs={...clone(defaults),...data.docs};
    for (const id of Object.keys(configs)) if (!state.docs[id] || typeof state.docs[id] !== 'object') state.docs[id] = clone(defaults[id]);
    state.docs.sheets = workbookModel.normalizeWorkbook(state.docs.sheets, defaults.sheets.cells);
    const preferred = configs[state.app] ? state.app : 'pages';
    const target = state.setupComplete && installedApp(preferred) ? preferred : 'pages';
    if (!state.setupComplete || !installedApp(target)) { state.installedApps = [target]; state.setupComplete = true; }
    state.app = target; state.view = 'workspace'; state.ribbonTab = 'home'; state.focusMode = false;
    saveAppSetup(); return;
  }
  const kind=data?.kind;if(!configs[kind])throw new Error('This file could not be imported.');
  if (!installedApp(kind)) { state.installedApps.push(kind); state.setupComplete = true; saveAppSetup(); }
  if(kind==='pages')state.docs.pages={title:data.title||'Imported document',html:data.html?safeHtml(data.html):`<p>${escapeHtml(data.text||'')}</p>`};
  if(kind==='sheets') {
    const cells = (data.cells || []).map(row => row.map(value => String(value ?? '')));
    const worksheets = Array.isArray(data.worksheets) ? data.worksheets.map(sheet => ({
      ...sheet,
      cells: (sheet.cells || []).map(row => row.map(value => String(value ?? '')))
    })) : undefined;
    state.docs.sheets = workbookModel.normalizeWorkbook({
      title: data.title || 'Imported spreadsheet',
      cells,
      styles: data.styles,
      autoFilter: data.autoFilter,
      tables: data.tables,
      extras: data.extras,
      formulaDefinitions: data.formulaDefinitions,
      theme: data.theme,
      worksheets,
      activeWorksheetId: data.activeWorksheetId
    }, defaults.sheets.cells);
    forgetSheetPlaces();
    resetSheetSelection();
  }
  if(kind==='slides')state.docs.slides={title:data.title||'Imported presentation',slides:data.slides||clone(defaults.slides.slides),current:0};
  if(kind==='notes')state.docs.notes={title:data.title||'Imported note',text:data.text||''};
  state.app=kind; state.ribbonTab='home';
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
async function openFile(choose = () => window.brightdesk.openFile()) {
  try {
    const data = await SHEET_CARE.unlocked(await choose());
    if (!data) return;
    importProject(data);
    persist();
    render();
    const warnings = Array.isArray(data.warnings)
      ? data.warnings.filter(item => typeof item === 'string' && item.trim()).slice(0, 20)
      : [];
    if (warnings.length) {
      const { say } = window.BrightdeskWindowWords;
      const remaining = data.warnings.length > warnings.length
        ? '\n\n' + say(`More notices that are not shown: ${data.warnings.length - warnings.length}`)
        : '';
      setStatus('File opened with import notices');
      window.alert(say('The file opened, but some information was not imported:') + '\n\n' + warnings.map(text => say(text)).join('\n') + remaining);
    } else {
      setStatus('File opened');
    }
  } catch (error) {
    window.alert('Could not open file: ' + error.message);
  }
}
async function saveProject(){try{persist();const result=await window.brightdesk.saveProject({title:$('doc-title').value,docs:state.docs});if(!result?.canceled)setStatus('Project saved');}catch(error){alert(`Could not save project: ${error.message}`);}}
function setApp(app){if((launchAppId && app !== launchAppId) || !(configs[app] || genericConfigs[app]) || !installedApp(app))return;state.app=app;state.view='workspace';state.ribbonTab='home';render();persist();}

document.querySelectorAll('.nav[data-app]').forEach(btn=>btn.addEventListener('click',()=>setApp(btn.dataset.app)));
$('manage-apps').addEventListener('click',()=>{if (launchAppId) return; state.view='manager';render();});
$('manage-languages').addEventListener('click',openLanguageManager);
$('manage-voice-conversion').addEventListener('click', async () => {
  const button = $('manage-voice-conversion');
  button.disabled = true;
  try {
    await window.brightdesk.openVoiceConversion();
  } catch (error) {
    alert('Brightdesk Voice could not open: ' + (error?.message || 'conversion-failed'));
  } finally { button.disabled = false; }
});
$('display-language').addEventListener('change',event=>changeDisplayLanguage(event.target.value));
$('proofing-language').addEventListener('change',event=>changeProofingLanguage(event.target.value));
$('typing-font').addEventListener('change',event=>changeTypingFont(event.target.value));
$('follow-computer-language').addEventListener('click',async()=>{
  try { await followComputerLanguage({ again: true }); } catch (error) { console.warn('The language of this computer could not be used.', error); }
  render();
});
$('dictionary-search').addEventListener('input',renderAvailableDictionaryCatalogue);
$('proofing-dictionary').addEventListener('change',event=>{state.selectedDictionary=event.target.value;localStorage.setItem('brightdesk-selected-dictionary',state.selectedDictionary);renderToolbar();});
$('check-current-document').addEventListener('click',checkCurrentDocumentSpelling);
$('back-to-apps').addEventListener('click',()=>{state.view=state.setupComplete?'workspace':'manager';render();});
$('finish-app-setup').addEventListener('click',()=>{if(state.setupComplete){state.view='workspace';render();}else completeAppSetup();});
$('doc-title').addEventListener('change',()=>{activeDoc().title=$('doc-title').value;persist();});
sheetWrap.addEventListener('copy', writeSelectedCellToClipboard);
sheetWrap.addEventListener('cut', cutSelectedSheetCell);
sheetWrap.addEventListener('paste', pasteIntoSelectedSheetCell);

document.addEventListener('keydown', event => {
  if (state.app !== 'sheets' || state.view !== 'workspace') return;
  const sheetTabs = $('sheet-tabs');
  const target = event.target;
  if (!sheetWrap.contains(target) && !sheetTabs?.contains(target)) return;

  const action = sheetNavigation.getWorksheetShortcutAction(event);
  if (!action) return;

  const doc = activeDoc();
  const worksheets = Array.isArray(doc.worksheets) ? doc.worksheets : [];
  if (!worksheets.length) return;

  const shown = workbookModel.visibleWorksheets(doc);
  const currentIndex = shown.findIndex(worksheet => worksheet.id === doc.activeWorksheetId);
  if (currentIndex < 0) return;

  if (action === 'add-sheet') {
    if (worksheets.length >= workbookModel.MAX_WORKSHEETS) return;
    event.preventDefault();
    recordSheetHistory('workbook');
    workbookModel.addWorksheet(doc);
    resetSheetSelection();
  } else {
    const nextIndex = action === 'previous-sheet' ? currentIndex - 1 : currentIndex + 1;
    if (nextIndex < 0 || nextIndex >= shown.length) return;
    event.preventDefault();
    workbookModel.activateWorksheet(doc, shown[nextIndex].id);
    resetSheetSelection();
  }

  renderSheet();
  renderToolbar();
  persist();
});

$('sheet-name-box').addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    const moved = jumpToSheetCell(event.currentTarget.value);
    if (!moved) event.currentTarget.select();
  }
});
$('sheet-name-box').addEventListener('change', event => {
  if (document.activeElement === event.currentTarget) jumpToSheetCell(event.currentTarget.value);
});
$('formula-input').addEventListener('keydown', event => {
  if (launchAppId !== 'sheets' || event.key !== 'Escape' || event.ctrlKey || event.altKey || event.metaKey) return;
  if (cancelCellEntry(event.currentTarget, state.selectedCell)) event.preventDefault();
});
$('formula-input').addEventListener('change', event => {
  setCell(state.selectedCell.row, state.selectedCell.col, event.currentTarget.value);
  refreshSheetAfterFilterableEdit();
});
if (launchAppId === 'sheets') followChosenWords();
$('sheet-zoom-out').addEventListener('click', () => changeSheetZoom(-10));
$('sheet-zoom-in').addEventListener('click', () => changeSheetZoom(10));
$('sheet-zoom-reset').addEventListener('click', () => { state.sheetZoom = 100; applySheetZoom(); updateSheetFormulaBar(); });
editor.addEventListener('input',()=>{activeDoc().html=editor.innerHTML;persist();});
$('notes-editor').addEventListener('input',()=>{activeDoc().text=$('notes-editor').value;persist();});
$('todo-create-form').addEventListener('submit', createTodoTask);
$('todo-search').addEventListener('input', event => { state.todoQuery = event.target.value; renderTodoWorkspace(); });
document.querySelectorAll('[data-todo-view]').forEach(button => button.addEventListener('click', () => { state.todoView = button.dataset.todoView; renderTodoWorkspace(); }));
$('lists-new-list-form').addEventListener('submit', createBrightdeskList);
$('lists-record-form').addEventListener('submit', saveListRecord);
$('lists-add-record').addEventListener('click',()=>openListRecordForm());
$('lists-column-form').addEventListener('submit',addBrightdeskListColumn);
$('lists-search').addEventListener('input',event=>{listQuery=event.target.value;renderListsWorkspace();});
$('lists-status-filter').addEventListener('change',event=>{listStatusFilter=event.target.value;renderListsWorkspace();});
$('lists-sort-button').addEventListener('click',()=>{const list=currentList();if(!list)return;const sorted=window.BrightdeskListsService.sortItems(list.items,$('lists-sort-column').value,$('lists-sort-direction').value);list.items=sorted;saveLists();renderListsWorkspace();});
$('lists-rename').addEventListener('click',renameCurrentList);
$('lists-delete').addEventListener('click',deleteCurrentList);
$('lists-column-type').addEventListener('change',()=>{$('lists-column-options-wrap').hidden=$('lists-column-type').value!=='choice';});
$('export-button').addEventListener('click',exportCurrent);$('open-button').addEventListener('click',openFile);$('save-project').addEventListener('click',saveProject);
function setUpdateMessage(message, loading = false) {
  const msg = $('update-message');
  msg.hidden = false;
  if (!loading) {
    msg.textContent = message;
    return;
  }
  const spinner = document.createElement('span');
  spinner.className = 'bd-motion-spinner';
  spinner.setAttribute('aria-hidden', 'true');
  spinner.textContent = '◌';
  msg.replaceChildren(spinner, document.createTextNode(' ' + message));
}

$('updates-button').addEventListener('click', async () => {
  setUpdateMessage(t('common.updateChecking'), true);
  try {
    const result = await window.brightdesk.checkForUpdates();
    if (!result?.ok) setUpdateMessage(result?.message || 'Update checks are not configured yet.');
  } catch (error) {
    setUpdateMessage(`Update check failed: ${error.message}`);
  }
});
window.brightdesk.onUpdateState?.(updateState => {
  const loading = updateState.status === 'checking' || updateState.status === 'downloading';
  setUpdateMessage(updateState.message, loading);

  const addActionButton = (label, action, workingLabel) => {
    const button = document.createElement('button');
    button.className = 'text-button';
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = workingLabel;
      try {
        const result = await action();
        if (result?.ok === false) throw new Error(result.message || t('common.updateActionFailed'));
      } catch (error) {
        button.disabled = false;
        button.textContent = label;
        const detail = document.createElement('span');
        detail.textContent = error.message || t('common.updateActionFailed');
        $('update-message').append(' ', detail);
      }
    });
    $('update-message').append(' ', button);
  };

  if (updateState.status === 'available') {
    addActionButton(
      t('common.updateDownload'),
      () => window.brightdesk.downloadUpdate(),
      t('common.updateDownloadStarting')
    );
  }
  if (updateState.status === 'downloaded') {
    addActionButton(
      t('common.updateInstall'),
      () => window.brightdesk.installUpdate(),
      t('common.updateInstallStarting')
    );
  }
});
loadLocal();if(launchAppId==='sheets')startSheetsWindow();$('platform').textContent=`Brightdesk desktop · ${window.brightdesk.platform}`;
(async()=>{
  try {
    const version = await window.brightdesk.getVersion();
    if (version) { $('version-label').textContent = `Version ${version}`; $('footer-version').textContent = `Brightdesk ${version}`; }
  } catch (error) { console.warn('The desktop version could not be read.', error); }
  try { await refreshLanguageData(); } catch(error) { console.error('Language packs could not be loaded.',error); }
  try { await refreshDictionaries(); } catch(error) { console.error('Spelling dictionaries could not be loaded.',error); }
  try { await followComputerLanguage({ fonts: false }); } catch (error) { console.warn('The language of this computer could not be used.', error); }
  // Draw the work before waiting for the fonts. Listing them can take many seconds, and until the work is drawn
  // there is nothing to type in.
  drawKeepingWords(render);
  state.fontFamilies = await readFontFamilies();
  applyTypingFont();
  try { await followComputerLanguage(); } catch (error) { console.warn('The language of this computer could not be used.', error); }
  drawKeepingWords(render);
})();
