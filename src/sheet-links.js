// Links in cells: to a web page, an email address or a place in the workbook. Places are kept with # in front.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetLinks = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const CELLS = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Z]{1,3})\$?([1-9]\d{0,6}))?$/i;
  const EMAIL = /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/;
  const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:[/?#:]\S*)?$/i;
  const same = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

  // Only these may leave the workbook. They open in the browser or mail program of the person.
  function mayOpen(to) {
    if (typeof to !== 'string' || to.length > 2048) return false;
    try {
      const { protocol, hostname, pathname, username, password } = new URL(to);
      if (protocol === 'mailto:') return EMAIL.test(decodeURIComponent(pathname));
      return ['http:', 'https:'].includes(protocol) && Boolean(hostname) && !username && !password;
    } catch {
      return false;
    }
  }
  const isPlace = to => typeof to === 'string' && /^#./.test(to) && to.length <= 2048;
  const isLink = to => isPlace(to) || mayOpen(to);

  function splitPlace(words) {
    const cut = words.lastIndexOf('!');
    if (cut < 0) return { sheet: null, rest: words };
    const name = words.slice(0, cut);
    return {
      sheet: /^'.*'$/.test(name) ? name.slice(1, -1).replace(/''/g, "'") : name,
      rest: words.slice(cut + 1)
    };
  }
  const writeSheet = name => (/^[A-Za-z_][\w.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);

  function read(text, { sheets = [], names = [] } = {}) {
    const words = String(text ?? '').trim();
    if (!words) throw new Error('Write where the link goes.');
    if (/^(?:https?:|mailto:)/i.test(words)) {
      if (!mayOpen(words)) throw new Error('This address is not complete. A web address looks like https://example.com.');
      return words;
    }
    if (EMAIL.test(words)) return `mailto:${words}`;
    const { sheet, rest } = splitPlace(words.replace(/^#/, ''));
    const found = sheet === null ? null : sheets.find(name => same(name, sheet));
    if (CELLS.test(rest) && (sheet === null || found)) return `#${found ? `${writeSheet(found)}!` : ''}${rest.replace(/\$/g, '').toUpperCase()}`;
    const name = sheet === null && names.find(item => same(item, rest));
    if (name) return `#${name}`;
    if (DOMAIN.test(words)) {
      const to = new URL(`https://${words}`).href;
      if (mayOpen(to)) return to;
    }
    throw new Error(
      sheet !== null && !found
        ? `There is no sheet called “${sheet}”.`
        : 'Use a web address such as example.com, an email address, or a place such as B5 or Costs!B5.'
    );
  }
  // Where in the workbook a link goes: a cell, or a name.
  function placeOf(to) {
    const { sheet, rest } = splitPlace(to.slice(1));
    const found = CELLS.exec(rest);
    return found ? { sheet, cell: `${found[1]}${found[2]}`.toUpperCase() } : { name: rest };
  }
  // The link of =HYPERLINK("…") or =HYPERLINK(B1).
  function ofFormula(formula, valueOf) {
    const found = /^=\s*HYPERLINK\(\s*(?:"((?:[^"]|"")*)"|(\$?[A-Z]{1,3}\$?\d+))\s*[,)]/i.exec(String(formula ?? ''));
    if (!found) return null;
    return found[2] ? String(valueOf(found[2].replace(/\$/g, '').toUpperCase()) ?? '') : found[1].replace(/""/g, '"');
  }
  const describe = to => (to.startsWith('#') ? to.slice(1) : to.replace(/^mailto:/i, ''));

  return Object.freeze({ read, mayOpen, isLink, placeOf, ofFormula, describe });
});
