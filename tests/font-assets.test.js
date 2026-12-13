'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p));
const text = p => read(p).toString('utf8');
test('loads Inter variable faces locally without a network font service',()=>{
 const html=text('src/index.html'),css=text('src/fonts.css');
 assert.match(html,/href="fonts\.css"/);
 assert.match(css,/font-family:\s*"Inter"/);
 assert.match(css,/font-weight:\s*100\s+900/);
 assert.match(css,/font-style:\s*normal/); assert.match(css,/font-style:\s*italic/);
 assert.match(css, /font-optical-sizing:\s*auto/);
 assert.match(css, /--brightdesk-font-family:\s*"Inter",\s*system-ui,\s*sans-serif/);
 assert.match(css, /body\s*\{[^}]*font-family:\s*var\(--brightdesk-font-family\)/s);
 assert.match(css, /button,\s*input,\s*select,\s*textarea\s*\{[^}]*font-family:\s*inherit/s);
 assert.match(css,/url\("\.\/assets\/fonts\/inter\/Inter\[opsz,wght\]\.ttf"\)/);
 assert.match(css,/url\("\.\/assets\/fonts\/inter\/Inter-Italic\[opsz,wght\]\.ttf"\)/);
 assert.doesNotMatch(css,/https?:\/\//);
});
test('includes canonical Inter variable-font binaries and the complete OFL licence',()=>{
 const canonicalFaces = {
  'src/assets/fonts/inter/Inter[opsz,wght].ttf': {
   size: 876576,
   sha256: '29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031'
  },
  'src/assets/fonts/inter/Inter-Italic[opsz,wght].ttf': {
   size: 906596,
   sha256: 'acd98e64795781b2058f07b18475e0ecee2a0fe2b42a49e2f9e37d0d6bf66ce6'
  }
 };
 for(const [p, expected] of Object.entries(canonicalFaces)){
  const b=read(p);
  assert.deepEqual([...b.subarray(0,4)],[0,1,0,0]);
  assert.equal(b.byteLength, expected.size, p + ' must match the canonical package file size');
  assert.equal(createHash('sha256').update(b).digest('hex'), expected.sha256, p + ' must match the canonical Brightdesk Fonts catalogue');
 }
 assert.match(text('src/licenses/fonts/inter-OFL.txt'),/^Copyright 2020 The Inter Project Authors/);
 assert.match(text('src/licenses/fonts/inter-OFL.txt'),/SIL OPEN FONT LICENSE Version 1\.1/);
 assert.match(text('src/licenses/fonts/README.md'),/Inter 4\.1/);
});

test('exposes Aptos as a local-system cell font without bundling Aptos binaries', () => {
 const app = text('src/app.js');
 const css = text('src/fonts.css');
 for (const family of ['Aptos', 'Aptos Display', 'Aptos Mono', 'Aptos Narrow', 'Aptos Serif']) {
  assert.ok(app.includes("'" + family + "'"), family + ' must be offered as a local system font');
 }
 assert.match(app, /addCellStyleSelect\(formatting, 'Font family'/);
 assert.match(app, /input\.style\.fontFamily/);
 assert.doesNotMatch(css, /font-family:\s*["']Aptos(?: Display| Mono| Narrow| Serif)?["']/);
 assert.match(text('README.md'), /Aptos is never bundled by Brightdesk/);
});
