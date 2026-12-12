'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function hasFirstPartyRustManifest(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === 'Cargo.toml') return true;
    // The repository's vendor/ trees contain pinned third-party source snapshots.
    // Their upstream toolchain declarations must not redefine Brightdesk's toolchain policy.
    if (entry.isDirectory() && !['.git', 'node_modules', 'target', 'dist', 'build', 'coverage', 'vendor'].includes(entry.name)) {
      if (hasFirstPartyRustManifest(path.join(directory, entry.name))) return true;
    }
  }
  return false;
}

test('toolchain discovery ignores vendored upstream workspaces but still detects first-party Rust', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brightdesk-toolchain-scope-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'vendor', 'gridcraft'), { recursive: true });
  fs.writeFileSync(path.join(root, 'vendor', 'gridcraft', 'Cargo.toml'), '[workspace.package]\\nrust-version = "1.95"\\n');
  assert.equal(hasFirstPartyRustManifest(root), false, 'an imported upstream workspace must not change Brightdesk toolchain policy');
  fs.mkdirSync(path.join(root, 'native'), { recursive: true });
  fs.writeFileSync(path.join(root, 'native', 'Cargo.toml'), '[package]\\nrust-version = "1.100.1"\\n');
  assert.equal(hasFirstPartyRustManifest(root), true, 'Brightdesk-owned Rust code must still trigger the Rust toolchain check');
});

test('package manifest, dependency lock and CI use current stable Brightdesk toolchains', () => {
  const root = path.resolve(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const lockedRoot = lock.packages && lock.packages[''];
  const packages = lock.packages || {};

  assert.equal(manifest.engines.node, '26.14.0');
  assert.equal(manifest.devDependencies.electron, '45.6.1');
  assert.equal(manifest.devDependencies['electron-builder'], '26.18.1');
  assert.equal(manifest.dependencies['fast-xml-parser'], '5.12.1');
  assert.equal(manifest.dependencies.mammoth, '1.13.0');
  assert.equal(manifest.overrides['cross-spawn'], '7.1.2');
  assert.equal(manifest.overrides.exceljs.uuid, '11.1.1');
  assert.equal(manifest.overrides['minimatch@^10.2.5'], '11.0.10');
  assert.equal(manifest.overrides['minimatch@^9.0.3'], '11.0.10');
  assert.equal(manifest.overrides.tar, '8.0.4');
  assert.equal(manifest.overrides.exceljs.unzipper, '0.12.5');
  assert.equal(packages['node_modules/exceljs/node_modules/unzipper'].version, '0.12.5');
  assert.notEqual(packages['node_modules/exceljs/node_modules/unzipper'].version, '0.10.14');

  assert.ok(lockedRoot, 'package-lock.json must contain its root package record');
  assert.equal(lockedRoot.engines.node, manifest.engines.node);
  assert.equal(lockedRoot.devDependencies.electron, manifest.devDependencies.electron);
  assert.equal(lockedRoot.devDependencies['electron-builder'], manifest.devDependencies['electron-builder']);
  assert.equal(packages['node_modules/electron'].version, '45.6.1');
  assert.equal(packages['node_modules/electron-builder'].version, '26.18.1');
  assert.equal(packages['node_modules/cross-spawn'].version, '7.1.2');
  assert.equal(packages['node_modules/fast-xml-parser'].version, '5.12.1');
  assert.equal(packages['node_modules/minimatch'].version, '11.0.10');
  assert.equal(packages['node_modules/uuid'].version, '11.1.1');
  assert.equal(packages['node_modules/tar'].version, '8.0.4');
  assert.equal(packages['node_modules/mammoth'].version, '1.13.0');
  assert.equal(packages['node_modules/builder-util-runtime'].version, '9.7.1');
  assert.equal(packages['node_modules/electron-updater'].dependencies['builder-util-runtime'], '9.7.1');

  const workflowDir = path.join(root, '.github', 'workflows');
  const workflows = fs.readdirSync(workflowDir)
    .filter(file => /\.ya?ml$/i.test(file))
    .map(file => fs.readFileSync(path.join(workflowDir, file), 'utf8'));
  assert.ok(workflows.some(source => /node-version:\s*['"]?26\.14\.0/.test(source)), 'CI must use Node.js 26.14.0');

  if (hasFirstPartyRustManifest(root)) {
    assert.ok(workflows.some(source => /toolchain:\s*1\.100\.1/.test(source)), 'Brightdesk Rust projects must use Rust 1.100.1');
  }
});
