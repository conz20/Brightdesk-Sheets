(function (root, factory) {
  const extras = typeof module !== 'undefined' && module.exports ? require('./sheet-extras.js') : root.BrightdeskSheetExtras;
  const names = typeof module !== 'undefined' && module.exports ? require('./sheet-names.js') : root.BrightdeskSheetNames;
  const themes = typeof module !== 'undefined' && module.exports ? require('./sheet-themes.js') : root.BrightdeskSheetThemes;
  const richText = typeof module !== 'undefined' && module.exports ? require('./sheet-rich-text.js') : root.BrightdeskSheetRichText;
  const api = factory(extras, names, themes, richText);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BrightdeskWorkbookModel = api;
})(typeof window !== 'undefined' ? window : globalThis, function (sheetExtras, sheetNames, sheetThemes, richText) {
  'use strict';

  const DEFAULT_ROW_COUNT = 20;
  const DEFAULT_COLUMN_COUNT = 12;
  const MAX_WORKSHEETS = 256;
  const TAB_COLOUR_PATTERN = /^#[0-9A-F]{6}$/i;

  function cloneGrid(cells, fallback = createEmptyGrid()) {
    if (!Array.isArray(cells)) return cloneGrid(fallback, createEmptyGrid());
    return cells.map(row => (Array.isArray(row) ? row.map(value => value ?? '') : []));
  }

  function createEmptyGrid(rows = DEFAULT_ROW_COUNT, columns = DEFAULT_COLUMN_COUNT) {
    return Array.from({ length: rows }, () => Array(columns).fill(''));
  }

  function cloneCellStyles(styles) {
    if (!styles || typeof styles !== 'object' || Array.isArray(styles)) return {};
    const result = {};
    const numberFormats = new Set(['general', 'number', 'currency', 'percent', 'date']);
    // Any font on the person's computer or from Brightdesk's font list, as a plain name.
    const fontName = /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,79}$/u;
    for (const [address, value] of Object.entries(styles)) {
      if (!/^[A-Z]{1,3}[1-9]\d*$/i.test(address) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      const style = {};
      for (const key of ['bold', 'italic', 'underline', 'strike']) {
        if (typeof value[key] === 'boolean') style[key] = value[key];
      }
      for (const key of ['fill', 'color']) {
        if (typeof value[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key])) style[key] = value[key].toUpperCase();
      }
      if (numberFormats.has(value.numberFormat)) style.numberFormat = value.numberFormat;
      if (['left', 'center', 'right'].includes(value.align)) style.align = value.align;
      if (typeof value.fontSize === 'number' && Number.isInteger(value.fontSize * 2) && value.fontSize >= 1 && value.fontSize <= 409)
        style.fontSize = value.fontSize;
      if (value.border === 'all') style.border = 'all';
      if (value.fontFamily === null || (typeof value.fontFamily === 'string' && fontName.test(value.fontFamily))) style.fontFamily = value.fontFamily;
      if (Object.keys(style).length) result[address.toUpperCase()] = style;
    }
    return result;
  }

  function cloneAutoFilterState(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const filters = {};
    let valueCount = 0;
    if (source.filters && typeof source.filters === 'object' && !Array.isArray(source.filters)) {
      for (const [column, rawValues] of Object.entries(source.filters)) {
        if (!/^(?:0|[1-9]\d*)$/.test(column) || Number(column) >= 16384 || !Array.isArray(rawValues)) continue;
        const values = [];
        const seen = new Set();
        for (const raw of rawValues) {
          if (typeof raw !== 'string' || raw.length > 32767 || seen.has(raw) || valueCount >= 250000) continue;
          seen.add(raw);
          values.push(raw);
          valueCount += 1;
        }
        filters[column] = values;
      }
    }
    return { enabled: source.enabled === true, filters };
  }

  function cloneTables(value) {
    if (!Array.isArray(value)) return [];
    const result = [];
    const ids = new Set();
    const names = new Set();
    for (const raw of value.slice(0, 1000)) {
      if (
        !raw ||
        typeof raw !== 'object' ||
        Array.isArray(raw) ||
        typeof raw.id !== 'string' ||
        !raw.id.trim() ||
        typeof raw.name !== 'string' ||
        !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(raw.name) ||
        !raw.range ||
        !Number.isInteger(raw.range.top) ||
        !Number.isInteger(raw.range.left) ||
        !Number.isInteger(raw.range.bottom) ||
        !Number.isInteger(raw.range.right) ||
        raw.range.top < 0 ||
        raw.range.left < 0 ||
        raw.range.bottom < raw.range.top ||
        raw.range.right < raw.range.left ||
        !Array.isArray(raw.columns) ||
        raw.columns.length !== raw.range.right - raw.range.left + 1 ||
        raw.columns.some(name => typeof name !== 'string' || !name.trim())
      )
        continue;
      const nameKey = raw.name.toLocaleLowerCase();
      if (ids.has(raw.id) || names.has(nameKey)) continue;
      ids.add(raw.id);
      names.add(nameKey);
      result.push({
        id: raw.id,
        name: raw.name,
        range: {
          top: raw.range.top,
          left: raw.range.left,
          bottom: raw.range.bottom,
          right: raw.range.right
        },
        columns: raw.columns.slice(),
        headerRow: raw.headerRow !== false,
        totalsRow: raw.totalsRow === true,
        style: 'brightdesk-green'
      });
    }
    return result;
  }

  function cloneFormulaDefinitions(value) {
    const formulaLibrary = globalThis.BrightdeskFormulaLibrary;
    if (formulaLibrary && typeof formulaLibrary.cloneDefinitions === 'function') {
      return formulaLibrary.cloneDefinitions(value);
    }
    return { version: 1, namedRanges: [], modules: [] };
  }

  // Charts, merged cells, colour rules and the rest. Only kept when there is something.
  function putExtras(target, value) {
    let kept = sheetExtras.clean(value);
    // Runs whose words no longer match the cell are left out, so the cell keeps its words.
    if (kept?.runs) {
      const runs = richText.fitAll(kept.runs, target.cells);
      if (runs) kept.runs = runs;
      else delete kept.runs;
      if (!Object.keys(kept).length) kept = null;
    }
    if (kept) target.extras = kept;
    else delete target.extras;
    return target;
  }

  function makeUniqueName(candidate, usedNames) {
    const base =
      String(candidate || '')
        .trim()
        .slice(0, 31) || 'Sheet';
    if (!usedNames.has(base.toLocaleLowerCase())) return base;
    let suffix = 2;
    while (true) {
      const tail = ` (${suffix})`;
      const name = `${base.slice(0, 31 - tail.length)}${tail}`;
      if (!usedNames.has(name.toLocaleLowerCase())) return name;
      suffix += 1;
    }
  }

  function normalizeWorkbook(document, fallbackCells = createEmptyGrid()) {
    const source = document && typeof document === 'object' ? document : {};
    const normalized = { ...source };
    normalized.formulaDefinitions = cloneFormulaDefinitions(source.formulaDefinitions);
    if (!sheetThemes.has(source.theme)) delete normalized.theme;
    const sourceSheets =
      Array.isArray(source.worksheets) && source.worksheets.length
        ? source.worksheets
        : [{ id: 'sheet-1', name: 'Sheet1', cells: source.cells || fallbackCells }];
    if (sourceSheets.length > MAX_WORKSHEETS) {
      throw new RangeError(`A workbook cannot contain more than ${MAX_WORKSHEETS} worksheets.`);
    }
    const requestedActiveId = typeof source.activeWorksheetId === 'string' ? source.activeWorksheetId : '';
    const requestedActiveIndex = sourceSheets.findIndex(sheet => sheet?.id === requestedActiveId);
    const activeStyleIndex = requestedActiveIndex >= 0 ? requestedActiveIndex : 0;
    const usedIds = new Set();
    const usedNames = new Set();
    normalized.worksheets = sourceSheets.map((sheet, index) => {
      const rawId = typeof sheet?.id === 'string' && sheet.id.trim() ? sheet.id.trim() : `sheet-${index + 1}`;
      let id = rawId;
      let idSuffix = 2;
      while (usedIds.has(id)) id = `${rawId}-${idSuffix++}`;
      usedIds.add(id);

      const requestedName = typeof sheet?.name === 'string' && sheet.name.trim() ? sheet.name.trim() : `Sheet${index + 1}`;
      const name = makeUniqueName(requestedName, usedNames);
      usedNames.add(name.toLocaleLowerCase());
      return putExtras(
        {
          id,
          name,
          cells: cloneGrid(sheet?.cells, fallbackCells),
          styles: cloneCellStyles(sheet?.styles ?? (index === activeStyleIndex ? source.styles : null)),
          autoFilter: cloneAutoFilterState(sheet?.autoFilter ?? (index === activeStyleIndex ? source.autoFilter : null)),
          tables: cloneTables(sheet?.tables ?? (index === activeStyleIndex ? source.tables : null)),
          ...(sheet?.hidden === true ? { hidden: true } : {}),
          ...(TAB_COLOUR_PATTERN.test(sheet?.tabColour) ? { tabColour: sheet.tabColour } : {})
        },
        sheet?.extras ?? (index === activeStyleIndex ? source.extras : null)
      );
    });

    // A workbook always shows at least one sheet, and the open sheet is always one that shows.
    if (normalized.worksheets.every(sheet => sheet.hidden)) delete normalized.worksheets[Math.max(0, requestedActiveIndex)].hidden;
    const visible = normalized.worksheets.filter(sheet => !sheet.hidden);
    const active = visible.find(sheet => sheet.id === requestedActiveId) || visible[0];
    normalized.activeWorksheetId = active.id;
    // Keep the legacy `cells` property as the active-sheet view for older readers.
    normalized.cells = cloneGrid(active.cells, fallbackCells);
    normalized.styles = cloneCellStyles(active.styles);
    normalized.autoFilter = cloneAutoFilterState(active.autoFilter);
    normalized.tables = cloneTables(active.tables);
    putExtras(normalized, active.extras);
    return normalized;
  }

  function syncActiveWorksheet(document) {
    if (!document || !Array.isArray(document.worksheets) || !document.worksheets.length) {
      throw new Error('The workbook has no worksheets to update.');
    }
    const active = document.worksheets.find(sheet => sheet.id === document.activeWorksheetId);
    if (!active) throw new Error('The active worksheet could not be found.');
    active.cells = cloneGrid(document.cells);
    active.styles = cloneCellStyles(document.styles);
    active.autoFilter = cloneAutoFilterState(document.autoFilter);
    active.tables = cloneTables(document.tables);
    putExtras(active, document.extras);
    return document;
  }

  function activateWorksheet(document, worksheetId) {
    syncActiveWorksheet(document);
    const target = document.worksheets.find(sheet => sheet.id === worksheetId);
    if (!target) throw new Error('The selected worksheet could not be found.');
    document.activeWorksheetId = target.id;
    document.cells = cloneGrid(target.cells);
    document.styles = cloneCellStyles(target.styles);
    document.autoFilter = cloneAutoFilterState(target.autoFilter);
    document.tables = cloneTables(target.tables);
    putExtras(document, target.extras);
    return document;
  }

  const visibleWorksheets = document => document.worksheets.filter(sheet => !sheet.hidden);

  function requireWorksheet(document, worksheetId) {
    const sheet = document?.worksheets?.find(item => item.id === worksheetId);
    if (!sheet) throw new Error('The selected worksheet could not be found.');
    return sheet;
  }

  function nextWorksheetId(document) {
    const usedIds = new Set(document.worksheets.map(sheet => sheet.id));
    let number = 1;
    while (usedIds.has(`sheet-${number}`)) number += 1;
    return `sheet-${number}`;
  }

  // The nearest sheet that shows: to the right first, then to the left.
  function nearestVisibleWorksheet(document, index) {
    return document.worksheets.slice(index).find(sheet => !sheet.hidden) || document.worksheets.slice(0, index).findLast(sheet => !sheet.hidden);
  }

  function setWorksheetHidden(document, worksheetId, hidden) {
    const sheet = requireWorksheet(document, worksheetId);
    if (!hidden) {
      delete sheet.hidden;
      return activateWorksheet(document, worksheetId);
    }
    if (visibleWorksheets(document).every(item => item === sheet)) throw new Error('A workbook must show at least one sheet.');
    sheet.hidden = true;
    if (document.activeWorksheetId !== worksheetId) return document;
    return activateWorksheet(document, nearestVisibleWorksheet(document, document.worksheets.indexOf(sheet)).id);
  }

  function setWorksheetTabColour(document, worksheetId, colour) {
    const sheet = requireWorksheet(document, worksheetId);
    if (colour === null) delete sheet.tabColour;
    else if (TAB_COLOUR_PATTERN.test(colour)) sheet.tabColour = colour;
    else throw new Error('That tab colour cannot be used.');
    return document;
  }

  // Copies everything on the sheet. Table names must be different in one workbook, so the copy gets new ones.
  function copyWorksheet(document, worksheetId, targetIndex) {
    if (document.worksheets.length >= MAX_WORKSHEETS) throw new RangeError(`A workbook cannot contain more than ${MAX_WORKSHEETS} worksheets.`);
    syncActiveWorksheet(document);
    const source = requireWorksheet(document, worksheetId);
    const id = nextWorksheetId(document);
    const copy = {
      ...source,
      id,
      name: makeUniqueName(source.name, new Set(document.worksheets.map(sheet => sheet.name.toLocaleLowerCase()))),
      cells: cloneGrid(source.cells),
      styles: cloneCellStyles(source.styles),
      autoFilter: cloneAutoFilterState(source.autoFilter),
      tables: cloneTables(source.tables)
    };
    delete copy.hidden;
    putExtras(copy, source.extras);
    const tableNames = new Set(document.worksheets.flatMap(sheet => (sheet.tables || []).map(table => table.name.toLocaleLowerCase())));
    copy.tables.forEach((table, index) => {
      const oldName = table.name;
      let number = 2;
      while (tableNames.has(`${oldName}_${number}`.toLocaleLowerCase())) number += 1;
      table.name = `${oldName}_${number}`;
      table.id = `table-${id}-${index + 1}`;
      tableNames.add(table.name.toLocaleLowerCase());
      const reference = new RegExp(`(?<![A-Za-z0-9_.])${oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\[)`, 'gi');
      copy.cells = copy.cells.map(row =>
        row.map(value => (typeof value === 'string' && value.startsWith('=') ? value.replace(reference, () => table.name) : value))
      );
    });
    document.worksheets.splice(Math.max(0, Math.min(targetIndex, document.worksheets.length)), 0, copy);
    return activateWorksheet(document, id);
  }

  function addWorksheet(document, requestedName) {
    if (Array.isArray(document?.worksheets) && document.worksheets.length >= MAX_WORKSHEETS) {
      throw new RangeError(`A workbook cannot contain more than ${MAX_WORKSHEETS} worksheets.`);
    }
    syncActiveWorksheet(document);
    const usedNames = new Set(document.worksheets.map(sheet => sheet.name.toLocaleLowerCase()));
    const usedIds = new Set(document.worksheets.map(sheet => sheet.id));
    const suggested = requestedName || `Sheet${document.worksheets.length + 1}`;
    const name = makeUniqueName(suggested, usedNames);
    let number = 1;
    while (usedIds.has(`sheet-${number}`)) number += 1;
    const worksheet = { id: `sheet-${number}`, name, cells: createEmptyGrid(), styles: {}, autoFilter: cloneAutoFilterState(null), tables: [] };
    document.worksheets.push(worksheet);
    document.activeWorksheetId = worksheet.id;
    document.cells = cloneGrid(worksheet.cells);
    document.styles = {};
    document.autoFilter = cloneAutoFilterState(null);
    document.tables = [];
    delete document.extras;
    return document;
  }

  function updateFormulaSheetReferences(formula, oldName, newName) {
    if (typeof formula !== 'string' || !formula.startsWith('=')) return formula;
    const oldNameKey = oldName.toLocaleLowerCase();
    const quotedNewName = "'" + newName.replace(/'/g, "''") + "'";
    const canUseUnquotedName = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(newName);
    const oldNameCanBeUnquoted = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(oldName);
    let result = '';
    let index = 0;

    while (index < formula.length) {
      if (formula[index] === "'") {
        let end = index + 1;
        let decodedName = '';
        while (end < formula.length) {
          if (formula[end] === "'") {
            if (formula[end + 1] === "'") {
              decodedName += "'";
              end += 2;
              continue;
            }
            break;
          }
          decodedName += formula[end];
          end += 1;
        }
        if (end < formula.length) {
          if (formula[end + 1] === '!' && decodedName.toLocaleLowerCase() === oldNameKey) {
            result += quotedNewName + '!';
            index = end + 2;
            continue;
          }
          result += formula.slice(index, end + 1);
          index = end + 1;
          continue;
        }
      }

      if (
        oldNameCanBeUnquoted &&
        (index === 0 || !/[A-Za-z0-9_.]/.test(formula[index - 1])) &&
        formula.slice(index, index + oldName.length).toLocaleLowerCase() === oldNameKey &&
        formula[index + oldName.length] === '!'
      ) {
        result += (canUseUnquotedName ? newName : quotedNewName) + '!';
        index += oldName.length + 1;
        continue;
      }

      result += formula[index];
      index += 1;
    }
    return result;
  }

  function renameWorksheet(document, worksheetId, requestedName) {
    const target = document?.worksheets?.find(sheet => sheet.id === worksheetId);
    if (!target) throw new Error('The selected worksheet could not be found.');
    const name = String(requestedName ?? '').trim();
    if (!name) throw new Error('A worksheet name is required.');
    if (name.length > 31) throw new Error('Worksheet names can be no longer than 31 characters.');
    if ([String.fromCharCode(92), '/', '?', '*', ':', '[', ']'].some(character => name.includes(character))) {
      throw new Error('Worksheet names cannot contain: \\ / ? * [ or ].');
    }
    const duplicate = document.worksheets.some(sheet => sheet.id !== worksheetId && sheet.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (duplicate) throw new Error('A worksheet with that name already exists.');

    syncActiveWorksheet(document);
    const previousName = target.name;
    for (const sheet of document.worksheets) {
      for (const row of sheet.cells) {
        if (!Array.isArray(row)) continue;
        for (let column = 0; column < row.length; column += 1) {
          row[column] = updateFormulaSheetReferences(row[column], previousName, name);
        }
      }
    }

    for (const sheet of document.worksheets) {
      for (const link of Object.values(sheet.extras?.links || {})) {
        if (link.to.startsWith('#')) link.to = `#${updateFormulaSheetReferences(`=${link.to.slice(1)}`, previousName, name).slice(1)}`;
      }
    }

    target.name = name;
    if (document.formulaDefinitions) document.formulaDefinitions = sheetNames.renameSheet(document.formulaDefinitions, previousName, name);
    const active = document.worksheets.find(sheet => sheet.id === document.activeWorksheetId);
    if (active) {
      document.cells = cloneGrid(active.cells);
      putExtras(document, active.extras);
    }
    return document;
  }

  function deleteWorksheet(document, worksheetId) {
    if (!document || !Array.isArray(document.worksheets)) throw new Error('The workbook has no worksheets.');
    if (document.worksheets.length === 1) throw new Error('A workbook must contain at least one worksheet.');
    syncActiveWorksheet(document);
    const index = document.worksheets.findIndex(sheet => sheet.id === worksheetId);
    if (index < 0) throw new Error('The selected worksheet could not be found.');
    if (visibleWorksheets(document).every(sheet => sheet.id === worksheetId)) throw new Error('A workbook must show at least one sheet.');
    const wasActive = document.worksheets[index].id === document.activeWorksheetId;
    document.worksheets.splice(index, 1);
    if (wasActive) {
      const next = nearestVisibleWorksheet(document, index);
      document.activeWorksheetId = next.id;
      document.cells = cloneGrid(next.cells);
      document.styles = cloneCellStyles(next.styles);
      document.autoFilter = cloneAutoFilterState(next.autoFilter);
      document.tables = cloneTables(next.tables);
      putExtras(document, next.extras);
    }
    return document;
  }

  function moveWorksheet(document, worksheetId, targetIndex) {
    if (!Array.isArray(document?.worksheets)) throw new Error('The workbook has no worksheets.');
    const currentIndex = document.worksheets.findIndex(sheet => sheet.id === worksheetId);
    if (currentIndex < 0) throw new Error('The selected worksheet could not be found.');
    if (!Number.isInteger(targetIndex)) throw new TypeError('The worksheet position must be a whole number.');
    const [worksheet] = document.worksheets.splice(currentIndex, 1);
    const index = Math.max(0, Math.min(targetIndex, document.worksheets.length));
    document.worksheets.splice(index, 0, worksheet);
    return document;
  }

  return {
    DEFAULT_ROW_COUNT,
    DEFAULT_COLUMN_COUNT,
    MAX_WORKSHEETS,
    createEmptyGrid,
    cloneCellStyles,
    cloneAutoFilterState,
    cloneTables,
    normalizeWorkbook,
    syncActiveWorksheet,
    activateWorksheet,
    addWorksheet,
    renameWorksheet,
    deleteWorksheet,
    moveWorksheet,
    copyWorksheet,
    setWorksheetHidden,
    setWorksheetTabColour,
    visibleWorksheets
  };
});
