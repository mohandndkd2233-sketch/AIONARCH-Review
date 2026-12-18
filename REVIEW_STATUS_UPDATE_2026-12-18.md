# AIONARCH Review Snapshot — Update 2026-12-18

This addendum supersedes the earlier contents/limitations counts in the initial snapshot note. The repository remains a review-only snapshot and is not deployable.

## Current contents
- Total tracked files: 110
- Frontend: source pages, styles, JavaScript modules, owner dashboard files, invoice/catalog/customer modules, tests, CI workflows, and assistant V3 UI.
- AI Engine: main worker source, Assistant V2 WhatsApp and Smart Actions modules, sanitized Assistant V2 worker, Assistant V3 planner/registry/conversation engine/worker/lexicons, storefront files, tests, plans, handoff notes, and CI workflows.
- Store API: integration contract, route/location tests, CI workflows, Wrangler configuration, and a sanitized copy of the main worker.

## Source revisions
- Frontend: `mohandndkd2233-sketch/NEXORA-`, branch `feat/aionarch-assistant-v3-ui-20261218`, commit `a6a7f9845d03dd3aab14cdd7ca21252e529198f4`.
- AI Engine: `mohandndkd2233-sketch/nexora-ai`, branch `feat/aionarch-assistant-v3-foundation-20261218`, commit `73aa9a2767196668174885c21a5f4e07fb124af4`.
- Store API: `mohandndkd2233-sketch/nexora-store-api`, branch `main`, source tree `d2d5e8554ac218a115f5d37efa73bfc6a00e2377`.

## Files intentionally not copied verbatim
- `frontend/firebase-config.js`: replaced with `frontend/firebase-config.example.js` using a placeholder.
- `frontend/owner/app.js` and `frontend/invoices.html`: provided as `*.sanitized.*` copies with Firebase Web API key values replaced by placeholders.
- `store-api/worker.js`: provided as `store-api/worker.sanitized.js` with the embedded Firebase Web API key replaced by a placeholder.
- `ai-engine/assistant-v2/worker.js`: provided as `ai-engine/assistant-v2/worker.sanitized.js` with its embedded Firebase Web API key replaced by a placeholder.
- These sanitized copies are for code review, not direct deployment until the configuration is supplied safely.
- No production credentials or service-account private-key values are intentionally included. Firebase Web API keys are client configuration values, but have been redacted in this review copy as a precaution.

## Remaining source omissions
- The frontend's original `firebase-config.js`, `owner/app.js`, and `invoices.html` are omitted only in favor of sanitized equivalents.
- AI Engine's original `assistant-v2/worker.js` is omitted only in favor of a sanitized equivalent.
- Store API's original `worker.js` is omitted only in favor of a sanitized equivalent.
- Binary files and any paths not present in the three pinned source trees are outside this snapshot.

## Review caveats
- This repository is a consolidated review snapshot; directory layouts are grouped by subsystem and do not preserve the original deploy roots.
- Do not deploy this repository as-is. In particular, the sanitized files contain placeholders.
- The AI Engine V3 implementation is planning-only (`writesEnabled: false`) according to its handoff; do not assume it performs Firestore writes.
- The frontend assistant expects `window.AIONARCH_ASSISTANT_API_BASE`; confirm runtime configuration and API routing.
- The Store API assistant integration and end-to-end order/status mutation behavior still require explicit test verification.
- Existing CI workflow definitions were copied, but this snapshot's workflows have not all been run or proven green.
- Keep this repository private until a final review of every tracked file and approval to make it public.
