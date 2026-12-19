'use strict';
const normaliseGitUrl = value => value.replace(/^git\\+ssh:\\/\\/git@github\\.com\\//, 'git+https://github.com/');

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const root=path.resolve(__dirname,'..');
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const pkg=JSON.parse(read('package.json'));
const lock=JSON.parse(read('package-lock.json'));
const revision='4c2bb3d5d3c535bce2f1941eb9548388afac7150';
const dependency=`git+https://github.com/conz20/Brightdesk-Voice.git#${revision}`;
test('Sheets pins the immutable shared Brightdesk Voice revision',()=>{assert.equal(normaliseGitUrl(pkg.dependencies['@brightdesk/voice']), dependency);assert.equal(normaliseGitUrl(lock.packages[''].dependencies['@brightdesk/voice']), dependency);assert.equal(normaliseGitUrl(lock.packages['node_modules/@brightdesk/voice'].resolved), dependency);});
test('the Electron main process owns and disposes the native voice manager',()=>{const main=read('src/main.js');assert.match(main,/require\('@brightdesk\/voice\/electron\/voice-manager'\)/);assert.match(main,/createVoiceManagerHost\(/);assert.match(main,/getMainWindow:\s*\(\)\s*=>\s*mainWindow/);assert.match(main,/voiceManagerHost\?\.dispose\(\)/);});
test('preload exposes the fixed manager launcher only',()=>{assert.match(read('src/preload.js'),/openVoiceConversion:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('brightdesk:voice-conversion:open-manager'\)/);});
test('the sidebar exposes and opens voice conversion',()=>{assert.match(read('src/index.html'),/id="manage-voice-conversion"/);assert.match(read('src/index.html'),/Voice conversion/);assert.match(read('src/app.js'),/window\.brightdesk\.openVoiceConversion\(\)/);});
test('installer includes the native host and oneDNN runtime',()=>{const config=read('electron-builder.app.config.js');assert.match(config,/prepareNativeHost\(/);assert.match(config,/release\/voice-native-host/);assert.match(config,/to:\s*'native-host'/);});
test('the generated third-party notices cover the RVC and oneDNN sources',()=>{const verifier=read('scripts/verify-licenses.js');assert.match(verifier,/requiredVoiceDependency/);assert.match(verifier,/BUNDLED_VOICE_NOTICE_LINES/);assert.match(verifier,/oneDNN 3\.14\.2/);});
