// Macros in Brightdesk Sheets: what the shared macro window has to know about cells, sheets and Undo.
// Loaded after the shortcuts and before app.js, whose helpers it uses once the window has started.
/* global $, state, activeDoc, ribbonTabs, renderToolbar, renderSheet, setCell, cellRaw, currentSheetRange, chooseSheetsRange, resetSheetSelection, persist, updateSheetFormulaBar, sheetNavigation, sheetWrap, sheetHistory, workbookHistory, workbookModel, clone */
/* exported startSheetsMacros, addSheetsMacroTools */

const sheetsMacroCell = () => sheetWrap.querySelector(`input.grid-cell[data-row="${state.selectedCell.row}"][data-col="${state.selectedCell.col}"]`);

// The cell that is being written in, with words that are not in the workbook yet.
function sheetsCellBeingWritten() {
  const field = document.activeElement;
  if (field?.id === 'formula-input') {
    const { row, col } = state.selectedCell;
    return field.value === cellRaw(row, col) ? null : { field, row, col };
  }
  return field?.matches?.('.grid-cell') && field.dataset.edited === 'true' ? { field, row: Number(field.dataset.row), col: Number(field.dataset.col) } : null;
}

function openSheetNamed(name) {
  const doc = activeDoc();
  const sheet = doc.worksheets.find(item => item.name === name && !item.hidden);
  if (!sheet) return false;
  if (sheet.id === doc.activeWorksheetId) return true;
  workbookModel.syncActiveWorksheet(doc);
  workbookModel.activateWorksheet(doc, sheet.id);
  resetSheetSelection();
  persist();
  renderSheet();
  renderToolbar();
  return true;
}

function startSheetsMacros() {
  const { groups } = window.BrightdeskSheetsShortcuts;
  const moves = new Set(
    groups.filter(group => group.name === 'Move and choose').flatMap(group => group.entries.filter(entry => entry.run).map(entry => entry.does))
  );
  const address = (row, col) => sheetNavigation.formatCellAddress(row, col);
  const one = (row, col) => ({ top: row, left: col, bottom: row, right: col });
  const edges = ({ top, left, bottom, right }) => ({
    top,
    left,
    bottom,
    right
  });
  const sheetName = () => activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId)?.name || '';
  const sameCells = (from, to) => Boolean(from) && ['top', 'left', 'bottom', 'right'].every(edge => from[edge] === to[edge]);

  window.BrightdeskMacros.start({
    store: 'brightdesk-sheets-macros',
    groups,
    work: '#sheet-wrap, #sheet-formula-bar',
    undoButtons: '.bd-quick button',
    dialog: window.BrightdeskFrame.dialog,
    say: words => window.BrightdeskFrame.showMessage(words),
    tabs: () => ribbonTabs.sheets,
    currentTab: () => state.ribbonTab,
    openTab: id => {
      state.ribbonTab = id;
      renderToolbar();
    },
    redraw: () => renderToolbar(),
    backToWork: () => sheetsMacroCell()?.focus({ preventScroll: true }),
    // Moving about is written down as the cells it ends on, whichever way somebody got there.
    isMove: name => moves.has(name),
    place: () => ({ sheet: sheetName(), cells: edges(currentSheetRange()) }),
    nowhere: place => ({ ...place, cells: null }),
    placeAfterCell: (place, { row, col }) => ({
      ...place,
      cells: one(row, col)
    }),
    placeSteps: (from, to) => {
      const isOther = from.sheet !== to.sheet;
      return [
        ...(isOther ? [{ do: 'sheet', name: to.sheet }] : []),
        ...(to.cells && (isOther || !sameCells(from.cells, to.cells)) ? [{ do: 'cells', ...to.cells }] : [])
      ];
    },
    // Words still being written are a step before the button that is pressed next.
    noteTyping: () => {
      const now = sheetsCellBeingWritten();
      if (now)
        window.BrightdeskMacros.note({
          do: 'cell',
          row: now.row,
          col: now.col,
          value: now.field.value
        });
    },
    finishTyping: () => {
      const now = sheetsCellBeingWritten();
      if (!now) return;
      setCell(now.row, now.col, now.field.value);
      if (now.field.id !== 'formula-input') now.field.dataset.edited = 'false';
      renderSheet();
    },
    startOf: () => ({ ...state.selectedCell }),
    distance: ({ row, col }) => ({
      down: state.selectedCell.row - row,
      right: state.selectedCell.col - col
    }),
    // The same steps from another cell. Formulas follow too, apart from the parts held with $.
    shift: (step, { down, right }) => {
      const move = (value, by) => {
        if (value + by < 0) throw new RangeError('There is no room for this macro here.');
        return value + by;
      };
      if (step.do === 'cells')
        return {
          ...step,
          top: move(step.top, down),
          bottom: move(step.bottom, down),
          left: move(step.left, right),
          right: move(step.right, right)
        };
      if (step.do !== 'cell') return step;
      const { mapReferences, GONE } = window.BrightdeskSheetReferences;
      const point = spot => ({
        ...spot,
        row: spot.fixedRow ? spot.row : spot.row + down,
        col: spot.fixedCol ? spot.col : spot.col + right
      });
      const value = mapReferences(step.value, ({ whole, start, end }) => {
        const [first, last] = [start, end].map(spot => spot && point(spot));
        const isOff = [first, last].some(spot => spot && ((whole !== 'column' && spot.row < 0) || (whole !== 'row' && spot.col < 0)));
        return isOff ? GONE : { start: first, end: last };
      });
      return {
        ...step,
        row: move(step.row, down),
        col: move(step.col, right),
        value
      };
    },
    steps: {
      cells: step => {
        sheetNavigation.ensureCellExists(activeDoc().cells, step.bottom, step.right);
        renderSheet();
        chooseSheetsRange(edges(step));
        sheetsMacroCell()?.focus({ preventScroll: true });
      },
      cell: step => {
        sheetNavigation.ensureCellExists(activeDoc().cells, step.row, step.col);
        setCell(step.row, step.col, step.value);
        // A locked sheet or a rule for the cell can refuse the words.
        if (cellRaw(step.row, step.col) !== step.value) return false;
        renderSheet();
        chooseSheetsRange(one(step.row, step.col));
        return true;
      },
      sheet: step => openSheetNamed(step.name)
    },
    detail: step => {
      if (step.do === 'sheet') return step.name;
      if (step.do === 'cell') return `${address(step.row, step.col)}: ${step.value}`;
      const [from, to] = [address(step.top, step.left), address(step.bottom, step.right)];
      return from === to ? from : `${from}:${to}`;
    },
    // Undo takes the whole macro back at once.
    asOne: async work => {
      const begun = sheetHistory.begin(workbookHistory, clone(activeDoc()));
      try {
        await work();
      } finally {
        sheetHistory.finish(workbookHistory, begun);
        updateSheetFormulaBar();
      }
    }
  });
}

function addSheetsMacroTools(toolbar) {
  const { group, tool } = window.BrightdeskFrame;
  const place = group(toolbar, 'Macros');
  window.BrightdeskMacros.addTools(choices => tool(place, { size: 'large', ...choices }));
}
