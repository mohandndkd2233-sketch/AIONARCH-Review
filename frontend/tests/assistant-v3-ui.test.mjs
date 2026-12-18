import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../assistant-v3.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assistant-v3.css", import.meta.url), "utf8");

test("Assistant V3 mounts only in the existing assistant section", () => {
  assert.match(html, /<section id="assistant" class="page-section">[\s\S]*?nxAssistantMessages[\s\S]*?<\/section>/);
  assert.match(html, /assistant-v3\.js/);
  assert.match(html, /assistant-v3\.css/);
});

test("assistant client uses textContent and never injects model text as HTML", () => {
  assert.match(client, /item\.textContent = text/);
  assert.doesNotMatch(client, /innerHTML\s*=/);
});

test("invoice status execution is limited to the authenticated Store API", () => {
  assert.match(client, /getIdToken\(\)/);
  assert.match(client, /\/merchant\/assistant\/status-update/);
  assert.match(client, /result\.verified !== true/);
  assert.match(client, /result\.execution === "eligible_for_authenticated_store_api"/);
});

test("assistant panel keeps the existing navy and gold theme", () => {
  assert.match(styles, /#101b30/);
  assert.match(styles, /#e9ae36/);
});
