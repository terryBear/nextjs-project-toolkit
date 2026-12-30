# Next.js Project Toolkit plugin

Use the private plugin in ChatGPT or the installed `nextjs-project-toolkit` plugin in Codex. Both have the 17 skills from this repository. The portable setup skill adds an offline project exporter. It does not need a hosted server, a GitHub connection or credentials.

## Try it

- **New project** — “Make a downloadable Next.js Turborepo named garden, using Postgres, a Python backend and Docker.”
- **Adoption** — “Audit this project, keep its package manager and existing tests, then preview compatible additions.”
- **Review** — “Review this patch for accessibility, authorization and regression risks. Draft the PR and release entry.”

In ChatGPT, open the private plugin page and select it in a chat. Use a session that supports running Python and returning files for downloadable projects. The exporter builds a ZIP from the packaged catalog. With no file tools, the skills work from supplied context and can suggest commands and patches. Local files, hooks and Docker on a developer’s computer require a separate environment with access to those resources.

In Codex, start a fresh session in the target project. Select `$nextjs-project-toolkit:setup-project` for the plugin or use the existing `$setup-project` shortcut. Other skills use the same namespace, for example `$nextjs-project-toolkit:pre-pr`. Use `codex plugin list -m project-toolkit-local --json` to inspect this machine’s installation.

The downloadable starter supports `--backend python` alongside every layout, database and hosting combination. The default omits Python. Python 3.11+ runs the generated service tests. The web app and Python share the selected provider and existing migration commands. The exporter uses a separate catalog for the Python files and keeps the same eight Node lockfiles.

The `--toolkit` ZIP contains the Rust source, Cargo manifest and lockfile, Node compatibility entry point, tests and templates. Build it at its extracted root with `cargo build --release --locked` before using the CLI. Use `--offline` when the Cargo cache is populated. The starter ZIPs themselves need no Rust toolchain.

## Run the Turborepo example

Ask the plugin to “Create a downloadable Next.js Turborepo named cedar-ready with Supabase, local shadcn components and Docker.” Extract the ZIP and run these commands in its root.

```sh
docker build -t cedar-ready .
docker run --rm -p 127.0.0.1:8080:3000 cedar-ready
```

Open http://127.0.0.1:8080 and expand **Project checks**. The sample page works without a database. For local development, run `git init`, `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium`. With Docker running, use `pnpm db:up`, `pnpm db:migrate` and `pnpm db:seed`. Copy the local API URL and anonymous key from `pnpm exec supabase status` into `apps/web/.env.local` as `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Keep credentials out of chat and version control.

Local Supabase needs ports 55320–55322. If Docker reports a bind error, check `docker ps` for a conflicting stack and retry once the port is available. Run `pnpm verify`, `pnpm test:db`, `pnpm test:e2e` and `pnpm dev`. Stop this project's local stack with `pnpm db:down` when finished.

## Rebuild and verify

Run these commands from the toolkit root with Rust 1.88+, Node 24, pnpm 12.29.0, Git, Python 3.11+ and PyYAML. The builder needs package registry access to refresh the lockfiles. The packaged exporter itself uses only the Python standard library.

```sh
cargo build --release --locked
npm test
python3 plugin/build.py
python3 plugin/check.py
```

Build from a reviewed checkout with the Rust sources, Cargo files, tests, templates and skills tracked by Git. The builder reads those files and invokes the release binary. It makes a local ZIP in `dist/nextjs-project-toolkit.zip` and inspects its metadata, icons, contents and skill frontmatter. Both catalogs use the same Rust planner as the CLI. Each download adds a `pnpm-lock.yaml` for its layout and database. The check compares the other files in all 80 starters against the CLI byte for byte. It validates the eight lockfiles with pnpm in frozen, offline, lockfile-only mode and checks that every deployment target uses the matching lockfile. It also builds the exported CLI offline, runs the eight Python test suites and 16 default audits, and checks traversal rejection and refusal to overwrite an existing ZIP.

## Update the two installations

The account plugin and the local Codex installation are separate releases. Building a ZIP changes neither.

1. Edit the source skills or templates, regenerate the catalog and run the checks. Review the archive for unintended data before uploading. Keep preview, installation and publishing permissions separate.
2. Use Plugin Creator to update the existing private plugin. The local release record in `dist/private-release.json` identifies the account plugin and release. Preserve the private audience and verify the saved version. Use the existing plugin ID for subsequent updates.
3. For the local Codex install, inspect the source path reported by the plugin list command. Review differences, refresh that source from the tested ZIP and reinstall with `codex plugin add nextjs-project-toolkit@project-toolkit-local`. Check the enabled version in a new session. Leave the client-managed cache alone.

See [OpenAI’s plugin packaging guide](https://developers.openai.com/plugins/build/plugins) for the portable manifest and personal marketplace format.
