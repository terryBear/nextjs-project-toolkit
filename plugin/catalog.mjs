// Legacy entry point. All profiles are planned by the native launcher.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "starter-preview-"));
try {
  const bin = fileURLToPath(new URL("../target/release/setup-project", import.meta.url));
  execFileSync(bin, ["catalog", ...process.argv.slice(2)], { cwd: dir, stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true });
}
