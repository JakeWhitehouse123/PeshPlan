# PeshPlan development

## Windows quickstart

1. Clone [PeshPlan](https://github.com/JakeWhitehouse123/PeshPlan) and start a short-lived feature, fix or chore branch from current `main`.
2. Read [AGENTS.md](AGENTS.md). Use Node.js 22 or newer and a separate browser profile for testing.
3. On a branch with the synthetic preview, run `npm ci`, then `npm run dev`. Open [the loopback preview](http://127.0.0.1:8000/) and sign in as `demo@example.test` using `local-demo`. The fixture server serves only local test routes and resets its test data on restart.
4. If the branch predates the fixture server, use the branch or PR linked from [the development isolation issue](https://github.com/JakeWhitehouse123/PeshPlan/issues/2). A generic local file server does not isolate older versions of the application from production.

Use only synthetic records in development and CI. Keep production sign-in, secrets, backups and personal records outside development tools. For deliberate production inspection use a separately configured, project-scoped read-only connection.

## Branch and release strategy

- `main` is the production release source for GitHub Pages. Changes reach it through pull requests.
- Open a PR per coherent task. Document behaviour, tests, data compatibility, and rollback where relevant.
- Get the owner's production deployment approval before merging to the Pages publishing branch. A merge can publish automatically. After an approved release, check live availability and the installed app's cache upgrade.
- Use [GitHub Issues](https://github.com/JakeWhitehouse123/PeshPlan/issues) as the technical backlog. Put material architecture decisions in versioned documentation.

## Validation

- Run `npm test` for syntax, manifest and cache checks, merge behaviour and deterministic calculations.
- Install the Playwright Chromium runtime with `npx playwright install chromium` then run `npm run test:browser` on branches with the fixture server and automated checks.
- Check desktop and mobile navigation, validation and error states. Use synthetic data to verify linked records, assistant approval, revision conflicts and old payload compatibility.
- Verify offline reload and service worker upgrades when shipping asset changes. Record the Windows and Android installed-app checks separately from browser viewport tests.
- Keep the hosted Supabase schema and Edge Functions reproducible from reviewed files. Before approving a production database change, verify its backup, compatibility and rollback plan.

## First work in order

1. [Isolate development and CI](https://github.com/JakeWhitehouse123/PeshPlan/issues/2).
2. [Version the Supabase baseline](https://github.com/JakeWhitehouse123/PeshPlan/issues/3) and [verify recovery](https://github.com/JakeWhitehouse123/PeshPlan/issues/4).
3. [Preserve independent sync edits](https://github.com/JakeWhitehouse123/PeshPlan/issues/7).
4. Continue through [the prioritized issue list](https://github.com/JakeWhitehouse123/PeshPlan/issues).
