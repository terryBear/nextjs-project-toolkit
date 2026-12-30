---
name: python-backend
description: "Develop and test Python services alongside Next.js, including database client configuration and migration ownership."
---

# Python backend

Read services/backend/README.md, pyproject.toml and the repository's backend
and database skills. Check the Python version and existing environment or lock
before changing dependencies. Keep the service importable without opening a
connection. Follow the project's transport conventions when adding an endpoint.

Validate untrusted inputs at the boundary. Check the caller's authorization on
every resource, including background jobs. Supply only runtime credentials to
the service. Close clients and roll back failed transactions. Share one migration
owner with the app. Check the selected provider in .project-toolkit.json before
running any database task.

Run the test:backend script or Python unittest discovery from the project root.
Cover invalid input, missing configuration, permission failures and success.
Use synthetic data in an isolated service for driver tests. Report which checks
used a live database and which ran offline.
