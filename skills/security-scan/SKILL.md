---
name: security-scan
description: "Run defensive repository hygiene, secret and dependency checks and triage reported findings."
---

# security scan

Inspect staged files and workflow permissions. Run security:scan from the project root. Require redacted secret scan output and review both direct and transitive dependency findings. Never paste raw secrets. Report missing scanners as incomplete. Review server input and resource authorization, public environment variables and client bundle boundaries.

If a provider such as Aikido is configured, verify the finding against the current revision. Record the reason for false positives. Add regression coverage and rerun checks. Do not suppress alerts or publish credentials. Report any required revocation to the owner.
