// Macros in Brightdesk Sheets: what the shared macro window has to know about cells, sheets and Undo.
// Loaded after the shortcuts and before app.js, whose helpers it uses once the window has started.
/* global SHEET_DRAW, bringSheetLines, $, state, activeDoc, ribbonTabs, renderToolbar, renderSheet, setCell, cellRaw, currentSheetRange, chooseSheetsRange, resetSheetSelection, persist, updateSheetFormulaBar, sheetNavigation, sheetWrap, sheetHistory, workbookHistory, workbookModel, clone */
/* exported startSheetsMacros, addSheetsMacroTools, addSheetsControlTools, sheetsDeveloperTab, shownSheetsTabs, sheetsOwnRibbon */

// In a long sheet the chosen cell may be far from the screen, so its row is drawn first.
const sheetsMacroCell = () => {
  bringSheetLines([state.selectedCell.row]);
  return sheetWrap.querySelector(`input.grid-cell[data-row="${state.selectedCell.row}"][data-col="${state.selectedCell.col}"]`);
};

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

// Words still being written are a step before the button that is pressed next.
function noteSheetsTyping() {
  const now = sheetsCellBeingWritten();
  if (now)
    window.BrightdeskMacros.note({
      do: 'cell',
      row: now.row,
      col: now.col,
      value: now.field.value
    });
}

// The right-click menu of a cell (sheets-cell-menu.js) does what the ribbon does, so each choice is written down as
// that button: the tab and the button, and what is picked when the button opens a menu.
const SHEETS_MENU_BUTTONS = {
  'Insert rows above': ['home', 'Insert', true],
  'Insert columns on the left': ['home', 'Insert', true],
  'Delete rows': ['home', 'Delete', true],
  'Delete columns': ['home', 'Delete', true],
  'Clear formats': ['home', 'Clear formats'],
  'Sort A to Z': ['home', 'Sort & filter', true],
  'Sort Z to A': ['home', 'Sort & filter', true],
  Filter: ['home', 'Sort & filter', true],
  'Turn filters off': ['home', 'Sort & filter', true],
  'New comment': ['review', 'New comment'],
  'Change comment': ['review', 'Change comment'],
  Link: ['insert', 'Link'],
  'Change the link': ['insert', 'Link']
};
// The one choice that has no button on the ribbon.
const SHEETS_CLEAR = 'Clear contents';
const clearSheetsContents = () =>
  window.BrightdeskSheetsCellMenu.items(sheetsMacroCell())
    .find(item => item.caption === SHEETS_CLEAR)
    ?.run();

function noteSheetsMenus() {
  const { note } = window.BrightdeskMacros;
  const { nameOf } = window.BrightdeskWindowWords;
  const press = (tab, name) => ({ do: 'press', tab, name, nth: 0 });
  // The button of the small bar above the menu that opened a list of colours.
  let opener = null;
  window.addEventListener(
    'click',
    event => {
      const button = event.target.closest?.('button');
      if (!button) return;
      const pick = (step, item) => ({ ...step, do: 'pick', item, at: [...button.parentElement.querySelectorAll('button')].indexOf(button) });
      if (button.closest('.bd-spelling-menu')) {
        const name = nameOf(button);
        const [tab, caption, isPicked] = SHEETS_MENU_BUTTONS[name] || [];
        // Corrections, Cut, Copy and Paste are written down by the cell and the clipboard.
        if (button.dataset.ownWords !== undefined || (!tab && name !== SHEETS_CLEAR)) return;
        noteSheetsTyping();
        if (!tab) note({ do: 'key', name });
        else note(isPicked ? pick(press(tab, caption), name) : press(tab, caption));
      } else if (button.closest('.bd-mini-toolbar')) {
        const step = press('home', nameOf((!button.hasAttribute('aria-label') && button.querySelector('.bd-caption')) || button));
        opener = ['Fill colour', 'Text colour'].includes(step.name) ? step : null;
        if (opener) return;
        const pressed = button.getAttribute('aria-pressed');
        noteSheetsTyping();
        note(pressed === null ? step : { ...step, on: pressed === 'false' });
      } else if (opener && button.closest('.bd-menu-colours')) {
        noteSheetsTyping();
        note(pick(opener, nameOf(button)));
        opener = null;
      } else opener = null;
    },
    true
  );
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
    groups: [...groups, { name: 'Right-click menu', entries: [{ does: SHEETS_CLEAR, run: clearSheetsContents }] }],
    work: '#sheet-wrap, #sheet-formula-bar',
    undoButtons: '.bd-quick > button:not(.bd-quick-more)',
    dialog: window.BrightdeskFrame.dialog,
    say: words => window.BrightdeskFrame.showMessage(words),
    // Also while the Developer tab is hidden, so a macro finds its buttons.
    tabs: () => [...ribbonTabs.sheets, window.BrightdeskDeveloperTab.ID],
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
    noteTyping: noteSheetsTyping,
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
  noteSheetsMenus();
}

// The tab with the macro buttons, which somebody turns on under File, Options.
const sheetsDeveloperTab = window.BrightdeskDeveloperTab.create({
  storage: localStorage,
  store: 'brightdesk-sheets-developer-tab',
  changed(on) {
    if (!on && state.ribbonTab === window.BrightdeskDeveloperTab.ID) state.ribbonTab = 'home';
    renderToolbar();
  }
});

// The tabs somebody hid or made under File, Options, Customise the ribbon.
const sheetsOwnRibbon = window.BrightdeskOwnRibbon.create({
  id: 'sheets',
  developerTab: sheetsDeveloperTab,
  usual: () => ribbonTabs.sheets.map(id => [id, sheetsTabName(id)]),
  currentTab: () => state.ribbonTab,
  openTab: id => {
    state.ribbonTab = id;
    renderToolbar();
  }
});

const shownSheetsTabs = () => sheetsDeveloperTab.among(ribbonTabs.sheets, window.BrightdeskDeveloperTab.ID);

// The controls that Insert has under one button, each with a button of its own.
const SHEETS_CONTROL_ICONS = { button: 'controlButton', spinner: 'controlSpinner', slider: 'controlSlider', tick: 'checkBox', choices: 'controlChoice', list: 'controlList' };
function addSheetsControlTools(toolbar) {
  const { group, tool } = window.BrightdeskFrame;
  const place = group(toolbar, 'Controls');
  window.BrightdeskSheetControls.KINDS.forEach(([kind, caption]) =>
    tool(place, { icon: SHEETS_CONTROL_ICONS[kind], caption, size: 'large', action: () => SHEET_DRAW.controlDialog(undefined, kind) })
  );
}

function addSheetsMacroTools(toolbar) {
  const { group, tool } = window.BrightdeskFrame;
  const place = group(toolbar, 'Macros');
  window.BrightdeskMacros.addTools(choices => tool(place, { size: 'large', ...choices }));
}
