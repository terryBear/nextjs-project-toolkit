# Next.js project toolkit

The Rust CLI plans and applies projects from this checkout. [Build it once](#build-and-install) and run `setup-project` in the directory that should own the app. The same command serves an agent or a terminal. A preview leaves the directory untouched. For a new app choose the layout and database, check the proposed root and files, then run the exact command printed at the end. It includes a hash to reject a stale preview.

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
setup-project --layout next --db postgres --backend python --no-install
```

Approval runs the selected package manager's install, including repository lifecycle scripts, and builds a local code-review-graph index. Review those scripts before applying to an unfamiliar repository. Use `--no-install` for file generation and Git initialization only. No setup command publishes a package, pushes to a remote, runs a database migration or deploys an app.

After applying a new project and installing its dependencies, run these from its root.

```sh
setup-project doctor
pnpm exec playwright install chromium
pnpm verify
pnpm dev
```

## Build and install

Use Rust 1.88+ with Cargo on a POSIX system with symlinks. Keep the checkout at a stable path. From its root, build the native executable and preview the four local links.

```sh
cargo build --release --locked --offline
./target/release/setup-project --help
./target/release/setup-project install
# After review, repeat the install command with the printed --apply --expect arguments.
```

The offline build requires an existing Cargo cache. If filling it is authorized, `cargo build --release --locked` can download the crates pinned in [Cargo.lock](Cargo.lock). The launcher never invokes Cargo. The built binary reads the checkout's templates and skills at runtime. To use it without creating links, substitute its absolute path for `setup-project` in the examples and in the printed apply command.

Add `~/.local/bin` to PATH if needed. The installer refuses to replace another tool and verifies the links on repeat. To uninstall, inspect the links in [agent integration](docs/agents.md) and unlink only those pointing into this checkout. Removing the launcher leaves generated projects functional.

Use Git, Node 24 and pnpm 12.29.0 for the generated defaults. Node 22.23.5+ is required for the compatibility launcher and generated web projects. Put `rtk`, `code-review-graph` and `gitleaks` on PATH for the corresponding checks. Docker is needed for database tests and container builds. The Python option requires Python 3.11+ for its tests.

### Migrating from the JavaScript launcher

1. Build the release binary in the original checkout. Rebuild after updating or moving the checkout. Keep the default Cargo target directory for npm and plugin compatibility.
2. Existing links to `bin/setup-project.mjs`, the npm bin and `npm run install:agents` still forward arguments and exit status to the release build. New installs from that binary link to it directly. The former internal JavaScript planner modules have been removed. [Plugin packaging](plugin/README.md) uses the Rust planner.
3. Keep each project's `.project-toolkit.json`. A missing backend selection means no Python service. The default 40 starters retain the 1.0.2 files and SHA-256 ownership records. Run `setup-project audit` and `setup-project update --diff --no-install` to review the project. Use a fresh preview hash for any apply. An upgrade needs no database reset, package manager change or regenerated app.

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
- Update the local toolkit checkout to a reviewed revision and rebuild the release binary. The global links then use it. Run `setup-project update` in each target to preview repository changes. Commit `.project-toolkit.json` with the project. It records version, selections, checksums of managed files and owned package fields. A local edit is preserved when a newer template differs. Review any `Preserve` or `Local edit` messages. Resolve a conflict by merging the desired changes manually.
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

### Optional Python backend

```sh
setup-project --layout turbo --db supabase --backend python --no-install
# Or preview adding Python to an existing project
setup-project update --backend python --no-install
# After applying either preview
python3 -B -m unittest discover -s services/backend
```

Both layouts accept `--backend none|python`. The default keeps the two interactive questions and the 15 original skills. Python adds `services/backend` with a notes validation module, `pyproject.toml`, tests, a README and a `python-backend` skill in both project skill directories. The root `test:backend` script runs the tests and the generated `verify` includes them. Existing scripts and workflows keep precedence. In custom CI provide Python 3.11+ and run the test command explicitly if needed.

| `--db` | Python client | Process environment |
| --- | --- | --- |
| `none` | No database module or driver | None |
| `postgres` | `psycopg[binary]>=3.2,<4` | Restricted `DATABASE_URL` |
| `supabase` | `supabase>=2,<3` | `SUPABASE_URL` and `SUPABASE_ANON_KEY` |
| `mongo` | `pymongo>=4.6,<5` | `MONGODB_URI` |

Setup never installs Python packages. Unit tests use the standard library and mock the driver. For live use, review the generated README, create an isolated environment, resolve and lock the selected driver, then call `database.open_database()`. Supply server-side environment variables explicitly. The existing database commands remain responsible for local services and migrations. Review an existing external schema with its owner before use.

The scaffold leaves the HTTP framework, authentication layer and Python deployment to the project. Hosting flags cover the Next.js app. A nonempty unmanaged `services/backend` blocks adoption. A later `update --db postgres` can add a database to a project that chose `none`. Removing the backend or switching a managed database requires a separate migration.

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

After building, run `npm test` for offline Rust, launcher, generated Python and script tests. This requires a populated Cargo cache, Node, Git and Python 3.11+. Use `cargo test --locked --offline` for Rust alone. Run `cargo fmt --check` and `cargo clippy --locked --offline --all-targets -- -D warnings` for static checks. Run `npm run test:matrix` for the full network, Docker and Chromium suite or `node tests/matrix.mjs turbo-postgres` for one case. The matrix installs dependencies and runs external tools. See the [verification report](docs/verification.md) for measured startup and planning times, tested behavior and limits.
