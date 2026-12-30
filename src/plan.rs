use crate::inspect::{Context, Files, read, safe};
use crate::{Result, STATE};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::Path;

pub fn hash(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

pub fn pretty(value: &Value) -> String {
    format!("{value:#}\n")
}

pub struct Change {
    pub file: String,
    pub old: Option<String>,
    pub content: String,
}

impl Change {
    fn snapshot(&self) -> Value {
        json!({"file":self.file,"old":self.old,"content":self.content})
    }
}

pub struct Plan {
    pub choices: Value,
    pub changes: Vec<Change>,
    pub skipped: Vec<String>,
    pub migrations: Vec<String>,
    pub signature: String,
}

pub fn plan(
    ctx: &Context,
    choices: Value,
    mut desired: Files,
    patch: Value,
    migrations: Vec<String>,
    converted: Vec<Change>,
    no_install: bool,
) -> Result<Plan> {
    let mut changes = vec![];
    let mut skipped = vec![];
    let mut managed = ctx.state.get("files").cloned().unwrap_or(json!({}));
    let mut fields = ctx.state.get("fields").cloned().unwrap_or(json!({}));
    let mut next = ctx.pkg.clone();
    let fresh = ctx.raw.is_none();
    let manifest = if fresh {
        &desired["package.json"]
    } else {
        &patch
    };
    // Preserve the JavaScript planner's ordering for both ownership records and new fields.
    let sections = if fresh {
        ["config", "devDependencies", "dependencies", "scripts"]
    } else {
        ["scripts", "devDependencies", "config", "dependencies"]
    };
    for section in sections {
        let Some(values) = manifest[section].as_object() else {
            continue;
        };
        if !fresh && ctx.pkg.get(section).is_some_and(|v| !v.is_object()) {
            skipped.push(section.to_owned());
            continue;
        }
        for (key, value) in values {
            let id = format!("{section}.{key}");
            if let Some(prior) = ctx.pkg[section].get(key)
                && fields[&id] != hash(&pretty(prior))
                && (converted.is_empty() || id != "scripts.test")
            {
                if prior != value {
                    skipped.push(id);
                }
                continue;
            }
            if !fresh {
                next[section][key] = value.clone();
            }
            fields[id] = hash(&pretty(value)).into();
        }
    }
    if !fresh && next != ctx.pkg {
        desired.insert("package.json".into(), next);
    }
    for (file, value) in desired {
        let old = if file == "package.json" {
            ctx.raw.clone()
        } else {
            read(&ctx.root, &file)?
        };
        let mut content = match value {
            Value::String(s) => s,
            other => pretty(&other),
        };
        if let Some(prior) = &old {
            if file == ".gitignore" {
                let mut merged = prior.clone();
                for line in content.trim().lines() {
                    if !prior.lines().any(|l| l == line) {
                        if !merged.is_empty() && !merged.ends_with('\n') {
                            merged.push('\n');
                        }
                        merged.push_str(line);
                        merged.push('\n');
                    }
                }
                content = merged;
            } else if file != "package.json" && prior != &content && managed[&file] != hash(prior) {
                skipped.push(file);
                continue;
            }
        }
        if file != "package.json" && (managed.get(&file).is_some() || old.is_none()) {
            managed[&file] = hash(&content).into();
        }
        if old.as_ref() != Some(&content) {
            changes.push(Change { file, old, content });
        }
    }
    let mut state = json!({"version": env!("CARGO_PKG_VERSION")});
    state
        .as_object_mut()
        .unwrap()
        .extend(choices.as_object().unwrap().clone());
    state["files"] = managed;
    state["fields"] = fields;
    let content = pretty(&state);
    if ctx.state_raw.as_ref() != Some(&content) {
        changes.push(Change {
            file: STATE.into(),
            old: ctx.state_raw.clone(),
            content,
        });
    }
    let snapshots = |items: &[Change]| items.iter().map(Change::snapshot).collect::<Vec<_>>();
    let mut signature = hash(&pretty(&json!([
        ctx.root,
        ctx.raw,
        ctx.state_raw,
        choices,
        snapshots(&changes),
        skipped,
        ctx.conflicts,
        ctx.git,
        ctx.manager,
        ctx.workspaces
    ])));
    if !converted.is_empty() {
        signature = hash(&(signature + &json!(snapshots(&converted)).to_string()));
        changes.extend(converted);
    }
    signature = hash(&(signature + if no_install { "files" } else { "install" }));
    Ok(Plan {
        choices,
        changes,
        skipped,
        migrations,
        signature,
    })
}

fn write(root: &Path, change: &Change) -> Result<()> {
    let out = safe(root, &change.file)?;
    fs::create_dir_all(out.parent().unwrap())?;
    let (path, mode) = if change.old.is_some() {
        let tmp = out.with_file_name(format!(".toolkit-{}", std::process::id()));
        (tmp, out.metadata()?.permissions().mode())
    } else {
        (
            out.clone(),
            if change.file.starts_with(".husky/") {
                0o755
            } else {
                0o644
            },
        )
    };
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(mode)
        .open(&path)?;
    let result = file.write_all(change.content.as_bytes()).and_then(|_| {
        if path != out {
            fs::rename(&path, &out)?;
        }
        Ok(())
    });
    if result.is_err() {
        let _ = fs::remove_file(path);
    }
    Ok(result?)
}

pub fn apply(root: &Path, changes: &[Change]) -> Result<()> {
    for c in changes {
        if read(root, &c.file)? != c.old {
            return Err(format!("Stale preview for {}", c.file).into());
        }
    }
    for (i, c) in changes.iter().enumerate() {
        if let Err(err) = write(root, c) {
            for done in changes[..i].iter().rev() {
                if let Ok(Some(current)) = read(root, &done.file)
                    && current == done.content
                    && let Ok(path) = safe(root, &done.file)
                {
                    let result = match &done.old {
                        Some(prior) => fs::write(path, prior),
                        None => fs::remove_file(path),
                    };
                    if let Err(e) = result {
                        eprintln!("Could not restore {}: {e}", done.file);
                    }
                }
            }
            return Err(format!("Cannot write {}: {err}", c.file).into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_stale_files_and_rolls_back_only_its_writes() {
        let root = std::env::temp_dir().join(format!("toolkit-write-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let changes = [
            Change {
                file: "first".into(),
                old: None,
                content: "generated".into(),
            },
            Change {
                file: "second".into(),
                old: Some("original".into()),
                content: "updated".into(),
            },
        ];
        fs::write(root.join("second"), "user edit").unwrap();
        assert!(
            apply(&root, &changes)
                .unwrap_err()
                .to_string()
                .contains("Stale")
        );
        assert!(!root.join("first").exists());
        fs::write(root.join("second"), "original").unwrap();
        let occupied = root.join(format!(".toolkit-{}", std::process::id()));
        fs::write(&occupied, "unrelated").unwrap();
        assert!(apply(&root, &changes).is_err());
        assert!(!root.join("first").exists());
        assert_eq!(fs::read_to_string(occupied).unwrap(), "unrelated");
        assert_eq!(fs::read_to_string(root.join("second")).unwrap(), "original");
        fs::remove_dir_all(root).unwrap();
    }
}
