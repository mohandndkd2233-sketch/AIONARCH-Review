# Assistant V2 — Store API Integration Findings

Date: 2026-12-13
Branch: feat/assistant-v2-backend-integration
Base: main (read-only inspection; no production deployment)

## Existing server capabilities

The Store API Worker already provides:
- Firebase ID-token verification through Identity Toolkit `accounts:lookup`.
- Active-merchant gating through `users/{verifiedUid}.status === "active"`.
- Server-side Firestore access using the configured service account.
- Firestore transaction helpers and atomic `:commit` writes.
- Merchant product lookup scoped by `products.userId === verifiedUid`.
- Public customer checkout at `POST /store/{slug}/orders`.

The public checkout route is NOT suitable for assistant order creation: it authenticates by public store slug, not by the merchant's Firebase session, and is intended for customer-link orders.

## Existing order document shape

The current customer-link order writer persists documents in `orders/{orderId}` with:
`id`, `userId`, `customerName`, `phone`, `governorate`, `area`, `address`, `product`, `quantity`, `items`, `shipping`, `productsTotal`, `total`, `note`, `status`, `source`, `createdAt`.
Items include `productId`, `name`, `quantity`, `unitPrice`, `price`, `color`, `size`, `subtotal`, and `costUnit`.

The writer verifies product ownership, active state, stock, price, colors/sizes, and shipping rates server-side, then commits inventory decrements and the order atomically. Assistant creation must preserve these guarantees and must not trust browser-supplied price, cost, totals, or stock.

## Existing invoice document shape

The merchant app's `invoices.js` uses collection `invoices`. Invoice documents are keyed by `invoice_{encodeURIComponent(orderId)}` and include `id`, `orderId`, `userId`, `invoiceNumber`, `customerName`, `governorate`, `area`, `address`, `phone`, `items`, `productsTotal`, `shipping`, `total`, `note`, `status`, `date`, `createdAt`, `updatedAt`. The app's status labels are `pending`, `paid`, `unpaid`, and `cancelled`. Cancellation remains outside Smart Actions V2.

## Required server routes

### WhatsApp reviewed draft commit

A new authenticated merchant route must:
1. Verify the Firebase ID token and derive tenant UID only from that verified identity.
2. Require an explicit review/confirmation payload and bind reviewer UID to the authenticated UID (never trust a client reviewer UID).
3. Require customer name, phone, governorate, address, at least one selected catalog product and positive integer quantity per line.
4. Re-read every product under the authenticated UID; validate active state, stock, variants and current price on the server.
5. Calculate totals and shipping from server-owned store settings; do not accept client totals or cost price.
6. Use an idempotency key and a Firestore transaction to atomically create the `orders` document and decrement inventory.
7. Set source to `whatsapp-assistant`; never write unreviewed parser or model output.
8. Return success only after the Firestore commit is confirmed.

### Smart Actions status update

A new authenticated route must:
1. Accept command text or a server-verifiable signed proposal; never accept a tenant UID from the client.
2. Resolve only explicit order/invoice status changes and reject cancellation, deletion, refund and arbitrary edits.
3. Query only `orders` or `invoices` where `userId` equals the verified UID, applying exact supported filters server-side.
4. Enforce record-type-specific status allowlists and legal transitions.
5. Use Firestore update-time preconditions to prevent overwriting concurrent changes.
6. Commit status changes and an audit event atomically, with request idempotency.
7. Re-read affected records and report success only when persisted statuses match.
8. Bound bulk operations and reject ambiguous or cross-tenant targets.


## Implemented on this branch

### WhatsApp reviewed-order endpoint

Added `POST /merchant/assistant-v2/whatsapp/orders` to `worker.js`.

- Requires a valid Firebase bearer token and an active merchant account.
- Loads the store using the UID from the verified token.
- Requires both `confirmed: true` and `review.confirmed: true`.
- Ignores any client-supplied reviewer identity and records the verified UID in `assistantReview.reviewedByUid`.
- Reuses the existing server-side checkout validation and Firestore transaction for product ownership, stock, variants, server price, shipping, order creation and stock decrement.
- Marks the order source as `whatsapp-assistant`.

### Remaining before this endpoint is production-ready

- Automated Worker-level tests are still required for authentication, review gate, wrong-merchant isolation, stock conflict, concurrent duplicate requests, and retry behavior.
- Confirm the frontend generates one stable `requestId` per reviewed order and reuses it for every retry.
- Review Firestore collection access and audit retention conventions before release.

### WhatsApp idempotency and audit added on this branch

- Requires a stable `requestId` (8–100 safe characters) for each reviewed WhatsApp order.
- Stores a tenant-scoped request record and immutable `ownerAuditLogs` event in the same Firestore transaction as the order and inventory update.
- A retry with the same request ID returns the already-created order instead of creating another one; Firestore `exists: false` preconditions protect concurrent retries.
- If a concurrent retry loses the commit race, the route checks the request record and returns the committed order when available.
- Run CI and review the full diff.

### Smart Actions

Implemented as `POST /merchant/assistant-v2/status`.

- Requires verified Firebase identity and an active merchant account.
- Accepts explicit record type, record IDs, target status and request ID; it does not execute arbitrary natural-language commands or browser-supplied filters.
- Limits batches to 100 unique IDs and verifies each document's `userId` against the verified UID.
- Allows only conservative invoice/order status transitions; cancellation, deletion and refunds are excluded.
- Uses Firestore update-time preconditions and commits status changes plus an audit record atomically.
- Uses a deterministic audit ID to prevent duplicate request IDs and verifies saved statuses after commit.

## Release boundary

All changes remain on `feat/assistant-v2-backend-integration`. No Firestore data, Firebase rules, Cloudflare secrets/bindings, or deployed Workers were changed. Do not merge or deploy until the outstanding security and test work is complete.

## Smart Actions status endpoint implemented

Added `POST /merchant/assistant-v2/status`.

- Requires verified Firebase identity and active merchant account.
- Accepts explicit record type, record IDs, target status and request ID; it does not execute arbitrary natural-language commands.
- Limits batches to 100 unique IDs and checks each document's `userId` against the verified UID.
- Allows only a conservative status-transition allowlist; cancellation/deletion/refund are excluded.
- Uses Firestore update-time preconditions and commits status changes plus an audit record atomically.
- Uses a deterministic audit ID to reject duplicate request IDs and verifies saved statuses after commit.

## Validation status and remaining release gates

The Assistant V2 Store API workflow runs `node --check worker.js` and mocked Worker route regression tests. The latest confirmed run passed syntax validation and **6/6 route regression tests** (run `49139998226`). These tests are not a live Firestore integration test.

Before production use:
- Add deeper mocked transaction tests for concurrent duplicate WhatsApp submissions, stock conflicts, Firestore commit failures and read-back failures.
- Verify deployed Firebase document shapes, invoice document IDs and status vocabulary.
- Review CORS/auth policy against the deployed frontend.
- Confirm the frontend reuses one stable WhatsApp `requestId` per reviewed order.
- Deploy to a non-production preview and run authenticated end-to-end tests before production release.

No deployment, Firebase rules/secrets/bindings changes, or live merchant data changes were made.
