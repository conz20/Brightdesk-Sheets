// The keyboard shortcuts of Brightdesk Sheets. They follow the keys people already know from similar programs.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.BrightdeskSheetsShortcuts = api;
    root.BrightdeskShortcuts.begin({
      name: 'Brightdesk Sheets',
      groups: api.groups,
      window: {
        tabs: () => ribbonTabs.sheets,
        currentTab: () => state.ribbonTab,
        openTab: id => {
          state.ribbonTab = id;
          renderToolbar();
        },
        work: '#sheet-wrap',
        undo: () => applySheetHistory('undo'),
        redo: () => applySheetHistory('redo'),
        say: words => root.BrightdeskFrame.showMessage(words)
      }
    });
  }
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const style = changes => {
    applySelectedCellStyle(changes);
    renderToolbar();
  };
  const here = () => state.selectedCell;
  // While words are being written in a cell these keys move inside the words instead.
  const notTyping = event => event.target.dataset?.edited !== 'true' && !event.target.matches?.('#formula-input, #sheet-name-box, .bd-search');

  function enter(value) {
    setCell(here().row, here().col, value);
    renderSheet();
    go(here().row, here().col);
  }
  function copyAbove() {
    const { row, col } = here();
    if (row > 0) enter(BrightdeskSheetStructure.shiftDown(cellRaw(row - 1, col)));
  }
  function go(row, col) {
    jumpToSheetCell(sheetNavigation.formatCellAddress(row, col));
  }
  const lastCell = () => BrightdeskSheetStructure.lastCell(activeDoc().cells);
  function edge(down, right) {
    const { row, col } = BrightdeskSheetStructure.edgeOfBlock(activeDoc().cells, here(), down, right);
    go(row, col);
  }
  function choose(range) {
    chooseSheetsRange(range);
  }
  function extend(down, right) {
    const start = state.selectionAnchor || here();
    const { top, bottom, left, right: end } = currentSheetRange();
    const other = { row: start.row === top ? bottom : top, col: start.col === left ? end : left };
    const row = Math.max(0, other.row + down);
    const col = Math.max(0, other.col + right);
    choose({ top: Math.min(start.row, row), bottom: Math.max(start.row, row), left: Math.min(start.col, col), right: Math.max(start.col, col) });
    state.selectionAnchor = start;
  }
  // Chooses everything from the first cell to the end of the filled cells.
  function extendToEdge(down, right) {
    const start = state.selectionAnchor || here();
    const { top, bottom, left, right: end } = currentSheetRange();
    const other = { row: start.row === top ? bottom : top, col: start.col === left ? end : left };
    const next = BrightdeskSheetStructure.edgeOfBlock(activeDoc().cells, other, down, right);
    extend(next.row - other.row, next.col - other.col);
  }
  // Goes round the corners of the chosen cells.
  function nextCorner() {
    const range = currentSheetRange();
    const { top, left, bottom, right } = range;
    const corners = [
      [top, left],
      [top, right],
      [bottom, right],
      [bottom, left]
    ];
    const now = corners.findIndex(([row, col]) => row === here().row && col === here().col);
    const [row, col] = corners[(now + 1) % 4];
    state.selectedCell = { row, col };
    bringSheetLines([row]);
    sheetWrap.querySelector(`input[data-row="${row}"][data-col="${col}"]`)?.focus({ preventScroll: false });
    state.selectedRange = range;
    decorateSheetsGrid();
  }
  function chooseLine(kind) {
    const now = currentSheetRange();
    const [row, col] = lastCell();
    choose(kind === 'row' ? { ...now, left: 0, right: Math.max(col, now.right) } : { ...now, top: 0, bottom: Math.max(row, now.bottom) });
  }
  function chooseAll() {
    const [row, col] = lastCell();
    choose({ top: 0, left: 0, bottom: row, right: col });
  }
  function fillChosen() {
    const field = document.activeElement;
    const value = field.matches('.grid-cell, #formula-input') ? field.value : cellRaw(here().row, here().col);
    const { top, left, bottom, right } = currentSheetRange();
    for (let row = top; row <= bottom; row += 1) {
      for (let col = left; col <= right; col += 1) setCell(row, col, value);
    }
    if (field.dataset.edited) field.dataset.edited = 'false';
    renderSheet();
    choose({ top, left, bottom, right });
  }

  const groups = [
    {
      name: 'Format cells',
      entries: [
        { keys: ['Mod+B', 'Mod+2'], does: 'Bold', press: 'Bold' },
        { keys: ['Mod+I', 'Mod+3'], does: 'Italic', press: 'Italic' },
        { keys: ['Mod+U', 'Mod+4'], does: 'Underline', press: 'Underline' },
        { keys: 'Mod+5', does: 'Strikethrough', press: 'Strikethrough' },
        { keys: 'Mod+Shift+`', does: 'General number', run: () => style({ numberFormat: 'general' }) },
        { keys: 'Mod+Shift+1', does: 'Number with commas', run: () => style({ numberFormat: 'number' }) },
        { keys: 'Mod+Shift+3', does: 'Date', run: () => style({ numberFormat: 'date' }) },
        { keys: 'Mod+Shift+4', does: 'Currency', run: () => style({ numberFormat: 'currency' }) },
        { keys: 'Mod+Shift+5', does: 'Percentage', run: () => style({ numberFormat: 'percent' }) },
        { keys: 'Mod+Shift+7', does: 'Borders', press: 'Borders' }
      ]
    },
    {
      name: 'Type and fill',
      entries: [
        { keys: 'F2', does: 'Change what is in a cell', builtIn: true },
        { keys: 'Mod+;', does: "Today's date", run: () => enter(new Date().toLocaleDateString('en-CA')) },
        { keys: 'Mod+Shift+;', does: 'The time now', run: () => enter(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) },
        { keys: "Mod+'", does: 'Copy the cell above', run: () => copyAbove() },
        { keys: 'Mod+D', does: 'Fill down', press: 'Fill down' },
        { keys: 'Mod+R', does: 'Fill right', press: 'Fill right' },
        { keys: 'Mod+Enter', does: 'Put the same thing in every chosen cell', run: () => fillChosen() },
        { keys: 'Delete', does: 'Clear the chosen cells', builtIn: true },
        { keys: 'Space', does: 'Tick or untick the chosen boxes', builtIn: true }
      ]
    },
    {
      name: 'Rows and columns',
      entries: [
        { keys: ['Mod+Shift+=', 'Mod++'], does: 'Insert rows above', run: () => changeSheetLines('insert', 'row') },
        { keys: 'Mod+-', does: 'Delete rows', run: () => changeSheetLines('delete', 'row') },
        { keys: 'Mod+Alt+=', does: 'Insert columns on the left', run: () => changeSheetLines('insert', 'column') },
        { keys: 'Mod+Alt+-', does: 'Delete columns', run: () => changeSheetLines('delete', 'column') },
        { keys: 'Alt+Shift+ArrowRight', does: 'Group rows', run: () => SHEET_OBJECTS.tryGroup('row'), when: notTyping },
        { keys: 'Alt+Shift+ArrowLeft', does: 'Ungroup rows', run: () => SHEET_OBJECTS.ungroup('row'), when: notTyping },
        { keys: 'Mod+9', does: 'Hide rows', run: () => SHEET_ANALYSIS.hideRows() },
        { keys: 'Mod+Shift+9', does: 'Show hidden rows', run: () => SHEET_ANALYSIS.unhideRows() }
      ]
    },
    {
      name: 'Formulas and data',
      entries: [
        { keys: ['Alt+=', 'Mod+Shift+T'], does: 'AutoSum', press: 'AutoSum' },
        { keys: 'Mod+`', does: 'Show formulas or answers', run: () => toggleSheetFormulas() },
        { keys: ['Mod+T', 'Mod+L'], does: 'Make a table', press: 'Format as table' },
        { keys: 'Mod+Shift+L', does: 'Filter', press: 'Filter' },
        { keys: 'F7', does: 'Spelling', press: 'Spelling' },
        { keys: 'Shift+F3', does: 'Insert a function', run: () => SHEET_TOOLS.chooseFunction() },
        { keys: 'F4', does: 'Put $ signs on a reference, or take them off', run: () => SHEET_TOOLS.turnFixed() },
        { keys: 'Alt+F1', does: 'Column chart of these cells', run: () => SHEET_TOOLS.addChart('column') },
        { keys: 'Mod+F3', does: 'Name manager', run: () => SHEET_DATA.manageNames() },
        { keys: 'Mod+[', does: 'Arrows from the cells this formula uses', run: () => SHEET_OBJECTS.showMore(true), when: notTyping },
        { keys: 'Mod+]', does: 'Arrows to the formulas that use this cell', run: () => SHEET_OBJECTS.showMore(false), when: notTyping },
        { keys: 'Mod+E', does: 'Flash Fill', run: () => SHEET_TOOLS.flashFill() },
        { keys: 'Alt+ArrowDown', does: 'Open the drop-down list', run: () => SHEET_TOOLS.openList() },
        { keys: 'Shift+F2', does: 'Write a comment', run: () => SHEET_TOOLS.writeComment() },
        { keys: 'Mod+K', does: 'Add or change a link', run: () => SHEET_CARE.linkDialog() },
        { keys: 'Mod+Shift+K', does: 'Open the link in this cell', run: () => SHEET_CARE.openHere() },
        { keys: 'Mod+Shift+E', does: 'Email as text', press: 'Email text' }
      ]
    },
    {
      name: 'Move and choose',
      entries: [
        { keys: 'Mod+Shift+ArrowUp', does: 'Choose to the top of this block', run: () => extendToEdge(-1, 0), when: notTyping },
        { keys: 'Mod+Shift+ArrowDown', does: 'Choose to the bottom of this block', run: () => extendToEdge(1, 0), when: notTyping },
        { keys: 'Mod+Shift+ArrowLeft', does: 'Choose to the left of this block', run: () => extendToEdge(0, -1), when: notTyping },
        { keys: 'Mod+Shift+ArrowRight', does: 'Choose to the right of this block', run: () => extendToEdge(0, 1), when: notTyping },
        { keys: 'Mod+.', does: 'Next corner of the chosen cells', run: () => nextCorner(), when: notTyping },
        { keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], does: 'Next cell', builtIn: true },
        { keys: 'Mod+Home', does: 'First cell', run: () => go(0, 0), when: notTyping },
        { keys: 'Mod+End', does: 'Last cell in use', run: () => go(...lastCell()), when: notTyping },
        { keys: 'Mod+ArrowUp', does: 'Top of this block', run: () => edge(-1, 0), when: notTyping },
        { keys: 'Mod+ArrowDown', does: 'Bottom of this block', run: () => edge(1, 0), when: notTyping },
        { keys: 'Mod+ArrowLeft', does: 'Left of this block', run: () => edge(0, -1), when: notTyping },
        { keys: 'Mod+ArrowRight', does: 'Right of this block', run: () => edge(0, 1), when: notTyping },
        { keys: 'Shift+ArrowUp', does: 'Choose one more up', run: () => extend(-1, 0), when: notTyping },
        { keys: 'Shift+ArrowDown', does: 'Choose one more down', run: () => extend(1, 0), when: notTyping },
        { keys: 'Shift+ArrowLeft', does: 'Choose one more left', run: () => extend(0, -1), when: notTyping },
        { keys: 'Shift+ArrowRight', does: 'Choose one more right', run: () => extend(0, 1), when: notTyping },
        { keys: 'Ctrl+Space', does: 'Choose the column', run: () => chooseLine('column'), when: notTyping },
        { keys: 'Shift+Space', does: 'Choose the row', run: () => chooseLine('row'), when: notTyping },
        { keys: 'Mod+A', does: 'Choose everything in use', run: () => chooseAll(), when: notTyping },
        { keys: ['Mod+G', 'F5'], does: 'Go to a cell', run: () => $('sheet-name-box').select() },
        { keys: ['Mod+F', 'Mod+H'], does: 'Find and replace', press: 'Find' },
        { keys: 'Alt+F8', does: 'Macros', run: () => window.BrightdeskMacros.showList() }
      ]
    },
    {
      name: 'Sheets',
      entries: [
        { keys: 'Mod+PageDown', does: 'Next worksheet', builtIn: true },
        { keys: 'Mod+PageUp', does: 'Previous worksheet', builtIn: true },
        { keys: ['Shift+F11', 'Alt+Shift+F1'], does: 'New sheet', run: () => addSheetAt(activeDoc().worksheets.length) }
      ]
    }
  ];
  return Object.freeze({ groups });
});
