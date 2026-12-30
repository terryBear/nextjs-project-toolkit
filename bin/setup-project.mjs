#!/usr/bin/env node
// Keep existing npm bins, agent links and node invocations working after the Rust migration.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const binary = fileURLToPath(new URL("../target/release/setup-project", import.meta.url));
const result = spawnSync(binary, process.argv.slice(2), { stdio: "inherit" });
if (result.error) {
  console.error(result.error.code === "ENOENT"
    ? "Build the toolkit first with cargo build --release --locked in the toolkit checkout."
    : result.error.message);
}
process.exitCode = result.status ?? 1;
