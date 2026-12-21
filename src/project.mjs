import { layout, tools, template } from "./layout.mjs";
import { kit, files, read, plan, hash } from "./plan.mjs";
import path from "node:path";
import { existsSync, globSync } from "node:fs";
import { database, deploy } from "./options.mjs";

export function project(ctx, options) {
  const { root, state, pkg, manager, fresh, deps, entries } = ctx;
  const original = state?.created ?? fresh;
  const mode = options.layout ?? state?.layout ?? ctx.layout;
  const turbo = mode === "turbo";
  if (!["next", "turbo"].includes(mode)) throw Error("Choose next or turbo");
  if (!fresh && mode !== (state?.layout ?? ctx.layout))
    throw Error("Layout changes require a separate migration");
  const db = options.db ?? state?.db ?? ctx.databases[0] ?? "none";
  const hosting = options.deploy ?? state?.deploy ?? "none";
  if (
    !["postgres", "mongo", "supabase", "none"].includes(db) ||
    !["none", "vercel", "docker", "railway", "cloud-run"].includes(hosting)
  )
    throw Error("Unsupported database or deployment choice");
  const name =
    state?.name ??
    (options.name ?? path.basename(root))
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  if (!name || !/^[-a-z0-9]+$/.test(name)) throw Error("Set a valid --name");
  const base = original ? layout(name, turbo) : { out: {}, pkg: {} };
  const out = base.out,
    common = template("common");
  const groups = new Set(state?.groups ?? []);
  const has = (re) => entries.some((e) => re.test(e));
  const scripts = pkg.scripts ?? {};
  const hasRunner = (dep, task) =>
    ctx.workspaces.some((w) => w.deps[dep] || w.scripts[task]);
  const migrations = [];
  if (!state) {
    for (const [key, skip] of Object.entries({
      jest:
        hasRunner("vitest", "test") ||
        hasRunner("jest", "test") ||
        scripts.test ||
        deps.vitest ||
        deps.jest ||
        has(/^jest[.]/) ||
        manager === "bun",
      playwright:
        hasRunner("@playwright/test", "test:e2e") ||
        scripts["test:e2e"] ||
        deps["@playwright/test"] ||
        has(/^playwright[.]/),
      hooks: scripts.prepare || has(/^\.husky$|^lefthook/),
      prettier: scripts.format || deps.prettier || has(/biome|prettier/),
      eslint: scripts.lint || deps.eslint || has(/biome|eslint/),
      changesets: has(/^\.changeset$/) || deps["@changesets/cli"],
      ci: readableDirectory(root, ".github/workflows"),
    }))
      if (original || !skip) groups.add(key);
  }
  if (!original && deps.vitest && !state?.migrated && !options.migrate)
    migrations.push(
      "Vitest → Jest: adapt setup files, aliases, mocks and CI together",
    );
  if (has(/biome/))
    migrations.push(
      "Biome → ESLint and Prettier: compare lint rules, format and staged hooks",
    );
  if (!original && has(/lefthook/))
    migrations.push(
      "Keep existing hooks. Review lint-staged and commitlint before replacing them.",
    );
  if (!original && manager !== "pnpm")
    migrations.push(
      manager +
        " → pnpm: regenerate the lockfile and review workspace references and CI",
    );
  const manageDb =
    state?.manageDb || original || (!ctx.databases.length && db !== "none");
  if (
    !original &&
    ctx.databases.length &&
    options.db &&
    !ctx.databases.includes(db)
  )
    throw Error("Preserve existing database. Select a separate migration.");
  if (state?.manageDb && db !== state.db && state.db !== "none")
    throw Error("Changing database requires a separate migration");
  if (state?.deploy && state.deploy !== "none" && hosting !== state.deploy)
    throw Error("Review deployment replacement separately");
  if (options.migrate) {
    if (
      options.migrate !== "vitest-to-jest" ||
      !deps.vitest ||
      !/^vitest( run)?$/.test(scripts.test) ||
      groups.has("jest") ||
      scripts["test:vitest"]
    )
      throw Error(
        "Only a simple Vitest script can migrate automatically. Review custom runners manually.",
      );
    if (has(/^vite(st)?\.config|^jest\.config/) || turbo)
      throw Error(
        "Custom runners and aliases need a separate reviewed migration.",
      );
    ctx.migrate = true;
    groups.add("jest");
  }
  const choices = {
    name,
    created: original,
    layout: mode,
    db,
    deploy: hosting,
    manageDb,
    groups: [...groups],
    migrated: !!(state?.migrated || ctx.migrate),
  };
  const add = {},
    commands = {};

  const runTasks = (tasks) => "node scripts/run.mjs " + tasks;
  const patch = { scripts: commands, devDependencies: add };
  const extra = (group) => Object.assign(add, tools[group]);
  const omit = (...paths) => {
    for (const p of paths) delete common[p];
  };
  if (groups.has("hooks")) {
    extra("hooks");
    commands.prepare = "husky";
    commands.commit = "cz";
    patch.config = { commitizen: { path: "cz-conventional-changelog" } };
    for (const hook of ["pre-commit", "commit-msg"])
      common[".husky/" + hook] = common[".husky/" + hook].replace(
        "pnpm exec",
        manager === "npm"
          ? "npx --no-install"
          : manager === "bun"
            ? "bun x"
            : manager === "yarn"
              ? "yarn"
              : "pnpm exec",
      );
  } else
    omit(
      ".husky/pre-commit",
      ".husky/commit-msg",
      "commitlint.config.mjs",
      ".lintstagedrc.json",
    );
  const source = original
    ? turbo
      ? '"{apps,packages}/*/src/**/*.{ts,tsx,css}"'
      : '"src/**/*.{ts,tsx,css}"'
    : '"**/*.{ts,tsx,css}"';
  if (groups.has("prettier")) {
    extra("prettier");
    commands.format = "prettier --write " + source;
    commands["format:check"] = "prettier --check " + source;
  } else omit(".prettierrc.json", ".prettierignore");
  if (groups.has("eslint")) {
    extra("eslint");
    if (!original)
      out["eslint.config.mjs"] = template("next")["eslint.config.mjs"];
    if (!original) commands.lint = "eslint .";
  }
  if (groups.has("jest")) {
    extra("jest");
    commands.test = "jest --runInBand";
    if (ctx.migrate) commands["test:vitest"] = scripts.test + " --globals";
    commands["test:coverage"] =
      "jest --runInBand --coverage --coverageReporters=json-summary --coverageReporters=text && node scripts/ci/coverage.mjs";
    if (choices.migrated) omit("tests/unit/button.test.tsx");
    else if (!original)
      common["tests/unit/button.test.tsx"] =
        'test("test environment is ready", () => { expect(document.body).toBeDefined() })\n';
    else if (turbo)
      common["tests/unit/button.test.tsx"] = common[
        "tests/unit/button.test.tsx"
      ].replace("@/components/ui/button", "@repo/ui/components/button");
  } else
    omit(
      "jest.config.mjs",
      "tests/jest.setup.cjs",
      "tests/unit/button.test.tsx",
    );
  if (groups.has("playwright")) {
    extra("playwright");
    commands["test:e2e"] = "playwright test";
    commands["test:a11y"] = "playwright test --grep @a11y";
    if (!original)
      common["tests/e2e/home.spec.ts"] =
        `import {test,expect} from "@playwright/test";\nimport AxeBuilder from "@axe-core/playwright";\ntest("@a11y homepage", async ({page})=>{const response=await page.goto(process.env.E2E_PATH || "/");expect(response?.ok()).toBe(true); await expect(page.locator("body")).toBeVisible();expect((await new AxeBuilder({page}).analyze()).violations).toEqual([])})\n`;
    const route = state?.route ?? (!original ? readRoute(root, entries) : "/");
    choices.route = route;
    common["playwright.config.ts"] = common["playwright.config.ts"].replace(
      'E2E_PATH || "/"',
      "E2E_PATH || " + JSON.stringify(route),
    );
    common[turbo ? "packages/e2e/home.pw.ts" : "tests/e2e/home.pw.ts"] = common[
      "tests/e2e/home.spec.ts"
    ].replace('E2E_PATH || "/"', "E2E_PATH || " + JSON.stringify(route));
    omit("tests/e2e/home.spec.ts");
  } else omit("playwright.config.ts", "tests/e2e/home.spec.ts");
  if (groups.has("changesets")) {
    extra("changesets");
    commands.changeset = "changeset";
  } else omit(".changeset/config.json");
  const workflow = ".github/workflows/ci.yml";
  if (!groups.has("ci")) omit(workflow);
  else {
    let ci = common[workflow];
    if (!groups.has("jest"))
      ci = ci.replace("      - run: pnpm run test:coverage\n", "");
    if (!groups.has("playwright"))
      ci = ci.replace(
        /      - run: pnpm exec playwright[^]*?(?=      - name: Check secrets)/,
        scripts["test:e2e"] ? "      - run: pnpm run test:e2e\n" : "",
      );
    if (!groups.has("hooks")) ci = ci.replace(/.*pnpm exec commitlint.*\n/, "");
    if (manager !== "pnpm") {
      const install = {
        npm: "npm ci",
        bun: "bun install --frozen-lockfile",
        yarn: "yarn install --immutable",
      };
      ci = ci
        .replace(
          "      - run: npm install -g pnpm@12.29.0\n",
          manager === "npm"
            ? ""
            : "      - run: npm install -g " +
                (manager === "bun" ? "bun" : "corepack && corepack enable") +
                "\n",
        )
        .replace("pnpm install --frozen-lockfile", install[manager])
        .replaceAll(
          "pnpm exec",
          manager === "npm"
            ? "npx --no-install"
            : manager === "bun"
              ? "bun x"
              : "yarn",
        )
        .replaceAll("pnpm run", manager + " run");
    }
    common[workflow] = ci;
  }
  if (!original) {
    omit(".nvmrc", "tests/coverage-baseline.json");
    if (has(/biome/) && groups.has("hooks"))
      common[".lintstagedrc.json"] = {
        "*.{js,jsx,ts,tsx,json,css}": "biome check --write",
      };
    else if (!groups.has("prettier") && groups.has("hooks"))
      common[".lintstagedrc.json"] = { "*.{js,jsx,ts,tsx}": "eslint --fix" };
    if (!scripts.typecheck && !scripts["check-types"] && deps.typescript)
      commands["check-types"] = "tsc --noEmit";
    for (const key of Object.keys(add)) if (deps[key]) delete add[key];
  }
  Object.assign(out, common);
  for (const [key, value] of Object.entries(files(kit + "skills/"))) {
    if (key.startsWith("setup-project/")) continue;
    out[".agents/skills/" + key] = value;
    out[".claude/skills/" + key] = value;
  }
  Object.assign(commands, {
    verify: runTasks(
      (scripts.typecheck && !scripts["check-types"]
        ? "typecheck"
        : "check-types") + " lint format:check test build",
    ),
    "pre-pr": runTasks("verify test:db test:e2e security:scan"),
    "security:scan": "node scripts/security-scan.mjs",
    "evidence:capture": "node scripts/evidence.mjs capture",
    "evidence:publish": "node scripts/evidence.mjs publish",
    "release:notes": "node scripts/release.mjs notes",
    "release:preview": "node scripts/release.mjs preview",
    "release:version": "node scripts/release.mjs version",
    "release:entry": "node scripts/release.mjs entry",
  });
  if (manageDb && db !== "none") database(out, patch, db, turbo, name);
  if (hosting !== "none") {
    if (
      !original &&
      turbo &&
      !ctx.workspaces.some((w) => w.dir === "apps/web" && w.next)
    )
      throw Error(
        "Adapt hosting to the existing app root before adding a deployment template",
      );
    if (!original && hosting !== "vercel" && manager !== "pnpm")
      throw Error(
        "Container templates require pnpm. Keep the existing lockfile and adapt the Dockerfile separately.",
      );
    deploy(out, hosting, turbo);
    if (!original && hosting === "vercel")
      out[turbo ? "apps/web/vercel.json" : "vercel.json"] = {
        framework: "nextjs",
      };
    const appDir = turbo ? "apps/web/" : "";
    const configPath = ["next.config.mjs", "next.config.ts", "next.config.js"]
      .map((file) => appDir + file)
      .find((file) => existsSync(path.join(root, file)));
    if (
      !original &&
      hosting !== "vercel" &&
      !/output\s*:\s*['"]standalone/.test(
        configPath ? read(root, configPath) : "",
      )
    )
      ctx.conflicts.push(
        "Configure Next.js standalone output for the container build first.",
      );
  }
  if (original) {
    if (turbo) out["eslint.config.mjs"] = out["apps/web/eslint.config.mjs"];
    for (const [key, values] of Object.entries(patch))
      Object.assign((base.pkg[key] ??= {}), values);
    if (fresh) out["package.json"] = base.pkg;
    else
      for (const [key, value] of Object.entries(base.pkg))
        if (
          ["devDependencies", "dependencies", "scripts", "config"].includes(key)
        )
          patch[key] = value;
  }
  const result = plan(ctx, choices, out, fresh ? {} : patch);
  if (ctx.migrate) {
    const converted = [];
    for (const sub of ["src", "tests"]) {
      if (!existsSync(root + "/" + sub)) continue;
      for (const file of globSync("**/*.{test,spec}.{js,ts,jsx,tsx}", {
        cwd: root + "/" + sub,
      })) {
        const rel = sub + "/" + file,
          old = read(root, rel);
        if (
          !/^(src\/|tests\/unit\/).*\.test\.[jt]sx?$/.test(rel) ||
          /\bvi\.|@vitest|vitest\//.test(old)
        )
          throw Error("Review custom migration for " + rel);
        const content = old.replace(
          /^import\s*\{([\w\s,]+)\}\s*from\s*['"]vitest['"];?/gm,
          (line, names) =>
            names
              .split(",")
              .every((n) =>
                /^(test|it|expect|describe|beforeEach|afterEach|beforeAll|afterAll)?$/.test(
                  n.trim(),
                ),
              )
              ? ""
              : line,
        );
        if (content.includes("vitest"))
          throw Error("Unmapped Vitest usage in " + rel);
        if (content !== old) converted.push({ file: rel, old, content });
      }
    }
    if (!converted.length) throw Error("No compatible Vitest tests found");
    result.changes.push(...converted);
    result.signature = hash(result.signature + JSON.stringify(converted));
  }
  result.signature = hash(
    result.signature + (options["no-install"] ? "files" : "install"),
  );
  return { ...result, choices, migrations };
}
function readRoute(root, entries) {
  const cfg = entries.find((e) => /^next\.config\.[mc]?[jt]s$/.test(e));
  return cfg
    ? (read(root, cfg).match(/basePath\s*:\s*["'](\/[\w/-]*)["']/)?.[1] ?? "/")
    : "/";
}
function readableDirectory(root, dir) {
  return existsSync(path.join(root, dir));
}
