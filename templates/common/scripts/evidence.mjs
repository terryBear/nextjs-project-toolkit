import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  copyFileSync,
  lstatSync,
  existsSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
const {
  positionals: [op],
  values: o,
} = parseArgs({
  allowPositionals: true,
  options: {
    before: { type: "string" },
    after: { type: "string" },
    reviewed: { type: "string" },
    synthetic: { type: "boolean" },
  },
});
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const dir = resolve(".evidence");
if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
  throw Error("Evidence folder is a symlink");
const frames = ["desktop", "phone"].flatMap((size) =>
  ["light", "dark"].flatMap((theme) =>
    ["before", "after"].map((side) => ({
      size,
      theme,
      side,
      file: [size, theme, side].join("-") + ".png",
    })),
  ),
);
function digest(folder = dir) {
  const h = createHash("sha256");
  for (const { file } of frames) {
    if (!lstatSync(join(folder, file)).isFile())
      throw Error("Unexpected image type");
    const data = readFileSync(join(folder, file));
    if (!data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
      throw Error("Expected PNG");
    h.update(data);
  }
  return h.digest("hex");
}
if (op === "capture") {
  if (!o.synthetic)
    throw Error("Use only seeded synthetic fixtures. Confirm with --synthetic");
  const urls = { before: new URL(o.before), after: new URL(o.after) };
  for (const u of Object.values(urls))
    if (
      !["127.0.0.1", "localhost"].includes(u.hostname) ||
      u.protocol !== "http:" ||
      u.username ||
      u.password ||
      u.search ||
      u.hash
    )
      throw Error("Use local HTTP URLs without secrets or query strings");
  if (urls.before.href === urls.after.href)
    throw Error("Use separate base and candidate servers");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  mkdirSync(dir, { recursive: true });
  try {
    for (const { size, theme, side, file } of frames) {
      const page = await browser.newPage({
        viewport: { width: size === "phone" ? 375 : 1440, height: 900 },
        colorScheme: theme,
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === urls[side].origin
          ? route.continue()
          : route.abort(),
      );
      const response = await page.goto(urls[side].href);
      if (!response?.ok()) throw Error("Page failed " + side);
      await page.evaluate(() => document.fonts.ready);
      const path = join(dir, file);
      if (lstatSync(path, { throwIfNoEntry: false })?.isFile() === false)
        throw Error("Unsafe image path");
      writeFileSync(
        path,
        await page.screenshot({
          animations: "disabled",
          fullPage: true,
          mask: [page.locator("input, textarea, [data-sensitive]")],
        }),
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log(
    "Review the eight local images for private data. Batch",
    digest(),
  );
} else if (op === "publish") {
  const key = digest();
  if (o.reviewed !== key)
    throw Error(
      "Review the actual images, then pass --reviewed with the capture digest",
    );
  if (process.env.CI)
    throw Error("Publish from a trusted local checkout after visual review");
  const remote = git("remote", "get-url", "origin");
  const match = remote.match(
    /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/,
  );
  if (!match && !remote.startsWith("/"))
    throw Error("Expected GitHub or local test remote");
  const checkout = mkdtempSync(join(tmpdir(), "pr-assets-"));
  try {
    const local = (...args) => git("-C", checkout, ...args);
    local("init", "-q", "-b", "pr-assets");
    local("remote", "add", "origin", remote);
    if (local("ls-remote", "--heads", "origin", "pr-assets")) {
      local("fetch", "-q", "--depth=1", "origin", "pr-assets");
      local("reset", "--hard", "FETCH_HEAD");
    }
    const dest = join(checkout, key);
    if (existsSync(dest)) throw Error("Evidence already published");
    mkdirSync(dest);
    for (const { file } of frames)
      copyFileSync(join(dir, file), join(dest, file));
    if (digest(dest) !== key) throw Error("Evidence changed during review");
    local("add", "--", key);
    local("commit", "-qm", "docs: attach reviewed browser evidence");
    local("push", "origin", "HEAD:refs/heads/pr-assets");
    const base = match
      ? "https://github.com/" + match[1] + "/blob/pr-assets/"
      : remote + "/";
    console.log("| Size | Before | After |\n|---|---|---|");
    for (const f of frames.filter((f) => f.side === "before")) {
      const prefix = base + key + "/" + f.size + "-" + f.theme + "-";
      console.log(
        "| " +
          f.size +
          " " +
          f.theme +
          " | ![Before](" +
          prefix +
          "before.png?raw=1) | ![After](" +
          prefix +
          "after.png?raw=1) |",
      );
    }
  } finally {
    rmSync(checkout, { recursive: true, force: true });
  }
} else throw Error("Choose capture or publish");
