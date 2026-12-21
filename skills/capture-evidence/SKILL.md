---
name: capture-evidence
description: "Capture matching before and after UI screenshots for pull requests and prepare reviewed evidence links."
---

# capture evidence

Identify the actual PR base SHA and candidate SHA. Run each in separate disposable checkouts on different loopback ports with identical synthetic fixtures. Confirm the routes and states match. Run evidence:capture with --before and --after URLs plus --synthetic. The generated images cover two widths and both color schemes. Capture changed states separately if needed.

Inspect every frame for private data, credentials, tokens and links. Retake unsafe frames. Review the exact batch digest. Only when sharing is authorized, run evidence:publish --reviewed DIGEST and use the resulting table in the PR. Inspect links before reporting success. Never grant PR code write access to the evidence branch. Keep failure traces for 7 days and HTML reports for 14. If remote publication is unavailable, report local paths and the limitation.
