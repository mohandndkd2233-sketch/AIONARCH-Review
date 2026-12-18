import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const links = readFileSync(new URL('../customer-links.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('mobile header keeps brand and all navigation controls in a compact row', () => {
  assert.match(styles, /@media\s*\(max-width:\s*680px\)[\s\S]*?\.main-header\s*\{[^}]*flex-wrap:\s*nowrap/);
  assert.match(styles, /\.main-header \.header-actions\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(styles, /\.main-header \.header-action\s*\{[^}]*flex:\s*0 0 31px/);
  assert.match(html, /id="backButton"/);
  assert.match(html, /id="refreshButton"/);
  assert.match(html, /id="searchButton"/);
  assert.match(html, /id="notificationsButton"/);
  assert.match(html, /id="logoutButton"/);
  assert.match(html, /id="menuButton"/);
});

test('customer links inputs and cards remain usable on narrow screens', () => {
  assert.match(links, /\.customer-link-input-group input\s*\{[^}]*direction:\s*ltr/);
  assert.match(links, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.customer-link-stats\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(links, /overflow-wrap:\s*anywhere/);
});
