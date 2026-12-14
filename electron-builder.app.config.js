'use strict';

const path = require('node:path');
const fs = require('node:fs');

const appId = process.env.BRIGHTDESK_APP_ID;
const appNames = {
  pages: 'Pages',
  sheets: 'Sheets',
  slides: 'Decks',
  notes: 'Notes',
  database: 'Database',
  forms: 'Forms',
  lists: 'Lists',
  planner: 'Planner',
  todo: 'To Do',
  loop: 'Workspace'
};
const appSlugs = {
  pages: 'Pages',
  sheets: 'Sheets',
  slides: 'Decks',
  notes: 'Notes',
  database: 'Database',
  forms: 'Forms',
  lists: 'Lists',
  planner: 'Planner',
  todo: 'To-Do',
  loop: 'Workspace'
};

if (!appNames[appId]) {
  throw new Error('Set BRIGHTDESK_APP_ID to one of: pages, sheets, slides, notes, database, forms, lists, planner, todo, loop.');
}

const appName = appNames[appId];
const appSlug = appSlugs[appId];

const spreadsheetNativeAddon = path.join(__dirname, 'native', 'brightdesk_spreadsheet_native.node');
const gridCraftLicenseDirectory = path.join(__dirname, 'vendor', 'gridcraft');
const gridCraftLicenseFiles = [
  'LICENSE-MIT',
  'LICENSE-APACHE',
  'NOTICE',
  'ATTRIBUTION.md',
  'UPSTREAM_ATTRIBUTION.md'
];

function buildExtraResources() {
  const nativePackagingApproved = process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING === '1';
  if (appId !== 'sheets' || !nativePackagingApproved || !fs.existsSync(spreadsheetNativeAddon)) return [];

  const missing = gridCraftLicenseFiles.filter(file => !fs.existsSync(path.join(gridCraftLicenseDirectory, file)));
  if (missing.length) {
    throw new Error('The staged GridCraft addon cannot be packaged without its upstream licence and attribution files: ' + missing.join(', '));
  }

  return [
    { from: spreadsheetNativeAddon, to: 'native/brightdesk_spreadsheet_native.node' },
    ...gridCraftLicenseFiles.map(file => ({
      from: path.join(gridCraftLicenseDirectory, file),
      to: path.posix.join('licenses', 'GridCraft', file)
    }))
  ];
}

module.exports = {
  appId: `org.brightdesk.${appId}`,
  productName: 'Brightdesk ' + appName,
  extraMetadata: { brightdeskAppId: appId, productName: 'Brightdesk ' + appName, desktopName: `org.brightdesk.${appId}.desktop` },
  asar: true,
  files: ['src/**/*', 'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'TERMS_AND_CONDITIONS.txt'],
  extraResources: buildExtraResources(),
  directories: { output: path.join('release', 'apps', appId) },
  publish: [],
  win: {
    target: ['nsis'],
    artifactName: 'Brightdesk-' + appSlug + '-${version}-${arch}.${ext}'
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    license: 'TERMS_AND_CONDITIONS.txt'
  },
  mac: {
    target: ['dmg', 'pkg', 'zip'],
    category: 'public.app-category.productivity',
    artifactName: 'Brightdesk-' + appSlug + '-${version}-${arch}.${ext}'
  },
  pkg: {
    license: 'TERMS_AND_CONDITIONS.txt',
    welcome: 'installer/mac-welcome.txt',
    conclusion: 'installer/mac-conclusion.txt',
    installLocation: '/Applications'
  },
  linux: {
    syncDesktopName: true,
    target: ['AppImage', 'deb'],
    category: 'Office',
    artifactName: 'brightdesk-' + appSlug.toLowerCase() + '-${version}-${arch}.${ext}'
  }
};
