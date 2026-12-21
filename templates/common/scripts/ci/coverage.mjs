import { existsSync, readFileSync } from "node:fs";
const path = "tests/coverage-baseline.json";
const summary = JSON.parse(
  readFileSync("coverage/coverage-summary.json"),
).total;
const current = Object.fromEntries(
  ["lines", "branches", "functions", "statements"].map((k) => [
    k,
    summary[k].pct,
  ]),
);
if (existsSync(path)) {
  const baseline = JSON.parse(readFileSync(path));
  for (const [key, value] of Object.entries(baseline))
    if (!Number.isFinite(current[key]) || current[key] < value)
      throw Error("Coverage fell for " + key);
}
console.log(JSON.stringify(current, null, 2));
