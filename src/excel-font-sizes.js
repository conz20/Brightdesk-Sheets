'use strict';

// Excel font sizes go in halves, such as 10.5. ExcelJS reads every number of this kind
// as a whole one, which turns 10.5 into 10, so the size of a font is read again here.
const IntegerXform = require('exceljs/lib/xlsx/xform/simple/integer-xform');

const readWhole = IntegerXform.prototype.parseOpen;
IntegerXform.prototype.parseOpen = function parseOpen(node) {
  const isOwn = readWhole.call(this, node);
  if (isOwn && this.tag === 'sz') this.model = Number.parseFloat(node.attributes[this.attr]);
  return isOwn;
};
