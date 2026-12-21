// Build every supported starter from the same preview used by the CLI.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "../src/plan.mjs";
import { project } from "../src/project.mjs";

const dir = mkdtempSync(join(tmpdir(), "starter-preview-"));
const profiles = {};
const contents = new Map();
try {
  const ctx = inspect(dir);
  for (const layout of ["next", "turbo"]) {
    for (const db of ["none", "postgres", "supabase", "mongo"]) {
      for (const deploy of ["none", "vercel", "docker", "railway", "cloud-run"]) {
        const name = "preview-starter";
        const { changes, skipped } = project(ctx, { name, layout, db, deploy });
        if (skipped.length || ctx.conflicts.length) throw Error("Unexpected conflicts");
        const profile = {};
        for (const { file, content } of changes) {
          if (!contents.has(content)) contents.set(content, contents.size);
          profile[file] = contents.get(content);
        }
        profiles[[layout, db, deploy].join("/")] = profile;
      }
    }
  }
  process.stdout.write(JSON.stringify({ profiles, contents: [...contents.keys()] }));
} finally {
  rmSync(dir, { recursive: true });
}
