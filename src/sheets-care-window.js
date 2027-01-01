// Links in cells, formula checking, the accessibility checker, saved views and files with a password.
/* global SHEET_DATA, SHEET_TOOLS, $, state, activeDoc, applySheetZoom, cellFormatting, runsAfterCellLook, cellNumeric, cellRaw, exportPayload, jumpToSheetCell, letter, persist, recordSheetHistory, renderSheet, renderToolbar, resetSheetSelection, setCell, setStatus, sheetFormulaContext, sheetNavigation, sheetWrap, withSheetCalculator, workbookModel */
/* exported SHEET_CARE */

const SHEET_CARE = (() => {
  const links = window.BrightdeskSheetLinks;
  const checker = window.BrightdeskSheetChecker;
  const access = window.BrightdeskSheetAccessibility;
  const model = window.BrightdeskSheetExtras;
  const help = SHEET_TOOLS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const extras = () => activeDoc().extras || {};
  const many = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const mayChange = () => {
    if (!SHEET_TOOLS.isLocked()) return true;
    setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
    return false;
  };
  function button(caption, action, label) {
    const made = make('button', { type: 'button', text: caption });
    if (label) made.setAttribute('aria-label', label);
    made.addEventListener('click', action);
    return made;
  }
  function goTo(sheetId, address) {
    const doc = activeDoc();
    if (sheetId !== doc.activeWorksheetId) {
      workbookModel.activateWorksheet(doc, sheetId);
      resetSheetSelection();
      persist();
      renderSheet();
      renderToolbar();
    }
    if (address) jumpToSheetCell(address);
  }

  /* ---------- links ---------- */
  const known = () => ({
    sheets: activeDoc().worksheets.map(sheet => sheet.name),
    names: (activeDoc().formulaDefinitions?.namedRanges || []).map(item => item.name)
  });
  const answerAt = address => {
    const { row, col } = sheetNavigation.parseCellAddress(address);
    return cellNumeric(row, col);
  };
  function linkAt(row, col) {
    const kept = extras().links?.[help.nameOf(row, col)];
    if (kept) return kept;
    const raw = String(cellRaw(row, col) ?? '');
    if (!/^=\s*HYPERLINK\(/i.test(raw)) return null;
    try {
      return {
        to: links.read(
          withSheetCalculator(() => links.ofFormula(raw, answerAt)),
          known()
        ),
        isFormula: true
      };
    } catch {
      return null;
    }
  }
  async function openLink({ to }) {
    if (!to.startsWith('#')) {
      try {
        await window.brightdesk.openExternal(to);
        setStatus(`Opened ${links.describe(to)}`);
      } catch (error) {
        setStatus(`The link could not be opened: ${error.message}`);
      }
      return;
    }
    const place = links.placeOf(to);
    if (place.name) {
      if (!SHEET_DATA.goToName(place.name)) setStatus(`The name “${place.name}” is not in this workbook any more.`);
      return;
    }
    const sheet = place.sheet
      ? activeDoc().worksheets.find(item => item.name.toLocaleLowerCase() === place.sheet.toLocaleLowerCase())
      : { id: activeDoc().activeWorksheetId };
    if (!sheet) setStatus(`The sheet “${place.sheet}” is not in this workbook any more.`);
    else goTo(sheet.id, place.cell);
  }
  function openHere() {
    const link = linkAt(state.selectedCell.row, state.selectedCell.col);
    if (link) void openLink(link);
    else setStatus('There is no link in this cell.');
  }
  function removeLink() {
    if (!mayChange()) return;
    const rest = { ...extras().links };
    delete rest[help.nameOf(state.selectedCell.row, state.selectedCell.col)];
    help.save({ links: rest }, 'The link is gone. The words stay.');
  }
  function linkDialog() {
    if (!mayChange()) return;
    const { row, col } = state.selectedCell;
    const address = help.nameOf(row, col);
    const raw = String(cellRaw(row, col) ?? '');
    if (linkAt(row, col)?.isFormula) {
      setStatus('This link comes from a formula. Change the formula to change the link.');
      return;
    }
    const now = extras().links?.[address];
    const isFormula = raw.startsWith('=');
    const shown = help.field('Words to show', raw, {
      maxLength: 32767,
      disabled: isFormula
    });
    const to = help.field('Web address, email address or place in this workbook', now ? links.describe(now.to) : '', { maxLength: 2048 });
    const tip = help.field('Words when someone points at it (if you like)', now?.tip || '', { maxLength: 255 });
    const box = frame().dialog({
      title: now ? 'Change the link' : 'Link',
      content: [
        shown.label,
        to.label,
        make('p', {
          className: 'bd-note',
          text: 'For example example.com, ann@example.com, B5 or Costs!B5. A web page opens in your own browser.'
        }),
        tip.label
      ],
      action: now ? 'Change' : 'Add',
      onAction: help.trying(() => {
        const target = links.read(to.input.value, known());
        recordSheetHistory();
        sheetNavigation.ensureCellExists(activeDoc().cells, row, col);
        if (!isFormula) activeDoc().cells[row][col] = shown.input.value.trim() || links.describe(target);
        help.put({
          links: {
            ...extras().links,
            [address]: {
              to: target,
              ...(tip.input.value.trim() ? { tip: tip.input.value.trim() } : {})
            }
          }
        });
        setStatus(`${address} is a link now. Hold Ctrl or Command and click to open it.`);
      })
    });
    if (now) {
      const remove = button('Remove link', () => {
        box.close();
        removeLink();
      });
      box.querySelector('.bd-dialog-buttons').prepend(remove);
    }
    (raw ? to : shown).input.focus();
  }
  function placeLinks() {
    sheetWrap.querySelectorAll('input.grid-cell').forEach(input => {
      const link = linkAt(Number(input.dataset.row), Number(input.dataset.col));
      input.classList.toggle('is-link', Boolean(link));
      if (!link) return;
      if (!input.title) input.title = link.tip || links.describe(link.to);
      if (!input.hasAttribute('aria-description')) input.setAttribute('aria-description', `${window.BrightdeskWindowWords.say('Link')}: ${links.describe(link.to)}`);
    });
  }
  // The small card below a chosen cell with a link.
  let card = null;
  function hideCard() {
    card?.remove();
    card = null;
  }
  function showCard() {
    hideCard();
    const { row, col } = state.selectedCell;
    const { top, bottom, left, right } = help.chosen();
    const link = top === bottom && left === right && linkAt(row, col);
    const input = link && sheetWrap.querySelector(`input.grid-cell[data-row="${row}"][data-col="${col}"]`);
    if (!input) return;
    const open = button(links.describe(link.to), () => void openLink(link), `${window.BrightdeskWindowWords.say('Open')}: ${links.describe(link.to)}`);
    open.className = 'sheet-link-open';
    card = make('div', { className: 'sheet-link-card' }, [open, ...(link.isFormula ? [] : [button('Change', linkDialog), button('Remove', removeLink)])]);
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Link in this cell');
    // The cell keeps the keyboard.
    card.addEventListener('mousedown', event => event.preventDefault());
    document.body.append(card);
    const box = input.getBoundingClientRect();
    const size = card.getBoundingClientRect();
    const wrap = sheetWrap.getBoundingClientRect();
    if (box.bottom < wrap.top || box.top > wrap.bottom) return hideCard();
    const below = box.bottom + 4;
    card.style.left = `${Math.max(8, Math.min(box.left, innerWidth - size.width - 8))}px`;
    card.style.top = `${below + size.height > innerHeight - 8 ? box.top - size.height - 4 : below}px`;
  }

  /* ---------- the list beside the sheet ---------- */
  let panel = null;
  let panelKind = null;
  const sheetsNow = () =>
    activeDoc().worksheets.map(sheet =>
      sheet.id === activeDoc().activeWorksheetId
        ? {
            ...sheet,
            cells: activeDoc().cells,
            styles: activeDoc().styles,
            tables: activeDoc().tables,
            extras: activeDoc().extras
          }
        : sheet
    );
  const KINDS = {
    formulas: {
      title: 'Error checking',
      about: 'Mistakes in the formulas and amounts of this sheet.',
      right: 'Nothing to put right on this sheet.',
      find: findMistakes
    },
    access: {
      title: 'Accessibility',
      about: 'What some people could not see, read or use in this workbook.',
      right: 'Nothing found. People can read and use this workbook.',
      find: findBarriers
    }
  };
  function closePanel() {
    panel?.remove();
    panel = null;
    panelKind = null;
    renderToolbar();
  }
  function showPanel(kind) {
    if (panelKind === kind) {
      closePanel();
      return;
    }
    panel?.remove();
    panelKind = kind;
    const { title, about } = KINDS[kind];
    const close = button('', closePanel, `Close: ${title}`);
    close.append(frame().icon('close', 14));
    panel = make('aside', { className: 'sheet-care' }, [
      make('header', {}, [make('h2', { text: title }), close]),
      make('p', { className: 'bd-note', text: about }),
      make('p', { className: 'sheet-care-count' }),
      make('ol', { className: 'sheet-care-list' })
    ]);
    panel.setAttribute('aria-label', title);
    panel.querySelector('.sheet-care-count').setAttribute('role', 'status');
    document.body.append(panel);
    drawPanel();
    renderToolbar();
  }
  function drawPanel() {
    if (!panel) return;
    const { find, right } = KINDS[panelKind];
    const found = find();
    const count = panel.querySelector('.sheet-care-count');
    const words = found.length ? `${many(found.length, 'thing')} to look at` : right;
    if (count.textContent !== words) count.textContent = words;
    panel.querySelector('.sheet-care-list').replaceChildren(
      ...found.slice(0, 200).map(({ place, problem, why, go, fixes }) => {
        const where = button(place, go, `Go to ${place}`);
        where.className = 'sheet-care-place';
        return make('li', {}, [
          where,
          make('strong', { text: problem }),
          make('p', { text: why }),
          make(
            'div',
            { className: 'sheet-care-fixes' },
            fixes.map(([caption, action]) =>
              button(
                caption,
                () => {
                  go();
                  if (action !== go && mayChange()) action();
                },
                `${caption}, ${place}`
              )
            )
          )
        ]);
      })
    );
  }

  /* ---------- formulas ---------- */
  function findMistakes() {
    const { cells, activeWorksheetId } = activeDoc();
    const found = withSheetCalculator(() =>
      checker.check(cells, {
        valueAt: cellNumeric,
        ignored: extras().ignored || []
      })
    );
    return found.map(({ row, col, kind, problem, why, fix }) => {
      const address = help.nameOf(row, col);
      const put = () => {
        setCell(row, col, fix);
        renderSheet();
        renderToolbar();
        setStatus(`${address} is put right`);
      };
      return {
        place: address,
        problem,
        why,
        go: () => goTo(activeWorksheetId, address),
        fixes: [
          ...(fix ? [[kind === 'words' ? `Make it ${fix}` : `Use ${fix}`, put]] : []),
          ['Leave it', () => help.save({ ignored: [...(extras().ignored || []), address] }, `${address} stays as it is`)]
        ]
      };
    });
  }

  /* ---------- accessibility ---------- */
  function askWords(title, caption, value, put) {
    const words = help.field(caption, value, { maxLength: 255 });
    frame().dialog({
      title,
      content: [words.label],
      action: 'Save',
      onAction: help.trying(() => {
        if (!words.input.value.trim()) return 'Write a few words.';
        put(words.input.value.trim());
      })
    });
    words.input.select();
  }
  const changeOne = (part, id, changes) => extras()[part].map(item => (item.id === id ? { ...item, ...changes } : item));
  function fixesFor({ kind, id, cell }, sheet) {
    if (kind === 'name')
      return [
        [
          'Give it a name',
          () =>
            askWords('Name of this sheet', 'Name', sheet.name, name => {
              recordSheetHistory();
              workbookModel.renameWorksheet(activeDoc(), sheet.id, name);
              persist();
              renderSheet();
              renderToolbar();
            })
        ]
      ];
    if (kind === 'picture')
      return [
        [
          'Describe it',
          () =>
            askWords('What does this picture show?', 'Description', '', name =>
              help.save({ pictures: changeOne('pictures', id, { name }) }, 'The picture has a description')
            )
        ]
      ];
    if (kind === 'chart')
      return [
        [
          'Add a title',
          () => askWords('Title of this chart', 'Title', '', title => help.save({ charts: changeOne('charts', id, { title }) }, 'The chart has a title'))
        ]
      ];
    if (kind === 'link') return [['Change the words', linkDialog]];
    const { row, col } = sheetNavigation.parseCellAddress(cell);
    const one = { top: row, left: col, bottom: row, right: col };
    if (kind === 'merged') return [['Split the cells', () => help.save({ merges: model.split(extras().merges, one) }, 'The cells are split')]];
    if (kind === 'icons')
      return [
        [
          'Show the numbers',
          () =>
            help.save(
              {
                rules: extras().rules.map(rule => (rule.type === 'icons' && model.holds(rule.range, row, col) ? { ...rule, only: false } : rule))
              },
              'The numbers are shown beside the icons'
            )
        ]
      ];
    return [
      [
        'Make the words clear',
        () => {
          recordSheetHistory();
          const { color, ...style } = activeDoc().styles[cell];
          // Without a fill the cell goes back to its usual colour, which is right in light and dark.
          activeDoc().styles = {
            ...activeDoc().styles,
            [cell]: style.fill ? { ...style, color: cellFormatting.textColourOn(style.fill) } : style
          };
          // The new colour reaches every word in the cell.
          const nextExtras = runsAfterCellLook(one, ['color'], activeDoc().styles);
          if (nextExtras) activeDoc().extras = nextExtras;
          persist();
          renderSheet();
          renderToolbar();
        }
      ]
    ];
  }
  function findBarriers() {
    const sheets = sheetsNow().filter(sheet => !sheet.hidden);
    return sheets.flatMap(sheet =>
      access.check(sheet, sheets.length).map(item => {
        const object = item.id && [...(sheet.extras.pictures || []), ...(sheet.extras.charts || [])].find(({ id }) => id === item.id);
        const go = () => {
          goTo(sheet.id, item.cell);
          if (object) sheetWrap.querySelector(`[data-id="${CSS.escape(item.id)}"]`)?.scrollIntoView({ block: 'center', inline: 'center' });
        };
        return {
          place: item.cell ? `${sheet.name} ${item.cell}` : sheet.name,
          problem: item.problem,
          why: item.why,
          go,
          fixes: fixesFor(item, sheet)
        };
      })
    );
  }

  /* ---------- saved views ---------- */
  const viewsNow = () => sheetsNow().flatMap(sheet => (sheet.extras?.views || []).map(view => ({ sheet, view })));
  function showView({ sheet, view }) {
    goTo(sheet.id);
    const doc = activeDoc();
    recordSheetHistory();
    doc.autoFilter = {
      enabled: view.filter.enabled,
      filters: structuredClone(view.filter.filters)
    };
    state.sheetZoom = Math.max(70, Math.min(160, view.zoom));
    help.put(Object.fromEntries(model.VIEW_PARTS.map(part => [part, view.parts[part] && structuredClone(view.parts[part])])));
    applySheetZoom();
    if (view.cell) jumpToSheetCell(view.cell);
    setStatus(`This is the view “${view.name}”`);
  }
  function saveView() {
    const name = help.field('Name', '', { maxLength: 100 });
    frame().dialog({
      title: 'Save this view',
      content: [
        name.label,
        make('p', {
          className: 'bd-note',
          text: 'Keeps the filter, hidden rows, groups, frozen lines, zoom, page settings and the chosen cell of this sheet, so you can come back to them. The numbers are not part of a view.'
        })
      ],
      action: 'Save',
      onAction: help.trying(() => {
        const called = name.input.value.trim();
        if (!called) return 'Give this view a name.';
        const { enabled = false, filters = {} } = activeDoc().autoFilter || {};
        const view = {
          name: called,
          zoom: state.sheetZoom,
          cell: help.nameOf(state.selectedCell.row, state.selectedCell.col),
          filter: { enabled, filters: structuredClone(filters) },
          parts: Object.fromEntries(model.VIEW_PARTS.filter(part => extras()[part]).map(part => [part, structuredClone(extras()[part])]))
        };
        const rest = (extras().views || []).filter(other => other.name.toLocaleLowerCase() !== called.toLocaleLowerCase());
        help.save({ views: [...rest, view] }, `The view “${called}” is saved`);
      })
    });
    name.input.focus();
  }
  function forgetView() {
    const views = extras().views || [];
    const which = help.picker(
      'View',
      views.map((view, at) => [at, view.name]),
      0
    );
    frame().dialog({
      title: 'Delete a view',
      content: [
        which.label,
        make('p', {
          className: 'bd-note',
          text: 'Only the view goes. Everything on the sheet stays.'
        })
      ],
      action: 'Delete',
      onAction: () => help.save({ views: views.filter((_, at) => at !== Number(which.input.value)) }, 'The view is gone')
    });
  }
  function viewMenu(from) {
    const all = viewsNow();
    const isSeveral = activeDoc().worksheets.length > 1;
    frame().menu(from, 'Saved views', [
      ...all.map(item => ({
        caption: isSeveral ? `${item.view.name} (${item.sheet.name})` : item.view.name,
        pick: () => showView(item)
      })),
      { caption: 'Save this view…', pick: saveView },
      ...(extras().views?.length ? [{ caption: 'Delete a view…', pick: forgetView }] : [])
    ]);
  }

  /* ---------- files with a password ---------- */
  const secret = caption => help.field(caption, '', { type: 'password', autocomplete: 'off' });
  function askPassword({ name, wrong }) {
    return new Promise(resolve => {
      const { input, label } = secret('Password');
      let answer = null;
      const box = frame().dialog({
        title: 'This file has a password',
        content: [
          make('p', {
            text: wrong ? `That is not the password of “${name}”. Try again. Capital letters count.` : `Type the password of “${name}” to open it.`
          }),
          label
        ],
        action: 'Open',
        onAction: () => {
          if (!input.value) return 'Type the password.';
          answer = input.value;
        }
      });
      box.addEventListener('close', () => resolve(answer));
      input.focus();
    });
  }
  // Asks for the password until the file opens, or until the person stops.
  async function unlocked(given) {
    let data = given;
    while (data?.locked) {
      const password = await askPassword(data);
      if (password === null) return null;
      data = await window.brightdesk.unlockFile(password);
    }
    return data;
  }
  function passwordDialog() {
    const first = secret('Password');
    const second = secret('The same password again');
    const kind = help.picker(
      'File',
      [
        ['xlsx', 'Excel workbook'],
        ['bdesk', 'Brightdesk file (keeps everything)']
      ],
      'xlsx'
    );
    frame().dialog({
      title: 'Save a file with a password',
      content: [
        kind.label,
        first.label,
        second.label,
        make('p', {
          className: 'bd-note',
          text: 'Keep the password somewhere safe. Nobody can open the file without it, and Brightdesk cannot find it for you. The workbook you are working on here stays as it is, without a password.'
        })
      ],
      action: 'Save',
      onAction: () => {
        if (!first.input.value) return 'Type a password.';
        if (first.input.value.length > 255) return 'A password has up to 255 letters.';
        if (first.input.value !== second.input.value) return 'The two passwords are not the same.';
        void saveLocked(kind.input.value, first.input.value);
      }
    });
    first.input.focus();
  }
  async function saveLocked(kind, password) {
    try {
      persist();
      const result =
        kind === 'xlsx'
          ? await window.brightdesk.exportFile(exportPayload(), password)
          : await window.brightdesk.saveProject({ title: $('doc-title').value, docs: state.docs }, password);
      if (!result?.canceled) setStatus('The file is saved with a password');
    } catch (error) {
      setStatus(`The file could not be saved: ${error.message}`);
    }
  }

  /* ---------- drawing and buttons ---------- */
  function placeAll() {
    placeLinks();
    drawPanel();
  }
  function begin() {
    sheetWrap.addEventListener(
      'click',
      event => {
        if (!event.ctrlKey && !event.metaKey) return;
        const input = event.target.closest?.('input.grid-cell');
        const link = input && linkAt(Number(input.dataset.row), Number(input.dataset.col));
        if (link) void openLink(link);
      },
      true
    );
    sheetWrap.addEventListener('scroll', hideCard, { passive: true });
    sheetWrap.addEventListener('input', hideCard);
  }
  const large = (place, icon, caption, action, more = {}) => frame().tool(place, { icon, caption, size: 'large', action, ...more });
  const buttons = {
    link(toolbar) {
      const { row, col } = state.selectedCell;
      large(frame().group(toolbar, 'Links'), 'link', 'Link', linkDialog, {
        pressed: Boolean(linkAt(row, col)),
        hint: 'Link this cell to a web page, an email address or a place in the workbook'
      });
    },
    check(place) {
      frame().tool(place, {
        icon: 'findMistakes',
        caption: 'Error checking',
        size: 'small',
        action: () => showPanel('formulas'),
        pressed: panelKind === 'formulas',
        hint: 'Find mistakes in formulas, and amounts that are only words'
      });
    },
    access(toolbar) {
      large(frame().group(toolbar, 'Accessibility'), 'accessibility', 'Check', () => showPanel('access'), {
        pressed: panelKind === 'access',
        hint: 'Find what some people could not see, read or use'
      });
    },
    views(toolbar) {
      large(frame().group(toolbar, 'Views'), 'savedViews', 'Saved views', viewMenu, {
        menu: true,
        hint: 'Keep the filter, hidden rows, zoom and page settings of this sheet, and come back to them'
      });
    }
  };

  return Object.freeze({
    begin,
    buttons,
    placeAll,
    placeLinks,
    refresh: drawPanel,
    afterChoosing: showCard,
    linkAt,
    linkDialog,
    openHere,
    unlocked,
    passwordDialog
  });
})();
