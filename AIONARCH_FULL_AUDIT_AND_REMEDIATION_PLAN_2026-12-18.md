# AIONARCH — Full Audit Findings & Remediation Plan
**Date:** 2026-12-18  
**Status:** Review in progress; no application code changed or deployed.

## 1. Scope and source revisions

This report records the review of the consolidated 111-file AIONARCH review snapshot and cross-checks against the source repositories and their current branch/CI state.

- Review snapshot: `mohandndkd2233-sketch/AIONARCH-Review`, branch `main`.
- Frontend source: `mohandndkd2233-sketch/NEXORA-`, branch `feat/aionarch-assistant-v3-ui-20261218`, commit `a6a7f9845d03dd3aab14cdd7ca21252e529198f4`.
- AI Engine source: `mohandndkd2233-sketch/nexora-ai`, branch `feat/aionarch-assistant-v3-foundation-20261218`; latest observed CI head `94117af007c41217f16a576dfe100580427c7864`. The snapshot's older pinned source reference was `73aa9a2767196668174885c21a5f4e07fb124af4`.
- Store API source: `mohandndkd2233-sketch/nexora-store-api`, branch `main`, tree `d2d5e8554ac218a115f5d37efa73bfc6a00e2377`.

The consolidated snapshot is a review artifact, not a deployable project. It contains sanitized copies of configuration-bearing files and does not preserve the original deployment roots. Findings about sanitized files were cross-checked against original source files where possible.

## 2. Executive summary

The most important problem is not a single syntax defect: the assistant components are not yet connected as one finished product.

1. The frontend's Assistant V3 cannot reach its planner because `window.AIONARCH_ASSISTANT_API_BASE` is read by the UI but is not configured in the reviewed frontend HTML or original Firebase config.
2. The V3 planner Worker is a separate Worker, but its endpoint is not wired into the frontend. Its current Worker entry uses the deterministic planner in `assistant-v3/index.js`; the model-backed planner and command registry are separate modules and are not called by that entry.
3. The WhatsApp extraction backend has meaningful regression coverage, but the reviewed frontend contains no WhatsApp review/approval UI or call to the extraction/order-creation endpoints. The Store API's human-reviewed WhatsApp order endpoint therefore has no demonstrated frontend caller.
4. Smart Actions status updates have a real server-side route with tenant checks, idempotency, atomic audit writes, and read-back verification. The V3 frontend payload matches that route. However, date filters can be parsed by the planner and then silently omitted by the frontend/API path, and customer-name ambiguity handling needs hardening.
5. Current CI is mixed: AI Engine planner and WhatsApp suites passed; Frontend validation failed on the reviewed branch; Store API validation failed on its latest observed main commit. Failure logs were not retrievable in this review, so root causes are not asserted.

## 3. Confirmed findings

### P1 — Assistant V3 frontend has no planner URL configured

**Evidence**
- `frontend/assistant-v3.js` reads `window.AIONARCH_ASSISTANT_API_BASE` and disables the send control when it is empty.
- `frontend/index.html` configures only `window.NEXORA_STORE_API_BASE`.
- The original `firebase-config.js` on the frontend source branch also configures only `NEXORA_STORE_API_BASE`; it does not set `AIONARCH_ASSISTANT_API_BASE`.
- `ai-engine/assistant-v3/wrangler.toml` defines a separate Worker named `aionarch-assistant-v3`.

**Impact**
The Assistant V3 panel remains in its “engine not connected” state unless the missing planner URL is injected from an unobserved external runtime configuration. No such injection appears in the reviewed frontend files.

**Required change**
- Define one explicit environment-specific planner URL for production and preview.
- Set it before `assistant-v3.js` loads.
- Add a health-check/connection test and a frontend test asserting the URL is present.
- Do not hardcode a guessed Workers.dev hostname; use the actual deployed Worker URL.

### P1 — WhatsApp backend is not connected to a review-and-approval frontend

**Evidence**
- The AI Engine root `worker.js` imports and uses `whatsapp-intelligence-v2.js` for `orders_v2` extraction.
- The Store API implements `/merchant/assistant-v2/whatsapp/orders`, requiring an authenticated active merchant, explicit human confirmation, and a stable requestId.
- The reviewed frontend JavaScript contains no WhatsApp endpoint call, and the reviewed main page contains no WhatsApp review screen or order-approval UI.
- The separate `ai-engine/assistant-v2/worker.js` returns reviewable drafts; its review gate explicitly sets `persistenceAllowed: false`.

**Impact**
The extraction logic can produce drafts, and the Store API can create a reviewed order, but the end-to-end user flow connecting extraction → editable review → explicit approval → Store API persistence is not demonstrated in the frontend.

**Required change**
- Build a dedicated WhatsApp review screen.
- Show sender/thread boundaries and excluded export metadata.
- Require explicit confirmation of customer identity, product catalog match, quantity, unit price, shipping, and discount.
- Submit only the reviewed payload to the authenticated Store API endpoint with a stable requestId.
- Display success only after the API verifies order and audit persistence.
- Add end-to-end tests proving one sender/order cannot leak into another.

### P1 — Date filters can be lost before a Smart Action executes

**Evidence**
- `ai-engine/assistant-v3/index.js` recognizes `today` and `yesterday` filters.
- `frontend/assistant-v3.js` sends record number, customer name, governorate, and current status to `/merchant/assistant/status-update`, but does not send the planner's `filter` object or a date range.
- The Store API handler `executeAssistantStatusUpdate` does not implement a date-period filter.

**Impact**
A command combining a customer/governorate with “today” or “yesterday” can be marked executable while the date constraint is discarded. The server may then update all records matching the remaining filters, not just the requested date range.

**Required change**
- Until server-side date filtering is implemented, the planner must refuse execution whenever a date-period filter is present.
- Then implement date boundaries using trusted server-side timestamps and timezone `Africa/Cairo`.
- Pass the filter through the frontend contract.
- Add tests for today/yesterday combined with customer, governorate, current status, and bulk scope.

### P1 — Customer-name ambiguity check can allow uncertain bulk updates

**Evidence**
- In `store-api/worker.js`, `executeAssistantStatusUpdate` builds `customerIdentities` from phone/customer identifiers and rejects only when the set has more than one identity.
- Missing identities are filtered out before the set-size check.

**Impact**
If multiple records share the same customer name but some or all have no stable identity field, the set can have zero or one value and the ambiguity check may not reject the target set.

**Required change**
- Require every matched record to have a stable customer identity before allowing a multi-record customer-name update.
- Reject when any identity is missing or when identities differ.
- Prefer a verified customer ID/phone identity over display-name equality.
- Add tests for duplicate names, missing phones, mixed present/missing identity, and one customer with multiple invoices.

### P1 — Frontend and Store API CI are failing

**Observed CI**
- Frontend `Validate NEXORA frontend`: failed on branch `feat/aionarch-assistant-v3-ui-20261218`, head `a6a7f984`, run observed 2026-12-18 12:39 UTC.
- Store API `Store API Worker Validation`: failed on `main`, head `d2d5e855`, run observed 2026-12-18 07:20 UTC.
- Store API production deploy workflow also has recent failed runs on preceding main commits.
- AI Engine `Assistant V3 planner tests` and `WhatsApp Intelligence v2 tests` both passed on head `94117af0`.

**Limit**
The GitHub job log artifacts were not available through the review connection, so the exact failure step and cause remain unverified.

**Required change**
- Retrieve the failing run logs in GitHub Actions.
- Fix the actual failing syntax/test/deployment issue; do not infer the cause from the red status alone.
- Require green frontend and Store API checks before merge/deploy.
- Verify production Worker health and deployment revision after a successful deployment.

### P2 — V3 model-backed planner and command registry are not connected to the V3 Worker entry

**Evidence**
- `assistant-v3/worker.js` imports `planAssistantCommand` from `assistant-v3/index.js`.
- `assistant-v3/index.js` is a deterministic lexicon/rule planner.
- `assistant-v3/command-planner.js` contains the Workers AI fallback and imports the capability registry.
- `assistant-v3/command-registry.js` contains validation/execution adapter logic, but the V3 Worker entry does not call it.
- `assistant-v3/wrangler.toml` has no AI binding.

**Impact**
The separately implemented AI fallback and registry are not part of the current V3 Worker request path. The deployed entry, if deployed as configured, is a deterministic planner, not the model-backed planner described by the unused module.

**Required change**
Choose one architecture and make the Worker entry call it explicitly:
- deterministic-only planner, documented as such; or
- model-backed planner with an AI binding, capability validation, and explicit trusted execution adapters.
Do not advertise capabilities that the active entry does not use.

### P2 — Multiple order-status vocabularies and endpoints coexist

**Evidence**
- `/merchant/assistant/status-update` supports order states `new`, `pending`, `processing`, `completed`.
- `/merchant/assistant-v2/status` uses a different set including `new`, `processing`, `shipped`, `delivered`.
- The main frontend order screen uses `new`, `processing`, `completed`, and `cancelled`.

**Impact**
Different assistant routes expose different status vocabularies and transition maps. This increases the chance of a command being accepted by one route and rejected or interpreted differently by another.

**Required change**
- Declare one canonical order status enum and transition table.
- Map legacy values explicitly at the API boundary.
- Retire the unused route only after confirming there are no callers.
- Test every allowed and rejected transition.

### P2 — WhatsApp approval and Smart Actions executor modules are partly scaffolding

**Evidence**
- `assistant-v2/whatsapp/review.js` deliberately returns `persistenceAllowed: false`.
- `assistant-v2/smart-actions/executor.js` says it is not wired to a route or database in this milestone.
- `assistant-v2/worker.js` exposes resolution/planning routes, but does not call `executeSmartAction`.
- The worker health payload advertises `smartActionExecution: "client_firestore_audited"`, which does not describe the server executor module.

**Impact**
The repository contains planning, validation, and executor-contract code that should not be mistaken for a complete server-side execution path.

**Required change**
- Correct health/capability metadata to match the active route behavior.
- Either wire the executor with trusted adapters and tests or remove/defer it.
- Keep the Store API as the only trusted writer for the relevant operations.

### P2 — Business assistant sends customer PII to the model and has dead context-building code

**Evidence**
- Store API `getMerchantAssistantCollection` includes order/invoice fields such as phone, customerPhone, customer, and address.
- The AI Engine business route serializes the full `storeSnapshot` into `rawContext` and sends it to Workers AI.
- The same route creates `sourceContext = {}` and builds `safeContext`, but `safeContext` is never used.
- The system prompt says not to reveal customer phones/addresses, but the data is still sent to the model.
- The system prompt says truncated collections are limited to 100 records, while Store API currently returns up to 1000 records per collection.

**Impact**
This is unnecessary exposure of customer personal data to the model and creates a mismatch between the prompt's stated data limit and the actual Store API response. Large snapshots may also exceed practical model context limits.

**Required change**
- Build the model context from a minimal allowlist of fields; remove phone, address, and unnecessary nested customer objects before sending.
- Use the already validated snapshot as the source, but sanitize it deterministically.
- Remove unused `sourceContext/safeContext` code or make the sanitized context the actual model input.
- Align record limits and prompt wording; summarize or paginate large collections.

### P2 — Assistant UI copy and example commands contradict the implementation

**Evidence**
- `frontend/index.html` says the assistant will not change data “in this stage”.
- `frontend/assistant-v3.js` can directly call the Store API for eligible invoice/order status changes.
- The UI example uses invoice number `INV-123`, while invoice creation generates numbers in the `NX-` format and the planner accepts only `NX`, `ORD`, or `ORDER` identifiers.

**Required change**
- Update the UI copy to say that only explicitly recognized status changes can execute after authenticated server validation; other actions remain plan/review-only.
- Replace the invalid sample with a supported `NX-` invoice number.
- Add a UI test that checks the sample command parses into an executable plan.

### P3 — Documentation and branch/deployment status are inconsistent

**Evidence**
- AI Engine README describes legacy retirement on a separate cleanup branch and says the replacement has not started.
- The reviewed feature branch still contains the root `worker.js`, root `wrangler.toml` named `nexora-ai-engine`, the WhatsApp V2 pipeline, and separate Assistant V2/V3 files.
- The root Wrangler configuration deploys `worker.js`; the separate V3 Worker has its own Wrangler configuration.
- The consolidated snapshot README/status files contain differing historical file counts and explicitly state that the snapshot is not deployable.

**Required change**
- Identify the one intended production Worker and one intended deployment branch.
- Do not deploy the consolidated review snapshot.
- Update README, PROJECT_MAP, and handoff docs to list active, retired, preview-only, and unconnected components accurately.
- Keep original repo deploy roots and sanitized review copies separate.

### P3 — Legacy client-side invoice assistant updater remains alongside the new Store API route

**Evidence**
- `frontend/invoices.js` still exposes `updateInvoicesStatusByAssistant`, which updates invoices directly through client Firestore batches and writes to `assistantActionLogs`.
- V3 UI uses the authenticated Store API endpoint and a different audit path/shape.

**Impact**
Two separate invoice-status mutation paths can diverge in filtering, audit schema, batching, and verification behavior.

**Required change**
- Search all callers before removal.
- Route all assistant-originated status changes through the Store API.
- Keep ordinary manual invoice UI behavior separate if still required.
- Add regression tests before retiring the old helper.

## 4. Confirmed strengths to preserve

- WhatsApp V2 regression suite covers sender/thread separation, export headers, message continuation, grounded evidence, ambiguous corrections, unknown shipping/discount, and product/quantity corrections.
- The current AI Engine CI runs for WhatsApp Intelligence V2 and Assistant V3 planner passed on head `94117af0`.
- Store API status update route checks authenticated identity, active merchant account, tenant-owned records, bounded batch size, idempotency, atomic status+audit writes, and persisted-state/audit verification.
- WhatsApp order creation route requires explicit human review and a stable requestId, and records an idempotency/audit ledger.
- Firestore rules are default-deny at the catch-all level and scope merchant-owned documents by UID.
- Assistant V3 UI uses `textContent` rather than injecting model text as HTML.

These safeguards should be retained while fixing the missing connections and test gaps.

## 5. Ordered remediation plan

### Phase A — Make the architecture explicit
1. Choose the single production AI Worker and deployment branch.
2. Mark root legacy worker, Assistant V2 Worker, and V3 Worker as production / preview / retired.
3. Do not deploy until the branch, Wrangler entry point, bindings, and frontend API URL agree.

### Phase B — Restore the V3 assistant connection
1. Deploy or identify the intended V3 planner Worker URL.
2. Configure `AIONARCH_ASSISTANT_API_BASE` in production and preview.
3. Confirm `NEXORA_STORE_API_BASE` points to the intended Store API.
4. Add health and end-to-end tests from the frontend through planner to Store API.

### Phase C — Harden Smart Actions
1. Block execution for date filters until server-side date filtering exists.
2. Fix ambiguous customer identity handling.
3. Unify order status vocabulary and transition rules.
4. Display changed, matched, skipped, and failure counts to the user.
5. Add tests for the V3 `/merchant/assistant/status-update` route; current Store API route tests do not include a named test for this path.
6. Retire duplicate client-side assistant status mutation only after checking callers.

### Phase D — Complete WhatsApp Intelligence
1. Add the frontend review UI.
2. Connect to the active extraction Worker.
3. Show all extracted fields with evidence and unresolved reasons.
4. Enforce catalog selection and explicit shipping/discount review.
5. Submit confirmed orders to Store API with requestId.
6. Verify order + audit and test duplicate retry behavior.

### Phase E — Business context and privacy
1. Strip customer phone/address and unnecessary nested customer objects before AI inference.
2. Align context record limits and model prompt.
3. Remove unused context-building code.
4. Add tests proving sensitive fields are not included in model payloads.

### Phase F — CI and release
1. Retrieve exact logs for failing frontend and Store API workflows.
2. Fix the actual failures.
3. Ensure Assistant V2 tests run on the active feature branch or required pull requests.
4. Require all relevant CI suites to pass.
5. Deploy from the original source repositories only.
6. Verify Worker health, Pages runtime configuration, and a controlled end-to-end status update and WhatsApp review flow.

## 6. Test/CI evidence at review time

| Repository / workflow | Observed result | Evidence |
|---|---|---|
| AI Engine — Assistant V3 planner tests | PASS | run `50294495586`, head `94117af0` |
| AI Engine — WhatsApp Intelligence V2 tests | PASS | run `50294495305`, head `94117af0` |
| Frontend — Validate NEXORA frontend | FAIL | run `50297022773`, head `a6a7f984` |
| Store API — Store API Worker Validation | FAIL | run `50247237326`, head `d2d5e855` |
| Store API — production deploy | Recent FAIL runs observed | latest observed deploy failure run `50247097356`, head `c58bb389` |

Failure causes are **not yet confirmed** because the associated job logs were unavailable to this review connection. Do not treat the red status as proof of a specific source-code defect.

## 7. Review boundaries / not yet verified

- This is a code and integration review, not a live production transaction test.
- Cloudflare runtime bindings, secret presence, deployed Worker versions, and Pages runtime variables were not read from the Cloudflare dashboard in this review.
- The exact causes of failing GitHub Actions runs remain unknown until their logs are inspected.
- The entire 111-file inventory was enumerated; deep line-by-line review focused on the critical frontend, WhatsApp, Smart Actions, Store API, configuration, test, and deployment paths. Unrelated storefront, invoice-print, catalog, owner-dashboard, and support modules still need their own full feature-specific pass before calling the entire application exhaustively audited.

## 8. Change policy

No source code was modified by this audit. The items above are findings and a proposed remediation backlog, not completed fixes. Apply changes on the original source branches in small, tested commits; do not edit the review snapshot as if it were the production source.


---

## 9. Supplemental findings — owner, Firestore, invoices, storefront and media

### P2 — Firestore rules do not constrain critical order/product field changes

**Evidence:** `frontend/firestore.rules` allows an active merchant to update any field on an order, product, or expense as long as the existing and resulting `userId` remain the authenticated UID. Invoice updates have more restrictive field handling.

**Impact:** Tenant ownership is enforced, but malformed or compromised clients can write unexpected fields, arbitrary order status values, or invalid stock/price shapes into their own records. This is a data-integrity concern, not evidence of cross-merchant access.

**Required change:** Add field allowlists, types, numeric bounds, and canonical status validation; add Firestore Rules emulator tests. Keep stock-changing operations server-transactional.

### P2 — Legacy client-side bulk invoice status updater remains exposed

**Evidence:** `frontend/invoices.js` exposes `updateInvoicesStatusByAssistant` as `window.NEXORA_INVOICES.updateStatusByAssistant`. It writes through client Firestore batches and `assistantActionLogs`, while V3 uses the Store API audited route.

**Impact:** Two available assistant mutation paths have different filters, audit schemas, and verification behavior.

**Required change:** Search all callers; migrate any remaining caller to Store API, then remove the legacy public method and add a test ensuring assistant-originated status changes use the server route.

### P2 — Owner dashboard silently caps accounts at 100

**Evidence:** Store API `listOwnerAccounts` queries `users` with `limit: 100`; the owner UI has no pagination or next-page control.

**Impact:** After 100 accounts, visible records and totals can omit accounts without warning.

**Required change:** Add cursor pagination and a true total count; test with more than 100 accounts.

### P2 — Image Worker is outside the 111-file audit snapshot

**Evidence:** Product image uploads use the separate `nexora-image-service` Worker, with an 8 MB client-side limit and Firebase token. Its server implementation is not present in this review snapshot. The frontend limit is not a security boundary.

**Impact:** Server-side token validation, active-account checks, product ownership, file size/type enforcement, safe image decoding, quotas, and delete ownership remain unverified.

**Required change:** Add the image Worker source to the audit scope; verify all the controls above and test unauthorized upload/delete and oversized/non-image payloads.

### P3 — Store API CORS is globally permissive

**Evidence:** Store API `corsHeaders` sets `Access-Control-Allow-Origin: *` for Worker responses, including authenticated endpoints.

**Impact:** This is not proof of authentication bypass because protected routes still require a Firebase bearer token, but the browser origin policy is broader than necessary.

**Required change:** Use an explicit allowlist for authenticated merchant/owner routes, while retaining intentionally public storefront endpoints; test preflight and allowed/disallowed origins. CORS is not an authorization control.

### Positive storefront finding

The reviewed customer cart sends product IDs, quantities, color, and size, not client-calculated prices as authoritative values. Store API source validates product availability/ownership, variants, shipping configuration, and performs inventory/order writes transactionally. Preserve this server-side validation and add concurrent-stock, duplicate-submit, invalid-variant, inactive-product, shipping-change, and rollback tests.

## 10. Updated review boundary

The 111-file snapshot does not include the separate `nexora-image-service` source. No live Firebase Rules Emulator run, live Cloudflare runtime inspection, or end-to-end production transaction was performed. Current status is **source-reviewed with outstanding integration/security verification**, not fully security-audited or production-certified.


---

## 11. Supplemental test-coverage review — 2026-12-18

### Confirmed gap — Frontend CI tests are mostly source-wiring assertions, not browser-level workflow tests

**Evidence**
- The frontend validation workflow runs `node --check` against JavaScript files and then `node --test tests/*.test.mjs`.
- The reviewed Assistant V3 UI test checks markup/script presence, safe `textContent` use, authenticated Store API call strings, verification flags, and theme tokens.
- The navigation test checks local script existence, anchor targets, and selected page wiring.

**Impact**
These tests are useful guards against accidental wiring regressions, but they do not prove that login, order creation, invoice updates, WhatsApp review, printing/export, or mobile interactions work in a real browser.

**Required change**
Add browser-level tests for the critical user journeys, including merchant login/approval, customer checkout, stock decrement and rollback, invoice generation/printing, assistant status updates, WhatsApp review/approval, and owner account management. Keep source-level tests as fast checks, not as substitutes for end-to-end tests.

### Confirmed gap — Store API automated test inventory is narrow relative to the Worker surface

**Evidence**
- The Store API validation workflow runs `node --check worker.js` and `node --test tests/*.test.mjs`.
- The current `tests/` directory inventory contains two test files: `assistant-v2.routes.test.mjs` and `egypt-locations-api.test.mjs`.
- The assistant route suite exercises selected auth/review/idempotency/tenant-scope and source assertions, but does not provide broad route coverage for the full storefront, invoice, owner, stock, and upload flows.
- The previously identified V3 `/merchant/assistant/status-update` route still lacks a dedicated named route test in the reviewed suite.

**Impact**
A passing test run would not establish that the full Store API surface is regression-safe. Untested routes and transaction edge cases can break without CI detecting them.

**Required change**
Build a route coverage matrix from every route branch in `worker.js`; add isolated tests for each protected/public route, invalid payloads, inactive accounts, cross-tenant IDs, idempotent retries, concurrent stock updates, transaction rollback, and audit/read-back failures. Add an explicit V3 status-update route test.

### CI failure investigation — exact cause remains unresolved

**Evidence**
- The frontend workflow definition runs JavaScript syntax checks followed by the project test files.
- The Store API workflow definition runs Worker syntax validation followed by its Node test files.
- GitHub job metadata was retrievable, but downloading the associated job logs returned GitHub's `BlobNotFound` response. The failed step and exact error therefore remain unknown.
- A later frontend failure was also observed on a temporary `review-export-temp-20261218` branch; it must not be treated as proof that the reviewed Assistant V3 feature branch itself has the same failure.

**Required change**
Open the individual failed workflow runs in GitHub Actions and inspect the job's step output, or trigger a fresh validation run on the intended source branch and capture the logs while available. Do not guess the failure cause from the red status alone.

### Review boundary update

This pass inspected the workflow definitions and current test files, but did not execute the tests locally or in CI, did not change application source code, and did not run browser automation. The additional findings above are test-coverage gaps, not claims that the untested flows are currently broken.


---

## 12. Supplemental source security and operational review — 2026-12-18

### Critical — Firestore order and product writes are insufficiently constrained at the rules layer

**Evidence**
- `firestore.rules` allows an active merchant to create an order when `userId` matches their UID, but does not validate allowed fields, types, quantities, prices, status transitions, or stock invariants.
- Order updates only require the existing and resulting `userId` to match the caller. This permits the client to alter other order fields without a field allowlist.
- Product create/update similarly checks tenant UID but does not constrain mutable fields, types, stock bounds, or price values.
- Expense create/update is also tenant-scoped but has no field/type allowlist.
- Invoice update contains an OR condition: when `orderId` remains equal to its existing value, the rule permits the update without applying the status-only affected-key restriction. Therefore the intended status-only restriction is bypassed for ordinary same-order invoice updates.

**Impact**
Tenant ownership is checked, but the rules do not enforce important business invariants. A compromised merchant session or unintended client code could write inconsistent order, product, expense, or invoice data directly, bypassing server-side validation used by selected routes.

**Required change**
Define collection-specific allowed fields, required fields, types, numeric bounds, immutable ownership/relationship fields, and valid status transitions. For invoices, replace the OR condition with an unconditional affected-key allowlist and explicit immutable orderId check. Move sensitive inventory and financial mutations to trusted server routes where feasible. Add Firestore Rules Emulator tests for both allowed and denied writes before deployment.

### Confirmed — Owner account listing is hard-limited to 100 records

**Evidence**
- Store API `listOwnerAccounts` issues a Firestore query with `limit: 100` and returns that result directly.
- The owner frontend renders the returned array and has no cursor/page token flow in the reviewed implementation.

**Impact**
Accounts beyond the first 100 cannot be browsed or managed from the owner screen.

**Required change**
Implement cursor-based pagination with a stable order, explicit next-page state, and tests above 100 accounts. Do not simply increase the fixed limit.

### Confirmed — Store API CORS allows every origin

**Evidence**
- Store API response headers set `Access-Control-Allow-Origin: *` for all routes.
- The AI Engine and standalone Assistant V3 planner also use wildcard CORS.

**Impact**
Wildcard CORS does not bypass bearer-token authentication by itself, but unnecessarily permits arbitrary websites to make browser requests to these APIs. It increases exposure to browser-based abuse and makes the intended frontend boundary unclear.

**Required change**
Use an explicit allowlist for known production/preview origins where browser access is required. Keep non-browser service-to-service routes separate where possible. Test OPTIONS and error responses as well as normal responses.

### Confirmed — Legacy invoice status writer remains active in the frontend

**Evidence**
- `invoices.js` still defines and exports `updateInvoicesStatusByAssistant`.
- That function reads merchant invoices directly from Firestore, updates statuses through client-side batches, and writes `assistantActionLogs`.
- The V3 assistant uses the Store API status-update route instead, so there are two distinct write/audit paths.

**Impact**
The application has more than one implementation of assistant-driven invoice status changes, with different audit schemas and authorization/verification behavior. This can cause inconsistent history and makes it harder to prove which path changed a record.

**Required change**
Search all callers and remove or disable the legacy assistant export after confirming no production feature depends on it. Keep ordinary manual invoice status changes only if they are intentionally supported and audited under a documented policy.

### Confirmed — Authentication registration can leave an orphan Firebase Auth account

**Evidence**
- Registration creates the Firebase Authentication user first, then writes the pending Firestore `users/{uid}` document.
- On a Firestore write failure, the catch path attempts to sign out; it does not delete the just-created Authentication account.
- The login gate blocks accounts with no corresponding Firestore user document.

**Impact**
A failed profile write can leave an Auth account that cannot complete the normal login flow, while the user may be unable to register again with the same email.

**Required change**
Add a recoverable registration state: retry/create the pending profile on next authenticated sign-in, or use a trusted server-side registration workflow with safe cleanup. Do not silently delete accounts without verifying ownership and handling partial failures.

### Confirmed — Local-only invoice storage can diverge from cloud state

**Evidence**
- `invoices.js` maintains a UID-scoped localStorage invoice copy and separately syncs to Firestore.
- The sync function returns structured failure reasons, but the UI and workflows must be checked to ensure unsynced invoices are clearly identified and never treated as backed up.
- Deletion of an invoice also mutates the linked order with an invoiceDeleted marker, so recovery and reconciliation need to cover both documents.

**Impact**
A device-local invoice may appear available on one device but not another. Users may mistake a local copy for a cloud-backed record, and recovery after device/browser data loss is not guaranteed.

**Required change**
Show explicit sync state per invoice, provide retry/reconciliation, and test local-only, cloud-only, duplicate, partial-sync, and delete/restore scenarios. Never label localStorage as a backup.

### Confirmed — Registration password minimum is six characters

**Evidence**
- Frontend registration accepts passwords at six characters or more.
- Firebase Authentication may enforce its own project policy, but no stronger application-level password policy is present in the reviewed client code.

**Impact**
The frontend accepts weak passwords that may be rejected only if a stronger Firebase project policy is configured; if not, weak credentials are allowed.

**Required change**
Review Firebase Authentication password policy and enable an appropriate minimum/strength policy there. Keep client validation aligned, but treat server/provider enforcement as authoritative.

### Review boundary update

These findings come from source inspection of the current original branches. No Firestore Rules Emulator suite, live registration failure simulation, browser end-to-end suite, or production CORS test was run in this pass. Findings are source-level risks and should be validated in a safe preview/test project before production rule changes.


---

## 13. CI retry result — 2026-12-18

Retried the failed validation jobs without changing source code:
- Frontend validation retry: failed again on the reviewed frontend feature branch.
- Store API validation retry: failed again on the current `main` branch.
- The GitHub connector returned job metadata but its job-log download endpoint returned `BlobNotFound` for both retries. The failing step and error text remain unavailable through this connection.

This confirms the failures are reproducible on retry, but does not identify their cause. Do not deploy either branch as "CI green" until the actual GitHub Actions step output is inspected and the failing checks pass.


---

## 14. Read-only production reachability check — 2026-12-18

A read-only fetch was performed against the public Pages URL and known Worker roots. No login, data mutation, upload, or production write was attempted.

### Results
- Public Pages URL `https://nexora-7pe.pages.dev/` responded and exposed the AIONARCH-branded page content. The extracted unauthenticated page showed zero order/customer counts; this is not evidence of a data-loss issue because no merchant session was used.
- Known Store API root `https://nexora-store-api.am9227862.workers.dev/` responded with service `NEXORA STORE API`, version `2.5.4`, status `online`.
- AI Engine root returned HTTP 405 to a GET request. This confirms the host responded but does not establish a health failure; its root may require POST or a specific route.
- Image service root returned HTTP 405 to a GET request. This confirms the host responded but does not test upload behavior.
- A guessed Assistant V3 `/health` hostname returned 404. This hostname was not verified from Cloudflare, so the result is not treated as proof that the Worker is absent or broken. The actual deployed URL still needs to be read from Cloudflare Worker details or deployment output.

### Required live checks still outstanding
- Authenticate with a dedicated test merchant and verify active/pending/suspended account flows.
- Run owner account approval and suspension against a test account.
- Test customer storefront checkout, stock decrement, duplicate-submit handling, and rollback using disposable test products.
- Test invoice create/update/print/export and cloud-sync recovery.
- Test WhatsApp extraction and review flow end-to-end without approving real customer orders.
- Test CORS preflight from the actual production and preview origins.
- Test image upload with valid/invalid size and MIME types, and inspect the image service's own code and bindings.
- Run Firestore Rules Emulator tests and a backup/restore drill in a non-production project.

### Review boundary
The public reachability check is not an end-to-end production certification. No private dashboard was accessed, no test account was used, and no write operation was performed.


---

## 15. First remediation changes prepared — 2026-12-18

The user requested that remediation begin. Three isolated draft pull requests were created against the original source repositories. No source change was made to the review snapshot, and no PR was merged or deployed.

### Frontend Assistant V3 — PR #70
- Branch: `fix/assistant-v3-date-filter-guard-20261218`
- URL: https://github.com/mohandndkd2233-sketch/NEXORA-/pull/70
- Commits: `b91b420afcd8cc4ad6b44f839a909ec15bf07616`, `3e3c077495c9f3de2798cc7c2d66f8af6f4de94c`
- Change: if the planner response contains a date-period filter, the frontend refuses to call the Store API status-update endpoint and explains that the filter is not supported. It also clarifies the assistant greeting to accurately describe its supported status-update behavior.
- Regression test added in `tests/assistant-v3-ui.test.mjs`.
- Reason: prevents a today/yesterday constraint from being silently discarded by the current API request contract.

### Store API — PR #13
- Branch: `fix/smart-actions-customer-identity-guard-20261218`
- URL: https://github.com/mohandndkd2233-sketch/nexora-store-api/pull/13
- Commits: `d4a63f6eb6bb2df99b841a4357d4e57eb4e15cb2`, `e7e882b0c61104af58c72b753f4bee0584dbcf03`
- Change: multi-record customer-name matches now require every matched record to contain a stable customer identity, and all identities must resolve to the same customer. Missing identities no longer get filtered out before the ambiguity check.
- Regression assertion added in `tests/assistant-v2.routes.test.mjs`.

### Firestore Rules — PR #71
- Branch: `fix/firestore-invoice-update-allowlist-20261218`
- URL: https://github.com/mohandndkd2233-sketch/NEXORA-/pull/71
- Commits: `4e415ea1f7902c5ef6294e32e8174205cd071bc5`, `0c7a88f8b07be8cafcbf8e83e92c4dfc3a5666ca`
- Change: invoice updates now require `orderId` to remain unchanged and restrict changed fields to `status` and `updatedAt`. The permissive OR branch was removed.
- Compatibility inspection: reviewed invoice client updates change only status and updatedAt; invoice creation remains on the existing create rule.
- Static regression test added at `tests/firestore-rules.test.mjs`.
- Safety boundary: the rule has not been published. Firestore Rules Emulator tests and preview-project compatibility tests remain required before production publication.

### CI status after PR creation
- Frontend PR #70: the validation workflow failed before executing any step; GitHub job metadata reports an empty steps list and the log download is unavailable.
- Store API PR #13: all observed validation workflows failed before executing any step; job metadata reports an empty steps list and the log download is unavailable.
- Frontend PR #71: initial validation attempts are queued; a later run must be checked.
- These results do not establish a code-test failure. They establish that CI has not provided a usable validation result. Do not merge or deploy based on these CI runs.

### Current status
Changes are committed to isolated branches and draft PRs only. Production Frontend, Store API, AI Engine, and Firestore Rules remain unchanged.


### CI follow-up correction — all three remediation PRs

After the first report update, the Firestore Rules PR #71 also completed with failed workflow attempts. The latest available job metadata for:
- Frontend PR #70,
- Store API PR #13,
- Firestore Rules PR #71,

shows failed jobs with an empty `steps` array. The job log endpoint still returns `BlobNotFound`. This means the runner did not expose any executed step results; it is not evidence that the new code or tests themselves failed. The exact runner/setup cause remains unknown.

The PRs remain draft and unmerged. No production code or Firestore Rules have been deployed. Resume validation when GitHub Actions provides job steps/logs or when an authorized local Node/Firestore Emulator test environment is available.


---

## 16. Main-project integration attempt — 2026-12-18

### Assistant V3 integration PR #72
- URL: https://github.com/mohandndkd2233-sketch/NEXORA-/pull/72
- Base: `main`; head: `feat/aionarch-assistant-v3-ui-20261218`.
- GitHub reports the branch is mergeable after its mergeability calculation, with the feature branch 8 commits ahead and 2 commits behind main at PR creation.
- PR #72 is draft and unmerged.
- The feature branch now contains the date-filter execution guard, a matching regression test, corrected static assistant intro copy, and clearer failure guidance. Latest feature branch commit: `84976c1b74497746dfea993b036fb084f454f903`.
- PR #70 was closed as superseded because its date-filter guard and regression test were applied directly to the feature branch and are now part of PR #72.

### Repeated CI retry results
- A retry was requested for the failed frontend and Store API jobs.
- The rerun attempts again failed with no executed steps exposed; GitHub job metadata returned an empty/null steps list and the job-log download returned `BlobNotFound`.
- PR #72 also triggered frontend validation, which failed before any step became available.
- This is not evidence that source tests failed; it means there is still no usable CI validation result.

### Why merge was not forced
- Store API PR #13 changes `worker.js`, and the repository has a production deployment workflow triggered by pushes to `main` when `worker.js` changes. Merging it would trigger a production Worker deployment. It remains draft/unmerged because the required validation could not be obtained.
- Firestore Rules PR #71 remains draft/unmerged. Its static assertion is not a substitute for Firestore Rules Emulator tests; publishing/merging it without emulator coverage could deny legitimate invoice operations.
- Assistant V3 PR #72 remains draft/unmerged until its frontend validation is usable and the main-branch integration is reviewed.
- No production deployment or Firestore Rules publication was initiated.

### Current integration state
- Assistant V3 changes and the date-filter safety guard are consolidated on the feature branch and proposed for main in PR #72.
- Store API customer-identity hardening is proposed separately in PR #13.
- Invoice Firestore rule hardening is proposed separately in PR #71.
- The main project has not yet received these changes. The remaining blocker is actionable validation, not a lack of a prepared branch/PR.
