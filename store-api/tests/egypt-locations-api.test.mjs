import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");

test("Egypt location import is owner-authenticated and requires explicit confirmation", () => {
  assert.match(worker, /path === "\/owner\/seed-egypt-locations"/);
  assert.match(worker, /verifyOwner\(request, env\)/);
  assert.match(worker, /IMPORT_EGYPT_LOCATIONS_V1/);
});

test("Egypt location import validates pinned dataset record counts before writes", () => {
  assert.match(worker, /v1\.1\.0\/data\//);
  assert.match(worker, /expected: 27/);
  assert.match(worker, /expected: 259/);
  assert.match(worker, /expected: 418/);
  assert.match(worker, /expected: 5773/);
  assert.match(worker, /offset \+= 400/);
});

test("Merchant address search is authenticated, active-account and exact-match only", () => {
  assert.match(worker, /path === "\/merchant\/assistant\/locations\/search"/);
  assert.match(worker, /account\.status !== "active"/);
  assert.match(worker, /fieldPath: "searchName"/);
  assert.match(worker, /exactMatchOnly: true/);
  assert.match(worker, /function normalizeEgyptLocationName/);
  assert.match(worker, /function egyptLocationSearchVariants/);
  assert.match(worker, /noArticle/);
  assert.match(worker, /autoResolveAllowed: locations.length === 1/);
  assert.match(worker, /ambiguous: locations.length > 1/);
  assert.match(worker, /limit: 100/);
});

test("Parser reference lists are tenant-authenticated and read from Firestore", () => {
  assert.match(worker, /path === "\/merchant\/assistant\/locations\/references"/);
  assert.match(worker, /verifyFirebaseUser\(request, env\)/);
  assert.match(worker, /collectionId: "egyptLocations"/);
  assert.match(worker, /queryLevel\("governorate"\)/);
  assert.match(worker, /queryLevel\("city"\)/);
  assert.match(worker, /governorate: governoratesByCode\.get/);
});

test("Reference dataset is explicitly marked non-official and unverified", () => {
  assert.match(worker, /sourceIsOfficial: false/);
  assert.match(worker, /datasetVerified: false/);
});
