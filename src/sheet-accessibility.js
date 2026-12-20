// The accessibility checker: finds what some people could not see, read or use, and says how to put it right.
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(
    inNode ? require('./sheet-references.js') : root.BrightdeskSheetReferences,
    inNode ? require('./sheet-links.js') : root.BrightdeskSheetLinks
  );
  if (inNode) module.exports = api;
  else root.BrightdeskSheetAccessibility = api;
})(typeof window === 'undefined' ? globalThis : window, (references, links) => {
  'use strict';

  const light = colour => {
    const [r, g, b] = [1, 3, 5].map(at => {
      const share = parseInt(colour.slice(at, at + 2), 16) / 255;
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  function contrast(one, two) {
    const [high, low] = [light(one), light(two)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  }
  const USUAL = /^(?:picture|image|photo|screenshot|img|dsc|pxl)?[\s_-]*[\d()_\-\s]*(?:\.[a-z0-9]{2,5})?$/i;
  const isDescribed = words => {
    const text = String(words ?? '').trim();
    return text.length > 2 && !USUAL.test(text) && !/\.(?:png|jpe?g|gif|webp)$/i.test(text);
  };
  const EMPTY_WORDS = /^(?:click\s*)?(?:here|this|link|more|read more|page|website)$/i;
  const MOST = 100;
  const nameOf = (row, col) => references.toLetters(col) + (row + 1);
  const wordsAt = (cells, address) => {
    const [, letters, digits] = /^([A-Z]+)(\d+)$/.exec(address);
    return String(cells[digits - 1]?.[references.toIndex(letters)] ?? '').trim();
  };

  function check({ name, cells, styles = {}, extras = {} }, sheetCount) {
    const found = [];
    const report = (kind, problem, why, more = {}) => found.push({ kind, problem, why, ...more });
    if (sheetCount > 1 && /^Sheet\s*\d+$/i.test(name))
      report(
        'name',
        `This sheet is called “${name}”`,
        'A name that says what is on the sheet helps people find their way. Double-click the name at the bottom to change it.'
      );
    for (const picture of extras.pictures || [])
      if (!isDescribed(picture.name))
        report('picture', 'This picture has no description', 'Say in a few words what it shows, so people who cannot see it know what is there.', {
          id: picture.id
        });
    for (const chart of extras.charts || [])
      if (!chart.title.trim())
        report('chart', 'This chart has no title', 'A title tells everyone what the chart is about, also when it is read aloud.', { id: chart.id });
    for (const range of (extras.merges || []).slice(0, MOST))
      report('merged', 'These cells are merged', 'Merged cells can make it hard to move through a sheet with the keyboard or a screen reader.', {
        cell: nameOf(range.top, range.left)
      });
    for (const [address, style] of Object.entries(styles)) {
      if (found.length >= MOST) break;
      if (!style.color || !/^[A-Z]+\d+$/.test(address) || !wordsAt(cells, address)) continue;
      // Large or bold words may have a little less contrast.
      const isLarge = style.fontSize >= 18 || (style.bold && style.fontSize >= 14);
      if (contrast(style.color, style.fill || '#FFFFFF') < (isLarge ? 3 : 4.5))
        report('contrast', 'These words are hard to see', 'Choose a darker or lighter colour for the words or the cell.', { cell: address });
    }
    for (const [address, { to }] of Object.entries(extras.links || {}))
      if (EMPTY_WORDS.test(wordsAt(cells, address)))
        report(
          'link',
          'The words of this link do not say where it goes',
          `Write where it goes, for example the name of the page. It opens ${links.describe(to)}.`,
          { cell: address }
        );
    for (const rule of extras.rules || [])
      if (rule.type === 'icons' && rule.only)
        report('icons', 'These cells show only icons', 'People who cannot see the icons get nothing. Show the numbers too.', {
          cell: nameOf(rule.range.top, rule.range.left)
        });
    return found;
  }

  return Object.freeze({ check, contrast, isDescribed });
});
