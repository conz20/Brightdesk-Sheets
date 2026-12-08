'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = fs.readFileSync(
  path.join(__dirname, '..', '.github', 'workflows', 'product-installers.yml'),
  'utf8'
);

test('installer builds and releases require explicit owner approval from main', () => {
  assert.match(workflow, /build_installers:[\s\S]*?default:\s*false/);
  const build = workflow.match(/^  build:[\s\S]*?(?=^  publish:)/m)?.[0];
  assert.ok(build, 'the platform build job must exist');
  for (const condition of [
    "github.event_name == 'workflow_dispatch'",
    "github.ref == 'refs/heads/main'",
    'github.actor == github.repository_owner',
    'inputs.build_installers == true'
  ]) assert.ok(build.includes(condition), 'build is missing: ' + condition);

  const publish = workflow.match(/^  publish:[\s\S]*$/m)?.[0];
  assert.ok(publish, 'the release job must exist');
  for (const condition of [
    "github.event_name == 'workflow_dispatch'",
    "github.ref == 'refs/heads/main'",
    'github.actor == github.repository_owner',
    'inputs.build_installers == true',
    'inputs.publish_release == true'
  ]) assert.ok(publish.includes(condition), 'publish is missing: ' + condition);
  assert.match(publish, /permissions:\s*\n\s+contents: write/);
});

test('read-only test and build jobs do not persist checkout credentials', () => {
  const lines = workflow.split('\n');
  const checkoutIndexes = lines
    .map((line, index) => line.startsWith('      - uses: actions/checkout@') ? index : -1)
    .filter(index => index >= 0);
  assert.ok(checkoutIndexes.length >= 2, 'test and build jobs must check out source');
  for (const index of checkoutIndexes) {
    const block = lines.slice(index, index + 5).join('\n');
    assert.match(block, /persist-credentials:\s*false/);
  }
  assert.doesNotMatch(workflow, /^permissions:\n(?:  [^\n]*\n)*  actions:\s*write/m);
  assert.doesNotMatch(workflow, /^permissions:\n(?:  [^\n]*\n)*  contents:\s*write/m);
});
