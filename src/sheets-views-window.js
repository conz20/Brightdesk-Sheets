// Tick boxes in cells, recommended charts, the page break preview and the split window.
/* global bringEverySheetLine, SHEET_TOOLS, state, activeDoc, cellNumeric, cellRaw, chooseSheetsRange, fitSheetsColumns, letter, preparePrintedSheet, recordSheetHistory, persist, renderSheet, renderToolbar, setStatus, sheetNavigation, sheetWrap, withSheetCalculator */
/* exported SHEET_VIEWS */

const SHEET_VIEWS = (() => {
  const charts = window.BrightdeskSheetCharts;
  const model = window.BrightdeskSheetExtras;
  const ideas = window.BrightdeskSheetChartIdeas;
  const help = SHEET_TOOLS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const extras = () => activeDoc().extras || {};
  const cellAt = (row, col) => sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`);
  const mayChange = () => {
    if (!SHEET_TOOLS.isLocked()) return true;
    setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
    return false;
  };

  /* ---------- tick boxes ---------- */
  const isTicked = (row, col) => cellNumeric(row, col) === true || /^true$/i.test(cellRaw(row, col));
  const boxAt = (row, col) => (extras().checks || []).some(range => model.holds(range, row, col));
  function toggleBoxes() {
    if (!mayChange()) return;
    const range = help.plain(help.chosen());
    range.bottom = Math.min(range.bottom, Math.max(range.top, activeDoc().cells.length - 1));
    const now = extras().checks || [];
    if (boxAt(range.top, range.left)) {
      // The same cells keep TRUE or FALSE in words.
      help.save({ checks: now.filter(other => !model.touches(other, range)) }, 'The tick boxes are gone. The cells keep TRUE or FALSE.');
      return;
    }
    const filled = [];
    for (let { top: row } = range; row <= range.bottom; row += 1)
      for (let { left: col } = range; col <= range.right; col += 1)
        if (cellRaw(row, col) !== '' && typeof cellNumeric(row, col) !== 'boolean' && !/^(?:true|false)$/i.test(cellRaw(row, col)))
          filled.push(help.nameOf(row, col));
    if (filled.length) {
      setStatus(`There is something else in ${filled[0]}. Tick boxes go in empty cells, or in cells with TRUE or FALSE.`);
      return;
    }
    recordSheetHistory();
    for (let { top: row } = range; row <= range.bottom; row += 1)
      for (let { left: col } = range; col <= range.right; col += 1) {
        sheetNavigation.ensureCellExists(activeDoc().cells, row, col);
        if (cellRaw(row, col) === '') activeDoc().cells[row][col] = 'FALSE';
      }
    help.put({ checks: [...now, range] });
    setStatus('Click a box, or press Space, to tick it. Formulas read TRUE or FALSE.');
  }
  // All chosen boxes become what the first one was not.
  function tickChosen() {
    const { row, col } = state.selectedCell;
    if (!boxAt(row, col)) return false;
    if (!mayChange()) return true;
    const range = help.chosen();
    const isInside = row >= range.top && row <= range.bottom && col >= range.left && col <= range.right;
    const next = isTicked(row, col) ? 'FALSE' : 'TRUE';
    setBoxes(isInside ? range : { top: row, left: col, bottom: row, right: col }, next);
    return true;
  }
  function setBoxes({ top, left, bottom, right }, next) {
    recordSheetHistory();
    let count = 0;
    for (const range of extras().checks)
      for (let row = Math.max(top, range.top); row <= Math.min(bottom, range.bottom); row += 1)
        for (let col = Math.max(left, range.left); col <= Math.min(right, range.right); col += 1) {
          if (cellRaw(row, col).trimStart().startsWith('=')) continue;
          sheetNavigation.ensureCellExists(activeDoc().cells, row, col);
          activeDoc().cells[row][col] = next;
          count += 1;
        }
    persist();
    renderSheet();
    renderToolbar();
    if (!count) setStatus('This box follows a formula, so it cannot be ticked by hand.');
  }
  function placeBoxes() {
    for (const { top, left, bottom, right } of extras().checks || []) {
      for (let row = top; row <= bottom; row += 1) {
        for (let col = left; col <= right; col += 1) {
          const input = cellAt(row, col);
          if (!input) continue;
          const cell = input.parentElement;
          let box = cell.querySelector('.sheet-check');
          if (!box) {
            box = make('button', {
              type: 'button',
              className: 'sheet-check',
              tabIndex: -1
            });
            box.setAttribute('role', 'checkbox');
            box.setAttribute('aria-label', help.nameOf(row, col));
            box.append(frame().icon('check', 13));
            box.addEventListener('click', event => {
              event.stopPropagation();
              if (!mayChange()) return;
              setBoxes({ top: row, left: col, bottom: row, right: col }, isTicked(row, col) ? 'FALSE' : 'TRUE');
              chooseSheetsRange({
                top: row,
                left: col,
                bottom: row,
                right: col
              });
              cellAt(row, col)?.focus({ preventScroll: true });
            });
            cell.append(box);
            cell.classList.add('has-check');
          }
          box.setAttribute('aria-checked', String(isTicked(row, col)));
        }
      }
    }
  }

  /* ---------- recommended charts ---------- */
  function recommended() {
    const range = help.blockAround();
    const data = withSheetCalculator(() => charts.readData(range, SHEET_TOOLS.valueAt));
    const found = ideas.chartIdeas(data);
    if (!found.length) {
      setStatus('Choose cells with numbers first, then look for a chart.');
      return;
    }
    const names = new Map(charts.TYPES);
    const buttons = found.map((idea, index) => {
      const picture = make('span', { className: 'sheet-idea-picture' });
      const markup = charts.draw({ ...idea, title: '' }, data, {
        width: 360,
        height: 220
      });
      picture.append(document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true));
      const button = make('button', { type: 'button' }, [picture, make('b', { text: names.get(idea.type) }), make('small', { text: idea.why })]);
      button.setAttribute('aria-pressed', String(index === 0));
      button.addEventListener('click', () => {
        for (const one of buttons) one.setAttribute('aria-pressed', String(one === button));
      });
      button.addEventListener('dblclick', () => {
        box.close();
        SHEET_TOOLS.addChart(idea.type, idea);
      });
      return button;
    });
    const box = frame().dialog({
      title: 'Recommended charts',
      content: [
        make('p', {
          text: `For ${help.nameRange(range)}, the best one first.`
        }),
        make('div', { className: 'sheet-ideas' }, buttons)
      ],
      action: 'Put it on the sheet',
      onAction: help.trying(() => {
        const idea = found[buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true')];
        SHEET_TOOLS.addChart(idea.type, idea);
      })
    });
    box.classList.add('sheet-wide-dialog');
  }

  /* ---------- page break preview ---------- */
  const rules = window.BrightdeskPrintSettings;
  let isPaged = false;
  const paperNow = () => ({
    paper: 'A4',
    landscape: false,
    margins: 'normal',
    scaling: 'none',
    ...extras().paper
  });
  // How the sheet lands on paper: the same table as for printing, in a place nobody sees.
  function measurePaper() {
    const { paper, landscape, margins, scaling } = paperNow();
    const [, narrow, long] = rules.PAPERS[paper];
    const [, upright, sideways] = rules.MARGINS[margins];
    const [width, height] = (landscape ? [long, narrow] : [narrow, long]).map(size => (size / 25.4) * 96);
    const before = sheetsPrintScaling;
    sheetsPrintScaling = scaling === 'none' ? null : { id: scaling, choices: paperNow() };
    try {
      preparePrintedSheet();
    } finally {
      sheetsPrintScaling = before;
    }
    const page = document.getElementById('sheets-print');
    page.hidden = false;
    page.classList.add('is-measured');
    page.style.width = scaling === 'none' ? `${width - sideways * 192}px` : 'max-content';
    const blocks = [...page.querySelectorAll('table')].map(table => ({
      titles: table.tHead?.rows.length || 0,
      columns: table.dataset.columns.split('-').map(Number),
      rows: [...table.rows].map(row => ({
        row: Number(row.dataset.row),
        height: row.getBoundingClientRect().height
      }))
    }));
    page.remove();
    return { blocks, room: height - upright * 192 };
  }
  function placePages() {
    sheetWrap.querySelector('.sheet-pages')?.remove();
    for (const cell of sheetWrap.querySelectorAll('.on-page')) cell.classList.remove('on-page');
    sheetWrap.classList.toggle('is-paged', isPaged);
    if (!isPaged) return;
    bringEverySheetLine();
    fitSheetsColumns();
    const { rows: own = [], columns = [] } = extras().breaks || {};
    const { blocks, room } = measurePaper();
    const layer = make('div', { className: 'sheet-pages' });
    const table = sheetWrap.querySelector('.sheet');
    const lineAt = row => table.querySelector(`tbody tr[data-row="${row}"]`);
    const headings = table.querySelectorAll('thead th');
    let before = 0;
    for (const {
      columns: [from, to],
      rows,
      titles
    } of blocks) {
      if (!rows.length) continue;
      const pages = ideas.pagesOf(
        rows.map(({ height }) => height),
        room,
        rows.flatMap(({ row }, at) => (own.includes(row) ? [at] : [])),
        titles
      );
      const left = headings[from + 1]?.offsetLeft ?? 0;
      const last = headings[to + 1];
      const width = (last ? last.offsetLeft + last.offsetWidth : left) - left;
      for (let page = 0; page <= pages.at(-1); page += 1) {
        const mine = rows
          .filter((_, at) => pages[at] === page)
          .map(({ row }) => lineAt(row))
          .filter(Boolean);
        if (!mine.length) continue;
        for (const line of mine)
          for (let col = from; col <= to; col += 1) line.querySelector(`input[data-col="${col}"]`)?.parentElement.classList.add('on-page');
        const top = mine[0].offsetTop;
        const height = mine.at(-1).offsetTop + mine.at(-1).offsetHeight - top;
        const sheet = make('div', { className: 'sheet-page' }, [make('span', { text: `Page ${before + page + 1}` })]);
        Object.assign(sheet.style, {
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: `${height}px`
        });
        layer.append(sheet);
        if (page < pages.at(-1))
          layer.append(breakLine('row', Number(mine.at(-1).dataset.row) + 1, { left, width, at: top + height }, own.includes(firstAfter(rows, pages, page))));
      }
      before += pages.at(-1) + 1;
    }
    for (const col of columns) {
      const heading = headings[col + 1];
      if (heading) layer.append(breakLine('column', col, { at: heading.offsetLeft }, true));
    }
    sheetWrap.append(layer);
    pageCount = before;
  }
  let pageCount = 0;
  const firstAfter = (rows, pages, page) => rows[pages.indexOf(page + 1)]?.row;
  // A line that can be dragged, or moved with the arrow keys.
  const say = text => window.BrightdeskWindowWords.say(text);
  function breakLine(kind, line, { left = 0, width, at }, isOwn) {
    const bar = make('button', {
      type: 'button',
      className: `sheet-break is-${kind}${isOwn ? ' is-own' : ''}`
    });
    bar.setAttribute(
      'aria-label',
      kind === 'row'
        ? `${say(`Page break above row ${line + 1}`)}. ${say(isOwn ? 'Arrow keys move it, Delete removes it.' : 'Arrow keys move it.')}`
        : `${say(`Page break left of column ${letter(line)}`)}. ${say('Delete removes it.')}`
    );
    const table = sheetWrap.querySelector('.sheet');
    Object.assign(
      bar.style,
      kind === 'row' ? { left: `${left}px`, width: `${width}px`, top: `${at - 5}px` } : { left: `${at - 5}px`, top: '0', height: `${table.offsetHeight}px` }
    );
    const part = kind === 'row' ? 'rows' : 'columns';
    const move = to => {
      const list = (extras().breaks?.[part] || []).filter(item => item !== line);
      setBreaks({ [part]: to === null ? list : [...list, to] }, to === null ? 'Page break taken away' : 'Page break moved');
    };
    bar.addEventListener('keydown', event => {
      const way = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
      if (way && line + way > 0) move(line + way);
      else if (event.key === 'Delete' && isOwn) move(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    bar.addEventListener('pointerdown', event => {
      event.preventDefault();
      bar.setPointerCapture(event.pointerId);
      const box = table.getBoundingClientRect();
      const zoom = box.height / table.offsetHeight || 1;
      let to = line;
      const follow = moved => {
        const place = kind === 'row' ? (moved.clientY - box.top) / zoom : (moved.clientX - box.left) / zoom;
        const lines =
          kind === 'row'
            ? [...table.querySelectorAll('tbody tr')].map(row => [Number(row.dataset.row), row.offsetTop])
            : [...table.querySelectorAll('thead th')].slice(1).map((th, col) => [col, th.offsetLeft]);
        const [near, spot] = lines.reduce((a, b) => (Math.abs(b[1] - place) < Math.abs(a[1] - place) ? b : a));
        to = near;
        bar.style[kind === 'row' ? 'top' : 'left'] = `${spot - 5}px`;
      };
      const end = () => {
        bar.removeEventListener('pointermove', follow);
        if (to !== line) move(to > 0 ? to : null);
      };
      bar.addEventListener('pointermove', follow);
      bar.addEventListener('pointerup', end, { once: true });
    });
    return bar;
  }
  const setBreaks = (changes, words) => mayChange() && help.save({ breaks: { rows: [], columns: [], ...extras().breaks, ...changes } }, words);
  function togglePages() {
    isPaged = !isPaged;
    renderSheet();
    renderToolbar();
    if (isPaged)
      setStatus(
        pageCount
          ? `${pageCount} page${pageCount === 1 ? '' : 's'} on paper. Drag a blue line to end a page sooner.`
          : 'There is nothing to print on this sheet yet.'
      );
  }
  function breakMenu(button) {
    const { row, col } = state.selectedCell;
    const { rows = [], columns = [] } = extras().breaks || {};
    const choices = [
      [row, rows, 'rows', `above row ${row + 1}`],
      [col, columns, 'columns', `left of column ${letter(col)}`]
    ];
    frame().menu(button, 'Page breaks', [
      ...choices
        .filter(([line]) => line > 0)
        .map(([line, list, part, where]) => ({
          caption: `${list.includes(line) ? 'Take away the break' : 'Begin a new page'} ${where}`,
          pick: () =>
            setBreaks(
              {
                [part]: list.includes(line) ? list.filter(item => item !== line) : [...list, line]
              },
              list.includes(line) ? 'Page break taken away' : `A new page begins ${where}`
            )
        })),
      {
        caption: 'Take all breaks away',
        pick: () => mayChange() && help.save({ breaks: undefined }, 'Pages end by themselves again')
      }
    ]);
  }
  function paperMenu(button) {
    const now = paperNow();
    const set = changes => help.save({ paper: { ...paperNow(), ...changes } }, 'The paper of this sheet is changed');
    frame().menu(button, 'Paper', [
      {
        caption: 'Upright',
        current: !now.landscape,
        pick: () => set({ landscape: false })
      },
      {
        caption: 'Sideways',
        current: now.landscape,
        pick: () => set({ landscape: true })
      },
      ...Object.entries(rules.PAPERS).map(([id, [caption]]) => ({
        caption,
        current: now.paper === id,
        pick: () => set({ paper: id })
      })),
      ...Object.entries(rules.MARGINS).map(([id, [caption]]) => ({
        caption,
        current: now.margins === id,
        pick: () => set({ margins: id })
      })),
      {
        caption: 'Fit all columns on one page',
        current: now.scaling === 'columns',
        pick: () => set({ scaling: now.scaling === 'columns' ? 'none' : 'columns' })
      },
      {
        caption: 'Print row and column headings',
        current: now.headings === true,
        pick: () => set({ headings: !now.headings })
      }
    ]);
  }
  /* ---------- words on every page, and titles that come back ---------- */
  function wordsOnPages() {
    const marks = extras().marks || { header: ['', '', ''], footer: ['', '', ''] };
    const boxes = {};
    let last = null;
    const side = (name, caption) => {
      boxes[name] = ['Left', 'Middle', 'Right'].map((place, at) => {
        const box = help.field(place, marks[name][at], { maxLength: 255 });
        box.input.addEventListener('focus', () => (last = box.input));
        return box;
      });
      return make('fieldset', { className: 'sheet-marks' }, [make('legend', { text: caption }), ...boxes[name].map(box => box.label)]);
    };
    const parts = [side('header', 'Above every page'), side('footer', 'Below every page')];
    last = boxes.footer[1].input;
    const fill = window.BrightdeskSheetPaper.FILLED.map(([piece, , caption]) => {
      const button = make('button', { type: 'button', text: caption });
      // The box keeps its place while a button is pressed.
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => {
        last.setRangeText(piece, last.selectionStart ?? last.value.length, last.selectionEnd ?? last.value.length, 'end');
        last.focus();
      });
      return button;
    });
    frame().dialog({
      title: 'Header and footer',
      content: [
        ...parts,
        make('p', { text: 'Click in a box, then choose what to fill in:' }),
        make('div', { className: 'sheet-mark-pieces' }, fill),
        ...(paperNow().margins === 'none'
          ? [make('p', { text: 'This sheet is printed without margins, so there is no room for these words. Choose other margins under Paper.' })]
          : [])
      ],
      action: 'Save',
      onAction: help.trying(() => {
        const read = name => boxes[name].map(({ input }) => input.value.trim());
        return help.save({ marks: { header: read('header'), footer: read('footer') } }, 'Header and footer saved. You can see them on the Print page.');
      })
    });
  }
  function titleMenu(button) {
    const { rows, columns } = extras().titles || { rows: 0, columns: 0 };
    const { row, col } = state.selectedCell;
    const set = (changes, words) => mayChange() && help.save({ titles: { rows, columns, ...changes } }, words);
    const lines = count => (count === 1 ? 'row 1' : `rows 1 to ${count}`);
    const sides = count => (count === 1 ? 'column A' : `columns A to ${letter(count - 1)}`);
    const choices = [...new Set([1, row + 1])].filter(count => count <= 100);
    const ways = [...new Set([1, col + 1])].filter(count => count <= 100);
    frame().menu(button, 'Titles on every page', [
      ...choices.map(count => ({
        caption: `Repeat ${lines(count)}`,
        current: rows === count,
        pick: () => set({ rows: count }, `Every page begins with ${lines(count)}`)
      })),
      ...ways.map(count => ({
        caption: `Repeat ${sides(count)}`,
        current: columns === count,
        pick: () => set({ columns: count }, `Every page begins with ${sides(count)}`)
      })),
      { caption: 'Repeat nothing', current: !rows && !columns, pick: () => set({ rows: 0, columns: 0 }, 'Titles are printed once') }
    ]);
  }

  // The cells that belong on paper. Without a print area, everything on the sheet is printed.
  function areaMenu(button) {
    const { area } = extras();
    const chosen = currentSheetRange();
    const isSame = Boolean(area) && ['top', 'left', 'bottom', 'right'].every(side => area[side] === chosen[side]);
    const set = value => mayChange() && help.save({ area: value }, 'The paper of this sheet is changed');
    frame().menu(button, 'Print area', [
      { caption: 'Print only the chosen cells', current: isSame, pick: () => set({ top: chosen.top, left: chosen.left, bottom: chosen.bottom, right: chosen.right }) },
      { caption: 'Print the whole sheet', current: !area, pick: () => set(undefined) }
    ]);
  }

  // The Print page and this sheet use the same paper.
  function keepPaper({ paper, landscape, margins, scaling }) {
    const now = paperNow();
    if (now.paper === paper && now.landscape === landscape && now.margins === margins && now.scaling === scaling) return;
    activeDoc().extras = model.clean({
      ...extras(),
      paper: { ...now, paper, landscape, margins, scaling }
    });
    persist();
    if (isPaged) renderSheet();
  }

  /* ---------- split window ---------- */
  // The sheet you work in is the real one. The other part is a picture of it with its own place, and changes over when you click in it.
  let split = null;
  function setSplit(way) {
    if (split) {
      split.copy.remove();
      split.bar.remove();
      sheetWrap.parentElement.classList.remove('is-split');
      split.pane.replaceWith(sheetWrap);
      split = null;
    }
    if (way) {
      const pane = make('div', { className: `sheet-split is-${way}` });
      const copy = make('div', { className: 'sheet-wrap sheet-copy' });
      copy.setAttribute('aria-hidden', 'true');
      const bar = make('div', { className: 'sheet-split-bar', tabIndex: 0 });
      bar.setAttribute('role', 'separator');
      bar.setAttribute('aria-label', say('Size of the two parts. Arrow keys move it.'));
      const place = [sheetWrap.scrollTop, sheetWrap.scrollLeft];
      sheetWrap.replaceWith(pane);
      pane.append(sheetWrap, bar, copy);
      split = { pane, copy, bar, way, part: 0.5, isFirst: true };
      [sheetWrap.scrollTop, sheetWrap.scrollLeft] = place;
      listenToSplit();
      arrange();
      drawCopy();
      [copy.scrollTop, copy.scrollLeft] = place;
    }
    renderToolbar();
    setStatus(way ? 'Two parts of one sheet. Click in either part to work there.' : 'The window is whole again');
  }
  function arrange() {
    const { copy, bar, part, isFirst, way } = split;
    const sizes = [`${part * 100}%`, `${(1 - part) * 100}%`];
    sheetWrap.style.order = isFirst ? 0 : 2;
    copy.style.order = isFirst ? 2 : 0;
    bar.style.order = 1;
    sheetWrap.style.flex = `1 1 ${sizes[isFirst ? 0 : 1]}`;
    copy.style.flex = `1 1 ${sizes[isFirst ? 1 : 0]}`;
    bar.setAttribute('aria-orientation', way === 'rows' ? 'horizontal' : 'vertical');
    bar.setAttribute('aria-valuenow', String(Math.round(part * 100)));
  }
  function drawCopy() {
    if (!split) return;
    bringEverySheetLine();
    const { copy } = split;
    const place = [copy.scrollTop, copy.scrollLeft];
    const real = [...sheetWrap.querySelectorAll('input')].map(({ value }) => value);
    copy.replaceChildren(...[...sheetWrap.childNodes].map(node => node.cloneNode(true)));
    copy.className = `${sheetWrap.className} sheet-copy`;
    copy.style.zoom = sheetWrap.style.zoom;
    copy.querySelectorAll('input').forEach((input, at) => {
      input.value = real[at];
      input.removeAttribute('id');
      input.tabIndex = -1;
    });
    copy.querySelectorAll('button, [tabindex]').forEach(item => (item.tabIndex = -1));
    [copy.scrollTop, copy.scrollLeft] = place;
  }
  function listenToSplit() {
    const { pane, copy, bar, way } = split;
    copy.addEventListener('mousedown', event => {
      const cell = event.target.closest('td')?.querySelector('input.grid-cell');
      event.preventDefault();
      if (!cell) return;
      const { row, col } = cell.dataset;
      // The two change over: the real sheet goes where the click was.
      const [here, there] = [
        [sheetWrap.scrollTop, sheetWrap.scrollLeft],
        [copy.scrollTop, copy.scrollLeft]
      ];
      document.activeElement?.blur();
      split.isFirst = !split.isFirst;
      arrange();
      [sheetWrap.scrollTop, sheetWrap.scrollLeft] = there;
      [copy.scrollTop, copy.scrollLeft] = here;
      chooseSheetsRange({
        top: Number(row),
        left: Number(col),
        bottom: Number(row),
        right: Number(col)
      });
      cellAt(row, col)?.focus({ preventScroll: true });
      [sheetWrap.scrollTop, sheetWrap.scrollLeft] = there;
    });
    const resize = part => {
      split.part = Math.min(0.85, Math.max(0.15, part));
      arrange();
    };
    bar.addEventListener('pointerdown', event => {
      event.preventDefault();
      bar.setPointerCapture(event.pointerId);
      const box = pane.getBoundingClientRect();
      const follow = moved => resize(way === 'rows' ? (moved.clientY - box.top) / box.height : (moved.clientX - box.left) / box.width);
      bar.addEventListener('pointermove', follow);
      bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', follow), { once: true });
    });
    bar.addEventListener('dblclick', () => setSplit(null));
    bar.addEventListener('keydown', event => {
      const step = {
        ArrowUp: -0.05,
        ArrowLeft: -0.05,
        ArrowDown: 0.05,
        ArrowRight: 0.05
      }[event.key];
      if (!step) return;
      event.preventDefault();
      resize(split.part + step);
    });
  }

  /* ---------- drawing ---------- */
  // The pages and the picture of the sheet are made from the drawn cells.
  const needsEveryRow = () => Boolean(split) || isPaged;
  function placeAll() {
    placeBoxes();
    placePages();
    drawCopy();
  }
  function refresh() {
    placeBoxes();
    if (isPaged) placePages();
    drawCopy();
  }

  /* ---------- buttons ---------- */
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const small = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'small', action, ...more });
  const buttons = {
    charts(group) {
      large(group, 'chartIdeas', 'Recommended', recommended, {
        hint: 'See which charts suit these cells'
      });
    },
    cells(group) {
      large(group, 'checkBox', 'Tick box', toggleBoxes, {
        pressed: boxAt(state.selectedCell.row, state.selectedCell.col),
        hint: 'A box to tick in each chosen cell'
      });
    },
    view(toolbar) {
      const pages = frame().group(toolbar, 'Pages');
      large(pages, 'pagesView', 'Page breaks', togglePages, {
        pressed: isPaged,
        hint: 'See where each page ends on paper'
      });
      const place = frame().stack(pages);
      small(place, 'pageBreak', 'Breaks', breakMenu, { menu: true });
      small(place, 'paper', 'Paper', paperMenu, { menu: true });
      const words = frame().stack(pages);
      small(words, 'pageWords', 'Header and footer', wordsOnPages, { hint: 'Words, dates and page numbers on every printed page' });
      small(words, 'titleRows', 'Title rows', titleMenu, { menu: true, hint: 'Rows or columns that come back on every printed page' });
      small(words, 'paper', 'Print area', areaMenu, { menu: true, pressed: Boolean(extras().area), hint: 'Only the chosen cells' });
    },
    split(group) {
      large(
        group,
        'split',
        'Split',
        button =>
          frame().menu(button, 'Split', [
            {
              caption: 'One above the other',
              current: split?.way === 'rows',
              pick: () => setSplit('rows')
            },
            {
              caption: 'Side by side',
              current: split?.way === 'columns',
              pick: () => setSplit('columns')
            },
            {
              caption: 'Not split',
              current: !split,
              pick: () => setSplit(null)
            }
          ]),
        {
          menu: true,
          pressed: Boolean(split),
          hint: 'See two parts of this sheet at once'
        }
      );
    }
  };

  return Object.freeze({
    buttons,
    placeAll,
    needsEveryRow,
    placeBoxes,
    refresh,
    tickChosen,
    toggleBoxes,
    recommended,
    togglePages,
    setSplit,
    paperNow,
    keepPaper
  });
})();
