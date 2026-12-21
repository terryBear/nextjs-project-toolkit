import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const root = mkdtempSync(join(tmpdir(), "toolkit-matrix-"));
const bin = resolve("bin/setup-project.mjs");
console.log("Fixture root", root);
let failure = false;
let port = 4240;
for (const layout of ["next", "turbo"])
  for (const db of ["none", "postgres", "mongo", "supabase"]) {
    const label = layout + "-" + db;
    if (process.argv.length > 2 && !process.argv.slice(2).includes(label))
      continue;
    const cwd = join(root, label);
    mkdirSync(cwd);
    const env = {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      TURBO_TELEMETRY_DISABLED: "1",
      E2E_PRODUCTION: "1",
      E2E_PORT: String(++port),
    };
    const run = (cmd, args) => {
      try {
        let log = execFileSync(cmd, args, {
          cwd,
          env,
          stdio: "pipe",
          timeout: 300000,
          encoding: "utf8",
        });
        if (args[0] === "lint" && log.includes("Pages directory cannot be found"))
          throw new Error(log);
        writeFileSync(
          join(root, label + "-" + args.at(-1).replaceAll("/", "-") + ".log"),
          log,
        );
        console.log(label, args.at(-1), "PASS");
        return true;
      } catch (e) {
        failure = true;
        console.log(label, args.at(-1), "FAIL");
        const log = [e.message, e.stdout, e.stderr].join("\n");
        writeFileSync(
          join(root, label + "-" + args.at(-1).replaceAll("/", "-") + ".log"),
          log,
        );
        console.log(log.slice(-900));
        return false;
      }
    };
    if (
      !run(process.execPath, [bin, "--layout", layout, "--db", db, "--apply"])
    )
      continue;
    for (const task of [
      "check-types",
      "lint",
      "format:check",
      "test",
      ...(db === "none" ? [] : ["test:db"]),
      "build",
      "test:e2e",
    ])
      run("pnpm", [task]);
    const result = execFileSync(process.execPath, [bin, "audit"], {
      cwd,
      env,
      encoding: "utf8",
    });
    if (!result.includes("No changes")) {
      failure = true;
      console.log(label, "repeat FAIL", result.slice(-500));
    } else console.log(label, "repeat PASS");
  }
if (!failure && !process.env.KEEP_FIXTURES)
  rmSync(root, { recursive: true, force: true });
if (failure) process.exitCode = 1;
