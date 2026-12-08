'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('desktop installer builds and releases require explicit owner approval from main', () => {
  const root = path.resolve(__dirname, '..');
  const workflow = fs.readFileSync(
    path.join(root, '.github', 'workflows', 'product-installers.yml'),
    'utf8'
  );

  assert.match(workflow, /build_installers:[\s\S]*?default:\s*false/);

  const build = workflow.match(/^  build:[\s\S]*?(?=^  publish:)/m)?.[0];
  assert.ok(build, 'the platform build job must exist');
  assert.match(build, /github\.event_name == 'workflow_dispatch'/);
  assert.match(build, /github\.ref == 'refs\/heads\/main'/);
  assert.match(build, /github\.actor == github\.repository_owner/);
  assert.match(build, /inputs\.build_installers == true/);

  const publish = workflow.match(/^  publish:[\s\S]*$/m)?.[0];
  assert.ok(publish, 'the release publish job must exist');
  assert.match(publish, /github\.event_name == 'workflow_dispatch'/);
  assert.match(publish, /github\.ref == 'refs\/heads\/main'/);
  assert.match(publish, /github\.actor == github\.repository_owner/);
  assert.match(publish, /inputs\.publish_release == true/);
  assert.match(publish, /inputs\.build_installers == true/);
  assert.match(publish, /permissions:\s*\n\s+contents: write/);

  assert.doesNotMatch(workflow, /^  actions: write$/m);
});
