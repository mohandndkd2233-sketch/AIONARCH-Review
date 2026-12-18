import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [index, finance, backgrounds] = await Promise.all([
  read("index.html"),
  read("finance.js"),
  read("aionarch-section-backgrounds.css")
]);

test("every main operational section has its own background image rule", () => {
  const sections = ["home", "orders", "products", "customers", "finance", "invoices", "reports", "assistant", "support", "settings", "customer-links"];
  for (const id of sections) {
    assert.match(backgrounds, new RegExp("#" + id + ":before"), "missing section background rule for #" + id);
  }
});

test("dynamic finance section remains covered by the section background system", () => {
  assert.match(finance, /section\.id\s*=\s*['"]finance['"]/);
  assert.match(finance, /section\.className\s*=\s*['"]page-section active['"]/);
  assert.match(backgrounds, /#finance:before/);
});

test("section backgrounds include responsive mobile styling", () => {
  assert.match(backgrounds, /@media\s*\(max-width:\s*900px\)/);
  assert.match(backgrounds, /@media\s*\(max-width:\s*600px\)/);
  assert.match(backgrounds, /background-size:\s*auto 100%/);
});

test("the main page loads the section background stylesheet", () => {
  assert.match(index, /aionarch-section-backgrounds\.css/);
});
