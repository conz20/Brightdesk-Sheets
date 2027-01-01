'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const macros = require('../src/frame/macros.js');

const src = path.join(__dirname, '..', 'src');
const read = (...parts) => fs.readFileSync(path.join(src, ...parts), 'utf8');
const bold = { do: 'press', tab: 'home', name: 'Bold', nth: 0, on: true };
const saved = (...list) => JSON.stringify({ version: 1, macros: list });

test('a macro is kept and read back just as it was recorded', () => {
  const macro = { name: 'Title', keys: 'Alt+Shift+1', start: { row: 2, col: 0 }, steps: [bold, { do: 'write', text: 'Report\n' }] };
  assert.deepEqual(macros.read(macros.write([macro])), [macro]);
});

test('a damaged or strange list never becomes a macro', () => {
  for (const raw of [null, '', '{', '[]', '{"version":2,"macros":[]}', '{"version":1,"macros":{}}']) assert.deepEqual(macros.read(raw), []);
  const fine = { name: 'Fine', steps: [bold] };
  const strange = [
    { name: '', steps: [bold] },
    { name: 'No steps', steps: [] },
    { name: 'Program', steps: [bold, { do: 'script', code: 'alert(1)' }] },
    { name: 'Inherited', steps: [{ do: 'constructor' }] },
    { name: 'Backwards', steps: [{ do: 'cells', top: 4, left: 0, bottom: 1, right: 0 }] },
    { name: 'Endless', steps: [{ do: 'erase', by: 'character', back: true, times: Infinity }] },
    { name: 'Long', steps: Array(macros.LIMITS.steps + 1).fill(bold) }
  ];
  // A macro with one unknown step is left out whole, because half a macro could do harm.
  assert.deepEqual(
    macros.read(saved(...strange, fine)).map(item => item.name),
    ['Fine']
  );
});

test('two macros never share a name or a shortcut', () => {
  const list = macros.read(
    saved(
      { name: 'One', keys: 'Alt+Shift+1', steps: [bold] },
      { name: 'ONE', steps: [bold] },
      { name: 'Two', keys: 'Alt+Shift+1', steps: [bold] },
      { name: 'Three', keys: 'Mod+S', steps: [bold] }
    )
  );
  assert.deepEqual(
    list.map(({ name, keys }) => [name, keys]),
    [
      ['One', 'Alt+Shift+1'],
      ['Two', ''],
      ['Three', '']
    ]
  );
  assert.equal(macros.nameProblem(list, ' '), 'Write a name.');
  assert.equal(macros.nameProblem(list, 'two'), 'There is already something with that name.');
  assert.equal(macros.nameProblem(list, 'two', list[1]), '');
  assert.equal(macros.freeName([{ name: 'macro 1' }], 'Macro'), 'Macro 2');
});

test('letters, moves and choices that belong together are one step', () => {
  const steps = [];
  for (const text of ['H', 'i']) macros.addStep(steps, { do: 'write', text });
  for (let count = 0; count < 3; count += 1) macros.addStep(steps, { do: 'move', by: 'character', back: true, extend: false, times: 1 });
  macros.addStep(steps, { do: 'move', by: 'character', back: true, extend: true, times: 1 });
  macros.addStep(steps, { do: 'slide', by: 1 });
  macros.addStep(steps, { do: 'slide', by: -1 });
  macros.addStep(steps, { do: 'cells', top: 0, left: 0, bottom: 0, right: 0 });
  macros.addStep(steps, { do: 'cells', top: 1, left: 1, bottom: 2, right: 2 });
  assert.deepEqual(steps, [
    { do: 'write', text: 'Hi' },
    { do: 'move', by: 'character', back: true, extend: false, times: 3 },
    { do: 'move', by: 'character', back: true, extend: true, times: 1 },
    { do: 'cells', top: 1, left: 1, bottom: 2, right: 2 }
  ]);
  assert.ok(steps.every(macros.isStep));
});

test('Undo while recording takes back what was done, not where somebody went', () => {
  const place = { do: 'cells', top: 1, left: 0, bottom: 1, right: 0 };
  const steps = [bold, place];
  assert.deepEqual(macros.takeBack(steps), bold);
  assert.deepEqual(steps, [place]);
  assert.equal(macros.takeBack(steps), null);
});

test('Undo and Redo keys while recording are the same as the sheet\'s own, with Ctrl or Cmd on every computer', () => {
  const key = (key, more = {}) => macros.historyKey({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });
  // A Mac user may press Ctrl+Z: the sheet undoes it, so the macro must too.
  assert.equal(key('z', { ctrlKey: true }), 'undo');
  assert.equal(key('z', { metaKey: true }), 'undo');
  assert.equal(key('Z', { ctrlKey: true, shiftKey: true }), 'redo');
  assert.equal(key('y', { ctrlKey: true }), 'redo');
  assert.equal(key('y', { metaKey: true }), 'redo');
  assert.equal(key('z'), '');
  assert.equal(key('z', { ctrlKey: true, altKey: true }), '');
  assert.equal(key('x', { ctrlKey: true }), '');
  // The sheet's own Undo uses the same keys.
  assert.match(read('app.js'), /\(event\.ctrlKey \|\| event\.metaKey\) && \['z', 'y'\]\.includes\(event\.key\.toLowerCase\(\)\)/);
});

test('no macro shortcut is used for anything else, and Alt+F8 opens the list', () => {
  const shortcuts = require('../src/frame/shortcuts.js');
  const { groups } = require('../src/sheets-shortcuts.js');
  const entries = [...shortcuts.COMMON, ...groups.flatMap(group => group.entries)];
  const used = entries.flatMap(entry => entry.keys);
  assert.deepEqual(
    macros.KEYS.filter(keys => used.includes(keys)),
    []
  );
  // It opens the list itself, because the button is not on the ribbon while the Developer tab is hidden.
  assert.equal(typeof entries.find(entry => entry.keys === 'Alt+F8').run, 'function');
});

test('every word of the macro windows is shown in every language', () => {
  const code = `${read('frame', 'macros.js')}`;
  const words = [...code.matchAll(/(?:text|title|action|caption): '((?:[^'\\]|\\.)+)'/g)].map(match => match[1]).filter(text => /[a-z]/.test(text));
  words.push(
    'Macro',
    'Go to',
    'Text',
    'Done',
    'Nothing was recorded.',
    'This could not be saved.',
    'Write a name.',
    '{name} stopped at step {number}',
    '{name} was stopped',
    'Delete the macro “{name}”?',
    'Do the steps once, then choose Stop recording.'
  );
  assert.ok(words.length > 18, `only ${words.length} words`);
  for (const file of fs.readdirSync(path.join(src, 'window-words')).filter(name => !name.startsWith('en-'))) {
    const known = JSON.parse(read('window-words', file));
    assert.deepEqual(
      [...new Set(words)].filter(text => !known[text]),
      [],
      file
    );
  }
});

test('a macro cannot hold a program, reach the network or come in with a file', () => {
  const code = read('frame', 'macros.js') + read('sheets-macros.js');
  assert.doesNotMatch(code, /\beval\b|new Function|fetch\(|XMLHttpRequest|WebSocket|innerHTML|https?:/);
  // Kept on this computer only: neither the document nor a file is read for them.
  assert.equal([...code.matchAll(/localStorage\.getItem\(/g)].length, 1);
});

test('Undo takes a whole macro back at once', () => {
  const history = require('../src/sheet-history.js');
  const book = history.createHistory({ limit: 5 });
  history.capture(book, { step: 0 });
  const begun = history.begin(book, { step: 1 });
  // More steps than the history keeps.
  for (let step = 1; step < 9; step += 1) history.capture(book, { step });
  assert.equal(history.finish(book, begun), true);
  assert.equal(book.past.length, 2);
  assert.deepEqual(history.undo(book, { step: 9 }), { step: 1 });
  assert.deepEqual(history.undo(book, { step: 1 }), { step: 0 });
  assert.equal(history.canUndo(book), false);
  // A macro that changed nothing leaves nothing to undo.
  assert.equal(history.finish(book, history.begin(book, { step: 0 })), false);
  assert.equal(history.canUndo(book), false);
});
