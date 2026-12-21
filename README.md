# Next.js project toolkit

Run `setup-project` in the directory that should own the app. The same command serves an agent or a terminal. A preview leaves the directory untouched. For a new app choose the layout and database, check the proposed root and files, then run the exact command printed at the end. It includes a hash to reject a stale preview.

See the [ChatGPT and Codex plugin guide](plugin/README.md) for downloadable starters, installed skills and plugin updates.

## Quick start

```sh
mkdir example-app
cd example-app
setup-project
```

Use `/setup-project` in Claude Code or `$setup-project` in Codex. Open a new agent session after installation. See [agent integration](docs/agents.md) for Cursor, Grok, Antigravity, MCP and RTK.

To supply choices upfront, use one of these previews from a new directory.

```sh
setup-project --layout next --db none
setup-project --layout turbo --db postgres --deploy docker
setup-project --layout next --db supabase --deploy vercel
setup-project --layout turbo --db mongo --deploy cloud-run
```

Approval runs the selected package manager's install, including repository lifecycle scripts, and builds a local code-review-graph index. Review those scripts before applying to an unfamiliar repository. Use `--no-install` for file generation and Git initialization only. No setup command publishes a package, pushes to a remote, runs a database migration or deploys an app.

After applying a new project, run these from its root.

```sh
setup-project doctor
pnpm exec playwright install chromium
pnpm verify
pnpm dev
```

## Install on another machine

Keep this checkout in a stable location. Use Node 24, Git and pnpm 12.29.0 for the generated defaults. The launcher requires Node 22.23.5 or newer and has no runtime dependencies. Install `rtk`, `code-review-graph` and `gitleaks` on PATH. Docker is needed for database tests and container builds. Use a POSIX shell and a filesystem that supports symlinks.

```sh
node bin/setup-project.mjs install
# Repeat with the --apply --expect arguments printed by the preview.
node bin/setup-project.mjs --help
```

Add `~/.local/bin` to PATH if needed. The installer creates four links and refuses to replace another tool. Running it again verifies those links. To uninstall, inspect the links in [agent integration](docs/agents.md) and unlink only those pointing into this checkout. Removing the launcher leaves installed projects functional.

## Existing repositories and updates

```sh
setup-project audit
setup-project update --diff
setup-project doctor
```

- Run inside the app or a workspace. To choose another existing directory, add `--dir PATH`. A new empty directory under a parent Git repository gets its own Git root. Confirm the displayed target before applying.
- Review the package manager, workspace list, package additions, skipped files, alternative tooling and conflicts. The audit reads local configuration without running project code. `--diff` shows new template contents. Existing manifest values and file contents stay out of terminal output. Use Git to inspect the applied diff.
- Existing app source, equivalent runners, hooks, formatting, CI and local settings take precedence. The toolkit adds missing files and script names. Existing workflow directories are preserved. Add any missing checks from [the reference workflow](templates/common/.github/workflows/ci.yml) to custom CI after review. Inspect skipped commands and package-specific test scripts before relying on the result.
- `setup-project update --migrate vitest-to-jest` previews a separate conversion for a simple standalone Vitest script and standard named test imports. It keeps Vitest available through `test:vitest`. Complex runner, package manager, database and layout changes need their own reviewed migrations.
- Update the local toolkit checkout to a reviewed revision. The global links then use it. Run `setup-project update` in each target to preview repository changes. Commit `.project-toolkit.json` with the project. It records version, selections, checksums of managed files and owned package fields. A local edit is preserved when a newer template differs. Review any `Preserve` or `Local edit` messages. Resolve a conflict by merging the desired changes manually.
- File writes are checked before applying and rolled back on a write failure where safe. A dependency failure leaves the generated files for diagnosis. Review `git status`, correct the prerequisite or registry issue, run the project's install command and `code-review-graph build`, then repeat doctor and audit. To undo, review the diff against the pre-setup revision and revert only the setup changes. Avoid resetting unrelated work.

## What a new project gets

| Area | Standalone | Turbo |
| --- | --- | --- |
| App Router | `src/app` | `apps/web/src/app` |
| Local shadcn components and tokens | `src/components/ui` and `src/app/globals.css` | `packages/ui` with matching app and package aliases |
| TypeScript and lint | Root strict config and ESLint flat config | Local `@repo/typescript-config` and `@repo/eslint-config` |
| Selected database | `src/lib/db` | `packages/db` |
| Browser tests | `tests/e2e` | `packages/e2e` |

Both layouts use pinned Next.js, React and pnpm, Tailwind, Prettier, local Jest and Playwright configuration, GitHub templates, Husky, Changesets and 15 project skills. New packages are private by default. Commit the generated lockfile. Review `.github/CODEOWNERS` and label mappings for the repository's actual teams. The [frontend source inventory](docs/frontend-sources.md) records the project skills considered.

### Daily checks

| Task | Command or action |
| --- | --- |
| Unit tests and coverage | `pnpm test` and `pnpm test:coverage`. CI compares the four Jest totals with `tests/coverage-baseline.json` when present. Review baseline changes explicitly. |
| Keyboard and accessibility | `pnpm test:e2e` and `pnpm test:a11y`. Use `E2E_APP_DIR`, `E2E_PATH` and `E2E_PORT` for custom layouts. Use `E2E_PRODUCTION=1` after a build. |
| Local checks | `pnpm verify` runs types, lint, format checks, tests and build. `pnpm pre-pr` adds available database and browser tests and the security scan. Read warnings about missing tasks. |
| Commits | Stage only the intended files. Use `pnpm commit` for Commitizen. Husky runs lint-staged, graph refresh and Commitlint. |
| Security | `pnpm security:scan` checks sensitive paths, Git-visible working files, history and dependencies. Review moderate findings as well as failures. |
| Pull requests | Use the PR template. Include tests and a release entry for source changes. For a justified exception supply the `tests:not-needed` label with a “No tests” reason or the “No changeset” reason in the PR body. See [the exact checks](templates/common/scripts/ci/changed.mjs). |

### Databases

Choose `none` for an app without a database. Otherwise use `postgres` for Drizzle, `supabase` for local Supabase with row-level policies, or `mongo` for Mongoose. From the repository root run `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed` and `pnpm db:down`. Read the generated `docs/database.md`. Place runtime variables in the app's ignored `.env.local` file, under `apps/web` for Turbo. Never commit connection strings. Use a trusted local machine. Supabase reserves ports 55320–55322. The other local services use Docker-assigned loopback ports.

`pnpm test:db` uses a new isolated container with synthetic data and cleans up its own resources. The Supabase integration test uses the Supabase PostgreSQL image and checks authorized and anonymous reads. Use `db:up` to test the complete local stack. Remote migrations and restoration remain separate, reviewed operations.

### Browser evidence

Serve the PR base and candidate locally with the same synthetic fixtures. From a trusted checkout run the capture command.

```sh
pnpm evidence:capture --before http://127.0.0.1:4100/ --after http://127.0.0.1:4200/ --synthetic
```

Inspect all eight files in `.evidence/` for privacy and comparability. Capture masks inputs, textareas and `[data-sensitive]`. Use `pnpm evidence:publish --reviewed DIGEST` only with authorization to push to the checked GitHub origin. It writes to the separate `pr-assets` branch and prints Markdown for the PR. CI never publishes evidence. Actions retains failure diagnostics for seven days and the HTML report for fourteen.

### Release notes and versioning

```sh
pnpm release:entry --message "Add keyboard navigation" --category Added
pnpm release:preview --version 1.1.0
pnpm release:notes --version 1.1.0
```

App notes use an explicit version, update `CHANGELOG.md` and write `docs/releases/<app>/<version>.md`. To cover both an app and a publishable workspace package in one description, pass `--app web --package @org/ui --bump minor` to `release:entry`. For package-only work omit `--app`. Preview the workspace plan with `pnpm release:preview --package @org/ui`. Run `pnpm release:version` only after reviewing all pending package bumps. Changesets computes package versions and changelogs. No command here publishes or tags.

### Hosting

`--deploy` defaults to `none`. Vercel uses the app root, including `apps/web` in Turbo. Docker uses a multi-stage build from the repository root and a non-root runtime. Railway adds a health check for `/`. Cloud Run uses Cloud Build with deployment disabled by default. Submitting a build can still push an image. Review registry, permissions, service, region, runtime variables and health route first. Existing container projects need compatible pnpm and standalone output.

## Verification

Run `npm test` for the isolated installer and script tests. Run `npm run test:matrix` for the full network, Docker and Chromium suite or `node tests/matrix.mjs turbo-postgres` for one case. See the [verification report](docs/verification.md) for tested behavior and limits.
