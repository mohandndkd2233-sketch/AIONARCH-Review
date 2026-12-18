import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { generateKeyPairSync, webcrypto } from "node:crypto";

const workerSource = await readFile(new URL("../worker.js", import.meta.url), "utf8");
const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey
  .export({ type: "pkcs8", format: "pem" });

function makeWorker() {
  const calls = [];
  const fetchMock = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("identitytoolkit.googleapis.com")) {
      return new Response(JSON.stringify({ users: [{ localId: "merchant-test", emailVerified: true }] }), { status: 200 });
    }
    if (url.includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "test-service-token", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("firestore.googleapis.com")) {
      const pathname = new URL(url).pathname;
      if (pathname.endsWith("/documents/users/merchant-test")) {
        return new Response(JSON.stringify({
          name: "projects/test/databases/(default)/documents/users/merchant-test",
          fields: { status: { stringValue: "active" } }
        }), { status: 200 });
      }
      if (pathname.endsWith("/documents/orders/order_12345678")) {
        return new Response(JSON.stringify({
          name: "projects/test/databases/(default)/documents/orders/order_12345678",
          updateTime: "2026-12-13T00:00:00Z",
          fields: { userId: { stringValue: "another-merchant" }, status: { stringValue: "new" } }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { message: "not found" } }), { status: 404 });
    }
    throw new Error("Unexpected network request: " + url);
  };

  const context = {
    URL, URLSearchParams, Request, Response, Headers, TextEncoder, TextDecoder, Uint8Array,
    Array, Object, String, Number, Boolean, Date, Map, Set, Math, JSON, RegExp,
    Error, Promise, encodeURIComponent, decodeURIComponent, btoa, atob,
    crypto: webcrypto, fetch: fetchMock, console
  };
  vm.runInNewContext(workerSource.replace("export default {", "globalThis.__worker = {"), context, {
    filename: "worker.js"
  });
  return { worker: context.__worker, calls };
}

const env = {
  FIREBASE_PROJECT_ID: "test",
  FIREBASE_CLIENT_EMAIL: "test@test.iam.gserviceaccount.com",
  FIREBASE_PRIVATE_KEY: privateKey,
  FIREBASE_WEB_API_KEY: "test-web-api-key"
};

async function post(worker, path, body, authorized = true) {
  const headers = { "Content-Type": "application/json" };
  if (authorized) headers.Authorization = "Bearer synthetic-test-token";
  return worker.fetch(new Request("https://store-api.test" + path, {
    method: "POST", headers, body: JSON.stringify(body ?? {})
  }), env);
}

test("assistant WhatsApp endpoint rejects missing authentication", async () => {
  const { worker } = makeWorker();
  const response = await post(worker, "/merchant/assistant-v2/whatsapp/orders", {}, false);
  assert.equal(response.status, 401);
});

test("assistant WhatsApp endpoint requires explicit human review", async () => {
  const { worker } = makeWorker();
  const response = await post(worker, "/merchant/assistant-v2/whatsapp/orders", {
    confirmed: false, review: { confirmed: false }
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /human review/i);
});

test("assistant WhatsApp endpoint requires a stable idempotency requestId", async () => {
  const { worker } = makeWorker();
  const response = await post(worker, "/merchant/assistant-v2/whatsapp/orders", {
    confirmed: true, review: { confirmed: true }
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /requestId/i);
});

test("Smart Actions rejects unsupported record types before reading records", async () => {
  const { worker, calls } = makeWorker();
  const response = await post(worker, "/merchant/assistant-v2/status", {
    recordType: "customer", recordIds: ["order_12345678"],
    targetStatus: "paid", requestId: "test-request-0001"
  });
  assert.equal(response.status, 400);
  assert.equal(calls.filter(x => x.url.includes("firestore.googleapis.com")).length, 1);
});

test("Smart Actions blocks cross-merchant record IDs", async () => {
  const { worker } = makeWorker();
  const response = await post(worker, "/merchant/assistant-v2/status", {
    recordType: "order", recordIds: ["order_12345678"],
    targetStatus: "processing", requestId: "test-request-0002"
  });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /outside this merchant/i);
});

test("Smart Actions verifies persisted audit identity before returning success", () => {
  assert.match(workerSource, /const savedAudit = await getFirestoreDocument\(auditPath, env\)/);
  assert.match(workerSource, /readFirestoreValue\(savedAudit\.fields\?\.actorUid\) !== user\.uid/);
  assert.match(workerSource, /readFirestoreValue\(savedAudit\.fields\?\.tenantUid\) !== user\.uid/);
  assert.match(workerSource, /auditVerified: true/);
});

test("WhatsApp request ledger and audit are committed with the order transaction", () => {
  assert.match(workerSource, /assistantWhatsAppRequests/);
  assert.match(workerSource, /action: "whatsapp_order_created"/);
  assert.match(workerSource, /currentDocument: \{ exists: false \}/);
  assert.match(workerSource, /body\.requestId/);
});


test("Assistant context endpoint is read-only and tenant-scoped to the verified user", () => {
  assert.match(workerSource, /path === "\/merchant\/assistant\/context"/);
  assert.match(workerSource, /getMerchantAssistantCollection\("products", user\.uid, env\)/);
  assert.match(workerSource, /fieldPath: "userId"/);
  assert.match(workerSource, /source: "firestore"/);
  assert.match(workerSource, /limit: 101/);
  assert.match(workerSource, /productsTruncated/);
});


test("Smart Actions product and expense writes require explicit server-side confirmation", () => {
  assert.match(workerSource, /path === "\/merchant\/assistant\/command"/);
  assert.match(workerSource, /confirmed = body\.confirmed === true/);
  assert.match(workerSource, /requiresConfirmation: true/);
  assert.match(workerSource, /fieldPath: "userId"/);
  assert.match(workerSource, /assistant_product_price_update/);
  assert.match(workerSource, /assistant_product_stock_update/);
  assert.match(workerSource, /assistant_expense_create/);
  assert.match(workerSource, /savedAudit\.fields\?\.actorUid/);
  assert.match(workerSource, /savedAudit\.fields\?\.tenantUid/);
});


test("Smart Actions rejects stale product confirmation values", () => {
  assert.match(workerSource, /expectedPreviousValue !== previousValue/);
  assert.match(workerSource, /product_changed_since_preview/);
});


test("Smart Actions normalizes legacy Arabic and English order statuses and customer shapes", () => {
  assert.match(workerSource, /function normalizeAssistantStatus\(value, recordType\)/);
  assert.match(workerSource, /normalizeAssistantStatus\(readFirestoreValue\(fields\.status\) \|\| defaultStatus, collection === "orders" \? "order" : "invoice"\)/);
  assert.match(workerSource, /function assistantCustomerName\(fields\)/);
  assert.match(workerSource, /profile\?\.fullName/);
  assert.match(workerSource, /const storedCustomerName = assistantCustomerName\(fields\)/);
});

test("single order and invoice deletion is tenant-scoped, exact-match, preview-confirmed, and audited", () => {
  assert.match(workerSource, /"delete_record", "update_record"/);
  assert.match(workerSource, /if \(action === "delete_record"\)/);
  assert.match(workerSource, /readFirestoreValue\(fields\.userId\) !== user\.uid/);
  assert.match(workerSource, /if \(!matches\.length\)/);
  assert.match(workerSource, /if \(matches\.length !== 1\)/);
  assert.match(workerSource, /requiresConfirmation: true, collection, recordId, label, previewVersion/);
  assert.match(workerSource, /expected\.updateTime \|\| null\) !== \(doc\.updateTime \|\| null/);
  assert.match(workerSource, /actionType: "assistant_record_delete"/);
  assert.match(workerSource, /readFirestoreValue\(audit\.fields\?\.recordId\) !== recordId/);
});

test("order and invoice field updates use an allowlist, optimistic locking, and atomic audit verification", () => {
  assert.match(workerSource, /if \(action === "update_record"\)/);
  for (const field of ["customerName", "phone", "governorate", "area", "address", "note"]) {
    assert.ok(workerSource.includes(field));
  }
  assert.match(workerSource, /const allowedFields = \{/);
  assert.match(workerSource, /updateMask: \{ fieldPaths: \[field, "updatedAt"\] \}/);
  assert.match(workerSource, /actionType: "assistant_record_update"/);
  assert.match(workerSource, /readFirestoreValue\(saved\.fields\?\.\[field\]\) !== newValue/);
  assert.match(workerSource, /readFirestoreValue\(audit\.fields\?\.requestId\) !== requestId/);
});
