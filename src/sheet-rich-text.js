// Words in one cell that look different from the rest of the cell, as Excel keeps them.
// Each run holds its text and only what differs from the cell's own look.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetRichText = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const MOST_RUNS = 500;
  const MOST_TEXT = 32767;
  const ADDRESS = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
  const COLOUR = /^#[0-9a-f]{6}$/i;
  // Any font on the person's computer or from Brightdesk's font list, as a plain name.
  const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&+_-]{0,79}$/u;
  const isFontSize = size => typeof size === 'number' && Number.isInteger(size * 2) && size >= 1 && size <= 409;
  const LOOK_KEYS = ['fontFamily', 'fontSize', 'bold', 'italic', 'underline', 'color'];
  const DEFAULT_SIZE = 11;
  const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

  // The part of a look a run may change.
  function cleanLook(value) {
    const look = {};
    if (!value || typeof value !== 'object') return look;
    if (typeof value.fontFamily === 'string' && FONT_NAME.test(value.fontFamily)) look.fontFamily = value.fontFamily;
    if (isFontSize(value.fontSize)) look.fontSize = value.fontSize;
    for (const key of ['bold', 'italic', 'underline']) if (typeof value[key] === 'boolean') look[key] = value[key];
    if (typeof value.color === 'string' && COLOUR.test(value.color)) look.color = value.color.toUpperCase();
    return look;
  }
  const sameLook = (a, b) => LOOK_KEYS.every(key => a[key] === b[key]);

  // Joins neighbours that look the same and drops empty runs. Null when no run looks different.
  function tidy(runs) {
    const kept = [];
    for (const run of runs) {
      if (!run.text) continue;
      const look = cleanLook(run);
      const last = kept[kept.length - 1];
      if (last && sameLook(cleanLook(last), look)) last.text += run.text;
      else kept.push({ text: run.text, ...look });
    }
    if (!kept.length || kept.length > MOST_RUNS || kept.every(run => !Object.keys(cleanLook(run)).length)) return null;
    return kept;
  }

  // Runs as they are stored, or null when the list is not a list of runs.
  function cleanRuns(list) {
    if (!Array.isArray(list) || !list.length || list.length > MOST_RUNS) return null;
    let length = 0;
    for (const run of list) {
      if (!run || typeof run !== 'object' || Array.isArray(run) || typeof run.text !== 'string') return null;
      if (Object.keys(run).some(key => key !== 'text' && !LOOK_KEYS.includes(key))) return null;
      length += run.text.length;
    }
    return length > MOST_TEXT ? null : tidy(list);
  }

  // Runs belong to one text: when the cell's words are different, the runs are left out so no word is lost.
  function fit(runs, text) {
    const kept = cleanRuns(runs);
    if (!kept || typeof text !== 'string' || text.startsWith('=')) return null;
    return kept.map(run => run.text).join('') === text ? kept : null;
  }

  // Every cell's runs that still match the cell's words, or null when none do.
  function fitAll(runsByAddress, cells) {
    const kept = {};
    for (const [address, runs] of Object.entries(runsByAddress && typeof runsByAddress === 'object' ? runsByAddress : {})) {
      const found = ADDRESS.exec(address);
      if (!found) continue;
      let col = 0;
      for (const letter of found[1]) col = col * 26 + letter.charCodeAt(0) - 64;
      const fitted = fit(runs, String(cells?.[Number(found[2]) - 1]?.[col - 1] ?? ''));
      if (fitted) kept[address] = fitted;
    }
    return Object.keys(kept).length ? kept : null;
  }

  /* ---------- Excel ---------- */
  function excelColour(colour) {
    const raw = String(colour?.argb || colour?.rgb || '').replace(/^#/, '');
    const hex = raw.length === 8 ? raw.slice(-6) : raw;
    return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : null;
  }
  // The look of an Excel font. What the font does not say comes from the cell's font.
  function lookOfExcelFont(font, inherited = {}) {
    const has = key => Boolean(font) && font[key] !== undefined;
    return {
      fontFamily: has('name') && FONT_NAME.test(String(font.name)) ? font.name : (inherited.fontFamily ?? null),
      fontSize: has('size') && isFontSize(font.size) ? font.size : (inherited.fontSize ?? DEFAULT_SIZE),
      bold: has('bold') ? font.bold === true : inherited.bold === true,
      italic: has('italic') ? font.italic === true : inherited.italic === true,
      underline: has('underline') ? Boolean(font.underline) && font.underline !== 'none' : inherited.underline === true,
      color: (has('color') && excelColour(font.color)) || inherited.color || null
    };
  }

  // Runs from ExcelJS rich text, keeping only what differs from the cell's font. Null when nothing differs.
  function fromExcel(richText, cellFont) {
    if (!Array.isArray(richText) || !richText.length || richText.length > MOST_RUNS) return null;
    const cell = lookOfExcelFont(cellFont);
    const runs = richText.map(segment => {
      const look = lookOfExcelFont(segment?.font, cell);
      const differs = {};
      for (const key of LOOK_KEYS) {
        // Plain black is how a cell without a colour is drawn.
        const same = key === 'color' ? (look.color || '#000000') === (cell.color || '#000000') : look[key] === cell[key];
        if (!same && look[key] !== null) differs[key] = look[key];
      }
      return { text: String(segment?.text ?? ''), ...cleanLook(differs) };
    });
    return tidy(runs);
  }

  // A look as an ExcelJS font.
  function excelFontOf(look) {
    const font = { name: look.fontFamily || 'Calibri', size: look.fontSize || DEFAULT_SIZE };
    if (look.bold) font.bold = true;
    if (look.italic) font.italic = true;
    if (look.underline) font.underline = true;
    if (look.color) font.color = { argb: `FF${look.color.slice(1)}` };
    return font;
  }
  // ExcelJS rich text for runs over the cell's own look.
  function toExcel(runs, cellStyle) {
    const cell = cleanLook(cellStyle);
    return runs.map(run => ({ text: run.text, font: excelFontOf({ ...cell, ...cleanLook(run) }) }));
  }

  /* ---------- editing ---------- */
  // The runs covering the old text from one character up to another.
  function slice(runs, from, to) {
    const out = [];
    let at = 0;
    for (const run of runs) {
      const end = at + run.text.length;
      const low = Math.max(from, at);
      const high = Math.min(to, end);
      if (high > low) out.push({ ...run, text: run.text.slice(low - at, high - at) });
      at = end;
    }
    return out;
  }
  // The look of one character of the old text.
  function lookAt(runs, index) {
    let at = 0;
    for (const run of runs) {
      if (index < at + run.text.length) return cleanLook(run);
      at += run.text.length;
    }
    return cleanLook(runs[runs.length - 1]);
  }

  // After the cell's words change, as Excel and PowerPoint do it: words before and after the change keep their looks,
  // and typed words take the look of the character before them (at the very start, the one after them).
  // A number or formula has no runs.
  function afterEdit(runs, before, after) {
    const kept = fit(runs, before);
    if (!kept) return null;
    const text = String(after ?? '');
    if (text === before) return kept;
    if (!text || text.startsWith('=') || NUMBER.test(text.trim())) return null;
    let start = 0;
    while (start < before.length && start < text.length && before[start] === text[start]) start += 1;
    let tail = 0;
    while (tail < before.length - start && tail < text.length - start && before[before.length - 1 - tail] === text[text.length - 1 - tail]) tail += 1;
    const typed = { text: text.slice(start, text.length - tail), ...lookAt(kept, start > 0 ? start - 1 : 0) };
    return tidy([...slice(kept, 0, start), typed, ...slice(kept, before.length - tail, before.length)]);
  }

  /* ---------- the whole cell's look ---------- */
  // How a cell without a look of its own is drawn.
  const PLAIN = { fontFamily: null, fontSize: DEFAULT_SIZE, bold: false, italic: false, underline: false, color: null };
  const spotOf = address => {
    const found = ADDRESS.exec(address);
    if (!found) return null;
    let col = 0;
    for (const letter of found[1]) col = col * 26 + letter.charCodeAt(0) - 64;
    return { row: Number(found[2]) - 1, col: col - 1 };
  };

  // After the whole cell's look changes in the chosen cells, as Excel does it: the change reaches every word,
  // so the runs let go of what changed and keep the rest of their own looks. With no keys (Clear formats) the runs go.
  // What a run still says that the cell already says is let go too, and runs that no longer differ are tidied away.
  // Null when no cell keeps runs.
  function afterCellLook(runsByAddress, range, keys, styles) {
    const changed = keys ? keys.filter(key => LOOK_KEYS.includes(key)) : LOOK_KEYS;
    const kept = {};
    for (const [address, runs] of Object.entries(runsByAddress && typeof runsByAddress === 'object' ? runsByAddress : {})) {
      const spot = spotOf(address);
      const chosen = spot && spot.row >= range.top && spot.row <= range.bottom && spot.col >= range.left && spot.col <= range.right;
      if (!chosen || !changed.length) {
        kept[address] = runs;
        continue;
      }
      if (!keys || !Array.isArray(runs)) continue;
      const cell = { ...PLAIN, ...cleanLook(styles?.[address]) };
      const next = tidy(
        runs.map(run => {
          const look = cleanLook(run);
          for (const key of LOOK_KEYS) if (changed.includes(key) || look[key] === cell[key]) delete look[key];
          return { text: String(run?.text ?? ''), ...look };
        })
      );
      if (next) kept[address] = next;
    }
    return Object.keys(kept).length ? kept : null;
  }

  const addressOf = (row, col) => {
    let letters = '';
    for (let left = col + 1; left > 0; left = Math.floor((left - 1) / 26)) letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters;
    return `${letters}${row + 1}`;
  };

  // After Fill Down (direction 'down') or Fill Right ('right') over `range`, as Excel does it: a cell that gets the
  // same words as the first cell of its column (or row) gets that cell's word looks too, and any other filled cell
  // lets go of the looks it had. `cells` is the sheet after the fill. Null when no cell keeps runs.
  function afterFill(runsByAddress, range, direction, cells) {
    const all = { ...(runsByAddress && typeof runsByAddress === 'object' ? runsByAddress : {}) };
    const down = direction === 'down';
    for (let row = range.top + (down ? 1 : 0); row <= range.bottom; row += 1) {
      for (let col = range.left + (down ? 0 : 1); col <= range.right; col += 1) {
        const target = addressOf(row, col);
        const fromRow = down ? range.top : row;
        const fromCol = down ? col : range.left;
        const runs = all[addressOf(fromRow, fromCol)];
        const same = Array.isArray(runs) && cells?.[row]?.[col] === cells?.[fromRow]?.[fromCol];
        if (same) all[target] = runs.map(run => ({ ...run }));
        else delete all[target];
      }
    }
    return Object.keys(all).length ? all : null;
  }

  /* ---------- the chosen characters ---------- */
  const TOGGLES = ['bold', 'italic', 'underline'];
  // Whether words can have their own looks: a formula or a number is one value with one look.
  const canHoldRuns = text => typeof text === 'string' && text !== '' && !text.startsWith('=') && !NUMBER.test(text.trim());
  // Every character's run, plain characters included, so each chosen character can be found.
  const everyRun = runs => (Array.isArray(runs) ? runs : []).map(run => ({ text: String(run?.text ?? ''), ...cleanLook(run) }));

  // What the chosen characters look like over the cell's own look, as the ribbon reads it:
  // bold, italic and underline only when every chosen character has them; the font, size and colour of the first one.
  function lookOfRange(runs, cellLook, start, end) {
    const cell = { ...PLAIN, ...cleanLook(cellLook) };
    const chosen = slice(everyRun(runs), Math.min(start, end), Math.max(start, end)).map(run => ({ ...cell, ...cleanLook(run) }));
    if (!chosen.length) return cell;
    const look = { fontFamily: chosen[0].fontFamily, fontSize: chosen[0].fontSize, color: chosen[0].color };
    for (const key of TOGGLES) look[key] = chosen.every(run => run[key] === true);
    return look;
  }

  // A new look for the characters from one place to another, as Excel does it while words are written: only those
  // characters change. Bold, italic and underline given as 'toggle' turn on unless every chosen character already has
  // them. Null for a font, size or colour means the cell's own. What the cell already says is not kept in a run.
  // The runs hold every character of the words. Null when no character looks different any more.
  function applyToRange(runs, cellLook, start, end, changes) {
    const all = everyRun(runs);
    const length = all.reduce((total, run) => total + run.text.length, 0);
    const from = Math.max(0, Math.min(start, end, length));
    const to = Math.min(length, Math.max(start, end, 0));
    const cell = { ...PLAIN, ...cleanLook(cellLook) };
    const chosen = slice(all, from, to);
    const wanted = {};
    for (const key of LOOK_KEYS) {
      if (!changes || !Object.prototype.hasOwnProperty.call(changes, key)) continue;
      const value = changes[key];
      if (TOGGLES.includes(key)) wanted[key] = value === 'toggle' ? !chosen.every(run => ({ ...cell, ...run })[key] === true) : value === true;
      else if (value === null || value === undefined || value === '') wanted[key] = cell[key];
      else {
        const clean = cleanLook({ [key]: value });
        if (key in clean) wanted[key] = clean[key];
      }
    }
    const changed = chosen.map(run => {
      const look = cleanLook(run);
      for (const [key, value] of Object.entries(wanted)) {
        // Plain black is how a cell without a colour is drawn.
        const same = key === 'color' ? (value || '#000000') === (cell.color || '#000000') : value === cell[key];
        if (same) delete look[key];
        else look[key] = value;
      }
      return { text: run.text, ...look };
    });
    return tidy([...slice(all, 0, from), ...changed, ...slice(all, to, length)]);
  }

  // The pieces to draw while the words are written: cut where the chosen characters start and end, each knowing
  // where it starts in the words and whether it is chosen.
  function editPieces(runs, cellStyle, start, end) {
    const low = Math.min(start, end);
    const high = Math.max(start, end);
    const out = [];
    let at = 0;
    for (const piece of pieces(runs, cellStyle)) {
      const from = at;
      at += piece.text.length;
      const cuts = [...new Set([from, Math.min(Math.max(low, from), at), Math.min(Math.max(high, from), at), at])];
      for (let index = 0; index < cuts.length - 1; index += 1) {
        if (cuts[index + 1] <= cuts[index]) continue;
        const text = piece.text.slice(cuts[index] - from, cuts[index + 1] - from);
        out.push({ ...piece, text, from: cuts[index], chosen: low < high && cuts[index] >= low && cuts[index + 1] <= high });
      }
    }
    return out;
  }

  // The place in the words under the pointer: a character of a drawn piece, or before or after all of them.
  function offsetAt(drawn, hit) {
    const length = drawn.reduce((total, piece) => Math.max(total, piece.from + piece.text.length), 0);
    const piece = Number.isInteger(hit?.piece) ? drawn[hit.piece] : null;
    if (piece) return piece.from + Math.max(0, Math.min(Number(hit.offset) || 0, piece.text.length));
    return hit?.before ? 0 : length;
  }

  // How many characters were typed at one place in the words, and nothing else changed. 0 when the words changed
  // in any other way.
  function typedAt(before, after, at) {
    const old = String(before ?? '');
    const now = String(after ?? '');
    const count = now.length - old.length;
    if (count <= 0 || !Number.isInteger(at) || at < 0 || at > old.length) return 0;
    return now.slice(0, at) === old.slice(0, at) && now.slice(at + count) === old.slice(at) ? count : 0;
  }

  // The word around a place in the words, as a double-click chooses it.
  function wordAt(text, offset) {
    const isWord = character => /[\p{L}\p{N}_]/u.test(character ?? '');
    let start = Math.max(0, Math.min(offset, text.length));
    if (!isWord(text[start]) && start > 0 && isWord(text[start - 1])) start -= 1;
    if (!isWord(text[start])) return { start, end: Math.min(text.length, start + 1) };
    let end = start;
    while (start > 0 && isWord(text[start - 1])) start -= 1;
    while (end < text.length && isWord(text[end])) end += 1;
    return { start, end };
  }

  /* ---------- drawing ---------- */
  // The pieces to draw, each with its whole look: the run's own look over the cell's.
  function pieces(runs, cellStyle) {
    const cell = cleanLook(cellStyle);
    return runs.map(run => {
      const look = { ...cell, ...cleanLook(run) };
      return {
        text: run.text,
        fontFamily: look.fontFamily || null,
        fontSize: look.fontSize || null,
        bold: look.bold === true,
        italic: look.italic === true,
        underline: look.underline === true,
        color: look.color || null
      };
    });
  }

  return Object.freeze({ MOST_RUNS, LOOK_KEYS, cleanLook, cleanRuns, tidy, fit, fitAll, fromExcel, toExcel, afterEdit, afterCellLook, afterFill, pieces, canHoldRuns, lookOfRange, applyToRange, editPieces, offsetAt, wordAt, typedAt });
});
