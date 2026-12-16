'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSheetPrintHtml, MAX_PRINT_CELLS } = require('../src/sheet-print-document');

function sampleDocument(overrides = {}) {
  return {
    title: 'Quarterly <Budget>',
    subtitle: 'West & East',
    columns: 2,
    rows: [{
      number: 7,
      cells: [
        { text: 'Revenue', style: { bold: true, fill: '#EDF7F1', color: '#24334B', fontFamily: 'Aptos' } },
        { text: '1,250', style: { italic: true, underline: true } }
      ]
    }],
    ...overrides
  };
}

test('print document escapes worksheet text and creates a standalone printable table', () => {
  const html = createSheetPrintHtml(sampleDocument({
    title: '</title><script>bad()</script>',
    rows: [{
      number: 7,
      cells: [
        { text: '</td><script>bad()</script>' },
        { text: 'A & B' }
      ]
    }]
  }));

  assert.match(html, /&lt;\/title&gt;&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /&lt;\/td&gt;&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /<th scope="col">A<\/th>/);
  assert.match(html, /<th scope="col">B<\/th>/);
  assert.match(html, /<th class="row-header" scope="row">7<\/th>/);
  assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
  assert.match(html, /display: table-header-group/);
  assert.match(html, /body\{padding:0\}/);
});

test('print document preserves only validated cell formatting', () => {
  const html = createSheetPrintHtml(sampleDocument());

  assert.match(html, /font-weight:700/);
  assert.match(html, /font-style:italic/);
  assert.match(html, /text-decoration:underline/);
  assert.match(html, /background-color:#EDF7F1/);
  assert.match(html, /color:#24334B/);
  assert.match(html, /font-family:&quot;Aptos&quot;/);
});

test('print document drops unsupported CSS values instead of embedding them', () => {
  const html = createSheetPrintHtml(sampleDocument({
    rows: [{
      number: 1,
      cells: [{
        text: 'Safe',
        style: {
          fill: 'red;background-image:url(https://example.invalid/x)',
          color: 'url(javascript:alert(1))',
          fontFamily: 'Aptos; background-image: url(https://example.invalid)'
        }
      }, { text: '' }]
    }]
  }));

  assert.doesNotMatch(html, /background-image|javascript:|example\.invalid/);
});

test('print document rejects malformed or oversized worksheet data', () => {
  assert.throws(() => createSheetPrintHtml(null), /document object/i);
  assert.throws(() => createSheetPrintHtml(sampleDocument({ columns: 0 })), /columns/i);
  assert.throws(() => createSheetPrintHtml(sampleDocument({
    rows: [{ number: 1, cells: [{ text: 'only one cell' }] }]
  })), /exactly 2 cells/i);
  const wideRow = Array(16384).fill({ text: '' });
  const oversizedRows = Array.from({ length: 16 }, (_, index) => ({
    number: index + 1,
    cells: wideRow
  }));
  assert.throws(() => createSheetPrintHtml(sampleDocument({
    columns: 16384,
    rows: oversizedRows
  })), /250,000-cell print limit/i);
  assert.throws(() => createSheetPrintHtml(sampleDocument({
    rows: [{ number: 1, cells: [{ text: 'x'.repeat(32769) }, { text: '' }] }]
  })), /Print cell A1 is too long for a print document/i);
});

test('print document rejects sparse worksheet rows and cells', () => {
  const sparseRows = [];
  sparseRows.length = 1;
  assert.throws(() => createSheetPrintHtml(sampleDocument({ rows: sparseRows })), /row 1.*valid worksheet row number/i);

  const sparseCells = [];
  sparseCells.length = 2;
  sparseCells[1] = { text: '' };
  assert.throws(() => createSheetPrintHtml(sampleDocument({
    rows: [{ number: 1, cells: sparseCells }]
  })), /cell A1 must be an object/i);
});

test('print document rejects invalid worksheet row numbers', () => {
  assert.throws(() => createSheetPrintHtml(sampleDocument({
    rows: [{ number: 0, cells: [{ text: '' }, { text: '' }] }]
  })), /row number/i);
});
