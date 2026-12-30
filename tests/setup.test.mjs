import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/setup-project.mjs", import.meta.url));
function sandbox(t) {
  const home = mkdtempSync(path.join(tmpdir(), "next-toolkit-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, "demo");
  mkdirSync(root);
  const run = (...args) =>
    spawnSync(process.execPath, [bin, ...args], {
      cwd: root,
      env: { ...process.env, HOME: home },
      encoding: "utf8",
    });
  const ok = (...args) => {
    const r = run(...args);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r.stdout;
  };
  return {
    home,
    root,
    run,
    ok,
    read: (f) => readFileSync(path.join(root, f), "utf8"),
  };
}
const choice = ["--layout", "next", "--db", "none"];
const apply = ["--apply", "--no-install"];
test("empty child under a parent Git root stays isolated, preview is read-only and repeat does nothing", (t) => {
  const { root, home, read, ok } = sandbox(t);
  spawnSync("git", ["init", "-q"], { cwd: home });
  const before = readdirSync(home);
  assert.match(ok(...choice), /package.json/);
  assert.deepEqual(readdirSync(root), []);
  ok(...choice, ...apply);
  assert.deepEqual(readdirSync(home), before);
  assert.equal(JSON.parse(read("package.json")).name, "demo");
  assert.ok(existsSync(root + "/.git"));
  assert.match(ok("update", ...apply), /No changes/);
  assert.equal(existsSync(root + "/src/lib/db"), false);
});
test("audit never runs scripts or overwrites custom tools", (t) => {
  const { root, ok, read } = sandbox(t);
  const manifest = {
    name: "custom",
    scripts: { test: "vitest run", prepare: "touch SHOULD_NOT_RUN" },
    devDependencies: { vitest: "3.0.0" },
    dependencies: { next: "16.5.3" },
  };
  writeFileSync(root + "/package.json", JSON.stringify(manifest));
  writeFileSync(root + "/AGENTS.md", "Keep me");
  ok("audit");
  assert.deepEqual(readdirSync(root).sort(), ["AGENTS.md", "package.json"]);
  ok(...apply);
  assert.equal(read("AGENTS.md"), "Keep me");
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts.test, "vitest run");
  assert.equal(pkg.devDependencies.jest, undefined);
  assert.equal(existsSync(root + "/SHOULD_NOT_RUN"), false);
});
test("reject a symlinked destination without touching its target", (t) => {
  const { root, run, home } = sandbox(t);
  symlinkSync(home, root + "/.github");
  assert.notEqual(run(...choice, ...apply).status, 0);
  assert.equal(existsSync(home + "/workflows"), false);
  assert.equal(existsSync(root + "/package.json"), false);
});
test("local changes, stale previews, and installation are isolated", (t) => {
  const { home, root, run, ok, read } = sandbox(t);
  const token = ok(...choice).match(/Preview ([a-f0-9]{64})/)[1];
  writeFileSync(root + "/.gitignore", "my file");
  assert.notEqual(run(...choice, ...apply, "--expect", token).status, 0);
  assert.equal(existsSync(root + "/package.json"), false);
  ok(...choice, ...apply);
  writeFileSync(root + "/AGENTS.md", "custom");
  assert.match(ok("update", ...apply), /Preserve AGENTS.md/);
  assert.equal(read("AGENTS.md"), "custom");
  ok("install", "--apply");
  assert.match(ok("install", "--apply"), /No changes/);
  assert.ok(existsSync(home + "/.agents/skills/setup-project/SKILL.md"));
  assert.ok(existsSync(home + "/.codex/skills/setup-project/SKILL.md"));
  assert.ok(existsSync(home + "/.claude/skills/setup-project/SKILL.md"));
});
test("existing npm app keeps its workflow and can add a database later", (t) => {
  const { root, ok, read } = sandbox(t);
  writeFileSync(
    root + "/package.json",
    JSON.stringify({
      name: "custom",
      scripts: { build: "next build" },
      dependencies: { next: "16.5.3" },
    }),
  );
  writeFileSync(root + "/package-lock.json", "{}");
  writeFileSync(root + "/.gitignore", "custom\n");
  ok(...apply);
  assert.match(read(".gitignore"), /^custom\n/);
  assert.match(read(".gitignore"), /\.evidence/);
  assert.doesNotMatch(read(".github/workflows/ci.yml"), /pnpm /);
  ok("update", "--db", "mongo", ...apply);
  assert.ok(JSON.parse(read("package.json")).dependencies.mongoose);
  assert.match(ok("update"), /No changes/);
});
test("explicit migration keeps original Vitest script accessible", (t) => {
  const { root, ok, read } = sandbox(t);
  writeFileSync(
    root + "/package.json",
    JSON.stringify({
      name: "custom",
      scripts: { test: "vitest run" },
      devDependencies: { vitest: "3.1.0" },
      dependencies: { next: "16.5.3" },
    }),
  );
  mkdirSync(root + "/tests/unit", { recursive: true });
  writeFileSync(
    root + "/tests/unit/sum.test.js",
    "import { expect, test } from 'vitest'\ntest('sum',()=>expect(2+2).toBe(4))",
  );
  ok(...apply);
  ok("update", "--migrate", "vitest-to-jest", ...apply);
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts.test, /jest/);
  assert.equal(pkg.scripts["test:vitest"], "vitest run --globals");
  assert.doesNotMatch(read("tests/unit/sum.test.js"), /from 'vitest'/);
  assert.match(ok("update"), /No changes/);
});
test("agent install will not overwrite an existing launcher", (t) => {
  const { home, run } = sandbox(t);
  mkdirSync(home + "/.local/bin", { recursive: true });
  writeFileSync(home + "/.local/bin/setup-project", "custom");
  assert.notEqual(run("install", "--apply").status, 0);
  assert.equal(
    readFileSync(home + "/.local/bin/setup-project", "utf8"),
    "custom",
  );
  assert.equal(existsSync(home + "/.claude/skills/setup-project"), false);
});
test("keeps a new folder independent and identifies standalone pnpm projects", (t) => {
  const { root, home, ok } = sandbox(t);
  writeFileSync(
    home + "/package.json",
    JSON.stringify({ name: "parent", workspaces: ["apps/*"] }),
  );
  assert.match(ok(...choice), new RegExp(root + " •"));
  writeFileSync(
    root + "/package.json",
    JSON.stringify({ dependencies: { next: "16.5.3" } }),
  );
  writeFileSync(root + "/pnpm-workspace.yaml", "allowBuilds:\n  sharp: true\n");
  assert.match(ok("audit"), /• next •/);
});
test("workspace preview identifies additions without disclosing existing manifest values", (t) => {
  const { root, ok, run } = sandbox(t);
  mkdirSync(root + "/apps/web", { recursive: true });
  writeFileSync(
    root + "/package.json",
    JSON.stringify({
      workspaces: ["apps/*"],
      scripts: { dev: "private-value" },
    }),
  );
  writeFileSync(
    root + "/apps/web/package.json",
    JSON.stringify({ dependencies: { next: "16.5.3" } }),
  );
  const preview = ok("--dir", root + "/apps/web", "--diff");
  assert.match(preview, /Workspace apps\/web/);
  assert.doesNotMatch(preview, /private-value/);
  assert.match(preview, /--dir .*--apply --expect/);
  writeFileSync(root + "/yarn.lock", "");
  writeFileSync(root + "/pnpm-lock.yaml", "");
  assert.notEqual(run(...apply).status, 0);
});
test("existing alternative tooling, hooks, CI and non-Next projects are protected", (t) => {
  const { root, ok, run, read } = sandbox(t);
  writeFileSync(root + "/package.json", "{}");
  assert.notEqual(run(...apply).status, 0);
  mkdirSync(root + "/.github/workflows", { recursive: true });
  writeFileSync(root + "/.github/workflows/custom.yml", "name: custom\n");
  writeFileSync(root + "/biome.json", "{}");
  writeFileSync(
    root + "/package.json",
    JSON.stringify({
      dependencies: { next: "16.5.3" },
      scripts: { prepare: "custom-setup", typecheck: "tsc", test: "bun test" },
      packageManager: "bun@1.3.0",
    }),
  );
  ok(...apply);
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.scripts.test, "bun test");
  assert.equal(pkg.scripts.prepare, "custom-setup");
  assert.match(pkg.scripts.verify, / typecheck /);
  for (const f of [
    ".github/workflows/ci.yml",
    ".husky/pre-commit",
    "eslint.config.mjs",
    ".prettierrc.json",
    "jest.config.mjs",
  ])
    assert.equal(existsSync(root + "/" + f), false);
  assert.equal(read(".github/workflows/custom.yml"), "name: custom\n");
});
test("deployment output matches the app root and remains opt-in", (t) => {
  for (const layout of ["next", "turbo"])
    for (const deploy of ["vercel", "docker", "railway", "cloud-run"]) {
      const { ok, read, root } = sandbox(t);
      const prefix = layout === "next" ? "" : "apps/web/";
      ok("--layout", layout, "--db", "none", "--deploy", deploy, ...apply);
      if (deploy === "vercel")
        assert.equal(
          JSON.parse(read(prefix + "vercel.json")).framework,
          "nextjs",
        );
      else {
        assert.ok(read("Dockerfile").includes('"' + prefix + 'server.js"'));
        assert.ok(read("Dockerfile").includes("USER node"));
        assert.ok(read(".dockerignore").includes(".env"));
        if (deploy === "railway")
          assert.match(read("railway.toml"), /healthcheckPath = "\/"/);
        if (deploy === "cloud-run")
          assert.match(read("cloudbuild.yaml"), /_DEPLOY: "false"/);
      }
      assert.equal(existsSync(root + "/.github/workflows/deploy.yml"), false);
      assert.match(ok("update"), /No changes/);
    }
});

test("a second update preserves edits to a toolkit-created ignore file", (t) => {
  const { root, read, ok } = sandbox(t);
  ok(...choice, ...apply);
  const custom = read(".gitignore") + "personal-draft/\n";
  writeFileSync(root + "/.gitignore", custom);
  ok("update", ...apply);
  ok("update", ...apply);
  assert.equal(read(".gitignore"), custom);
});

test("an explicit choice needed to skip installation cannot be silently dropped", (t) => {
  const { ok, run } = sandbox(t);
  const hash = ok(...choice, "--no-install").match(/Preview ([a-f0-9]{64})/)[1];
  const current = ok(...choice).match(/Preview ([a-f0-9]{64})/)[1];
  assert.notEqual(hash, current);
  assert.notEqual(run(...choice, ...apply, "--expect", current).status, 0);
});

test("Python is opt-in and shares each layout's selected database", (t) => {
  const drivers = { none: "", postgres: "psycopg", mongo: "pymongo", supabase: "supabase" };
  for (const layout of ["next", "turbo"]) {
    for (const [db, driver] of Object.entries(drivers)) {
      const { root, read, ok } = sandbox(t);
      const opts = ["--layout", layout, "--db", db, "--backend", "python", "--no-install"];
      const preview = ok(...opts);
      assert.match(preview, /--backend python --no-install --apply --expect/);
      assert.deepEqual(readdirSync(root), []);
      const token = preview.match(/Preview ([a-f0-9]{64})/)[1];
      ok(...opts, "--apply", "--expect", token);
      const state = JSON.parse(read(".project-toolkit.json"));
      assert.equal(state.backend, "python");
      assert.equal(state.db, db);
      const { scripts } = JSON.parse(read("package.json"));
      assert.match(scripts.verify, / test:backend /);
      assert.equal(!!scripts["test:db"], !!driver);
      for (const client of [".agents", ".claude"]) {
        for (const skill of ["backend", "database", "python-backend"])
          assert.ok(read(client + "/skills/" + skill + "/SKILL.md").includes("name: " + skill));
      }
      assert.match(read(".gitignore"), /\.venv\//);
      assert.equal(existsSync(root + "/services/backend/database.py"), !!driver);
      const check = spawnSync("python3", ["-B", "-c",
        'import tomllib,sys; p=tomllib.load(open("services/backend/pyproject.toml","rb")); ' +
        'deps=p["project"]["dependencies"]; assert len(deps)==bool(sys.argv[1]); ' +
        'assert not deps or deps[0].startswith(sys.argv[1])', driver],
        { cwd: root, encoding: "utf8" });
      assert.equal(check.status, 0, check.stderr);
      const [cmd, ...args] = scripts["test:backend"].split(" ");
      const tests = spawnSync(cmd, args, { cwd: root, encoding: "utf8" });
      assert.equal(tests.status, 0, tests.stderr);
      assert.match(tests.stderr, driver ? /Ran 4 tests/ : /Ran 2 tests/);
      assert.match(ok("audit"), /No changes/);
    }
  }
});

test("backend updates preserve edits and reject conflicting choices and stale previews", (t) => {
  const { root, read, run, ok } = sandbox(t);
  const hash = ok(...choice, "--no-install").match(/Preview ([a-f0-9]{64})/)[1];
  assert.notEqual(run(...choice, ...apply, "--backend", "python", "--expect", hash).status, 0);
  assert.notEqual(run(...choice, ...apply, "--backend", "unknown").status, 0);
  ok(...choice, ...apply);
  assert.equal(existsSync(root + "/services"), false);
  assert.equal(existsSync(root + "/.agents/skills/python-backend"), false);
  ok("update", "--backend", "python", ...apply);
  writeFileSync(root + "/services/backend/notes.py", "# custom\n");
  ok("update", "--db", "mongo", ...apply);
  assert.match(read("services/backend/database.py"), /MONGODB_URI/);
  assert.match(ok("update", ...apply), /Preserve services\/backend\/notes.py[\s\S]*No changes/);
  assert.equal(read("services/backend/notes.py"), "# custom\n");
  assert.notEqual(run("update", "--backend", "none", ...apply).status, 0);
  assert.notEqual(run("update", "--db", "postgres", ...apply).status, 0);
});

test("an existing Python service is left alone", (t) => {
  const { root, read, run, ok } = sandbox(t);
  writeFileSync(root + "/package.json", JSON.stringify({ dependencies: { next: "16" } }));
  mkdirSync(root + "/services/backend", { recursive: true });
  writeFileSync(root + "/services/backend/pyproject.toml", "# custom");
  assert.notEqual(run("--backend", "python", ...apply).status, 0);
  assert.equal(existsSync(root + "/.project-toolkit.json"), false);
  ok(...apply);
  assert.equal(read("services/backend/pyproject.toml"), "# custom");
  assert.equal(existsSync(root + "/services/backend/notes.py"), false);
});

test("doctor recognizes the former launcher link and reports Python edits without executing project code", (t) => {
  const { root, home, ok } = sandbox(t);
  mkdirSync(home + "/.local/bin", { recursive: true });
  symlinkSync(bin, home + "/.local/bin/setup-project");
  assert.match(ok("install", "--apply"), /ready .local\/bin\/setup-project/);
  ok(...choice, "--backend", "python", ...apply);
  writeFileSync(root + "/services/backend/notes.py", "# local changes\n");
  const doctor = spawnSync(process.execPath, [bin, "doctor"], {
    cwd: root,
    env: { ...process.env, HOME: home, PATH: "" },
    encoding: "utf8",
  });
  assert.equal(doctor.status, 1);
  assert.match(doctor.stdout, /OK .local\/bin\/setup-project/);
  assert.match(doctor.stdout, /MISSING python3/);
  assert.match(doctor.stdout, /Local edit services\/backend\/notes.py/);
  assert.match(ok("audit"), /Preserve services\/backend\/notes.py/);
});
