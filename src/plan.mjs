import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export const kit = fileURLToPath(new URL("../", import.meta.url));
export const stateFile = ".project-toolkit.json";
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const json = (obj) => JSON.stringify(obj, null, 2) + "\n";
export function files(dir, prefix = "") {
  const found = {};
  for (const e of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if ([".DS_Store", "node_modules", ".git", ".next"].includes(e.name))
      continue;
    const file = path.join(dir, e.name);
    if (e.isDirectory())
      Object.assign(found, files(file, prefix + e.name + "/"));
    else if (e.isFile()) found[prefix + e.name] = fs.readFileSync(file, "utf8");
  }
  return found;
}
export function safe(root, rel) {
  const parts = rel.split("/");
  if (
    parts.some(
      (p) => !p || p === "." || p === ".." || p === ".git" || p.includes("\\"),
    )
  )
    throw Error("Unsafe destination " + rel);
  let p = root;
  for (const part of parts) {
    p = path.join(p, part);
    const stat = fs.lstatSync(p, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw Error("Refusing symlink " + p);
    if (stat && !stat.isFile() && !stat.isDirectory())
      throw Error("Unsupported destination " + p);
  }
  return p;
}
export function read(root, rel) {
  const file = safe(root, rel);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}
export function target(dir) {
  const here = fs.realpathSync(dir);
  if (
    fs
      .readdirSync(here)
      .every((e) =>
        [".git", ".DS_Store", ".gitignore", "README.md", "LICENSE"].includes(e),
      )
  )
    return here;
  let p = here,
    nearest;
  while (true) {
    if (
      fs.existsSync(path.join(p, stateFile)) ||
      fs.existsSync(path.join(p, "pnpm-workspace.yaml")) ||
      fs.existsSync(path.join(p, "turbo.json"))
    )
      return p;
    if (fs.existsSync(path.join(p, "package.json"))) {
      nearest ??= p;
      if (JSON.parse(read(p, "package.json")).workspaces) return p;
    }
    if (fs.existsSync(path.join(p, ".git")) || p === path.dirname(p)) break;
    p = path.dirname(p);
  }
  return nearest ?? here;
}
export function inspect(root) {
  const state = JSON.parse(read(root, stateFile) ?? "null");
  const raw = read(root, "package.json");
  const pkg = JSON.parse(raw ?? "{}");
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg))
    throw Error("Invalid package.json");
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const entries = fs.readdirSync(root);
  const locks = Object.entries({
    "pnpm-lock.yaml": "pnpm",
    "package-lock.json": "npm",
    "yarn.lock": "yarn",
    "bun.lock": "bun",
    "bun.lockb": "bun",
  })
    .filter(([f]) => entries.includes(f))
    .map(([, m]) => m);
  const manager = pkg.packageManager?.split("@")[0] ?? locks[0] ?? "pnpm";
  if (!["pnpm", "npm", "yarn", "bun"].includes(manager))
    throw Error("Unsupported package manager");
  const databases = new Set();
  const workspaces = [];
  function scan(dir, depth) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (
        !item.isDirectory() ||
        item.name.startsWith(".") ||
        ["node_modules", "dist", "coverage", "build", "out", "vendor"].includes(
          item.name,
        )
      )
        continue;
      const sub = path.join(dir, item.name),
        rel = path.relative(root, sub);
      if (
        item.name === "supabase" &&
        fs.existsSync(path.join(sub, "config.toml"))
      )
        databases.add("supabase");
      if (fs.existsSync(path.join(sub, ".git"))) continue;
      if (fs.existsSync(path.join(sub, "package.json"))) {
        const m = JSON.parse(read(root, rel + "/package.json"));
        workspaces.push({
          dir: rel,
          name: m.name,
          next: !!(m.dependencies?.next || m.devDependencies?.next),
          deps: { ...m.dependencies, ...m.devDependencies },
          scripts: m.scripts ?? {},
        });
        providers({ ...m.dependencies, ...m.devDependencies });
      }
      if (
        depth > 1 &&
        (depth < 3 ||
          ["apps", "packages", "services", "frontend", "src"].includes(
            item.name,
          ))
      )
        scan(sub, depth - 1);
    }
  }
  function providers(all) {
    if (all.mongoose || all.mongodb) databases.add("mongo");
    if (
      (all.pg || all.postgres || all["drizzle-orm"]) &&
      !all["@supabase/supabase-js"]
    )
      databases.add("postgres");
    if (all["@supabase/supabase-js"]) databases.add("supabase");
  }
  providers(deps);
  if (raw) scan(root, 3);
  const layout =
    deps.turbo ||
    pkg.workspaces ||
    entries.includes("turbo.json") ||
    /^packages\s*:/m.test(read(root, "pnpm-workspace.yaml") ?? "")
      ? "turbo"
      : "next";
  if (state && !raw)
    throw Error("Managed package.json missing. Restore it before updating.");
  const fresh = !raw && !state;
  const git = entries.includes(".git");
  const conflicts = [];
  if (raw && !deps.next && !workspaces.some((w) => w.next))
    conflicts.push("No Next.js app detected. Check the project root.");
  if (state && (!Array.isArray(state.groups) || !state.files || !state.fields))
    throw Error("Invalid toolkit manifest. Restore it before updating.");
  if (locks.some((m) => m !== manager))
    conflicts.push(
      "Conflicting lockfiles. Preserve them and check CI before installing.",
    );
  if (
    fresh &&
    entries.some(
      (e) =>
        ![".git", ".DS_Store", ".gitignore", "README.md", "LICENSE"].includes(
          e,
        ),
    )
  )
    conflicts.push(
      "Choose an empty directory or a project with a package.json.",
    );
  return {
    root,
    state,
    raw,
    pkg,
    deps,
    entries,
    workspaces,
    manager,
    databases: [...databases],
    layout,
    fresh,
    git,
    conflicts,
  };
}
export function plan(ctx, choices, desired, patch) {
  const { root, state, raw, pkg } = ctx;
  const changes = [],
    skipped = [],
    managed = { ...state?.files },
    fields = { ...state?.fields };
  if (ctx.fresh) {
    for (const section of [
      "config",
      "devDependencies",
      "dependencies",
      "scripts",
    ])
      for (const [key, value] of Object.entries(
        desired["package.json"][section] ?? {},
      ))
        fields[section + "." + key] = hash(json(value));
  }
  const next = { ...pkg };
  for (const [section, values] of Object.entries(patch)) {
    const current = pkg[section] ?? {};
    if (typeof current !== "object" || Array.isArray(current)) {
      skipped.push(section);
      continue;
    }
    for (const [key, value] of Object.entries(values)) {
      const id = section + "." + key;
      const prior = current[key];
      if (
        prior !== undefined &&
        fields[id] !== hash(json(prior)) &&
        !(ctx.migrate && id === "scripts.test")
      ) {
        if (json(prior) !== json(value)) skipped.push(id);
        continue;
      }
      next[section] ??= {};
      if (next[section] === current) next[section] = { ...current };
      next[section][key] = value;
      fields[id] = hash(json(value));
    }
  }
  if (raw && json(next) !== json(pkg)) desired["package.json"] = json(next);
  for (const [file, value] of Object.entries(desired)) {
    const old = read(root, file);
    let content = typeof value === "string" ? value : json(value);
    let merge = false;
    if (file === ".gitignore" && old !== null) {
      const extra = content
        .trim()
        .split("\n")
        .filter((l) => !old.split("\n").includes(l));
      if (extra.length) {
        content =
          old + (old.endsWith("\n") ? "" : "\n") + extra.join("\n") + "\n";
        merge = true;
      } else content = old;
    }
    const patched = file === "package.json" && raw;
    if (
      old !== null &&
      old !== content &&
      !merge &&
      !patched &&
      managed[file] !== hash(old)
    ) {
      skipped.push(file);
      continue;
    }
    if (old !== content) changes.push({ file, old, content });
    if (!patched && file !== "package.json" && (managed[file] || old === null))
      managed[file] = hash(content);
  }
  const data = json({
    version: JSON.parse(read(kit, "package.json")).version,
    ...choices,
    files: managed,
    fields,
  });
  const old = read(root, stateFile);
  if (data !== old) changes.push({ file: stateFile, old, content: data });
  const signature = hash(
    json([
      root,
      raw,
      old,
      choices,
      changes,
      skipped,
      ctx.conflicts,
      ctx.git,
      ctx.manager,
      ctx.workspaces,
    ]),
  );
  return { root, changes, skipped, signature };
}
export function apply({ root, changes }) {
  for (const c of changes)
    if (read(root, c.file) !== c.old)
      throw Error("Stale preview for " + c.file);
  const written = [];
  try {
    for (const { file, old, content } of changes) {
      const out = safe(root, file);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      if (old === null)
        fs.writeFileSync(out, content, {
          flag: "wx",
          mode: file.startsWith(".husky/") ? 0o755 : 0o644,
        });
      else {
        const tmp = out + ".toolkit-" + process.pid;
        fs.writeFileSync(tmp, content, {
          flag: "wx",
          mode: fs.statSync(out).mode,
        });
        fs.renameSync(tmp, out);
      }
      written.push({ file, old, content });
    }
  } catch (error) {
    for (const c of written.reverse())
      if (read(root, c.file) === c.content) {
        if (c.old === null) fs.unlinkSync(safe(root, c.file));
        else fs.writeFileSync(safe(root, c.file), c.old);
      }
    throw error;
  }
}
export function exec(cmd, args, cwd, options = {}) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", ...options });
  if (r.error || r.status !== 0)
    throw (
      r.error ??
      Error(cmd + " " + args.join(" ") + " failed (" + r.status + ")")
    );
  return r;
}
