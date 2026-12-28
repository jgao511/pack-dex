// Publish only validated, content-addressed images. Only successfully read
// public objects can appear in a subsequent website release.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFile, copyFile, mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { constants, setPriority } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import { activeSets } from "../../src/data/sets.js";
import { reviews, checkPrinting } from "../hd-catalog/reviewed.mjs";
import { catalog } from "../hd-catalog/catalog.mjs";

const flags = process.argv.slice(2);
const pilot = flags.includes("--pilot");
const reviewed = flags.includes("--reviewed");
assert(!(pilot && reviewed));
if (reviewed) {
  setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);
  sharp.concurrency(1);
}
const watch = flags.includes("--watch");
const upload = flags.includes("--upload");
assert(!(watch && flags.includes("--recheck")), "Use --recheck in a single pass");
const root = resolve(".hd-local/release");
const endpoint = upload ? process.env.PACKDEX_R2_ENDPOINT ||
  (await readFile(resolve(root, "endpoint.txt"), "utf8")).trim() : "";
const input = resolve(reviewed ? ".hd-local/catalog/reviewed" : pilot ? ".hd-local/hd" : ".hd-local/catalog/hd");
const log = resolve(root, "verified.jsonl");
const assets = "https://assets.pack-dex.com/hd/v1/";
if (upload) assert(/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint));
await mkdir(root, { recursive: true });
const known = new Map(activeSets.map(set => [set.id, new Set(set.cards.map(c => c.id))]));
const sha = data => createHash("sha256").update(data).digest("hex");
const stem = id => id.replace("?", "~3f").replace("!", "~21");
const verified = new Map();
try {
  for (const line of (await readFile(log, "utf8")).trim().split("\n").filter(Boolean)) {
    const entry = JSON.parse(line);
    verified.set(entry.file, entry);
  }
} catch (e) { if (e.code !== "ENOENT") throw e; }

async function candidates() {
  const rows = [];
  if (reviewed) {
    const cards = new Map((await catalog()).map(c => [c.id, c]));
    for (const review of reviews.values()) {
      checkPrinting(review, cards.get(review.id));
      const { id, file, setId } = review;
      if (!verified.has(file) || flags.includes("--recheck")) rows.push({ id, file, setId });
    }
    return rows;
  }
  for (const [setId, ids] of known) {
    if (pilot && setId !== "151") continue;
    let manifest;
    try { manifest = JSON.parse(await readFile(resolve(input, setId + ".json"), "utf8")); }
    catch (e) { if (e.code === "ENOENT") continue; throw e; }
    assert.equal(manifest.version, 1);
    for (const [id, file] of Object.entries(manifest.images)) {
      assert(ids.has(id) && /^[a-zA-Z0-9._~-]+-[0-9a-f]{16}\.webp$/.test(file) &&
        file.slice(0, -22) === stem(id), id + " invalid mapping: " + file);
      if (!verified.has(file) || flags.includes("--recheck")) rows.push({ id, file, setId });
    }
  }
  return rows;
}

function sync(queue) {
  const args = ["--profile", "r2", "--endpoint-url", endpoint, "--no-cli-pager",
    "s3", "sync", queue, "s3://pokemoncards/hd/v1/", "--exclude", "*", "--include", "*.webp",
    "--size-only", "--content-type", "image/webp", "--cache-control", "public, max-age=31536000, immutable",
    "--no-follow-symlinks", "--only-show-errors"];
  return new Promise((done, reject) => {
    const proc = spawn("aws", args, { stdio: "inherit", windowsHide: true });
    proc.once("error", reject);
    proc.once("exit", code => code === 0 ? done() : reject(new Error("R2 sync exited " + code)));
  });
}

async function pool(list, n, fn) {
  const tasks = list.values();
  await Promise.all(Array.from({ length: n }, async () => {
    for (const item of tasks) await fn(item);
  }));
}
async function check(row) {
  const url = assets + encodeURIComponent(row.file);
  for (let i = 0; ; i++) {
    try {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(25000) });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type") || "", /^image\/webp/i);
      const body = Buffer.from(await response.arrayBuffer());
      assert.equal(sha(body), row.hash);
      const meta = await sharp(body).metadata();
      assert(meta.format === "webp" && meta.width >= 600 && meta.height >= 800, "undersized HD image");
      if (reviewed) {
        const expected = reviews.get(row.id);
        assert(meta.width === expected.width && meta.height === expected.height && body.length === expected.bytes, row.id);
      }
      await sharp(body, { failOn: "warning" }).raw().toBuffer();
      return { ...row, width: meta.width, height: meta.height, bytes: body.length,
        time: new Date().toISOString() };
    } catch (e) {
      if (i >= 3) throw e;
      await wait(1300 * 2 ** i);
    }
  }
}
async function publish(batch) {
  // Never include files from a different or interrupted batch in an upload.
  const queue = upload ? await mkdtemp(resolve(root, "queue-")) : undefined;
  await pool(batch, 6, async row => {
    const original = resolve(input, row.file);
    row.hash = sha(await readFile(original));
    if (reviewed) assert.equal(row.hash, reviews.get(row.id).webpHash, row.id);
    assert.equal(row.file, stem(row.id) + "-" + row.hash.slice(0, 16) + ".webp");
    if (upload) await copyFile(original, resolve(queue, row.file));
  });
  if (upload) await sync(queue);
  const problems = [];
  let writes = Promise.resolve();
  await pool(batch, reviewed ? 2 : 8, async row => {
    try {
      const result = await check(row);
      writes = writes.then(() => appendFile(log, JSON.stringify(result) + "\n"));
      await writes;
      verified.set(row.file, result);
      if (upload) await rm(resolve(queue, row.file), { force: true });
    } catch (e) { problems.push({ id: row.id, error: e.message }); }
  });
  await writes;
  if (upload && !problems.length) await rmdir(queue);
  if (problems.length) {
    await appendFile(resolve(root, "errors.jsonl"), problems.map(p => JSON.stringify(p) + "\n").join(""));
    console.error("Unverified", problems.slice(0, 3));
  }
  const status = { updated: new Date().toISOString(), batch: batch.length, verified: verified.size,
    bytes: [...verified.values()].reduce((s, row) => s + row.bytes, 0), failed: problems.length };
  console.log(status);
  await writeFile(resolve(root, "status.json"), JSON.stringify(status));
  if (problems.length && !watch) process.exitCode = 1;
}

let last = Date.now();
do {
  let finish = false;
  try { await readFile(resolve(root, "finish")); finish = true; }
  catch (e) { if (e.code !== "ENOENT") throw e; }
  const items = await candidates();
  if (items.length && (!watch || finish || items.length >= 400 || Date.now() - last > 105000)) {
    for (let i = 0; i < items.length; i += 600) await publish(items.slice(i, i + 600));
    last = Date.now();
  }
  if (!watch || finish) {
    if (watch && (await candidates()).length) process.exitCode = 1;
    break;
  }
  await wait(12000);
} while (true);
console.log("Verified public images", verified.size);
