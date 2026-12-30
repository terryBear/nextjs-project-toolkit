mod agents;
mod inspect;
mod layout;
mod options;
mod plan;
mod project;

use inspect::{Context, target};
use plan::{Plan, apply};
use project::{DBS, GROUPS, HOSTS, project};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::env;
use std::io::{self, IsTerminal, Write};
use std::path::Path;
use std::process::{Command, ExitCode};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const KIT: &str = env!("CARGO_MANIFEST_DIR");
const STATE: &str = ".project-toolkit.json";
const HELP: &str = "setup-project [setup|audit|update|doctor|install] [--dir PATH] [--name NAME] [--layout next|turbo] [--db none|postgres|supabase|mongo] [--backend none|python] [--deploy none|vercel|docker|railway|cloud-run] [--migrate vitest-to-jest] [--diff] [--apply] [--expect HASH] [--no-install]";

#[derive(Default)]
struct Options(HashMap<String, String>);
impl Options {
    fn get(&self, key: &str) -> Option<&str> {
        self.0.get(key).map(String::as_str)
    }
    fn has(&self, key: &str) -> bool {
        self.0.contains_key(key)
    }
    fn set(&mut self, key: &str, value: &str) {
        self.0.insert(key.into(), value.into());
    }

    fn parse() -> Result<(String, Self)> {
        let mut args = env::args().skip(1);
        let mut command = None;
        let mut o = Self::default();
        while let Some(arg) = args.next() {
            if let Some(flag) = arg.strip_prefix("--") {
                let (key, value) = flag
                    .split_once('=')
                    .map_or((flag, None), |(k, v)| (k, Some(v)));
                let value = match key {
                    "help" | "diff" | "apply" | "no-install" if value.is_none() => String::new(),
                    "dir" | "name" | "layout" | "db" | "backend" | "deploy" | "migrate"
                    | "expect" => match value {
                        Some(s) => s.into(),
                        None => args
                            .next()
                            .filter(|s| !s.starts_with('-'))
                            .ok_or_else(|| format!("Supply a value for --{key}"))?,
                    },
                    _ => return Err(format!("Unknown option --{key}. See --help.").into()),
                };
                o.0.insert(key.into(), value);
            } else if command.is_some()
                || !matches!(
                    arg.as_str(),
                    "setup" | "update" | "audit" | "doctor" | "install" | "catalog"
                )
            {
                return Err("Unknown command. See --help.".into());
            } else {
                command = Some(arg);
            }
        }
        Ok((command.unwrap_or_else(|| "setup".into()), o))
    }
}

fn prompt(label: &str, default: &str) -> Result<String> {
    print!("{label} [{default}] ");
    io::stdout().flush()?;
    let mut line = String::new();
    if io::stdin().read_line(&mut line)? == 0 {
        return Err("Input closed".into());
    }
    if line.trim().is_empty() {
        Ok(default.into())
    } else {
        Ok(line.trim().into())
    }
}

fn quote(s: &str) -> String {
    if !s.is_empty()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_./".contains(&b))
    {
        s.into()
    } else {
        format!("'{}'", s.replace('\'', "'\\''"))
    }
}

fn preview(ctx: &Context, result: &Plan, o: &Options) -> Result<()> {
    let choices = &result.choices;
    let selected = |key: &str| choices[key].as_str().unwrap();
    println!(
        "Project {} ({})",
        selected("name"),
        if ctx.raw.is_none() { "new" } else { "existing" }
    );
    let db = if ctx.databases.is_empty() {
        selected("db").into()
    } else {
        ctx.databases.join(",")
    };
    println!(
        "Target {} • Git {} • {} • {} • database {} • deploy {}{}",
        ctx.root.display(),
        if ctx.git {
            "local"
        } else {
            "will initialise here"
        },
        ctx.manager,
        selected("layout"),
        db,
        selected("deploy"),
        if choices["backend"] == "python" {
            " • backend python"
        } else {
            ""
        }
    );
    for w in &ctx.workspaces {
        println!("Workspace {}", w["dir"].as_str().unwrap());
    }
    for key in GROUPS {
        if !choices["groups"]
            .as_array()
            .unwrap()
            .iter()
            .any(|g| g == key)
        {
            println!("Preserve existing tooling for {key}");
        }
    }
    if let Some(c) = result.changes.iter().find(|c| c.file == "package.json") {
        let pkg: Value = serde_json::from_str(&c.content)?;
        for section in ["dependencies", "devDependencies", "scripts", "config"] {
            let Some(fields) = pkg[section].as_object() else {
                continue;
            };
            let mut changed = vec![];
            for (key, value) in fields {
                if value != &ctx.pkg[section][key] {
                    changed.push(if matches!(section, "dependencies" | "devDependencies") {
                        format!("{key}@{}", value.as_str().unwrap_or(""))
                    } else {
                        key.clone()
                    });
                }
            }
            if !changed.is_empty() {
                println!("{section} {}", changed.join(" "));
            }
        }
    }
    for m in &result.migrations {
        println!("Optional migration {m}");
    }
    for item in &result.skipped {
        println!("Preserve {item}");
    }
    for problem in &ctx.conflicts {
        println!("Conflict {problem}");
    }
    for c in &result.changes {
        println!("{} {}", if c.old.is_none() { "+" } else { "~" }, c.file);
        if o.has("diff") && c.file != STATE && c.file != "package.json" {
            if c.old.is_none() {
                println!("{}", c.content);
            } else {
                println!("Existing content withheld. Review the local diff after applying.");
            }
        }
    }
    Ok(())
}

fn execute(cmd: &str, args: &[&str], root: &Path) -> Result<()> {
    let status = Command::new(cmd)
        .args(args)
        .current_dir(root)
        .status()
        .map_err(|e| format!("{cmd}: {e}"))?;
    if !status.success() {
        return Err(format!("{cmd} {} failed ({status})", args.join(" ")).into());
    }
    Ok(())
}

// The portable exporter needs the same files as a fresh preview, without writing a project.
fn catalog(mut ctx: Context, mut o: Options) -> Result<()> {
    if ctx.raw.is_some() || !ctx.entries.is_empty() {
        return Err("Catalog needs an empty directory".into());
    }
    let mut profiles = json!({});
    let mut contents = vec![];
    let mut ids = HashMap::new();
    o.set("name", "preview-starter");
    for layout in ["next", "turbo"] {
        for db in DBS {
            for deploy in HOSTS {
                o.set("layout", layout);
                o.set("db", db);
                o.set("deploy", deploy);
                let result = project(&mut ctx, &o)?;
                if !ctx.conflicts.is_empty() || !result.skipped.is_empty() {
                    return Err("Unexpected catalog conflicts".into());
                }
                let mut profile = json!({});
                for change in result.changes {
                    let id = ids.entry(change.content.clone()).or_insert_with(|| {
                        contents.push(change.content);
                        contents.len() - 1
                    });
                    profile[change.file] = (*id).into();
                }
                profiles[format!("{layout}/{db}/{deploy}")] = profile;
            }
        }
    }
    serde_json::to_writer(
        io::stdout().lock(),
        &json!({"profiles":profiles,"contents":contents}),
    )?;
    Ok(())
}

fn run() -> Result<()> {
    let (command, mut o) = Options::parse()?;
    if o.has("help") {
        println!("{HELP}");
        return Ok(());
    }
    if command == "install" {
        return agents::install(&o);
    }
    let root = target(Path::new(o.get("dir").unwrap_or(".")))?;
    if command == "doctor" {
        return agents::doctor(&root);
    }
    let audit = command == "audit";
    if !audit && root == Path::new(KIT).canonicalize()? {
        return Err("Choose a target outside the toolkit".into());
    }
    let mut ctx = Context::inspect(root)?;
    if command == "catalog" {
        return catalog(ctx, o);
    }
    if ctx.raw.is_none() && !audit && (!o.has("layout") || !o.has("db")) {
        if !io::stdin().is_terminal() {
            return Err("Supply --layout next|turbo and --db none|postgres|supabase|mongo".into());
        }
        if !o.has("layout") {
            o.set("layout", &prompt("Layout (next/turbo)", "next")?);
        }
        if !o.has("db") {
            o.set(
                "db",
                &prompt("Database (postgres/supabase/mongo/none)", "none")?,
            );
        }
    }
    let result = project(&mut ctx, &o)?;
    preview(&ctx, &result, &o)?;
    if result.changes.is_empty() {
        println!("No changes");
        return Ok(());
    }
    println!("Preview {}", result.signature);
    if !o.has("no-install") {
        println!(
            "After apply: {} install (runs project lifecycle scripts), then local graph indexing",
            ctx.manager
        );
    }
    if audit {
        println!("Read-only audit. Use setup-project to preview the installation.");
        return Ok(());
    }
    if !ctx.conflicts.is_empty() {
        if o.has("apply") {
            return Err("Resolve conflicts before applying".into());
        }
        println!("Resolve conflicts before applying.");
        return Ok(());
    }
    let root = &ctx.root;
    if !o.has("apply") {
        let mut args = format!(
            "setup-project {command} --dir {}",
            quote(root.to_str().ok_or("Non-UTF8 target")?)
        );
        for key in ["layout", "db", "name", "deploy", "backend", "migrate"] {
            if let Some(value) = o.get(key) {
                let sep = if value.starts_with('-') { "=" } else { " " };
                args.push_str(&format!(" --{key}{sep}{}", quote(value)));
            }
        }
        if o.has("no-install") {
            args.push_str(" --no-install");
        }
        println!(
            "Preview only. To apply run {args} --apply --expect {}",
            result.signature
        );
        return Ok(());
    }
    if o.get("expect").is_some_and(|s| s != result.signature) {
        return Err("Stale preview. Review the current changes.".into());
    }
    apply(root, &result.changes)?;
    if !ctx.git {
        execute("git", &["init", "-q", "-b", "main"], root)?;
    }
    if !o.has("no-install") {
        execute(&ctx.manager, &["install"], root).map_err(|e| {
            format!(
                "{e}. Generated files retained. Inspect git status, resolve the install error and retry {} install.",
                ctx.manager
            )
        })?;
        if !Command::new("code-review-graph")
            .args(["build", "--repo"])
            .arg(root)
            .args(["--no-follow-symlinks", "-q"])
            .current_dir(root)
            .status()
            .is_ok_and(|s| s.success())
        {
            eprintln!(
                "Graph not indexed. Check code-review-graph on PATH and run setup-project doctor."
            );
        }
    }
    println!(
        "Applied {} files. Review git status and run setup-project doctor.",
        result.changes.len()
    );
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
