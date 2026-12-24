# PeshPlan development

## Quick start
1. Clone the repository: `git clone https://github.com/JakeWhitehouse123/PeshPlan.git`
2. Open the cloned folder in your editor or Codex desktop app and sync the default branch.
3. Read [AGENTS.md](AGENTS.md), then inspect the relevant features.
4. Start a new branch for a single feature or fix: `git switch -c feature/short-description`.
5. The existing app is static HTML, CSS and JavaScript; it has no checked-in package manifest or build pipeline. To serve it locally, run `python -m http.server 8000` from the repo root, then open `http://localhost:8000`.

**Important:** The current frontend is configured for cloud synchronization. Serving it locally does not create a separate Supabase backend. Keep production credentials out of the development environment; use synthetic state, a disconnected preview or a separately configured test backend. Do not sign into the production account for development tests.

## Branch and release strategy
- `main`: production release source for GitHub Pages. Treat it as stable.
- `feature/*`, `fix/*`, `chore/*`: short-lived branches for reviewed changes.
- Open a pull request per coherent task; include the problem, behaviour, test evidence, data/schema implications and rollback notes where applicable.
- Review before merging to main; verify the live release and installed-web-app cache updates afterwards. Do not merge as a side effect of preparing a feature.
- Use GitHub Issues for the agreed backlog and track acceptance criteria alongside implementation. Keep private requirements and real records outside the public repository.

## Validation checklist
- Run JavaScript syntax checks (e.g. `node --check life-finance.js`, `node --check life-nutrition.js`, `node --check life-assistant.js`, `node --check sw.js`).
- Check embedded scripts in `index.html` with an appropriate parser or browser.
- Smoke-test the relevant desktop and mobile layout, validation and error states using safe test data.
- Verify changed finance/nutrition calculations against known synthetic examples; preserve units, rounding and date handling.
- Check sync and storage compatibility, assistant action validation/approval, and offline/service-worker update behaviour where affected.
- Record precisely what ran and what remains untested.

## Proposed technical backlog (not implemented)
| Priority | Work item | Acceptance criteria |
| --- | --- | --- |
| High | Baseline automated checks | Pull requests run frontend syntax checks and repeatable smoke tests without production credentials. |
| High | Isolate test environment | Agents can use synthetic data and a safe test backend without touching production. |
| High | Database change and backup process | Version-controlled migrations, restore plan, and reviewed production deployment; no personal data in Git. |
| Medium | Finance regression tests | Income, spending, savings allocations, account transfers and forecasts tested using synthetic fixtures. |
| Medium | Sync and PWA regression tests | Existing state compatibility, conflict handling, mobile install and cache upgrades tested. |
| Medium | Incremental frontend modularization | Extract focused modules from the main HTML only when tests cover existing behaviour. |
| Medium | Assistant safety and auditability | Verify proposed operations, validation and user approval before state changes. |

Review and prioritize these proposals before implementation. No new services, paid plans, or framework migrations are assumed.
