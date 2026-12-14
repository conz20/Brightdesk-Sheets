'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const { createSystemFontDiscovery } = require('../src/system-font-discovery');
const vendorApiPromise = import('../src/vendor/brightdesk-type-preview/index.mjs');
const root = path.resolve(__dirname, '..');

const aptosFamily = {
  familyName: 'Aptos',
  faces: [{
    faceName: 'Aptos',
    postScriptName: 'Aptos',
    style: 'normal',
    weight: 400,
    italic: false,
    oblique: false,
    axes: []
  }]
};

async function createResourcesRoot(t, helperName) {
  const resourcesRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-system-fonts-'));
  t.after(async () => fs.rm(resourcesRoot, { recursive: true, force: true }));
  const trustedResourceRoot = path.join(resourcesRoot, 'native', 'system-font-discovery');
  await fs.mkdir(trustedResourceRoot, { recursive: true });
  const executablePath = path.join(trustedResourceRoot, helperName);
  await fs.writeFile(executablePath, 'test placeholder; adapter is injected');
  return { resourcesRoot, trustedResourceRoot, executablePath };
}

test('an absent native helper is reported as unavailable without importing or launching an executable', async t => {
  const resourcesRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'brightdesk-system-fonts-'));
  t.after(async () => fs.rm(resourcesRoot, { recursive: true, force: true }));
  let imported = false;
  let errors = 0;
  const discovery = createSystemFontDiscovery({
    platform: 'win32',
    resourcesRoot,
    async loadTypePreview() {
      imported = true;
      throw new Error('must not load without a staged helper');
    },
    onError() { errors += 1; }
  });

  const result = await discovery.discover();
  assert.deepEqual(result, {
    available: false,
    status: 'unavailable',
    reason: 'native-helper-not-packaged',
    platform: 'windows',
    provider: 'windows-directwrite',
    families: []
  });
  assert.equal(imported, false);
  assert.equal(errors, 0);
});

test('an unsupported operating system is reported without touching the filesystem', async () => {
  let imported = false;
  const discovery = createSystemFontDiscovery({
    platform: 'freebsd',
    resourcesRoot: '/',
    async loadTypePreview() { imported = true; throw new Error('unexpected import'); }
  });
  const result = await discovery.discover();
  assert.deepEqual(result, {
    available: false,
    status: 'unsupported',
    reason: 'unsupported-platform',
    platform: null,
    provider: null,
    families: []
  });
  assert.equal(imported, false);
});

test('uses only the staged Linux helper below the trusted resources root and returns OS metadata', async t => {
  const { resourcesRoot, trustedResourceRoot, executablePath } =
    await createResourcesRoot(t, 'brightdesk-fontconfig-discovery');
  const vendor = await vendorApiPromise;
  let adapterOptions;
  let adapterCreated = false;
  const discovery = createSystemFontDiscovery({
    platform: 'linux',
    resourcesRoot,
    async loadTypePreview() {
      return {
        createLinuxFontconfigAdapter(options) {
          adapterCreated = true;
          adapterOptions = options;
          return {
            platform: 'linux',
            provider: 'linux-fontconfig',
            async enumerate() { return { families: [aptosFamily] }; }
          };
        },
        discoverSystemFonts: vendor.discoverSystemFonts
      };
    }
  });

  const result = await discovery.discover();
  assert.equal(adapterCreated, true);
  assert.deepEqual(adapterOptions, { executablePath, trustedResourceRoot });
  assert.equal(result.available, true);
  assert.equal(result.status, 'available');
  assert.equal(result.source, 'system');
  assert.equal(result.platform, 'linux');
  assert.equal(result.provider, 'linux-fontconfig');
  assert.deepEqual(result.families.map(family => family.familyName), ['Aptos']);
  const output = JSON.stringify(result);
  assert.equal(output.includes(resourcesRoot), false);
  assert.equal(output.includes('assets/fonts'), false);
  assert.equal(output.includes('sha256'), false);
  assert.equal(output.includes('https://'), false);
});

test('a helper or adapter failure is logged privately and returned as a safe unavailable result', async t => {
  const { resourcesRoot } = await createResourcesRoot(t, 'brightdesk-directwrite-discovery.exe');
  const errors = [];
  const discovery = createSystemFontDiscovery({
    platform: 'win32',
    resourcesRoot,
    async loadTypePreview() {
      return {
        createWindowsDirectWriteAdapter() {
          return { platform: 'windows', provider: 'windows-directwrite', async enumerate() { throw new Error('private helper path failure'); } };
        },
        async discoverSystemFonts(adapter) { return adapter.enumerate(); }
      };
    },
    onError(error) { errors.push(error); }
  });

  const result = await discovery.discover();
  assert.deepEqual(result, {
    available: false,
    status: 'unavailable',
    reason: 'native-helper-failed',
    platform: 'windows',
    provider: 'windows-directwrite',
    families: []
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /private helper path failure/);
  assert.equal(JSON.stringify(result).includes('private helper path failure'), false);
});

test('the Electron main process authorises font discovery only for registered Brightdesk windows', () => {
  const main = require('node:fs').readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
  assert.match(main, /ipcMain\.handle\('system-fonts:discover', async event => \{/);
  assert.match(main, /if \(!senderIsMainFrame\(event\)\) throw new Error\('Unauthorized system font discovery request\.'\);/);
  assert.match(main, /return systemFontDiscovery\.discover\(\);/);
});

test('the real preload exposes a zero-argument installed-font discovery request', async () => {
  const preload = await fs.readFile(path.join(root, 'src', 'preload.js'), 'utf8');
  let exposedApi;
  const calls = [];
  const electron = {
    contextBridge: {
      exposeInMainWorld(name, api) {
        assert.equal(name, 'brightdesk');
        exposedApi = api;
      }
    },
    ipcRenderer: {
      sendSync: () => '0.1.0',
      invoke: async (channel, ...args) => { calls.push({ channel, args }); return { available: false }; },
      on: () => undefined
    }
  };
  const sandbox = {
    require(name) {
      assert.equal(name, 'electron');
      return electron;
    },
    process: { argv: ['electron'], platform: 'linux', env: {} }
  };

  vm.runInNewContext(preload, sandbox, { filename: 'src/preload.js' });
  const result = await exposedApi.discoverSystemFonts();

  assert.deepEqual(result, { available: false });
  assert.deepEqual(calls, [{ channel: 'system-fonts:discover', args: [] }]);
});
