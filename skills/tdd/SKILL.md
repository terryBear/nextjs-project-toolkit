---
name: tdd
description: "Work through a behavior change or defect with a failing test, minimal fix and verified refactor."
---

# tdd

Choose the smallest test that would fail if the behavior were broken. Use Jest for synchronous logic, isolated integration tests for persistence and Playwright for an async rendered flow. Prefer the project's existing equivalent.

Run the test before the fix. Verify it fails for the expected reason and record the command and summary. Implement the minimum fix. Rerun the exact command, record the passing count, refactor and rerun surrounding suites. Preserve regression tests. Explain unavoidable omissions and follow the repo's test exemption process. Never invent a failing result.
