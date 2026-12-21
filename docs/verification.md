# Local verification

## ChatGPT download in 1.0.2

The private plugin generated `cedar-ready.zip` in a new ChatGPT conversation using Turborepo, Supabase, local shadcn UI and Docker. The downloaded ZIP contained 106 files. Their contents and permissions matched the packaged exporter. This download's SHA-256 was `7551a5e4c2a6d3f5eb1ea8e34dc7979be16d43db87207228260ac65e5babc2d2`.

The original 1.0.0 export omitted the lockfile required for a frozen Docker build. Supplying only a lockfile exposed a second problem with the minimum release age of the Supabase dependencies. The exporter now includes a checked lockfile and the template pins a compatible client without relaxing pnpm policy. ESLint in the shared UI package now resolves routes from `apps/web`. A deliberately invalid internal link triggered the Next.js rule during a separate stdin check.

- A fresh Docker build from the ZIP served the app on loopback port 8080 as the unprivileged `node` user. The build context had no local installation or environment file.
- A second extraction passed frozen installation with Node 24.22.3 and pnpm 12.29.0, types, lint, formatting, Jest, production build and all four desktop and phone Playwright tests. The development and production servers returned HTTP 200. Chromium verified the shared button's styling, focus and keyboard activation in mobile light and desktop dark layouts.
- With local Supabase running, migrations passed and running the seed twice produced one example row. The app's database client returned no private rows for an anonymous caller. Under the authenticated database role, only the owner could read the seeded row. The isolated database test passed separately. The sample page itself uses no database query.
- All 18 toolkit tests, the Turborepo/Supabase matrix case, 40 starter comparisons and eight offline frozen lockfile checks passed. Gitleaks found no secrets in the extracted plugin.

See the [example commands](../plugin/README.md#run-the-turborepo-example). The checks used local services and synthetic data. Docker briefly held port 55322 during one earlier run. The same configuration worked once the port was available.

## Original 1.0.0 matrix

Toolkit 1.0.0 was exercised on macOS with local Git repositories, isolated application directories and Docker. The reference projects were audited read-only. No GitHub pull request, tag, registry publication, cloud service or hosted deployment was created.

### Results

| Check | Observed result |
| --- | --- |
| Installer and script suite | 18 tests passed. Cases include isolation from a parent Git repository, read-only audit, conflicts, symlinks, stale previews, repeated updates, preserving custom files, migrations, coverage drops, malformed entries and PR requirements. |
| Fresh app matrix | All eight combinations installed, passed TypeScript, ESLint, Prettier, Jest, production build and Playwright, then returned no changes on a repeat audit. The six database combinations also passed isolated integration tests. |
| Browser checks | Four Chromium checks per combination, 32 total. Keyboard interaction and axe ran on desktop and mobile emulation. These cover the example page. They do not establish full accessibility conformance. |
| Existing apps | Read-only audits detected the pnpm Turbo, standalone Vitest and Bun/Biome examples. A disposable Vitest app kept its page and original passing test. After opting into conversion the same assertion passed with Jest and the retained Vitest runner. |
| Persistent services | PostgreSQL and MongoDB started, migrated, seeded, stopped, restarted and repeated the operations. Supabase CLI 3.7 started the local stack, checked migrations, seeded and stopped. The isolated Supabase database checked anonymous and owner access separately. |
| Developer tools | Codex's local app server listed the enabled setup skill and 15 enabled project skills. All 16 source skill files passed validation. The installer reported no changes on repeat. The graph MCP server returned the generated Button source. A real commit refreshed the graph with a new symbol. RTK preserved a failing Git exit code. |
| Git gates | A valid workspace commit passed. Invalid commit text and a lint error failed separately. The unrelated test file survived. Standalone and workspace coverage summaries reported 100% for the small example modules exercised. A lower synthetic result failed the baseline check. |
| GitHub | actionlint passed for the generated workflows. The test suite rejected missing tests, missing release decisions and a malformed release entry. The local pre-PR chain passed for the standalone example. |
| Evidence | Captured and inspected eight synthetic screenshots across two widths, two themes and two revisions. A local bare Git remote received eight reviewed PNGs on `pr-assets`. Failure diagnostics and HTML reports have separate retention periods of 7 and 14 days. |
| Release scripts | Exercised app notes followed by package versioning and the reverse order. Both kept private app versions separate from package versions. Duplicate app logs were rejected. |
| Hosting | Parsed YAML, TOML and JSON for both layouts across Vercel, Docker, Railway and Cloud Run. Both Docker images served the example on the default port and with `PORT=8080`. Cloud Run deployment defaults to disabled. |

The full matrix ran from a clean export. After the local Supabase configuration and command changes, the six database fixtures received the update and passed another isolated database run. Both deployment fixtures and the six updated database fixtures reported no pending changes. The real Supabase startup test used the standalone fixture.

### Limits and follow-up

- Gitleaks found no secrets in the generated standalone sample or toolkit. A disposable staged environment file was rejected. A dependency audit of the standalone sample reported four moderate transitive advisories in Jest's `glob` and `minimatch` dependency paths. There were no high or critical findings in that run. The scan fails for high or critical results. Review upstream Jest updates before changing major transitive versions.
- A pnpm 12 fixture lacking lifecycle policy stopped on unapproved builds. Its install succeeded after intentionally allowing esbuild and disabling the optional watcher build in the fixture. Existing projects keep their own dependency policies. Review the specific dependencies on your branch before authorizing scripts.
- Codex discovery was checked through its local API. All five client executables were present. Claude, Cursor, Grok and Antigravity discovery paths and configuration were checked structurally. No interactive client session or external model call was used as a test.
- GitHub Actions, hosted provider permissions and real deployments require their respective environments. Only the local Git remote received example evidence. The matrix covers generated pnpm projects. Existing npm, Yarn and Bun projects need their own installation and CI checks.
- The graph's static test map cannot follow all child-process calls made by the fixture tests. Use the actual test results and source review alongside graph analysis.

Run `npm test` to repeat the installer checks. Run `npm run test:matrix` with pnpm, Docker and the matching Playwright Chromium browser available. Use `KEEP_FIXTURES=1` only when you need to inspect a successful matrix run.
