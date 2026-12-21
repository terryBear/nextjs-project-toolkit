import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  lstatSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
const {
  positionals: [action],
  values: o,
} = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(
    ["app", "version", "package", "bump", "message", "category"].map((n) => [
      n,
      { type: "string" },
    ]),
  ),
});
const root = JSON.parse(readFileSync("package.json"));
const meta = JSON.parse(readFileSync(".project-toolkit.json"));
const app = o.app ?? (meta.layout === "turbo" ? "web" : meta.name);
const version = o.version;
const matches = (name, regex) => typeof name === "string" && regex.test(name);
if (!matches(app, /^[a-z0-9][a-z0-9._-]*$/i)) throw Error("Invalid app");
const categories = ["Added", "Changed", "Fixed", "Removed", "Security"];
const safe = (file) => {
  let p = "";
  for (const part of file.split("/")) {
    p = p ? p + "/" + part : part;
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Unexpected link " + p);
  }
  return file;
};
const md = (file) => readFileSync(safe(file), "utf8");
const pending = safe(".release-notes/" + app);
const run = (...args) => execFileSync("changeset", args, { stdio: "inherit" });
if (action === "entry") {
  const category = o.category ?? "Changed";
  if (
    !categories.includes(category) ||
    !o.message?.trim() ||
    /[\r\n]/.test(o.message)
  )
    throw Error(
      "Supply a one-line --message and optional --category Added|Changed|Fixed|Removed|Security",
    );
  if (o.package) {
    if (
      !matches(o.package, /^(?:@[a-z0-9_-]+\/)?[a-z0-9][\w.-]*$/) ||
      !["patch", "minor", "major"].includes(o.bump)
    )
      throw Error("Supply a valid --package and --bump");
    const packages = [root];
    for (const dir of ["apps", "packages"])
      if (existsSync(dir))
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const file = dir + "/" + entry.name + "/package.json";
          if (entry.isDirectory() && existsSync(file))
            packages.push(JSON.parse(md(file)));
        }
    if (!packages.some((p) => p.name === o.package && !p.private))
      throw Error("Expected a publishable workspace package");
  }
  const key = crypto.randomUUID();
  const body = category + ": " + o.message.trim() + "\n";
  if (o.package) {
    mkdirSync(safe(".changeset"), { recursive: true });
    writeFileSync(
      ".changeset/" + key + ".md",
      '---\n"' + o.package + '": ' + o.bump + "\n---\n\n" + body,
      { flag: "wx" },
    );
  }
  if (!o.package || o.app) {
    mkdirSync(pending, { recursive: true });
    writeFileSync(
      pending + "/" + key + ".md",
      '---\n"' + app + '": patch\n---\n\n' + body,
      { flag: "wx" },
    );
  }
  console.log("Recorded", key);
} else if (action === "version") {
  if (!o.package && o.app) throw Error("Use release:notes for app versions");
  run("version");
} else if (action === "preview" || action === "notes") {
  if (o.package) {
    if (action !== "preview") throw Error("Use release:version for packages");
    run("status");
    process.exit(0);
  }
  if (
    !matches(
      version,
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-zA-Z0-9.-]+)?$/,
    )
  )
    throw Error("Supply --version X.Y.Z");
  const log = safe("docs/releases/" + app + "/" + version + ".md");
  if (existsSync(log)) throw Error("Release already exists " + log);
  const buckets = new Map(categories.map((n) => [n, []]));
  const used = [];
  if (existsSync(pending))
    for (const file of readdirSync(pending).sort()) {
      if (!file.endsWith(".md")) continue;
      const f = pending + "/" + file;
      const [header, body] = md(f).replaceAll("\r", "").split("\n---\n");
      if (header !== '---\n"' + app + '": patch' || !body?.trim())
        throw Error("Unexpected entry " + f);
      const match = body
        .trim()
        .match(/^(Added|Changed|Fixed|Removed|Security): (.+)$/);
      if (!match) throw Error("Review entry " + f);
      buckets.get(match[1]).push("- " + match[2]);
      used.push(f);
    }
  if (!used.length) throw Error("No pending notes for " + app);
  const title = app + " " + version;
  const content =
    "# " +
    title +
    "\n\n" +
    new Date().toISOString().slice(0, 10) +
    "\n\n" +
    [...buckets]
      .filter(([, items]) => items.length)
      .map(([name, items]) => "## " + name + "\n\n" + items.join("\n"))
      .join("\n\n") +
    "\n";
  const index = safe("CHANGELOG.md");
  const old = existsSync(index) ? md(index) : "# Changelog\n";
  const link = "- [" + title + "](" + log + ")";
  const updated =
    "# Changelog\n\n" + link + "\n" + old.replace(/^# Changelog\n+/, "");
  console.log(content, link);
  if (action === "notes") {
    mkdirSync("docs/releases/" + app, { recursive: true });
    writeFileSync(log, content, { flag: "wx" });
    writeFileSync(index, updated);
    for (const f of used) unlinkSync(f);
  }
} else throw Error("Choose entry, preview, notes or version");
