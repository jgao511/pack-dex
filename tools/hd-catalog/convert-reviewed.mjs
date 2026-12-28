import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import { acquire, atomic, root, sha } from "./acquire.mjs";
import { catalog } from "./catalog.mjs";
import { encode } from "./encode.mjs";
import { checkPrinting, reviews } from "./reviewed.mjs";

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);
sharp.concurrency(1);
sharp.cache({ memory: 48, files: 0, items: 16 });
const dir = join(root, "reviewed");
await mkdir(dir, { recursive: true });
const cards = new Map((await catalog()).map(c => [c.id, c]));
const curl = promisify(execFile);

async function sourceBytes(review) {
  const path = join(dir, review.sourceHash);
  let bytes;
  try { bytes = await readFile(path); }
  catch (error) {
    if (error.code !== "ENOENT" || process.argv.includes("--offline")) throw error;
    // Only the HTTPS image paths admitted by indexReviews, no redirects.
    const { stdout } = await curl("curl", [
      "--disable", "--fail", "--silent", "--show-error", "--max-time", "40",
      "--proto", "=https", "--user-agent", "PackDexArtworkReview/1.0 (+https://www.pack-dex.com/)",
      "--url", review.url,
    ], { encoding: "buffer", maxBuffer: 16e6, windowsHide: true });
    assert.equal(sha(stdout), review.sourceHash, "Changed source: " + review.id);
    await atomic(path, stdout);
    bytes = stdout;
  }
  assert.equal(sha(bytes), review.sourceHash, review.id);
  return bytes;
}

async function convert(review) {
  const card = cards.get(review.id);
  checkPrinting(review, card);
  const preview = await acquire(card.preview);
  assert.equal(sha(preview), review.previewHash, "Changed preview: " + review.id);
  const original = await sourceBytes(review);
  const image = sharp(original, { failOn: "warning", limitInputPixels: 16e6 });
  const { width, height, pages, format, orientation } = await image.metadata();
  const low = await sharp(preview, { failOn: "warning" }).metadata();
  assert(["jpeg", "png", "webp"].includes(format) && (pages ?? 1) === 1 && (orientation ?? 1) === 1, review.id);
  assert(width === review.width && height === review.height &&
    width >= 1.5 * low.width && height >= 1.5 * low.height &&
    Math.abs(width / height - low.width / low.height) <= 0.016, review.id);
  const { webp, hash, file } = await encode(review.id, original);
  assert.equal(hash, review.webpHash, "Re-review changed encoder output: " + review.id);
  assert.equal(webp.length, review.bytes);
  await atomic(join(dir, file), webp);
}

const queue = reviews.values();
async function worker() {
  for (const review of queue) await convert(review);
}
await Promise.all([worker(), worker()]);
console.log("Verified and staged", reviews.size, "reviewed originals");
