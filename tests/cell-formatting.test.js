const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeCellStyle,
  formatCellDisplay,
  updateCellStyle,
  removeCellStyle,
  updateCellStylesInRange,
  removeCellStylesInRange,
  fillCellStylesDown,
  fillCellStylesRight
} = require('../src/cell-formatting');

test('normalizes supported cell formatting without accepting arbitrary properties', () => {
  assert.deepEqual(normalizeCellStyle({
    bold: true,
    italic: true,
    underline: true,
    fill: '#E8F4EC',
    color: '#20543A',
    fontFamily: 'Aptos Display',
    numberFormat: 'currency',
    unexpected: 'ignored'
  }), {
    bold: true,
    italic: true,
    underline: true,
    fill: '#E8F4EC',
    color: '#20543A',
    fontFamily: 'Aptos Display',
    numberFormat: 'currency'
  });
});

test('accepts any plain font name and rejects anything that is not one', () => {
  assert.equal(normalizeCellStyle({ fontFamily: 'Inter' }).fontFamily, 'Inter');
  assert.equal(normalizeCellStyle({ fontFamily: 'Roboto' }).fontFamily, 'Roboto');
  assert.equal(normalizeCellStyle({ fontFamily: 'Open Sans' }).fontFamily, 'Open Sans');
  assert.equal(normalizeCellStyle({ fontFamily: 'IBM Plex Sans' }).fontFamily, 'IBM Plex Sans');
  assert.equal(normalizeCellStyle({ fontFamily: 'Playfair Display' }).fontFamily, 'Playfair Display');
  assert.equal(normalizeCellStyle({ fontFamily: 'Archivo' }).fontFamily, 'Archivo');
  assert.equal(normalizeCellStyle({ fontFamily: 'Geist Mono' }).fontFamily, 'Geist Mono');
  assert.equal(normalizeCellStyle({ fontFamily: 'Carter One' }).fontFamily, 'Carter One');
  assert.equal(normalizeCellStyle({ fontFamily: 'Aptos' }).fontFamily, 'Aptos');
  assert.equal(normalizeCellStyle({ fontFamily: 'Aptos Display' }).fontFamily, 'Aptos Display');
  assert.equal(normalizeCellStyle({ fontFamily: 'Aptos Mono' }).fontFamily, 'Aptos Mono');
  assert.equal(normalizeCellStyle({ fontFamily: 'Aptos Narrow' }).fontFamily, 'Aptos Narrow');
  assert.equal(normalizeCellStyle({ fontFamily: 'Aptos Serif' }).fontFamily, 'Aptos Serif');
  assert.equal(normalizeCellStyle({ fontFamily: 'url(javascript:alert(1))' }).fontFamily, null);
  assert.equal(normalizeCellStyle({ fontFamily: 'Inter"; color: red' }).fontFamily, null);
  for (const family of ['Calibri', 'Noto Sans JP', 'Khmer Busra', 'メイリオ']) assert.equal(normalizeCellStyle({ fontFamily: family }).fontFamily, family);
});

test('preserves a selected font family when formatting a cell range', () => {
  const styles = updateCellStylesInRange({}, {
    top: 0, left: 0, bottom: 1, right: 1
  }, { fontFamily: 'Aptos Mono' });
  assert.equal(styles.A1.fontFamily, 'Aptos Mono');
  assert.equal(styles.B1.fontFamily, 'Aptos Mono');
  assert.equal(styles.A2.fontFamily, 'Aptos Mono');
  assert.equal(styles.B2.fontFamily, 'Aptos Mono');
});

test('rejects unsafe colours and unknown number formats', () => {
  assert.equal(normalizeCellStyle({ fill: 'url(javascript:alert(1))' }).fill, null);
  assert.equal(normalizeCellStyle({ color: 'red; background:url(x)' }).color, null);
  assert.equal(normalizeCellStyle({ numberFormat: 'custom-code' }).numberFormat, 'general');
});

test('formats numeric values for number, currency and percentage without changing raw data', () => {
  assert.equal(formatCellDisplay('1234.5', { numberFormat: 'number' }), '1,234.50');
  assert.equal(formatCellDisplay('1234.5', { numberFormat: 'currency' }), '$1,234.50');
  assert.equal(formatCellDisplay('0.25', { numberFormat: 'percent' }), '25.00%');
  assert.equal(formatCellDisplay('text', { numberFormat: 'currency' }), 'text');
});

test('formats valid ISO dates and leaves invalid date text unchanged', () => {
  assert.equal(formatCellDisplay('2026-11-14', { numberFormat: 'date' }), '14/11/2026');
  assert.equal(formatCellDisplay('not-a-date', { numberFormat: 'date' }), 'not-a-date');
});

test('updates one cell style without mutating other cells', () => {
  const styles = { A1: { bold: true }, B2: { italic: true } };
  const updated = updateCellStyle(styles, 'A1', { italic: true, fill: '#E8F4EC' });
  assert.deepEqual(updated.A1, { bold: true, italic: true, underline: false, fill: '#E8F4EC', color: null, fontFamily: null, numberFormat: 'general' });
  assert.deepEqual(updated.B2, { italic: true });
  assert.deepEqual(styles.A1, { bold: true });
});

test('removes a cell style when all formatting is reset', () => {
  assert.deepEqual(removeCellStyle({ A1: { bold: true } }, 'A1'), {});
});

test('applies formatting to every cell in a selected rectangular range', () => {
  const styles = updateCellStylesInRange({ C3: { italic: true } }, {
    top: 0, left: 0, bottom: 1, right: 1
  }, { bold: true, fill: '#EDF7F1' });

  assert.equal(styles.A1.bold, true);
  assert.equal(styles.B1.bold, true);
  assert.equal(styles.A2.bold, true);
  assert.equal(styles.B2.bold, true);
  assert.equal(styles.C3.italic, true);
  assert.equal(styles.C3.bold, undefined);
});

test('clears formatting only inside the selected rectangular range', () => {
  const styles = removeCellStylesInRange({
    A1: { bold: true }, B1: { italic: true }, C1: { underline: true }
  }, { top: 0, left: 0, bottom: 0, right: 1 });

  assert.deepEqual(styles, { C1: { underline: true } });
});

test('rejects style ranges that exceed the worksheet cell limit', () => {
  assert.throws(() => updateCellStylesInRange({}, {
    top: 0, left: 0, bottom: 500, right: 500
  }, { bold: true }), /250,000-cell limit/i);
});

test('Fill Down copies the first row formatting through the selected range', () => {
  const styles = fillCellStylesDown({
    A1: { bold: true, fill: '#EDF7F1' },
    A2: { italic: true },
    B1: { numberFormat: 'currency' }
  }, { top: 0, left: 0, bottom: 2, right: 1 });

  assert.deepEqual(styles.A2, normalizeCellStyle(styles.A1));
  assert.deepEqual(styles.A3, normalizeCellStyle(styles.A1));
  assert.deepEqual(styles.B2, normalizeCellStyle(styles.B1));
  assert.deepEqual(styles.B3, normalizeCellStyle(styles.B1));
});

test('Fill Right copies the first column formatting across the selected range', () => {
  const styles = fillCellStylesRight({
    A1: { bold: true },
    B1: { italic: true },
    A2: { fill: '#EDF7F1' }
  }, { top: 0, left: 0, bottom: 1, right: 2 });

  assert.deepEqual(styles.B1, normalizeCellStyle(styles.A1));
  assert.deepEqual(styles.C1, normalizeCellStyle(styles.A1));
  assert.deepEqual(styles.B2, normalizeCellStyle(styles.A2));
  assert.deepEqual(styles.C2, normalizeCellStyle(styles.A2));
});

test('fill operations remove destination formatting when the source cell is unformatted', () => {
  const styles = fillCellStylesDown({
    A2: { bold: true },
    A3: { italic: true }
  }, { top: 0, left: 0, bottom: 2, right: 0 });
  assert.deepEqual(styles, {});
});

test('text on a filled cell stays readable in light and dark mode', () => {
  const { textColourOn } = require('../src/cell-formatting');
  const { applyTableStyles } = require('../src/sheet-tables');
  const light = colour => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const styles = applyTableStyles({}, { range: { top: 0, left: 0, bottom: 3, right: 1 } });
  const band = normalizeCellStyle(styles.A2);
  assert.ok(band.fill, 'the first table row has a fill');
  assert.equal(band.color, null, 'the table leaves the text colour to Sheets');
  assert.ok(contrast(band.fill, textColourOn(band.fill)) >= 4.5);
  for (const fill of ['#FFFFFF', '#FFF2CC', '#F4CCCC', '#1F1F24', '#12703F', '#7433A8']) assert.ok(contrast(fill, textColourOn(fill)) >= 4.5, fill);
});

test('the grid uses the readable colour for every filled cell without its own text colour', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.match(app, /input\.style\.color = style\.color \|\| \(launchAppId === 'sheets' && style\.fill \? cellFormatting\.textColourOn\(style\.fill\) : ''\);/);
});
