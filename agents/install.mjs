import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { kit, hash, read, stateFile, safe } from "../src/plan.mjs";

const home = fs.realpathSync(os.homedir());
const destinations = {
  ".local/bin/setup-project": "bin/setup-project.mjs",
  ".agents/skills/setup-project": "skills/setup-project",
  ".codex/skills/setup-project": "skills/setup-project",
  ".claude/skills/setup-project": "skills/setup-project",
};
const found = (name) =>
  process.env.PATH.split(path.delimiter).some((dir) => {
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
function linkStatus(dest, source) {
  const file = path.join(home, dest);
  const existing = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!existing) return "add";
  if (
    existing.isSymbolicLink() &&
    path.resolve(path.dirname(file), fs.readlinkSync(file)) ===
      path.join(kit, source)
  )
    return "ready";
  return "conflict";
}
export function install(options) {
  const pending = [];
  const conflicts = [];
  for (const [dest, source] of Object.entries(destinations)) {
    safe(home, path.dirname(dest));
    const status = linkStatus(dest, source);
    console.log(status, dest);
    if (status === "add") pending.push([dest, source]);
    if (status === "conflict") conflicts.push(dest);
  }
  if (conflicts.length)
    throw Error(
      "Preserve existing entry. Resolve conflicts: " + conflicts.join(", "),
    );
  if (!pending.length) {
    console.log("No changes");
    return;
  }
  const token = hash(JSON.stringify([home, kit, pending]));
  if (!options.apply)
    return console.log("Repeat with --apply --expect " + token);
  if (options.expect && options.expect !== token)
    throw Error("Stale install preview");
  const created = [];
  try {
    for (const [dest, source] of pending) {
      const dir = safe(home, path.dirname(dest));
      fs.mkdirSync(dir, { recursive: true });
      fs.symlinkSync(path.resolve(kit, source), path.join(home, dest));
      created.push([dest, source]);
    }
  } catch (e) {
    for (const [d, s] of created)
      if (linkStatus(d, s) === "ready") fs.unlinkSync(path.join(home, d));
    throw e;
  }
  console.log(
    "Installed. Keep the toolkit checkout in place. Use ~/.local/bin/setup-project if it is outside PATH.",
  );
}
export function doctor(root) {
  let failed = false;
  const report = (ok, item, fix) => {
    console.log(ok ? "OK" : "MISSING", item, ok ? "" : fix);
    if (!ok) failed = true;
  };
  for (const [d, s] of Object.entries(destinations))
    report(linkStatus(d, s) === "ready", d, "Review setup-project install");
  for (const tool of [
    "node",
    "git",
    "pnpm",
    "rtk",
    "code-review-graph",
    "gitleaks",
  ])
    report(found(tool), tool, "Install " + tool + " and check PATH");
  for (const [client, cmd] of Object.entries({
    Claude: "claude",
    Codex: "codex",
    Cursor: "cursor",
    Grok: "grok",
    Antigravity: "agy",
  }))
    console.log(
      client,
      found(cmd) ? "CLI present" : "CLI not found",
      "check setup-project in a new session",
    );
  for (const f of [
    ".claude/settings.json",
    ".cursor/hooks.json",
    ".codex/hooks.json",
    ".gemini/GEMINI.md",
  ]) {
    const p = path.join(home, f);
    console.log(
      "RTK",
      f,
      fs.existsSync(p) && /\brtk\b/i.test(fs.readFileSync(p, "utf8"))
        ? "integration detected"
        : "use manual prefix until configured",
    );
  }
  const raw = read(root, stateFile);
  if (!raw) {
    if (failed) process.exitCode = 1;
    return console.log("No managed project in", root);
  }
  const state = JSON.parse(raw);
  for (const [file, expected] of Object.entries(state.files)) {
    const content = read(root, file);
    if (!content) report(false, file, "Review project diff");
    else if (hash(content) !== expected) console.log("Local edit", file);
  }
  if (state.groups.includes("hooks")) {
    const hooks = spawnSync("git", ["config", "--get", "core.hooksPath"], {
      cwd: root,
      encoding: "utf8",
    }).stdout?.trim();
    report(
      hooks === ".husky/_" &&
        fs.existsSync(path.join(root, ".husky/_/pre-commit")),
      "Husky",
      "Run the project prepare script",
    );
  }
  if (found("rtk"))
    report(
      spawnSync("rtk", ["--version"], { cwd: root }).status === 0,
      "RTK executable",
      "Reinstall RTK",
    );
  if (found("code-review-graph"))
    report(
      fs.existsSync(path.join(root, ".code-review-graph")) &&
        spawnSync("code-review-graph", ["status", "--repo", root], {
          cwd: root,
        }).status === 0,
      "Graph index",
      "Run code-review-graph build in the project",
    );
  if (failed) process.exitCode = 1;
}
