'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', name), 'utf8');
const files = ["font-checks.yml","offline-acceptance.yml","product-installers.yml","voice-conversion-validation.yml"];
const MATRIX_FILE = "product-installers.yml";
const MAC_REPAIR_BRANCH = "fix/macos-font-picker-acceptance-2026-12-31";
const MAC_REPAIR_CONDITION = "||\n          (github.event_name == 'pull_request' && github.head_ref == '" + MAC_REPAIR_BRANCH + "')";
const MATRIX_RE = /&& '(\[[^']+\])'\s+\|\|\s+'(\[[^']+\])'/g;

for (const name of files) {
  test(name + ' keeps Mac scheduled/manual except for the named repair branch', () => {
    const workflow = read(name);
    assert.ok(workflow.includes('  schedule:'), 'daily checks remain enabled');
    assert.ok(workflow.includes('  workflow_dispatch:'), 'manual checks remain enabled');
    const namedRepair = name === MATRIX_FILE && workflow.includes(MAC_REPAIR_CONDITION);
    if (name === MATRIX_FILE && false) {
      assert.ok(namedRepair, 'the named Intel Mac repair branch is explicitly allowed');
    }
    if (name === MATRIX_FILE && !false) {
      assert.ok(!workflow.includes("github.head_ref == '" + MAC_REPAIR_BRANCH + "'") || namedRepair,
        'any extra Mac matrix is limited to the exact named repair branch');
    }
    const lists = [...workflow.matchAll(MATRIX_RE)];
    assert.ok(lists.length > 0, 'the workflow exposes a two-way platform matrix');
    for (const [, daily, changes] of lists) {
      const systems = JSON.parse(daily).map(item => item.runner || item);
      const everyChange = JSON.parse(changes).map(item => item.runner || item);
      for (const system of ['ubuntu', 'windows', 'macos']) {
        assert.ok(systems.some(item => item.startsWith(system)), system + ' is tested daily');
      }
      assert.deepEqual(
        everyChange,
        systems.filter(item => !item.startsWith('macos')),
        'ordinary changes still leave the Mac runner out'
      );
    }
  });
}

test('Intel Mac verification uses the approved trigger policy', () => {
  const workflow = read('product-installers.yml');
  const expected = "if: github.event_name != 'pull_request' || (github.event_name == 'pull_request' && github.head_ref == 'fix/macos-font-picker-acceptance-2026-12-31')";
  assert.ok(workflow.includes(expected), 'Intel Mac verification is restricted to its approved triggers');
});
