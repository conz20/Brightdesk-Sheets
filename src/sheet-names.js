// Names for cells, such as Tax for Costs!$B$1.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences);
  if (inNode) module.exports = api;
  else root.BrightdeskSheetNames = api;
})(typeof window === 'undefined' ? globalThis : window, references => {
  'use strict';

  const listOf = library => library?.namedRanges || [];
  const withList = (library, namedRanges) => ({
    version: 1,
    modules: [],
    ...library,
    namedRanges
  });
  const same = (a, b) => String(a).toLocaleLowerCase() === String(b).toLocaleLowerCase();
  const quote = sheet => `'${String(sheet).replace(/'/g, "''")}'!`;

  // What is wrong with a name, in words, or nothing. `now` is the name it had before.
  function problem(name, library, now = null) {
    const words = String(name ?? '').trim();
    if (!words) return 'Write a name.';
    if (/\s/.test(words)) return 'A name cannot have a space in it. Use _ instead.';
    if (/^[A-Z]{1,3}\d+$/i.test(words) || /^(?:R\d*C\d*|R|C)$/i.test(words)) return 'That looks like a cell. Choose another name.';
    if (words.length > 100 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(words)) return 'Start with a letter, and use only letters, numbers and _.';
    if (listOf(library).some(item => same(item.name, words) && !(now !== null && same(now, words)))) return 'There is already something with that name.';
    return '';
  }
  function write(sheet, { top, left, bottom, right }) {
    const point = (row, col) => `$${references.toLetters(col)}$${row + 1}`;
    return quote(sheet) + point(top, left) + (top === bottom && left === right ? '' : `:${point(bottom, right)}`);
  }
  function read(reference) {
    const found = /^(?:'((?:[^']|'')+)'|([^'!]+))!\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?$/i.exec(String(reference ?? '').trim());
    if (!found) return null;
    const [, quoted, bare, left, top, right = left, bottom = top] = found;
    const [cols, rows] = [
      [references.toIndex(left), references.toIndex(right)],
      [Number(top) - 1, Number(bottom) - 1]
    ];
    return {
      sheet: quoted === undefined ? bare : quoted.replace(/''/g, "'"),
      range: {
        top: Math.min(...rows),
        left: Math.min(...cols),
        bottom: Math.max(...rows),
        right: Math.max(...cols)
      }
    };
  }
  const find = (library, name) => listOf(library).find(item => same(item.name, name)) || null;
  // `now` is the name it had before, or null for a new one.
  function put(library, now, name, reference) {
    const entry = { name: String(name).trim(), reference };
    const list = listOf(library);
    const at = now === null ? -1 : list.findIndex(item => same(item.name, now));
    return withList(library, at < 0 ? [...list, entry] : list.with(at, { ...list[at], ...entry }));
  }
  const remove = (library, name) =>
    withList(
      library,
      listOf(library).filter(item => !same(item.name, name))
    );

  function moveLines(library, sheet, { change, kind, at, count }) {
    const [from, to] = kind === 'row' ? ['top', 'bottom'] : ['left', 'right'];
    const isGone = index => change === 'delete' && index >= at && index < at + count;
    const moved = index => (change === 'insert' ? (index >= at ? index + count : index) : index >= at + count ? index - count : index);
    return withList(
      library,
      listOf(library).flatMap(item => {
        const place = read(item.reference);
        if (!place || !same(place.sheet, sheet)) return [item];
        const low = isGone(place.range[from]) ? at : moved(place.range[from]);
        const high = isGone(place.range[to]) ? at - 1 : moved(place.range[to]);
        return high < low
          ? []
          : [
              {
                ...item,
                reference: write(place.sheet, {
                  ...place.range,
                  [from]: low,
                  [to]: high
                })
              }
            ];
      })
    );
  }
  const renameSheet = (library, oldName, newName) =>
    withList(
      library,
      listOf(library).map(item => {
        const place = read(item.reference);
        return place && same(place.sheet, oldName) ? { ...item, reference: write(newName, place.range) } : item;
      })
    );

  // A formula keeps working when a name in it gets another name.
  const inFormula = (value, oldName, newName) =>
    typeof value === 'string' && value.trimStart().startsWith('=')
      ? value.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'!?|[A-Za-z_][A-Za-z0-9_.]*/g, (word, at) =>
          same(word, oldName) && !/^\s*[(!]/.test(value.slice(at + word.length)) && !/[!$.\w]/.test(value[at - 1] || '') ? newName : word
        )
      : value;

  return Object.freeze({
    inFormula,
    problem,
    write,
    read,
    find,
    put,
    remove,
    moveLines,
    renameSheet
  });
});
