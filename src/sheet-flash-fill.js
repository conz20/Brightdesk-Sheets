// Flash Fill: works out how the first answers were made from the cells beside them, then does the same for the rest.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetFlashFill = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const LETTERS = {
    same: text => text,
    upper: text => text.toLocaleUpperCase(),
    lower: text => text.toLocaleLowerCase(),
    title: text => text.toLocaleLowerCase().replace(/(?<!\p{L})\p{L}/gu, letter => letter.toLocaleUpperCase())
  };
  const wordsOf = text => String(text).match(/[\p{L}\p{M}]+|\d+/gu) || [];
  const MAX_TRIES = 4000;

  // Every way to take a piece from one line of cells.
  function pieces(line) {
    const list = [];
    line.forEach((cell, column) => {
      const text = String(cell ?? '');
      if (text) list.push({ column, word: null, text });
      const words = wordsOf(text);
      words.forEach((word, index) => {
        list.push({ column, word: index, text: word });
        list.push({ column, word: index - words.length, text: word });
      });
    });
    return list.flatMap(piece =>
      Object.entries(LETTERS).flatMap(([letters, change]) => [
        { ...piece, letters, first: false, text: change(piece.text) },
        ...(piece.word === null
          ? []
          : [
              {
                ...piece,
                letters,
                first: true,
                text: change(piece.text.slice(0, 1))
              }
            ])
      ])
    );
  }
  function take(step, line) {
    if (step.literal !== undefined) return step.literal;
    const cell = String(line[step.column] ?? '');
    const words = wordsOf(cell);
    const text = step.word === null ? cell : words.at(step.word);
    if (!text || (step.word !== null && step.word >= words.length)) return null;
    return LETTERS[step.letters](step.first ? text.slice(0, 1) : text);
  }
  function build(steps, line) {
    let answer = '';
    for (const step of steps) {
      const text = take(step, line);
      if (text === null) return null;
      answer += text;
    }
    return answer;
  }

  // A first letter only counts where a word starts, never in the middle of plain letters.
  const insideWord = (literal, pattern) => literal !== undefined && pattern.test(literal);

  // Tries the longest pieces first, and plain letters only when nothing else fits.
  function findSteps(lines, examples) {
    const target = String(examples[0]);
    const all = pieces(lines[0]).sort(
      (a, b) => b.text.length - a.text.length || Number(a.letters !== 'same') - Number(b.letters !== 'same') || Number(a.first) - Number(b.first)
    );
    let tries = 0;
    const fits = steps => examples.every((example, index) => build(steps, lines[index]) === String(example));
    const search = (at, steps) => {
      if ((tries += 1) > MAX_TRIES) return null;
      if (at === target.length) return steps.some(step => step.literal === undefined) && fits(steps) ? steps : null;
      const rest = target.slice(at);
      for (const piece of all) {
        if (!piece.text || !rest.startsWith(piece.text)) continue;
        if (piece.first && insideWord(steps.at(-1)?.literal, /\p{L}$/u)) continue;
        const found = search(at + piece.text.length, [...steps, piece]);
        if (found) return found;
      }
      const last = steps.at(-1);
      if (last?.first && insideWord(rest[0], /^\p{L}/u)) return null;
      return last?.literal !== undefined
        ? search(at + 1, [...steps.slice(0, -1), { literal: last.literal + rest[0] }])
        : search(at + 1, [...steps, { literal: rest[0] }]);
    };
    return search(0, []);
  }

  // `examples` are the answers already typed, from the top. Answers with one for every line, or null when no pattern fits.
  function flashFill(lines, examples) {
    if (!examples.length || !lines.length || examples.length > lines.length) return null;
    const steps = findSteps(lines, examples);
    if (!steps) return null;
    // An answer that mostly keeps the same letters would be a guess, not a pattern.
    const kept = steps.filter(step => step.literal !== undefined && /[\p{L}\p{N}]/u.test(step.literal)).reduce((total, step) => total + step.literal.length, 0);
    const copied = steps.filter(step => step.literal === undefined).reduce((total, step) => total + step.text.length, 0);
    if (copied < 2 && kept > copied) return null;
    return lines.map(line => build(steps, line) ?? '');
  }

  return Object.freeze({ flashFill });
});
