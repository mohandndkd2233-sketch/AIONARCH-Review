import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../aionarch-section-backgrounds.css", import.meta.url), "utf8");
const photographicBlock = css.split("/* AIONARCH — real photographic section backgrounds */").at(-1);

test("all visible app sections use real photographic backgrounds", () => {
  const ids = ["home", "orders", "products", "customers", "finance", "invoices", "reports", "assistant", "support", "settings", "customer-links"];
  for (const id of ids) {
    const rule = photographicBlock.match(new RegExp("#" + id + ":before[^\\{]*\\{([^}]+)\\}"));
    assert.ok(rule, "missing photographic background rule for #" + id);
    assert.match(rule[1], /url\(["']https:\/\//, "background for #" + id + " must use an HTTPS image");
  }
});

test("photographic backgrounds retain a dark readability overlay and responsive sizing", () => {
  assert.match(photographicBlock, /linear-gradient\(/);
  assert.match(photographicBlock, /background-size:\s*cover/);
  assert.match(photographicBlock, /@media\s*\(max-width:\s*900px\)/);
  assert.match(photographicBlock, /@media\s*\(max-width:\s*600px\)/);
});


test("section photos render above the section surface and below its content", () => {
  assert.match(css, /\.main-content :is\(\.home-section,\.orders-section,\.page-section\):before\{content:"";position:absolute;inset:0;z-index:0;/);
  assert.match(css, /\.main-content :is\(\.home-section,\.orders-section,\.page-section\)>\*\{position:relative;z-index:1\}/);
});


test("photo-first surfaces remove opaque navy fills and preserve readable contrast", () => {
  assert.match(css, /--aion-section-overlay:transparent/);
  assert.match(css, /\.main-content :is\(\.home-section,\.orders-section,\.page-section\)\{\s*background:transparent!important/);
  assert.match(css, /\.main-content :is\(\.stat-card,\.module-card,\.orders-panel,\.nx-a2-panel,\.section-heading,\.welcome-section\)\{\s*background:rgba\(7,18,35,\.10\)!important/);
  assert.match(css, /linear-gradient\(120deg,#19d5ef,#347dff\)/);
  assert.match(css, /color:#ffe18a!important/);
  assert.match(css, /@media\(max-width:600px\)/);
});
