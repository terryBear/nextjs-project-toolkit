# Python backend

This directory contains a Python 3.11+ service module and unit tests. Run
`python3 -B -m unittest discover -s services/backend` from the repository root
or use the root `test:backend` script. The tests use the standard library and
run as part of the generated `verify` script. Keep the runtime separate from the
Next.js deployment. Choose a transport and authentication layer with the team.

## Database selection

The current provider is `__DB__`. With `none`, no client or service is needed.
Otherwise, review the driver in `pyproject.toml` and resolve it in an isolated
environment. From this directory, use `python3 -m venv .venv`, activate it with
`. .venv/bin/activate` and run `python3 -m pip install .` after approval. Lock
the resolved dependencies according to your project's policy before deployment.

Call `database.open_database()` with runtime values supplied via the process
environment. Python does not load Next.js environment files. Use the restricted
`DATABASE_URL` for PostgreSQL or `MONGODB_URI` for MongoDB. Close the connection
or client when finished. For Supabase, supply `SUPABASE_URL` and
`SUPABASE_ANON_KEY`. Anonymous access cannot read private notes. Scope a signed-in
client to the caller and preserve row-level policies. Never log connection strings.

Use the existing repository migrations and local database commands described in
`docs/database.md` when managed by the toolkit. For an existing external schema,
confirm the provider, role and access policy with its owner. Never run a second
migration history. Test drivers against a disposable service before release.
