// A short mark for what every template holds now. A test compares it with the mark kept with the pictures, so no picture goes out of date unseen.
'use strict';

const crypto = require('node:crypto');
const { items, build } = require('../src/sheets-templates');

const mark = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
// The paper a template is printed on cannot be seen in its picture, so it does not make the picture old.
function inPicture(workbook) {
  const worksheets = workbook.worksheets.map(sheet => {
    const { paper, ...extras } = sheet.extras || {};
    const { extras: all, ...rest } = sheet;
    return Object.keys(extras).length ? { ...sheet, extras } : rest;
  });
  return { ...workbook, worksheets };
}
const fingerprints = () => Object.fromEntries(items.map(({ id }) => [id, mark(inPicture(build(id)))]));

module.exports = { fingerprints };
