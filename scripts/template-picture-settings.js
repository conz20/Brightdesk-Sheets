// What to photograph for the New page of Brightdesk Sheets: the sheet itself, with its column letters and row numbers.
'use strict';

module.exports = {
  items: require('../src/sheets-templates').items,
  // Light and dark, chosen the way the product does: the stored choice, and the bd-dark mark on <html>.
  themes: ['light', 'dark'],
  theme: theme =>
    `localStorage.setItem('brightdesk-window-theme', '${theme}'); document.documentElement.classList.toggle('bd-dark', ${theme === 'dark'}); 1`,
  width: 1440,
  height: 1100,
  size: 1200,
  quality: 0.8,
  shots: `number => {
    if (number > 1) return null;
    const { x, y } = document.querySelector('#sheet-wrap, .sheet-wrap, .sheet-scroll').getBoundingClientRect();
    return { x, y, width: 1280, height: 800 };
  }`
};
