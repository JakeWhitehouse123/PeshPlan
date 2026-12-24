# Local preview and sync conflict recovery

## Local preview

`npm run dev` binds a static server to `127.0.0.1` and supplies in-memory versions of the app's existing Auth, state and Edge Function routes. Use `demo@example.test` and `local-demo`. The frontend selects that same-origin fixture endpoint on loopback, and the server's Content Security Policy limits network requests to its origin. Use a separate test browser profile. The server has no access to production data, and its data resets on restart. The fixture responses support browser workflow tests. The separate Supabase test suite checks the actual database contract.

Run `npm test` for syntax, asset references and deterministic cases. Install Chromium using `npx playwright install chromium`, then run `npm run test:browser` for desktop and phone-sized browser checks. Continue Windows and Android installed-app smoke checks before a release.

For deliberate production inspections, configure Supabase MCP separately with `project_ref` scoped to the project and `read_only=true`. Restrict features to database and docs where those suffice. The fixture server and CI do not use that connection. [Supabase MCP configuration](https://supabase.com/docs/guides/ai-tools/mcp#configuration-options)

## Conflict recovery

The app keeps the same revisioned JSON state and wire format. It extracts the three-way merge to `life-sync.js`, where collection records are indexed by ID. Conflict resolution recomputes the merge using the common base, the latest device snapshot and the cloud snapshot shown when the conflict was detected. The user's preference applies at the overlapping leaf or deleted record. The subsequent upload still checks the current revision and can detect later remote edits. A local export remains part of the recovery flow.

The shell caches `life-sync.js` with the other versioned assets. When reverting or replacing a released version, verify the cache name, script URLs and installed app upgrade together.

## Measured baseline

On the development Windows machine, seven synthetic merge runs gave a median of 12.3 ms before and 0.6 ms after indexing at 250 records. At 2,500 records the median went from 1,156.8 ms to 6.2 ms. The fixture loaded in 36–42 ms in Chromium with desktop and Pixel 7 emulation. Observed Finance render calls took 5–14 ms, and serializing snapshots with 25 or 1,000 synthetic transactions took at most 0.4 ms in this run. Those samples cover local rendering and computation. They leave network latency and installed Android performance to the device smoke check.
