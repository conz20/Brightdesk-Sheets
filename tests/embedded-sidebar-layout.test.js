import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const names = ['todo', 'lists', 'forms', 'planner', 'database', 'workspace'];

function lastMediaBlock(label) {
  const start = css.lastIndexOf(label);
  assert.ok(start >= 0, label + ' rule must exist');
  const end = css.indexOf('\n}', start);
  assert.ok(end > start, label + ' rule must be closed');
  return css.slice(start, end);
}

test('the six embedded workspace navigation sidebars share a 192 px desktop column', () => {
  const desktop = lastMediaBlock('@media (min-width: 761px)');
  for (const name of names) {
    assert.match(desktop, new RegExp('\\.' + name + '-app\\s*\\{[^}]*grid-template-columns:\\s*192px\\s+minmax\\(0,\\s*1fr\\)'));
    assert.match(desktop, new RegExp('\\.' + name + '-sidebar\\s*\\{[^}]*width:\\s*192px;\\s*min-width:\\s*192px'));
  }
});

test('narrow desktop windows keep the existing stacked inner workspace layout', () => {
  const narrow = lastMediaBlock('@media (max-width: 760px)');
  for (const name of names) {
    assert.ok(narrow.includes('.' + name + '-app'), name + ' workspace must be included in the stacked layout');
    assert.ok(narrow.includes('.' + name + '-sidebar'), name + ' sidebar must be included in the stacked layout');
  }
  assert.ok(narrow.includes('grid-template-columns: 1fr'), 'workspace columns must stack');
  assert.ok(narrow.includes('width: auto; min-width: 0'), 'inner sidebars must become fluid');
});
