import { spawnSync } from "node:child_process";
import fs from "node:fs";
const pkg = JSON.parse(fs.readFileSync("package.json"));
const pm =
  process.env.npm_config_user_agent?.split("/")[0] ||
  pkg.packageManager?.split("@")[0] ||
  "pnpm";
for (const task of process.argv.slice(2)) {
  if (!pkg.scripts?.[task]) {
    console.warn("Skipped missing task:", task);
    continue;
  }
  const result = spawnSync(pm, ["run", task], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
