---
name: setup-project
description: "Set up or audit a Next.js app or Turborepo, install project skills and checks, and preview toolkit upgrades."
---

# setup project

Use the installed setup-project command from the intended folder. Check the location before continuing. A parent Git repository may contain many independent projects.

1. Run `setup-project audit` first. Inspect the target root, workspaces, package manager, database, conflicts and existing project rules. An audit must be read-only.
2. For a new app ask just two questions. Choose layout (next or turbo), then database (postgres, supabase, mongo or none). Reuse explicit choices already given. Use the folder name unless overridden. Add `--backend python` only when requested. It adds a framework-neutral Python service under `services/backend` and uses the selected database. Keep the default of no extra backend without adding a prompt. For existing projects preserve working alternatives.
3. Run `setup-project --layout next --db none --diff` with the actual choices, or `setup-project update --diff` for an upgrade. Optional --deploy values are vercel, docker, railway and cloud-run. Do not add a hosting prompt. Summarize the file changes, install scripts, skipped conflicts and choices. Keep sensitive values out of the response.
4. Apply only the authorized preview. Repeat the same invocation with `--apply --expect HASH` using the returned hash. Use --no-install for a file-only request. Stop on a stale preview, unresolved destructive change or mismatch in target. Offer conflicting tool migrations separately.
5. Run `setup-project doctor`, inspect the project's scripts, run the applicable verification and audit again. For Python, run the test:backend script. Check driver dependencies and live database access separately with approval. Report the target, changes, skipped steps, failures and any commands still needed. Never publish, push or deploy as a side effect of setup.
