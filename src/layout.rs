use crate::Result;
use crate::inspect::{Files, templates};
use serde_json::{Value, json};

pub fn merge(parts: &[&Value]) -> Value {
    let mut result = Files::new();
    for part in parts {
        if let Some(values) = part.as_object() {
            result.extend(values.clone());
        }
    }
    Value::Object(result)
}

fn local(name: &str, options: Value) -> Value {
    merge(&[
        &json!({"name":name,"version":"0.1.0","private":true}),
        &options,
    ])
}

pub fn replace(files: &mut Files, key: &str, from: &str, to: &str) {
    files[key] = files[key].as_str().unwrap().replace(from, to).into();
}

pub fn layout(name: &str, turbo: bool, p: &Value) -> Result<(Files, Value)> {
    let mut app = templates("templates/next")?;
    let mut out = templates("templates/turbo")?;
    let scripts = &p["webScripts"];
    let next = merge(&[&p["next"], &p["react"]]);
    let mut pkg = local(
        name,
        json!({
            "packageManager":"pnpm@12.29.0", "engines":{"node":">=22.23.5"},
            "scripts":scripts, "dependencies":merge(&[&next,&p["ui"]]),
            "devDependencies":merge(&[&p["types"],&p["tailwind"]])
        }),
    );
    if !turbo {
        let yaml = out["pnpm-workspace.yaml"].as_str().unwrap();
        let (_, builds) = yaml
            .split_once("allowBuilds:")
            .ok_or("Missing pnpm build policy")?;
        app.insert(
            "pnpm-workspace.yaml".into(),
            format!("allowBuilds:{builds}").into(),
        );
        return Ok((app, pkg));
    }
    let mut ts: Value = serde_json::from_str(app["tsconfig.json"].as_str().unwrap())?;
    let mut base = ts["compilerOptions"].take();
    for key in ["plugins", "paths"] {
        base.as_object_mut().unwrap().shift_remove(key);
    }
    out.insert(
        "packages/typescript-config/package.json".into(),
        local("@repo/typescript-config", json!({})),
    );
    out.insert(
        "packages/typescript-config/base.json".into(),
        json!({"compilerOptions":base}),
    );
    let eslint = &p["tools"]["eslint"];
    out.insert(
        "packages/eslint-config/package.json".into(),
        local(
            "@repo/eslint-config",
            json!({
                "type":"module","exports":"./index.mjs","dependencies":eslint
            }),
        ),
    );
    out.insert(
        "packages/eslint-config/index.mjs".into(),
        app["eslint.config.mjs"].clone(),
    );
    let shared = merge(&[
        &json!({"@repo/typescript-config":"workspace:*","@repo/eslint-config":"workspace:*"}),
        &p["types"],
        &json!({"eslint":eslint["eslint"]}),
        &p["tailwind"],
    ]);
    out.insert(
        "packages/ui/package.json".into(),
        local(
            "@repo/ui",
            json!({
                "exports":{"./hooks/*":"./src/hooks/*.ts","./components/*":"./src/components/*.tsx",
                    "./lib/*":"./src/lib/*.ts","./styles.css":"./src/styles/globals.css"},
                "dependencies":merge(&[&p["ui"],&p["react"]]),"devDependencies":shared,
                "scripts":{"lint":scripts["lint"],"check-types":scripts["check-types"]}
            }),
        ),
    );
    out.insert(
        "packages/ui/tsconfig.json".into(),
        json!({"extends":"@repo/typescript-config/base.json","include":["src"]}),
    );
    out.insert(
        "packages/ui/eslint.config.mjs".into(),
        r#"import { resolve } from "node:path";
import config from "@repo/eslint-config";

const rootDir = resolve(import.meta.dirname, "../../apps/web");
const uiConfig = [...config, { settings: { next: { rootDir } } }];
export default uiConfig;
"#
        .into(),
    );
    let button = "src/components/ui/button.tsx";
    replace(&mut app, button, "@/lib/utils", "../lib/utils");
    out.insert(
        "packages/ui/src/components/button.tsx".into(),
        app.shift_remove(button).unwrap(),
    );
    out.insert(
        "packages/ui/src/lib/utils.ts".into(),
        app.shift_remove("src/lib/utils.ts").unwrap(),
    );
    let css = "src/app/globals.css";
    replace(
        &mut app,
        css,
        "@import \"tailwindcss\";",
        "@import \"tailwindcss\";\n@source \"../\";",
    );
    out.insert(
        "packages/ui/src/styles/globals.css".into(),
        app[css].clone(),
    );
    let mut config: Value = serde_json::from_str(app["components.json"].as_str().unwrap())?;
    config["aliases"]["ui"] = "@repo/ui/components".into();
    config["aliases"]["utils"] = "@repo/ui/lib/utils".into();
    config["tailwind"]["css"] = "../../packages/ui/src/styles/globals.css".into();
    app["components.json"] = config.clone();
    config["tailwind"]["css"] = "src/styles/globals.css".into();
    for key in ["components", "lib", "hooks"] {
        config["aliases"][key] = format!("@repo/ui/{key}").into();
    }
    out.insert("packages/ui/components.json".into(), config);
    app[css] = "@import \"@repo/ui/styles.css\";\n@source \"./\";\n".into();
    replace(
        &mut app,
        "src/app/page.tsx",
        "@/components/ui/button",
        "@repo/ui/components/button",
    );
    app["eslint.config.mjs"] = "export {default} from \"@repo/eslint-config\";\n".into();
    ts["extends"] = "@repo/typescript-config/base.json".into();
    ts["compilerOptions"] = json!({"plugins":[{"name":"next"}],"paths":{"@/*":["./src/*"]}});
    app["tsconfig.json"] = ts;
    replace(
        &mut app,
        "next.config.mjs",
        "poweredByHeader:",
        "transpilePackages: [\"@repo/ui\"],\n  outputFileTracingRoot: resolve(import.meta.dirname, \"../..\"),\n  poweredByHeader:",
    );
    app["next.config.mjs"] = format!(
        "import {{ resolve }} from \"node:path\";\n{}",
        app["next.config.mjs"].as_str().unwrap()
    )
    .into();
    app.insert(
        "package.json".into(),
        local(
            "@repo/web",
            json!({
                "scripts": scripts,
                "dependencies": merge(&[&next, &json!({"@repo/ui": "workspace:*"})]),
                "devDependencies": shared
            }),
        ),
    );
    for (file, body) in app {
        out.insert(format!("apps/web/{file}"), body);
    }
    pkg["scripts"] = json!({
        "dev": "turbo run dev",
        "build": "turbo run build",
        "start": "pnpm --filter @repo/web start",
        "lint": "turbo run lint",
        "check-types": "turbo run check-types"
    });
    pkg["dependencies"] = json!({});
    pkg["devDependencies"] = merge(&[
        &p["types"],
        &next,
        &json!({"@repo/eslint-config":"workspace:*","turbo":"2.11.17"}),
    ]);
    Ok((out, pkg))
}
