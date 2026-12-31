// Charts, frozen lines, merged cells, colour rules, drop-down lists, comments, protection, PivotTables and Flash Fill in the window.
/* global SHEET_VIEWS, SHEET_CARE, SHEET_DRAW, SHEET_STUDY, SHEET_OBJECTS, SHEET_DATA, $, state, sheetWrap, activeDoc, cellRaw, cellNumeric, setCell, persist, renderSheet, renderToolbar, recordSheetHistory, setStatus, currentSheetRange, sheetNavigation, workbookModel, resetSheetSelection, withSheetCalculator, sheetFormulaContext, startSheetsFormula, chooseSheetsRange, cellFormatting, applySelectedCellStyle */
/* exported SheetLockedError, SHEET_TOOLS */

class SheetLockedError extends Error {
  constructor() {
    super('This sheet is protected. Turn protection off on the Review tab to change it.');
    this.name = 'SheetLockedError';
  }
}

const SHEET_TOOLS = (() => {
  const model = window.BrightdeskSheetExtras;
  const charts = window.BrightdeskSheetCharts;
  const iconSets = window.BrightdeskSheetIconSets;
  const frame = () => window.BrightdeskFrame;
  const extras = () => activeDoc().extras || {};
  const isLocked = () => extras().locked === true;
  const nameOf = (row, col) => sheetNavigation.formatCellAddress(row, col);
  const nameRange = range =>
    range.top === range.bottom && range.left === range.right
      ? nameOf(range.top, range.left)
      : `${nameOf(range.top, range.left)}:${nameOf(range.bottom, range.right)}`;
  const plain = ({ top, left, bottom, right }) => ({
    top,
    left,
    bottom,
    right
  });
  let chosenChart = null;

  function save(changes, words) {
    recordSheetHistory();
    put(changes);
    if (words) setStatus(words);
  }
  function put(changes) {
    const next = model.clean({ ...extras(), ...changes });
    if (next) activeDoc().extras = next;
    else delete activeDoc().extras;
    persist();
    renderSheet();
    renderToolbar();
  }
  // Numbers stay numbers, also when they were typed as $1,200 or 45%.
  function valueAt(row, col) {
    const value = cellNumeric(row, col);
    return typeof value === 'string' && /[$£€%,]/.test(value) ? (window.BrightdeskFormula.textToNumber(value) ?? value) : value;
  }
  function readRange(text) {
    const parts = String(text).replace(/\$/g, '').trim().toUpperCase().split(':');
    if (parts.length > 2) throw new Error('Write the cells like A1:B6.');
    const [start, end] = [parts[0], parts[1] || parts[0]].map(part => sheetNavigation.parseCellAddress(part));
    return {
      top: Math.min(start.row, end.row),
      left: Math.min(start.col, end.col),
      bottom: Math.max(start.row, end.row),
      right: Math.max(start.col, end.col)
    };
  }
  // When one cell is chosen, the block of filled cells around it is used.
  function blockAround() {
    const range = plain(currentSheetRange());
    if (range.top !== range.bottom || range.left !== range.right) return range;
    const filled = (row, col) => cellRaw(row, col) !== '';
    const any = (top, left, bottom, right) => {
      for (let row = top; row <= bottom; row += 1) for (let col = left; col <= right; col += 1) if (filled(row, col)) return true;
      return false;
    };
    for (let grew = true; grew;) {
      grew = false;
      const { top, left, bottom, right } = range;
      const near = [Math.max(0, left - 1), right + 1];
      if (top > 0 && any(top - 1, near[0], top - 1, near[1])) grew = Boolean((range.top -= 1) + 1);
      if (bottom < activeDoc().cells.length && any(bottom + 1, near[0], bottom + 1, near[1])) grew = Boolean((range.bottom += 1));
      if (left > 0 && any(range.top, left - 1, range.bottom, left - 1)) grew = Boolean((range.left -= 1) + 1);
      if (any(range.top, right + 1, range.bottom, right + 1)) grew = Boolean((range.right += 1));
    }
    return range;
  }
  // The chosen cells of one column. One chosen cell stands for the filled cells around it.
  function blockOfWords() {
    const range = plain(currentSheetRange());
    const last = Math.max(range.top, activeDoc().cells.length - 1);
    return { ...range, right: range.left, bottom: Math.min(range.bottom, last) };
  }
  function typeInFormula(words) {
    const formula = $('formula-input');
    const now = formula.value.startsWith('=') ? formula.value : '=';
    const at = formula.value.startsWith('=') ? (formula.selectionStart ?? now.length) : 1;
    formula.focus();
    formula.value = now.slice(0, at) + words + now.slice(at);
    formula.setSelectionRange(at + words.length, at + words.length);
    formula.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function field(caption, value = '', more = {}) {
    const input = frame().make('input', { type: 'text', value, ...more });
    return { input, label: frame().make('label', {}, [caption, input]) };
  }
  function picker(caption, choices, value) {
    const select = frame().make('select');
    choices.forEach(([id, name]) => select.append(new Option(name, String(id), false, String(id) === String(value))));
    return {
      input: select,
      label: frame().make('label', {}, [caption, select])
    };
  }
  const trying = work => () => {
    try {
      return work();
    } catch (error) {
      return error.message;
    }
  };

  /* ---------- charts ---------- */
  function addChart(type, { lines } = {}) {
    const range = blockAround();
    const data = withSheetCalculator(() => charts.readData(range, valueAt));
    if (!data.series.length) {
      setStatus('Choose cells with numbers first, then insert the chart.');
      return;
    }
    const list = extras().charts || [];
    let number = 1;
    while (list.some(chart => chart.id === `chart-${number}`)) number += 1;
    const table = sheetWrap.querySelector('.sheet');
    const heading = table?.querySelectorAll('thead th')[Math.min(range.right + 2, 26)];
    const place = {
      x: (heading?.offsetLeft ?? 500) + 12,
      y: Math.max(30, sheetWrap.scrollTop + 36) + (list.length % 5) * 22,
      width: 460,
      height: 280
    };
    const title = data.series.length === 1 && !/^Series \d+$/.test(data.series[0].name) ? data.series[0].name : '';
    chosenChart = `chart-${number}`;
    save(
      { charts: [...list, { id: chosenChart, type, title, range, place, ...(lines ? { lines } : {}) }] },
      `Chart of ${nameRange(range)} added. Drag it to move it.`
    );
    sheetWrap.querySelector(`.sheet-chart[data-id="${chosenChart}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const changeChart = (id, changes, words) =>
    save(
      {
        charts: extras().charts.map(chart => (chart.id === id ? { ...chart, ...changes } : chart))
      },
      words
    );
  const removeChart = id => save({ charts: extras().charts.filter(chart => chart.id !== id) }, 'Chart deleted');
  function setUpChart(id) {
    const chart = extras().charts.find(item => item.id === id);
    const type = picker('Kind', charts.TYPES, chart.type);
    const title = field('Title', chart.title, { maxLength: 255 });
    const cells = field('Cells', nameRange(chart.range));
    const data = withSheetCalculator(() => charts.readData(chart.range, valueAt));
    const line = picker('Draw as a line', [['', 'The last one'], ...data.series.map((item, index) => [index, item.name])], chart.lines?.[0] ?? '');
    const trend = picker('Trend line', [['', 'None'], ...window.BrightdeskSheetTrends.KINDS], chart.trend || '');
    const bins = field('How many groups (empty: chosen for you)', chart.bins || '', { inputMode: 'numeric' });
    const total = frame().make('input', { type: 'checkbox', checked: chart.totals?.includes(-1) === true });
    const totalLabel = frame().make('label', { className: 'sheet-tick' }, [total, 'The last number is the total']);
    const equation = frame().make('input', { type: 'checkbox', checked: chart.equation === true });
    const equationLabel = frame().make('label', { className: 'sheet-tick' }, [equation, 'Write the equation and R² on the chart']);
    const follow = () => {
      line.label.hidden = type.input.value !== 'combo';
      trend.label.hidden = ['pie', 'doughnut', 'stacked'].includes(type.input.value) || window.BrightdeskSheetMoreCharts.has(type.input.value);
      bins.label.hidden = type.input.value !== 'histogram';
      totalLabel.hidden = type.input.value !== 'waterfall';
      equationLabel.hidden = trend.label.hidden || ['', 'average'].includes(trend.input.value);
    };
    [type, trend].forEach(item => item.input.addEventListener('change', follow));
    follow();
    frame().dialog({
      title: 'Chart',
      content: [type.label, title.label, cells.label, line.label, bins.label, totalLabel, trend.label, equationLabel],
      action: 'Save',
      onAction: trying(() => {
        const groups = bins.input.value.trim();
        if (!bins.label.hidden && groups && !(Number.isInteger(Number(groups)) && groups >= 1 && groups <= 100))
          return 'Use a whole number of groups from 1 to 100.';
        const others = (chart.totals || []).filter(at => at !== -1);
        return changeChart(
          id,
          {
            type: type.input.value,
            bins: bins.label.hidden || !groups ? undefined : Number(groups),
            totals: totalLabel.hidden ? undefined : [...others, ...(total.checked ? [-1] : [])],
            title: title.input.value.trim(),
            range: readRange(cells.input.value),
            lines: type.input.value === 'combo' && line.input.value !== '' ? [Number(line.input.value)] : undefined,
            trend: trend.label.hidden ? undefined : trend.input.value || undefined,
            equation: equationLabel.hidden ? undefined : equation.checked
          },
          'Chart changed'
        );
      })
    });
  }
  function chartMenu(button, id) {
    frame().menu(button, 'Chart', [
      { caption: 'Change the chart…', pick: () => setUpChart(id) },
      { caption: 'Save as a picture', pick: () => saveChartPicture(id) },
      { caption: 'Delete the chart', pick: () => removeChart(id) }
    ]);
  }
  // The colours are written into the picture, because a saved picture has no window to ask.
  function saveChartPicture(id) {
    const holder = sheetWrap.querySelector(`.sheet-chart[data-id="${id}"]`);
    const svg = holder.querySelector('svg.sheet-chart-drawing').cloneNode(true);
    const look = getComputedStyle(holder);
    const text = new XMLSerializer()
      .serializeToString(svg)
      .replace(/var\((--chart-[a-z0-9]+), (#[0-9a-fA-F]{6})\)/g, (match, name, otherwise) => look.getPropertyValue(name).trim() || otherwise);
    const { width, height } = svg.viewBox.baseVal;
    const picture = new Image();
    picture.addEventListener('load', () => {
      const canvas = frame().make('canvas', {
        width: width * 2,
        height: height * 2
      });
      const paint = canvas.getContext('2d');
      paint.fillStyle = look.getPropertyValue('--chart-surface').trim() || '#ffffff';
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const link = frame().make('a', {
        href: canvas.toDataURL('image/png'),
        download: 'Chart.png'
      });
      link.click();
    });
    picture.addEventListener('error', () => setStatus('The chart could not be saved as a picture.'));
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  }

  function drawInto(holder, markup, className) {
    const drawing = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    drawing.setAttribute('class', className);
    holder.querySelector(`.${className}`)?.remove();
    holder.prepend(document.importNode(drawing, true));
  }
  function placeCharts() {
    sheetWrap.querySelector('.sheet-charts')?.remove();
    const list = extras().charts || [];
    if (!list.length) return;
    const layer = frame().make('div', { className: 'sheet-charts' });
    list.forEach(chart => {
      const holder = frame().make('div', {
        className: 'sheet-chart',
        tabIndex: 0
      });
      holder.dataset.id = chart.id;
      holder.setAttribute('role', 'group');
      holder.setAttribute('aria-label', `${window.BrightdeskWindowWords.say('Chart')}: ${chart.title || nameRange(chart.range)}. ${window.BrightdeskWindowWords.say('Arrow keys move it, Delete removes it.')}`);
      const { x, y, width, height } = chart.place;
      Object.assign(holder.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`
      });
      const data = charts.readFor(chart, valueAt);
      drawInto(holder, charts.draw(chart, data, { width, height }), 'sheet-chart-drawing');
      const more = frame().make('button', {
        type: 'button',
        className: 'sheet-chart-more',
        title: 'Chart choices'
      });
      more.setAttribute('aria-label', 'Chart choices');
      more.append(window.BrightdeskFrameIcons.createIcon('rename', 15));
      more.addEventListener('click', () => chartMenu(more, chart.id));
      const corner = frame().make('span', { className: 'sheet-chart-corner' });
      holder.append(more, corner);
      holder.classList.toggle('is-chosen', chosenChart === chart.id);
      holder.addEventListener('focusin', () => chooseChart(chart.id));
      holder.addEventListener('dblclick', () => !isLocked() && setUpChart(chart.id));
      holder.addEventListener('keydown', event => moveByKey(event, chart));
      holder.addEventListener('pointerdown', event => startDrag(event, holder, chart, event.target === corner));
      layer.append(holder);
    });
    sheetWrap.append(layer);
  }
  // On paper the charts follow the cells, so they never cover a number.
  const chartsForPaper = (isPrinted = () => true) =>
    (extras().charts || []).filter(chart => isPrinted(chart.place)).map(chart => {
      const holder = frame().make('figure');
      const { width, height } = chart.place;
      holder.style.width = `${width}px`;
      drawInto(holder, charts.draw(chart, charts.readFor(chart, valueAt), { width, height }), 'sheet-chart-drawing');
      return holder;
    });
  function chooseChart(id) {
    chosenChart = id;
    sheetWrap.querySelectorAll('.sheet-chart').forEach(holder => holder.classList.toggle('is-chosen', holder.dataset.id === id));
  }
  function moveByKey(event, chart) {
    if (event.target.closest('button')) return;
    const step = {
      ArrowLeft: [-10, 0],
      ArrowRight: [10, 0],
      ArrowUp: [0, -10],
      ArrowDown: [0, 10]
    }[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') removeChart(chart.id);
    else if (event.key === 'Enter') setUpChart(chart.id);
    else if (step)
      changeChart(chart.id, {
        place: {
          ...chart.place,
          x: Math.max(0, chart.place.x + step[0]),
          y: Math.max(0, chart.place.y + step[1])
        }
      });
    else return;
    event.preventDefault();
    event.stopPropagation();
    sheetWrap.querySelector(`.sheet-chart[data-id="${chart.id}"]`)?.focus({ preventScroll: true });
  }
  function startDrag(event, holder, chart, sizing) {
    if (event.button !== 0 || event.target.closest('button') || isLocked()) return;
    event.preventDefault();
    holder.focus({ preventScroll: true });
    holder.setPointerCapture(event.pointerId);
    const zoom = (state.sheetZoom || 100) / 100;
    const place = { ...chart.place };
    const follow = move => {
      const [right, down] = [(move.clientX - event.clientX) / zoom, (move.clientY - event.clientY) / zoom];
      if (sizing)
        Object.assign(place, {
          width: Math.max(180, Math.round(chart.place.width + right)),
          height: Math.max(130, Math.round(chart.place.height + down))
        });
      else
        Object.assign(place, {
          x: Math.max(0, Math.round(chart.place.x + right)),
          y: Math.max(0, Math.round(chart.place.y + down))
        });
      Object.assign(holder.style, {
        left: `${place.x}px`,
        top: `${place.y}px`,
        width: `${place.width}px`,
        height: `${place.height}px`
      });
    };
    const finish = () => {
      holder.removeEventListener('pointermove', follow);
      if (JSON.stringify(place) !== JSON.stringify(chart.place)) changeChart(chart.id, { place });
    };
    holder.addEventListener('pointermove', follow);
    holder.addEventListener('pointerup', finish, { once: true });
    holder.addEventListener('pointercancel', finish, { once: true });
  }

  /* ---------- small charts in cells ---------- */
  function addSpark(type) {
    const range = plain(currentSheetRange());
    if (range.left === range.right) {
      setStatus('Choose a row of numbers first. The small chart goes in the next cell.');
      return;
    }
    const col = range.right + 1;
    const fresh = [];
    for (let row = range.top; row <= range.bottom; row += 1)
      fresh.push({
        row,
        col,
        type,
        range: { top: row, bottom: row, left: range.left, right: range.right }
      });
    save(
      {
        sparks: [...(extras().sparks || []).filter(old => !fresh.some(spark => spark.row === old.row && spark.col === old.col)), ...fresh]
      },
      'Small charts added in the next column'
    );
  }
  const removeSparks = () =>
    save(
      {
        sparks: (extras().sparks || []).filter(spark => !model.holds(currentSheetRange(), spark.row, spark.col))
      },
      'Small charts removed'
    );
  function placeSparks() {
    for (const spark of extras().sparks || []) {
      const cell = cellAt(spark.row, spark.col);
      if (!cell) continue;
      const values = [];
      for (let col = spark.range.left; col <= spark.range.right; col += 1) values.push(valueAt(spark.range.top, col));
      cell.querySelector('.sheet-spark')?.remove();
      const markup = charts.drawSpark(spark.type, values, Math.max(60, cell.offsetWidth), Math.max(18, cell.offsetHeight));
      if (markup) drawInto(cell, markup, 'sheet-spark');
    }
  }
  const cellAt = (row, col) => sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`)?.parentElement || null;

  /* ---------- merged cells and frozen lines ---------- */
  function mergeChosen() {
    const range = plain(currentSheetRange());
    const merges = extras().merges || [];
    if (model.mergeAt(merges, range.top, range.left) && merges.some(other => model.touches(other, range))) {
      save({ merges: model.split(merges, range) }, 'Cells split');
      return;
    }
    if (range.top === range.bottom && range.left === range.right) {
      setStatus('Choose two or more cells to merge.');
      return;
    }
    const next = model.merge(merges, range);
    const whole = model.mergeAt(next, range.top, range.left);
    const kept = [];
    for (let row = whole.top; row <= whole.bottom; row += 1)
      for (let col = whole.left; col <= whole.right; col += 1) if (cellRaw(row, col) !== '') kept.push([row, col]);
    const join = () => {
      recordSheetHistory();
      const first = kept.length ? cellRaw(...kept[0]) : '';
      kept.forEach(([row, col]) => (activeDoc().cells[row][col] = ''));
      sheetNavigation.ensureCellExists(activeDoc().cells, whole.top, whole.left);
      activeDoc().cells[whole.top][whole.left] = first;
      activeDoc().styles = cellFormatting.updateCellStylesInRange(
        activeDoc().styles || {},
        {
          top: whole.top,
          left: whole.left,
          bottom: whole.top,
          right: whole.left
        },
        { align: 'center' }
      );
      put({ merges: next });
      chooseSheetsRange({
        top: whole.top,
        left: whole.left,
        bottom: whole.top,
        right: whole.left
      });
      setStatus(`Merged ${nameRange(whole)}`);
    };
    if (kept.length < 2) {
      join();
      return;
    }
    frame().dialog({
      title: 'Merge cells',
      content: [
        frame().make('p', {
          text: `Only what is in ${nameOf(...kept[0])} is kept. The other ${kept.length - 1} filled cell${kept.length === 2 ? '' : 's'} will be emptied.`
        })
      ],
      action: 'Merge',
      onAction: trying(join)
    });
  }
  function placeMerges() {
    for (const range of extras().merges || []) {
      const first = cellAt(range.top, range.left);
      if (!first) continue;
      const isFolded = col => window.BrightdeskSheetGroups.isHidden(extras().groups, 'column', col);
      first.colSpan = Math.max(1, Array.from({ length: range.right - range.left + 1 }, (_, index) => range.left + index).filter(col => !isFolded(col)).length);
      let rows = 0;
      for (let row = range.top; row <= range.bottom; row += 1) {
        if (!cellAt(row, range.left)) continue;
        rows += 1;
        for (let col = range.left; col <= range.right; col += 1) if (row !== range.top || col !== range.left) cellAt(row, col).hidden = true;
      }
      first.rowSpan = rows;
      first.classList.add('is-merged');
    }
  }
  // Moving from or into a merged cell always lands on a cell that can be seen.
  function landOn(from, to) {
    const merges = extras().merges || [];
    const here = model.mergeAt(merges, from.row, from.col);
    const spot = { ...to };
    if (here && model.holds(here, to.row, to.col)) {
      if (to.row > from.row) spot.row = here.bottom + 1;
      else if (to.col > from.col) spot.col = here.right + 1;
    }
    Object.assign(spot, SHEET_OBJECTS.stepOver(from, spot));
    const there = model.mergeAt(merges, spot.row, spot.col);
    return there ? { ...to, row: there.top, col: there.left } : { ...to, ...spot };
  }
  const freeze = (rows, columns) =>
    save(
      {
        frozen: { rows: Math.min(rows, 100), columns: Math.min(columns, 100) }
      },
      rows || columns ? 'These lines stay in place while you scroll' : 'All lines scroll again'
    );
  function placeFrozen() {
    sheetWrap.querySelectorAll('.is-frozen').forEach(cell => {
      cell.classList.remove('is-frozen', 'is-frozen-row', 'is-frozen-column');
      cell.style.top = '';
      cell.style.left = '';
    });
    const { rows = 0, columns = 0 } = extras().frozen || {};
    if (!rows && !columns) return;
    const table = sheetWrap.querySelector('.sheet');
    const headings = [...table.querySelectorAll('thead th')];
    const lefts = headings.map(heading => heading.offsetLeft);
    const headHeight = headings[0].offsetHeight;
    const lines = [...table.querySelectorAll('tbody tr')];
    const tops = lines.map(line => line.offsetTop);
    const pin = (cell, side, at) => {
      cell.classList.add('is-frozen', side === 'top' ? 'is-frozen-row' : 'is-frozen-column');
      cell.style[side] = `${at}px`;
    };
    headings.forEach((heading, index) => index > 0 && index <= columns && pin(heading, 'left', lefts[index]));
    lines.forEach((line, index) => {
      const frozen = Number(line.dataset.row) < rows;
      [...line.cells].forEach((cell, col) => {
        if (frozen) pin(cell, 'top', tops[index] - tops[0] + headHeight);
        if (col > 0 && col <= columns) pin(cell, 'left', lefts[col]);
      });
    });
  }

  /* ---------- colour rules ---------- */
  const LOOKS = [
    ['#FADFDC', '#8A3434', 'Soft red'],
    ['#FFF4CE', '#6B4E00', 'Soft yellow'],
    ['#DDF1E4', '#1E6847', 'Soft green'],
    ['#DCE9FA', '#24437A', 'Soft blue']
  ];
  const RULES = [
    ['greater', 'Greater than…', 'Colour numbers greater than'],
    ['less', 'Less than…', 'Colour numbers less than'],
    ['between', 'Between…', 'Colour numbers between'],
    ['equal', 'Equal to…', 'Colour cells equal to'],
    ['contains', 'Text that contains…', 'Colour cells that contain'],
    ['duplicate', 'Repeated values…', 'Colour values that are there more than once'],
    ['top', 'Highest numbers…', 'How many of the highest numbers to colour']
  ];
  let ruleLook = null;
  function lookAt(row, col) {
    if (!extras().rules?.length) return null;
    ruleLook ||= model.prepareRules(extras().rules, valueAt);
    return ruleLook(row, col);
  }
  const forgetRules = () => (ruleLook = null);
  function paintRule(input, row, col) {
    const look = lookAt(row, col);
    Object.assign(input.style, iconSets.background(look));
    input.classList.toggle('is-icon-only', Boolean(look?.icon?.only));
    if (look?.fill) {
      input.style.backgroundColor = look.fill;
      input.style.color = look.color || cellFormatting.textColourOn(look.fill);
    } else if (look?.color) input.style.color = look.color;
    else if (look?.bar > 0.5) input.style.color = cellFormatting.textColourOn(look.barColour);
  }
  function addRule(type) {
    const range = plain(currentSheetRange());
    const [, , words] = RULES.find(([id]) => id === type);
    const first = field(words, type === 'top' ? '3' : '');
    const second = field('and');
    const look = picker(
      'Colour',
      LOOKS.map(([, , name], index) => [index, name]),
      0
    );
    frame().dialog({
      title: `Colour rule for ${nameRange(range)}`,
      content: [
        ...(type === 'duplicate' ? [frame().make('p', { text: `${words}.` })] : [first.label]),
        ...(type === 'between' ? [second.label] : []),
        look.label
      ],
      action: 'Add the rule',
      onAction: trying(() => {
        const needsNumber = ['greater', 'less', 'between', 'top'].includes(type);
        const values = [first.input.value.trim(), ...(type === 'between' ? [second.input.value.trim()] : [])];
        if (type !== 'duplicate' && values.some(value => !value)) return 'Fill in every box.';
        if (needsNumber && values.some(value => !Number.isFinite(Number(value)))) return 'Use a number here.';
        const [fill, color] = LOOKS[look.input.value];
        return save(
          {
            rules: [
              ...(extras().rules || []),
              {
                range,
                type,
                value: values[0],
                ...(values[1] ? { value2: values[1] } : {}),
                fill,
                color
              }
            ]
          },
          `Colour rule added to ${nameRange(range)}`
        );
      })
    });
  }
  // One button for each set, with its icons from high to low.
  function addIcons() {
    const range = plain(currentSheetRange());
    let chosenSet = 'arrows3';
    const buttons = Object.entries(iconSets.SETS).map(([id, { caption, count }]) => {
      const row = frame().make('span', { className: 'sheet-icon-row' });
      for (let at = count - 1; at >= 0; at -= 1)
        row.append(document.importNode(new DOMParser().parseFromString(iconSets.draw(id, at, 18), 'image/svg+xml').documentElement, true));
      const button = frame().make('button', { type: 'button' }, [row, frame().make('small', { text: caption })]);
      button.setAttribute('aria-pressed', String(id === chosenSet));
      button.addEventListener('click', () => {
        chosenSet = id;
        buttons.forEach(one => one.setAttribute('aria-pressed', String(one === button)));
        showSteps();
      });
      return button;
    });
    const by = picker(
      'The limits are',
      [
        ['percent', 'Percent, from the lowest to the highest number'],
        ['number', 'Numbers']
      ],
      'percent'
    );
    const steps = field('A better icon begins at', '');
    const showSteps = () => (steps.input.value = iconSets.usualSteps(iconSets.SETS[chosenSet].count).join('; '));
    showSteps();
    const tick = words => {
      const input = frame().make('input', { type: 'checkbox' });
      return { input, label: frame().make('label', { className: 'sheet-tick' }, [input, words]) };
    };
    const reverse = tick('The other way round: low numbers are good');
    const only = tick('Show the icon only, without the number');
    frame().dialog({
      title: `Icons for ${nameRange(range)}`,
      content: [frame().make('div', { className: 'sheet-icon-sets' }, buttons), by.label, steps.label, reverse.label, only.label],
      action: 'Add the icons',
      onAction: trying(() => {
        const { count } = iconSets.SETS[chosenSet];
        const limits = steps.input.value
          .split(';')
          .map(part => part.trim())
          .filter(Boolean)
          .map(Number);
        if (limits.length !== count - 1 || !limits.every(Number.isFinite))
          return `These icons need ${count - 1} limits, such as ${iconSets.usualSteps(count).join('; ')}.`;
        if (limits.some((limit, at) => at && limit < limits[at - 1])) return 'Write the limits from low to high.';
        const isUsual = by.input.value === 'percent' && limits.join() === iconSets.usualSteps(count).join();
        return save(
          {
            rules: [
              ...(extras().rules || []),
              {
                range,
                type: 'icons',
                value: chosenSet,
                ...(isUsual ? {} : { steps: limits, by: by.input.value }),
                reverse: reverse.input.checked,
                only: only.input.checked
              }
            ]
          },
          'Icons added'
        );
      })
    });
  }
  const addShade = (type, fill) =>
    save(
      {
        rules: [...(extras().rules || []), { range: plain(currentSheetRange()), type, fill }]
      },
      'Colour rule added'
    );
  const ruleChoices = () => [
    ...RULES.map(([id, caption]) => ({ caption, pick: () => addRule(id) })),
    {
      caption: 'Bars inside the cells',
      pick: () => addShade('bars', '#B7DFC8')
    },
    {
      caption: 'Light to dark shades',
      pick: () => addShade('scale', '#12703F')
    },
    { caption: 'Icons…', pick: addIcons },
    {
      caption: 'Remove rules from these cells',
      pick: () =>
        save(
          {
            rules: (extras().rules || []).filter(rule => !model.touches(rule.range, currentSheetRange()))
          },
          'Colour rules removed'
        )
    },
    {
      caption: 'Remove every rule on this sheet',
      pick: () => save({ rules: [] }, 'Colour rules removed')
    }
  ];

  /* ---------- drop-down lists ---------- */
  function readSource(source) {
    const text = source.replace(/^=/, '');
    const cut = text.lastIndexOf('!');
    const range = readRange(text.slice(cut + 1));
    const name = cut < 0 ? null : text.slice(0, cut).replace(/^'|'$/g, '').replace(/''/g, "'");
    const doc = activeDoc();
    const sheet = name === null ? null : doc.worksheets.find(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (name !== null && !sheet) throw new Error(`There is no sheet called ${name}.`);
    const values = [];
    for (let row = range.top; row <= range.bottom; row += 1) {
      for (let col = range.left; col <= range.right; col += 1) {
        values.push(
          !sheet || sheet.id === doc.activeWorksheetId
            ? cellNumeric(row, col)
            : window.BrightdeskFormula.calculateCell(sheet.cells, row, col, new Set(), { ...sheetFormulaContext(), activeWorksheetId: sheet.id })
        );
      }
    }
    return values;
  }
  function choicesAt(row, col) {
    if (!extras().lists?.length) return null;
    try {
      return model.choicesAt(extras().lists, row, col, readSource);
    } catch (error) {
      setStatus(error.message);
      return null;
    }
  }
  function refuses(row, col, value) {
    const choices = choicesAt(row, col);
    if (!choices || model.accepts(choices, value)) return false;
    setStatus(`${nameOf(row, col)} only takes: ${choices.slice(0, 8).join(', ')}${choices.length > 8 ? '…' : ''}`);
    return true;
  }
  function setUpList() {
    const range = plain(currentSheetRange());
    const now = (extras().lists || []).findLast(list => model.holds(list.range, range.top, range.left));
    const choices = field('Choices, with a comma between them, or cells like =D1:D5', now ? now.source || now.choices.join(', ') : '');
    const rest = () => (extras().lists || []).filter(list => !model.touches(list.range, range));
    const box = frame().dialog({
      title: `Drop-down list for ${nameRange(range)}`,
      content: [choices.label],
      action: 'Save',
      onAction: trying(() => {
        const text = choices.input.value.trim();
        if (!text) return 'Write at least one choice.';
        if (text.startsWith('=')) readSource(text);
        const list = text.startsWith('=')
          ? { range, source: text }
          : {
              range,
              choices: text
                .split(',')
                .map(choice => choice.trim())
                .filter(Boolean)
            };
        return save({ lists: [...rest(), list] }, 'Drop-down list added. Use the arrow in the cell to choose.');
      })
    });
    if (now) {
      const remove = frame().make('button', {
        type: 'button',
        text: 'Remove the list'
      });
      remove.addEventListener('click', () => {
        box.close();
        save({ lists: rest() }, 'Drop-down list removed');
      });
      box.querySelector('.bd-dialog-buttons').prepend(remove);
    }
    choices.input.focus();
  }
  function openList() {
    const { row, col } = state.selectedCell;
    const choices = choicesAt(row, col);
    const cell = cellAt(row, col);
    if (!choices || !cell) return;
    const now = cellRaw(row, col);
    frame().menu(
      cell,
      'Choices',
      choices.map(choice => ({
        caption: choice,
        current: choice === now,
        pick: () => {
          const input = cell.querySelector('.grid-cell');
          input.dataset.edited = 'false';
          setCell(row, col, choice);
          renderSheet();
          cellAt(row, col)?.querySelector('.grid-cell').focus({ preventScroll: true });
        }
      }))
    );
  }
  function placeListButton() {
    sheetWrap.querySelector('.sheet-choice')?.remove();
    const { row, col } = state.selectedCell;
    if (isLocked() || !extras().lists?.some(list => model.holds(list.range, row, col))) return;
    const button = frame().make('button', {
      type: 'button',
      className: 'sheet-choice',
      title: 'Choose from the list (Alt+Down)',
      tabIndex: -1
    });
    button.setAttribute('aria-label', 'Choose from the list');
    button.append(window.BrightdeskFrameIcons.createIcon('down', 13));
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', openList);
    cellAt(row, col)?.append(button);
  }

  /* ---------- comments and protection ---------- */
  function writeComment() {
    const { row, col } = state.selectedCell;
    const address = nameOf(row, col);
    const { [address]: now, ...rest } = extras().comments || {};
    const words = frame().make('textarea', {
      value: now || '',
      rows: 5,
      maxLength: 8000
    });
    const box = frame().dialog({
      title: `Comment on ${address}`,
      content: [frame().make('label', {}, ['Comment', words])],
      action: 'Save',
      onAction: trying(() =>
        save(
          {
            comments: words.value.trim() ? { ...rest, [address]: words.value.trim() } : rest
          },
          words.value.trim() ? 'Comment saved' : 'Comment removed'
        )
      )
    });
    if (now) {
      const remove = frame().make('button', {
        type: 'button',
        text: 'Delete the comment'
      });
      remove.addEventListener('click', () => {
        box.close();
        save({ comments: rest }, 'Comment deleted');
      });
      box.querySelector('.bd-dialog-buttons').prepend(remove);
    }
    words.focus();
  }
  function placeComments() {
    for (const [address, words] of Object.entries(extras().comments || {})) {
      const { row, col } = sheetNavigation.parseCellAddress(address);
      const cell = cellAt(row, col);
      if (!cell) continue;
      cell.classList.add('has-comment');
      const input = cell.querySelector('.grid-cell');
      input.title = words;
      input.setAttribute('aria-description', `Comment: ${words}`);
    }
  }
  function toggleLock() {
    put({ locked: !isLocked() });
    setStatus(isLocked() ? 'This sheet is protected. Nothing on it can be changed by accident.' : 'This sheet can be changed again');
  }
  function stopWhenLocked() {
    if (!isLocked()) return;
    const error = new SheetLockedError();
    setStatus(error.message);
    renderSheet();
    throw error;
  }

  /* ---------- PivotTables ---------- */
  const readRows = (sheet, range) => {
    const context = { ...sheetFormulaContext(), activeWorksheetId: sheet.id };
    const calculator = window.BrightdeskFormula.createCalculator(sheet.cells, context);
    const rows = [];
    for (let row = range.top; row <= range.bottom; row += 1) {
      const line = [];
      for (let col = range.left; col <= range.right; col += 1) {
        const value = window.BrightdeskFormula.calculateCell(sheet.cells, row, col, new Set(), { calculator });
        line.push(typeof value === 'string' && /[$£€%,]/.test(value) ? (window.BrightdeskFormula.textToNumber(value) ?? value) : value);
      }
      rows.push(line);
    }
    return rows;
  };
  // The list a PivotTable was made from, with its headings, and which of its columns hold dates.
  function pivotSource() {
    const { pivot } = extras();
    const sheet = pivot && activeDoc().worksheets.find(item => item.id === pivot.sheet);
    if (!sheet) return null;
    const rows = readRows(sheet, pivot.range);
    const { serialOf } = window.BrightdeskSheetTimeline;
    const isDate = at => {
      const filled = rows.slice(1).flatMap((row, down) => (row[at] === '' || row[at] === null ? [] : [[row[at], down]]));
      const looksRight = ([value, down]) => {
        if (serialOf(value) === null) return false;
        const [line, col] = [pivot.range.top + 1 + down, pivot.range.left + at];
        return (
          typeof value === 'string' ||
          sheet.styles?.[nameOf(line, col)]?.numberFormat === 'date' ||
          window.BrightdeskFormula.resultKind(sheet.cells, line, col, { ...sheetFormulaContext(), activeWorksheetId: sheet.id }) === 'date'
        );
      };
      return filled.length > 0 && filled.every(looksRight);
    };
    return { rows, isDate };
  }
  function fillPivot(sheet, pivot, timelines) {
    const table = window.BrightdeskSheetPivot.summarise(window.BrightdeskSheetTimeline.keep(readRows(sheet, pivot.range), timelines), pivot);
    const height = Math.max(20, table.length);
    const width = Math.max(12, ...table.map(line => line.length));
    const cells = Array.from({ length: height }, (_, row) => Array.from({ length: width }, (__, col) => String(table[row]?.[col] ?? '')));
    const styles = {};
    table[0].forEach((_, col) => {
      styles[nameOf(0, col)] = {
        bold: true,
        fill: '#EDF7F1',
        color: '#1E6847'
      };
      styles[nameOf(table.length - 1, col)] = { bold: true };
    });
    for (let row = 1; row < table.length; row += 1)
      for (let col = 1; col < table[row].length; col += 1)
        if (typeof table[row][col] === 'number' && !Number.isInteger(table[row][col]))
          styles[nameOf(row, col)] = {
            ...styles[nameOf(row, col)],
            numberFormat: 'number'
          };
    Object.assign(activeDoc(), { cells, styles });
  }
  // The lines of a PivotTable without its totals, for its chart.
  const pivotCells = cells => {
    const height = cells.findLastIndex(line => line[0] !== '') + 1;
    const width = cells[0].findLastIndex(value => value !== '') + 1;
    return { top: 0, left: 0, bottom: Math.max(1, height - 2), right: Math.max(1, cells[0][width - 1] === 'Total' ? width - 2 : width - 1) };
  };
  function addPivot(withChart = false) {
    const range = blockAround();
    const doc = activeDoc();
    workbookModel.syncActiveWorksheet(doc);
    const sheet = doc.worksheets.find(item => item.id === doc.activeWorksheetId);
    const headings = readRows(sheet, range)[0];
    if (range.bottom === range.top || headings.length < 2) {
      setStatus('Click inside a list with headings in its first row, then make the PivotTable.');
      return;
    }
    const names = headings.map((name, index) => [index, String(name || `Column ${index + 1}`)]);
    const row = picker('One line for each', names, 0);
    const column = picker('Across the top', [['', 'Nothing'], ...names], '');
    const value = picker('Work out', names, names.length - 1);
    const by = picker(
      'As',
      [
        ['sum', 'Sum'],
        ['count', 'Count'],
        ['average', 'Average'],
        ['min', 'Smallest'],
        ['max', 'Largest']
      ],
      'sum'
    );
    const kind = picker(
      'Chart',
      charts.TYPES.filter(([id]) => !['scatter', 'combo', 'stock', 'treemap', 'sunburst', 'histogram', 'box'].includes(id)),
      'column'
    );
    frame().dialog({
      title: `${withChart ? 'PivotChart' : 'PivotTable'} of ${nameRange(range)}`,
      content: [row.label, column.label, value.label, by.label, ...(withChart ? [kind.label] : [])],
      action: withChart ? 'Make the chart' : 'Make the table',
      onAction: trying(() => {
        const pivot = {
          sheet: sheet.id,
          range,
          row: Number(row.input.value),
          column: column.input.value === '' ? null : Number(column.input.value),
          value: Number(value.input.value),
          by: by.input.value
        };
        if (pivot.column === pivot.row) return 'Choose a different column for the top.';
        recordSheetHistory('workbook');
        workbookModel.addWorksheet(doc, 'PivotTable');
        fillPivot(sheet, pivot);
        resetSheetSelection();
        const place = { x: 420, y: 46, width: 560, height: 340 };
        const title = withChart ? `${by.input.selectedOptions[0].text} of ${names[pivot.value][1]}` : '';
        put({ pivot, ...(withChart ? { charts: [{ id: 'chart-1', type: kind.input.value, title, range: pivotCells(doc.cells), pivot: true, place }] } : {}) });
        setStatus('PivotTable made on a new sheet. Use Refresh on the Data tab after the list changes.');
        return undefined;
      })
    });
  }
  function refreshPivot(changes = {}, words = 'PivotTable refreshed') {
    const { pivot } = extras();
    const sheet = activeDoc().worksheets.find(item => item.id === pivot.sheet);
    if (!sheet) {
      setStatus('The sheet this PivotTable came from has been deleted.');
      return;
    }
    recordSheetHistory();
    fillPivot(sheet, pivot, changes.timelines || extras().timelines);
    put({ ...changes, charts: (extras().charts || []).map(chart => (chart.pivot ? { ...chart, range: pivotCells(activeDoc().cells) } : chart)) });
    setStatus(words);
  }

  /* ---------- Flash Fill ---------- */
  function flashFill() {
    const { col } = state.selectedCell;
    const block = blockAround();
    const isHeading = row => row === block.top && block.bottom > block.top && !extras().merges?.length && cellRaw(row + 1, col) !== '';
    let start = block.top;
    while (start <= block.bottom && cellRaw(start, col) === '') start += 1;
    const tries = isHeading(start) ? [start, start + 1] : [start];
    for (const top of tries) {
      const examples = [];
      for (let row = top; row <= block.bottom && cellRaw(row, col) !== ''; row += 1) examples.push(cellRaw(row, col));
      const others = Array.from({ length: block.right - block.left + 1 }, (_, index) => block.left + index).filter(place => place !== col);
      const lines = [];
      for (let row = top; row <= block.bottom; row += 1) lines.push(others.map(place => String(cellNumeric(row, place) ?? '')));
      const answers = examples.length && examples.length < lines.length ? window.BrightdeskSheetFlashFill.flashFill(lines, examples) : null;
      if (!answers) continue;
      recordSheetHistory();
      answers.forEach((answer, index) => {
        if (index < examples.length) return;
        sheetNavigation.ensureCellExists(activeDoc().cells, top + index, col);
        activeDoc().cells[top + index][col] = answer;
      });
      put({});
      setStatus(`Flash Fill did ${answers.length - examples.length} cells`);
      return;
    }
    setStatus('No pattern found. Type one or two answers first, in the column beside the list.');
  }

  /* ---------- functions ---------- */
  const HELP = {
    SUM: 'Add numbers',
    AVERAGE: 'The average of numbers',
    IF: 'One answer when something is true, another when it is not',
    IFS: 'The first answer whose test is true',
    XLOOKUP: 'Find something in one list and give the matching item from another',
    VLOOKUP: 'Find something in the first column of a table',
    INDEX: 'The value at a place in a range',
    MATCH: 'The place of something in a list',
    SUMIF: 'Add the numbers that match a condition',
    SUMIFS: 'Add the numbers that match several conditions',
    COUNT: 'How many cells hold a number',
    COUNTA: 'How many cells are not empty',
    COUNTIF: 'How many cells match a condition',
    COUNTIFS: 'How many rows match several conditions',
    AVERAGEIF: 'The average of cells that match a condition',
    ROUND: 'Round to a number of decimal places',
    ROUNDUP: 'Round away from zero',
    ROUNDDOWN: 'Round towards zero',
    MIN: 'The smallest number',
    MAX: 'The largest number',
    MEDIAN: 'The number in the middle',
    MOD: 'What is left after dividing',
    ABS: 'The number without its minus sign',
    SQRT: 'Square root',
    RANK: 'The place of a number in a list',
    TODAY: "Today's date",
    NOW: 'The date and time now',
    DATE: 'A date from a year, month and day',
    YEAR: 'The year of a date',
    MONTH: 'The month of a date',
    DAY: 'The day of a date',
    WEEKDAY: 'The day of the week as a number',
    EDATE: 'A date some months later',
    EOMONTH: 'The last day of a month',
    DATEDIF: 'The time between two dates',
    NETWORKDAYS: 'Working days between two dates',
    WORKDAY: 'A date some working days later',
    CONCAT: 'Join words',
    TEXTJOIN: 'Join words with something between them',
    LEFT: 'The first letters',
    RIGHT: 'The last letters',
    MID: 'Letters from the middle',
    LEN: 'How many letters',
    TRIM: 'Take away extra spaces',
    UPPER: 'All capitals',
    LOWER: 'All small letters',
    PROPER: 'A Capital For Each Word',
    SUBSTITUTE: 'Swap some words for others',
    TEXT: 'Show a number in a chosen format',
    TEXTSPLIT: 'Split words into cells',
    AND: 'True when everything is true',
    OR: 'True when anything is true',
    NOT: 'Turn true into false',
    IFERROR: 'What to show when there is a mistake',
    SWITCH: 'Choose an answer by its value',
    FILTER: 'Only the rows that match',
    SORT: 'The list in order',
    UNIQUE: 'Each item once',
    SEQUENCE: 'A list of numbers',
    LET: 'Give parts of a formula a name',
    LAMBDA: 'Make your own function',
    PMT: 'The payment on a loan',
    FV: 'What savings will grow to',
    NPV: 'What future money is worth today',
    IRR: 'The return on an investment',
    RATE: 'The interest rate of a loan'
  };
  function chooseFunction() {
    const names = window.BrightdeskFormula.functionNames();
    const order = [...Object.keys(HELP), ...names.filter(name => !HELP[name])];
    const search = field(`Search ${names.length} functions`);
    const list = frame().make('div', { className: 'sheet-function-list' });
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Functions');
    const show = () => {
      const words = search.input.value.trim().toLowerCase();
      // What a function does is shown in the chosen language, so it is found by those words and by the English ones.
      const isTold = help => help && [help, window.BrightdeskWindowWords.say(help)].some(text => text.toLowerCase().includes(words));
      const found = order.filter(name => name.toLowerCase().includes(words) || isTold(HELP[name]));
      found.sort((a, b) => Number(b.toLowerCase().startsWith(words)) - Number(a.toLowerCase().startsWith(words)));
      list.replaceChildren(
        ...found.map(name => {
          const button = frame().make('button', { type: 'button' }, [frame().make('strong', { text: name }), frame().make('span', { text: HELP[name] || '' })]);
          button.addEventListener('click', () => use(name));
          return button;
        })
      );
      if (!found.length) list.append(frame().make('p', { text: 'No function matches that.' }));
      return found;
    };
    const use = name => {
      box.close();
      startSheetsFormula(name);
    };
    const box = frame().dialog({
      title: 'Insert a function',
      content: [search.label, list],
      action: 'Insert',
      onAction: () => {
        const [first] = show();
        if (!first) return 'No function matches that.';
        setTimeout(() => startSheetsFormula(first));
        return undefined;
      }
    });
    search.input.addEventListener('input', show);
    show();
    search.input.focus();
  }
  // F4 puts $ signs in front of the reference beside the typing place, and takes them away again.
  function turnFixed() {
    const input = document.activeElement;
    if (!input.matches('.grid-cell, #formula-input')) return;
    const next = window.BrightdeskSheetReferences.turnFixed(input.value, input.selectionStart ?? input.value.length);
    if (!next) return;
    input.value = next.text;
    input.setSelectionRange(next.caret, next.caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- drawing ---------- */
  // What belongs to single cells, for the rows of a long sheet that get their cells later.
  function dressCells() {
    sheetWrap.querySelectorAll('input.grid-cell').forEach(input => (input.readOnly = isLocked()));
    placeMerges();
    placeComments();
    placeSparks();
    SHEET_CARE.placeLinks();
    SHEET_VIEWS.placeBoxes();
    placeFrozen();
  }
  function placeAll() {
    sheetWrap.classList.toggle('is-locked', isLocked());
    sheetWrap.querySelectorAll('input.grid-cell').forEach(input => (input.readOnly = isLocked()));
    placeMerges();
    placeComments();
    placeSparks();
    placeCharts();
    SHEET_OBJECTS.placeAll();
    SHEET_ANALYSIS.drawWatches();
    SHEET_CARE.placeAll();
    SHEET_DRAW.showTheme();
    SHEET_VIEWS.placeAll();
  }
  function refresh() {
    placeSparks();
    SHEET_OBJECTS.refresh();
    SHEET_ANALYSIS.drawWatches();
    if (!sheetWrap.querySelector('.sheet-charts')?.contains(document.activeElement)) placeCharts();
    SHEET_CARE.refresh();
    SHEET_DRAW.refresh();
    SHEET_VIEWS.refresh();
  }
  function afterChoosing() {
    placeFrozen();
    placeListButton();
    SHEET_CARE.afterChoosing();
  }

  // The message has already been shown by then, so nothing more needs to be reported.
  function begin() {
    window.addEventListener('error', event => event.error instanceof SheetLockedError && event.preventDefault());
  }

  /* ---------- buttons ---------- */
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const buttons = {
    merge(place) {
      frame().tool(place, {
        icon: 'merge',
        caption: 'Merge and centre',
        pressed: Boolean(model.mergeAt(extras().merges, state.selectedCell.row, state.selectedCell.col)),
        action: mergeChosen
      });
    },
    rules: place =>
      large(place, 'rules', 'Colour rules', button => frame().menu(button, 'Colour rules', ruleChoices()), {
        menu: true,
        hint: 'Colour cells by what is in them'
      }),
    insert(toolbar) {
      const group = frame().group(toolbar, 'Charts');
      SHEET_VIEWS.buttons.charts(group);
      large(
        group,
        'chart',
        'Chart',
        button =>
          frame().menu(
            button,
            'Chart',
            charts.TYPES.map(([id, caption]) => ({
              caption,
              pick: () => addChart(id)
            }))
          ),
        { menu: true, hint: 'Draw the chosen cells as a chart' }
      );
      large(
        group,
        'spark',
        'Sparkline',
        button =>
          frame().menu(button, 'Sparkline', [
            { caption: 'Line', pick: () => addSpark('line') },
            { caption: 'Columns', pick: () => addSpark('column') },
            { caption: 'Remove from these cells', pick: removeSparks }
          ]),
        { menu: true, hint: 'Small charts inside cells' }
      );
      SHEET_OBJECTS.buttons.insert(toolbar);
    },
    pivot: place =>
      large(
        place,
        'pivot',
        'PivotTable',
        button =>
          frame().menu(button, 'PivotTable', [
            { caption: 'PivotTable…', pick: () => addPivot() },
            { caption: 'PivotChart…', pick: () => addPivot(true) }
          ]),
        { menu: true, hint: 'Add up a list by its groups, on a new sheet, with a chart if you like' }
      ),
    functions: place =>
      large(place, 'function', 'Insert function', chooseFunction, {
        hint: 'Find any function by its name or what it does'
      }),
    data(toolbar) {
      const group = frame().group(toolbar, 'Data tools');
      const place = frame().stack(group);
      const line = (icon, caption, action, more) => frame().tool(place, { icon, caption, size: 'small', action, ...more });
      line('flash', 'Flash Fill', flashFill, {
        hint: 'Fill the column the way you did the first ones'
      });
      SHEET_DATA.buttons.lists(group);
      line('choices', 'Drop-down list', setUpList, {
        hint: 'Let these cells take only the choices you give'
      });
      line('pivot', 'Refresh', () => refreshPivot(), {
        disabled: !extras().pivot,
        hint: 'Work the PivotTable on this sheet out again'
      });
      SHEET_ANALYSIS.buttons.whatIf(toolbar);
      SHEET_OBJECTS.buttons.outline(toolbar);
      SHEET_STUDY.buttons.data(toolbar);
    },
    review(toolbar) {
      const comments = frame().group(toolbar, 'Comments');
      const now = extras().comments?.[nameOf(state.selectedCell.row, state.selectedCell.col)];
      large(comments, 'comment', now ? 'Change comment' : 'New comment', writeComment);
      large(frame().group(toolbar, 'Protect'), 'lock', 'Protect sheet', toggleLock, { pressed: isLocked(), hint: 'Stop changes to this sheet by accident' });
    },
    view(toolbar) {
      const { rows = 0, columns = 0 } = extras().frozen || {};
      const { row, col } = state.selectedCell;
      SHEET_VIEWS.buttons.view(toolbar);
      const windows = frame().group(toolbar, 'Window');
      SHEET_VIEWS.buttons.split(windows);
      large(
        windows,
        'freeze',
        'Freeze',
        button =>
          frame().menu(button, 'Freeze', [
            {
              caption: 'Top row',
              current: rows === 1 && !columns,
              pick: () => freeze(1, 0)
            },
            {
              caption: 'First column',
              current: columns === 1 && !rows,
              pick: () => freeze(0, 1)
            },
            {
              caption: `Everything above and left of ${nameOf(row, col)}`,
              pick: () => freeze(row, col)
            },
            {
              caption: 'Nothing',
              current: !rows && !columns,
              pick: () => freeze(0, 0)
            }
          ]),
        {
          menu: true,
          pressed: Boolean(rows || columns),
          hint: 'Keep rows and columns in place while you scroll'
        }
      );
    }
  };

  // What the other Sheets windows use too.
  const parts = Object.freeze({
    save,
    put,
    nameOf,
    nameRange,
    plain,
    readRange,
    blockAround,
    blockOfWords,
    field,
    picker,
    trying,
    typeInFormula,
    chosen: () => currentSheetRange()
  });

  return Object.freeze({
    parts,
    begin,
    buttons,
    placeAll,
    dressCells,
    chartsForPaper,
    refresh,
    afterChoosing,
    paintRule,
    forgetRules,
    landOn,
    refuses,
    stopWhenLocked,
    isLocked,
    openList,
    writeComment,
    flashFill,
    pivotSource,
    refreshPivot,
    chooseFunction,
    turnFixed,
    addChart,
    mergeChosen,
    valueAt
  });
})();
