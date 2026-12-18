# AIONARCH Review Snapshot

This repository is a review snapshot, not a replacement for the production repositories.

## Source revisions

- Frontend: `mohandndkd2233-sketch/NEXORA-`, branch `feat/aionarch-assistant-v3-ui-20261218`, commit `a6a7f9845d03dd3aab14cdd7ca21252e529198f4`.
- AI Engine: `mohandndkd2233-sketch/nexora-ai`, branch `feat/aionarch-assistant-v3-foundation-20261218`, commit `73aa9a2767196668174885c21a5f4e07fb124af4`.
- Store API: `mohandndkd2233-sketch/nexora-store-api`, branch `main`, tree `d2d5e8554ac218a115f5d37efa73bfc6a00e2377`.

## Snapshot contents

- `frontend/`: assistant V3 UI implementation, styles, UI test, and handoff notes.
- `ai-engine/`: assistant V3 planner, registry, conversation engine, worker entry, lexicon, planner test, project map, and handoff notes.
- `store-api/`: assistant integration contract and route tests.

## Important limitations

- This is a curated partial snapshot. It does NOT yet contain every source file from all three repositories.
- The frontend Firebase browser config and Store API worker were not copied because they contain embedded Firebase Web API key values that require explicit redaction/review before public sharing.
- No Cloudflare secrets, service-account keys, access tokens, or private keys were intentionally copied.
- The frontend assistant currently expects `window.AIONARCH_ASSISTANT_API_BASE`; confirm its deployment/configuration before expecting the UI to reach the AI Engine.
- The AI Engine V3 worker is planning-only; its handoff describes `writesEnabled: false`. Do not assume it performs Firestore mutations.
- The Store API production worker is not included in this snapshot, so integration claims must be checked against its source repository.

## Sharing

Keep this repository private until the remaining files are reviewed for credentials and the snapshot is completed. Do not treat this snapshot as a deployable application.
