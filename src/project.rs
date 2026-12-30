use crate::inspect::{Context, Files, read, templates};
use crate::layout::{layout, merge, replace};
use crate::options::{database, deploy, python};
use crate::plan::{Change, Plan, plan};
use crate::{Options, Result};
use regex::Regex;
use serde_json::{Value, json};
use std::fs;

pub const GROUPS: [&str; 7] = [
    "jest",
    "playwright",
    "hooks",
    "prettier",
    "eslint",
    "changesets",
    "ci",
];
pub const DBS: [&str; 4] = ["none", "postgres", "supabase", "mongo"];
pub const HOSTS: [&str; 5] = ["none", "vercel", "docker", "railway", "cloud-run"];

fn select_groups(ctx: &Context) -> Result<Vec<String>> {
    if let Some(groups) = ctx.state["groups"].as_array() {
        return groups
            .iter()
            .map(|v| {
                v.as_str()
                    .map(str::to_owned)
                    .ok_or_else(|| "Invalid toolkit group".into())
            })
            .collect();
    }
    let has = |name: &str| ctx.entries.iter().any(|e| e.contains(name));
    let starts = |name: &str| ctx.entries.iter().any(|e| e.starts_with(name));
    let runner = |dep: &str, task: &str| {
        !ctx.deps[dep].is_null()
            || !ctx.pkg["scripts"][task].is_null()
            || ctx
                .workspaces
                .iter()
                .any(|w| !w["deps"][dep].is_null() || !w["scripts"][task].is_null())
    };
    let existing = [
        runner("vitest", "test")
            || runner("jest", "test")
            || starts("jest.")
            || ctx.manager == "bun",
        runner("@playwright/test", "test:e2e") || starts("playwright."),
        !ctx.pkg["scripts"]["prepare"].is_null()
            || ctx.entries.iter().any(|e| e == ".husky")
            || starts("lefthook"),
        !ctx.pkg["scripts"]["format"].is_null()
            || !ctx.deps["prettier"].is_null()
            || has("biome")
            || has("prettier"),
        !ctx.pkg["scripts"]["lint"].is_null()
            || !ctx.deps["eslint"].is_null()
            || has("biome")
            || has("eslint"),
        ctx.entries.iter().any(|e| e == ".changeset") || !ctx.deps["@changesets/cli"].is_null(),
        ctx.root.join(".github/workflows").exists(),
    ];
    Ok(GROUPS
        .into_iter()
        .zip(existing)
        .filter(|(_, skip)| ctx.raw.is_none() || !skip)
        .map(|(key, _)| key.to_owned())
        .collect())
}

fn vitest(ctx: &Context, turbo: bool, groups: &[String]) -> Result<Vec<Change>> {
    let scripts = &ctx.pkg["scripts"];
    if ctx.deps["vitest"].is_null()
        || !matches!(scripts["test"].as_str(), Some("vitest" | "vitest run"))
        || groups.iter().any(|g| g == "jest")
        || !scripts["test:vitest"].is_null()
    {
        return Err("Only a simple Vitest script can migrate automatically. Review custom runners manually.".into());
    }
    if turbo
        || ctx.entries.iter().any(|e| {
            ["vite.config", "vitest.config", "jest.config"]
                .iter()
                .any(|p| e.starts_with(p))
        })
    {
        return Err("Custom runners and aliases need a separate reviewed migration.".into());
    }
    let test = Regex::new(r"\.(?:spec|test)\.[jt]sx?$")?;
    let supported = Regex::new(r"^(src/|tests/unit/).*\.test\.[jt]sx?$")?;
    let custom = Regex::new(r"\bvi\.|@vitest|vitest/")?;
    let import = Regex::new(r#"(?m)^import\s*\{([\w\s,]+)\}\s*from\s*['"]vitest['"];?"#)?;
    let mut dirs = vec!["src".to_owned(), "tests".to_owned()];
    let mut changes = vec![];
    while let Some(dir) = dirs.pop() {
        let path = crate::inspect::safe(&ctx.root, &dir)?;
        if !path.exists() {
            continue;
        }
        for e in fs::read_dir(path)? {
            let e = e?;
            let file = format!(
                "{dir}/{}",
                e.file_name().to_str().ok_or("Non-UTF8 test path")?
            );
            if e.file_type()?.is_dir() {
                dirs.push(file);
                continue;
            }
            if !test.is_match(&file) {
                continue;
            }
            let old = read(&ctx.root, &file)?.ok_or("Missing test")?;
            if !supported.is_match(&file) || custom.is_match(&old) {
                return Err(format!("Review custom migration for {file}").into());
            }
            for m in import.captures_iter(&old) {
                if !m[1].split(',').all(|n| {
                    matches!(
                        n.trim(),
                        "" | "test"
                            | "it"
                            | "expect"
                            | "describe"
                            | "beforeEach"
                            | "afterEach"
                            | "beforeAll"
                            | "afterAll"
                    )
                }) {
                    return Err(format!("Unmapped Vitest usage in {file}").into());
                }
            }
            let content = import.replace_all(&old, "").into_owned();
            if content.contains("vitest") {
                return Err(format!("Unmapped Vitest usage in {file}").into());
            }
            if content != old {
                changes.push(Change {
                    file,
                    old: Some(old),
                    content,
                });
            }
        }
    }
    if changes.is_empty() {
        return Err("No compatible Vitest tests found".into());
    }
    changes.sort_by(|a, b| a.file.cmp(&b.file));
    Ok(changes)
}

fn route(ctx: &Context, original: bool) -> Result<String> {
    if let Some(route) = ctx.state["route"].as_str() {
        return Ok(route.into());
    }
    if !original {
        let config = Regex::new(r"^next\.config\.[mc]?[jt]s$")?;
        if let Some(file) = ctx.entries.iter().find(|e| config.is_match(e)) {
            let text = read(&ctx.root, file)?.unwrap_or_default();
            if let Some(m) =
                Regex::new(r#"basePath\s*:\s*["'](/[a-zA-Z0-9_/-]*)["']"#)?.captures(&text)
            {
                return Ok(m[1].to_owned());
            }
        }
    }
    Ok("/".into())
}

fn workflow(
    common: &mut Files,
    ctx: &Context,
    enabled: impl Fn(&str) -> bool,
    exec: &str,
) -> Result<()> {
    let file = ".github/workflows/ci.yml";
    if !enabled("ci") {
        common.shift_remove(file);
        return Ok(());
    }
    let mut ci = common[file].as_str().unwrap().to_owned();
    if !enabled("jest") {
        ci = ci.replace("      - run: pnpm run test:coverage\n", "");
    }
    if !enabled("playwright") {
        let replacement = if ctx.pkg["scripts"]["test:e2e"].is_null() {
            ""
        } else {
            "      - run: pnpm run test:e2e\n"
        };
        let start = ci
            .find("      - run: pnpm exec playwright")
            .ok_or("Missing browser workflow")?;
        let end = ci
            .find("      - name: Check secrets")
            .ok_or("Missing security workflow")?;
        ci.replace_range(start..end, replacement);
    }
    if !enabled("hooks") {
        ci = Regex::new(".*pnpm exec commitlint.*\n")?
            .replace(&ci, "")
            .into_owned();
    }
    let manager = &ctx.manager;
    if manager != "pnpm" {
        let (setup, install) = match manager.as_str() {
            "npm" => ("", "npm ci"),
            "bun" => (
                "      - run: npm install -g bun\n",
                "bun install --frozen-lockfile",
            ),
            _ => (
                "      - run: npm install -g corepack && corepack enable\n",
                "yarn install --immutable",
            ),
        };
        ci = ci
            .replace("      - run: npm install -g pnpm@12.29.0\n", setup)
            .replace("pnpm install --frozen-lockfile", install)
            .replace("pnpm exec", exec)
            .replace("pnpm run", &format!("{manager} run"));
    }
    common[file] = ci.into();
    Ok(())
}

fn tooling(
    ctx: &Context,
    choices: &mut Value,
    out: &mut Files,
    p: &Value,
    migrating: bool,
) -> Result<Value> {
    let original = choices["created"] == true;
    let turbo = choices["layout"] == "turbo";
    let groups = choices["groups"].as_array().unwrap().clone();
    let enabled = |key: &str| groups.iter().any(|g| g == key);
    let scripts = &ctx.pkg["scripts"];
    let mut commands = json!({});
    let mut common = templates("templates/common")?;
    let mut patch = json!({"scripts":{},"devDependencies":{}});
    let exec = match ctx.manager.as_str() {
        "npm" => "npx --no-install",
        "bun" => "bun x",
        "yarn" => "yarn",
        _ => "pnpm exec",
    };
    for (group, files) in [
        (
            "hooks",
            &[
                ".husky/pre-commit",
                ".husky/commit-msg",
                "commitlint.config.mjs",
                ".lintstagedrc.json",
            ][..],
        ),
        ("prettier", &[".prettierrc.json", ".prettierignore"]),
        (
            "jest",
            &[
                "jest.config.mjs",
                "tests/jest.setup.cjs",
                "tests/unit/button.test.tsx",
            ],
        ),
        (
            "playwright",
            &["playwright.config.ts", "tests/e2e/home.spec.ts"],
        ),
        ("changesets", &[".changeset/config.json"]),
    ] {
        if !enabled(group) {
            for file in files {
                common.shift_remove(*file);
            }
        }
    }
    for group in [
        "hooks",
        "prettier",
        "eslint",
        "jest",
        "playwright",
        "changesets",
    ] {
        if enabled(group) {
            for (k, v) in p["tools"][group].as_object().unwrap() {
                if original || ctx.deps[k].is_null() {
                    patch["devDependencies"][k] = v.clone();
                }
            }
        }
    }
    if enabled("hooks") {
        commands["prepare"] = "husky".into();
        commands["commit"] = "cz".into();
        patch["config"] = json!({"commitizen":{"path":"cz-conventional-changelog"}});
        for file in [".husky/pre-commit", ".husky/commit-msg"] {
            replace(&mut common, file, "pnpm exec", exec);
        }
        if !original && ctx.entries.iter().any(|e| e.contains("biome")) {
            common[".lintstagedrc.json"] =
                json!({"*.{js,jsx,ts,tsx,json,css}":"biome check --write"});
        } else if !original && !enabled("prettier") {
            common[".lintstagedrc.json"] = json!({"*.{js,jsx,ts,tsx}":"eslint --fix"});
        }
    }
    if enabled("prettier") {
        let source = if !original {
            "**/*.{ts,tsx,css}"
        } else if turbo {
            "{apps,packages}/*/src/**/*.{ts,tsx,css}"
        } else {
            "src/**/*.{ts,tsx,css}"
        };
        commands["format"] = format!("prettier --write \"{source}\"").into();
        commands["format:check"] = format!("prettier --check \"{source}\"").into();
    }
    if enabled("eslint") && !original {
        out.insert(
            "eslint.config.mjs".into(),
            templates("templates/next")?["eslint.config.mjs"].clone(),
        );
        commands["lint"] = "eslint .".into();
    }
    if enabled("jest") {
        commands["test"] = "jest --runInBand".into();
        if migrating {
            commands["test:vitest"] =
                format!("{} --globals", scripts["test"].as_str().unwrap()).into();
        }
        commands["test:coverage"]="jest --runInBand --coverage --coverageReporters=json-summary --coverageReporters=text && node scripts/ci/coverage.mjs".into();
        let button = "tests/unit/button.test.tsx";
        if choices["migrated"] == true {
            common.shift_remove(button);
        } else if !original {
            common[button]="test(\"test environment is ready\", () => { expect(document.body).toBeDefined() })\n".into();
        } else if turbo {
            replace(
                &mut common,
                button,
                "@/components/ui/button",
                "@repo/ui/components/button",
            );
        }
    }
    if enabled("playwright") {
        commands["test:e2e"] = "playwright test".into();
        commands["test:a11y"] = "playwright test --grep @a11y".into();
        let home = "tests/e2e/home.spec.ts";
        if !original {
            common[home]=r#"import {test,expect} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("@a11y homepage", async ({page})=>{const response=await page.goto(process.env.E2E_PATH || "/");expect(response?.ok()).toBe(true); await expect(page.locator("body")).toBeVisible();expect((await new AxeBuilder({page}).analyze()).violations).toEqual([])})
"#.into();
        }
        choices["route"] = route(ctx, original)?.into();
        for file in [home, "playwright.config.ts"] {
            replace(
                &mut common,
                file,
                "E2E_PATH || \"/\"",
                &format!("E2E_PATH || {}", choices["route"]),
            );
        }
        let dest = if turbo {
            "packages/e2e/home.pw.ts"
        } else {
            "tests/e2e/home.pw.ts"
        };
        let test = common.shift_remove(home).unwrap();
        common.insert(dest.into(), test);
    }
    if enabled("changesets") {
        commands["changeset"] = "changeset".into();
    }
    workflow(&mut common, ctx, enabled, exec)?;
    if !original {
        common.shift_remove(".nvmrc");
        common.shift_remove("tests/coverage-baseline.json");
        if scripts["typecheck"].is_null()
            && scripts["check-types"].is_null()
            && !ctx.deps["typescript"].is_null()
        {
            commands["check-types"] = "tsc --noEmit".into();
        }
    }
    out.extend(common);
    let python = choices["backend"] == "python";
    for (file, body) in templates("skills")? {
        if file.starts_with("setup-project/") || (!python && file.starts_with("python-backend/")) {
            continue;
        }
        for dir in [".agents", ".claude"] {
            out.insert(format!("{dir}/skills/{file}"), body.clone());
        }
    }
    let types = if !scripts["typecheck"].is_null() && scripts["check-types"].is_null() {
        "typecheck"
    } else {
        "check-types"
    };
    let extra = if python { " test:backend" } else { "" };
    patch["scripts"] = merge(&[
        &commands,
        &json!({
            "verify":format!("node scripts/run.mjs {types} lint format:check test{extra} build"),
            "pre-pr":"node scripts/run.mjs verify test:db test:e2e security:scan",
            "security:scan":"node scripts/security-scan.mjs",
            "evidence:capture":"node scripts/evidence.mjs capture",
            "evidence:publish":"node scripts/evidence.mjs publish",
            "release:notes":"node scripts/release.mjs notes",
            "release:preview":"node scripts/release.mjs preview",
            "release:version":"node scripts/release.mjs version",
            "release:entry":"node scripts/release.mjs entry"
        }),
    ]);
    Ok(patch)
}

pub fn project(ctx: &mut Context, o: &Options) -> Result<Plan> {
    let fresh = ctx.raw.is_none();
    let state = &ctx.state;
    let original = state["created"].as_bool().unwrap_or(fresh);
    let current_layout = state["layout"].as_str().unwrap_or(ctx.layout);
    let mode = o.get("layout").unwrap_or(current_layout);
    if !matches!(mode, "next" | "turbo") {
        return Err("Choose next or turbo".into());
    }
    if !fresh && mode != current_layout {
        return Err("Layout changes require a separate migration".into());
    }
    let turbo = mode == "turbo";
    let choice = |k: &str| o.get(k).or_else(|| state[k].as_str());
    let db = choice("db").unwrap_or_else(|| ctx.databases.first().copied().unwrap_or("none"));
    let hosting = choice("deploy").unwrap_or("none");
    let backend = choice("backend").unwrap_or("none");
    if !DBS.contains(&db) || !HOSTS.contains(&hosting) {
        return Err("Unsupported database or deployment choice".into());
    }
    if !matches!(backend, "none" | "python") {
        return Err("Choose --backend none or python".into());
    }
    if state["backend"] == "python" && backend != "python" {
        return Err("Changing backend requires a separate migration".into());
    }
    if !original && !ctx.databases.is_empty() && o.has("db") && !ctx.databases.contains(&db) {
        return Err("Preserve existing database. Select a separate migration.".into());
    }
    if state["manageDb"] == true && state["db"] != db && state["db"] != "none" {
        return Err("Changing database requires a separate migration".into());
    }
    if !state["deploy"].is_null() && state["deploy"] != "none" && state["deploy"] != hosting {
        return Err("Review deployment replacement separately".into());
    }
    let manage =
        state["manageDb"] == true || original || (ctx.databases.is_empty() && db != "none");
    let folder = ctx.root.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let raw_name = o.get("name").unwrap_or(folder).to_lowercase();
    let name = Regex::new("[^a-z0-9-]+")?.replace_all(&raw_name, "-");
    let name = state["name"]
        .as_str()
        .unwrap_or_else(|| name.trim_matches('-'));
    if name.is_empty()
        || !name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err("Set a valid --name".into());
    }
    let mut groups = select_groups(ctx)?;
    let mut migrations = vec![];
    if !original && !ctx.deps["vitest"].is_null() && state["migrated"] != true && !o.has("migrate")
    {
        migrations.push("Vitest → Jest: adapt setup files, aliases, mocks and CI together".into());
    }
    if ctx.entries.iter().any(|e| e.contains("biome")) {
        migrations.push(
            "Biome → ESLint and Prettier: compare lint rules, format and staged hooks".into(),
        );
    }
    if !original && ctx.entries.iter().any(|e| e.contains("lefthook")) {
        migrations.push(
            "Keep existing hooks. Review lint-staged and commitlint before replacing them.".into(),
        );
    }
    if !original && ctx.manager != "pnpm" {
        migrations.push(format!(
            "{} → pnpm: regenerate the lockfile and review workspace references and CI",
            ctx.manager
        ));
    }
    let converted = match o.get("migrate") {
        None => vec![],
        Some("vitest-to-jest") => {
            let changes = vitest(ctx, turbo, &groups)?;
            groups.push("jest".into());
            changes
        }
        _ => return Err("Unsupported migration".into()),
    };
    let mut choices = json!({
        "name": name,
        "created": original,
        "layout": mode,
        "db": db,
        "deploy": hosting,
        "manageDb": manage,
        "groups": groups,
        "migrated": state["migrated"] == true || !converted.is_empty()
    });
    if backend == "python" {
        choices["backend"] = "python".into();
    }
    let packages: Value = serde_json::from_str(include_str!("../templates/packages.json"))?;
    let (mut out, mut pkg) = if original {
        layout(name, turbo, &packages)?
    } else {
        (Files::new(), json!({}))
    };
    let mut patch = tooling(
        ctx,
        &mut choices,
        &mut out,
        &packages,
        !converted.is_empty(),
    )?;
    if manage && db != "none" {
        database(&mut out, &mut patch, db, turbo, name, &packages)?;
    }

    if backend == "python" {
        python(ctx, &mut out, &mut patch, db)?;
    }
    if choices["deploy"] != "none" {
        deploy(
            ctx,
            &mut out,
            choices["deploy"].as_str().unwrap(),
            turbo,
            original,
        )?;
    }
    if original {
        if turbo {
            out.insert(
                "eslint.config.mjs".into(),
                out["apps/web/eslint.config.mjs"].clone(),
            );
        }
        for (key, values) in patch.as_object().unwrap() {
            pkg[key] = merge(&[&pkg[key], values]);
        }
        if fresh {
            out.insert("package.json".into(), pkg);
        } else {
            patch = pkg;
        }
    }
    plan(
        ctx,
        choices,
        out,
        patch,
        migrations,
        converted,
        o.has("no-install"),
    )
}
