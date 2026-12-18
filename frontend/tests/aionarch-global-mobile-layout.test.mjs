import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../aionarch-mobile-layout.css', import.meta.url), 'utf8');

test('global mobile layout stylesheet is loaded after section styling', () => {
  const section = html.indexOf('aionarch-section-backgrounds.css');
  const responsive = html.indexOf('aionarch-mobile-layout.css');
  assert.ok(section >= 0 && responsive > section);
});

test('mobile layout constrains page containers without hiding overflow', () => {
  assert.match(css, /#app[\s\S]*?min-width:0/);
  assert.match(css, /\.main-content\s*\{\s*flex:1 1 auto; min-width:0/);
  assert.doesNotMatch(css, /overflow-x\s*:\s*hidden/);
});

test('wide tables scroll inside their own wrappers on touch screens', () => {
  assert.match(css, /\.orders-table-wrapper[\s\S]*?overflow-x:auto/);
  assert.match(css, /-webkit-overflow-scrolling:touch/);
});

test('mobile grids and command catalog collapse safely on narrow phones', () => {
  assert.match(css, /@media\s*\(max-width:420px\)[\s\S]*?grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /#nxSmartCommandCatalog \.nxc-list\s*\{\s*grid-template-columns:minmax\(0,1fr\)/);
});
