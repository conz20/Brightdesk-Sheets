// Pictures, slicers, groups that fold away and the arrows that show how formulas are joined.
/* global bringSheetLines, SHEET_DRAW, SHEET_TOOLS, $, state, sheetWrap, activeDoc, cellNumeric, persist, renderSheet, renderToolbar, recordSheetHistory, setStatus, withSheetCalculator, sheetDataTools, keepSelectedSheetCellVisible, resolveSheetFilterValue, currentSheetRange, letter, visibleSheetRowIndexes */
/* exported SHEET_OBJECTS */

const SHEET_OBJECTS = (() => {
  const groups = window.BrightdeskSheetGroups;
  const trace = window.BrightdeskSheetTrace;
  const help = SHEET_TOOLS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const extras = () => activeDoc().extras || {};
  // These things lie on the cells, which are never translated, so their own words are said here.
  const say = text => window.BrightdeskWindowWords.say(text);
  let chosen = null;

  /* ---------- things that float over the cells ---------- */
  const freeId = (list, word) => {
    let number = 1;
    while ((list || []).some(item => item.id === `${word}-${number}`)) number += 1;
    return `${word}-${number}`;
  };
  function freePlace(width, height) {
    const heading = sheetWrap.querySelectorAll('thead th')[Math.min(currentSheetRange().right + 2, 26)];
    return {
      x: (heading?.offsetLeft ?? 400) + 12,
      y: Math.max(30, sheetWrap.scrollTop + 40),
      width: Math.round(width),
      height: Math.round(height)
    };
  }
  const change = (kind, id, changes, words) =>
    help.save(
      {
        [kind]: extras()[kind].map(item => (item.id === id ? { ...item, ...changes } : item))
      },
      words
    );
  const remove = (kind, id, words) => help.save({ [kind]: extras()[kind].filter(item => item.id !== id) }, words);
  const setPlace = (holder, { x, y, width, height }) =>
    Object.assign(holder.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${width}px`,
      height: `${height}px`
    });

  function floating(kind, item, { label, ratio, deleted, children, least = ratio ? [16, 16] : [120, 90] }) {
    const holder = make('div', {
      className: `sheet-object is-${kind}`,
      tabIndex: 0
    });
    holder.dataset.id = item.id;
    holder.setAttribute('role', 'group');
    holder.setAttribute('aria-label', `${label}. ${say('Arrow keys move it, Delete removes it.')}`);
    setPlace(holder, item.place);
    const corner = make('span', { className: 'sheet-chart-corner' });
    holder.append(...children, corner);
    holder.classList.toggle('is-chosen', chosen === item.id);
    holder.addEventListener('focusin', () => {
      chosen = item.id;
      sheetWrap.querySelectorAll('.sheet-object').forEach(other => other.classList.toggle('is-chosen', other === holder));
    });
    holder.addEventListener('keydown', event => {
      if (event.target !== holder || SHEET_TOOLS.isLocked()) return;
      const step = {
        ArrowLeft: [-10, 0],
        ArrowRight: [10, 0],
        ArrowUp: [0, -10],
        ArrowDown: [0, 10]
      }[event.key];
      if (event.key === 'Delete' || event.key === 'Backspace') remove(kind, item.id, deleted);
      else if (step)
        change(kind, item.id, {
          place: {
            ...item.place,
            x: Math.max(0, item.place.x + step[0]),
            y: Math.max(0, item.place.y + step[1])
          }
        });
      else return;
      event.preventDefault();
      event.stopPropagation();
      sheetWrap.querySelector(`.sheet-object[data-id="${item.id}"]`)?.focus({ preventScroll: true });
    });
    holder.addEventListener('pointerdown', event => drag(event, holder, kind, item, event.target === corner, ratio, least));
    return holder;
  }
  function drag(event, holder, kind, item, sizing, ratio, least) {
    if (event.button !== 0 || event.target.closest('button, input, select, textarea, label') || SHEET_TOOLS.isLocked()) return;
    event.preventDefault();
    holder.focus({ preventScroll: true });
    holder.setPointerCapture(event.pointerId);
    const zoom = (state.sheetZoom || 100) / 100;
    const place = { ...item.place };
    const follow = move => {
      const [right, down] = [(move.clientX - event.clientX) / zoom, (move.clientY - event.clientY) / zoom];
      if (!sizing)
        Object.assign(place, {
          x: Math.max(0, Math.round(item.place.x + right)),
          y: Math.max(0, Math.round(item.place.y + down))
        });
      else {
        place.width = Math.max(least[0], Math.round(item.place.width + right));
        // A picture keeps its shape. Hold Shift to stretch it.
        place.height =
          ratio && !move.shiftKey
            ? Math.max(least[1], Math.round((place.width * item.place.height) / item.place.width))
            : Math.max(least[1], Math.round(item.place.height + down));
      }
      setPlace(holder, place);
    };
    const finish = () => {
      holder.removeEventListener('pointermove', follow);
      if (JSON.stringify(place) !== JSON.stringify(item.place)) change(kind, item.id, { place });
    };
    holder.addEventListener('pointermove', follow);
    holder.addEventListener('pointerup', finish, { once: true });
    holder.addEventListener('pointercancel', finish, { once: true });
  }
  function moreButton(label, choices) {
    const more = make('button', {
      type: 'button',
      className: 'sheet-chart-more',
      title: label
    });
    more.setAttribute('aria-label', label);
    more.append(window.BrightdeskFrameIcons.createIcon('rename', 15));
    more.addEventListener('click', () => frame().menu(more, label, choices()));
    return more;
  }

  /* ---------- pictures ---------- */
  const KINDS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  const LARGEST = 1400;
  // Pictures are made smaller when they need to be, so the workbook stays quick to save.
  async function shrink(file) {
    if (!KINDS.includes(file.type)) throw new Error('Choose a PNG, JPEG, GIF or WebP picture.');
    if (file.size > 40 * 1024 * 1024) throw new Error('Choose a picture of at most 40 MB.');
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error('This picture could not be read. It may be damaged.');
    }
    const scale = Math.min(1, LARGEST / Math.max(bitmap.width, bitmap.height));
    const canvas = make('canvas', {
      width: Math.max(1, Math.round(bitmap.width * scale)),
      height: Math.max(1, Math.round(bitmap.height * scale))
    });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let src = canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.86);
    // A photo kept as PNG is very large. JPEG is much smaller, on white where it was clear.
    if (src.length > 1_200_000) {
      const paint = canvas.getContext('2d');
      paint.globalCompositeOperation = 'destination-over';
      paint.fillStyle = '#ffffff';
      paint.fillRect(0, 0, canvas.width, canvas.height);
      src = canvas.toDataURL('image/jpeg', 0.82);
    }
    return { src, width: canvas.width, height: canvas.height };
  }
  function checkRoom(src, except = null) {
    const used = activeDoc().worksheets.reduce((sum, sheet) => {
      const list = sheet.id === activeDoc().activeWorksheetId ? extras().pictures : sheet.extras?.pictures;
      return (
        sum +
        (list || [])
          .filter(picture => picture.id !== except || sheet.id !== activeDoc().activeWorksheetId)
          .reduce((all, picture) => all + picture.src.length, 0)
      );
    }, 0);
    if (used + src.length > window.BrightdeskSheetExtras.MOST_PICTURE)
      throw new Error('The pictures in this workbook would be too large together. Use a smaller picture, or take one out.');
  }
  async function putPicture(file) {
    try {
      const { src, width, height } = await shrink(file);
      checkRoom(src);
      const scale = Math.min(1, 360 / width, 300 / height);
      const id = freeId(extras().pictures, 'picture');
      chosen = id;
      const name = (file.name || 'Picture').replace(/\.\w+$/, '').slice(0, 255);
      help.save(
        {
          pictures: [
            ...(extras().pictures || []),
            {
              id,
              name,
              src,
              place: freePlace(Math.max(16, width * scale), Math.max(16, height * scale))
            }
          ]
        },
        'Picture added. Drag it to move it.'
      );
      sheetWrap.querySelector(`.sheet-object[data-id="${id}"]`)?.focus({ preventScroll: false });
    } catch (error) {
      setStatus(error.message);
    }
  }
  function choosePicture() {
    if (SHEET_TOOLS.isLocked()) return;
    const input = make('input', { type: 'file', accept: KINDS.join(',') });
    input.addEventListener('change', () => input.files[0] && void putPicture(input.files[0]));
    input.click();
  }
  async function describePicture(picture) {
    const words = await frame().ask('What is in the picture? (for people who cannot see it)', picture.name);
    if (words !== null) change('pictures', picture.id, { name: words.trim().slice(0, 255) }, 'Description saved');
  }
  function drawPicture(picture) {
    const image = make('img', {
      src: picture.src,
      alt: picture.name || 'Picture',
      draggable: false
    });
    const natural = () => {
      const scale = Math.min(1, 4000 / Math.max(image.naturalWidth, image.naturalHeight));
      change(
        'pictures',
        picture.id,
        {
          place: {
            ...picture.place,
            width: Math.round(image.naturalWidth * scale),
            height: Math.round(image.naturalHeight * scale)
          }
        },
        'Picture at its own size'
      );
    };
    const more = moreButton('Picture choices', () => [
      {
        caption: 'Describe the picture…',
        pick: () => void describePicture(picture)
      },
      { caption: 'Its own size', pick: natural },
      {
        caption: 'Bring to the front',
        pick: () =>
          help.save(
            {
              pictures: [...extras().pictures.filter(item => item.id !== picture.id), picture]
            },
            'Picture in front'
          )
      },
      {
        caption: 'Delete the picture',
        pick: () => remove('pictures', picture.id, 'Picture deleted')
      }
    ]);
    return floating('pictures', picture, {
      label: `${say('Picture')}: ${picture.name}`,
      ratio: true,
      deleted: 'Picture deleted',
      children: [image, more]
    });
  }
  const picturesForPaper = (isPrinted = () => true) =>
    (extras().pictures || []).filter(picture => isPrinted(picture.place)).map(picture => {
      const holder = make('figure', {}, [make('img', { src: picture.src, alt: picture.name })]);
      holder.style.width = `${picture.place.width}px`;
      return holder;
    });

  /* ---------- slicers ---------- */
  const filterState = () => sheetDataTools.normalizeAutoFilterState(activeDoc().autoFilter);
  const headingOf = column => String(cellNumeric(0, column) ?? '').trim() || `Column ${letter(column)}`;
  function addSlicer() {
    const width = (activeDoc().cells[0] || []).length;
    const columns = Array.from({ length: width }, (_, column) => column).filter(column => String(activeDoc().cells[0][column] ?? '').trim());
    if (!columns.length || activeDoc().cells.length < 2) {
      setStatus('A slicer needs a list with its headings in row 1.');
      return;
    }
    const taken = new Set((extras().slicers || []).map(slicer => slicer.column));
    const ticks = columns.map(column => {
      const input = make('input', {
        type: 'checkbox',
        checked: column === state.selectedCell.col && !taken.has(column),
        disabled: taken.has(column)
      });
      return {
        column,
        input,
        label: make('label', { className: 'sheet-tick' }, [input, headingOf(column)])
      };
    });
    frame().dialog({
      title: 'Insert slicers',
      content: [
        make('p', {
          text: 'A slicer has a button for everything in a column. Click one to see only those rows.'
        }),
        make(
          'div',
          { className: 'sheet-tick-list' },
          ticks.map(item => item.label)
        )
      ],
      action: 'Insert',
      onAction: help.trying(() => {
        const picked = ticks.filter(item => item.input.checked);
        if (!picked.length) return 'Tick at least one column.';
        const list = [...(extras().slicers || [])];
        const place = freePlace(180, 220);
        picked.forEach(({ column }, index) =>
          list.push({
            id: freeId(list, 'slicer'),
            column,
            place: { ...place, x: place.x + index * 192 }
          })
        );
        recordSheetHistory();
        activeDoc().autoFilter = sheetDataTools.setAutoFilterEnabled(filterState(), true);
        help.put({ slicers: list });
        setStatus('Slicer added. Hold Ctrl to choose more than one button.');
        return undefined;
      })
    });
  }
  function setFilter(next, words) {
    if (SHEET_TOOLS.isLocked()) {
      setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
      return;
    }
    recordSheetHistory();
    activeDoc().autoFilter = next;
    keepSelectedSheetCellVisible();
    persist();
    renderSheet();
    renderToolbar();
    setStatus(words);
  }
  function pickValue(column, value, several, all) {
    const now = filterState().filters[column];
    let next;
    if (several) {
      const set = new Set(now || all);
      if (set.has(value)) set.delete(value);
      else set.add(value);
      next = [...set];
    } else next = now?.length === 1 && now[0] === value ? [] : [value];
    const filter =
      next.length && next.length < all.length
        ? sheetDataTools.setColumnFilter(filterState(), column, next)
        : sheetDataTools.clearColumnFilter(filterState(), column);
    setFilter(sheetDataTools.setAutoFilterEnabled(filter, true), next.length === 1 ? `Only ${headingOf(column)}: ${value || say('(empty)')}` : 'Slicer changed');
  }
  function drawSlicer(slicer) {
    const { column } = slicer;
    const { cells } = activeDoc();
    const widest = cells.reduce((most, row) => Math.max(most, row.length), 0);
    const values =
      column < widest
        ? sheetDataTools.getUniqueColumnValues(cells, column, {
            resolveValue: resolveSheetFilterValue
          })
        : [];
    const now = filterState().filters[column];
    const others = sheetDataTools.clearColumnFilter(filterState(), column);
    const within = new Set(
      sheetDataTools
        .getVisibleRowIndexes(cells, others, {
          resolveValue: resolveSheetFilterValue
        })
        .slice(1)
        .map(row => String(resolveSheetFilterValue({ row, col: column }) ?? ''))
    );
    const full = values.filter(value => value !== '');
    const list = make('div', { className: 'sheet-slicer-list' });
    const shown =
      within.has('') &&
      full.length < values.length &&
      cells.slice(1).some((row, index) => row.some(Boolean) && String(resolveSheetFilterValue({ row: index + 1, col: column }) ?? '') === '')
        ? values
        : full;
    shown.slice(0, 500).forEach(value => {
      const button = make('button', {
        type: 'button',
        text: value || say('(empty)')
      });
      button.setAttribute('aria-pressed', String(!now || now.includes(value)));
      button.classList.toggle('is-away', !within.has(value));
      button.addEventListener('click', event => pickValue(column, value, event.ctrlKey || event.metaKey || event.shiftKey, values));
      list.append(button);
    });
    const clear = make('button', {
      type: 'button',
      className: 'sheet-slicer-clear',
      title: say('Show everything again'),
      disabled: !now
    });
    clear.setAttribute('aria-label', `${say('Show everything again')}: ${headingOf(column)}`);
    clear.append(window.BrightdeskFrameIcons.createIcon('clearFilter', 15));
    clear.addEventListener('click', () => setFilter(sheetDataTools.clearColumnFilter(filterState(), column), 'All rows are shown again'));
    const close = make('button', {
      type: 'button',
      className: 'sheet-slicer-clear',
      title: say('Take the slicer away')
    });
    close.setAttribute('aria-label', `${say('Take the slicer away')}: ${headingOf(column)}`);
    close.append(window.BrightdeskFrameIcons.createIcon('close', 13));
    close.addEventListener('click', () => remove('slicers', slicer.id, 'Slicer taken away. The filter stays.'));
    const head = make('div', { className: 'sheet-slicer-head' }, [make('strong', { text: headingOf(column) }), clear, close]);
    return floating('slicers', slicer, {
      label: `${say('Slicer')}: ${headingOf(column)}`,
      ratio: false,
      deleted: 'Slicer taken away. The filter stays.',
      children: [head, list]
    });
  }

  function placeObjects() {
    sheetWrap.querySelector('.sheet-objects')?.remove();
    const { pictures = [], slicers = [] } = extras();
    const others = SHEET_DRAW.objects();
    if (!pictures.length && !slicers.length && !others.length) return;
    const layer = make('div', { className: 'sheet-objects' }, [...pictures.map(drawPicture), ...slicers.map(drawSlicer), ...others]);
    sheetWrap.append(layer);
  }

  /* ---------- groups ---------- */
  const LINES = {
    row: ['top', 'bottom', 'rows'],
    column: ['left', 'right', 'columns']
  };
  const isLineHidden = (kind, line) => groups.isHidden(extras().groups, kind, line) || (kind === 'row' && Boolean(extras().hiddenRows?.includes(line)));
  function changeGroups(next, words) {
    help.save({ groups: next }, words);
    if (keepChosenInSight()) renderSheet();
  }
  // The chosen cell never stays inside a group that was closed.
  function keepChosenInSight() {
    const { row, col } = state.selectedCell;
    let [line, column] = [row, col];
    while (isLineHidden('row', line)) line += 1;
    while (isLineHidden('column', column)) column += 1;
    if (line === row && column === col) return false;
    state.selectedCell = { row: line, col: column };
    state.selectionAnchor = { row: line, col: column };
    state.selectedRange = null;
    return true;
  }
  const tryGroup = kind => {
    const problem = help.trying(() => {
      const range = currentSheetRange();
      const [from, to, word] = LINES[kind];
      changeGroups(
        groups.add(extras().groups, { kind, from: range[from], to: range[to] }),
        `Grouped ${range[to] - range[from] + 1} ${word}. Fold them away with the − beside them.`
      );
    })();
    if (problem) setStatus(problem);
  };
  const ungroup = kind => {
    const range = currentSheetRange();
    const [from, to, word] = LINES[kind];
    const next = groups.remove(extras().groups, kind, range[from], range[to]);
    if (next.length === (extras().groups || []).length) setStatus(`These ${word} are not in a group.`);
    else changeGroups(next, 'Group taken away');
  };
  const showDetail = closed => {
    const range = currentSheetRange();
    let next = extras().groups || [];
    for (const [kind, [from, to]] of Object.entries(LINES))
      next = groups.setWithin(next, kind, Math.max(0, range[from] - 1), range[to] + (closed ? 0 : 1), closed);
    changeGroups(next, closed ? 'Folded away' : 'Opened');
  };

  function outlineButton(text, label, action) {
    const button = make('button', {
      type: 'button',
      className: 'sheet-outline-button',
      text,
      tabIndex: -1,
      title: say(label)
    });
    button.setAttribute('aria-label', say(label));
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (SHEET_TOOLS.isLocked()) setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
      else action();
    });
    return button;
  }
  const STEP = 15;
  function placeGroups() {
    const list = extras().groups || [];
    if (!list.length) return;
    const table = sheetWrap.querySelector('.sheet');
    const headings = [...table.querySelectorAll('thead th')];
    const corner = headings[0];
    for (const kind of ['row', 'column']) {
      const levels = groups.deepest(list, kind);
      if (!levels) continue;
      const own = list.filter(group => group.kind === kind);
      const thOf = kind === 'row' ? line => table.querySelector(`tbody tr[data-row="${line}"] th`) : line => headings[line + 1];
      const room = levels * STEP + 3;
      if (kind === 'row') {
        corner.style.minWidth = `${40 + room}px`;
        table.querySelectorAll('tbody th').forEach(th => (th.style.paddingLeft = `${room}px`));
      } else headings.forEach(th => (th.style.paddingTop = `${room}px`));
      for (const group of own) {
        const level = groups.depth(list, group) - 1;
        if (!group.closed) {
          for (let line = group.from; line <= group.to; line += 1) {
            const bar = make('span', {
              className: `sheet-outline-bar is-${kind}${line === group.from ? ' is-first' : ''}`
            });
            bar.style[kind === 'row' ? 'left' : 'top'] = `${level * STEP + 8}px`;
            const th = thOf(line);
            if (!th) break;
            th.append(bar);
          }
        }
        // The button is on the line after the group, as in other programs.
        const place = thOf(group.to + 1);
        if (!place) continue;
        const words = `${group.closed ? 'Open' : 'Fold away'} ${LINES[kind][2]} ${kind === 'row' ? `${group.from + 1} to ${group.to + 1}` : `${letter(group.from)} to ${letter(group.to)}`}`;
        const button = outlineButton(group.closed ? '+' : '−', words, () =>
          changeGroups(groups.toggle(extras().groups, kind, group.from, group.to), group.closed ? 'Opened' : 'Folded away')
        );
        button.style[kind === 'row' ? 'left' : 'top'] = `${level * STEP + 2}px`;
        button.classList.add(`is-${kind}`);
        place.append(button);
      }
      const all = make('span', {
        className: `sheet-outline-levels is-${kind}`
      });
      for (let level = 1; level <= levels + 1; level += 1)
        all.append(
          outlineButton(String(level), `Show ${LINES[kind][2]} up to level ${level}`, () =>
            changeGroups(groups.showLevel(extras().groups, kind, level), `Level ${level} shown`)
          )
        );
      corner.append(all);
    }
    const hidden = headings.map((_, index) => index > 0 && groups.isHidden(list, 'column', index - 1));
    if (!hidden.some(Boolean)) return;
    [headings, ...[...table.querySelectorAll('tbody tr')].map(line => [...line.cells])].forEach(line =>
      line.forEach((cell, index) => hidden[index] && (cell.hidden = true))
    );
  }
  // The next cell that can be seen, when moving would end inside a closed group.
  function stepOver(from, to) {
    const spot = { ...to };
    for (const [kind, part] of [
      ['row', 'row'],
      ['column', 'col']
    ]) {
      const way = spot[part] < from[part] ? -1 : 1;
      while (spot[part] >= 0 && isLineHidden(kind, spot[part])) spot[part] += way;
      if (spot[part] < 0) spot[part] = from[part];
    }
    return spot;
  }
  function shownRows(rows) {
    const hidden = new Set(extras().hiddenRows);
    return extras().groups?.length || hidden.size ? rows.filter(row => !hidden.has(row) && !groups.isHidden(extras().groups, 'row', row)) : rows;
  }

  /* ---------- how formulas are joined ---------- */
  let arrows = [];
  let arrowSheet = null;
  const sheetNow = () => activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId);
  const library = () => activeDoc().formulaDefinitions;
  const isSame = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
  const keyOf = arrow => JSON.stringify([arrow.sheet, arrow.from, arrow.to]);
  const sheetsNow = () => activeDoc().worksheets.map(sheet => (sheet.id === activeDoc().activeWorksheetId ? { ...sheet, cells: activeDoc().cells } : sheet));
  const isError = (row, col) => /^#[A-Z0-9/]+[!?]?$/.test(String(cellNumeric(row, col) ?? ''));

  function cellsBefore({ row, col }) {
    const own = sheetNow().name;
    return trace.used(activeDoc().cells[row]?.[col], own, library()).map(({ sheet, range }) => ({
      from: range,
      sheet: isSame(sheet, own) ? null : sheet,
      to: { row, col }
    }));
  }
  function cellsAfter({ row, col }) {
    const own = sheetNow().name;
    const from = { top: row, left: col, bottom: row, right: col };
    return trace.usedBy(sheetsNow(), activeDoc().activeWorksheetId, row, col, library()).map(place =>
      isSame(place.sheet, own)
        ? { from, sheet: null, to: { row: place.row, col: place.col } }
        : {
            from,
            sheet: null,
            to: null,
            away: `${place.sheet}!${help.nameOf(place.row, place.col)}`
          }
    );
  }
  const formulasIn = range => {
    const found = [];
    const { cells } = activeDoc();
    for (let row = range.top; row <= Math.min(range.bottom, cells.length - 1) && found.length < 200; row += 1)
      for (let col = range.left; col <= Math.min(range.right, cells[row].length - 1); col += 1)
        if (String(cells[row][col]).startsWith('=')) found.push({ row, col });
    return found;
  };
  // Each press goes one step further from the chosen cell.
  function showMore(before) {
    if (arrowSheet !== activeDoc().activeWorksheetId) arrows = [];
    arrowSheet = activeDoc().activeWorksheetId;
    const known = new Set(arrows.map(keyOf));
    let edge = [{ ...state.selectedCell }];
    const seen = new Set(edge.map(({ row, col }) => `${row}:${col}`));
    while (edge.length) {
      const found = edge.flatMap(before ? cellsBefore : cellsAfter);
      const fresh = found.filter(arrow => !known.has(keyOf(arrow)));
      if (fresh.length) {
        arrows.push(...fresh.slice(0, 500));
        placeArrows();
        const away = fresh.flatMap(arrow => (arrow.sheet ? [`${arrow.sheet}!${help.nameRange(arrow.from)}`] : arrow.away ? [arrow.away] : []));
        setStatus(
          away.length
            ? `Also on another sheet: ${away.slice(0, 4).join(', ')}`
            : `${fresh.length} arrow${fresh.length === 1 ? '' : 's'} added. Press again to go further.`
        );
        renderToolbar();
        return;
      }
      edge = found
        .flatMap(arrow => (before ? (arrow.sheet ? [] : formulasIn(arrow.from)) : arrow.to ? [arrow.to] : []))
        .filter(({ row, col }) => {
          const key = `${row}:${col}`;
          return seen.has(key) ? false : seen.add(key);
        });
    }
    const place = help.nameOf(state.selectedCell.row, state.selectedCell.col);
    if (known.size) setStatus('There is nothing further.');
    else setStatus(before ? `${place} has no formula that uses other cells.` : `No formula uses ${place}.`);
  }
  // Goes back along the formulas to where a mistake starts.
  function showMistake() {
    const start = { ...state.selectedCell };
    if (!withSheetCalculator(() => isError(start.row, start.col))) {
      setStatus('Choose a cell that shows a mistake, such as #DIV/0!.');
      return;
    }
    arrows = [];
    arrowSheet = activeDoc().activeWorksheetId;
    const seen = new Set();
    const last = withSheetCalculator(() => {
      let now = start;
      for (;;) {
        seen.add(`${now.row}:${now.col}`);
        const way = cellsBefore(now)
          .filter(arrow => !arrow.sheet)
          .flatMap(arrow => {
            for (let row = arrow.from.top; row <= Math.min(arrow.from.bottom, activeDoc().cells.length - 1); row += 1)
              for (let col = arrow.from.left; col <= Math.min(arrow.from.right, activeDoc().cells[row].length - 1); col += 1)
                if (!seen.has(`${row}:${col}`) && isError(row, col)) return [{ arrow, next: { row, col } }];
            return [];
          })[0];
        if (!way) return now;
        arrows.push({
          ...way.arrow,
          from: {
            top: way.next.row,
            left: way.next.col,
            bottom: way.next.row,
            right: way.next.col
          }
        });
        now = way.next;
      }
    });
    if (!arrows.length) arrows.push(...cellsBefore(start));
    placeArrows();
    renderToolbar();
    setStatus(
      last.row === start.row && last.col === start.col ? 'The mistake starts in this cell.' : `The mistake starts in ${help.nameOf(last.row, last.col)}.`
    );
  }
  function clearArrows() {
    arrows = [];
    placeArrows();
    renderToolbar();
  }
  function placeArrows() {
    sheetWrap.querySelector('.sheet-arrows')?.remove();
    if (arrowSheet !== activeDoc().activeWorksheetId) arrows = [];
    if (!arrows.length) return;
    const table = sheetWrap.querySelector('.sheet');
    const cellAt = (row, col) => {
      bringSheetLines([row]);
      return table.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`)?.parentElement;
    };
    const ns = 'http://www.w3.org/2000/svg';
    const shape = (tag, attributes) => {
      const part = document.createElementNS(ns, tag);
      Object.entries(attributes).forEach(([key, value]) => part.setAttribute(key, String(value)));
      return part;
    };
    const svg = shape('svg', {
      class: 'sheet-arrows',
      width: table.offsetWidth,
      height: table.offsetHeight,
      'aria-hidden': 'true'
    });
    const head = shape('marker', {
      id: 'sheet-arrow-head',
      viewBox: '0 0 8 8',
      refX: 7,
      refY: 4,
      markerWidth: 8,
      markerHeight: 8,
      orient: 'auto-start-reverse'
    });
    head.append(shape('path', { d: 'M0 0L8 4L0 8Z', class: 'sheet-arrow-tip' }));
    svg.append(head);
    const middle = cell => [cell.offsetLeft + Math.min(cell.offsetWidth / 2, 18), cell.offsetTop + cell.offsetHeight / 2];
    withSheetCalculator(() => {
      for (const { from, to, sheet, away } of arrows) {
        const start = sheet ? null : cellAt(from.top, from.left);
        const end = to && cellAt(to.row, to.col);
        if (!sheet && !away && (!start || !end)) continue;
        const wrong = !sheet && start && from.top === from.bottom && from.left === from.right && isError(from.top, from.left);
        const look = wrong ? 'is-wrong' : '';
        if (sheet || away) {
          const [x, y] = middle(sheet ? end : start);
          const [x2, y2] = [Math.max(46, x - 34), Math.max(26, y - 26)];
          svg.append(
            shape('rect', {
              x: x2 - 7,
              y: y2 - 6,
              width: 14,
              height: 12,
              rx: 2,
              class: 'is-away'
            })
          );
          svg.append(
            shape('path', {
              d: sheet ? `M${x2} ${y2}L${x} ${y}` : `M${x} ${y}L${x2} ${y2}`,
              class: 'is-away',
              'marker-end': 'url(#sheet-arrow-head)'
            })
          );
          continue;
        }
        const last = cellAt(Math.min(from.bottom, activeDoc().cells.length - 1), Math.min(from.right, 25)) || start;
        if (last !== start)
          svg.append(
            shape('rect', {
              x: start.offsetLeft,
              y: start.offsetTop,
              width: last.offsetLeft + last.offsetWidth - start.offsetLeft,
              height: last.offsetTop + last.offsetHeight - start.offsetTop,
              class: `is-range ${look}`
            })
          );
        const [[x1, y1], [x2, y2]] = [middle(start), middle(end)];
        svg.append(
          shape('circle', { cx: x1, cy: y1, r: 3, class: look }),
          shape('path', {
            d: `M${x1} ${y1}L${x2} ${y2}`,
            class: look,
            'marker-end': 'url(#sheet-arrow-head)'
          })
        );
      }
    });
    sheetWrap.append(svg);
  }

  /* ---------- drawing ---------- */
  function placeAll() {
    placeGroups();
    placeObjects();
    placeArrows();
  }
  // Only what follows the numbers is drawn again after a change.
  function refresh() {
    if (extras().slicers?.length && !sheetWrap.querySelector('.sheet-objects')?.contains(document.activeElement)) placeObjects();
    if (arrows.length) placeArrows();
  }

  /* ---------- buttons ---------- */
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const small = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'small', action, ...more });
  const both = (button, title, action) =>
    frame().menu(button, title, [
      { caption: 'Rows', pick: () => action('row') },
      { caption: 'Columns', pick: () => action('column') }
    ]);
  const buttons = {
    insert(toolbar) {
      const group = frame().group(toolbar, 'Pictures and filters');
      large(group, 'picture', 'Picture', choosePicture, {
        hint: 'Put a picture from this computer on the sheet'
      });
      large(group, 'slicer', 'Slicer', addSlicer, {
        hint: 'Buttons that filter a list'
      });
      SHEET_DRAW.buttons.timeline(group);
      SHEET_DRAW.buttons.insert(toolbar);
    },
    outline(toolbar) {
      const outline = frame().group(toolbar, 'Outline');
      const place = frame().stack(outline);
      small(place, 'groupLines', 'Group', button => both(button, 'Group', tryGroup), {
        menu: true,
        hint: 'Group the chosen rows or columns, so they can fold away'
      });
      small(place, 'ungroupLines', 'Ungroup', button => both(button, 'Ungroup', ungroup), { menu: true });
      small(
        place,
        'foldLines',
        'Fold and open',
        button =>
          frame().menu(button, 'Fold and open', [
            {
              caption: 'Fold away the chosen groups',
              pick: () => showDetail(true)
            },
            {
              caption: 'Open the chosen groups',
              pick: () => showDetail(false)
            },
            { caption: 'Fold everything away', pick: () => foldAll(1) },
            { caption: 'Open everything', pick: () => foldAll(9) }
          ]),
        { menu: true, disabled: !extras().groups?.length }
      );
      SHEET_ANALYSIS.buttons.outline(outline);
    },
    trace(toolbar) {
      const check = frame().group(toolbar, 'Check formulas');
      const place = frame().stack(check);
      small(place, 'traceBack', 'Cells it uses', () => showMore(true), {
        hint: 'Arrows from the cells this formula uses. Press again to go further back.'
      });
      small(place, 'traceOn', 'Cells that use it', () => showMore(false), {
        hint: 'Arrows to the formulas that use this cell. Press again to go further.'
      });
      small(
        place,
        'eraser',
        'Mistakes and arrows',
        button =>
          frame().menu(button, 'Mistakes and arrows', [
            { caption: 'Find where this mistake starts', pick: showMistake },
            { caption: 'Remove the arrows', pick: clearArrows }
          ]),
        { menu: true }
      );
      SHEET_ANALYSIS.buttons.check(check);
    }
  };
  function foldAll(level) {
    let next = extras().groups || [];
    for (const kind of Object.keys(LINES)) next = groups.showLevel(next, kind, level);
    changeGroups(next, level === 1 ? 'Everything is folded away' : 'Everything is open');
  }

  return Object.freeze({
    parts: Object.freeze({ floating, freeId, freePlace, change, remove, moreButton }),
    buttons,
    placeAll,
    refresh,
    picturesForPaper,
    putPicture,
    choosePicture,
    addSlicer,
    shownRows,
    stepOver,
    tryGroup,
    ungroup,
    showMore,
    showMistake,
    clearArrows
  });
})();
