use sha2::{Digest, Sha256};
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::process::Command;

#[test]
fn legacy_catalog_is_byte_identical() {
    let dir = std::env::temp_dir().join(format!("toolkit-catalog-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_setup-project"))
        .current_dir(&dir)
        .env("PATH", "")
        .arg("catalog")
        .output()
        .unwrap();
    fs::remove_dir(&dir).unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    // Recorded with node plugin/catalog.mjs at cf1bb57. Review template changes before updating.
    assert_eq!(
        format!("{:x}", Sha256::digest(out.stdout)),
        "583a4d99fabf37b01288bd1ec5b6d460bbb5f1b3a82105576b1548a3898b3663"
    );
}

#[test]
fn install_and_index_are_separate_after_apply() {
    let home = std::env::temp_dir().join(format!("toolkit-process-{}", std::process::id()));
    fs::create_dir(&home).unwrap();
    let home = home.canonicalize().unwrap();
    for (name, body) in [
        ("git", "echo git >> ../events"),
        ("pnpm", "echo pnpm \"$@\" >> ../events; exit \"$STATUS\""),
        (
            "code-review-graph",
            "echo graph \"$@\" >> ../events; exit 1",
        ),
    ] {
        let path = home.join(name);
        fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    }
    for status in ["0", "1"] {
        let root = home.join(format!("demo-{status}"));
        fs::create_dir(&root).unwrap();
        let run = |args: &[&str]| {
            Command::new(env!("CARGO_BIN_EXE_setup-project"))
                .current_dir(&root)
                .env("HOME", &home)
                .env("PATH", &home)
                .env("STATUS", status)
                .args(["--layout=next", "--db=none"])
                .args(args)
                .output()
                .unwrap()
        };
        assert!(run(&["audit", "--apply"]).status.success());
        assert!(!home.join("events").exists());
        let out = run(&["--apply"]);
        let messages = String::from_utf8(out.stderr).unwrap();
        let events = fs::read_to_string(home.join("events")).unwrap();
        assert!(root.join("package.json").is_file());
        if status == "0" {
            assert!(out.status.success() && messages.contains("Graph not indexed"));
            assert_eq!(
                events,
                format!(
                    "git\npnpm install\ngraph build --repo {} --no-follow-symlinks -q\n",
                    root.display()
                )
            );
        } else {
            assert!(!out.status.success() && messages.contains("Generated files retained"));
            assert_eq!(events, "git\npnpm install\n");
        }
        fs::remove_file(home.join("events")).unwrap();
    }
    fs::remove_dir_all(home).unwrap();
}
