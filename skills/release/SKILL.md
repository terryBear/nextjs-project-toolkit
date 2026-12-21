---
name: release
description: "Preview and generate app release logs or calculate publishable package versions from Changesets."
---

# release

Confirm release owner, target and pending notes. For applications use release:preview --app NAME --version X.Y.Z. After approval run release:notes with the same values. Check the Markdown and CHANGELOG.md link, then inspect remaining notes.

For publishable packages preview release:preview --package NAME. Changesets computes a workspace release plan, so review every proposed bump. Run release:version only for an approved plan in a clean checkout. Confirm app versions stayed unchanged. Check the diff and run verification. Versioning does not authorize tagging, pushing, publishing or deployment.
