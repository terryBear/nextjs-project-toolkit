import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const { db, layout } = JSON.parse(readFileSync(".project-toolkit.json"));
const action = process.argv[2];
if (
  !["up", "down", "migrate", "seed", "test"].includes(action) ||
  !["postgres", "mongo", "supabase"].includes(db)
)
  throw Error("Unknown database operation");
const testing = action === "test";
const mongo = db === "mongo",
  supabase = db === "supabase";
const id = createHash("sha256")
  .update(process.cwd())
  .digest("hex")
  .slice(0, 12);
const name = "next-" + db + "-" + (testing ? randomUUID() : id);
const dir = layout === "turbo" ? "packages/db" : "src/lib/db";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const cli = (...args) =>
  execFileSync("supabase", args, { encoding: "utf8" }).trim();
const port = mongo ? "27017" : "5432";
const database = supabase
  ? "postgres"
  : testing
    ? "toolkit_test"
    : "toolkit_dev";
const owner = "00000000-0000-4000-8000-000000000001";
let created, url, runtimeKey;
try {
  if (supabase && !testing) {
    if (action === "down") {
      console.log(
        cli(
          "stop",
          "--project-id",
          readFileSync("supabase/config.toml", "utf8").match(
            /project_id = "([^"]+)"/,
          )[1],
        ),
      );
      process.exit(0);
    }
    if (action === "up") cli("start");
    const status = JSON.parse(cli("status", "-o", "json"));
    url = status.DB_URL;
    const u = new URL(url);
    if (!["127.0.0.1", "localhost"].includes(u.hostname) || u.port !== "55322")
      throw Error("Expected this local Supabase stack");
    if (action === "up") {
      console.log("Use supabase status locally for the URL and anon key.");
      process.exit(0);
    }
    if (action === "migrate") {
      console.log(cli("migration", "up"));
      process.exit(0);
    }
  } else {
    if (action === "up" || testing) {
      const image = mongo
        ? "mongo:8.0"
        : supabase
          ? "public.ecr.aws/supabase/postgres:17.6.1.159"
          : "postgres:16-alpine";
      const args = [
        "run",
        "-d",
        "--name",
        name,
        "--label",
        "next-toolkit=" + id,
        "-p",
        "127.0.0.1::" + port,
      ];
      if (!testing)
        args.push(
          "-v",
          name + "-data:" + (mongo ? "/data/db" : "/var/lib/postgresql/data"),
        );
      if (!mongo)
        args.push(
          "-e",
          "POSTGRES_DB=" + database,
          "-e",
          "POSTGRES_PASSWORD=" + randomUUID(),
        );
      if (!mongo && !supabase)
        args.push("-e", "TOOLKIT_RUNTIME_PASSWORD=" + randomUUID());
      if (
        testing ||
        !docker("ps", "-a", "--filter", "name=^/" + name + "$", "-q")
      )
        created = docker(...args, image);
    }
    let container = JSON.parse(docker("inspect", created || name))[0];
    assert.equal(container.Config.Labels["next-toolkit"], id);
    if (testing) assert.equal(container.Id, created);
    if (action === "down") {
      docker("stop", container.Id);
      process.exit(0);
    }
    if (action === "up" && !container.State.Running) {
      docker("start", container.Id);
      container = JSON.parse(docker("inspect", container.Id))[0];
    }
    if (!container.State.Running)
      throw Error("Run db:up before accessing the local database");
    runtimeKey = container.Config.Env.find((s) =>
      s.startsWith("TOOLKIT_RUNTIME_PASSWORD="),
    )?.split("=")[1];
    const binding = container.NetworkSettings.Ports[port + "/tcp"][0];
    assert.equal(binding.HostIp, "127.0.0.1");
    const addr = "127.0.0.1:" + binding.HostPort + "/" + database;
    const password = container.Config.Env.find((s) =>
      s.startsWith("POSTGRES_PASSWORD="),
    )?.split("=")[1];
    url = mongo
      ? "mongodb://" + addr
      : "postgresql://postgres:" + password + "@" + addr;
    if (testing) assert.equal(new URL(url).pathname, "/" + database);
  }
  if (mongo) {
    const { default: mongoose } = await import("mongoose");
    const c = await mongoose
      .createConnection(url, { serverSelectionTimeoutMS: 30000 })
      .asPromise();
    try {
      const notes = c.collection("notes");
      if (action === "up")
        console.log("Set MONGODB_URI=" + url + " in .env.local");
      if (action === "migrate" || testing)
        await notes.createIndex({ id: 1 }, { unique: true });
      if (action === "seed" || testing)
        await notes.updateOne(
          { id: "demo" },
          { $setOnInsert: { body: "Sample" } },
          { upsert: true },
        );
      if (testing) {
        await notes.createIndex({ id: 1 }, { unique: true });
        assert.equal((await notes.findOne({ id: "demo" })).body, "Sample");
      }
    } finally {
      await c.close();
    }
  } else {
    const { Client } = await import("pg");
    let c;
    for (let i = 0; i < 60; i++) {
      c = new Client({ connectionString: url });
      try {
        await c.connect();
        break;
      } catch (e) {
        await c.end().catch(() => {});
        if (i === 59) throw e;
        await wait(500);
      }
    }
    try {
      if (!supabase) {
        if (action === "up" || testing) {
          const key = runtimeKey;
          if (!/^[a-f0-9-]{36}$/.test(key))
            throw Error("Unexpected local role configuration");
          await c.query(
            "DO $$ BEGIN CREATE ROLE app_runtime LOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$",
          );
          await c.query("ALTER ROLE app_runtime PASSWORD '" + key + "'");
          if (!testing) {
            if (process.stdout.isTTY)
              console.log(
                "Local runtime URL for .env.local only",
                url.replace(/postgres:[^@]+@/, "app_runtime:" + key + "@"),
              );
            else
              console.log(
                "Run db:up in a local terminal to view the runtime URL.",
              );
          }
        }
        if (action === "migrate" || testing) {
          const { drizzle } = await import("drizzle-orm/node-postgres");
          const { migrate } =
            await import("drizzle-orm/node-postgres/migrator");
          await c.query("select pg_advisory_lock(451302)");
          try {
            for (let i = 0; i < (testing ? 2 : 1); i++)
              await migrate(drizzle(c), {
                migrationsFolder: dir + "/migrations",
              });
          } finally {
            await c.query("select pg_advisory_unlock(451302)");
          }
        }
      } else if (testing) {
        const { readdirSync } = await import("node:fs");
        for (const file of readdirSync("supabase/migrations")
          .filter((f) => f.endsWith(".sql"))
          .sort())
          await c.query(readFileSync("supabase/migrations/" + file, "utf8"));
      }
      if (action === "seed" || testing)
        await c.query(
          supabase
            ? "INSERT INTO notes(id,body,owner_id) VALUES ('demo','Sample',$1) ON CONFLICT DO NOTHING"
            : "INSERT INTO notes(id,body) VALUES ('demo','Sample') ON CONFLICT DO NOTHING",
          supabase ? [owner] : [],
        );
      if (testing) {
        const rows = async () =>
          (await c.query("SELECT * FROM notes WHERE id='demo'")).rowCount;
        if (supabase) {
          await c.query("SET ROLE anon");
          assert.equal(await rows(), 0);
          await c.query("SET ROLE authenticated");
          await c.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
            owner,
          ]);
        } else await c.query("SET ROLE app_runtime");
        assert.equal(await rows(), 1);
      }
    } finally {
      await c.end();
    }
  }
  if (testing) console.log(db, "isolated checks passed");
} finally {
  if (testing && created) docker("rm", "-fv", created);
}
