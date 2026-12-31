// The windows of the Data Analysis tools, and of making one table out of several sheets or files.
/* global SHEET_ANALYSIS, SHEET_CARE, SHEET_DATA, SHEET_TOOLS, activeDoc, setStatus */
/* exported SHEET_STUDY */

const SHEET_STUDY = (() => {
  const stats = window.BrightdeskSheetStatistics;
  const joins = window.BrightdeskSheetJoins;
  const engine = window.BrightdeskFormula;
  const help = SHEET_TOOLS.parts;
  const { makeSheet, readBlock, placeOf } = SHEET_ANALYSIS.parts;
  const { previewOf, tick } = SHEET_DATA.parts;
  const frame = () => window.BrightdeskFrame;
  const make = (...given) => frame().make(...given);
  const note = text => make('p', { className: 'bd-note', text });
  const isBlank = value => value === '' || value === null || value === undefined;
  const say = text => window.BrightdeskWindowWords.say(text);
  // The name of a column is the person's own word, so it stays as it was typed, even when it is 'Mean' or 'Count'.
  const own = text => ({ own: text, toString: () => text });
  // These words mean something else in other parts of the window, so here they are looked up by a clearer name.
  const CLEARER = {
    Range: 'Largest minus smallest',
    Column: 'Column name',
    Row: 'Row number',
    Group: 'Group name',
    Rows: 'Between rows',
    Columns: 'Between columns',
    Together: 'Rows and columns together',
    Within: 'Within groups',
    Error: 'Left over',
    Start: 'Starting value',
    More: 'More than that',
    Wave: 'Wave number'
  };
  // What is written in a cell of the answer. English keeps its own word.
  function inLanguage(value) {
    if (value?.own !== undefined) return value.own;
    if (typeof value !== 'string') return value;
    const clearer = CLEARER[value];
    if (!clearer) return say(value);
    const shown = say(clearer);
    return shown === clearer ? value : shown;
  }
  // The sheet is called after the tool, without the explanation behind the colon.
  const sheetNameOf = title =>
    say(title)
      .replace(/\s*(?:[:\uFF1A\u1366\u17D6]|- ).*$/, '')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31);
  const tidy = value => (typeof value === 'number' ? Number(value.toPrecision(10)) : value);
  const numberIn = ({ input }, what) => {
    const value = engine.textToNumber(input.value.trim()) ?? Number(input.value);
    if (!input.value.trim() || !Number.isFinite(value)) throw new Error(`Write a number for “${say(what)}”.`);
    return value;
  };
  const chosenSheet = () => activeDoc().worksheets.find(sheet => sheet.id === activeDoc().activeWorksheetId);
  const writeSheet = name => (/^[A-Za-z_]\w*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

  /* ---------- Data Analysis ---------- */
  // Every column with its name and its numbers. `isAligned`: the rows belong together, so a gap would mix them up.
  function columnsOf(text, hasNames, isAligned) {
    const place = placeOf(text);
    const block = readBlock(place);
    const names = hasNames ? block.shift() : [];
    const first = place.range.top + Number(hasNames);
    return Array.from({ length: place.range.right - place.range.left + 1 }, (_, at) => {
      const letters = help.nameOf(0, place.range.left + at).replace(/\d+/, '');
      const values = [];
      block.forEach((row, down) => {
        if (typeof row[at] === 'number') values.push(row[at]);
        else if (!isBlank(row[at]) || isAligned) throw new Error(`There is no number in ${letters}${first + down + 1}.`);
      });
      if (!values.length) throw new Error(`There are no numbers in column ${letters}.`);
      return {
        name: isBlank(names[at]) ? `Column ${letters}` : own(String(names[at])),
        values
      };
    });
  }
  const two = columns => {
    if (columns.length !== 2) throw new Error('Choose two columns for this.');
    return columns;
  };
  const one = columns => {
    if (columns.length !== 1) throw new Error('Choose one column for this.');
    return columns[0];
  };
  const gridOf = columns => columns[0].values.map((_, row) => columns.map(({ values }) => values[row]));
  const sure = () => ({
    id: 'sure',
    caption: 'Certainty, in percent',
    value: '95'
  });
  const gap = () => ({
    id: 'gap',
    caption: 'Difference between the means to test',
    value: '0'
  });
  const lineChart = (title, bottom) => [
    {
      id: 'chart-1',
      type: 'line',
      title: say(title),
      range: { top: 0, left: 0, bottom, right: 1 },
      place: { x: 340, y: 46, width: 560, height: 320 }
    }
  ];
  const beside = ({ name, values }, caption, made) => [[name, caption], ...values.map((value, at) => [value, made[at] ?? ''])];
  const tTest = (id, title, about) => ({
    id,
    title,
    about,
    fields: [gap(), sure()],
    isAligned: id === 'paired',
    run: (columns, given) =>
      stats.tTest(...two(columns), {
        kind: id,
        gap: given.gap,
        sure: given.sure
      })
  });
  const TOOLS = [
    {
      id: 'describe',
      title: 'Descriptive statistics',
      about: 'Mean, middle, spread, lowest, highest and more for each column.',
      fields: [sure()],
      run: (columns, given) => stats.describe(columns, given.sure)
    },
    {
      id: 'histogram',
      title: 'Histogram',
      about: 'Counts how many numbers fall in each group, with a chart.',
      fields: [
        {
          id: 'edges',
          caption: 'Cells with the top of each group (empty: chosen for you)',
          value: '',
          kind: 'cells'
        }
      ],
      run: (columns, given) => stats.histogram(one(columns).values, given.edges),
      percents: 2,
      charts: rows => [
        {
          id: 'chart-1',
          type: 'column',
          title: say('Histogram'),
          range: { top: 0, left: 0, bottom: rows.length - 1, right: 1 },
          place: { x: 400, y: 46, width: 560, height: 320 }
        }
      ]
    },
    {
      id: 'rank',
      title: 'Rank and percentile',
      about: 'Puts the numbers in order, with the place of each.',
      run: columns => stats.rank(one(columns)),
      percents: 3
    },
    {
      id: 'correlation',
      title: 'Correlation',
      about: 'How much columns go up and down together, from -1 to 1.',
      isAligned: true,
      run: columns => stats.correlation(columns)
    },
    {
      id: 'covariance',
      title: 'Covariance',
      about: 'How much columns change together, in their own units.',
      isAligned: true,
      run: columns => stats.covariance(columns)
    },
    {
      id: 'regression',
      title: 'Regression',
      about: 'Works the first column out from the columns beside it, and says how sure that is.',
      isAligned: true,
      fields: [sure()],
      run: ([y, ...xs], given) => {
        if (!xs.length) throw new Error('Choose the column to work out first, with at least one column to the right of it.');
        return stats.regression(y, xs, { sure: given.sure });
      }
    },
    {
      id: 'moving',
      title: 'Moving average',
      about: 'The average of the last few numbers, with a chart.',
      fields: [{ id: 'size', caption: 'Numbers in each average', value: '3' }],
      run: (columns, given) => beside(one(columns), `Average of ${given.size}`, stats.moving(columns[0].values, given.size)),
      charts: rows => lineChart('Moving average', rows.length - 1)
    },
    {
      id: 'smoothing',
      title: 'Exponential smoothing',
      about: 'A smoother line in which newer numbers count more, with a chart.',
      fields: [
        {
          id: 'damping',
          caption: 'Damping, from 0 to 1 (more is smoother)',
          value: '0.3'
        }
      ],
      run: (columns, given) => beside(one(columns), 'Smoothed', stats.smoothing(columns[0].values, given.damping)),
      charts: rows => lineChart('Exponential smoothing', rows.length - 1)
    },
    tTest('paired', 't-test: the same things twice', 'Compares two columns where each row is the same person or thing, such as before and after.'),
    tTest('equal', 't-test: equal variances', 'Compares the means of two separate groups that spread out about the same.'),
    tTest('unequal', 't-test: unequal variances', 'Compares the means of two separate groups that spread out differently.'),
    {
      id: 'z',
      title: 'z-test',
      about: 'Compares two means when the variances are known beforehand.',
      fields: [
        {
          id: 'varianceA',
          caption: 'Known variance of the first column',
          value: ''
        },
        {
          id: 'varianceB',
          caption: 'Known variance of the second column',
          value: ''
        },
        gap(),
        sure()
      ],
      run: (columns, given) => stats.zTest(...two(columns), given)
    },
    {
      id: 'f',
      title: 'F-test',
      about: 'Compares how much two columns spread out.',
      fields: [sure()],
      run: (columns, given) => stats.fTest(...two(columns), given)
    },
    {
      id: 'anova',
      title: 'Analysis of variance: one thing changes',
      about: 'Are the means of several groups, one in each column, really different?',
      fields: [sure()],
      run: (columns, given) => stats.anova(columns, given)
    },
    {
      id: 'anovaTwo',
      title: 'Analysis of variance: two things change',
      about: 'A table where both the rows and the columns may make a difference, with one number in each cell.',
      isAligned: true,
      fields: [sure()],
      run: (columns, given) => stats.anovaTwo(gridOf(columns), given)
    },
    {
      id: 'anovaRepeated',
      title: 'Analysis of variance: two things change, repeated',
      about: 'The same, with several rows for each group.',
      isAligned: true,
      fields: [{ id: 'repeats', caption: 'Rows in each group', value: '2' }, sure()],
      run: (columns, given) => stats.anovaRepeated(gridOf(columns), given.repeats, given)
    },
    {
      id: 'fourier',
      title: 'Fourier analysis',
      about: 'Takes a row of numbers apart into waves. It needs 2, 4, 8, 16 … numbers.',
      run: columns => [
        ['Wave', 'Real part', 'Imaginary part', 'Strength'],
        ...stats.fourier(one(columns).values).map(([re, im], at) => [at, ...[re, im, Math.hypot(re, im)].map(part => (Math.abs(part) < 1e-9 ? 0 : part))])
      ]
    },
    {
      id: 'every',
      title: 'Sampling: every so many',
      about: 'Takes every third or tenth number.',
      fields: [{ id: 'every', caption: 'Take every', value: '5' }],
      run: (columns, given) => [[one(columns).name], ...stats.sample(columns[0].values, given).map(value => [value])]
    },
    {
      id: 'sample',
      title: 'Sampling: by chance',
      about: 'Takes numbers by chance. The same one can come up twice.',
      fields: [{ id: 'count', caption: 'How many', value: '10' }],
      run: (columns, given) => [[one(columns).name], ...stats.sample(columns[0].values, given).map(value => [value])]
    },
    ...[
      [
        'even',
        'Random numbers: all equally likely',
        [
          ['low', 'Lowest', '0'],
          ['high', 'Highest', '1']
        ]
      ],
      [
        'normal',
        'Random numbers: normal',
        [
          ['mean', 'Mean', '0'],
          ['spread', 'Standard deviation', '1']
        ]
      ],
      ['yesno', 'Random numbers: 0 or 1', [['chance', 'Chance of a 1', '0.5']]],
      ['poisson', 'Random numbers: Poisson', [['mean', 'Mean', '3']]]
    ].map(([kind, title, fields]) => ({
      id: `random-${kind}`,
      title,
      about: 'Makes numbers by chance. They stay the same afterwards.',
      needsNoCells: true,
      fields: [{ id: 'count', caption: 'How many', value: '100' }, ...fields.map(([id, caption, value]) => ({ id, caption, value }))],
      run: (_, given) => [['Number'], ...stats.random({ kind, ...given }).map(value => [value])]
    }))
  ];

  function openTools(start = 'describe') {
    const tool = help.picker(
      'Tool',
      TOOLS.map(({ id, title }) => [id, title]),
      start
    );
    const cells = help.field('Cells with the numbers', help.nameRange(help.blockAround()));
    const hasNames = tick('The first row holds the names', true);
    const about = note('');
    const options = make('div');
    const now = () => TOOLS.find(({ id }) => id === tool.input.value);
    let asked = [];
    function draw() {
      about.textContent = now().about;
      cells.label.hidden = now().needsNoCells === true;
      hasNames.label.hidden = now().needsNoCells === true;
      asked = (now().fields || []).map(field => ({
        ...field,
        ...help.field(field.caption, field.value)
      }));
      options.replaceChildren(...asked.map(({ label }) => label));
    }
    tool.input.addEventListener('change', draw);
    draw();
    frame().dialog({
      title: 'Data analysis',
      content: [
        tool.label,
        about,
        cells.label,
        hasNames.label,
        options,
        note('The answer goes on a new sheet. It does not change by itself when the numbers do.')
      ],
      action: 'Work it out',
      onAction: help.trying(() => {
        const { title, run, isAligned, needsNoCells, percents, charts } = now();
        const given = Object.fromEntries(
          asked.map(field => {
            if (field.kind !== 'cells') return [field.id, numberIn(field, field.caption)];
            return [field.id, field.input.value.trim() ? columnsOf(field.input.value, false, false).flatMap(({ values }) => values) : null];
          })
        );
        if ('sure' in given) {
          given.sure /= 100;
          if (!(given.sure > 0 && given.sure < 1)) return 'Certainty is more than 0 and less than 100 percent.';
        }
        const rows = run(needsNoCells ? [] : columnsOf(cells.input.value, hasNames.input.checked, isAligned), given).map(row => row.map(tidy));
        // Names of a later part of the answer stand out too.
        const styles = {};
        rows.forEach((row, at) => {
          if (at && row.length > 1 && (!rows[at - 1].length || row[0] === 'Where it comes from'))
            row.forEach((_, col) => (styles[help.nameOf(at, col)] = { bold: true }));
          if (percents && at) styles[help.nameOf(at, percents)] = { numberFormat: 'percent' };
        });
        const width = Math.max(...rows.map(row => row.length));
        rows[0] = [...rows[0], ...Array(width - rows[0].length).fill('')];
        makeSheet(sheetNameOf(title), rows.map(row => row.map(inLanguage)), {
          styles,
          more: charts ? { charts: charts(rows) } : {}
        });
        setStatus(`${say(title)}: the answer is on a new sheet`);
        return undefined;
      })
    });
    tool.input.focus();
  }

  /* ---------- several tables become one ---------- */
  // The filled part of a sheet, with the answers of its formulas.
  function tableOf(sheet, context) {
    const calculator = engine.createCalculator(sheet.cells, {
      ...context,
      activeWorksheetId: sheet.id
    });
    const rows = sheet.cells.map((row, at) => row.map((_, col) => engine.calculateCell(sheet.cells, at, col, new Set(), { calculator })));
    const last = rows.findLastIndex(row => row.some(value => !isBlank(value)));
    const width = rows.reduce((most, row) => Math.max(most, row.findLastIndex(value => !isBlank(value)) + 1), 0);
    return rows.slice(0, last + 1).map(row => Array.from({ length: width }, (_, col) => row[col] ?? ''));
  }
  function tablesOf(data, title) {
    const book = data?.docs?.sheets || data;
    if (data?.kind !== 'sheets' && !data?.docs?.sheets) throw new Error('Choose a file with a table: Excel, ODS, CSV or Brightdesk Sheets.');
    const worksheets = book.worksheets?.length ? book.worksheets : [{ id: 'file', name: title, cells: book.cells || [] }];
    const context = { worksheets, formulaDefinitions: book.formulaDefinitions };
    return worksheets
      .filter(sheet => !sheet.hidden)
      .map(sheet => ({
        name: worksheets.length > 1 ? `${title}, ${sheet.name}` : title,
        rows: tableOf(sheet, context)
      }))
      .filter(({ rows }) => rows.length);
  }
  function joinTables() {
    const here = chosenSheet();
    const first = help.field('First table', `${writeSheet(here.name)}!${help.nameRange(help.blockAround())}`);
    const context = {
      worksheets: activeDoc().worksheets,
      formulaDefinitions: activeDoc().formulaDefinitions
    };
    const others = activeDoc()
      .worksheets.filter(sheet => sheet.id !== here.id)
      .map(sheet => ({
        name: sheet.name,
        read: () => tableOf(sheet, context)
      }));
    const second = help.picker('Second table', [], '');
    const way = help.picker('Keep', [...joins.KINDS, ['append', 'Put the tables under each other']], 'first');
    const mine = [help.picker('In the first table', [], ''), help.picker('And also (if you like)', [], '')];
    const theirs = [help.picker('is the same as, in the second table', [], ''), help.picker('is the same as', [], '')];
    const list = make('div', { className: 'sheet-tick-list' });
    const match = make('div');
    const shown = make('div', { className: 'sheet-preview-place' });
    const count = note('');
    count.setAttribute('role', 'status');
    let left = [];
    let right = [];

    const isAppend = () => way.input.value === 'append';
    const pairsNow = () =>
      mine.flatMap(({ input }, at) => (input.value === '' || theirs[at].input.value === '' ? [] : [[Number(input.value), Number(theirs[at].input.value)]]));
    function answer() {
      if (!left.length) throw new Error('The first table is empty.');
      if (!right.length) throw new Error('Choose a second table: another sheet, or a file.');
      if (isAppend()) return joins.append([left, right]);
      return joins.join(left, right, {
        pairs: pairsNow(),
        kind: way.input.value,
        take: [...list.querySelectorAll('input:checked')].map(({ value }) => Number(value))
      });
    }
    function draw() {
      match.hidden = isAppend();
      list.hidden = isAppend() || way.input.value === 'missing';
      try {
        const rows = answer();
        shown.replaceChildren(previewOf(rows, true));
        count.textContent = `${(rows.length - 1).toLocaleString()} row${rows.length === 2 ? '' : 's'}, ${rows[0].length} columns${rows.length > 8 ? '. The first ones are shown.' : ''}`;
      } catch (error) {
        shown.replaceChildren();
        count.textContent = error.message;
      }
    }
    function readTables() {
      left = [];
      right = [];
      try {
        left = readBlock(placeOf(first.input.value));
        right = others[Number(second.input.value)]?.read() || [];
      } catch (error) {
        count.textContent = error.message;
        return;
      }
      const columns = rows => joins.headingsOf(rows).map((name, at) => [at, name]);
      const fill = ({ input }, choices, value) => {
        input.replaceChildren(...choices.map(([id, name]) => new Option(name, String(id))));
        input.value = String(value);
      };
      const [a, b] = right.length ? joins.guess(left, right) : ['', ''];
      fill(mine[0], columns(left), a);
      fill(theirs[0], right.length ? columns(right) : [], b);
      fill(mine[1], [['', 'Nothing more'], ...columns(left)], '');
      fill(theirs[1], right.length ? columns(right) : [], 0);
      list.replaceChildren(
        ...columns(right.length ? right : []).map(([at, name]) => {
          const box = tick(name, true, draw);
          box.input.value = String(at);
          return box.label;
        })
      );
      draw();
    }
    function listOthers(value) {
      second.input.replaceChildren(...(others.length ? others.map(({ name }, at) => new Option(name, String(at))) : [new Option('Choose a file', '')]));
      second.input.value = String(value);
      readTables();
    }
    const file = make('button', { type: 'button', text: 'Choose a file…' });
    file.addEventListener('click', async () => {
      try {
        const data = await SHEET_CARE.unlocked(await window.brightdesk.openFile());
        if (!data) return;
        const tables = tablesOf(data, data.title || data.docs?.sheets?.title || 'File');
        if (!tables.length) throw new Error('This file is empty.');
        tables.forEach(({ name, rows }) => others.push({ name, read: () => rows }));
        listOthers(others.length - tables.length);
      } catch (error) {
        count.textContent = error.message;
      }
    });
    [second, way, ...mine, ...theirs].forEach((item, at) => item.input.addEventListener('change', at ? draw : readTables));
    first.input.addEventListener('change', readTables);
    match.append(mine[0].label, theirs[0].label, mine[1].label, theirs[1].label);
    const box = frame().dialog({
      title: 'Join tables',
      content: [
        make('div', { className: 'sheet-data-sides' }, [
          make('div', {}, [first.label, second.label, make('div', { className: 'sheet-button-row' }, [file]), way.label, match]),
          make('div', {}, [
            make('p', { text: 'Columns to add from the second table' }),
            list,
            shown,
            count,
            note('The first row of each table holds its headings. Files are read on this computer only, and are not changed.')
          ])
        ])
      ],
      action: 'Make the table',
      onAction: help.trying(() => {
        const rows = answer();
        if (rows.length < 2) return 'No rows would be left. Choose other columns, or keep more rows.';
        makeSheet('Joined', rows);
        setStatus(`${(rows.length - 1).toLocaleString()} joined rows are on a new sheet`);
        return undefined;
      })
    });
    box.classList.add('sheet-wide-dialog');
    listOthers(others.length ? 0 : '');
  }

  /* ---------- buttons ---------- */
  const buttons = {
    data(toolbar) {
      const place = frame().stack(frame().group(toolbar, 'Analysis'));
      const small = (icon, caption, action, hint) => frame().tool(place, { icon, caption, size: 'small', action, hint });
      small('dataAnalysis', 'Data analysis', () => openTools(), 'Statistics: averages and spread, regression, t-tests, histograms and more');
      small('joinTables', 'Join tables', joinTables, 'Make one table out of two sheets or files');
    }
  };
  return Object.freeze({ buttons, openTools, joinTables });
})();
