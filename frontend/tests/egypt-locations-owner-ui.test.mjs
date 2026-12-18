import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Owner control exposes a confirmed Egypt locations import action", async () => {
  const html = await read("../owner/index.html");
  const app = await read("../owner/app.js");
  assert.match(html, /id="seedEgyptLocations"/);
  assert.match(html, /id="seedEgyptStatus"/);
  assert.match(html, /5,773/);
  assert.match(html, /غير حكومي/);
  assert.match(html, /app\.js\?v=20261215-1/);
  assert.match(app, /\/owner\/seed-egypt-locations/);
  assert.match(app, /IMPORT_EGYPT_LOCATIONS_V1/);
  assert.match(app, /window\.confirm/);
});
