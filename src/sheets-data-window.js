// The windows for repeated rows, text to columns, Goal Seek, names and getting data from files.
/* global bringSheetLines, SHEET_TOOLS, state, activeDoc, cellRaw, cellNumeric, formattedCellValue, persist, renderSheet, renderToolbar, recordSheetHistory, setStatus, workbookModel, resetSheetSelection, withSheetCalculator, sheetFormulaContext, chooseSheetsRange, sheetNavigation, letter */
/* exported SHEET_DATA */

const SHEET_DATA = (() => {
  const tools = window.BrightdeskSheetListTools;
  const names = window.BrightdeskSheetNames;
  const imports = window.BrightdeskSheetImport;
  const help = SHEET_TOOLS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const columnsOf = ({ left, right }) => Array.from({ length: right - left + 1 }, (_, index) => left + index);
  const rowsOf = ({ top, bottom }) => Array.from({ length: bottom - top + 1 }, (_, index) => top + index);
  const mayChange = () => {
    if (!SHEET_TOOLS.isLocked()) return true;
    setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
    return false;
  };

  function tick(caption, checked, change = () => {}) {
    const input = make('input', { type: 'checkbox', checked });
    input.addEventListener('change', change);
    return {
      input,
      label: make('label', { className: 'sheet-tick' }, [input, caption])
    };
  }
  function previewOf(rows, hasHeadings) {
    const table = make('table', { className: 'sheet-preview' });
    rows.slice(0, 8).forEach((row, index) => {
      const line = table.insertRow();
      row.slice(0, 12).forEach(value =>
        line.append(
          make(hasHeadings && index === 0 ? 'th' : 'td', {
            text: String(value ?? '').slice(0, 60)
          })
        )
      );
    });
    return table;
  }
  const wide = box => box.classList.add('sheet-wide-dialog');

  /* ---------- repeated rows ---------- */
  function removeRepeats() {
    if (!mayChange()) return;
    const range = help.blockAround();
    if (range.top === range.bottom) {
      setStatus('Click inside a list first, then remove the repeated rows.');
      return;
    }
    const rows = withSheetCalculator(() => rowsOf(range).map(row => columnsOf(range).map(col => cellNumeric(row, col))));
    const looksLikeHeadings = rows[0].every(value => value !== '' && typeof value !== 'number' && !Number.isFinite(Number(value)));
    const list = make('div', { className: 'sheet-tick-list' });
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Columns to compare');
    const ticks = columnsOf(range).map(() => true);
    const headings = tick('The first row holds the headings', looksLikeHeadings, () => drawList());
    function drawList() {
      list.replaceChildren(
        ...columnsOf(range).map(
          (col, index) =>
            tick(headings.input.checked && String(rows[0][index]).trim() ? String(rows[0][index]) : `Column ${letter(col)}`, ticks[index], event => {
              ticks[index] = event.target.checked;
            }).label
        )
      );
    }
    drawList();
    frame().dialog({
      title: 'Remove repeated rows',
      content: [
        make('p', {
          text: `In ${help.nameRange(range)}. Rows are the same when every ticked column is the same. The first one is kept.`
        }),
        headings.label,
        list
      ],
      action: 'Remove',
      onAction: help.trying(() => {
        const chosen = ticks.flatMap((on, index) => (on ? [index] : []));
        if (!chosen.length) return 'Tick at least one column.';
        const kept = tools.keepRows(rows, chosen, headings.input.checked);
        const gone = rows.length - kept.length;
        if (!gone) return 'No repeated rows were found.';
        recordSheetHistory();
        const doc = activeDoc();
        doc.cells = tools.closeRows(doc.cells, range, kept);
        const table = (doc.tables || []).find(
          item => item.range.top === range.top && item.range.left === range.left && item.range.right === range.right && item.range.bottom === range.bottom
        );
        if (table) table.range.bottom = Math.max(table.range.top + 1, table.range.bottom - gone);
        persist();
        renderSheet();
        renderToolbar();
        setStatus(`${gone} repeated row${gone === 1 ? '' : 's'} removed. ${kept.length - (headings.input.checked ? 1 : 0)} left.`);
        return undefined;
      })
    });
  }

  /* ---------- text to columns ---------- */
  const SIGNS = [
    [',', 'Comma'],
    [';', 'Semicolon'],
    ['\t', 'Tab'],
    [' ', 'Space']
  ];
  function textToColumns() {
    if (!mayChange()) return;
    const range = help.blockOfWords();
    const rows = rowsOf(range).filter(row => cellRaw(row, range.left) !== '');
    if (!rows.length) {
      setStatus('Choose the cells with the text first.');
      return;
    }
    const texts = withSheetCalculator(() => rows.map(row => formattedCellValue(row, range.left)));
    const guess = tools.guessSign(texts);
    const ticks = SIGNS.map(([sign, caption]) => ({
      sign,
      ...tick(caption, sign === guess, () => draw())
    }));
    const other = help.field('Another sign', '', { maxLength: 1 });
    const together = tick('Several signs next to each other count as one', guess === ' ', () => draw());
    const places = help.field('Or cut after these letters, for example 4, 6');
    const shown = make('div', { className: 'sheet-preview-place' });
    const warning = make('p', { className: 'bd-note' });
    const split = () => {
      const cuts = places.input.value
        .split(/[ ,;]+/)
        .map(Number)
        .filter(place => Number.isInteger(place) && place > 0);
      const signs = [...ticks.filter(item => item.input.checked).map(item => item.sign), other.input.value].filter(Boolean);
      return texts.map(text => tools.splitText(text, cuts.length ? { places: cuts } : { signs, together: together.input.checked }));
    };
    function draw() {
      const parts = split();
      const width = parts.reduce((most, row) => Math.max(most, row.length), 0);
      shown.replaceChildren(previewOf(parts, false));
      const covered = rows.some(row => Array.from({ length: width - 1 }, (_, index) => cellRaw(row, range.left + 1 + index)).some(Boolean));
      warning.textContent = covered ? 'There is already something in the cells on the right. It will be replaced.' : '';
    }
    [other, places].forEach(item => item.input.addEventListener('input', draw));
    const box = frame().dialog({
      title: 'Text to columns',
      content: [
        make('p', { text: 'Cut the text where one of these signs is:' }),
        make(
          'div',
          { className: 'sheet-tick-row' },
          ticks.map(item => item.label)
        ),
        other.label,
        together.label,
        places.label,
        shown,
        warning
      ],
      action: 'Split',
      onAction: help.trying(() => {
        const parts = split();
        if (parts.every(row => row.length < 2)) return 'Nothing would be split. Choose another sign.';
        recordSheetHistory();
        const { cells } = activeDoc();
        parts.forEach((row, index) =>
          row.forEach((value, at) => {
            sheetNavigation.ensureCellExists(cells, rows[index], range.left + at);
            const words = value.trim();
            cells[rows[index]][range.left + at] = words.startsWith('=') ? `'${words}` : words;
          })
        );
        persist();
        renderSheet();
        setStatus(`Split ${parts.length} cell${parts.length === 1 ? '' : 's'}`);
        return undefined;
      })
    });
    wide(box);
    draw();
  }

  /* ---------- goal seek ---------- */
  // Works out one cell of this sheet again and again, with another value in one other cell.
  function tryOut(target, changing) {
    const doc = activeDoc();
    const cells = doc.cells.map(row => row.slice());
    sheetNavigation.ensureCellExists(cells, changing.row, changing.col);
    const worksheets = sheetFormulaContext().worksheets.map(sheet => (sheet.id === doc.activeWorksheetId ? { ...sheet, cells } : sheet));
    return value => {
      cells[changing.row][changing.col] = String(Number(value.toPrecision(15)));
      const calculator = window.BrightdeskFormula.createCalculator(cells, {
        ...sheetFormulaContext(),
        worksheets
      });
      return window.BrightdeskFormula.calculateCell(cells, target.row, target.col, new Set(), { calculator });
    };
  }
  const oneCell = text => {
    const range = help.readRange(text);
    if (range.top !== range.bottom || range.left !== range.right) throw new Error('Write one cell, like B4.');
    return { row: range.top, col: range.left };
  };
  function goalSeek() {
    if (!mayChange()) return;
    const { row, col } = state.selectedCell;
    const target = help.field('Cell with the formula', help.nameOf(row, col));
    const wanted = help.field('The answer it must give', '', {
      inputMode: 'decimal'
    });
    const changing = help.field('By changing this cell', '', {
      placeholder: 'For example B2'
    });
    const box = frame().dialog({
      title: 'Goal Seek',
      content: [target.label, wanted.label, changing.label],
      action: 'Look for it',
      onAction: help.trying(() => {
        const to = oneCell(target.input.value);
        const by = oneCell(changing.input.value);
        const goal = Number(wanted.input.value.replace(/[, ]/g, ''));
        if (!cellRaw(to.row, to.col).trimStart().startsWith('=')) return `${help.nameOf(to.row, to.col)} has no formula in it.`;
        if (cellRaw(by.row, by.col).trimStart().startsWith('=')) return `${help.nameOf(by.row, by.col)} has a formula. Choose a cell with a number.`;
        if (!wanted.input.value.trim() || !Number.isFinite(goal)) return 'Write the answer as a number.';
        const before = Number(cellNumeric(by.row, by.col)) || 0;
        const found = tools.goalSeek(tryOut(to, by), before, goal);
        if (!found) return `No value of ${help.nameOf(by.row, by.col)} was found that gives ${goal}.`;
        setTimeout(() => showGoal(to, by, goal, Number(found.value.toPrecision(12))));
        return undefined;
      })
    });
    (cellRaw(row, col).startsWith('=') ? wanted : target).input.focus();
    return box;
  }
  function showGoal(to, by, goal, value) {
    const [answer, place] = [help.nameOf(to.row, to.col), help.nameOf(by.row, by.col)];
    frame().dialog({
      title: 'Goal Seek found it',
      content: [
        make('p', {
          text: `${answer} becomes ${goal} when ${place} is ${value}. It is ${cellRaw(by.row, by.col) || 'empty'} now.`
        })
      ],
      action: `Put it in ${place}`,
      onAction: help.trying(() => {
        recordSheetHistory();
        sheetNavigation.ensureCellExists(activeDoc().cells, by.row, by.col);
        activeDoc().cells[by.row][by.col] = String(value);
        persist();
        renderSheet();
        setStatus(`${place} is now ${value}`);
      })
    });
  }

  /* ---------- names ---------- */
  const library = () =>
    activeDoc().formulaDefinitions || {
      version: 1,
      namedRanges: [],
      modules: []
    };
  const sheetName = () => activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId).name;
  function keepNames(next, words) {
    activeDoc().formulaDefinitions = next;
    persist();
    renderSheet();
    renderToolbar();
    setStatus(words);
  }
  function showName(name) {
    const place = names.read(names.find(library(), name)?.reference);
    const sheet = place && activeDoc().worksheets.find(item => item.name.toLocaleLowerCase() === place.sheet.toLocaleLowerCase());
    if (!sheet) {
      setStatus(`The cells of ${name} are not there any more.`);
      return;
    }
    if (sheet.id !== activeDoc().activeWorksheetId) {
      if (sheet.hidden) workbookModel.setWorksheetHidden(activeDoc(), sheet.id, false);
      else workbookModel.activateWorksheet(activeDoc(), sheet.id);
    }
    sheetNavigation.ensureCellExists(activeDoc().cells, place.range.top, place.range.left);
    resetSheetSelection(place.range.top, place.range.left);
    renderSheet();
    chooseSheetsRange(place.range);
    bringSheetLines([place.range.top]);
    document
      .querySelector(`#sheet-wrap input[data-row="${place.range.top}"][data-col="${place.range.left}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function editName(now, done = () => {}) {
    const entry = now === null ? null : names.find(library(), now);
    const name = help.field('Name', now ?? '', { maxLength: 100 });
    const cells = help.field('Cells', entry ? entry.reference : `=${names.write(sheetName(), currentRange())}`);
    const box = frame().dialog({
      title: now === null ? 'New name' : `Change ${now}`,
      content: [
        name.label,
        cells.label,
        make('p', {
          className: 'bd-note',
          text: 'Use the name in any formula, for example =SUM(Prices).'
        })
      ],
      action: 'Save',
      onAction: help.trying(() => {
        const wrong = names.problem(name.input.value, library(), now);
        if (wrong) return wrong;
        const text = cells.input.value.trim().replace(/^=/, '');
        const place = text.includes('!') ? names.read(text) : { sheet: sheetName(), range: help.readRange(text) };
        if (!place) return 'Write the cells like A1:B6 or Costs!A1:B6.';
        const sheet = activeDoc().worksheets.find(item => item.name.toLocaleLowerCase() === place.sheet.toLocaleLowerCase());
        if (!sheet) return `There is no sheet called ${place.sheet}.`;
        recordSheetHistory('workbook');
        const fresh = name.input.value.trim();
        if (now !== null && fresh !== now) {
          workbookModel.syncActiveWorksheet(activeDoc());
          activeDoc().worksheets.forEach(item => {
            item.cells = item.cells.map(row => row.map(value => names.inFormula(value, now, fresh)));
          });
          activeDoc().cells = activeDoc()
            .worksheets.find(item => item.id === activeDoc().activeWorksheetId)
            .cells.map(row => row.slice());
        }
        keepNames(names.put(library(), now, fresh, names.write(sheet.name, place.range)), now === null ? `${fresh} is ready to use` : `${fresh} changed`);
        done();
        return undefined;
      })
    });
    name.input.focus();
    return box;
  }
  const currentRange = () => help.plain(help.chosen());
  function manageNames() {
    const list = make('div', { className: 'sheet-name-list' });
    list.setAttribute('role', 'list');
    const button = (caption, label, action) => {
      const part = make('button', { type: 'button', text: caption });
      part.setAttribute('aria-label', label);
      part.addEventListener('click', action);
      return part;
    };
    const draw = () => {
      const all = library().namedRanges.toSorted((a, b) => a.name.localeCompare(b.name));
      list.replaceChildren(
        ...all.map(({ name, reference }) => {
          const line = make('div', { className: 'sheet-name-line' }, [
            make('strong', { text: name }),
            make('span', {
              text: reference.replace(/^'([A-Za-z_]\w*)'!/, '$1!').replace(/\$/g, '')
            }),
            button('Show', `Show the cells of ${name}`, () => {
              box.close();
              showName(name);
            }),
            button('Change', `Change ${name}`, () => editName(name, draw)),
            button('Delete', `Delete ${name}`, () => {
              recordSheetHistory('workbook');
              keepNames(names.remove(library(), name), `${name} deleted. Formulas that use it show #NAME?`);
              draw();
            })
          ]);
          line.setAttribute('role', 'listitem');
          return line;
        })
      );
      if (!all.length)
        list.append(
          make('p', {
            text: 'There are no names yet. Choose some cells and make the first one.'
          })
        );
    };
    const fresh = button('New name…', 'New name', () => editName(null, draw));
    const box = frame().dialog({
      title: 'Names for cells',
      content: [list, fresh]
    });
    wide(box);
    draw();
  }
  // For the name box: an existing name is shown, and a new one is given to the chosen cells.
  function goToName(text) {
    const words = String(text).trim();
    if (/^\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+$/i.test(words)) {
      const range = help.readRange(words);
      sheetNavigation.ensureCellExists(activeDoc().cells, range.top, range.left);
      renderSheet();
      chooseSheetsRange(range);
      return true;
    }
    if (/^\$?[A-Z]{1,3}\$?\d+$/i.test(words)) return false;
    if (names.find(library(), words)) {
      showName(names.find(library(), words).name);
      return true;
    }
    if (names.problem(words, library())) return false;
    recordSheetHistory('workbook');
    keepNames(names.put(library(), null, words, names.write(sheetName(), currentRange())), `${words} is now the name of ${help.nameRange(currentRange())}`);
    return true;
  }
  function useName(button) {
    const all = library().namedRanges;
    frame().menu(button, 'Names', [
      ...all.slice(0, 30).map(({ name }) => ({
        caption: name,
        own: true,
        pick: () => SHEET_TOOLS.parts.typeInFormula(name)
      })),
      { caption: 'New name…', pick: () => editName(null) },
      { caption: 'All names…', pick: manageNames }
    ]);
  }

  /* ---------- getting data ---------- */
  const ENDINGS = {
    csv: 'text',
    tsv: 'text',
    tab: 'text',
    txt: 'text',
    json: 'json',
    xml: 'xml'
  };
  function decode(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
  function treeOf(text) {
    const page = new DOMParser().parseFromString(text, 'application/xml');
    if (page.querySelector('parsererror')) throw new Error('This is not an XML file that can be read.');
    const walk = (element, deep) => {
      if (deep > 60) throw new Error('This XML file has too many parts inside each other.');
      return {
        name: element.localName,
        attributes: Object.fromEntries([...element.attributes].filter(item => !item.name.startsWith('xmlns')).map(item => [item.localName, item.value])),
        text: [...element.childNodes]
          .filter(part => part.nodeType === Node.TEXT_NODE || part.nodeType === Node.CDATA_SECTION_NODE)
          .map(part => part.data)
          .join(''),
        parts: [...element.children].map(part => walk(part, deep + 1))
      };
    };
    return walk(page.documentElement, 0);
  }
  function chooseFile(then) {
    const input = make('input', {
      type: 'file',
      accept: '.csv,.tsv,.tab,.txt,.json,.xml'
    });
    input.addEventListener('change', async () => {
      const [file] = input.files;
      if (!file) return;
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error('This file is over 50 MB.');
        then(file.name, decode(new Uint8Array(await file.arrayBuffer())));
      } catch (error) {
        setStatus(error.message);
      }
    });
    input.click();
  }
  function readSource(name, text, sign) {
    const kind = ENDINGS[/\.(\w+)$/.exec(name)?.[1].toLowerCase()] || 'text';
    if (kind === 'json') return { kind, rows: imports.readJson(text) };
    if (kind === 'xml') return { kind, rows: imports.readXml(treeOf(text)) };
    return { kind, ...imports.readText(text, sign) };
  }

  const getData = () => mayChange() && chooseFile(setUpData);
  function setUpData(name, text) {
    let source = readSource(name, text);
    if (!source.rows.length) {
      setStatus('This file is empty.');
      return;
    }
    const steps = {
      skip: 0,
      headings: true,
      trim: true,
      emptyRows: true,
      repeats: false,
      columns: []
    };
    const shown = make('div', { className: 'sheet-preview-place' });
    const count = make('p', { className: 'bd-note' });
    const list = make('div', { className: 'sheet-columns-list' });
    const answer = () => imports.clean(source.rows, imports.tidySteps({ ...steps, holds: holding(), order: ordering() }));
    const width = () => source.rows.reduce((most, row) => Math.max(most, row.length), 0);
    const headingAt = at => (steps.headings && source.rows[steps.skip]?.[at]?.trim()) || `Column ${at + 1}`;

    const sign = help.picker(
      'Columns are cut at',
      [
        [',', 'Comma'],
        [';', 'Semicolon'],
        ['\t', 'Tab'],
        ['|', 'Upright line'],
        [' ', 'Space']
      ],
      source.sign
    );
    sign.input.addEventListener('change', () => {
      source = readSource(name, text, sign.input.value);
      steps.columns = [];
      drawAll();
    });
    const skip = help.field('Leave out this many lines at the top', '0', {
      type: 'number',
      min: 0,
      max: 100000
    });
    skip.input.addEventListener('input', () => {
      steps.skip = Math.max(0, Math.round(Number(skip.input.value)) || 0);
      drawAll();
    });
    const option = (key, caption) =>
      tick(caption, steps[key], event => {
        steps[key] = event.target.checked;
        drawAll();
      }).label;
    const everyColumn = () => Array.from({ length: Math.min(width(), 100) }, (_, at) => [at, headingAt(at)]);
    const holdsColumn = help.picker('Keep only rows where', everyColumn(), 0);
    const holdsWords = help.field('has these words in it');
    const orderColumn = help.picker('Put in order by', [['', 'Nothing'], ...everyColumn()], '');
    const orderDown = tick('Largest or last first', false, () => draw());
    const holding = () =>
      holdsWords.input.value.trim()
        ? {
            column: Number(holdsColumn.input.value),
            words: holdsWords.input.value.trim()
          }
        : undefined;
    const ordering = () =>
      orderColumn.input.value === ''
        ? undefined
        : {
            column: Number(orderColumn.input.value),
            down: orderDown.input.checked
          };
    [holdsColumn, orderColumn].forEach(item => item.input.addEventListener('change', () => draw()));
    holdsWords.input.addEventListener('input', () => draw());

    function drawColumns() {
      list.replaceChildren(
        ...everyColumn().map(([at, heading]) => {
          steps.columns[at] ||= {};
          const column = steps.columns[at];
          const use = tick('', !column.leave, event => {
            column.leave = !event.target.checked;
            draw();
          });
          use.input.setAttribute('aria-label', `Use ${heading}`);
          const title = make('input', {
            type: 'text',
            value: column.name || heading,
            maxLength: 255,
            disabled: !steps.headings
          });
          title.setAttribute('aria-label', `Name of ${heading}`);
          title.addEventListener('input', () => {
            column.name = title.value.trim() === heading ? '' : title.value.trim();
            draw();
          });
          const kind = help.picker('', imports.KINDS, column.kind || '');
          kind.input.setAttribute('aria-label', `Kind of ${heading}`);
          kind.input.addEventListener('change', () => {
            column.kind = kind.input.value;
            draw();
          });
          return make('div', { className: 'sheet-column-line' }, [use.label, title, kind.input]);
        })
      );
    }
    function draw() {
      const rows = answer();
      shown.replaceChildren(previewOf(rows, steps.headings));
      const lines = Math.max(0, rows.length - (steps.headings ? 1 : 0));
      count.textContent = `${lines.toLocaleString()} row${lines === 1 ? '' : 's'}, ${rows[0]?.length || 0} column${rows[0]?.length === 1 ? '' : 's'}${rows.length > 8 ? '. The first ones are shown.' : ''}`;
    }
    function drawAll() {
      const keep = [holdsColumn.input.value, orderColumn.input.value];
      holdsColumn.input.replaceChildren(...everyColumn().map(([id, caption]) => new Option(caption, id)));
      orderColumn.input.replaceChildren(new Option('Nothing', ''), ...everyColumn().map(([id, caption]) => new Option(caption, id)));
      [holdsColumn.input.value, orderColumn.input.value] = keep;
      drawColumns();
      draw();
    }
    const place = help.picker(
      'Put it',
      [
        ['new', 'On a new sheet'],
        ['here', `At ${help.nameOf(state.selectedCell.row, state.selectedCell.col)} on this sheet`]
      ],
      'new'
    );
    const box = frame().dialog({
      title: `Get data from ${name}`,
      content: [
        make('div', { className: 'sheet-data-sides' }, [
          make('div', {}, [
            ...(source.kind === 'text' ? [sign.label] : []),
            skip.label,
            option('headings', 'The first row holds the headings'),
            option('trim', 'Take away extra spaces'),
            option('emptyRows', 'Leave out empty rows'),
            option('repeats', 'Leave out repeated rows'),
            holdsColumn.label,
            holdsWords.label,
            orderColumn.label,
            orderDown.label
          ]),
          make('div', {}, [make('p', { text: 'Columns' }), list, shown, count, place.label])
        ])
      ],
      action: 'Get the data',
      onAction: help.trying(() => {
        const rows = answer();
        if (!rows.length || !rows[0].length) return 'Nothing would be left. Change the steps.';
        const clean = imports.tidySteps({
          ...steps,
          holds: holding(),
          order: ordering()
        });
        if (place.input.value === 'here') putRows(rows, state.selectedCell.row, state.selectedCell.col, `${rows.length} rows added from ${name}`);
        else makeDataSheet(name, source, rows, clean);
        return undefined;
      })
    });
    wide(box);
    drawAll();
  }
  function putRows(rows, top, left, words) {
    recordSheetHistory();
    const { cells } = activeDoc();
    rows.forEach((row, down) =>
      row.forEach((value, across) => {
        sheetNavigation.ensureCellExists(cells, top + down, left + across);
        cells[top + down][left + across] = value;
      })
    );
    persist();
    renderSheet();
    setStatus(words);
  }
  function headingStyles(count) {
    return Object.fromEntries(Array.from({ length: count }, (_, col) => [help.nameOf(0, col), { bold: true, fill: '#EDF7F1', color: '#1E6847' }]));
  }
  const recipeOf = (name, { kind, sign }, rows, steps) => ({
    name,
    kind,
    ...(sign ? { sign } : {}),
    rows: rows.length,
    columns: rows[0].length,
    steps
  });
  function makeDataSheet(name, source, rows, steps) {
    recordSheetHistory('workbook');
    const title = name
      .replace(/\.\w+$/, '')
      .replace(/[\\/?*:[\]]/g, ' ')
      .trim();
    workbookModel.addWorksheet(activeDoc(), title || 'Data');
    activeDoc().cells = [...rows.map(row => row.slice()), ...Array.from({ length: Math.max(0, 20 - rows.length) }, () => [])];
    if (steps.headings) activeDoc().styles = headingStyles(rows[0].length);
    resetSheetSelection();
    help.put({ recipe: recipeOf(name, source, rows, steps) });
    setStatus(`${rows.length - (steps.headings ? 1 : 0)} rows from ${name} are on a new sheet`);
  }
  // Files are never opened by themselves, so the person chooses the newer file. The same steps are done again.
  function refreshData() {
    const { recipe } = activeDoc().extras || {};
    if (!recipe || !mayChange()) return;
    chooseFile((name, text) => updateData(name, text));
  }
  function updateData(name, text) {
    const { recipe } = activeDoc().extras;
    const source = readSource(name, text, recipe.sign);
    const rows = imports.clean(source.rows, recipe.steps);
    if (!rows.length) throw new Error('This file holds nothing that fits the steps.');
    recordSheetHistory();
    const { cells } = activeDoc();
    for (let row = 0; row < Math.max(recipe.rows, rows.length); row += 1) {
      for (let col = 0; col < Math.max(recipe.columns, rows[0].length); col += 1) {
        const value = rows[row]?.[col] ?? '';
        if (value !== '') sheetNavigation.ensureCellExists(cells, row, col);
        if (cells[row]?.[col] !== undefined) cells[row][col] = value;
      }
    }
    help.put({
      recipe: recipeOf(name, { kind: source.kind, sign: recipe.sign }, rows, recipe.steps)
    });
    setStatus(`Updated from ${name}: ${rows.length - (recipe.steps.headings ? 1 : 0)} rows`);
  }

  /* ---------- buttons ---------- */
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const small = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'small', action, ...more });
  const buttons = {
    getData(toolbar) {
      const group = frame().group(toolbar, 'Get data');
      large(group, 'getData', 'From a file', getData, {
        hint: 'Get a table from a text, CSV, JSON or XML file, and clean it first'
      });
      large(group, 'update', 'Update', refreshData, {
        disabled: !activeDoc().extras?.recipe,
        hint: 'Choose a newer file. The same cleaning is done again.'
      });
    },
    lists(group) {
      const place = frame().stack(group);
      small(place, 'splitText', 'Text to columns', textToColumns, {
        hint: 'Cut text into several columns'
      });
      small(place, 'repeats', 'Remove duplicates', removeRepeats, {
        hint: 'Keep only the first of each repeated row'
      });
      small(place, 'goal', 'Goal Seek', goalSeek, {
        hint: 'Find the value that gives the answer you want'
      });
    },
    names(toolbar) {
      const group = frame().group(toolbar, 'Names');
      large(group, 'nameTag', 'Name manager', manageNames, {
        hint: 'Give cells a name, and see every name'
      });
      large(group, 'function', 'Use a name', useName, {
        menu: true,
        hint: 'Put a name in the formula'
      });
    }
  };

  return Object.freeze({
    parts: Object.freeze({ previewOf, tick }),
    buttons,
    removeRepeats,
    textToColumns,
    goalSeek,
    manageNames,
    editName,
    goToName,
    getData,
    setUpData,
    updateData
  });
})();
