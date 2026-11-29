'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
test('Brightdesk Sheets bundles and displays its original local product icon',()=>{const root=path.join(__dirname,'..');const icon=fs.readFileSync(path.join(root,'src','assets','product-icons','sheets.svg'),'utf8');const html=fs.readFileSync(path.join(root,'src','index.html'),'utf8');assert.match(icon,/<svg\b/);assert.ok(html.includes('assets/product-icons/sheets.svg'));assert.ok(html.includes('assets/brand/brightdesk-mark.svg'));});
