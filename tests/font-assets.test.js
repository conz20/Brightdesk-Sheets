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
   "src/assets/fonts/inter/Inter[opsz,wght].ttf": {
     "size": 876576,
     "sha256": "29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031"
   },
   "src/assets/fonts/inter/Inter-Italic[opsz,wght].ttf": {
     "size": 906596,
     "sha256": "acd98e64795781b2058f07b18475e0ecee2a0fe2b42a49e2f9e37d0d6bf66ce6"
   },
   "src/assets/fonts/roboto/Roboto[wdth,wght].ttf": {
     "size": 488584,
     "sha256": "d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134"
   },
   "src/assets/fonts/roboto/Roboto-Italic[wdth,wght].ttf": {
     "size": 530944,
     "sha256": "9725a847af6b460ffca162ae66d20dad48b01876137947180b42d7dcd7887182"
   },
   "src/assets/fonts/opensans/OpenSans[wdth,wght].ttf": {
     "size": 532636,
     "sha256": "36643644f318a812aab2d2ed3bb98f8cf0872527f835fe9398d95fe6b9adb878"
   },
   "src/assets/fonts/opensans/OpenSans-Italic[wdth,wght].ttf": {
     "size": 583992,
     "sha256": "fe269381e992f32e135801740998544d6235061e37c93ec067ad2be3edd5b17b"
   },
   "src/assets/fonts/ibmplexsans/IBMPlexSans[wdth,wght].ttf": {
     "size": 537244,
     "sha256": "3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3"
   },
   "src/assets/fonts/ibmplexsans/IBMPlexSans-Italic[wdth,wght].ttf": {
     "size": 599624,
     "sha256": "0b94c5e981993764db32bf9c610ecc60cbd34ad77ec2f10ba03c64ab75124d8e"
   },
   "src/assets/fonts/playfairdisplay/PlayfairDisplay[wght].ttf": {
     "size": 300724,
     "sha256": "c40f2293766a503bc70cce9e512ef844a4ccb7cbcde792fe2ea31d191917d8d6"
   },
   "src/assets/fonts/playfairdisplay/PlayfairDisplay-Italic[wght].ttf": {
     "size": 278688,
     "sha256": "a5e26dc5e2e77fb2803a0bf02fd4f81ee136ec8dea863ccdb0c59a263b21378b"
   },
   "src/assets/fonts/archivo/Archivo-Variable.ttf": {
     "size": 658596,
     "sha256": "0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053"
   },
   "src/assets/fonts/geist-mono/GeistMono-Variable.ttf": {
     "size": 171948,
     "sha256": "d00e590b8eb3a59acc329b2d044fd143ae935090b7da33199ebee27cc7de8196"
   },
   "src/assets/fonts/carter-one/CarterOne.ttf": {
     "size": 66532,
     "sha256": "9267b32e571924b5977a3bfb068726603a1eecf2af8dadbc4262e943b53959c8"
   }
 };
 for(const [p, expected] of Object.entries(canonicalFaces)){
  const b=read(p);
  assert.deepEqual([...b.subarray(0,4)],[0,1,0,0]);
  assert.equal(b.byteLength, expected.size, p + ' must match the canonical package file size');
  assert.equal(createHash('sha256').update(b).digest('hex'), expected.sha256, p + ' must match the canonical Brightdesk Fonts catalogue');
 }
 for (const file of ["inter-OFL.txt","roboto-OFL.txt","open-sans-OFL.txt","ibm-plex-sans-OFL.txt","playfair-display-OFL.txt","archivo-OFL.txt","geist-mono-OFL.txt","carter-one-OFL.txt"]) {
  const notice = text('src/licenses/fonts/' + file);
  assert.match(notice, /^Copyright /, file + ' must retain its original copyright line');
  assert.ok(notice.includes('SIL OPEN FONT LICENSE Version 1.1'), file + ' must retain the complete OFL 1.1 notice');
 }
 assert.match(text('src/licenses/fonts/README.md'), /eight licence-approved open font families/);
});

test('exposes Aptos as a local-system cell font without bundling Aptos binaries', () => {
 const app = text('src/app.js');
 const availability = text('src/sheets-font-availability.js');
 const css = text('src/fonts.css');
 for (const family of ['Aptos', 'Aptos Display', 'Aptos Mono', 'Aptos Narrow', 'Aptos Serif']) {
  assert.ok(app.includes(family) && availability.includes(family), family + ' must be part of the validated local-system font allow-list');
 }
 assert.match(app, /addCellStyleSelect\(formatting, 'Font family'/);
 assert.match(app, /input\.style\.fontFamily/);
 assert.match(app, /getSelectableFontEntries\(/);
 assert.match(app, /discoverSystemFonts\(\)/);
 assert.match(app, /isSelectableFont\(/);
 assert.doesNotMatch(css, /font-family:\s*["']Aptos(?: Display| Mono| Narrow| Serif)?["']/);
 assert.match(text('README.md'), /Aptos is never bundled by Brightdesk/);
});

test('registers every canonical Google Fonts and ArtCraft family for offline use', () => {
 const css = text('src/fonts.css');
 const app = text('src/app.js');
 for (const family of ["Inter","Roboto","Open Sans","IBM Plex Sans","Playfair Display","Archivo","Geist Mono","Carter One"]) {
  assert.ok(css.includes('font-family: "' + family + '"'), family + ' must be declared locally');
  assert.ok(app.includes("'" + family + "'"), family + ' must appear in the font-family selector');
 }
 assert.ok(!css.includes('http://') && !css.includes('https://'), 'font stylesheets must not load fonts over the network');
});
