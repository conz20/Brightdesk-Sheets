'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readChoices } = require('../src/frame/status-bar-menu.js');

const items = [{ id: 'words', caption: 'Word count' }, {}, { id: 'caps', caption: 'Caps Lock', off: true }];

test('the bottom bar starts with the usual things showing', () => {
  assert.deepEqual(readChoices(null, items), { words: true, caps: false });
});

test('the bottom bar remembers what was chosen and ignores damaged or unknown choices', () => {
  assert.deepEqual(readChoices('{"words":false,"caps":true,"gone":true}', items), { words: false, caps: true });
  assert.deepEqual(readChoices('{"words":"no"}', items), {
    words: true,
    caps: false
  });
  assert.deepEqual(readChoices('not json', items), {
    words: true,
    caps: false
  });
});
