---
name: changeset
description: "Record user-visible changes for the correct applications and publishable workspace packages."
---

# changeset

Inspect the current manifest and release policy. Keep the established workflow in adopted projects. For toolkit releases use release:entry --app NAME --message TEXT with --category Added, Changed, Fixed, Removed or Security. Include --package NAME --bump patch|minor|major for a publishable package. Omit --app for a package-only change. Select the bump based on the compatibility impact.

Check that the app note and package changeset are separate and that each target is correct. Avoid internal jargon and write for the reader of the changelog. For internal-only changes record No changeset with a reason in the PR.
