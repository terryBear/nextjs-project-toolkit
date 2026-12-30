# Local database

Run `pnpm db:up` with Docker running. Follow the local connection instructions and copy only runtime values to `.env.local`. Never commit credentials. The app entry point is `__DIR__/index.ts`.

Run `pnpm db:migrate` for schema changes and `pnpm db:seed` for a synthetic example. Seed is additive. Keep reviewed migrations in version control. Run `pnpm test:db` to test on a separate temporary database. Use `pnpm db:down` to stop local services. Persistent data stays on disk. After a restart, check the local URL again because Docker may assign a new port. Keep local databases on a trusted machine.

Back up the database before changing a schema. Test restoration into a disposable database. On failure stop writes, review which changes applied and use a reviewed forward migration or restore the verified backup. Remote migrations require separate credentials and a reviewed provider procedure.
