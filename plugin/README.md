# Next.js Project Toolkit plugin

Use the private plugin in ChatGPT or the installed `nextjs-project-toolkit` plugin in Codex. Both have the 16 skills from this repository. The portable setup skill adds an offline project exporter. It does not need a hosted server, a GitHub connection or credentials.

## Try it

- **New project** — “Make a downloadable Next.js Turborepo named garden, using Postgres and Docker.”
- **Adoption** — “Audit this project, keep its package manager and existing tests, then preview compatible additions.”
- **Review** — “Review this patch for accessibility, authorization and regression risks. Draft the PR and release entry.”

In ChatGPT, open the private plugin page and select it in a chat. Use a session that supports running Python and returning files for downloadable projects. The exporter builds a ZIP from the packaged catalog. With no file tools, the skills work from supplied context and can suggest commands and patches. Local files, hooks and Docker on a developer’s computer require a separate environment with access to those resources.

In Codex, start a fresh session in the target project. Select `$nextjs-project-toolkit:setup-project` for the plugin or use the existing `$setup-project` shortcut. Other skills use the same namespace, for example `$nextjs-project-toolkit:pre-pr`. Use `codex plugin list -m project-toolkit-local --json` to inspect this machine’s installation.

## Rebuild and verify

Run these commands from the toolkit root with Node 24, Git, Python 3.9+ and PyYAML. The packaged exporter itself uses only the Python standard library.

```sh
node --test tests/*.test.mjs
python3 plugin/build.py
python3 plugin/check.py
```

The builder reads the tracked CLI, tests, templates and skills. It makes a local ZIP in `dist/nextjs-project-toolkit.zip` and inspects its metadata, icons, contents and skill frontmatter. The catalog calls the original project planner for each supported combination. The check extracts the plugin and compares all 40 generated starters against the CLI file by file. It also checks eight default audits, traversal rejection and refusal to overwrite an existing ZIP.

## Update the two installations

The account plugin and the local Codex installation are separate releases. Building a ZIP changes neither.

1. Edit the source skills or templates, regenerate the catalog and run the checks. Review the archive for unintended data before uploading. Keep preview, installation and publishing permissions separate.
2. Use Plugin Creator to update the existing private plugin. The local release record in `dist/private-release.json` identifies the account plugin and release. Preserve the private audience and verify the saved version. Use the existing plugin ID for subsequent updates.
3. For the local Codex install, inspect the source path reported by the plugin list command. Review differences, refresh that source from the tested ZIP and reinstall with `codex plugin add nextjs-project-toolkit@project-toolkit-local`. Check the enabled version in a new session. Leave the client-managed cache alone.

See [OpenAI’s plugin packaging guide](https://developers.openai.com/plugins/build/plugins) for the portable manifest and personal marketplace format.
