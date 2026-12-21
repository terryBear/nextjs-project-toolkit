import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function fixture(t) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "scripts-test-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const project = (file) => join(cwd, file);
  const run = (name, ...args) =>
    spawnSync(
      process.execPath,
      [resolve("templates/common/scripts/" + name + ".mjs"), ...args],
      { cwd, encoding: "utf8" },
    );
  fs.writeFileSync(project("package.json"), '{"name":"app","private":true}');
  fs.writeFileSync(
    project(".project-toolkit.json"),
    '{"name":"app","layout":"next"}',
  );
  return { cwd, project, run };
}
test("manual release only consumes app entry, never overwrites a log", (t) => {
  const { project: p, run } = fixture(t);
  fs.mkdirSync(p("packages/lib"), { recursive: true });
  fs.writeFileSync(
    p("packages/lib/package.json"),
    '{"name":"@demo/lib","private":false}',
  );
  const entry = run(
    "release",
    "entry",
    "--app",
    "app",
    "--package",
    "@demo/lib",
    "--bump",
    "minor",
    "--message",
    "Improved keyboard navigation",
  );
  assert.equal(entry.status, 0, entry.stderr);
  const version = ["--version", "1.1.0"];
  assert.equal(run("release", "preview", ...version).status, 0);
  assert.equal(fs.existsSync(p("CHANGELOG.md")), false);
  assert.equal(run("release", "notes", ...version).status, 0);
  assert.ok(
    fs
      .readFileSync(p("CHANGELOG.md"), "utf8")
      .includes("docs/releases/app/1.1.0.md"),
  );
  assert.equal(fs.readdirSync(p(".changeset")).length, 1);
  assert.equal(fs.readdirSync(p(".release-notes/app")).length, 0);
  assert.notEqual(run("release", "notes", ...version).status, 0);
  assert.notEqual(
    run("release", "entry", "--app", "../outside", "--message", "Bad").status,
    0,
  );
});
test("coverage ratchet rejects a drop", (t) => {
  const { project: p, run } = fixture(t);
  fs.mkdirSync(p("coverage"));
  fs.mkdirSync(p("tests"));
  const total = Object.fromEntries(
    ["lines", "branches", "functions", "statements"].map((k) => [
      k,
      { pct: 75 },
    ]),
  );
  fs.writeFileSync(
    p("coverage/coverage-summary.json"),
    JSON.stringify({ total }),
  );
  assert.equal(run("ci/coverage").status, 0);
  fs.writeFileSync(p("tests/coverage-baseline.json"), '{"lines":80}');
  assert.notEqual(run("ci/coverage").status, 0);
});
test("evidence refuses nonlocal capture and missing review", (t) => {
  const { run } = fixture(t);
  const r = run(
    "evidence",
    "capture",
    "--before",
    "https://example.invalid",
    "--after",
    "http://localhost:3030",
    "--synthetic",
  );
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /local HTTP/);
  assert.notEqual(run("evidence", "publish").status, 0);
});
test("isolated database rejects an invalid invocation before connecting", (t) => {
  const { cwd } = fixture(t);
  assert.notEqual(
    spawnSync(
      process.execPath,
      [resolve("templates/database/local.mjs"), "seed"],
      { cwd },
    ).status,
    0,
  );
});

test("PR checks require tests and a release decision for changed source", (t) => {
  const { cwd, project: p, run } = fixture(t);
  const git = (...args) => {
    const out = spawnSync(
      "git",
      [
        "-c",
        "user.name=Toolkit Test",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    );
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  git("init", "-q", "-b", "main");
  git("add", "package.json");
  git("commit", "-qm", "chore: prepare fixture");
  const base = git("rev-parse", "HEAD");
  const commit = (file, body) => {
    fs.mkdirSync(join(p(file), ".."), { recursive: true });
    fs.writeFileSync(p(file), body);
    git("add", file);
    git("commit", "-qm", "test: add fixture");
  };
  commit("src/feature.ts", "export const answer = 42;\n");
  assert.match(run("ci/changed", base).stderr, /regression tests/);
  commit(
    "tests/unit/feature.test.ts",
    "test('answer', () => expect(42).toBe(42))\n",
  );
  assert.match(run("ci/changed", base).stderr, /release impact/);
  commit(
    ".release-notes/app/change.md",
    '---\n"app": patch\n---\n\nChanged: A small feature\n',
  );
  assert.equal(run("ci/changed", base).status, 0);
  commit(".release-notes/app/change.md", "");
  assert.match(run("ci/changed", base).stderr, /malformed changeset/);
});
