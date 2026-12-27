// Local review tool only. No app imports this code or ships its output.
// node tools/hd-card-pilot/run.mjs [--offline]
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { activeSets } from "../../src/data/sets.js";
import { getCardSourceId } from "../../src/lib/cardSourceIdentity.js";
import { getCardImageUrl } from "../../src/utils/assetUrls.js";
import { calculateVisualDescriptor, createCachedImageLoader } from "../../scripts/build-scanner-visual-index.mjs";
import { compareVisualDescriptors } from "../../src/lib/cardScanner/localVisual/visualDescriptors.js";

// Same historical snapshot as PackDex's card integrity audit. Resolve exact
// provider URLs from metadata, including the case-sensitive GG and _A IDs.
const revision = "8b4e387930ead7be6595b4d4c59b7ba7a3a79f08";
const output = new URL("./local/", import.meta.url);
const cache = createCachedImageLoader({
  cachePath: fileURLToPath(new URL("cache/", output)),
  offline: process.argv.includes("--offline"),
});
const special151 = activeSets.find(s => s.id === "151").cards.filter(c =>
  /\bex\b/i.test(c.name) || c.rarity === "Special Illustration Rare"
);
const ids = new Set(special151.map(c => c.id));
if (ids.size !== 32) throw new Error("Review the pilot list after catalog changes.");
const sources = new Map();
async function lookup(set, card) {
  const id = getCardSourceId(card, set.id);
  const prefix = id.split("-")[0];
  if (!/^[a-zA-Z0-9]+$/.test(prefix)) throw new Error("Invalid source set");
  if (!sources.has(prefix)) {
    const url = `https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/${revision}/cards/en/${prefix}.json`;
    sources.set(prefix, cache.load(url).then(bytes => JSON.parse(bytes)));
  }
  const list = await sources.get(prefix);
  const matches = list.filter(row => row.id.toLowerCase() === id.toLowerCase());
  const row = matches[0];
  if (matches.length !== 1 || row.name !== card.name || row.number !== card.number)
    throw new Error(`Check identity for ${id} (${row?.name} #${row?.number})`);
  return row;
}

async function readImage(url, origin) {
  if (new URL(url).origin !== origin) throw new Error("Unexpected image source");
  const data = await cache.load(url);
  const { width, height, format } = await sharp(data).metadata();
  if (format !== "png" || !width || !height) throw new Error("Check file format");
  return { data, width, height };
}

async function measure(id) {
  const matches = activeSets.flatMap(set => set.cards.filter(c => c.id === id).map(card => ({ set, card })));
  if (matches.length !== 1) throw new Error("Missing or ambiguous PackDex printing");
  const { set, card } = matches[0];
  const source = await lookup(set, card);
  const previewUrl = getCardImageUrl(card);
  const preview = await readImage(previewUrl, "https://assets.pack-dex.com");
  // Same selection as the large-image Colab notebook. Never substitute
  // another scan, a small file or a guessed URL if this field is missing.
  const hdUrl = source.images.large;
  const original = await readImage(hdUrl, "https://images.pokemontcg.io");

  // Compare both images on the same pixel grid. Different sampling scales
  // otherwise penalize small text and busy foil textures.
  const reference = await sharp(original.data).resize(preview.width, preview.height, { fit: "fill" }).png().toBuffer();
  const visual = compareVisualDescriptors(
    await calculateVisualDescriptor(preview.data), await calculateVisualDescriptor(reference)
  );
  const adequate = original.width >= 700 && original.height >= 1000 && original.width >= 2 * preview.width &&
    original.height >= 2 * preview.height &&
    Math.abs(original.width / original.height - preview.width / preview.height) <= .015;
  const sameFile = original.data.equals(preview.data);
  const status = sameFile ? "identical" :
    adequate && visual.score >= .95 && visual.artwork.pHash >= .9 ? "candidate" : "review";
  const webp = await sharp(original.data).webp({ quality: 90, effort: 5, smartSubsample: true }).toBuffer();
  await writeFile(new URL(id + ".png", output), preview.data);
  if (!sameFile) await writeFile(new URL(id + ".source.png", output), original.data);
  await writeFile(new URL(id + ".webp", output), webp);
  return {
    id, name: card.name, set: set.name, setId: set.id, number: card.number, rarity: source.rarity,
    status, source: "./local/" + id + (sameFile ? ".png" : ".source.png"),
    preview: "./local/" + id + ".png", hd: "./local/" + id + ".webp",
    previewWidth: preview.width, previewHeight: preview.height, previewBytes: preview.data.length,
    hdWidth: original.width, hdHeight: original.height, hdBytes: webp.length,
    sourceId: source.id, previewUrl, hdUrl, sourceBytes: original.data.length,
    similarity: +visual.score.toFixed(4),
  };
}

await mkdir(output, { recursive: true });
const cards = [];
const failures = [];
// Sequential by design, with cached originals for repeat, offline experiments.
for (const id of ids) {
  try {
    const card = await measure(id);
    cards.push(card);
    console.log(id, card.status, card.previewWidth, card.hdWidth, card.previewBytes, card.hdBytes, card.similarity);
  } catch (error) {
    const reason = error.cause?.message || error.message;
    failures.push({ id, reason });
    console.warn(id, reason);
    if (/ENOTFOUND|HTTP (403|429)/.test(reason)) break;
  }
}
const totals = Object.fromEntries(["previewBytes", "hdBytes", "sourceBytes"].map(key =>
  [key, cards.reduce((n, card) => n + card[key], 0)]
));
const counts = Object.fromEntries(["candidate", "identical", "review"].map(key =>
  [key, cards.filter(c => c.status === key).length]
));
console.log({ compared: cards.length, expected: ids.size, ...counts, ...totals, ...cache.stats });
if (cards.length) {
  await writeFile(new URL("report.json", output), JSON.stringify({ revision, counts, totals, cards, failures }, null, 2) + "\n");
}
if (counts.candidate !== ids.size) process.exitCode = 1;
