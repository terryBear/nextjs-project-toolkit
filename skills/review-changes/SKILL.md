---
name: review-changes
description: "Review a proposed diff for correctness, regressions, security, performance and missing tests."
---

# review changes

Establish the base and scope. Run detect_changes_tool and get_review_context_tool when available. Check affected flows, callers and tests against source, including migrations, retries, recovery and backward compatibility. Review access, tenant boundaries, input validation and error paths.

Trace each potential problem to an actual user-visible failure or a testable risk. Report high-impact findings first with file, line, trigger, consequence and a focused correction. Separate unanswered questions from findings. State when no defect was found and what remains untested.
