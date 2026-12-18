import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const account = readFileSync(new URL("../account.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../script.js", import.meta.url), "utf8");

test("every local script referenced by the main page exists", () => {
  const refs = [...index.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  const local = refs.filter((src) => !src.startsWith("http://") && !src.startsWith("https://"));
  assert.ok(local.length > 0, "main page should load local scripts");
  for (const src of local) {
    const clean = src.split("?")[0].split("#")[0];
    assert.ok(existsSync(new URL("../" + clean, import.meta.url)), "missing local script: " + clean);
  }
});

test("main navigation targets are backed by sections or explicit dynamic routes", () => {
  const ids = new Set([...index.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const links = [...index.matchAll(/<a[^>]*href="#([^"]+)"/g)].map((m) => m[1]);
  const dynamic = new Set(["finance"]);
  for (const target of links) {
    assert.ok(ids.has(target) || dynamic.has(target), "navigation target has no section: #" + target);
  }
});

test("account page links resolve to known main-page routes", () => {
  assert.ok(existsSync(new URL("../account.html", import.meta.url)));
  const links = [...account.matchAll(/href="index\.html#([^"]+)"/g)].map((m) => m[1]);
  const allowed = new Set(["home", "orders", "products", "customers", "customer-links", "finance", "invoices", "reports", "support", "settings", "dashboard", "inventory", "shipping", "accounts"]);
  for (const target of links) {
    assert.ok(allowed.has(target), "unknown account navigation target: #" + target);
  }
  assert.ok(script.includes("getInitialNexoraPage"), "main app must resolve deep links");
  assert.ok(script.includes('"hashchange"'), "main app must react to hash navigation");
});

test("non-assistant operational sections remain present", () => {
  for (const id of ["home", "orders", "products", "customers", "customer-links", "invoices", "reports", "support", "settings"]) {
    assert.ok(index.includes('id="' + id + '"'), "missing section: " + id);
  }
});

test("settings resolve the active tenant from the Firebase Auth instance used by the app", () => {
  const settings = readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(settings, /window\.nexoraAuth\s*&&\s*window\.nexoraAuth\.currentUser/);
  assert.doesNotMatch(settings, /window\.firebaseAuth/);
  assert.match(settings, /window\.nexoraAuth\.onAuthStateChanged/);
});

