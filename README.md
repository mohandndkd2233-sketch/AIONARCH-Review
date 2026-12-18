# AIONARCH — Consolidated Review Snapshot

This repository is a review-only source snapshot assembled from three private project repositories.

## Layout
- `frontend/`: AIONARCH web application, branch `feat/aionarch-assistant-v3-ui-20261218`
- `ai-worker/`: AI Engine, branch `feat/aionarch-assistant-v3-foundation-20261218`
- `store-api/`: Store API, branch `main`

## Review notes
- Snapshot only: not merged into source repositories and not deployed.
- Frontend V3 expects `window.AIONARCH_ASSISTANT_API_BASE`; this review copy does not supply deployment secrets.
- Assistant V3 is plan-only (`writesEnabled: false)); it does not execute business changes.
- Frontend branch GitHub Actions validation failure remains unresolved.
- Firebase client config values are redacted in this review copy; this is not a runnable deployment package.
- Git history, deployment secrets, environment files, and repository settings are not copied.
- Please review findings before any production deployment.

## Source refs
- Frontend: `mohandndkd2233-sketch/NEXORA-@` `a6a7f9845d03dd3aab14cdd7ca21252e529198f4`
- AI Worker: `mohandndkd2233-sketch/nexora-ai@` `73aa9a2767196668174885c21a5f4e07fb124af4`
- Store API: `mohandndkd2233-sketch/nexora-store-api@` `d2d5e8554ac218a115f5d37efa73bfc6a00e2377`
