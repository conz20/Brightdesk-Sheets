'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', name), 'utf8');
const files = ['font-checks.yml', 'offline-acceptance.yml', 'product-installers.yml', 'voice-conversion-validation.yml'];
const MAC_REPAIR_BRANCH = 'fix/macos-font-picker-acceptance-2026-12-31';

for (const name of files) {
  test(`${name} checks Mac once a day and in runs started by hand, not on every change except the named Mac repair`, () => {
    const workflow = read(name);
    assert.match(workflow, /^  schedule:\\n    - cron: '\\d+ \\d+ \\* \\* \\*'$/m, 'runs every day');
    assert.match(workflow, /^  workflow_dispatch:/m, 'can be started by hand, as every release is');
    const lists = [...workflow.matchAll(/fromJSON\\(\\((.*?)\\)\\s+&& '([^']+)'\\s+\\|\\| '([^']+)'\\)/gs)];
    assert.ok(lists.length > 0, 'the machine list depends on what started the run');
    const namedRepairOnly = name === 'product-installers.yml' &&
      workflow.includes(`github.head_ref == '${MAC_REPAIR_BRANCH}'`);
    if (namedRepairOnly) {
      assert.match(workflow, new RegExp(`github\\.event_name == 'pull_request' && github\\.head_ref == '${MAC_REPAIR_BRANCH}'`),
        'the extra Mac run is limited to the named installed-app repair PR');
    }
    for (const [, condition, daily, change] of lists) {
      assert.match(condition, /^github\\.event_name == 'schedule' \\|\\| github\\.event_name == 'workflow_dispatch'(?: \\|\\| \\(github\\.event_name == 'pull_request' && github\\.head_ref == 'fix\\/macos-font-picker-acceptance-2026-12-31'\\))?$/,
        'only scheduled, manually started, or explicitly approved repair runs may use the Mac runner');
      const systems = JSON.parse(daily).map(item => item.runner || item);
      const everyChange = JSON.parse(change).map(item => item.runner || item);
      for (const system of ['ubuntu', 'windows', 'macos']) {
        assert.ok(systems.some(item => item.startsWith(system)), `${system} runs every day`);
      }
      if (namedRepairOnly) {
        assert.deepEqual(everyChange, systems, 'the named repair PR gets one explicit Mac installer verification');
      } else {
        assert.deepEqual(everyChange, systems.filter(item => !item.startsWith('macos')), 'only Mac is left out for an ordinary change');
      }
    }
    const group = /^concurrency:\\n(?:  #.*\\n)*  group: (.*)$/m.exec(workflow);
    if (group) assert.match(group[1], /github\\.event_name/, 'a new change does not cancel the daily run');
  });
}

test('the Intel Mac installer check runs whenever the Mac installer is built', () => {
  const workflow = read('product-installers.yml');
  assert.match(workflow, /^  intel-mac:\\n    name: .*\\n    if: github\\.event_name != 'pull_request'\\n    needs: build$/m);
});
