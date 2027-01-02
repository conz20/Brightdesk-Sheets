'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ID, NAME, create } = require('../src/frame/developer-tab.js');

const shelf = (start = {}) => {
  const kept = new Map(Object.entries(start));
  return { getItem: key => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };
};
const tabs = ['home', 'view', 'help'];

test('the Developer tab is not on the ribbon until it is turned on', () => {
  const tab = create({ storage: shelf(), store: 'here', changed() {} });
  assert.equal(tab.isOn(), false);
  assert.deepEqual(tab.among(tabs, ID), tabs);
});

test('once turned on it stays after a restart, and once turned off it stays away', () => {
  const storage = shelf();
  const seen = [];
  const open = () => create({ storage, store: 'here', changed: on => seen.push(on) });
  open().set(true);
  assert.equal(open().isOn(), true);
  const withTab = open().among(tabs, ID);
  assert.deepEqual(withTab, ['home', 'view', 'developer', 'help']);
  assert.deepEqual(open().among(withTab, ID), withTab);
  open().set(false);
  assert.equal(open().isOn(), false);
  assert.deepEqual(open().among(withTab, ID), tabs);
  assert.deepEqual(seen, [true, false]);
});

test('it stands before Help, whether tabs are names or pairs, and last without Help', () => {
  const tab = create({ storage: shelf({ here: 'on' }), store: 'here', changed() {} });
  const pairs = [
    ['view', 'View'],
    ['help', 'Help']
  ];
  assert.deepEqual(tab.among(pairs, [ID, NAME]), [pairs[0], ['developer', 'Developer'], pairs[1]]);
  assert.deepEqual(tab.among(['home'], ID), ['home', 'developer']);
});

test('the Options page turns it on and off', () => {
  const tab = create({ storage: shelf(), store: 'here', changed() {} });
  const [choice] = tab.setting().items;
  assert.equal(choice.caption, 'Show the Developer tab');
  choice.pick();
  assert.equal(choice.current(), true);
  choice.pick();
  assert.equal(choice.current(), false);
});

test('anything else that was kept, or storage that cannot be used, leaves it off and breaks nothing', () => {
  assert.equal(create({ storage: shelf({ here: 'yes' }), store: 'here', changed() {} }).isOn(), false);
  const broken = {
    getItem() {
      throw new Error('no');
    },
    setItem() {
      throw new Error('no');
    }
  };
  const tab = create({ storage: broken, store: 'here', changed() {} });
  assert.equal(tab.isOn(), false);
  tab.set(true);
  assert.equal(tab.isOn(), true);
});
