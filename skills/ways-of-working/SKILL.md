---
name: ways-of-working
description: "Plan a change in an established project, follow its conventions and check the result before delivery."
---

# ways of working

Read the nearest rules, manifest, lockfile, decisions and known pitfalls. Use graph search with source and neighbors, then impact, affected flows and tests_for. Verify the implementation and callers in source. Record assumptions that change the outcome.

Reproduce the behavior. Make one focused change, keep user edits intact and check the staged diff separately. Use RTK once. Preserve the real exit status of commands and read passed, failed and skipped counts. Use the project's commit helper with only intended changes staged. Never rewrite shared history.

Run the relevant checks, summarize evidence and record reusable lessons where the project keeps them. State any remaining risk, skipped check or missing dependency.
