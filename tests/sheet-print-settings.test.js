'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const pageLayout = require('../src/page-layout');
const { createPrintRequest } = require('../src/sheet-print-settings');

test('sheet print settings default to A4 portrait with normal margins', () => {
  assert.deepEqual(createPrintRequest({}, pageLayout), {
    pageSize: 'A4',
    orientation: 'portrait',
    margins: { marginType: 'custom', top: 96, bottom: 96, left: 96, right: 96 },
    printBackground: true
  });
});

test('sheet print settings map supported paper size, orientation and margin presets', () => {
  assert.deepEqual(createPrintRequest({
    size: 'Letter',
    orientation: 'landscape',
    margin: 'narrow'
  }, pageLayout), {
    pageSize: 'Letter',
    orientation: 'landscape',
    margins: { marginType: 'custom', top: 48, bottom: 48, left: 48, right: 48 },
    printBackground: true
  });
  assert.deepEqual(createPrintRequest({
    size: 'Legal',
    orientation: 'portrait',
    margin: 'wide'
  }, pageLayout).margins, {
    marginType: 'custom', top: 144, bottom: 144, left: 144, right: 144
  });
});

test('unsupported page settings safely fall back to Brightdesk defaults', () => {
  assert.deepEqual(createPrintRequest({
    size: 'A0',
    orientation: 'diagonal',
    margin: 'huge'
  }, pageLayout), createPrintRequest({}, pageLayout));
});

test('print settings require the trusted shared page-layout contract', () => {
  assert.throws(() => createPrintRequest({}, null), /page layout helper/i);
});
