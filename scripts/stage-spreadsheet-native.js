#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const LIBRARIES = Object.freeze({
  darwin: 'libbrightdesk_spreadsheet_native.dylib',
  win32: 'brightdesk_spreadsheet_native.dll',
  linux: 'libbrightdesk_spreadsheet_native.so'
});

async function requireFile(filePath, description) {
  const details = await fs.lstat(filePath).catch(error => {
    throw new Error(description + ' was not found: ' + filePath, { cause: error });
  });
  if (!details.isFile() || details.isSymbolicLink() || details.size < 1) {
    throw new Error(description + ' must be a non-empty regular file: ' + filePath);
  }
}

async function stagePrebuilt(source, destination) {
  await requireFile(source, 'Prebuilt native addon');
  if (path.extname(source).toLowerCase() !== '.node') {
    throw new Error('A prebuilt native addon must already use the .node extension. Supply the correct target-platform binary.');
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.copyFile(source, destination);
}

async function buildFromEngine(engineDirectory, destination) {
  const manifestPath = path.join(engineDirectory, 'Cargo.toml');
  const gridCraftManifest = path.join(engineDirectory, 'vendor', 'upstream', 'gridcraft', 'Cargo.toml');
  await requireFile(manifestPath, 'Brightdesk Engine workspace manifest');
  await requireFile(gridCraftManifest, 'Pinned GridCraft submodule manifest');

  const library = LIBRARIES[process.platform];
  if (!library) throw new Error('Building the spreadsheet addon is not supported on this platform.');
  const cargo = process.env.CARGO || (process.platform === 'win32' ? 'cargo.exe' : 'cargo');
  const result = spawnSync(cargo, [
    'build',
    '--manifest-path', manifestPath,
    '--package', 'brightdesk-spreadsheet-native',
    '--release',
    '--locked'
  ], {
    cwd: engineDirectory,
    stdio: 'inherit',
    windowsHide: true,
    env: process.env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error('Brightdesk Engine native addon build failed with exit code ' + result.status + '.');
  }

  const targetRoot = process.env.CARGO_TARGET_DIR
    ? path.resolve(engineDirectory, process.env.CARGO_TARGET_DIR)
    : path.join(engineDirectory, 'target');
  const source = path.join(targetRoot, 'release', library);
  await requireFile(source, 'Compiled Brightdesk spreadsheet native library');
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.copyFile(source, destination);
}

async function main() {
  const destination = path.join(__dirname, '..', 'native', 'brightdesk_spreadsheet_native.node');
  if (process.env.BRIGHTDESK_SPREADSHEET_NATIVE_SOURCE) {
    await stagePrebuilt(path.resolve(process.env.BRIGHTDESK_SPREADSHEET_NATIVE_SOURCE), destination);
  } else if (process.env.BRIGHTDESK_ENGINE_DIR) {
    await buildFromEngine(path.resolve(process.env.BRIGHTDESK_ENGINE_DIR), destination);
  } else {
    throw new Error(
      'Set BRIGHTDESK_ENGINE_DIR to a checked-out Brightdesk-Engine repository, or ' +
      'BRIGHTDESK_SPREADSHEET_NATIVE_SOURCE to a prebuilt .node file.'
    );
  }
  await requireFile(destination, 'Staged Brightdesk spreadsheet Node-API module');
  process.stdout.write('Staged Brightdesk spreadsheet native addon: ' + destination + '\n');
}

main().catch(error => {
  process.stderr.write((error.message || 'Native addon staging failed.') + '\n');
  process.exitCode = 1;
});
