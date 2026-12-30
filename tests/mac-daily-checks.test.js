'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', name), 'utf8');
const files = ["font-checks.yml","offline-acceptance.yml","product-installers.yml","voice-conversion-validation.yml"];
const MAC_REPAIR_BRANCH = 'fix/macos-font-picker-acceptance-2026-12-31';
const MAC_REPAIR_CONDITION = `||\\n          (github.event_name == 'pull_request' && github.head_ref == '${MAC_REPAIR_BRANCH}')`;

for (const name of files) {
  test(`${name} checks Mac once a day and in runs started by hand, not on every change except the named repair`, () => {
    const workflow = read(name);
    assert.match(workflow, /^  schedule:\\n    - cron: '\\d+ \\d+ \\* \\* \\*'$/m, 'runs every day');
    assert.match(workflow, /^  workflow_dispatch:/m, 'can be started by hand, as every release is');

    const namedRepair = name === 'product-installers.yml' &&
      workflow.includes(MAC_REPAIR_CONDITION);
    const normalWorkflow = workflow.replace(MAC_REPAIR_CONDITION, '');
    const lists = [...normalWorkflow.matchAll(/fromJSON\\(\\(github.event_name == 'schedule' \\|\\| github.event_name == 'workflow_dispatch'\\)\\s+&& '([^']+)'\\s+\\|\\| '([^']+)'\\)/g)];
    assert.ok(lists.length > 0, 'the machine list depends on what started the run');

    for (const [, daily, change] of lists) {
      const systems = JSON.parse(daily).map(item => item.runner || item);
      const everyChange = JSON.parse(change).map(item => item.runner || item);
      for (const system of ['ubuntu', 'windows', 'macos']) {
        assert.ok(systems.some(item => item.startsWith(system)), `${system} runs every day`);
      }
      assert.deepEqual(
        everyChange,
        namedRepair ? systems : systems.filter(item => !item.startsWith('macos')),
        namedRepair ? 'the named repair gets one extra Mac verification' : 'ordinary changes leave Mac out'
      );
    }

    const group = /^concurrency:\\n(?:  #.*\\n)*  group: (.*)$/m.exec(workflow);
    if (group) assert.match(group[1], /github\\.event_name/, 'a new change does not cancel the daily run');
  });
}

test('the Intel Mac installer check remains limited to scheduled or manual runs', () => {
  const workflow = read('product-installers.yml');
  const expected = `if: github.event_name != 'pull_request'`;
  assert.ok(workflow.includes(expected), 'the Intel Mac check follows the approved trigger policy');
});
