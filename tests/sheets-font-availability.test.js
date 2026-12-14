'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const availability = require('../src/sheets-font-availability');

const FONT_MAP = Object.freeze({
  Inter: 'Inter',
  Roboto: 'Roboto',
  'Open Sans': '"Open Sans"',
  'IBM Plex Sans': '"IBM Plex Sans"',
  'Playfair Display': '"Playfair Display"',
  Archivo: 'Archivo',
  'Geist Mono': '"Geist Mono"',
  'Carter One': '"Carter One"',
  Aptos: 'Aptos',
  'Aptos Display': '"Aptos Display"',
  'Aptos Mono': '"Aptos Mono"',
  'Aptos Narrow': '"Aptos Narrow"',
  'Aptos Serif': '"Aptos Serif"'
});

function collection(platform, provider, names) {
  return {
    available: true,
    status: 'available',
    source: 'system',
    platform,
    provider,
    families: names.map(familyName => ({
      familyName,
      faces: [{
        faceName: 'Regular',
        style: 'normal',
        weight: 400,
        italic: false,
        oblique: false,
        axes: []
      }]
    }))
  };
}

test('Aptos choices stay hidden when local system-font discovery is missing or unavailable', () => {
  assert.deepEqual(availability.getInstalledAptosFamilies(null), []);
  assert.deepEqual(availability.getInstalledAptosFamilies({
    available: false,
    status: 'unavailable',
    source: 'system',
    platform: 'windows',
    provider: 'windows-directwrite',
    families: []
  }), []);
  const entries = availability.getSelectableFontEntries(FONT_MAP, null);
  assert.equal(entries.some(([name]) => name.startsWith('Aptos')), false);
  assert.equal(entries.length, 8);
});

test('only Aptos families actually reported by Windows DirectWrite become selectable', () => {
  const result = collection('windows', 'windows-directwrite', ['Aptos', 'Aptos Display', 'Segoe UI']);
  assert.deepEqual(availability.getInstalledAptosFamilies(result), ['Aptos', 'Aptos Display']);
  const entries = availability.getSelectableFontEntries(FONT_MAP, result);
  assert.deepEqual(entries.map(([name]) => name), [
    'Inter', 'Roboto', 'Open Sans', 'IBM Plex Sans',
    'Playfair Display', 'Archivo', 'Geist Mono', 'Carter One',
    'Aptos', 'Aptos Display'
  ]);
});

test('Core Text and Fontconfig results are accepted only for their matching platform providers', () => {
  assert.deepEqual(
    availability.getInstalledAptosFamilies(collection('macos', 'macos-coretext', ['Aptos Mono'])),
    ['Aptos Mono']
  );
  assert.deepEqual(
    availability.getInstalledAptosFamilies(collection('linux', 'linux-fontconfig', ['Aptos Narrow', 'Aptos Serif'])),
    ['Aptos Narrow', 'Aptos Serif']
  );
  assert.deepEqual(
    availability.getInstalledAptosFamilies(collection('windows', 'macos-coretext', ['Aptos'])),
    []
  );
});

test('malformed system font records, unknown families and path fields cannot expose Aptos', () => {
  const result = collection('windows', 'windows-directwrite', ['Aptos']);
  result.families.push(
    { familyName: 'Aptos Display', faces: [] },
    { familyName: 'Aptos-Display', faces: [{}] },
    { familyName: 'Aptos Mono', faces: 'not-an-array' },
    { familyName: 23, faces: [{}] },
    { path: 'C:\\Windows\\Fonts\\Aptos.ttf', familyName: 'Aptos Serif', faces: [{}] }
  );
  assert.deepEqual(availability.getInstalledAptosFamilies(result), ['Aptos']);
  result.families[0].faces[0].filePath = 'C:\\Windows\\Fonts\\Aptos.ttf';
  assert.deepEqual(availability.getInstalledAptosFamilies(result), []);
});

test('Aptos matching is case-insensitive but labels remain canonical', () => {
  const result = collection('macos', 'macos-coretext', [' aptos ', 'APTOS DISPLAY']);
  assert.deepEqual(availability.getInstalledAptosFamilies(result), ['Aptos', 'Aptos Display']);
});

test('unknown collection and face fields are rejected instead of being trusted', () => {
  const result = collection('windows', 'windows-directwrite', ['Aptos']);
  result.families[0].faces[0].filePath = '/private/font.ttf';
  assert.deepEqual(availability.getInstalledAptosFamilies(result), []);
  const withExtraCollectionField = {
    ...collection('windows', 'windows-directwrite', ['Aptos']),
    fontDirectory: 'C:\\Windows\\Fonts'
  };
  assert.deepEqual(availability.getInstalledAptosFamilies(withExtraCollectionField), []);
});

test('saved Aptos preferences are preserved while an absent face falls back to Inter for display', () => {
  const savedFamily = 'Aptos';
  assert.equal(availability.getDisplayFallbackFamily(savedFamily, []), 'Inter');
  assert.equal(savedFamily, 'Aptos');
  assert.equal(availability.getDisplayFallbackFamily(savedFamily, ['Aptos']), 'Aptos');
  assert.equal(availability.getDisplayFallbackFamily('Aptos Display', []), 'Inter');
  assert.equal(availability.getDisplayFallbackFamily('Roboto', []), 'Roboto');
});

test('selection checks permit bundled fonts and only locally confirmed Aptos families', () => {
  assert.equal(availability.isSelectableFont('Inter', FONT_MAP, []), true);
  assert.equal(availability.isSelectableFont('Aptos', FONT_MAP, []), false);
  assert.equal(availability.isSelectableFont('Aptos', FONT_MAP, ['Aptos']), true);
  assert.equal(availability.isSelectableFont('Aptos Display', FONT_MAP, ['Aptos']), false);
  assert.equal(availability.isSelectableFont('Aptos Display', FONT_MAP, ['Aptos Display']), true);
  assert.equal(availability.isSelectableFont('Missing Family', FONT_MAP, ['Aptos']), false);
});
