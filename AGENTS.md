# PeshPlan agent instructions

## Project
PeshPlan is an existing personal planning PWA. Preserve its current features and data compatibility. Its public source repository is not a place to store personal records, secrets, credentials, screenshots of private data, or production database exports.

## Architecture
- `index.html` is the current main app: UI, styling, core daybook logic, local storage, authentication and cloud synchronization.
- `life-finance.js` contains finance and shared life-planning helpers.
- `life-nutrition.js` contains food, recipes and meal planning logic.
- `life-assistant.js` contains assistant action handling, validation and state manipulation.
- `manifest.json` and `sw.js` control the installed web app and offline caching.
- `daybook-v4.html` and `legacy-v19.html` are historical versions; do not change them without a specific requirement.
- The current app syncs to Supabase. Daybook and life-planning data share a revisioned state payload. The hosted backend includes database migrations and the `peshplan-assistant` and `peshplan-receipt` Edge Functions. Review that contract before changing sync, schema or assistant protocol.

## Development workflow
1. Inspect the current branch, relevant code and existing requirements before starting. Prefer a focused issue and a short-lived feature or fix branch.
2. Make the smallest coherent change; avoid unrelated redesigns, mass rewrites, or new dependencies without justification.
3. Use synthetic, non-sensitive fixtures for development. Do not sign in to or mutate the production backend for routine development or tests. A local frontend alone does not isolate the backend.
4. Preserve schema compatibility, identity and relationships between records, undo/approval behaviour, and sync conflict handling. For database changes, describe any migration, compatibility impact, rollback and backup strategy. Obtain explicit approval before production data or schema changes.
5. Verify changes with applicable tests and a browser check. If no automated test covers a path, record the manual test procedure and its result. Never claim a test passed without running it.
6. When changing client assets, check the versioned script URLs in `index.html` and the service-worker cache name and shell entries in `sw.js` together. Verify an update does not strand an existing installed app on stale assets.
7. Keep production stable: changes to main go through pull requests. Report changed behaviour, tests and limitations before review. Merging to the Pages publishing branch can deploy immediately, so obtain the owner’s production deployment approval before merging.

## Security and quality
- Never put service-role keys, access tokens, passwords, personal data or private backups into Git, logs, screenshots, prompts intended for publication, or client-side assets.
- Use the least access required for external services. Prefer a scoped read-only connection for production inspection, synthetic data for tests, and approved migrations for production updates.
- Do not weaken authentication, authorization, data validation, or assistant mutation approvals for convenience.
- Consult current authoritative docs when relying on external services or APIs. Flag ambiguity and consequential changes instead of guessing.
- Preserve the working UI on mobile and desktop, accessibility, and UK-friendly dates/currency formatting where applicable.

See [DEVELOPMENT.md](DEVELOPMENT.md) for onboarding, review checklist and proposed work.
