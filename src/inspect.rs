use crate::{KIT, Result, STATE};
use serde_json::{Map, Value, json};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub type Files = Map<String, Value>;
const EMPTY: &[&str] = &[".git", ".DS_Store", ".gitignore", "README.md", "LICENSE"];

pub fn safe(root: &Path, rel: &str) -> Result<PathBuf> {
    let mut path = root.to_owned();
    for part in rel.split('/') {
        if matches!(part, "" | "." | "..")
            || part.eq_ignore_ascii_case(".git")
            || part.contains('\\')
        {
            return Err(format!("Unsafe destination {rel}").into());
        }
        path.push(part);
        match path.symlink_metadata() {
            Ok(m) if m.is_symlink() => {
                return Err(format!("Refusing symlink {}", path.display()).into());
            }
            Ok(m) if !(m.is_file() || m.is_dir()) => {
                return Err(format!("Unsupported destination {rel}").into());
            }
            Err(e) if e.kind() != ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(path)
}

pub fn read(root: &Path, rel: &str) -> Result<Option<String>> {
    match fs::read_to_string(safe(root, rel)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Cannot read {rel}: {e}").into()),
    }
}

fn entries(dir: &Path) -> Result<Vec<fs::DirEntry>> {
    let mut entries = fs::read_dir(dir)?.collect::<std::io::Result<Vec<_>>>()?;
    entries.sort_by_cached_key(|e| e.file_name().to_ascii_lowercase());
    Ok(entries)
}

pub fn templates(folder: &str) -> Result<Files> {
    fn visit(dir: &Path, prefix: &str, files: &mut Files) -> Result<()> {
        for e in entries(dir)? {
            let name = e.file_name();
            let name = name.to_str().ok_or("Non-UTF8 template path")?;
            if matches!(
                name,
                ".DS_Store" | "node_modules" | ".git" | ".next" | "__pycache__"
            ) {
                continue;
            }
            let key = format!("{prefix}{name}");
            let kind = e.file_type()?;
            if kind.is_dir() {
                visit(&e.path(), &format!("{key}/"), files)?;
            } else if kind.is_file() {
                files.insert(key, fs::read_to_string(e.path())?.into());
            } else {
                return Err(format!("Unsupported template {key}").into());
            }
        }
        Ok(())
    }
    let mut files = Files::new();
    visit(&Path::new(KIT).join(folder), "", &mut files)?;
    Ok(files)
}

pub fn parse(text: &str, file: &str) -> Result<Value> {
    let value: Value = serde_json::from_str(text).map_err(|_| format!("Invalid JSON in {file}"))?;
    if !value.is_object() {
        return Err(format!("Invalid {file}").into());
    }
    Ok(value)
}

pub fn target(dir: &Path) -> Result<PathBuf> {
    let here = dir.canonicalize()?;
    if entries(&here)?
        .iter()
        .all(|e| EMPTY.contains(&e.file_name().to_string_lossy().as_ref()))
    {
        return Ok(here);
    }
    let mut nearest = None;
    for p in here.ancestors() {
        if [STATE, "pnpm-workspace.yaml", "turbo.json"]
            .iter()
            .any(|f| p.join(f).exists())
        {
            return Ok(p.to_owned());
        }
        if let Some(raw) = read(p, "package.json")? {
            nearest.get_or_insert(p);
            if !parse(&raw, "package.json")?["workspaces"].is_null() {
                return Ok(p.to_owned());
            }
        }
        if p.join(".git").exists() {
            break;
        }
    }
    Ok(nearest.unwrap_or(&here).to_owned())
}

pub struct Context {
    pub root: PathBuf,
    pub raw: Option<String>,
    pub pkg: Value,
    pub deps: Value,
    pub state_raw: Option<String>,
    pub state: Value,
    pub entries: Vec<String>,
    pub workspaces: Vec<Value>,
    pub databases: Vec<&'static str>,
    pub manager: String,
    pub layout: &'static str,
    pub git: bool,
    pub conflicts: Vec<&'static str>,
}

fn dependencies(pkg: &Value) -> Value {
    let mut deps = Files::new();
    for section in ["dependencies", "devDependencies"] {
        if let Some(items) = pkg[section].as_object() {
            deps.extend(items.clone());
        }
    }
    Value::Object(deps)
}

impl Context {
    pub fn inspect(root: PathBuf) -> Result<Self> {
        let raw = read(&root, "package.json")?;
        let pkg = parse(raw.as_deref().unwrap_or("{}"), "package.json")?;
        let state_raw = read(&root, STATE)?;
        let state = parse(state_raw.as_deref().unwrap_or("{}"), STATE)?;
        if state_raw.is_some() {
            if raw.is_none() {
                return Err("Managed package.json missing. Restore it before updating.".into());
            }
            if !state["groups"].is_array()
                || !state["files"].is_object()
                || !state["fields"].is_object()
            {
                return Err("Invalid toolkit manifest. Restore it before updating.".into());
            }
        }
        let deps = dependencies(&pkg);
        let entries: Vec<_> = entries(&root)?
            .into_iter()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        let has = |name| entries.iter().any(|e| e == name);
        let locks: Vec<_> = [
            ("pnpm-lock.yaml", "pnpm"),
            ("package-lock.json", "npm"),
            ("yarn.lock", "yarn"),
            ("bun.lock", "bun"),
            ("bun.lockb", "bun"),
        ]
        .into_iter()
        .filter_map(|(f, m)| has(f).then_some(m))
        .collect();
        let manager = match &pkg["packageManager"] {
            Value::Null => locks.first().copied().unwrap_or("pnpm"),
            Value::String(pm) => pm.split('@').next().unwrap(),
            _ => return Err("Unsupported package manager".into()),
        };
        if !matches!(manager, "pnpm" | "npm" | "yarn" | "bun") {
            return Err("Unsupported package manager".into());
        }
        let manager = manager.to_owned();
        let layout = if !deps["turbo"].is_null()
            || !pkg["workspaces"].is_null()
            || has("turbo.json")
            || read(&root, "pnpm-workspace.yaml")?
                .unwrap_or_default()
                .lines()
                .any(|l| {
                    l.strip_prefix("packages")
                        .is_some_and(|s| s.trim_start().starts_with(':'))
                }) {
            "turbo"
        } else {
            "next"
        };
        let git = has(".git");
        let mut ctx = Self {
            root,
            raw,
            pkg,
            deps,
            state_raw,
            state,
            entries,
            workspaces: vec![],
            databases: vec![],
            manager,
            layout,
            git,
            conflicts: vec![],
        };
        providers(&mut ctx.databases, &ctx.deps);
        if ctx.raw.is_some() {
            ctx.scan("", 3)?;
            if ctx.deps["next"].is_null() && !ctx.workspaces.iter().any(|w| w["next"] == true) {
                ctx.conflicts
                    .push("No Next.js app detected. Check the project root.");
            }
        } else if ctx.entries.iter().any(|e| !EMPTY.contains(&e.as_str())) {
            ctx.conflicts
                .push("Choose an empty directory or a project with a package.json.");
        }
        if locks.iter().any(|m| *m != ctx.manager) {
            ctx.conflicts
                .push("Conflicting lockfiles. Preserve them and check CI before installing.");
        }
        Ok(ctx)
    }

    fn scan(&mut self, prefix: &str, depth: u8) -> Result<()> {
        for e in entries(&self.root.join(prefix))? {
            if !e.file_type()?.is_dir() {
                continue;
            }
            let name = e.file_name();
            let name = name.to_str().ok_or("Non-UTF8 workspace path")?;
            if name.starts_with('.')
                || matches!(
                    name,
                    "node_modules" | "dist" | "coverage" | "build" | "out" | "vendor"
                )
            {
                continue;
            }
            let dir = format!("{prefix}{name}");
            if name == "supabase"
                && e.path().join("config.toml").exists()
                && !self.databases.contains(&"supabase")
            {
                self.databases.push("supabase");
            }
            if e.path().join(".git").exists() {
                continue;
            }
            let file = format!("{dir}/package.json");
            if let Some(text) = read(&self.root, &file)? {
                let pkg = parse(&text, &file)?;
                let deps = dependencies(&pkg);
                providers(&mut self.databases, &deps);
                let mut workspace = json!({"dir":dir});
                if let Some(name) = pkg.get("name") {
                    workspace["name"] = name.clone();
                }
                workspace["next"] = (!deps["next"].is_null()).into();
                workspace["deps"] = deps;
                workspace["scripts"] = pkg.get("scripts").cloned().unwrap_or(json!({}));
                self.workspaces.push(workspace);
            }
            if depth > 1
                && (depth < 3
                    || matches!(name, "apps" | "packages" | "services" | "frontend" | "src"))
            {
                self.scan(&format!("{dir}/"), depth - 1)?;
            }
        }
        Ok(())
    }
}

fn providers(databases: &mut Vec<&'static str>, deps: &Value) {
    let has = |k: &str| !deps[k].is_null();
    let supabase = has("@supabase/supabase-js");
    for (db, found) in [
        ("mongo", has("mongoose") || has("mongodb")),
        (
            "postgres",
            !supabase && (has("pg") || has("postgres") || has("drizzle-orm")),
        ),
        ("supabase", supabase),
    ] {
        if found && !databases.contains(&db) {
            databases.push(db);
        }
    }
}
