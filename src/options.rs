use crate::inspect::{Context, Files, read, safe, templates};
use crate::layout::replace;
use crate::plan::hash;
use crate::{KIT, Result};
use regex::Regex;
use serde_json::{Value, json};
use std::fs;
use std::path::Path;

pub fn database(
    out: &mut Files,
    patch: &mut Value,
    db: &str,
    turbo: bool,
    name: &str,
    p: &Value,
) -> Result<()> {
    let mut files = templates(&format!("templates/database/{db}"))?;
    let dir = if turbo { "packages/db" } else { "src/lib/db" };
    let (deps, vars) = match db {
        "mongo" => (json!({"mongoose":"9.13.6"}), "MONGODB_URI=\n"),
        "postgres" => {
            patch["devDependencies"]["@types/pg"] = "8.23.1".into();
            (
                json!({"drizzle-orm":"0.45.4","pg":"8.23.1"}),
                "DATABASE_URL=\n",
            )
        }
        "supabase" => {
            patch["devDependencies"]["supabase"] = "3.7.0".into();
            replace(
                &mut files,
                "config.toml",
                "PROJECT_ID",
                &format!("toolkit-{}", &hash(name)[..12]),
            );
            (
                json!({"@supabase/supabase-js":"2.120.1","pg":"8.23.1"}),
                "SUPABASE_URL=\nSUPABASE_ANON_KEY=\n",
            )
        }
        _ => return Err("Unsupported database".into()),
    };
    if turbo {
        let mut dev =
            json!({"typescript":p["types"]["typescript"],"@types/node":p["types"]["@types/node"]});
        if db == "postgres" {
            dev["@types/pg"] = patch["devDependencies"]["@types/pg"].clone();
        }
        out.insert(
            format!("{dir}/package.json"),
            json!({
                "name": "@repo/db",
                "type": "module",
                "private": true,
                "version": "0.1.0",
                "exports": "./index.ts",
                "dependencies": deps,
                "devDependencies": dev,
                "scripts": {"check-types": "tsc --noEmit"}
            }),
        );
        out.insert(
            format!("{dir}/tsconfig.json"),
            json!({
                "compilerOptions": {
                    "strict": true, "skipLibCheck": true, "target": "ES2022",
                    "module": "preserve", "moduleResolution": "bundler", "noEmit": true
                },
                "include": ["*.ts"]
            }),
        );
        if let Some(web) = out.get_mut("apps/web/package.json") {
            web["dependencies"]["@repo/db"] = "workspace:*".into();
        }
    } else {
        patch["dependencies"] = deps;
    }
    for (file, body) in files {
        let dest = if db == "supabase" && file != "index.ts" {
            "supabase"
        } else {
            dir
        };
        out.insert(format!("{dest}/{file}"), body);
    }
    let source = Path::new(KIT).join("templates/database");
    out.insert(
        format!("{dir}/local.mjs"),
        fs::read_to_string(source.join("local.mjs"))?.into(),
    );
    for op in ["up", "down", "seed", "migrate", "test"] {
        let key = if op == "test" {
            "test:db".to_owned()
        } else {
            format!("db:{op}")
        };
        patch["scripts"][key] = format!("node {dir}/local.mjs {op}").into();
    }
    out[".env.example"] = format!("{}{vars}", out[".env.example"].as_str().unwrap()).into();
    out.insert(
        "docs/database.md".into(),
        fs::read_to_string(source.join("README.md"))?
            .replace("__DIR__", dir)
            .into(),
    );
    Ok(())
}

pub fn deploy(
    ctx: &mut Context,
    out: &mut Files,
    hosting: &str,
    turbo: bool,
    original: bool,
) -> Result<()> {
    let prefix = if turbo { "apps/web/" } else { "" };
    if !original
        && turbo
        && !ctx
            .workspaces
            .iter()
            .any(|w| w["dir"] == "apps/web" && w["next"] == true)
    {
        return Err(
            "Adapt hosting to the existing app root before adding a deployment template".into(),
        );
    }
    if hosting == "vercel" {
        let mut config = json!({"framework":"nextjs"});
        if original {
            config["buildCommand"] = "pnpm build".into();
            if !turbo {
                config["installCommand"] = "pnpm install --frozen-lockfile".into();
            }
        }
        out.insert(format!("{prefix}vercel.json"), config);
        if turbo {
            out.insert("docs/vercel.md".into(),"Set the Vercel project root to apps/web. Include workspace files outside the project root. Use the root lockfile. Configure preview and production secrets separately.\n".into());
        }
        return Ok(());
    }
    if !original {
        if ctx.manager != "pnpm" {
            return Err("Container templates require pnpm. Keep the existing lockfile and adapt the Dockerfile separately.".into());
        }
        let mut config = String::new();
        for ext in ["mjs", "ts", "js"] {
            if let Some(text) = read(&ctx.root, &format!("{prefix}next.config.{ext}"))? {
                config = text;
                break;
            }
        }
        if !Regex::new(r#"output\s*:\s*['"]standalone"#)?.is_match(&config) {
            ctx.conflicts
                .push("Configure Next.js standalone output for the container build first.");
        }
    }
    let files = templates("templates/deploy")?;
    let mut include = |key: &str| {
        out.insert(
            key.into(),
            files[key]
                .as_str()
                .unwrap()
                .replace("__APP__", prefix)
                .into(),
        );
    };
    include("Dockerfile");
    include(".dockerignore");
    match hosting {
        "railway" => include("railway.toml"),
        "cloud-run" => include("cloudbuild.yaml"),
        _ => {}
    }
    if out.contains_key("services/backend/pyproject.toml") {
        out[".dockerignore"] = format!(
            "{}services/backend/\n",
            out[".dockerignore"].as_str().unwrap()
        )
        .into();
    }
    Ok(())
}

pub fn python(ctx: &Context, out: &mut Files, patch: &mut Value, db: &str) -> Result<()> {
    let dir = "services/backend";
    let dest = safe(&ctx.root, dir)?;
    if ctx.state["backend"] != "python" && dest.exists() && fs::read_dir(dest)?.next().is_some() {
        return Err("Preserve existing services/backend. Review integration separately.".into());
    }
    let mut files = templates("templates/python/common")?;
    let dependency = match db {
        "postgres" => "psycopg[binary]>=3.2,<4",
        "mongo" => "pymongo>=4.6,<5",
        "supabase" => "supabase>=2,<3",
        _ => "",
    };
    if db != "none" {
        files.extend(templates(&format!("templates/python/{db}"))?);
        files.insert(
            "test_database.py".into(),
            include_str!("../templates/python/test_database.py")
                .replace("__DB__", db)
                .into(),
        );
    }
    let (drivers, modules) = if db == "none" {
        (json!([]), json!(["notes"]))
    } else {
        (json!([dependency]), json!(["notes", "database"]))
    };
    replace(
        &mut files,
        "pyproject.toml",
        "__DRIVERS__",
        &drivers.to_string(),
    );
    replace(
        &mut files,
        "pyproject.toml",
        "__MODULES__",
        &modules.to_string(),
    );
    replace(&mut files, "README.md", "__DB__", db);
    for (file, body) in files {
        out.insert(format!("{dir}/{file}"), body);
    }
    patch["scripts"]["test:backend"] = "python3 -B -m unittest discover -s services/backend".into();
    out[".gitignore"] = format!(
        "{}.venv/\n__pycache__/\n*.py[cod]\n*.egg-info/\n",
        out[".gitignore"].as_str().unwrap()
    )
    .into();
    Ok(())
}
