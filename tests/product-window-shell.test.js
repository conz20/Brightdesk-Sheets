'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'src');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
const shellCss = fs.readFileSync(path.join(root, 'product-window.css'), 'utf8');

test('standalone product launch keeps the existing launch ID and activates the product window class', () => {
  assert.match(main, /--brightdesk-app=/);
  assert.match(preload, /launchAppId: supportedApps\.has\(launchAppId\) \? launchAppId : null/);
  assert.match(app, /const launchAppId = window\.brightdesk\.launchAppId \|\| null/);
  assert.match(app, /if \(launchAppId\) document\.documentElement\.classList\.add\('is-product-window'\)/);
});

test('product window loads the shared shell after motion styles and has an accessible toggle target', () => {
  const motionIndex = html.indexOf('href="motion.css"');
  const shellIndex = html.indexOf('href="product-window.css"');
  assert.ok(motionIndex >= 0 && shellIndex > motionIndex, 'product-window.css must load after motion.css');
  assert.match(html, /<aside class="sidebar" id="sidebar-nav">/);
  assert.match(html, /class="sidebar-toggle" id="sidebar-toggle" aria-controls="sidebar-nav"/);
  assert.match(html, /aria-label="Collapse navigation"[^>]*aria-expanded="true"/);
});

test('product navigation uses the canonical expanded and compact desktop widths', () => {
  assert.match(shellCss, /--bd-product-navigation-expanded-width, 232px/);
  assert.match(shellCss, /--bd-product-navigation-compact-width, 76px/);
  assert.match(shellCss, /html\.is-product-window \.sidebar\.is-compact\s*\{/);
  assert.match(shellCss, /html\.is-product-window \.workspace\s*\{[^}]*flex:\s*1 1 auto/s);
});

test('product-only sidebar toggle stays hidden outside individual product windows', () => {
  const outsideIndex = shellCss.indexOf('html:not(.is-product-window) .sidebar-toggle {');
  assert.ok(outsideIndex >= 0, 'outside product windows the toggle must be explicitly hidden');
  const outsideRule = shellCss.slice(outsideIndex, shellCss.indexOf('}', outsideIndex));
  assert.match(outsideRule, /display:\s*none\s*!important/i);
  const productIndex = shellCss.indexOf('html.is-product-window .sidebar-toggle {');
  assert.ok(productIndex >= 0, 'individual product windows must have a visible toggle rule');
  const productRule = shellCss.slice(productIndex, shellCss.indexOf('}', productIndex));
  assert.match(productRule, /display:\s*grid/i);
});

test('compact labels remain available to assistive technology', () => {
  const match = shellCss.match(/html\.is-product-window \.sidebar\.is-compact \.nav > span\s*\{([^}]*)\}/);
  assert.ok(match, 'compact navigation label rule must exist');
  assert.match(match[1], /position:\s*absolute/i);
  assert.match(match[1], /clip:\s*rect\(/i);
  assert.match(match[1], /white-space:\s*nowrap/i);
  assert.doesNotMatch(match[1], /display:\s*none/i);
});

test('sidebar toggle updates its compact state and accessible name', () => {
  assert.match(app, /productSidebar\.classList\.toggle\('is-compact', compact\)/);
  assert.match(app, /setAttribute\('aria-expanded', String\(!compact\)\)/);
  assert.match(app, /setAttribute\('aria-label', label\)/);
  assert.match(app, /window\.innerWidth <= 1007 \? 'compact' : 'expanded'/);
  assert.match(app, /window\.addEventListener\('resize', syncSidebarDensity\)/);
});

test('sidebar toggle is hidden outside standalone product-window mode', () => {
  assert.match(appCss, /\.sidebar-toggle\s*\{\s*display:\s*none\s*;?\s*\}/);
  assert.match(shellCss, /html\.is-product-window \.sidebar-toggle\s*\{[^}]*display:\s*grid\s*;/s);
});

test('product window does not introduce a mobile navigation or overlay mode', () => {
  assert.doesNotMatch(app, /mobileSidebarOpen|open-mobile|sidebar-mobile-open|window\.innerWidth\s*<=\s*640/);
  assert.doesNotMatch(shellCss, /is-open-mobile|is-minimal|sidebar-mobile-open|max-width:\s*640px/);
});

test('product window respects reduced-motion preferences', () => {
  assert.match(shellCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(shellCss, /transition-duration:\s*\.01ms\s*!important/i);
});


test('compact navigation keeps the customer Help link available as an icon-only item', () => {
  assert.ok(shellCss.includes('html.is-product-window .sidebar.is-compact .sidebar-bottom {'));
  assert.ok(shellCss.includes('html.is-product-window .sidebar.is-compact .sidebar-bottom > :not(.help-nav) {'));
  assert.ok(shellCss.includes('html.is-product-window .sidebar.is-compact .sidebar-bottom .help-nav {'));
});
