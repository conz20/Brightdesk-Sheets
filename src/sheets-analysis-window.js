// Solver, scenarios, data tables, forecasts, advanced filter, subtotals, consolidate, the watch window and formulas step by step.
/* global bringSheetLines, SHEET_CARE, BrightdeskSheetStructure, SHEET_DATA, SHEET_TOOLS, state, activeDoc, cellRaw, cellNumeric, chooseSheetsRange, formattedCellValue, letter, persist, readWorkbookToPutAside, recordSheetHistory, renderSheet, renderToolbar, resetSheetSelection, setStatus, sheetFormulaContext, sheetNavigation, sheetWrap, sortSheetColumn, workbookModel */
/* exported SHEET_ANALYSIS */

const SHEET_ANALYSIS = (() => {
  const say = text => window.BrightdeskWindowWords.say(text);
  const solver = window.BrightdeskSheetSolver;
  const lists = window.BrightdeskSheetSummaries;
  const names = window.BrightdeskSheetNames;
  const engine = window.BrightdeskFormula;
  const help = SHEET_TOOLS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const extras = () => activeDoc().extras || {};
  const sheetNow = () => activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId);
  const many = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const isFormula = text => String(text).trimStart().startsWith('=');
  const show = value =>
    typeof value === 'number' ? String(Number(value.toPrecision(10))) : typeof value === 'boolean' ? String(value).toUpperCase() : String(value ?? '');
  const mayChange = () => {
    if (!SHEET_TOOLS.isLocked()) return true;
    setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
    return false;
  };
  const wide = box => {
    box.classList.add('sheet-wide-dialog');
    return box;
  };
  const button = (caption, action, label) => {
    const made = make('button', { type: 'button', text: caption });
    if (label) made.setAttribute('aria-label', label);
    made.addEventListener('click', action);
    return made;
  };
  function tick(caption, checked, change = () => {}) {
    const input = make('input', { type: 'checkbox', checked });
    input.addEventListener('change', change);
    return {
      input,
      label: make('label', { className: 'sheet-tick' }, [input, caption])
    };
  }
  const note = text => make('p', { className: 'bd-note', text });

  /* ---------- cells by their names ---------- */
  // A1:B6, Costs!A1:B6 or a name. Answers with the sheet and the cells.
  function placeOf(text) {
    const words = String(text).trim().replace(/^=/, '');
    const named = names.find(activeDoc().formulaDefinitions || { namedRanges: [] }, words);
    const found = named ? names.read(named.reference) : words.includes('!') ? names.read(words) : { sheet: sheetNow().name, range: help.readRange(words) };
    const sheet = found && activeDoc().worksheets.find(item => item.name.toLocaleLowerCase() === found.sheet.toLocaleLowerCase());
    if (!sheet) throw new Error(`“${words}” is not a place in this workbook. Write cells like A1:B6 or Costs!A1:B6.`);
    return { sheet, range: found.range };
  }
  function cellsIn({ top, left, bottom, right }) {
    if ((bottom - top + 1) * (right - left + 1) > 100000) throw new Error('These are too many cells at once.');
    return Array.from({ length: (bottom - top + 1) * (right - left + 1) }, (_, at) => ({
      row: top + Math.floor(at / (right - left + 1)),
      col: left + (at % (right - left + 1))
    }));
  }
  // Several places on this sheet, with commas between them.
  function cellsOf(text) {
    const parts = String(text)
      .split(/[,;]+/)
      .map(part => part.trim())
      .filter(Boolean);
    if (!parts.length) throw new Error('Write the cells, for example B2:B5.');
    return parts.flatMap(part => {
      const { sheet, range } = placeOf(part);
      if (sheet.id !== activeDoc().activeWorksheetId) throw new Error('Choose cells on this sheet.');
      return cellsIn(range);
    });
  }
  const nameOf = ({ row, col }) => help.nameOf(row, col);
  const fixed = ({ row, col }) => `$${letter(col)}$${row + 1}`;
  const oneCell = text => {
    const cells = cellsOf(text);
    if (cells.length !== 1) throw new Error('Write one cell, like B4.');
    return cells[0];
  };
  function readBlock({ sheet, range }) {
    workbookModel.syncActiveWorksheet(activeDoc());
    const calculator = engine.createCalculator(sheet.cells, {
      ...sheetFormulaContext(),
      activeWorksheetId: sheet.id
    });
    return Array.from({ length: range.bottom - range.top + 1 }, (_, down) =>
      Array.from({ length: range.right - range.left + 1 }, (__, across) => {
        const value = engine.calculateCell(sheet.cells, range.top + down, range.left + across, new Set(), { calculator });
        return typeof value === 'string' && /[$£€%,]/.test(value) ? (engine.textToNumber(value) ?? value) : value;
      })
    );
  }
  function putCell(cells, { row, col }, value) {
    sheetNavigation.ensureCellExists(cells, row, col);
    cells[row][col] = value;
  }
  function keep(words) {
    persist();
    renderSheet();
    renderToolbar();
    setStatus(words);
  }
  const heading = { bold: true, fill: '#EDF7F1', color: '#1E6847' };
  // A new sheet with finished rows. The first row holds the headings.
  function makeSheet(title, rows, { styles = {}, more } = {}) {
    recordSheetHistory('workbook');
    workbookModel.addWorksheet(activeDoc(), title);
    const height = Math.max(20, rows.length);
    const width = Math.max(12, ...rows.map(row => row.length));
    activeDoc().cells = Array.from({ length: height }, (_, row) =>
      Array.from({ length: width }, (__, col) => (rows[row]?.[col] === undefined || rows[row][col] === null ? '' : String(rows[row][col])))
    );
    activeDoc().styles = {
      ...Object.fromEntries(rows[0].map((_, col) => [help.nameOf(0, col), heading])),
      ...styles
    };
    resetSheetSelection();
    help.put(more || {});
  }
  // Works several cells out again and again, with other numbers in the cells that may change.
  function tryMany(changing, asked) {
    const doc = activeDoc();
    const cells = doc.cells.map(row => row.slice());
    changing.forEach(({ row, col }) => sheetNavigation.ensureCellExists(cells, row, col));
    const worksheets = sheetFormulaContext().worksheets.map(sheet => (sheet.id === doc.activeWorksheetId ? { ...sheet, cells } : sheet));
    return values => {
      values.forEach((value, at) => (cells[changing[at].row][changing[at].col] = String(Number(value.toPrecision(15)))));
      const calculator = engine.createCalculator(cells, {
        ...sheetFormulaContext(),
        worksheets
      });
      return asked.map(({ row, col }) => {
        const value = engine.calculateCell(cells, row, col, new Set(), {
          calculator
        });
        return value === '' ? 0 : value;
      });
    };
  }

  /* ---------- scenarios ---------- */
  const scenarios = () => extras().scenarios || [];
  const saveScenarios = (next, words) => help.save({ scenarios: next }, words);
  function showScenario(scenario) {
    recordSheetHistory();
    for (const [address, value] of Object.entries(scenario.values)) putCell(activeDoc().cells, sheetNavigation.parseCellAddress(address), value);
    keep(`“${scenario.name}” is on the sheet now. Undo brings the numbers back.`);
  }
  function editScenario(now, done, given = null) {
    const chosen = help.nameRange(help.plain(help.chosen()));
    const name = help.field('Name', now?.name ?? '', {
      maxLength: 100,
      placeholder: 'For example Best case'
    });
    const places = help.field('Cells that change', now ? Object.keys(now.values).join(', ') : given ? Object.keys(given).join(', ') : chosen);
    const about = help.field('Note', now?.note ?? '', { maxLength: 1000 });
    const list = make('div', { className: 'sheet-values-list' });
    const typed = new Map(Object.entries(now?.values || given || {}));
    let shown = [];
    const draw = () => {
      try {
        shown = cellsOf(places.input.value).map(nameOf);
        if (shown.length > 32) throw new Error('A scenario can change up to 32 cells.');
        list.replaceChildren(
          ...shown.map(address => {
            const { row, col } = sheetNavigation.parseCellAddress(address);
            const value = help.field(address, typed.get(address) ?? cellRaw(row, col));
            value.input.addEventListener('input', () => typed.set(address, value.input.value));
            value.input.dataset.address = address;
            return value.label;
          })
        );
      } catch (error) {
        shown = [];
        list.replaceChildren(note(error.message));
      }
    };
    places.input.addEventListener('change', draw);
    draw();
    frame().dialog({
      title: now ? `Change: ${now.name}` : 'New scenario',
      content: [name.label, places.label, make('p', { text: 'The numbers of this scenario:' }), list, about.label],
      action: 'Save',
      onAction: help.trying(() => {
        const title = name.input.value.trim();
        if (!title) return 'Give the scenario a name.';
        if (scenarios().some(item => item !== now && item.name !== now?.name && item.name.toLocaleLowerCase() === title.toLocaleLowerCase()))
          return 'There is already a scenario with this name.';
        if (!shown.length) return 'Write the cells that change, for example B2:B4.';
        const fresh = {
          name: title,
          note: about.input.value,
          values: Object.fromEntries([...list.querySelectorAll('input')].map(input => [input.dataset.address, input.value]))
        };
        saveScenarios(now ? scenarios().map(item => (item.name === now.name ? fresh : item)) : [...scenarios(), fresh], `“${title}” is saved with this sheet`);
        done?.();
        return undefined;
      })
    });
    name.input.focus();
  }
  function manageScenarios() {
    if (!mayChange()) return;
    const list = make('div', { className: 'sheet-name-list' });
    list.setAttribute('role', 'list');
    const draw = () => {
      list.replaceChildren(
        ...scenarios().map(item => {
          const line = make('div', { className: 'sheet-name-line' }, [
            make('strong', { text: item.name }),
            make('span', {
              text: item.note || Object.keys(item.values).join(', ')
            }),
            button('Show', () => {
              box.close();
              showScenario(item);
            }),
            button('Change', () => editScenario(item, draw), `Change: ${item.name}`),
            button(
              'Delete',
              () => {
                saveScenarios(
                  scenarios().filter(({ name }) => name !== item.name),
                  `“${item.name}” deleted`
                );
                draw();
              },
              `Delete: ${item.name}`
            )
          ]);
          line.setAttribute('role', 'listitem');
          return line;
        })
      );
      if (!scenarios().length)
        list.append(
          make('p', {
            text: 'A scenario keeps a set of numbers for some cells, such as a best case and a worst case. Show one to see what it does.'
          })
        );
      summary.disabled = !scenarios().length;
    };
    const summary = button('Compare them on a new sheet…', () => {
      box.close();
      compareScenarios();
    });
    const box = frame().dialog({
      title: 'Scenarios',
      content: [list, make('div', { className: 'sheet-button-row' }, [button('New scenario…', () => editScenario(null, draw)), summary])]
    });
    wide(box);
    draw();
  }
  function compareScenarios() {
    const { row, col } = state.selectedCell;
    const results = help.field('Cells with the answers', isFormula(cellRaw(row, col)) ? help.nameOf(row, col) : '', { placeholder: 'For example B8, B10' });
    frame().dialog({
      title: 'Compare the scenarios',
      content: [note('Every scenario gets a column, with its numbers and the answers they give.'), results.label],
      action: 'Make the sheet',
      onAction: help.trying(() => {
        const asked = cellsOf(results.input.value);
        const all = scenarios();
        const addresses = [...new Set(all.flatMap(item => Object.keys(item.values)))];
        const doc = activeDoc();
        const answersOf = changes => {
          const cells = doc.cells.map(line => line.slice());
          for (const [address, value] of Object.entries(changes)) putCell(cells, sheetNavigation.parseCellAddress(address), value);
          const worksheets = sheetFormulaContext().worksheets.map(sheet => (sheet.id === doc.activeWorksheetId ? { ...sheet, cells } : sheet));
          const calculator = engine.createCalculator(cells, {
            ...sheetFormulaContext(),
            worksheets
          });
          const read = place =>
            show(
              engine.calculateCell(cells, place.row, place.col, new Set(), {
                calculator
              })
            );
          return [...addresses.map(address => read(sheetNavigation.parseCellAddress(address))), null, ...asked.map(read)];
        };
        const wordsFor = place => {
          const words = place.col > 0 ? cellRaw(place.row, place.col - 1) : '';
          return words && !isFormula(words) && !Number.isFinite(Number(words)) ? `${words} (${nameOf(place)})` : nameOf(place);
        };
        const columns = [['Now', answersOf({})], ...all.map(item => [item.name, answersOf(item.values)])];
        const titles = [...addresses.map(address => wordsFor(sheetNavigation.parseCellAddress(address))), 'Answers', ...asked.map(wordsFor)];
        const rows = [
          ['Numbers that change', ...columns.map(([name]) => name)],
          ...titles.map((title, at) => [title, ...columns.map(([, values]) => values[at])])
        ];
        const line = addresses.length + 1;
        makeSheet('Scenarios', rows, {
          styles: Object.fromEntries(rows[0].map((_, at) => [help.nameOf(line, at), heading]))
        });
        setStatus(`${many(all.length, 'scenario')} side by side on a new sheet`);
        return undefined;
      })
    });
    results.input.focus();
  }

  /* ---------- data tables ---------- */
  function dataTable() {
    if (!mayChange()) return;
    const range = help.blockAround();
    const across = help.field('The numbers across the top go into this cell', '', { placeholder: 'Leave empty when there are none' });
    const down = help.field('The numbers down the side go into this cell', '', {
      placeholder: 'Leave empty when there are none'
    });
    const area = help.field('Cells of the table', help.nameRange(range));
    frame().dialog({
      title: 'Data table',
      content: [
        make('p', { text: 'Works one formula out for many numbers.' }),
        note('With one list of numbers: put the numbers down the side and the formula above the next column. With two lists: put the formula in the corner.'),
        area.label,
        across.label,
        down.label
      ],
      action: 'Fill the table',
      onAction: help.trying(() => {
        const { range: place } = placeOf(area.input.value);
        const { top, left, bottom, right } = place;
        const [rowCell, columnCell] = [across, down].map(({ input }) => (input.value.trim() ? oneCell(input.value) : null));
        if (!rowCell && !columnCell) return 'Write the cell the numbers go into.';
        if (bottom === top || right === left) return 'The table needs a row and a column for its numbers and formula.';
        if ((bottom - top) * (right - left) > 5000) return 'A data table can hold up to 5,000 answers.';
        for (const cell of [rowCell, columnCell])
          if (cell && cell.row >= top && cell.row <= bottom && cell.col >= left && cell.col <= right)
            return `${nameOf(cell)} is in the table itself. Choose the cell the formula uses.`;
        const isTwo = rowCell && columnCell;
        const formulas = isTwo
          ? [{ row: top, col: left }]
          : rowCell
            ? cellsIn({ top: top + 1, bottom, left, right: left })
            : cellsIn({ top, bottom: top, left: left + 1, right });
        const empty = formulas.find(({ row, col }) => !isFormula(cellRaw(row, col)));
        if (empty) return `There must be a formula in ${nameOf(empty)}.`;
        recordSheetHistory();
        for (const cell of cellsIn({
          top: top + 1,
          left: left + 1,
          bottom,
          right
        })) {
          const formula = isTwo ? { row: top, col: left } : rowCell ? { row: cell.row, col: left } : { row: top, col: cell.col };
          const inputs = [
            ...(rowCell ? [fixed(rowCell), nameOf({ row: top, col: cell.col })] : []),
            ...(columnCell ? [fixed(columnCell), nameOf({ row: cell.row, col: left })] : [])
          ];
          putCell(activeDoc().cells, cell, `=DATATABLE(${[nameOf(formula), ...inputs].join(',')})`);
        }
        keep(`${many((bottom - top) * (right - left), 'answer')} worked out. They follow when the numbers change.`);
        return undefined;
      })
    });
    down.input.focus();
  }

  /* ---------- Solver ---------- */
  const SIGNS = [
    ['<=', '≤ at most'],
    ['=', '= exactly'],
    ['>=', '≥ at least'],
    ['whole', 'is a whole number'],
    ['yesno', 'is 0 or 1']
  ];
  // What was asked last, so a question can be changed a little and asked again.
  const asked = new Map();
  function openSolver() {
    if (!mayChange()) return;
    const id = activeDoc().activeWorksheetId;
    const last = asked.get(id);
    const { row, col } = state.selectedCell;
    const target = help.field('Cell with the formula', last?.target ?? (isFormula(cellRaw(row, col)) ? help.nameOf(row, col) : ''));
    const aim = help.picker(
      'Make it',
      [
        ['max', 'As large as possible'],
        ['min', 'As small as possible'],
        ['value', 'This number']
      ],
      last?.aim ?? 'max'
    );
    const goal = help.field('Number', last?.goal ?? '0', {
      inputMode: 'decimal'
    });
    const changing = help.field('By changing these cells', last?.changing ?? '', { placeholder: 'For example B2:B5' });
    const list = make('div', { className: 'sheet-limit-list' });
    const limits = (last?.limits || []).map(limit => ({ ...limit }));
    const notBelow = tick('Cells without a lower limit stay at zero or more', last?.notBelow ?? true);
    const drawGoal = () => (goal.label.hidden = aim.input.value !== 'value');
    aim.input.addEventListener('change', drawGoal);
    const draw = () =>
      list.replaceChildren(
        ...limits.map((limit, at) => {
          const left = make('input', {
            type: 'text',
            value: limit.left,
            placeholder: 'B2:B5'
          });
          left.setAttribute('aria-label', `${say(`Limit ${at + 1}`)}: ${say('Cells')}`);
          const sign = help.picker('', SIGNS, limit.sign).input;
          sign.setAttribute('aria-label', `${say(`Limit ${at + 1}`)}: ${say('Kind')}`);
          const right = make('input', {
            type: 'text',
            value: limit.right,
            placeholder: 'A number or cells'
          });
          right.setAttribute('aria-label', `${say(`Limit ${at + 1}`)}: ${say('A number or cells')}`);
          const isPlain = () => ['whole', 'yesno'].includes(sign.value);
          right.disabled = isPlain();
          left.addEventListener('input', () => (limit.left = left.value));
          right.addEventListener('input', () => (limit.right = right.value));
          sign.addEventListener('change', () => {
            limit.sign = sign.value;
            right.disabled = isPlain();
          });
          return make('div', { className: 'sheet-limit-line' }, [
            left,
            sign,
            right,
            button('Remove', () => (limits.splice(at, 1), draw()), `Remove: ${say(`Limit ${at + 1}`)}`)
          ]);
        })
      );
    const more = button('Add a limit', () => {
      limits.push({ left: '', sign: '<=', right: '' });
      draw();
      list.lastElementChild.querySelector('input').focus();
    });
    draw();
    drawGoal();
    const box = frame().dialog({
      title: 'Solver',
      content: [
        make('div', { className: 'sheet-data-sides is-even' }, [make('div', {}, [target.label, changing.label]), make('div', {}, [aim.label, goal.label])]),
        make('p', { text: 'Limits' }),
        list,
        more,
        notBelow.label
      ],
      action: 'Solve',
      onAction: help.trying(() => {
        const question = {
          target: target.input.value,
          aim: aim.input.value,
          goal: goal.input.value,
          changing: changing.input.value,
          limits: limits.map(limit => ({ ...limit })),
          notBelow: notBelow.input.checked
        };
        asked.set(id, question);
        const answer = workOut(question);
        setTimeout(() => showAnswer(answer));
        return undefined;
      })
    });
    wide(box);
    (target.input.value ? changing : target).input.focus();
  }
  function workOut(question) {
    const target = oneCell(question.target);
    if (!isFormula(cellRaw(target.row, target.col))) throw new Error(`${nameOf(target)} has no formula in it.`);
    const changing = cellsOf(question.changing);
    if (changing.length > solver.MOST_CELLS) throw new Error(`Solver can change up to ${solver.MOST_CELLS} cells.`);
    const busy = changing.find(({ row, col }) => isFormula(cellRaw(row, col)));
    if (busy) throw new Error(`${nameOf(busy)} has a formula. Choose cells with numbers.`);
    const goal = Number(String(question.goal).replace(/[, ]/g, ''));
    if (question.aim === 'value' && !Number.isFinite(goal)) throw new Error('Write the number the answer must be.');
    const placeIn = ({ row, col }) => changing.findIndex(cell => cell.row === row && cell.col === col);
    const [lows, highs, whole] = [changing.map(() => -Infinity), changing.map(() => Infinity), changing.map(() => false)];
    const sides = [];
    const read = [target];
    const askFor = cell => read.push(cell) - 1;
    question.limits.forEach(({ left, sign, right }, index) => {
      if (!left.trim() && !right.trim()) return;
      const cells = cellsOf(left);
      if (['whole', 'yesno'].includes(sign)) {
        for (const cell of cells) {
          const at = placeIn(cell);
          if (at < 0) throw new Error(`${nameOf(cell)} is not one of the cells that change.`);
          whole[at] = true;
          if (sign === 'yesno') [lows[at], highs[at]] = [Math.max(0, lows[at]), Math.min(1, highs[at])];
        }
        return;
      }
      const number = Number(right.replace(/[, ]/g, ''));
      const isNumber = right.trim() !== '' && Number.isFinite(number);
      const others = isNumber ? null : cellsOf(right);
      if (others && others.length !== 1 && others.length !== cells.length)
        throw new Error(`Limit ${index + 1} needs as many cells on the right as on the left, or one.`);
      cells.forEach((cell, at) => {
        const place = placeIn(cell);
        if (isNumber && place >= 0) {
          if (sign !== '>=') highs[place] = Math.min(highs[place], number);
          if (sign !== '<=') lows[place] = Math.max(lows[place], number);
          return;
        }
        sides.push({
          sign,
          left: askFor(cell),
          right: isNumber ? null : askFor(others.length === 1 ? others[0] : others[at]),
          number
        });
      });
    });
    if (question.notBelow) lows.forEach((low, at) => low === -Infinity && (lows[at] = Math.min(0, highs[at])));
    const run = tryMany(changing, read);
    const work = values => {
      const all = run(values);
      if (all.some(value => typeof value !== 'number')) return null;
      const pairs = sides.map(side => [all[side.left], side.right === null ? side.number : all[side.right]]);
      return {
        goal: all[0],
        gaps: pairs.map(([a, b]) => a - b),
        sizes: pairs.map(([, b]) => Math.max(1, Math.abs(b)))
      };
    };
    const start = changing.map(({ row, col }, at) => Math.min(highs[at], Math.max(lows[at], Number(cellNumeric(row, col)) || 0)));
    const found = solver.solve({
      work,
      start,
      aim: question.aim,
      goal,
      sides,
      lows,
      highs,
      whole
    });
    return {
      ...found,
      target,
      changing,
      before: changing.map(({ row, col }) => cellRaw(row, col) || '0'),
      now: show(cellNumeric(target.row, target.col)),
      then: found.values ? show(run(found.values)[0]) : null
    };
  }
  function showAnswer({ state: how, way, values, target, changing, before, now, then }) {
    if (how !== 'found') {
      frame().dialog({
        title: how === 'endless' ? 'There is no end to it' : 'No answer found',
        content: [
          make('p', {
            text:
              how === 'endless'
                ? 'The answer can go on for ever. Add a limit that stops it.'
                : 'No numbers were found that keep to every limit. Look at the limits again, or begin with other numbers in the cells.'
          })
        ]
      });
      return;
    }
    const table = make('table', { className: 'sheet-preview' });
    [['Cell', 'Now', 'Answer'], [nameOf(target), now, then], ...changing.map((cell, at) => [nameOf(cell), before[at], show(values[at])])].forEach(
      (line, index) => {
        const row = table.insertRow();
        for (const words of line) row.append(make(index ? 'td' : 'th', { text: words }));
      }
    );
    const put = () => {
      recordSheetHistory();
      changing.forEach((cell, at) => putCell(activeDoc().cells, cell, String(Number(values[at].toPrecision(12)))));
      keep(`${nameOf(target)} is now ${then}`);
    };
    const box = frame().dialog({
      title: 'Solver found an answer',
      content: [
        make('div', { className: 'sheet-preview-place' }, [table]),
        note(
          way === 'straight'
            ? 'This is the best answer there is.'
            : 'This is the best answer that was found by searching. Beginning with other numbers may find a better one.'
        ),
        button('Keep it as a scenario…', () => {
          box.close();
          editScenario(null, null, Object.fromEntries(changing.map((cell, at) => [nameOf(cell), String(values[at])]).slice(0, 32)));
        })
      ],
      action: 'Put the answer in the cells',
      onAction: help.trying(put)
    });
  }

  /* ---------- forecast sheet ---------- */
  const asDate = serial => new Date(Math.round((serial - 25569) * 86400000)).toISOString().slice(0, 10);
  function forecastSheet() {
    const range = help.blockAround();
    const place = { sheet: sheetNow(), range };
    const rows = readBlock(place);
    if (range.right - range.left !== 1 || rows.length < 4) {
      setStatus('Choose two columns first: the dates or numbers in order, and what belongs to them.');
      return;
    }
    const hasHeadings = typeof rows[0][1] !== 'number';
    const body = (hasHeadings ? rows.slice(1) : rows).filter(([time, value]) => time !== '' && typeof value === 'number');
    const isDates =
      body.some(([time]) => typeof time === 'string') ||
      engine.resultKind(activeDoc().cells, range.top + Number(hasHeadings), range.left, sheetFormulaContext()) === 'date';
    const times = body.map(([time]) => (typeof time === 'number' ? time : engine.textToNumber(String(time))));
    const values = body.map(([, value]) => value);
    let steps;
    try {
      if (times.some(time => !Number.isFinite(time))) throw new Error('The first column must hold dates or numbers.');
      steps = window.BrightdeskSheetForecast.readSteps(times);
    } catch (error) {
      setStatus(error.message);
      return;
    }
    const count = help.field('How many steps on', String(Math.max(3, Math.round(values.length / 3))), { type: 'number', min: 1, max: 500 });
    const season = help.field('Steps in a season', '', {
      type: 'number',
      min: 1,
      max: 1000,
      placeholder: 'Found by itself'
    });
    const sure = help.field('Certainty, in percent', '95', {
      type: 'number',
      min: 1,
      max: 99
    });
    frame().dialog({
      title: 'Forecast sheet',
      content: [
        make('p', {
          text: `Carries the ${values.length} numbers in ${help.nameRange(range)} on, with their trend and what comes back every season.`
        }),
        count.label,
        season.label,
        sure.label,
        note('The real number lies between the lowest and the highest line as often as the certainty says, when things go on as they did.')
      ],
      action: 'Make the sheet',
      onAction: help.trying(() => {
        const ahead = Math.round(Number(count.input.value));
        if (!(ahead >= 1 && ahead <= 500)) return 'Choose between 1 and 500 steps.';
        const { season: found, points } = window.BrightdeskSheetForecast.forecast(values, {
          count: ahead,
          season: Math.round(Number(season.input.value)) || 0,
          sure: Number(sure.input.value) / 100
        });
        const time = value => (isDates ? asDate(value) : show(value));
        const tidy = value => String(Number(value.toPrecision(8)));
        const [first, second] = hasHeadings ? rows[0].map(show) : ['Time', 'Number'];
        const made = [
          [first || 'Time', second || 'Number', 'Forecast', 'Lowest likely', 'Highest likely'],
          ...times.map((at, index) => [time(at), show(values[index]), ...(index === times.length - 1 ? Array(3).fill(show(values[index])) : ['', '', ''])]),
          ...points.map(({ value, low, high }, index) => [time(steps.after(index + 1)), '', tidy(value), tidy(low), tidy(high)])
        ];
        const styles = isDates ? Object.fromEntries(made.slice(1).map((_, index) => [help.nameOf(index + 1, 0), { numberFormat: 'date' }])) : {};
        makeSheet('Forecast', made, {
          styles,
          more: {
            charts: [
              {
                id: 'chart-1',
                type: 'line',
                title: `Forecast of ${second || 'the numbers'}`,
                range: { top: 0, left: 0, bottom: made.length - 1, right: 4 },
                place: { x: 620, y: 46, width: 620, height: 340 }
              }
            ]
          }
        });
        setStatus(`${many(ahead, 'step')} on a new sheet${found > 1 ? `, with a season of ${found} steps` : ''}`);
        return undefined;
      })
    });
    count.input.focus();
  }

  /* ---------- advanced filter ---------- */
  function advancedFilter() {
    const area = help.field('List, with its headings', help.nameRange(help.blockAround()));
    const conditions = help.field('Cells with the conditions', '', {
      placeholder: 'For example F1:G3'
    });
    const unique = tick('Leave out repeated rows', false);
    const way = help.picker(
      'Show the rows that fit',
      [
        ['here', 'In the list, and hide the others'],
        ['sheet', 'On a new sheet']
      ],
      'here'
    );
    frame().dialog({
      title: 'Advanced filter',
      content: [
        area.label,
        conditions.label,
        note(
          'Write the headings again somewhere else, with the conditions below them, such as >100 or Paris. Conditions on one line must all be true. One of the lines is enough.'
        ),
        unique.label,
        way.label
      ],
      action: 'Filter',
      onAction: help.trying(() => {
        const place = placeOf(area.input.value);
        const rows = readBlock(place);
        if (rows.length < 2) return 'The list needs headings and at least one row.';
        const wanted = conditions.input.value.trim() ? readBlock(placeOf(conditions.input.value)) : [];
        if (!wanted.length && !unique.input.checked) return 'Write the cells with the conditions, or leave out repeated rows.';
        const kept = lists.advancedFilter(rows, wanted, {
          unique: unique.input.checked
        });
        const words = `${many(kept.length, 'row')} of ${rows.length - 1} fit`;
        if (way.input.value === 'sheet') {
          makeSheet('Filtered', [rows[0].map(show), ...kept.map(at => rows[at].map(show))]);
          setStatus(words);
          return undefined;
        }
        if (place.sheet.id !== activeDoc().activeWorksheetId) return 'Open the sheet with the list first, or put the rows on a new sheet.';
        if (!mayChange()) return 'This sheet is protected.';
        const stays = new Set(kept.map(at => place.range.top + at));
        const hidden = rows.slice(1).flatMap((_, at) => (stays.has(place.range.top + 1 + at) ? [] : [place.range.top + 1 + at]));
        help.save(
          {
            hiddenRows: [...(extras().hiddenRows || []).filter(row => row <= place.range.top || row > place.range.bottom), ...hidden]
          },
          `${words}. Show all rows brings the others back.`
        );
        return undefined;
      })
    });
    conditions.input.focus();
  }
  const showAllRows = () => help.save({ hiddenRows: [] }, 'All rows are shown');
  function hideRows() {
    if (!mayChange()) return;
    const { top, bottom } = help.chosen();
    help.save(
      {
        hiddenRows: [
          ...(extras().hiddenRows || []),
          ...Array.from(
            {
              length: Math.min(bottom, activeDoc().cells.length + 200) - top + 1
            },
            (_, at) => top + at
          )
        ]
      },
      `${many(bottom - top + 1, 'row')} hidden`
    );
  }
  // Brings back the hidden rows between or beside the chosen ones.
  function unhideRows() {
    if (!mayChange()) return;
    const { top, bottom } = help.chosen();
    const now = new Set(extras().hiddenRows || []);
    let [from, to] = [top, bottom];
    while (now.has(from - 1)) from -= 1;
    while (now.has(to + 1)) to += 1;
    const next = [...now].filter(row => row < from || row > to);
    if (next.length === now.size) setStatus('There are no hidden rows here. Choose the rows on both sides of them.');
    else help.save({ hiddenRows: next }, `${many(now.size - next.length, 'row')} shown again`);
  }

  /* ---------- subtotals ---------- */
  const WAYS = [
    ['sum', 'Sum'],
    ['count', 'Count'],
    ['average', 'Average'],
    ['max', 'Largest'],
    ['min', 'Smallest'],
    ['product', 'Product of the numbers']
  ];
  // Puts lines in or takes them out without asking anything. Formulas on all sheets follow.
  function changeRows(change, at, count) {
    const doc = activeDoc();
    workbookModel.syncActiveWorksheet(doc);
    const how = { change, kind: 'row', at, count };
    doc.worksheets = BrightdeskSheetStructure.changeLines({ ...doc, worksheets: JSON.parse(readWorkbookToPutAside()).worksheets }, how);
    const sheet = sheetNow();
    if (doc.formulaDefinitions) doc.formulaDefinitions = names.moveLines(doc.formulaDefinitions, sheet.name, how);
    for (const part of ['cells', 'styles', 'tables', 'autoFilter']) doc[part] = sheet[part];
    if (sheet.extras) doc.extras = sheet.extras;
    else delete doc.extras;
  }
  const isSubtotal = (row, { left, right }) =>
    Array.from({ length: right - left + 1 }, (_, at) => cellRaw(row, left + at)).some(value => /^=SUBTOTAL\(/i.test(value.trim()));
  function takeSubtotals(range) {
    const rows = Array.from({ length: range.bottom - range.top + 1 }, (_, at) => range.top + at).filter(row => isSubtotal(row, range));
    const from = rows.length ? range.top : 0;
    for (const row of rows.toReversed()) changeRows('delete', row, 1);
    const bottom = range.bottom - rows.length;
    if (rows.length) {
      const groups = (extras().groups || []).filter(group => group.kind !== 'row' || group.to < from || group.from > bottom + 1);
      activeDoc().extras = { ...extras(), groups };
    }
    return { count: rows.length, range: { ...range, bottom } };
  }
  function subtotals() {
    if (!mayChange()) return;
    const range = help.blockAround();
    const rows = readBlock({ sheet: sheetNow(), range });
    if (rows.length < 3 || rows[0].length < 2) {
      setStatus('Click inside a list with headings in its first row, then add subtotals.');
      return;
    }
    if (extras().merges?.length || (activeDoc().tables || []).some(table => table.range.top <= range.bottom && table.range.bottom >= range.top)) {
      setStatus('Subtotals need ordinary cells. Turn the table back to cells, or split the merged cells first.');
      return;
    }
    const titles = rows[0].map((title, at) => [at, show(title) || `Column ${letter(range.left + at)}`]);
    const isNumeric = at =>
      rows.slice(1).some(line => typeof line[at] === 'number') && rows.slice(1).every(line => typeof line[at] === 'number' || line[at] === '');
    const group = help.picker(
      'A line at every change in',
      titles,
      Math.max(
        0,
        titles.findIndex(([at]) => !isNumeric(at))
      )
    );
    const by = help.picker('Work out the', WAYS, 'sum');
    const ticks = titles.map(([at, title]) => tick(title, isNumeric(at)));
    const sorted = tick('Put the list in order of that column first', true);
    const list = make(
      'div',
      { className: 'sheet-tick-list' },
      ticks.map(({ label }) => label)
    );
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Columns to work out');
    const has = rows.some((_, at) => isSubtotal(range.top + at, range));
    const box = frame().dialog({
      title: `Subtotals in ${help.nameRange(range)}`,
      content: [
        group.label,
        by.label,
        make('p', { text: 'For these columns:' }),
        list,
        sorted.label,
        ...(has
          ? [
              button('Take the subtotals away', () => {
                box.close();
                recordSheetHistory();
                const { count } = takeSubtotals(range);
                keep(`${many(count, 'line')} with subtotals taken away`);
              })
            ]
          : [])
      ],
      action: 'Add them',
      onAction: help.trying(() => {
        const keyAt = Number(group.input.value);
        const columns = ticks.flatMap(({ input }, at) => (input.checked && at !== keyAt ? [range.left + at] : []));
        if (!columns.length) return 'Tick at least one other column.';
        recordSheetHistory();
        const { range: place } = has ? takeSubtotals(range) : { range };
        if (sorted.input.checked) sortLines(place, range.left + keyAt);
        const keys = readBlock({
          sheet: sheetNow(),
          range: {
            ...place,
            top: place.top + 1,
            left: range.left + keyAt,
            right: range.left + keyAt
          }
        }).map(([value]) => (typeof value === 'number' ? value : show(value)));
        if (lists.groupsOf(keys).length > 500) {
          keep('There are more than 500 different values, so no subtotals were added.');
          return undefined;
        }
        const { lines, folds } = lists.subtotals(keys, {
          top: place.top + 1,
          by: by.input.value,
          nameOf: help.nameOf,
          columns,
          keyColumn: range.left + keyAt
        });
        for (const { before } of lines.toReversed()) changeRows('insert', before, 1);
        lines.forEach(({ before, cells }, at) => {
          for (const [col, value] of Object.entries(cells)) putCell(activeDoc().cells, { row: before + at, col: Number(col) }, value);
          for (let { left } = range; left <= range.right; left += 1) {
            const address = help.nameOf(before + at, left);
            activeDoc().styles[address] = {
              ...activeDoc().styles[address],
              bold: true
            };
          }
        });
        activeDoc().extras = {
          ...extras(),
          groups: [...(extras().groups || []), ...folds]
        };
        help.put({});
        setStatus(`${many(lines.length - 1, 'subtotal')} and a grand total. Fold the groups with − beside the rows.`);
        return undefined;
      })
    });
  }
  // Puts the lines of a list in order. Every line keeps its looks, and formulas in it keep pointing along the line.
  function sortLines({ top, left, bottom, right }, column) {
    const { cells, styles } = activeDoc();
    const lines = readBlock({
      sheet: sheetNow(),
      range: { top: top + 1, left: column, bottom, right: column }
    }).map(([value], at) => ({ value, row: top + 1 + at }));
    const blank = value => value === '' || value === null;
    const order = lines.toSorted((a, b) =>
      blank(a.value) || blank(b.value)
        ? Number(blank(a.value)) - Number(blank(b.value))
        : typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : typeof a.value === 'number'
            ? -1
            : typeof b.value === 'number'
              ? 1
              : String(a.value).localeCompare(String(b.value), undefined, {
                  numeric: true,
                  sensitivity: 'base'
                })
    );
    const taken = order.map(({ row }) =>
      Array.from({ length: right - left + 1 }, (_, at) => ({
        value: cells[row]?.[left + at] ?? '',
        style: styles[help.nameOf(row, left + at)],
        row
      }))
    );
    taken.forEach((line, index) =>
      line.forEach(({ value, style, row }, at) => {
        const to = top + 1 + index;
        const address = help.nameOf(to, left + at);
        putCell(cells, { row: to, col: left + at }, isFormula(value) ? moveRows(value, row, to) : value);
        if (style) styles[address] = style;
        else delete styles[address];
      })
    );
  }
  // Only what points to the line itself moves with it.
  const moveRows = (formula, from, to) =>
    window.BrightdeskSheetReferences.mapReferences(formula, ({ whole, start, end, sheet }) => {
      if (sheet || whole || start.row !== from || (end && end.row !== from)) return null;
      return {
        start: { ...start, row: to },
        end: end && { ...end, row: to }
      };
    });

  /* ---------- consolidate ---------- */
  function consolidate() {
    if (!mayChange()) return;
    const { row, col } = state.selectedCell;
    const by = help.picker('Work out the', WAYS, 'sum');
    const places = make('textarea', { rows: 4, value: '' });
    places.placeholder = 'January!A1:C6\nFebruary!A1:C6';
    const topLabels = tick('The first row holds names', true);
    const leftLabels = tick('The first column holds names', true);
    const box = frame().dialog({
      title: 'Consolidate',
      content: [
        make('p', {
          text: `Makes one table out of several, at ${help.nameOf(row, col)}. What has the same names is put together.`
        }),
        make('label', {}, ['Tables, one on each line', places]),
        ...(activeDoc().worksheets.length > 1
          ? [
              button('Use the same cells on every other sheet', () => {
                const cells = help.nameRange(help.blockAround());
                const last = places.value.trim().split('\n').at(-1).split('!').at(-1) || cells;
                places.value = activeDoc()
                  .worksheets.filter(sheet => sheet.id !== activeDoc().activeWorksheetId)
                  .map(({ name }) => `${/^[A-Za-z_]\w*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`}!${last}`)
                  .join('\n');
              })
            ]
          : []),
        topLabels.label,
        leftLabels.label,
        by.label
      ],
      action: 'Put together',
      onAction: help.trying(() => {
        const texts = places.value
          .split('\n')
          .map(text => text.trim())
          .filter(Boolean);
        if (!texts.length) return 'Write the cells of at least one table.';
        const table = lists.consolidate(
          texts.map(text => readBlock(placeOf(text))),
          by.input.value,
          {
            topLabels: topLabels.input.checked,
            leftLabels: leftLabels.input.checked
          }
        );
        if (!table.length || !table[0].length) return 'There is nothing in these cells.';
        recordSheetHistory();
        table.forEach((line, down) => line.forEach((value, across) => putCell(activeDoc().cells, { row: row + down, col: col + across }, show(value))));
        keep(`${many(texts.length, 'table')} put together`);
        chooseSheetsRange({
          top: row,
          left: col,
          bottom: row + table.length - 1,
          right: col + table[0].length - 1
        });
        return undefined;
      })
    });
    places.focus();
    return box;
  }

  /* ---------- watch window ---------- */
  let panel = null;
  const sheetsNow = () =>
    activeDoc().worksheets.map(sheet =>
      sheet.id === activeDoc().activeWorksheetId ? { ...sheet, cells: activeDoc().cells, extras: activeDoc().extras } : sheet
    );
  function drawWatches() {
    if (!panel) return;
    const body = panel.querySelector('tbody');
    const all = sheetsNow().flatMap(sheet => {
      const { watches = [] } = sheet.extras || {};
      if (!watches.length) return [];
      const calculator = engine.createCalculator(sheet.cells, {
        ...sheetFormulaContext(),
        worksheets: sheetsNow(),
        activeWorksheetId: sheet.id
      });
      return watches.map(address => ({
        sheet,
        address,
        ...sheetNavigation.parseCellAddress(address),
        calculator
      }));
    });
    body.replaceChildren(
      ...all.map(({ sheet, address, row, col, calculator }) => {
        const raw = String(sheet.cells[row]?.[col] ?? '');
        const go = button(`${sheet.name} ${address}`, () => {
          if (sheet.id !== activeDoc().activeWorksheetId) {
            workbookModel.activateWorksheet(activeDoc(), sheet.id);
            renderSheet();
          }
          resetSheetSelection(row, col);
          renderSheet();
          chooseSheetsRange({ top: row, left: col, bottom: row, right: col });
          bringSheetLines([row]);
          sheetWrap.querySelector(`input[data-row="${row}"][data-col="${col}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
        const remove = button('×', () => changeWatches(sheet.id, list => list.filter(item => item !== address)), `Remove: ${sheet.name} ${address}`);
        const value = show(
          engine.calculateCell(sheet.cells, row, col, new Set(), {
            calculator
          })
        );
        return make('tr', {}, [make('td', {}, [go]), make('td', { text: value }), make('td', { text: isFormula(raw) ? raw : '' }), make('td', {}, [remove])]);
      })
    );
    panel.querySelector('.bd-note').hidden = all.length > 0;
  }
  function changeWatches(id, change) {
    const doc = activeDoc();
    if (id === doc.activeWorksheetId) help.put({ watches: change(extras().watches || []) });
    else {
      const sheet = doc.worksheets.find(item => item.id === id);
      const next = window.BrightdeskSheetExtras.clean({
        ...sheet.extras,
        watches: change(sheet.extras?.watches || [])
      });
      if (next) sheet.extras = next;
      else delete sheet.extras;
      persist();
    }
    drawWatches();
  }
  function addWatch() {
    const cells = cellsIn(help.plain(help.chosen())).slice(0, 50).map(nameOf);
    changeWatches(activeDoc().activeWorksheetId, list => [...list, ...cells]);
  }
  function toggleWatches() {
    if (panel) {
      panel.remove();
      panel = null;
      renderToolbar();
      return;
    }
    const close = button('', toggleWatches, 'Close the watch window');
    close.append(frame().icon('close', 14));
    const head = make(
      'tr',
      {},
      ['Cell', 'Answer', 'Formula', ''].map(text => make('th', { text }))
    );
    panel = make('aside', { className: 'sheet-watch' }, [
      make('header', {}, [make('h2', { text: 'Watch window' }), button('Watch the chosen cells', help.trying(addWatch)), close]),
      note('Cells you watch stay in sight here, also when you work on another part of the workbook.'),
      make('div', { className: 'sheet-watch-list' }, [make('table', {}, [make('thead', {}, [head]), make('tbody')])])
    ]);
    panel.setAttribute('aria-label', 'Watch window');
    document.body.append(panel);
    drawWatches();
    renderToolbar();
  }

  /* ---------- step by step ---------- */
  function stepThrough() {
    const { row, col } = state.selectedCell;
    if (!isFormula(cellRaw(row, col))) {
      setStatus('Click a cell with a formula first.');
      return;
    }
    const open = (sheetId, at) => {
      const sheet = sheetsNow().find(item => item.id === sheetId) || sheetsNow().find(item => item.id === activeDoc().activeWorksheetId);
      return {
        sheet,
        ...at,
        done: 0,
        ...engine.explain(sheet.cells, at.row, at.col, {
          ...sheetFormulaContext(),
          worksheets: sheetsNow(),
          activeWorksheetId: sheet.id
        })
      };
    };
    const stack = [open(activeDoc().activeWorksheetId, { row, col })];
    const place = make('p');
    const text = make('output', { className: 'sheet-step' });
    const words = make('p', { className: 'bd-note' });
    const next = button('Next step', () => {
      stack.at(-1).done += 1;
      draw();
    });
    const inside = button('Look inside', () => {
      const { cell } = stack.at(-1).steps[stack.at(-1).done];
      stack.push(open(cell.sheet, { row: cell.row, col: cell.col }));
      draw();
    });
    const back = button('Go back', () => {
      stack.pop();
      draw();
    });
    const again = button('Start again', () => {
      stack.at(-1).done = 0;
      draw();
    });
    function draw() {
      const { sheet, row: line, col: column, steps, done, answer } = stack.at(-1);
      const step = steps[done];
      place.textContent = `${stack.length > 1 ? `${sheet.name} ` : ''}${help.nameOf(line, column)}`;
      if (step)
        text.replaceChildren(`=${step.text.slice(0, step.from)}`, make('mark', { text: step.text.slice(step.from, step.to) }), step.text.slice(step.to));
      else text.replaceChildren(answer);
      const part = step && step.text.slice(step.from, step.to);
      words.textContent = step ? `Next, ${part.length > 60 ? 'the marked part' : part} becomes ${step.value}.` : 'This is the answer.';
      next.disabled = !step;
      inside.disabled = !step?.cell || stack.length > 20;
      back.hidden = stack.length < 2;
      again.disabled = done === 0;
    }
    wide(
      frame().dialog({
        title: 'Step by step',
        content: [place, text, words, make('div', { className: 'sheet-button-row' }, [next, inside, back, again])]
      })
    );
    draw();
    next.focus();
  }

  /* ---------- buttons ---------- */
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const small = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'small', action, ...more });
  const buttons = {
    filter(group) {
      large(group, 'filterMore', 'Advanced', advancedFilter, {
        hint: 'Filter a list with conditions you write in cells'
      });
    },
    whatIf(toolbar) {
      const group = frame().group(toolbar, 'Forecast');
      large(
        group,
        'whatIf',
        'What if',
        place =>
          frame().menu(place, 'What if', [
            { caption: 'Scenarios…', pick: manageScenarios },
            { caption: 'Goal Seek…', pick: () => SHEET_DATA.goalSeek() },
            { caption: 'Data table…', pick: dataTable },
            { caption: 'Solver…', pick: openSolver }
          ]),
        { menu: true, hint: 'See what other numbers would do' }
      );
      large(group, 'forecast', 'Forecast sheet', forecastSheet, {
        hint: 'Carry a row of numbers on into the future'
      });
    },
    outline(group) {
      const place = frame().stack(group);
      small(place, 'sum', 'Subtotals', subtotals, {
        hint: 'A line with a total under every group of a list'
      });
      small(place, 'consolidate', 'Consolidate', consolidate, {
        hint: 'Make one table out of several'
      });
      small(
        place,
        'eye',
        'Hide rows',
        button =>
          frame().menu(button, 'Hide rows', [
            { caption: 'Hide the chosen rows', pick: hideRows },
            { caption: 'Show hidden rows here', pick: unhideRows },
            { caption: 'Show all rows', pick: showAllRows }
          ]),
        { menu: true }
      );
    },
    check(group) {
      const place = frame().stack(group);
      small(place, 'stepThrough', 'Step by step', stepThrough, {
        hint: 'Work this formula out one part at a time'
      });
      small(place, 'eye', 'Watch window', toggleWatches, {
        pressed: Boolean(panel),
        hint: 'Keep an eye on cells far away'
      });
      SHEET_CARE.buttons.check(place);
    }
  };

  return Object.freeze({
    parts: Object.freeze({ makeSheet, readBlock, placeOf }),
    buttons,
    advancedFilter,
    consolidate,
    dataTable,
    drawWatches,
    forecastSheet,
    hideRows,
    manageScenarios,
    openSolver,
    showAllRows,
    stepThrough,
    subtotals,
    toggleWatches,
    unhideRows,
    hasHiddenRows: () => Boolean(extras().hiddenRows?.length)
  });
})();
