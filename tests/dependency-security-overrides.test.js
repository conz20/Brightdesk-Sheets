'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

test('patched direct dependency and scoped transitive overrides remain explicit', () => {
  assert.equal(manifest.dependencies['fast-xml-parser'], '5.12.1');
  assert.equal(manifest.overrides['cross-spawn'], '7.1.0');
  assert.equal(manifest.overrides.exceljs.uuid, '11.1.1');
  assert.equal(manifest.overrides['app-builder-lib'].minimatch, '^11.0.1');
  assert.equal(manifest.overrides['@electron/universal'].minimatch, '^11.0.1');
});

test('the committed dependency lock contains no versions affected by current security advisories', () => {
  const packages = Object.entries(lock.packages || {});
  const named = name => packages.filter(([location]) => location === `node_modules/${name}` || location.endsWith(`/node_modules/${name}`));
  assert.ok(named('fast-xml-parser').every(([, item]) => item.version === '5.12.1'));
  assert.ok(named('cross-spawn').every(([, item]) => item.version === '7.1.0'));
  assert.ok(named('uuid').every(([, item]) => item.version === '11.1.1'));
  assert.ok(named('minimatch').every(([, item]) => {
    const version = item.version.split('.').map(Number);
    const vulnerable = version[0] >= 7 && (version[0] < 11 || (version[0] === 11 && version[1] === 0));
    return !vulnerable;
  }));
});

test('Electron Builder and Universal can load the patched minimatch dependency under the pinned Node runtime', () => {
  const builderMatcher = require('app-builder-lib/out/fileMatcher');
  const universal = require('@electron/universal');
  const minimatch = require('minimatch');

  assert.equal(typeof builderMatcher.FileMatcher, 'function');
  assert.equal(typeof universal.makeUniversalApp, 'function');
  assert.equal(minimatch.minimatch('assets/icons/app.svg', '**/*.svg'), true);
  assert.equal(minimatch.minimatch('assets/icons/app.png', '**/*.svg'), false);
});
