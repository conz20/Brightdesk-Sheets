// Themes: eight colours for charts and shapes, a look for headings, and a font for the whole workbook.
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskSheetThemes = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  // The fonts are ones that computers already have, with others of the same kind behind them.
  const PLAIN = 'Inter, system-ui, sans-serif';
  const theme = (name, colours, fill, ink, font = PLAIN, excelFont = 'Calibri') =>
    Object.freeze({
      name,
      colours: colours.split(' '),
      heading: { fill, ink },
      font,
      excelFont
    });
  const THEMES = Object.freeze({
    brightdesk: theme('Brightdesk', '#257DE0 #F47230 #00B894 #F2A600 #EE7FAC #008A17 #6A4CE2 #EC4647', '#EDF7F1', '#1E6847'),
    ocean: theme('Ocean', '#0B6FA4 #17A2B8 #2E4A7D #5AB1BB #F2A541 #7C9EB2 #3D5A80 #E76F51', '#E3F1F7', '#0B4F71'),
    forest: theme('Forest', '#3B7A57 #A3B18A #B5651D #588157 #D4A373 #6B705C #8A9A5B #BC6C25', '#E9F0E4', '#2F5233'),
    sunset: theme('Sunset', '#D1495B #EDAE49 #7B2D5B #F79256 #00798C #C9563C #9A5AA0 #B08900', '#FCEBE4', '#8F2D3C'),
    berry: theme('Berry', '#8E3B9E #D6457F #4B4E9E #F28AB2 #2A9D8F #B565A7 #6D597A #E56B6F', '#F5E9F7', '#6A2677'),
    stone: theme(
      'Stone',
      '#4A5568 #A0715E #718096 #C08552 #5F7A76 #8D99AE #2D3748 #B7A57A',
      '#EDEFF2',
      '#2D3748',
      'Georgia, "Times New Roman", serif',
      'Georgia'
    ),
    bright: theme(
      'Bright',
      '#E63946 #1D6FE0 #FFB703 #2A9D3A #8338EC #FB5607 #00A6A6 #FF4D9D',
      '#FFF3CD',
      '#7A3E00',
      '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
      'Trebuchet MS'
    ),
    grey: theme('Black and white', '#303030 #6E6E6E #9A9A9A #4D4D4D #BDBDBD #858585 #1A1A1A #ABABAB', '#EEEEEE', '#222222')
  });
  const has = id => typeof id === 'string' && Object.hasOwn(THEMES, id);
  const of = id => THEMES[has(id) ? id : 'brightdesk'];

  // The light version that fills a shape.
  const pale = colour =>
    `#${[1, 3, 5]
      .map(at =>
        Math.round(255 - (255 - parseInt(colour.slice(at, at + 2), 16)) * 0.16)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`.toUpperCase();

  // Colours from the old theme become the same place in the new one. Colours a person chose stay.
  function swap(from, to) {
    const [old, next] = [of(from), of(to)];
    const map = new Map([
      ...old.colours.flatMap((colour, at) => [
        [colour, next.colours[at]],
        [pale(colour), pale(next.colours[at])]
      ]),
      [old.heading.fill, next.heading.fill],
      [old.heading.ink, next.heading.ink]
    ]);
    return colour => (typeof colour === 'string' && map.get(colour.toUpperCase())) || colour;
  }
  function recolour(styles, from, to) {
    const change = swap(from, to);
    return Object.fromEntries(
      Object.entries(styles || {}).map(([address, style]) => [
        address,
        {
          ...style,
          ...(style.fill ? { fill: change(style.fill) } : {}),
          ...(style.color ? { color: change(style.color) } : {})
        }
      ])
    );
  }
  function recolourShapes(shapes, from, to) {
    const change = swap(from, to);
    return (shapes || []).map(item => ({
      ...item,
      ...Object.fromEntries(['fill', 'line', 'ink', 'colour'].filter(key => item[key]).map(key => [key, change(item[key])]))
    }));
  }
  // Lighter, so it stands out on a dark sheet.
  const onDark = colour =>
    `#${[1, 3, 5]
      .map(at => {
        const part = parseInt(colour.slice(at, at + 2), 16);
        return Math.round(part + (255 - part) * 0.28)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')}`.toUpperCase();

  /* ---------- Excel ---------- */
  function toExcel(xml, id) {
    const { name, colours, excelFont } = of(id);
    const font = part => new RegExp(`(<a:${part}>\\s*<a:latin typeface=")[^"]*`);
    return colours
      .slice(0, 6)
      .reduce((made, colour, at) => made.replace(new RegExp(`(<a:accent${at + 1}>\\s*<a:srgbClr val=")[^"]*`), `$1${colour.slice(1)}`), xml)
      .replace(/(<a:theme\b[^>]*\bname=")[^"]*/, `$1Brightdesk ${name}`)
      .replace(font('majorFont'), `$1${excelFont}`)
      .replace(font('minorFont'), `$1${excelFont}`);
  }
  function fromExcel(xml) {
    const name = /<a:theme\b[^>]*\bname="Brightdesk ([^"]*)"/.exec(xml || '')?.[1];
    return Object.keys(THEMES).find(id => THEMES[id].name === name);
  }

  return Object.freeze({ pale, THEMES, has, of, recolour, recolourShapes, onDark, toExcel, fromExcel });
});
