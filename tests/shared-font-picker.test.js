'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const blobSha = content => crypto.createHash('sha1')
  .update(Buffer.from('blob ' + Buffer.byteLength(content, 'utf8') + '\0'))
  .update(Buffer.from(content, 'utf8'))
  .digest('hex');

const PINS = {
  designSystem: {
    repository: 'conz20/Brightdesk-Design-System',
    commit: '30f18f9c5b080a94f956203cc8a5f5f39227cd66',
    picker: { path: 'components/font-picker.js', blob: 'cde7a66e32bc7822d33797440a42bc168a6b36b7' },
    css: { path: 'css/font-picker.css', blob: '5d71f51341729feca77629199f2356c3281f89f0' }
  },
  typePreview: {
    repository: 'conz20/Brightdesk-Type-Preview',
    commit: 'b7cdf9f457ce67cf0cc9c234399f7a3ed1fbc5f8',
    catalogue: { path: 'src/font-catalogue.mjs', blob: 'f0c6d7ac42e07df7ae20bc291cd1d82ddb1dcf88' },
    systemFonts: { path: 'src/system-fonts.mjs', blob: 'a6f8e7decbfa473fd4ec87f29a9061822a9efcf8' },
    nativeSystemFonts: { path: 'src/native-system-fonts.mjs', blob: 'b6dcfb57ac5da022164cdd4eb1619320f678f30f' }
  },
  fonts: {
    repository: 'conz20/Brightdesk-Fonts',
    commit: 'b5c7e6af04005bfac64013d7bb2c4db968dd886b',
    catalogue: { path: 'catalogue/fonts.json', blob: 'b1a445e356bd4e390a4a990b65c8acfbfc95106d' },
    details: { path: 'catalogue/font-details.json', blob: '2d1b42ee7fc2cbbf065361b257bef92d31939335' }
  }
};

const FONT_IDS = ['inter', 'roboto', 'opensans', 'ibmplexsans', 'playfairdisplay', 'archivo', 'geist-mono', 'carter-one'];
const FONT_FAMILIES = ['Inter', 'Roboto', 'Open Sans', 'IBM Plex Sans', 'Playfair Display', 'Archivo', 'Geist Mono', 'Carter One'];

test('Sheets vendors the shared font foundation from the exact pinned Brightdesk sources', () => {
  const files = [
    ['src/vendor/brightdesk-design-system/font-picker.js', PINS.designSystem.picker.blob],
    ['src/vendor/brightdesk-design-system/font-picker.css', PINS.designSystem.css.blob],
    ['src/vendor/brightdesk-type-preview/font-catalogue.mjs', PINS.typePreview.catalogue.blob],
    ['src/vendor/brightdesk-type-preview/system-fonts.mjs', PINS.typePreview.systemFonts.blob],
    ['src/vendor/brightdesk-fonts/fonts.json', PINS.fonts.catalogue.blob],
    ['src/vendor/brightdesk-fonts/font-details.json', PINS.fonts.details.blob]
  ];
  for (const [file, expected] of files) {
    assert.equal(blobSha(read(file)), expected, file + ' must match its immutable upstream blob');
  }
  const provenance = JSON.parse(read('src/vendor/brightdesk-font-picker/UPSTREAM.json'));
  for (const key of ['designSystem', 'typePreview', 'fonts']) {
    assert.equal(provenance[key].repository, PINS[key].repository);
    assert.equal(provenance[key].commit, PINS[key].commit);
    assert.ok(Array.isArray(provenance[key].files) && provenance[key].files.length > 0);
    assert.equal(typeof provenance[key].browserBuild, 'string');
  }
  assert.equal(provenance.designSystem.files[0].gitBlobSha, PINS.designSystem.picker.blob);
  assert.equal(provenance.designSystem.files[1].gitBlobSha, PINS.designSystem.css.blob);
  assert.equal(provenance.typePreview.files[0].gitBlobSha, PINS.typePreview.catalogue.blob);
  assert.equal(provenance.typePreview.files[1].gitBlobSha, PINS.typePreview.systemFonts.blob);
  const nativeDiscovery = provenance.typePreview.systemFontDiscovery;
  assert.equal(nativeDiscovery.contractSourceCommit, '911557657bdfc10f034877851a0f90c1bab1c6e2');
  assert.equal(nativeDiscovery.nativeCollectorSourceCommit, '82cdccb37a01a6be6eb066b74aafd912aa346432');
  assert.ok(nativeDiscovery.contractFiles.some(file => file.gitBlobSha === PINS.typePreview.nativeSystemFonts.blob));
  assert.equal(nativeDiscovery.nativeCollectorFiles.filter(file => file.platform === 'linux').length, 4);
  assert.equal(nativeDiscovery.nativeCollectorFiles.filter(file => file.platform === 'macos').length, 5);
  assert.equal(nativeDiscovery.nativeCollectorFiles.filter(file => file.platform === 'windows').length, 4);
  assert.equal(blobSha(read('src/vendor/brightdesk-type-preview/native-system-fonts.mjs')), PINS.typePreview.nativeSystemFonts.blob);
  assert.equal(provenance.fonts.files[0].gitBlobSha, PINS.fonts.catalogue.blob);
  assert.equal(provenance.fonts.files[1].gitBlobSha, PINS.fonts.details.blob);
});

test('the vendored browser bundles are local classic scripts with no runtime network imports', () => {
  const runtimeBundles = [
    'src/vendor/brightdesk-design-system/font-picker.browser.js',
    'src/vendor/brightdesk-type-preview/type-preview.browser.js'
  ];
  for (const file of runtimeBundles) {
    const source = read(file);
    assert.doesNotMatch(source, /^\s*import\s/m);
    assert.doesNotMatch(source, /^\s*export\s/m);
    assert.doesNotMatch(source, /https?:\/\//i);
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts/i);
  }

  const catalogue = read('src/vendor/brightdesk-fonts/catalogue-data.js');
  assert.doesNotMatch(catalogue, /^\s*import\s/m);
  assert.doesNotMatch(catalogue, /^\s*export\s/m);
  assert.doesNotMatch(catalogue, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts/i);
  // The catalogue includes source/licence URL metadata, not executable network access.
  assert.match(catalogue, /"source":/);
  assert.match(read('src/index.html'), /connect-src 'none'/);
});

test('the local picker exposes the eight font families bundled in Sheets as ready choices', () => {
  const context = {};
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(read('src/vendor/brightdesk-fonts/catalogue-data.js'), context);
  vm.runInNewContext(read('src/vendor/brightdesk-type-preview/type-preview.browser.js'), context);
  vm.runInNewContext(read('src/vendor/brightdesk-design-system/font-picker.browser.js'), context);
  vm.runInNewContext(read('src/sheets-font-picker.js'), context);

  const collection = context.BrightdeskSheetsFontPicker.collection;
  assert.equal(collection.source, 'combined');
  assert.deepEqual(
    Array.from(collection.families, family => family.familyName),
    [...FONT_FAMILIES].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
  );
  assert.equal(collection.families.length, FONT_IDS.length);
  for (const family of collection.families) {
    assert.ok(family.faces.length > 0, family.familyName + ' must contain inspected faces');
    assert.equal(family.availability, undefined, family.familyName + ' must already be bundled locally');
  }
  assert.equal(collection.families.some(family => /^Aptos(?: |$)/.test(family.familyName)), false);
});

test('Sheets loads the shared picker after cell-formatting and before its application', () => {
  const html = read('src/index.html');
  const cellFormatting = html.indexOf('cell-formatting.js');
  const availability = html.indexOf('sheets-font-availability.js');
  const catalogue = html.indexOf('vendor/brightdesk-fonts/catalogue-data.js');
  const preview = html.indexOf('vendor/brightdesk-type-preview/type-preview.browser.js');
  const picker = html.indexOf('vendor/brightdesk-design-system/font-picker.browser.js');
  const bridge = html.indexOf('sheets-font-picker.js');
  const app = html.lastIndexOf('app.js');
  assert.ok(cellFormatting >= 0);
  assert.ok(availability > cellFormatting && availability < app);
  assert.ok(catalogue > cellFormatting);
  assert.ok(preview > catalogue && picker > preview && bridge > picker && app > bridge);
  assert.ok(html.includes('vendor/brightdesk-design-system/font-picker.css'));
  assert.ok(html.includes('sheets-font-picker.css'));
});

test('Sheets applies advanced font settings to the selected range and renders saved font axes', () => {
  const app = read('src/app.js');
  assert.match(app, /function applySelectedCellAdvancedFont\(value\)/);
  assert.match(app, /function sheetFontPickerInitialValue\(style\)/);
  assert.match(app, /sheetFontPicker\.collection\.families/);
  assert.match(app, /face\.axes\.find/);
  assert.match(app, /applySelectedCellStyle\(\{/);
  assert.match(app, /fontSizePt/);
  assert.match(app, /fontWeight/);
  assert.match(app, /fontStyle/);
  assert.match(app, /fontAxes/);
  assert.match(app, /input\.style\.fontVariationSettings/);
  assert.match(app, /Apply to selected cells/);
  assert.match(app, /currentSheetRange\(\)/);
  assert.match(app, /getSelectableFontEntries\(/);
  assert.match(app, /isSelectableFont\(/);
  assert.match(app, /discoverSystemFonts\(\)/);
  assert.doesNotMatch(app, /Aptos — local font only/);
});

test('Sheets CSS and existing package rules keep the picker offline and installer-local', () => {
  const css = read('src/sheets-font-picker.css');
  assert.match(css, /sheets-shared-font-picker__body/);
  assert.match(css, /@media/);
  const html = read('src/index.html');
  assert.match(html, /connect-src 'none'/);
  const packageJson = JSON.parse(read('package.json'));
  assert.ok(packageJson.build.files.includes('src/**/*'));
  assert.deepEqual(packageJson.build.extraResources, [{
    from: 'native/system-font-discovery',
    to: 'native/system-font-discovery'
  }]);
});
