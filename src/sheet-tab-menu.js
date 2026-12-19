// The sheet tabs along the bottom: arrows, the round plus, typing a name on the tab, and the right-click menu.
// Loaded before app.js and shares its helpers. Nothing here runs on load.
/* global activeDoc, workbookModel, recordSheetHistory, resetSheetSelection, renderSheet, renderSheetTabs, renderToolbar, persist, renameWorksheetFromPrompt, deleteWorksheetWithConfirmation */
/* exported addSheetTabStyles, makeSheetTabTools, openSheetTabMenu, editSheetTabName */

const SHEET_TAB_COLOURS = [
  ['No colour', null],
  ['Green', '#2E9E5B'],
  ['Teal', '#14847A'],
  ['Blue', '#2B6CC0'],
  ['Purple', '#7C50C0'],
  ['Pink', '#C23B7A'],
  ['Red', '#C0392B'],
  ['Orange', '#E07B1A'],
  ['Yellow', '#E5B800'],
  ['Grey', '#8A8A94']
];

const SHEET_TAB_STYLES = `
@media screen {
html.bd-sheets.bd-window #sheet-status-message { display: none; }
html.bd-sheets.bd-window #sheets-sums { display: flex; gap: 18px; margin-left: auto; white-space: nowrap; }
html.bd-sheets.bd-window #sheets-sums span { padding: 0; border: 0; }
html.bd-sheets.bd-window #sheets-sums span:empty { display: none; }
html.bd-sheets.bd-window .sheet-tab-list { flex-wrap: nowrap; min-width: 0; overflow-x: auto; scrollbar-width: none; }
html.bd-sheets.bd-window .sheet-tab { flex: 0 0 auto; border-right: 1px solid var(--bd-rule); white-space: nowrap; }
html.bd-sheets.bd-window .sheet-tab[aria-selected="true"] { border-right-color: transparent; }
html.bd-sheets.bd-window .sheet-tab.has-colour { background: color-mix(in srgb, var(--tab-colour) 45%, var(--bd-bar)); box-shadow: inset 0 -3px var(--tab-colour); }
html.bd-sheets.bd-window .sheet-tab.has-colour[aria-selected="true"] { background: linear-gradient(var(--bd-field) 35%, color-mix(in srgb, var(--tab-colour) 40%, var(--bd-field))); }
html.bd-sheets.bd-window .sheet-tab-tool { display: grid; flex: 0 0 26px; place-items: center; width: 26px; height: 24px; min-height: 0; margin: 0; padding: 0; color: var(--bd-ink2); background: transparent; border: 0; border-radius: 4px; cursor: pointer; }
html.bd-sheets.bd-window .sheet-tab-tool:hover:not(:disabled) { background: var(--bd-hover); }
html.bd-sheets.bd-window .sheet-tab-tool:disabled { opacity: .4; cursor: default; }
html.bd-sheets.bd-window .sheet-tab-add { margin-left: 6px; border-radius: 50%; }
html.bd-sheets.bd-window .sheet-tab-name { box-sizing: border-box; height: 26px; min-width: 70px; margin: 3px 4px; padding: 0 8px; color: var(--bd-ink2); background: var(--bd-field); border: 1px solid var(--bd-accent2); border-radius: 3px; font: inherit; font-size: 13px; field-sizing: content; }
html.bd-sheets.bd-window .sheet-tab-menu { min-width: 190px; }
html.bd-sheets.bd-window .sheet-tab-menu button:disabled { opacity: .45; cursor: default; }
html.bd-sheets.bd-window .sheet-tab-menu hr { height: 1px; margin: 4px 6px; background: var(--bd-rule); border: 0; }
html.bd-sheets.bd-window .sheet-move-list { box-sizing: border-box; display: block; width: 100%; min-width: 280px; padding: 4px; color: var(--bd-ink2); background: var(--bd-field); border: 1px solid var(--bd-rule); border-radius: 4px; font: inherit; }
html.bd-sheets.bd-window .sheet-move-copy { display: flex; align-items: center; gap: 8px; }
html.bd-sheets.bd-window .sheet-move-copy input { width: 16px; height: 16px; margin: 0; accent-color: var(--bd-accent2); }
}`;

function addSheetTabStyles() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(SHEET_TAB_STYLES);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

// Every change to the sheets can be undone, and shows straight away.
function changeSheets(change) {
  try {
    recordSheetHistory('workbook');
    change(activeDoc());
    resetSheetSelection();
    renderSheet();
    renderToolbar();
    persist();
  } catch (error) {
    window.BrightdeskFrame.showMessage(error.message);
  }
}

const sheetPlace = id => activeDoc().worksheets.findIndex(sheet => sheet.id === id);

function addSheetAt(index) {
  changeSheets(doc => {
    workbookModel.addWorksheet(doc);
    workbookModel.moveWorksheet(doc, doc.activeWorksheetId, index);
  });
}

function makeSheetTabTools(list, canAdd) {
  const { make, icon } = window.BrightdeskFrame;
  const button = (drawing, caption, action) => {
    const tool = make('button', { type: 'button', className: 'sheet-tab-tool', title: caption }, [icon(drawing, 15)]);
    tool.setAttribute('aria-label', caption);
    tool.addEventListener('click', action);
    return tool;
  };
  const left = button('chevronLeft', 'Show earlier sheet tabs', () => list.scrollBy({ left: -160, behavior: 'smooth' }));
  const right = button('chevronRight', 'Show later sheet tabs', () => list.scrollBy({ left: 160, behavior: 'smooth' }));
  const refresh = () => {
    left.disabled = list.scrollLeft <= 0;
    right.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
  };
  list.addEventListener('scroll', refresh);
  new ResizeObserver(refresh).observe(list);
  const add = button('plus', 'New sheet (Shift+F11)', () => addSheetAt(sheetPlace(activeDoc().activeWorksheetId) + 1));
  add.classList.add('sheet-tab-add');
  add.disabled = !canAdd;
  return [left, right, list, add];
}

function editSheetTabName(worksheet, rename) {
  const frame = window.BrightdeskFrame;
  const tab = document.querySelector(`.sheet-tab[data-sheet="${CSS.escape(worksheet.id)}"]`);
  if (!tab) return;
  const field = frame.make('input', {
    type: 'text',
    className: 'sheet-tab-name',
    value: worksheet.name,
    maxLength: 31
  });
  field.setAttribute('aria-label', 'Sheet name');
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const name = field.value.trim();
    if (!keep || name === worksheet.name) {
      renderSheetTabs();
      return;
    }
    try {
      rename(name);
    } catch (error) {
      renderSheetTabs();
      frame.showMessage(error.message);
    }
  };
  field.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  });
  field.addEventListener('blur', () => finish(true));
  tab.replaceWith(field);
  field.focus();
  field.select();
}

function askMoveOrCopy(id) {
  const { make, dialog } = window.BrightdeskFrame;
  const shown = workbookModel.visibleWorksheets(activeDoc());
  const places = make('select', {
    className: 'sheet-move-list',
    size: Math.min(8, Math.max(3, shown.length + 1))
  });
  places.append(...shown.map(sheet => make('option', { value: sheet.id, text: sheet.name })), make('option', { value: '', text: '(move to end)' }));
  places.value = id;
  const copy = make('input', { type: 'checkbox' });
  dialog({
    title: 'Move or copy',
    content: [make('label', {}, ['Before sheet', places]), make('label', { className: 'sheet-move-copy' }, [copy, 'Create a copy'])],
    action: 'OK',
    onAction: () =>
      changeSheets(doc => {
        const before = places.value ? sheetPlace(places.value) : doc.worksheets.length;
        if (copy.checked) workbookModel.copyWorksheet(doc, id, before);
        // Taking the sheet out first moves every later sheet one place left.
        else {
          workbookModel.moveWorksheet(doc, id, sheetPlace(id) < before ? before - 1 : before);
          // Like Excel, the moved sheet is the one that stays open.
          workbookModel.activateWorksheet(doc, id);
        }
      })
  });
  places.focus();
}

function askUnhide() {
  const { make, dialog } = window.BrightdeskFrame;
  const hidden = activeDoc().worksheets.filter(sheet => sheet.hidden);
  const choices = make('select', {
    className: 'sheet-move-list',
    size: Math.min(8, Math.max(3, hidden.length))
  });
  choices.append(...hidden.map(sheet => make('option', { value: sheet.id, text: sheet.name })));
  choices.value = hidden[0].id;
  dialog({
    title: 'Unhide',
    content: [make('label', {}, ['Unhide sheet', choices])],
    action: 'OK',
    onAction: () => changeSheets(doc => workbookModel.setWorksheetHidden(doc, choices.value, false))
  });
  choices.focus();
}

function openSheetTabMenu(id, tab) {
  const { menu } = window.BrightdeskFrame;
  const doc = activeDoc();
  const onlyOne = workbookModel.visibleWorksheets(doc).length < 2;
  const full = doc.worksheets.length >= workbookModel.MAX_WORKSHEETS;
  const commands = [
    {
      caption: 'Insert',
      pick: () => addSheetAt(sheetPlace(id)),
      disabled: full
    },
    {
      caption: 'Delete',
      pick: () => deleteWorksheetWithConfirmation(id),
      disabled: onlyOne
    },
    { caption: 'Rename', pick: () => renameWorksheetFromPrompt(id) },
    { caption: 'Move or copy…', pick: () => askMoveOrCopy(id) },
    {
      caption: 'Tab colour',
      pick: () =>
        openAbove(
          SHEET_TAB_COLOURS.map(([caption, swatch]) => ({
            caption,
            swatch: swatch || '',
            pick: () => changeSheets(now => workbookModel.setWorksheetTabColour(now, id, swatch))
          })),
          'Tab colour'
        )
    },
    {
      caption: 'Hide',
      pick: () => changeSheets(now => workbookModel.setWorksheetHidden(now, id, true)),
      disabled: onlyOne
    },
    {
      caption: 'Unhide…',
      pick: askUnhide,
      disabled: !doc.worksheets.some(sheet => sheet.hidden)
    }
  ];
  const place = tab.getBoundingClientRect();
  // The tabs sit at the bottom of the window, so the menu opens upwards.
  function openAbove(choices, label) {
    const list = menu(tab, label, choices, 'sheet-tab-menu');
    list.style.left = `${Math.max(6, Math.min(place.left, window.innerWidth - list.offsetWidth - 6))}px`;
    list.style.top = `${place.top - list.offsetHeight - 2}px`;
    return list;
  }
  const list = openAbove(commands, `Sheet ${doc.worksheets[sheetPlace(id)].name}`);
  list.querySelectorAll('button').forEach((button, index) => {
    button.disabled = commands[index].disabled === true;
  });
  list.querySelectorAll('button')[3].after(document.createElement('hr'));
  list.addEventListener('keydown', event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const usable = [...list.querySelectorAll('button:not(:disabled)')];
    usable[(usable.indexOf(document.activeElement) + step + usable.length) % usable.length].focus();
  });
  list.querySelector('button:not(:disabled)').focus();
}
