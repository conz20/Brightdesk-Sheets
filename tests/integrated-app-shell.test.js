'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'src','app.js'),'utf8');
const preload = fs.readFileSync(path.join(root, 'src', 'preload.js'), 'utf8');
const mainProcess = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');
const html=fs.readFileSync(path.join(root,'src','index.html'),'utf8');
const catalog=require('../src/app-catalog');
const english=require('../src/languages/en-AU.json').translations;
test('all six additional apps have dedicated integrated workspace renderers',()=>{for(const [id,hook] of [['todo','renderTodoWorkspace'],['lists','renderListsWorkspace'],['forms','BrightdeskFormsUI.render'],['planner','BrightdeskPlannerUI.render'],['database','BrightdeskDatabaseUI.render'],['loop','BrightdeskWorkspaceUI.render']]){assert.ok(app.includes(hook),id+' renderer');assert.ok(html.includes('id="'+(id==='loop'?'workspace-app-wrap':id+'-wrap')+'"'),id+' markup');}});
test('the integrated app shell loads every feature module before app.js',()=>{const names=['todo-service.js','lists-service.js','forms-service.js','forms-workspace.js','planner-service.js','planner-workspace.js','database-service.js','database-workspace.js','workspace-service.js','workspace-editor.js'];for(const name of names)assert.ok(html.indexOf('src="'+name+'"')>=0,name+' is loaded');const main=html.indexOf('src="app.js"');for(const name of names)assert.ok(html.indexOf('src="'+name+'"')<main,name+' loads before app shell');});
test('the fixed product catalogue remains exactly ten approved apps',()=>{assert.deepEqual(catalog.map(x=>x.id),['pages','sheets','slides','notes','database','forms','lists','planner','todo','loop']);assert.equal(catalog.length,10);for(const id of ['outlook','onedrive','teams'])assert.equal(catalog.some(x=>x.id===id),false);});
test('all ten approved apps are available in the integrated suite',()=>{assert.ok(catalog.every(x=>x.availability==='available'),'every approved app must be marked available once its implementation is integrated');});
test('the app shell routes each app away from the generic editor',()=>{for(const id of ['todo','lists','forms','planner','database','loop'])assert.ok(app.includes("state.app === '"+id+"'")||app.includes("state.app==='")+id+"'",id+' routing');});

test('product navigation follows the saved installation selection',()=>{
  const match=app.match(/function installedApp\(id\) \{[^}]*\}/);
  assert.ok(match,'installedApp helper exists');
  const isInstalled=vm.runInNewContext(match[0]+'; installedApp',{state:{installedApps:['pages','lists']}});
  assert.equal(isInstalled('pages'),true);
  assert.equal(isInstalled('lists'),true);
  for(const id of ['todo','forms','planner','database','loop']) assert.equal(isInstalled(id),false, id+' should follow saved selection');
});


test('product centre uses approved Brightdesk desktop wording',()=>{
  assert.equal(english['manager.eyebrow'],'BRIGHTDESK PRODUCT CENTRE');
  assert.equal(english['manager.chooseTitle'],'Choose the products you need');
  assert.equal(english['manager.manageTitle'],'Manage your products');
  assert.equal(english['manager.installSelected'],'Add selected products');
  assert.equal(english['sidebar.getApps'],'Get products');
  assert.doesNotMatch(app,/Download standalone|standalone installer/i);
  assert.doesNotMatch(html,/YOUR APPS|Get apps|Desktop app|Back to apps/i);
  assert.doesNotMatch(app,/Keep at least one app installed|Choose at least one app to install|Desktop app ·/i);
});

test('Brightdesk Sheets ribbon exposes its complete existing aggregate formula set', () => {
  const formulasTab = app.match(/if \(tab === 'formulas'\) \{([\s\S]*?)\n    \} else if \(tab === 'data'\)/);
  assert.ok(formulasTab, 'Sheets has a dedicated Formulas ribbon tab');
  for (const name of ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA']) {
    assert.ok(formulasTab[1].includes("'" + name + "'"), name + ' appears in the Formulas ribbon');
  }
});

test('the spreadsheet client is loaded before the app shell and wired through Electron preload and main process', () => {
  const clientScript = html.indexOf('src="spreadsheet-engine-client.js"');
  const appScript = html.indexOf('src="app.js"');
  assert.ok(clientScript >= 0, 'the spreadsheet client script is included');
  assert.ok(clientScript < appScript, 'the spreadsheet client is loaded before app.js');

  assert.match(preload, /calculateSpreadsheet:\s*\(requestJson\)\s*=>\s*ipcRenderer\.invoke\('spreadsheet:calculate',\s*requestJson\)/);
  assert.match(preload, /getSpreadsheetEngineInfo:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('spreadsheet:info'\)/);
  assert.match(mainProcess, /ipcMain\.handle\('spreadsheet:calculate'/);
  assert.match(mainProcess, /ipcMain\.handle\('spreadsheet:info'/);
  assert.match(mainProcess, /spreadsheetEngineHost\.close\(\)/);
});

test('the worksheet display reads an exact-parity native calculation when available', () => {
  assert.match(app, /spreadsheetEngineClient\.matchesJavaScriptCalculation/);
  assert.match(app, /nativeSpreadsheetCalculation\?\.doc === doc/);
  assert.match(app, /spreadsheetEngineClient\.getCellValue/);
  assert.match(app, /window\.BrightdeskFormula\.calculateCell/);
});

test('the app carries Excel 1900/1904 date-system metadata through XLSX import and export', () => {
  assert.match(app, /dateSystem:\s*data\.dateSystem/);
  assert.match(app, /dateSystem:\s*doc\.dateSystem/);
});

function loadBuilderConfigWithStagedNativeAddon(appId, { enableNativePackaging = false, missingLicense = null } = {}) {
  const configPath = path.join(root, 'electron-builder.app.config.js');
  const nativeAddonPath = path.join(root, 'native', 'brightdesk_spreadsheet_native.node');
  const gridCraftLicenseDirectory = path.join(root, 'vendor', 'gridcraft');
  const previousAppId = process.env.BRIGHTDESK_APP_ID;
  const previousNativePackaging = process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING;
  const originalExistsSync = fs.existsSync;
  process.env.BRIGHTDESK_APP_ID = appId;
  if (enableNativePackaging) process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING = '1';
  else delete process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING;

  fs.existsSync = candidate => {
    const resolved = path.resolve(candidate);
    if (resolved === path.resolve(nativeAddonPath)) return true;
    if (missingLicense && resolved === path.resolve(gridCraftLicenseDirectory, missingLicense)) return false;
    return originalExistsSync.call(fs, candidate);
  };

  try {
    delete require.cache[require.resolve(configPath)];
    return require(configPath);
  } finally {
    fs.existsSync = originalExistsSync;
    delete require.cache[require.resolve(configPath)];
    if (previousAppId === undefined) delete process.env.BRIGHTDESK_APP_ID;
    else process.env.BRIGHTDESK_APP_ID = previousAppId;
    if (previousNativePackaging === undefined) delete process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING;
    else process.env.BRIGHTDESK_ENABLE_NATIVE_SPREADSHEET_PACKAGING = previousNativePackaging;
  }
}

test('a staged experimental native addon is not included in a normal Sheets installer by default', () => {
  const config = loadBuilderConfigWithStagedNativeAddon('sheets');
  assert.deepEqual(config.extraResources, []);
});

test('an explicitly approved Sheets native package ships GridCraft licences and attribution beside the addon', () => {
  const config = loadBuilderConfigWithStagedNativeAddon('sheets', { enableNativePackaging: true });
  const resources = config.extraResources;
  const files = ['LICENSE-MIT', 'LICENSE-APACHE', 'NOTICE', 'ATTRIBUTION.md', 'UPSTREAM_ATTRIBUTION.md'];
  assert.equal(resources.length, files.length + 1);
  assert.equal(resources[0].to, 'native/brightdesk_spreadsheet_native.node');

  for (const file of files) {
    const source = path.join(root, 'vendor', 'gridcraft', file);
    assert.ok(fs.existsSync(source), file + ' must exist in the pinned GridCraft source intake');
    assert.ok(resources.some(resource =>
      path.resolve(resource.from) === path.resolve(source) &&
      resource.to === path.posix.join('licenses', 'GridCraft', file)
    ), file + ' must be included in packaged licence resources');
  }
});

test('other Brightdesk products do not package GridCraft native resources', () => {
  const config = loadBuilderConfigWithStagedNativeAddon('pages', { enableNativePackaging: true });
  assert.deepEqual(config.extraResources, []);
});

test('a Sheets native addon cannot be packaged when a GridCraft licence or notice is missing', () => {
  assert.throws(
    () => loadBuilderConfigWithStagedNativeAddon('sheets', { enableNativePackaging: true, missingLicense: 'NOTICE' }),
    /cannot be packaged without its upstream licence and attribution files/
  );
});
