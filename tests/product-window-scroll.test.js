'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const shellCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'product-window.css'), 'utf8');
const scrollPanels = [
  'todo-content',
  'lists-main',
  'forms-main',
  'planner-main',
  'database-main',
  'workspace-main'
];

test('long product work areas remain vertically reachable inside the product window', () => {
  const normalizedCss = shellCss.replace(/\s+/g, ' ').trim();
  const selectorStart = normalizedCss.indexOf('html.is-product-window .todo-content,');
  assert.ok(selectorStart >= 0, 'the six long work areas must use one shared scroll rule');
  const open = normalizedCss.indexOf('{', selectorStart);
  const close = normalizedCss.indexOf('}', open);
  assert.ok(close > open, 'the shared long-content scroll rule must be closed');
  const selectors = normalizedCss.slice(selectorStart, open);
  const declarations = normalizedCss.slice(open + 1, close);
  for (const panel of scrollPanels) {
    assert.ok(selectors.includes(`html.is-product-window .${panel}`), `${panel} must use the shared scroll rule`);
  }
  assert.ok(declarations.includes('min-height: 0'), 'long work areas must be able to shrink inside the window');
  assert.ok(declarations.includes('overflow-y: auto'), 'long work areas must provide vertical scrolling');
});
