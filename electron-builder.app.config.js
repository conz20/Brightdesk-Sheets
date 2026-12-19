'use strict';

const path = require('node:path');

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

module.exports = {
  appId: `org.brightdesk.${appId}`,
  productName: 'Brightdesk ' + appName,
  extraMetadata: { brightdeskAppId: appId, productName: 'Brightdesk ' + appName, desktopName: `org.brightdesk.${appId}.desktop` },
  asar: true,
  files: ['src/**/*', 'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'TERMS_AND_CONDITIONS.txt'],
  directories: { output: path.join('release', 'apps', appId) },
  beforePack: async () => { await require('./scripts/prepare-speech-model').prepareSpeechModel(); },
  extraResources: [{ from: 'release/speech-model', to: 'speech-model', filter: ['**/*'] }],
  publish: [],
  win: {
    icon: 'assets/icons/sheets.svg',
    target: ['nsis'],
    artifactName: 'Brightdesk-' + appSlug + '-${version}-${arch}.${ext}'
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    menuCategory: 'Brightdesk',
    shortcutName: 'Brightdesk ' + appName,
    license: 'TERMS_AND_CONDITIONS.txt'
  },
  mac: {
    icon: 'assets/icons/sheets.svg',
    target: ['dmg', 'pkg', 'zip'],
    category: 'public.app-category.productivity',
    extendInfo: { NSMicrophoneUsageDescription: 'Brightdesk accesses the microphone only when you explicitly start dictation or local voice conversion.' },
    artifactName: 'Brightdesk-' + appSlug + '-${version}-${arch}.${ext}'
  },
  pkg: {
    license: 'TERMS_AND_CONDITIONS.txt',
    welcome: 'installer/mac-welcome.txt',
    conclusion: 'installer/mac-conclusion.txt',
    installLocation: '/Applications'
  },
  linux: {
    icon: 'assets/icons/sheets.svg',
    syncDesktopName: true,
    target: ['AppImage', 'deb'],
    category: 'Office',
    artifactName: 'brightdesk-' + appSlug.toLowerCase() + '-${version}-${arch}.${ext}'
  }
};


const previousBeforePack = module.exports.beforePack;
module.exports.beforePack = async context => {
  if (typeof previousBeforePack === 'function') await previousBeforePack(context);
  await require('@brightdesk/voice/prepare-native-host').prepareNativeHost({
    destinationDirectory: path.resolve(__dirname, 'release', 'native-host')
  });
};
module.exports.extraResources = [
  ...(Array.isArray(module.exports.extraResources) ? module.exports.extraResources : []),
  { from: 'release/native-host', to: 'native-host', filter: ['**/*'] }
];
