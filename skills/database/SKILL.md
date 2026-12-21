---
name: database
description: "Configure PostgreSQL with Drizzle, Supabase or MongoDB with Mongoose and test migrations safely."
---

# database

Inspect .project-toolkit.json and each workspace. Identify runtime, migration and test ownership separately. Follow docs/database.md and the existing scripts. Preserve additional databases and external schemas. A project with no database needs no provider service.

Review the migration and a recovery plan before applying. Use db:up and db:migrate only on the verified local target. Review db:seed for destructive actions even when it says local. Never run reset or delete against an ambiguous endpoint. PostgreSQL needs migration locking and a restricted runtime role. Supabase needs RLS and positive and negative policy tests. MongoDB needs explicit indexes and a rollout plan for old documents.

Run test:db in a fresh disposable service. Prove repeated migration behavior, expected access and rejected cross-user access. Keep test credentials isolated and stop only resources created for this run. Do not log secret connection strings.
