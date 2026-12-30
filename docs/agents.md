# Agent integration and maintenance

All entry points run the same local executable. Global installation creates the following links.

| Link under your home directory | Source in this repository |
| --- | --- |
| `.local/bin/setup-project` | `target/release/setup-project` when installed from the release build |
| `.agents/skills/setup-project` | `skills/setup-project` |
| `.codex/skills/setup-project` | `skills/setup-project` |
| `.claude/skills/setup-project` | `skills/setup-project` |

Build with `cargo build --release --locked` at the toolkit root and preview `./target/release/setup-project install`. The installer links the running binary. An existing link to this checkout’s `bin/setup-project.mjs` still works through Node after the release build. The installer recognizes that link and leaves it in place. To switch to direct native startup, verify and unlink just that launcher link, then preview and apply installation again.

The dedicated Codex link keeps the setup skill discoverable even when a large shared skill directory is truncated. All skill links point to the same source. Open the intended folder in a fresh session. Use the skill picker or the prompts below. If the client does not expose a skill menu or ignores linked skills, ask it to run `~/.local/bin/setup-project audit` and follow `~/.agents/skills/setup-project/SKILL.md`. The installer leaves personal MCP configuration, command permissions, key bindings and editor settings intact.

| Client | How to start | Project instructions |
| --- | --- | --- |
| Claude Code | `/setup-project` | `CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, `.mcp.json` |
| Codex | `$setup-project` | `AGENTS.md`, `.agents/skills/`, `.codex/config.toml` |
| Cursor | Select setup-project or use the terminal command | `.cursor/rules/`, `.cursor/mcp.json`, `AGENTS.md`, shared skills |
| Grok CLI | Request setup-project or run the local command | Shared skills, `AGENTS.md` and graph CLI |
| Antigravity | Select setup-project or use the terminal command | `GEMINI.md`, `AGENTS.md` and shared skills |

The CLI checks client executables and link destinations. It cannot infer which skills an open IDE session has loaded. Client trust settings, discovery limits and competing skill names can affect visibility. Reopen the app, check the intended folder and use the terminal command if needed.

## One source per skill

Edit the [source skills](../skills). The global setup skill stays linked. Projects receive independent copies of the selected skills under the shared and Claude directories so that teammates can use them without the launcher. To propagate reviewed changes, run `setup-project update` in each project. Preserve any local edits flagged in the preview.

| When | Skills |
| --- | --- |
| Start work or reproduce a defect | ways-of-working, tdd |
| Build UI or review a design | frontend, ui-ux-accessibility |
| Change a server boundary or storage | backend, database, python-backend for `--backend python` |
| Verify a change | jest, playwright, capture-evidence |
| Prepare a PR | review-changes, pre-pr, security-scan |
| Maintain delivery and releases | ci-cd, changeset, release |

## Graph and RTK

Run `setup-project doctor` from the managed project. It checks the local links, command availability, managed file checksums, the Git hook path, the graph status and RTK markers. It reports missing executables. Install missing prerequisites for your platform before rerunning it.

- Use a trusted installation of `code-review-graph` on PATH. Setup indexes the target with symlink traversal disabled. For a fresh clone run `code-review-graph build --no-follow-symlinks` from the root. The tracked pre-commit hook refreshes the index after lint-staged succeeds. Existing custom hooks stay intact. Run `code-review-graph update` manually where necessary.
- The generated MCP entries use `code-review-graph serve` over stdio. Review the executable path before trusting a new repository. Where a client requires a user-level MCP entry, configure that command in the client, with its working directory set to the project. Avoid duplicate servers. Test with a search for a symbol in the app. Check the source and tests directly if the graph is incomplete.
- The RTK detection checks common hook and instruction files for integration markers. Verify with `rtk --version` and `rtk git status`. Use ordinary commands when the client already rewrites them. In other sessions prefix supported commands with `rtk`. Inspect the original output with `rtk bypass` when needed. The project filter file leaves built-in behavior intact.
- Husky runs through Git, independently of agent-specific shell hooks. Run the project's install or prepare script after cloning. Verify `git config --get core.hooksPath` returns `.husky/_` for generated defaults. Keep the hook scripts in Git and leave the generated helper directory alone.

## Updating and removal

Review changes in this local checkout before using them. Rebuild the release binary after changing the checkout, including after moving it. The binary locates the template and skill directories from its build path. The setup skill link follows source edits immediately. Existing project files change only after applying an update. Keep the checkout in place. To move it, inspect and unlink only the four links owned by this installation, then run the installer from the new location. No plugin marketplace, user token or hosted registry is required to distribute the checkout privately.
