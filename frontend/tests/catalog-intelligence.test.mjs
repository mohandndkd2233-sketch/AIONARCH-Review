import test from "node:test";
import assert from "node:assert/strict";
import { matchCatalogItem, normalizeCatalogText, buildUnknownCatalogCandidate } from "../assistant-v2/core/catalog-intelligence.js";

const catalog = [
  { id: "p1", userId: "merchant-a", name: "تيشيرت", colors: [{ name: "أسود", hex: "#000000" }, { name: "أزرق", hex: "#0000ff" }], sizes: ["L", "XL"] },
  { id: "p2", userId: "merchant-a", name: "قميص", colors: [{ name: "أبيض", hex: "#ffffff" }], sizes: ["M", "L"] }
];

test("normalizes common Arabic spelling differences without changing word boundaries", () => {
  assert.equal(normalizeCatalogText("الإِسْكَنْدَرِيَّة"), "الاسكندريه");
  assert.equal(normalizeCatalogText("تيشيرت-أسود"), "تيشيرت اسود");
});

test("matches a unique merchant product and only its declared color and size", () => {
  const result = matchCatalogItem({ name: "تيشيرت أسود XL" }, catalog);
  assert.equal(result.status, "matched");
  assert.equal(result.product.id, "p1");
  assert.equal(result.color.status, "matched");
  assert.equal(result.color.value.name, "أسود");
  assert.equal(result.size.status, "matched");
  assert.equal(result.size.value, "XL");
});

test("does not match partial product words or products from a different catalog", () => {
  assert.equal(matchCatalogItem({ name: "تيشيرتات" }, catalog).status, "unknown");
  assert.equal(matchCatalogItem({ name: "بنطلون" }, catalog).status, "unknown");
});

test("refuses to choose when two products have the same unique-length catalog name", () => {
  const duplicated = [...catalog, { id: "p3", name: "تيشيرت", colors: [], sizes: [] }];
  assert.equal(matchCatalogItem({ name: "تيشيرت أسود XL" }, duplicated).status, "ambiguous");
});

test("matches previously merchant-approved aliases for color and size", () => {
  const learnedCatalog = [{ id: "p9", name: "جاكيت", colors: [], sizes: [], colorAliases: ["نبيتي"], sizeAliases: ["XXL"] }];
  const result = matchCatalogItem({ name: "جاكيت نبيتي XXL" }, learnedCatalog);
  assert.equal(result.status, "matched");
  assert.equal(result.color.status, "matched");
  assert.equal(result.color.value, "نبيتي");
  assert.equal(result.size.status, "matched");
  assert.equal(result.size.value, "XXL");
});

test("records only a bounded product candidate and excludes customer data", () => {
  const candidate = buildUnknownCatalogCandidate({ name: "عباية كتان", customerName: "شخص" });
  assert.deepEqual(candidate, { type: "product", value: "عباية كتان", normalizedValue: "عبايه كتان" });
  assert.equal(buildUnknownCatalogCandidate({ name: "" }), null);
});
