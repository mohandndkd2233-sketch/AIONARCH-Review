# AIONARCH Review — Staging Repository

**Status: NOT READY FOR PUBLIC SHARING.**

This repository currently contains only this staging README. The three source projects have NOT been copied here yet.

## Intended source snapshot
- Frontend: `mohandndkd2233-sketch/NEXORA-`, branch `feat/aionarch-assistant-v3-ui-20261218`
- AI Engine: `mohandndkd2233-sketch/nexora-ai`, branch `feat/aionarch-assistant-v3-foundation-20261218`
- Store API: `mohandndkd2233-sketch/nexora-store-api`, branch `main`

## Why this repository is still private
The automated export attempt failed before producing any archive. No source code was copied. Do not change this repository to Public or send it for code review yet.

## Security
A Firebase client configuration value was found in the frontend source. Although Firebase web config is not equivalent to a server secret, it should be reviewed with Firebase API-key restrictions and Firestore/Storage security rules before any public release. No credentials or deployment secrets are intentionally copied here.

## Known integration notes
- Assistant V3 is plan-only (`writesEnabled: false`).
- Frontend V3 expects `window.AIONARCH_ASSISTANT_API_BASE` to be configured.
- Frontend branch CI validation was failing at the time this staging repository was prepared.
