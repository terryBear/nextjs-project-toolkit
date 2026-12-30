use crate::inspect::{parse, read, safe};
use crate::plan::hash;
use crate::{KIT, Options, Result, STATE};
use serde_json::json;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::{env, fs};

fn destinations() -> Result<Vec<(&'static str, PathBuf)>> {
    let mut links = vec![(
        ".local/bin/setup-project",
        env::current_exe()?.canonicalize()?,
    )];
    for dest in [
        ".agents/skills/setup-project",
        ".codex/skills/setup-project",
        ".claude/skills/setup-project",
    ] {
        links.push((dest, Path::new(KIT).join("skills/setup-project")));
    }
    Ok(links)
}

fn home() -> Result<PathBuf> {
    Ok(env::home_dir()
        .ok_or("Home directory unavailable")?
        .canonicalize()?)
}

fn status(home: &Path, dest: &str, source: &Path) -> Result<&'static str> {
    let (parent, _) = dest.rsplit_once('/').unwrap();
    let dir = safe(home, parent)?;
    let path = home.join(dest);
    match path.symlink_metadata() {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok("add"),
        Err(e) => return Err(e.into()),
        Ok(m) if m.is_symlink() => {
            let target = dir.join(path.read_link()?);
            if target == source
                || (dest == ".local/bin/setup-project"
                    && target == Path::new(KIT).join("bin/setup-project.mjs"))
            {
                return Ok("ready");
            }
        }
        _ => {}
    }
    Ok("conflict")
}

pub fn install(o: &Options) -> Result<()> {
    let home = home()?;
    let mut pending = vec![];
    let mut conflicts = vec![];
    for (dest, source) in destinations()? {
        let state = status(&home, dest, &source)?;
        println!("{state} {dest}");
        match state {
            "add" => pending.push((dest, source)),
            "conflict" => conflicts.push(dest),
            _ => {}
        }
    }
    if !conflicts.is_empty() {
        return Err(format!(
            "Preserve existing entry. Resolve conflicts: {}",
            conflicts.join(", ")
        )
        .into());
    }
    if pending.is_empty() {
        println!("No changes");
        return Ok(());
    }
    let token = hash(&json!([home, KIT, pending]).to_string());
    if !o.has("apply") {
        println!("Repeat with --apply --expect {token}");
        return Ok(());
    }
    if o.get("expect").is_some_and(|s| s != token) {
        return Err("Stale install preview".into());
    }
    for (i, (dest, source)) in pending.iter().enumerate() {
        let path = home.join(dest);
        let result =
            fs::create_dir_all(path.parent().unwrap()).and_then(|_| symlink(source, &path));
        if let Err(err) = result {
            for (dest, source) in pending[..i].iter().rev() {
                let link = home.join(dest);
                if link.read_link().as_ref().ok() == Some(source) {
                    let _ = fs::remove_file(link);
                }
            }
            return Err(err.into());
        }
    }
    println!(
        "Installed. Keep the toolkit checkout in place. Use ~/.local/bin/setup-project if it is outside PATH."
    );
    Ok(())
}

fn found(tool: &str) -> bool {
    env::split_paths(&env::var_os("PATH").unwrap_or_default()).any(|dir| {
        dir.join(tool)
            .metadata()
            .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
    })
}

pub fn doctor(root: &Path) -> Result<()> {
    let home = home()?;
    let mut failed = false;
    let mut report = |ok: bool, item: &str, fix: &str| {
        if ok {
            println!("OK {item}");
        } else {
            println!("MISSING {item} {fix}");
            failed = true;
        }
    };
    for (dest, source) in destinations()? {
        report(
            status(&home, dest, &source)? == "ready",
            dest,
            "Review setup-project install",
        );
    }
    for tool in [
        "node",
        "git",
        "pnpm",
        "rtk",
        "code-review-graph",
        "gitleaks",
    ] {
        report(found(tool), tool, &format!("Install {tool} and check PATH"));
    }
    for (client, tool) in [
        ("Claude", "claude"),
        ("Codex", "codex"),
        ("Cursor", "cursor"),
        ("Grok", "grok"),
        ("Antigravity", "agy"),
    ] {
        let status = if found(tool) { "present" } else { "not found" };
        println!("{client} CLI {status} check setup-project in a new session");
    }
    let marker = regex::Regex::new(r"(?i)\brtk\b")?;
    for file in [
        ".claude/settings.json",
        ".cursor/hooks.json",
        ".codex/hooks.json",
        ".gemini/GEMINI.md",
    ] {
        let detected = fs::read_to_string(home.join(file)).is_ok_and(|s| marker.is_match(&s));
        println!(
            "RTK {file} {}",
            if detected {
                "integration detected"
            } else {
                "use manual prefix until configured"
            }
        );
    }
    if let Some(raw) = read(root, STATE)? {
        let state = parse(&raw, STATE)?;
        for (file, expected) in state["files"]
            .as_object()
            .ok_or("Invalid toolkit manifest")?
        {
            match read(root, file)? {
                None => report(false, file, "Review project diff"),
                Some(content) if expected != &hash(&content) => println!("Local edit {file}"),
                _ => {}
            }
        }
        if state["backend"] == "python" {
            report(found("python3"), "python3", "Use Python 3.11 or newer");
        }
        if state["groups"]
            .as_array()
            .ok_or("Invalid toolkit groups")?
            .iter()
            .any(|v| v == "hooks")
        {
            let hooks = Command::new("git")
                .args(["config", "--get", "core.hooksPath"])
                .current_dir(root)
                .output();
            report(
                hooks.is_ok_and(|r| r.stdout.trim_ascii() == b".husky/_")
                    && root.join(".husky/_/pre-commit").exists(),
                "Husky",
                "Run the project prepare script",
            );
        }
        if found("rtk") {
            report(
                Command::new("rtk")
                    .arg("--version")
                    .current_dir(root)
                    .output()
                    .is_ok_and(|r| r.status.success()),
                "RTK executable",
                "Reinstall RTK",
            );
        }
        if found("code-review-graph") {
            report(
                root.join(".code-review-graph").exists()
                    && Command::new("code-review-graph")
                        .args(["status", "--repo"])
                        .arg(root)
                        .current_dir(root)
                        .output()
                        .is_ok_and(|r| r.status.success()),
                "Graph index",
                "Run code-review-graph build in the project",
            );
        }
    } else {
        println!("No managed project in {}", root.display());
    }
    if failed {
        return Err("Doctor found missing prerequisites".into());
    }
    Ok(())
}
