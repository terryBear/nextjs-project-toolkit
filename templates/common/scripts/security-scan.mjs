import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  lstatSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
const paths = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
)
  .split("\0")
  .filter(Boolean);
const forbidden = paths.filter(
  (p) =>
    /(^|\/)(\.env(\..+)?|id_rsa|id_ed25519|.*\.(pem|p12|key))$/i.test(p) &&
    !p.endsWith(".env.example"),
);
if (forbidden.length) {
  console.error("Sensitive file names:", forbidden);
  process.exitCode = 1;
}
const manager = process.env.npm_config_user_agent?.split("/")[0] || "pnpm";
const commands = [];
const stage = mkdtempSync(join(tmpdir(), "scan-next-"));
try {
  for (const p of paths) {
    if (!lstatSync(p, { throwIfNoEntry: false })?.isFile()) continue;
    if (realpathSync(p) !== resolve(p)) throw Error("Refusing link in " + p);
    const file = join(stage, p);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(p, file);
  }
  commands.push(["gitleaks", "dir", "--redact", "--no-banner", stage]);
  if (
    spawnSync("git", ["rev-parse", "--verify", "HEAD"], { stdio: "ignore" })
      .status === 0
  )
    commands.push([
      "gitleaks",
      "git",
      "--redact",
      "--no-banner",
      "--log-opts=--all",
      ".",
    ]);
  if (existsSync("pnpm-lock.yaml") || existsSync("package-lock.json"))
    commands.push([manager, "audit", "--audit-level=high"]);
  else if (manager === "bun")
    commands.push(["bun", "audit", "--audit-level", "high"]);
  else commands.push([manager, "npm", "audit", "--severity", "high"]);
  for (const [cmd, ...args] of commands) {
    const r = spawnSync(cmd, args, { stdio: "inherit" });
    if (r.error) console.error("Missing prerequisite", cmd);
    if (r.status !== 0) process.exitCode = 1;
  }
} finally {
  rmSync(stage, { recursive: true, force: true });
}
