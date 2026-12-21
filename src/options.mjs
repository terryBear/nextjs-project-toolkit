import { files, kit, hash } from "./plan.mjs";
export function database(out, patch, db, turbo, name) {
  const templates = files(kit + "templates/database/" + db);
  const dir = turbo ? "packages/db" : "src/lib/db";
  const deps =
    db === "mongo"
      ? { mongoose: "9.13.6" }
      : db === "postgres"
        ? { "drizzle-orm": "0.45.4", pg: "8.23.1" }
        : { "@supabase/supabase-js": "2.120.1", pg: "8.23.1" };
  if (db === "supabase") {
    patch.devDependencies.supabase = "3.7.0";
    templates["config.toml"] = templates["config.toml"].replace(
      "PROJECT_ID",
      "toolkit-" + hash(name).slice(0, 12),
    );
  }
  if (db === "postgres") patch.devDependencies["@types/pg"] = "8.23.1";
  if (turbo) {
    out[dir + "/package.json"] = {
      name: "@repo/db",
      type: "module",
      private: true,
      version: "0.1.0",
      exports: "./index.ts",
      dependencies: deps,
      devDependencies: {
        typescript: "5.9.3",
        "@types/node": "24.10.1",
        ...(db === "postgres" ? { "@types/pg": "8.23.1" } : {}),
      },
      scripts: { "check-types": "tsc --noEmit" },
    };
    out[dir + "/tsconfig.json"] = {
      compilerOptions: {
        strict: true,
        skipLibCheck: true,
        target: "ES2022",
        module: "preserve",
        moduleResolution: "bundler",
        noEmit: true,
      },
      include: ["*.ts"],
    };
    if (out["apps/web/package.json"])
      out["apps/web/package.json"].dependencies["@repo/db"] = "workspace:*";
  } else patch.dependencies = deps;
  for (const [file, body] of Object.entries(templates))
    out[
      (db === "supabase" && file !== "index.ts" ? "supabase" : dir) + "/" + file
    ] = body;
  out[dir + "/local.mjs"] = files(kit + "templates/database")["local.mjs"];
  for (const op of ["up", "down", "seed", "migrate", "test"])
    patch.scripts[op === "test" ? "test:db" : "db:" + op] =
      "node " + dir + "/local.mjs " + op;
  out[".env.example"] +=
    db === "mongo"
      ? "MONGODB_URI=\n"
      : db === "supabase"
        ? "SUPABASE_URL=\nSUPABASE_ANON_KEY=\n"
        : "DATABASE_URL=\n";
  out["docs/database.md"] = `# Local database

Run \`pnpm db:up\` with Docker running. Follow the local connection instructions and copy only runtime values to \`.env.local\`. Never commit credentials. The app entry point is \`${dir}/index.ts\`.

Run \`pnpm db:migrate\` for schema changes and \`pnpm db:seed\` for a synthetic example. Seed is additive. Keep reviewed migrations in version control. Run \`pnpm test:db\` to test on a separate temporary database. Use \`pnpm db:down\` to stop local services. Persistent data stays on disk. After a restart, check the local URL again because Docker may assign a new port. Keep local databases on a trusted machine.

Back up the database before changing a schema. Test restoration into a disposable database. On failure stop writes, review which changes applied and use a reviewed forward migration or restore the verified backup. Remote migrations require separate credentials and a reviewed provider procedure.
`;
}
export function deploy(out, target, turbo) {
  const templates = files(kit + "templates/deploy");
  const prefix = turbo ? "apps/web/" : "";
  const include = (key) => {
    out[key] = templates[key].replaceAll("__APP__", prefix);
  };
  if (target === "vercel") {
    out["vercel.json"] = {
      framework: "nextjs",
      buildCommand: turbo
        ? "pnpm exec turbo run build --filter=@repo/web"
        : "pnpm build",
      installCommand: "pnpm install --frozen-lockfile",
    };
    if (turbo) {
      delete out["vercel.json"];
      out["apps/web/vercel.json"] = {
        framework: "nextjs",
        buildCommand: "pnpm build",
      };
      out["docs/vercel.md"] =
        "Set the Vercel project root to apps/web. Include workspace files outside the project root. Use the root lockfile. Configure preview and production secrets separately.\n";
    }
    return;
  }
  include("Dockerfile");
  include(".dockerignore");
  if (target === "railway") include("railway.toml");
  if (target === "cloud-run") include("cloudbuild.yaml");
}
