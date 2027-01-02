// Shapes, text boxes, diagrams, controls, timelines and themes in the Sheets window.
/* global SHEET_OBJECTS, SHEET_TOOLS, activeDoc, cellFormatting, cellNumeric, cellRaw, jumpToSheetCell, persist, recordSheetHistory, refreshSheetValues, renderSheet, renderToolbar, setCell, setStatus, sheetNavigation, sheetWrap, state, withSheetCalculator */
/* exported SHEET_DRAW */

const SHEET_DRAW = (() => {
  const say = text => window.BrightdeskWindowWords.say(text);
  const library = window.BrightdeskShapeLibrary;
  const shapes = window.BrightdeskSheetShapes;
  const controls = window.BrightdeskSheetControls;
  const timeline = window.BrightdeskSheetTimeline;
  const themes = window.BrightdeskSheetThemes;
  const help = SHEET_TOOLS.parts;
  const { floating, freeId, freePlace, change, remove, moreButton } = SHEET_OBJECTS.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const extras = () => activeDoc().extras || {};
  const note = text => make('p', { className: 'bd-note', text });
  const themeNow = () => themes.of(activeDoc().theme);
  const mayChange = () => {
    if (!SHEET_TOOLS.isLocked()) return true;
    setStatus('This sheet is protected. Turn protection off on the Review tab to change it.');
    return false;
  };
  const svgOf = markup => document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true);
  function tick(caption, checked, act = () => {}) {
    const input = make('input', { type: 'checkbox', checked });
    input.addEventListener('change', act);
    return {
      input,
      label: make('label', { className: 'sheet-tick' }, [input, caption])
    };
  }
  function button(caption, action, label) {
    const made = make('button', { type: 'button', text: caption });
    if (label) made.setAttribute('aria-label', label);
    made.addEventListener('click', action);
    return made;
  }
  // Leaves out Cancel where the only other button closes the window.
  function onlyClose(box) {
    box.querySelector('.bd-dialog-buttons button').remove();
    return box;
  }
  // Beside everything that is filled in.
  function besideCells(width, height) {
    const last = activeDoc().cells.reduce(
      (most, row) =>
        Math.max(
          most,
          row.findLastIndex(value => value !== '')
        ),
      0
    );
    const heading = sheetWrap.querySelectorAll('thead th')[last + 2];
    return { x: (heading?.offsetLeft ?? 400) + 12, y: 34, width, height };
  }
  function add(kind, item, width, height, words) {
    const list = extras()[kind] || [];
    const id = freeId(list, kind.slice(0, -1));
    const made = { id, ...item, place: kind === 'timelines' ? besideCells(width, height) : freePlace(width, height) };
    help.save({ [kind]: [...list, made] }, words);
    const holder = sheetWrap.querySelector(`.sheet-object.is-${kind}[data-id="${id}"]`);
    holder?.focus({ preventScroll: true });
    holder?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return made;
  }

  /* ---------- shapes ---------- */
  // The drawing, with its words as real text on top.
  function figureOf(item) {
    const { svg, texts } = shapes.draw(item);
    return [
      svgOf(svg),
      ...texts.map(({ x, y, width, height, rotation, text, size, align, bold, side, ink }) => {
        const words = make('div', { className: `sheet-shape-words is-${side}` }, [make('span', { text })]);
        Object.assign(words.style, {
          left: `${x}px`,
          top: `${y}px`,
          width: `${width}px`,
          height: `${height}px`,
          transform: rotation ? `rotate(${rotation}deg)` : '',
          color: ink,
          fontSize: `${(size * 4) / 3}px`,
          fontWeight: bold ? '700' : '',
          textAlign: align
        });
        return words;
      })
    ];
  }
  function chooseForm(then) {
    const { colours } = themeNow();
    const place = make('div', { className: 'sheet-shape-gallery' });
    const search = help.field('Search', '');
    const box = frame().dialog({
      title: 'Shapes',
      content: [search.label, place],
      action: 'Close',
      onAction: () => {}
    });
    const draw = () => {
      const words = search.input.value.trim().toLowerCase();
      place.replaceChildren(
        ...library.GROUPS.flatMap(group => {
          // A shape is found by its name in the chosen language and by its English name.
          const shown = word => window.BrightdeskWindowWords.say(word);
          const names = library.names(group).filter(name => `${name} ${group}\n${shown(name)} ${shown(group)}`.toLowerCase().includes(words));
          if (!names.length) return [];
          const list = make(
            'div',
            { className: 'sheet-shape-list' },
            names.map(name => {
              const one = make('button', { type: 'button', title: name });
              one.setAttribute('aria-label', name);
              one.append(
                svgOf(
                  library.draw(name, {
                    width: 34,
                    height: 28,
                    fill: '#dfe7fb',
                    line: colours[0],
                    weight: 1.5
                  })
                )
              );
              one.addEventListener('click', () => {
                box.close();
                then(name);
              });
              return one;
            })
          );
          return [make('h3', { text: group }), list];
        })
      );
      if (!place.childElementCount) place.append(note('No shape has that name.'));
    };
    search.input.addEventListener('input', draw);
    onlyClose(box).classList.add('sheet-wide-dialog');
    draw();
    search.input.focus();
  }
  function addShape() {
    if (!mayChange()) return;
    chooseForm(form => {
      const [colour] = themeNow().colours;
      const isLine = library.get(form).open === true;
      add(
        'shapes',
        {
          kind: 'shape',
          form,
          text: '',
          fill: isLine ? null : themes.pale(colour),
          line: colour,
          ink: '#1F1F24',
          size: 14,
          align: 'center'
        },
        170,
        isLine ? 80 : 110,
        `${form} added. Double-click it to write in it.`
      );
    });
  }
  function addTextBox() {
    if (!mayChange()) return;
    const made = add(
      'shapes',
      {
        kind: 'shape',
        form: 'Rectangle',
        text: 'Write here',
        fill: '#FFFFFF',
        line: '#8D93A1',
        ink: '#1F1F24',
        size: 12,
        align: 'left',
        top: true
      },
      220,
      90,
      'Text box added'
    );
    writeIn(made.id);
  }
  // Writing happens right in the shape.
  function writeIn(id) {
    const item = (extras().shapes || []).find(one => one.id === id);
    const holder = sheetWrap.querySelector(`.sheet-object.is-shapes[data-id="${id}"]`);
    if (!item || !holder || !mayChange()) return;
    if (item.kind === 'diagram') {
      diagramDialog(item);
      return;
    }
    const area = make('textarea', {
      className: 'sheet-shape-writing',
      value: item.text,
      maxLength: 4000
    });
    area.setAttribute('aria-label', 'Words in this shape');
    Object.assign(area.style, {
      color: item.ink,
      backgroundColor: item.fill || '#FFFFFF',
      fontSize: `${(item.size * 4) / 3}px`,
      textAlign: item.align,
      fontWeight: item.bold ? '700' : ''
    });
    let isDone = false;
    const finish = keep => {
      if (isDone) return;
      isDone = true;
      area.remove();
      if (keep && area.value !== item.text) change('shapes', id, { text: area.value }, 'Words saved');
    };
    area.addEventListener('blur', () => finish(true));
    area.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key !== 'Escape') return;
      finish(true);
      sheetWrap.querySelector(`.sheet-object.is-shapes[data-id="${id}"]`)?.focus({ preventScroll: true });
    });
    holder.append(area);
    area.focus({ preventScroll: true });
    area.select();
  }
  function colourField(caption, value, mayBeNone) {
    const input = make('input', {
      type: 'color',
      value: (value || '#ffffff').toLowerCase()
    });
    const none = mayBeNone ? tick('None', value === null) : null;
    input.addEventListener('input', () => none && (none.input.checked = false));
    return {
      label: make('div', { className: 'sheet-colour-line' }, [make('label', {}, [caption, input]), ...(none ? [none.label] : [])]),
      value: () => (none?.input.checked ? null : input.value.toUpperCase())
    };
  }
  function lookDialog(item) {
    const fill = colourField('Fill', item.fill, true);
    const line = colourField('Line', item.line, true);
    const ink = colourField('Words', item.ink, false);
    const size = help.field('Size of the words', String(item.size), {
      type: 'number',
      min: 6,
      max: 96
    });
    const align = help.picker(
      'Words stand',
      [
        ['left', 'Left'],
        ['center', 'In the middle'],
        ['right', 'Right']
      ],
      item.align
    );
    const bold = tick('Bold', item.bold === true);
    const top = tick('Words at the top', item.top === true);
    frame().dialog({
      title: 'Look of the shape',
      content: [fill.label, line.label, ink.label, size.label, align.label, bold.label, top.label],
      action: 'Change',
      onAction: help.trying(() => {
        const points = Number(size.input.value);
        if (!Number.isInteger(points) || points < 6 || points > 96) return 'Choose a size from 6 to 96.';
        change(
          'shapes',
          item.id,
          {
            fill: fill.value(),
            line: line.value(),
            ink: ink.value(),
            size: points,
            align: align.input.value,
            bold: bold.input.checked,
            top: top.input.checked
          },
          'The shape is changed'
        );
        return undefined;
      })
    });
  }
  function reorder(id, toFront) {
    const list = extras().shapes;
    const item = list.find(one => one.id === id);
    const rest = list.filter(one => one.id !== id);
    help.save({ shapes: toFront ? [...rest, item] : [item, ...rest] }, toFront ? 'In front of the others' : 'Behind the others');
  }
  function copyShape({ id, ...item }) {
    const { x, y, width, height } = item.place;
    const list = extras().shapes;
    help.save(
      {
        shapes: [
          ...list,
          {
            ...item,
            id: freeId(list, 'shape'),
            place: { x: x + 24, y: y + 24, width, height }
          }
        ]
      },
      'Copied'
    );
  }
  function drawShape(item) {
    const isDiagram = item.kind === 'diagram';
    const name = isDiagram ? 'Diagram' : item.form;
    const more = moreButton(`${name}: choices`, () => [
      {
        caption: isDiagram ? 'Change the diagram…' : 'Write in it',
        pick: () => writeIn(item.id)
      },
      ...(isDiagram
        ? []
        : [
            { caption: 'Look…', pick: () => lookDialog(item) },
            {
              caption: 'Another shape…',
              pick: () => chooseForm(form => change('shapes', item.id, { form, ...(library.get(form).open ? { fill: null } : {}) }, 'Another shape'))
            }
          ]),
      { caption: 'Copy it', pick: () => copyShape(item) },
      { caption: 'To the front', pick: () => reorder(item.id, true) },
      { caption: 'To the back', pick: () => reorder(item.id, false) },
      {
        caption: 'Delete',
        pick: () => remove('shapes', item.id, `${name} deleted`)
      }
    ]);
    const words = isDiagram ? item.words.replace(/\s+/g, ' ') : item.text;
    const holder = floating('shapes', item, {
      label: `${say(name)}${words ? `: ${words.slice(0, 120)}` : ''}`,
      ratio: false,
      least: [8, 8],
      deleted: `${name} deleted`,
      children: [...figureOf(item), more]
    });
    holder.addEventListener('dblclick', event => !event.target.closest('button') && writeIn(item.id));
    holder.addEventListener('keydown', event => {
      if (event.target !== holder || !['Enter', 'F2'].includes(event.key)) return;
      event.preventDefault();
      writeIn(item.id);
    });
    return holder;
  }

  /* ---------- diagrams ---------- */
  function diagramDialog(old) {
    if (!mayChange()) return;
    const kind = help.picker('Kind', shapes.DIAGRAMS, old?.type || 'process');
    const words = make('textarea', {
      rows: 8,
      value: old?.words || shapes.startOf('process')
    });
    const colour = colourField('Colour', old?.colour || themeNow().colours[0], false);
    const many = tick('Every part its own colour', old?.many === true, () => draw());
    const shown = make('div', { className: 'sheet-diagram-shown' });
    let isTouched = Boolean(old);
    const item = () =>
      shapes.clean({
        kind: 'diagram',
        type: kind.input.value,
        words: words.value,
        colour: colour.value(),
        many: many.input.checked
      });
    function draw() {
      const made = item();
      shown.replaceChildren(...(made ? figureOf({ ...made, place: { width: 430, height: 270 } }) : [note('Write at least one line.')]));
    }
    kind.input.addEventListener('change', () => {
      // Words of the person stay. The example goes with the kind.
      if (!isTouched) words.value = shapes.startOf(kind.input.value);
      draw();
    });
    words.addEventListener('input', () => {
      isTouched = true;
      draw();
    });
    words.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      words.setRangeText('\t', words.selectionStart, words.selectionEnd, 'end');
      words.dispatchEvent(new Event('input'));
    });
    colour.label.addEventListener('input', draw);
    const box = frame().dialog({
      title: old ? 'Change the diagram' : 'Diagram',
      content: [
        make('div', { className: 'sheet-data-sides' }, [
          make('div', {}, [
            kind.label,
            make('label', {}, ['One line for each part', words]),
            note('A line that begins with Tab goes under the one above it. Shift+Tab leaves this box.'),
            colour.label,
            many.label
          ]),
          shown
        ])
      ],
      action: old ? 'Change' : 'Insert',
      onAction: help.trying(() => {
        const made = item();
        if (!made) return 'Write at least one line, and at most 60.';
        if (old) change('shapes', old.id, { many: false, ...made }, 'The diagram is changed');
        else add('shapes', made, 480, 300, 'Diagram added. Double-click it to change it.');
        return undefined;
      })
    });
    box.classList.add('sheet-wide-dialog');
    draw();
  }

  /* ---------- controls ---------- */
  let updates = [];
  const readLink = link => {
    if (!link) return '';
    const { row, col } = sheetNavigation.parseCellAddress(link.split(':')[0]);
    return cellNumeric(row, col);
  };
  function write(pairs) {
    try {
      pairs.forEach(([address, value]) => {
        const { row, col } = sheetNavigation.parseCellAddress(address);
        sheetNavigation.ensureCellExists(activeDoc().cells, row, col);
        setCell(row, col, value);
      });
    } finally {
      refreshSheetValues();
      renderToolbar();
    }
  }
  function partsOfControl(item) {
    const { kind, caption, link } = item;
    const put = value => link && write([[link, String(value)]]);
    const named = element => {
      element.setAttribute('aria-label', caption || say(`Cell ${link}`));
      return element;
    };
    const label = caption && kind !== 'button' && kind !== 'tick' ? [make('span', { className: 'sheet-control-name', text: caption })] : [];
    if (kind === 'button') {
      const press = button(caption || 'Button', () => {
        if (item.action === 'go') {
          if (link) jumpToSheetCell(link);
          return;
        }
        try {
          write(controls.press(item, readLink, new Date()));
        } catch (error) {
          setStatus(error.message);
        }
      });
      press.className = 'sheet-control-button';
      return { parts: [press], update: () => {} };
    }
    if (kind === 'spinner') {
      const shown = make('output');
      const go = way => put(controls.step(item, readLink(link), way));
      const [less, more] = [button('', () => go(-1), `${caption || link}: less`), button('', () => go(1), `${caption || link}: more`)];
      less.append(frame().icon('minus', 14));
      more.append(frame().icon('plus', 14));
      return {
        parts: [...label, less, shown, more],
        update: () => (shown.textContent = String(readLink(link) ?? ''))
      };
    }
    if (kind === 'slider') {
      const input = named(
        make('input', {
          type: 'range',
          min: item.low,
          max: item.high,
          step: item.step
        })
      );
      const shown = make('output');
      input.addEventListener('input', () => (shown.textContent = input.value));
      input.addEventListener('change', () => put(input.value));
      const update = () => {
        const now = readLink(link);
        input.value = typeof now === 'number' ? now : item.low;
        shown.textContent = String(now ?? '');
      };
      return { parts: [...label, input, shown], update };
    }
    if (kind === 'tick') {
      const box = tick(caption, false, () => put(box.input.checked ? 'TRUE' : 'FALSE'));
      if (!caption) named(box.input);
      const update = () => {
        const now = readLink(link);
        box.input.checked = now === true || /^true$/i.test(String(now));
      };
      return { parts: [box.label], update };
    }
    const same = choice => String(readLink(link) ?? '') === choice || String(cellRawAt(link)) === choice;
    if (kind === 'choices') {
      const inputs = item.choices.map(choice => {
        const input = make('input', {
          type: 'radio',
          name: `sheet-${item.id}`,
          value: choice
        });
        input.addEventListener('change', () => put(choice));
        return input;
      });
      const group = named(
        make(
          'div',
          { className: 'sheet-control-choices' },
          inputs.map(input => make('label', { className: 'sheet-tick' }, [input, input.value]))
        )
      );
      group.setAttribute('role', 'radiogroup');
      return {
        parts: [...label, group],
        update: () => inputs.forEach(input => (input.checked = same(input.value)))
      };
    }
    const select = named(make('select'));
    select.append(new Option('', ''), ...item.choices.map(choice => new Option(choice, choice)));
    select.addEventListener('change', () => put(select.value));
    return {
      parts: [...label, select],
      update: () => (select.value = item.choices.find(same) || '')
    };
  }
  function cellRawAt(link) {
    if (!link) return '';
    const { row, col } = sheetNavigation.parseCellAddress(link);
    return cellRaw(row, col) ?? '';
  }
  function drawControl(item) {
    const { parts, update } = partsOfControl(item);
    const more = moreButton('Choices for this control', () => [
      { caption: 'Change it…', pick: () => controlDialog(item) },
      {
        caption: 'Delete',
        pick: () => remove('controls', item.id, 'The control is gone. The cell stays.')
      }
    ]);
    const grip = make('span', {
      className: 'sheet-control-grip',
      title: 'Drag to move'
    });
    updates.push(update);
    const holder = floating('controls', item, {
      label: `${say(controls.KINDS.find(([id]) => id === item.kind)[1])} ${item.caption}: ${item.link ? say(`Cell ${item.link}`) : say('No cell is chosen')}`,
      ratio: false,
      least: [40, 26],
      deleted: 'The control is gone. The cell stays.',
      children: [grip, make('div', { className: `sheet-control is-${item.kind}` }, parts), more]
    });
    holder.classList.toggle('has-no-cell', !item.link);
    return holder;
  }
  const SIZES = {
    button: [130, 36],
    spinner: [210, 38],
    slider: [280, 38],
    tick: [170, 34],
    choices: [180, 120],
    list: [230, 38]
  };
  function controlDialog(old, wanted = 'button') {
    if (!mayChange()) return;
    const kind = help.picker('Kind', controls.KINDS, old?.kind || wanted);
    const caption = help.field('Name', old?.caption || '', { maxLength: 100 });
    const link = help.field('Cell', old ? old.link : help.nameOf(state.selectedCell.row, state.selectedCell.col));
    const action = help.picker('When it is pressed', controls.ACTIONS, old?.action || 'add');
    const value = help.field('What to put in the cell', old?.value || '', {
      maxLength: 1000
    });
    const low = help.field('Lowest', String(old?.low ?? 0));
    const high = help.field('Highest', String(old?.high ?? 100));
    const step = help.field('Step', String(old?.step ?? 1));
    const choices = make('textarea', {
      rows: 4,
      value: (old?.choices || ['Yes', 'No', 'Maybe']).join('\n')
    });
    const choicesLabel = make('label', {}, ['Choices, one on each line', choices]);
    const draw = () => {
      const [now, act] = [kind.input.value, action.input.value];
      const isNumber = ['spinner', 'slider'].includes(now);
      action.label.hidden = now !== 'button';
      value.label.hidden = now !== 'button' || act !== 'set';
      step.label.hidden = !isNumber && !(now === 'button' && act === 'add');
      low.label.hidden = !isNumber;
      high.label.hidden = !isNumber;
      choicesLabel.hidden = !['choices', 'list'].includes(now);
    };
    kind.input.addEventListener('change', draw);
    action.input.addEventListener('change', draw);
    draw();
    const numberIn = field => {
      const number = window.BrightdeskFormula.textToNumber(field.input.value.trim()) ?? Number(field.input.value);
      if (!field.input.value.trim() || !Number.isFinite(number)) throw new Error('Write numbers for the step, the lowest and the highest.');
      return number;
    };
    frame().dialog({
      title: old ? 'Change the control' : 'Control',
      content: [
        kind.label,
        caption.label,
        link.label,
        action.label,
        value.label,
        low.label,
        high.label,
        step.label,
        choicesLabel,
        note('A control changes its cell when someone uses it. Formulas can use that cell.')
      ],
      action: old ? 'Change' : 'Insert',
      onAction: help.trying(() => {
        const now = kind.input.value;
        const isNumber = ['spinner', 'slider'].includes(now);
        const isClear = now === 'button' && action.input.value === 'clear';
        const range = help.readRange(link.input.value);
        const isOne = range.top === range.bottom && range.left === range.right;
        if (!isOne && !isClear) return 'Write one cell, such as B2.';
        const given = {
          kind: now,
          caption: caption.input.value.trim(),
          link: help.nameRange(range),
          action: action.input.value,
          value: value.input.value,
          step: isNumber || (now === 'button' && action.input.value === 'add') ? numberIn(step) : 1,
          ...(isNumber ? { low: numberIn(low), high: numberIn(high) } : {}),
          choices: choices.value
            .split('\n')
            .map(choice => choice.trim())
            .filter(Boolean)
        };
        if (isNumber && !(given.high > given.low && given.step > 0)) return 'The highest must be more than the lowest, and the step more than 0.';
        const made = controls.clean(given);
        if (!made) return 'Write at least one choice.';
        if (old)
          help.save(
            {
              controls: extras().controls.map(item => (item.id === old.id ? { id: old.id, ...made, place: old.place } : item))
            },
            'The control is changed'
          );
        else {
          const [width, height] = SIZES[now];
          add('controls', made, width, now === 'choices' ? Math.min(400, 30 + made.choices.length * 24) : height, 'Control added');
        }
        return undefined;
      })
    });
    caption.input.focus();
  }

  /* ---------- timelines ---------- */
  const showDay = serial =>
    new Date((serial - 25569) * 86400000).toLocaleDateString(undefined, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  function addTimeline() {
    if (!mayChange()) return;
    const source = SHEET_TOOLS.pivotSource();
    if (!source) {
      setStatus('A timeline belongs to a PivotTable. Open the sheet with the PivotTable first.');
      return;
    }
    const { rows, isDate } = source;
    const columns = rows[0].map((name, at) => [at, String(name || `Column ${at + 1}`)]).filter(([at]) => isDate(at));
    if (!columns.length) {
      setStatus('The list of this PivotTable has no column with dates.');
      return;
    }
    const column = help.picker('Dates', columns, columns[0][0]);
    const level = help.picker('In', timeline.LEVELS, 'months');
    frame().dialog({
      title: 'Timeline',
      content: [column.label, level.label, note('Click a time to see only that in the PivotTable. Hold Shift to choose up to another one.')],
      action: 'Insert',
      onAction: help.trying(() => {
        const at = Number(column.input.value);
        timeline.periods(
          rows.slice(1).map(row => row[at]),
          level.input.value
        );
        add('timelines', { column: at, level: level.input.value }, 520, 132, 'Timeline added');
        return undefined;
      })
    });
  }
  function drawTimeline(item) {
    const source = SHEET_TOOLS.pivotSource();
    const name = String(source?.rows[0][item.column] || 'Dates');
    const hasTime = item.from !== undefined;
    const update = (changes, words) =>
      SHEET_TOOLS.refreshPivot(
        {
          timelines: extras().timelines.map(one => (one.id === item.id ? { ...one, ...changes } : one))
        },
        words
      );
    const list = make('div', { className: 'sheet-timeline-list' });
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', `${say('Timeline')}: ${name}`);
    let periods = [];
    try {
      periods = source
        ? timeline.periods(
            source.rows.slice(1).map(row => row[item.column]),
            item.level
          )
        : [];
      if (!source) list.append(note('The list of this PivotTable is gone.'));
    } catch (error) {
      list.append(note(error.message));
    }
    let last = null;
    periods.forEach(period => {
      const { name: caption, under, from, to, used } = period;
      const one = button(caption, event => {
        if (!mayChange()) return;
        const isLonger = event.shiftKey && hasTime;
        const isOnly = item.from === from && item.to === to;
        if (isOnly) update({ from: undefined, to: undefined }, 'All dates are shown again');
        else {
          const time = isLonger ? { from: Math.min(item.from, from), to: Math.max(item.to, to) } : { from, to };
          update(time, `Only ${showDay(time.from)} to ${showDay(time.to)}`);
        }
        sheetWrap.querySelector(`.is-timelines[data-id="${item.id}"] button[data-from="${from}"]`)?.focus({ preventScroll: true });
      });
      one.dataset.from = from;
      one.setAttribute('aria-label', `${caption} ${under}`.trim());
      one.setAttribute('aria-pressed', String(!hasTime || (from >= item.from && to <= item.to)));
      one.classList.toggle('is-away', !used);
      if (under !== last) one.dataset.under = under;
      last = under;
      list.append(one);
    });
    const levels = timeline.LEVELS.map(([id, caption]) => [id, say(caption)]);
    const level = help.picker('', levels, item.level);
    level.input.setAttribute('aria-label', `${levels.map(([, caption]) => caption).join(', ')}: ${name}`);
    level.input.addEventListener('change', () => change('timelines', item.id, { level: level.input.value }, 'Timeline changed'));
    const small = (icon, caption, act, disabled = false) => {
      const one = make('button', {
        type: 'button',
        className: 'sheet-slicer-clear',
        title: say(caption),
        disabled
      });
      one.setAttribute('aria-label', `${say(caption)}: ${name}`);
      one.append(window.BrightdeskFrameIcons.createIcon(icon, 14));
      one.addEventListener('click', act);
      return one;
    };
    const gone = 'Timeline taken away. All dates are shown again.';
    const head = make('div', { className: 'sheet-slicer-head' }, [
      make('strong', { text: name }),
      make('span', {
        className: 'sheet-timeline-now',
        text: hasTime ? `${showDay(item.from)} – ${showDay(item.to)}` : say('All dates')
      }),
      level.input,
      small('clearFilter', 'Show all dates again', () => update({ from: undefined, to: undefined }, 'All dates are shown again'), !hasTime),
      small(
        'close',
        'Take the timeline away',
        () =>
          mayChange() &&
          SHEET_TOOLS.refreshPivot(
            {
              timelines: extras().timelines.filter(one => one.id !== item.id)
            },
            gone
          )
      )
    ]);
    return floating('timelines', item, {
      label: `${say('Timeline')}: ${name}`,
      ratio: false,
      least: [260, 110],
      deleted: gone,
      children: [head, list]
    });
  }

  /* ---------- themes ---------- */
  function showTheme() {
    const { theme } = activeDoc();
    const root = document.documentElement;
    const isOwn = themes.has(theme) && theme !== 'brightdesk';
    root.classList.toggle('has-sheet-theme', isOwn);
    const { colours, font } = themes.of(theme);
    colours.forEach((colour, at) => {
      root.style.setProperty(`--theme-${at + 1}`, colour);
      root.style.setProperty(`--theme-dark-${at + 1}`, themes.onDark(colour));
    });
    root.style.setProperty('--theme-font', font);
  }
  function applyTheme(id) {
    const doc = activeDoc();
    const before = themes.has(doc.theme) ? doc.theme : 'brightdesk';
    if (id === before) return;
    if (doc.worksheets.some(sheet => (sheet.id === doc.activeWorksheetId ? extras() : sheet.extras || {}).locked)) {
      setStatus('A sheet in this workbook is protected. Turn protection off on the Review tab first.');
      return;
    }
    recordSheetHistory('workbook');
    for (const part of [doc, ...doc.worksheets]) {
      part.styles = themes.recolour(part.styles, before, id);
      if (part.extras?.shapes)
        part.extras = {
          ...part.extras,
          shapes: themes.recolourShapes(part.extras.shapes, before, id)
        };
    }
    if (id === 'brightdesk') delete doc.theme;
    else doc.theme = id;
    persist();
    renderSheet();
    renderToolbar();
    setStatus(`The workbook has the theme ${themes.of(id).name}. Colours you chose yourself stay.`);
  }
  function chooseTheme() {
    const now = themes.has(activeDoc().theme) ? activeDoc().theme : 'brightdesk';
    const list = make(
      'div',
      { className: 'sheet-theme-list' },
      Object.entries(themes.THEMES).map(([id, { name, colours, heading, font }]) => {
        const words = make('span', {
          className: 'sheet-theme-name',
          text: name
        });
        Object.assign(words.style, {
          color: heading.ink,
          backgroundColor: heading.fill,
          fontFamily: font
        });
        const bars = make(
          'span',
          { className: 'sheet-theme-bars' },
          colours.slice(0, 6).map((colour, at) => {
            const bar = make('span');
            Object.assign(bar.style, {
              backgroundColor: colour,
              height: `${[60, 85, 45, 100, 70, 55][at]}%`
            });
            return bar;
          })
        );
        const one = make('button', { type: 'button' }, [words, bars]);
        one.setAttribute('aria-pressed', String(id === now));
        one.addEventListener('click', () => {
          box.close();
          applyTheme(id);
        });
        return one;
      })
    );
    const box = frame().dialog({
      title: 'Themes',
      content: [
        note(
          'Changes the colours of charts, headings, tables and shapes, and the usual font, in the whole workbook. Colours you chose yourself stay as they are.'
        ),
        list
      ],
      action: 'Close',
      onAction: () => {}
    });
    onlyClose(box);
  }

  /* ---------- on the sheet, on paper and in the ribbon ---------- */
  function objects() {
    updates = [];
    const { shapes: drawn = [], controls: used = [], timelines = [] } = extras();
    const made = [...drawn.map(drawShape), ...used.map(drawControl), ...timelines.map(drawTimeline)];
    if (updates.length) withSheetCalculator(() => updates.forEach(update => update()));
    return made;
  }
  const shapesForPaper = (isPrinted = () => true) =>
    (extras().shapes || []).filter(item => isPrinted(item.place)).map(item => {
      const holder = make('figure', { className: 'sheet-paper-shape' }, figureOf(item));
      Object.assign(holder.style, {
        width: `${item.place.width}px`,
        height: `${item.place.height}px`
      });
      return holder;
    });
  const large = (place, icon, caption, action, hint) => frame().tool(place, { icon, caption, size: 'large', action, hint });
  const buttons = {
    insert(toolbar) {
      const group = frame().group(toolbar, 'Drawing');
      large(group, 'shapes', 'Shapes', addShape, 'More than 150 shapes, lines and arrows');
      large(group, 'textBox', 'Text box', addTextBox, 'Words anywhere on the sheet');
      large(group, 'diagram', 'Diagram', () => diagramDialog(), 'Steps, cycles, organisation charts and more from a list of words');
      large(frame().group(toolbar, 'Controls'), 'controls', 'Control', () => controlDialog(), 'Buttons, spinners, sliders and lists that change a cell');
    },
    timeline: place => large(place, 'timeline', 'Timeline', addTimeline, 'Choose the dates a PivotTable shows'),
    theme: place => large(place, 'theme', 'Themes', chooseTheme, 'Colours and a font for the whole workbook')
  };
  const refresh = () => updates.forEach(update => update());

  return Object.freeze({
    buttons,
    objects,
    refresh,
    showTheme,
    shapesForPaper,
    addShape,
    addTextBox,
    diagramDialog,
    controlDialog,
    addTimeline,
    chooseTheme,
    applyTheme
  });
})();
