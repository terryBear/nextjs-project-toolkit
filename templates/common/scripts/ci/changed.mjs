import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
const base = process.argv[2];
if (!/^[0-9a-f]{40,64}$/.test(base)) throw Error("Expected base commit SHA");
const changed = execFileSync(
  "git",
  ["diff", "--name-only", "-z", base + "...HEAD"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);
const affected = new Set();
const tests = changed.filter(
  (f) => existsSync(f) && /\.(spec|test|pw)\.[jt]sx?$/.test(f),
);
const events = process.env.GITHUB_EVENT_PATH
  ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH))
  : null;
const pr = events?.pull_request;
for (const file of changed) {
  const match = file.match(/^(apps|packages)\/([^/]+)\//);
  affected.add(match ? match[0] : "root");
  if (!existsSync(file)) continue;
  if (
    /^\.(changeset|release-notes)\/.+\.md$/.test(file) &&
    !file.endsWith("README.md")
  ) {
    if (!/^---\r?\n[\s\S]+?\r?\n---\r?\n\s*\S/.test(readFileSync(file, "utf8")))
      throw Error("Empty or malformed changeset " + file);
  }
}
console.log("Affected workspaces", ...affected);
const source = changed.filter(
  (f) =>
    /(^|\/)src\/.*\.[jt]sx?$/.test(f) &&
    !tests.includes(f) &&
    !f.endsWith(".d.ts"),
);
if (
  source.length &&
  !tests.length &&
  !(
    pr?.labels?.some((label) => label.name === "tests:not-needed") &&
    /No tests:\s*\S/i.test(pr.body)
  )
)
  throw Error("Add regression tests or explain a tests:not-needed exemption");
if (
  source.length &&
  !changed.some(
    (f) =>
      existsSync(f) &&
      !f.endsWith("README.md") &&
      /^\.(changeset|release-notes)\/.+\.md$/.test(f),
  ) &&
  !/No changeset:\s*\S/i.test(pr?.body ?? "")
)
  throw Error("Record release impact or state No changeset with a reason");
