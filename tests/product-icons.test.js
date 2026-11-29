'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PRODUCT_ICON_PATHS,getProductIconPath}=require('../src/app-icons.js');
const IDS=['pages','sheets','slides','notes','database','forms','lists','planner','todo','loop'];
test('maps all ten customer products to bundled SVG icons',()=>{
 assert.deepEqual(Object.keys(PRODUCT_ICON_PATHS),IDS);
 for(const id of IDS){
  const rel=getProductIconPath(id);
  assert.match(rel,/^assets\/product-icons\/[a-z-]+\.svg$/);
  const abs=path.join(__dirname,'..','src',rel);
  assert.ok(fs.existsSync(abs),`Missing ${id} icon`);
  const svg=fs.readFileSync(abs,'utf8');
  assert.match(svg,/<svg\b/);
  assert.doesNotMatch(svg,/(?:href|src)=["']https?:\/\//i);
 }
});
test('maps slides and loop IDs to Decks and Workspace assets',()=>{
 assert.equal(getProductIconPath('slides'),'assets/product-icons/decks.svg');
 assert.equal(getProductIconPath('loop'),'assets/product-icons/workspace.svg');
});
test('rejects IDs outside the fixed product range',()=>{
 assert.throws(()=>getProductIconPath('brightdesk-ai'),RangeError);
});
test('App Centre and cross-app nav use the icon registry',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','src','app.js'),'utf8');
 const start=app.indexOf('function renderAppManager'),end=app.indexOf('function toggleAppInstall',start);
 const navStart=app.indexOf('function syncAppNavigation'),navEnd=app.indexOf('async function refreshLanguageData',navStart);
 const manager=app.slice(start,end),nav=app.slice(navStart,navEnd);
 assert.match(manager,/createProductIcon\(item\.id, 'card'\)/);
 assert.doesNotMatch(manager,/item\.icon/);
 assert.match(nav,/createProductIcon\\(item\\.id,\\s*'navigation'\\)/);
 assert.doesNotMatch(nav,/icon\.textContent\s*=\s*item\.icon/);
 const html=fs.readFileSync(path.join(__dirname,'..','src','index.html'),'utf8');
 assert.ok(html.indexOf('app-icons.js')<html.indexOf('app.js'));
 const pkg=JSON.parse(fs.readFileSync(path.join(__dirname,'..','package.json'),'utf8'));
 assert.ok(pkg.build.files.includes('src/**/*'));
});
