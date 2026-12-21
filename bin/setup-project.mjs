#!/usr/bin/env node
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { inspect, target, apply, exec, kit } from "../src/plan.mjs";
import { project } from "../src/project.mjs";
import { install, doctor } from "../agents/install.mjs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const options = Object.fromEntries(
  ["layout", "db", "name", "dir", "deploy", "expect", "migrate"].map((k) => [
    k,
    { type: "string" },
  ]),
);
for (const k of ["apply", "no-install", "help", "diff"])
  options[k] = { type: "boolean" };
const cli = async () => {
  const { positionals, values: o } = parseArgs({
    options,
    allowPositionals: true,
  });
  const command = positionals[0] ?? "setup";
  if (o.help)
    return console.log(
      "setup-project [audit|update|doctor|install] [--dir PATH] [--layout next|turbo] [--db none|postgres|supabase|mongo] [--deploy none|vercel|docker|railway|cloud-run] [--migrate vitest-to-jest] [--diff] [--apply] [--expect HASH] [--no-install]",
    );
  if (
    positionals.length > 1 ||
    !["setup", "update", "audit", "doctor", "install"].includes(command)
  )
    throw Error("Unknown command. See --help.");
  if (command === "install") return install(o);
  const root = target(o.dir ?? process.cwd());
  if (command === "doctor") return doctor(root);
  const ctx = inspect(root);
  if (root === path.resolve(kit) && command !== "audit")
    throw Error("Choose a target outside the toolkit");
  if (ctx.fresh && command !== "audit" && (!o.layout || !o.db)) {
    if (!process.stdin.isTTY)
      throw Error(
        "Supply --layout next|turbo and --db none|postgres|supabase|mongo",
      );
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      o.layout ??= (await rl.question("Layout (next/turbo) [next] ")) || "next";
      o.db ??=
        (await rl.question(
          "Database (postgres/supabase/mongo/none) [none] ",
        )) || "none";
    } finally {
      rl.close();
    }
  }
  const result = project(ctx, o);
  console.log(
    "Project",
    result.choices.name,
    ctx.fresh ? "(new)" : "(existing)",
  );
  console.log(
    "Target",
    root,
    "• Git",
    ctx.git ? "local" : "will initialise here",
    "•",
    ctx.manager,
    "•",
    result.choices.layout,
    "• database",
    ctx.databases.join(",") || result.choices.db,
    "• deploy",
    result.choices.deploy,
  );
  for (const w of ctx.workspaces) console.log("Workspace", w.dir);
  for (const key of [
    "jest",
    "playwright",
    "hooks",
    "prettier",
    "eslint",
    "changesets",
    "ci",
  ])
    if (!result.choices.groups.includes(key))
      console.log("Preserve existing tooling for", key);
  const manifest = result.changes.find((c) => c.file === "package.json");
  if (manifest) {
    const pkg = JSON.parse(manifest.content);
    for (const section of [
      "dependencies",
      "devDependencies",
      "scripts",
      "config",
    ]) {
      const changed = Object.keys(pkg[section] ?? {}).filter(
        (k) =>
          JSON.stringify(pkg[section][k]) !==
          JSON.stringify(ctx.pkg[section]?.[k]),
      );
      if (changed.length)
        console.log(
          section,
          changed
            .map(
              (k) =>
                k +
                (["dependencies", "devDependencies"].includes(section)
                  ? "@" + pkg[section][k]
                  : ""),
            )
            .join(" "),
        );
    }
  }
  for (const m of result.migrations) console.log("Optional migration", m);
  for (const item of result.skipped) console.log("Preserve", item);
  for (const problem of ctx.conflicts) console.log("Conflict", problem);
  for (const c of result.changes) {
    console.log(c.old === null ? "+" : "~", c.file);
    if (
      o.diff &&
      c.file !== ".project-toolkit.json" &&
      c.file !== "package.json" &&
      c.old === null
    ) {
      console.log(c.content);
    } else if (
      o.diff &&
      c.old !== null &&
      c.file !== ".project-toolkit.json" &&
      c.file !== "package.json"
    ) {
      console.log(
        "Existing content withheld. Review the local diff after applying.",
      );
    }
  }
  if (!result.changes.length) {
    console.log("No changes");
    return;
  }
  console.log("Preview", result.signature);
  if (!o["no-install"])
    console.log(
      "After apply:",
      ctx.manager,
      "install (runs project lifecycle scripts), then local graph indexing",
    );
  if (command === "audit")
    return console.log(
      "Read-only audit. Use setup-project to preview the installation.",
    );
  if (!o.apply) {
    if (ctx.conflicts.length)
      return console.log("Resolve conflicts before applying.");
    const args = ["setup-project", command, "--dir", root];
    for (const key of ["layout", "db", "name", "deploy", "migrate"])
      if (o[key]) args.push("--" + key, o[key]);
    if (o["no-install"]) args.push("--no-install");
    args.push("--apply", "--expect", result.signature);
    const quote = (s) =>
      /^[-a-zA-Z0-9_./]+$/.test(s) ? s : "'" + s.replaceAll("'", "'\\''") + "'";
    return console.log("Preview only. To apply run", args.map(quote).join(" "));
  }
  if (ctx.conflicts.length) throw Error("Resolve conflicts before applying");
  if (o.expect && result.signature !== o.expect)
    throw Error("Stale preview. Review the current changes.");
  apply(result);
  if (!ctx.git) exec("git", ["init", "-q", "-b", "main"], root);
  if (!o["no-install"]) {
    try {
      exec(ctx.manager, ["install"], root);
    } catch (e) {
      throw Error(
        e.message +
          ". Generated files retained. Inspect git status, resolve the install error and retry " +
          ctx.manager +
          " install.",
      );
    }
  }
  if (!o["no-install"]) {
    const built = spawnSync(
      "code-review-graph",
      ["build", "--repo", root, "--no-follow-symlinks", "-q"],
      { cwd: root, stdio: "inherit" },
    );
    if (built.status !== 0)
      console.warn(
        "Graph not indexed. Check code-review-graph on PATH and run setup-project doctor.",
      );
  }
  console.log(
    "Applied",
    result.changes.length,
    "files. Review git status and run setup-project doctor.",
  );
};
cli().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
