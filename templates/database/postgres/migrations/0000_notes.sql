CREATE TABLE IF NOT EXISTS notes (id text PRIMARY KEY, body text NOT NULL);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON notes TO app_runtime;
