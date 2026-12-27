// Stage a private pilot outside both web and native public directories.
// Run with the local output folder of tools/hd-card-pilot/run.mjs.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
import cards from "../src/data/151.json" with { type: "json" };
import { getCardSourceId } from "../src/lib/cardSourceIdentity.js";

assert(process.argv[2], "Supply the pilot report directory");
const input = resolve(process.argv[2]);
const output = new URL("../.hd-local/", import.meta.url);
const report = JSON.parse(await readFile(resolve(input, "report.json"), "utf8"));
const selected = cards.filter(c => /\bex\b/i.test(c.name) || c.rarity === "Special Illustration Rare");
assert.equal(selected.length, 32);
const files = {};
for (const dir of ["hd/", "previews/"]) await mkdir(new URL(dir, output), { recursive: true });
for (const card of selected) {
  const entry = report.cards.find(c => c.id === card.id);
  assert(entry?.status === "candidate" && entry.setId === "151", card.id);
  assert.equal(entry.name, card.name);
  assert.equal(entry.number, card.number);
  assert.equal(entry.sourceId, getCardSourceId(card, "151"));
  const preview = await readFile(resolve(input, card.id + ".png"));
  const art = await readFile(resolve(input, card.id + ".webp"));
  const meta = await sharp(art).metadata();
  assert(meta.format === "webp" && meta.width === entry.hdWidth && meta.height === entry.hdHeight);
  assert(meta.width >= 700 && meta.height >= 1000 && art.length === entry.hdBytes);
  assert.equal(preview.length, entry.previewBytes);
  const version = createHash("sha256").update(art).digest("hex").slice(0, 16);
  const filename = card.id + "-" + version + ".webp";
  await writeFile(new URL("previews/" + card.id + ".png", output), preview);
  await writeFile(new URL("hd/" + filename, output), art);
  files[card.id] = filename;
}
await writeFile(new URL("hd/151.json", output), JSON.stringify({ version: 1, images: files }));
console.log("Staged", Object.keys(files).length, "151 image pairs and the local availability list.");
