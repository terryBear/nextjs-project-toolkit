---
name: pre-pr
description: "Prepare a pull request with scoped checks, red and green test evidence, release impact and rollback."
---

# pre pr

Inspect git status, staged changes, branch base and changed workspaces. Use verify, pre-pr and test:db where relevant. Read actual exit codes and summaries. Check both the compiled app and the affected journey. Run review-changes and security-scan. Record exemptions explicitly.

Use .github/PULL_REQUEST_TEMPLATE.md. Explain user impact, issue, test commands and counts, coverage, change notes, risks and rollback. Use capture-evidence for UI or sanitized API and database proof. Update obsolete evidence after fixes. Prepare a draft locally unless creating or updating a remote PR is authorized. Verify the final body and checks if published.
