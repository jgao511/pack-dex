import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { activeSets } from "../src/data/sets.js";
import { getPullableCollectionCards } from "../src/utils/collectionStorage.js";
import { getCardSourceId } from "../src/lib/cardSourceIdentity.js";
import { createHdCardArt } from "../src/lib/hdCardArt.js";
import { checkPrinting, indexReviews, reviewedResult, reviews } from "../tools/hd-catalog/reviewed.mjs";
import { filename } from "../tools/hd-catalog/encode.mjs";

const example = reviews.values().next().value;
const manifest = async key => JSON.parse(await readFile(new URL("../src/lib/hd-manifests/" + key + ".json", import.meta.url)));

test("reviewed faces are English, sufficiently large and pinned to allowed sources and unique digests", () => {
  for (const change of [
    { language: "ja" }, { number: "00" }, { review: "" }, { width: 599 }, { height: 799 },
    { width: 1024, height: 1024 }, { bytes: 0 }, { sourceHash: "abc" }, { previewHash: "" },
    { webpHash: example.webpHash.slice(0, 16) }, { source: "unlisted" },
    { url: "https://pkmncards.com.example.org/wp-content/uploads/file.jpg" },
    { page: "http://pkmncards.com/card/example/" },
  ]) assert.throws(() => indexReviews([{ ...example, ...change }]));
  assert.throws(() => indexReviews([example, { ...example, id: "another" }]));
  assert.throws(() => indexReviews([example, example]));
});

test("an approval can only resolve its exact held printing, never a ready or missing result", () => {
  const original = { ...example, status: "art", hd: [600, 825], size: [245, 342] };
  for (const field of ["id", "setId", "sourceId", "number", "name", "rarity"]) {
    assert.throws(() => reviewedResult(example, { ...original, [field]: "different" }));
  }
  for (const status of ["ready", "identical", "error", undefined]) {
    assert.throws(() => reviewedResult(example, { ...original, status }));
  }
  assert.throws(() => reviewedResult(example, undefined));
  for (const status of ["art", "size"]) {
    const row = reviewedResult(example, { ...original, status });
    assert.equal(row.status, "ready");
    assert.deepEqual(row.hd, [example.width, example.height]);
    assert.equal(row.file, filename(example.id, example.webpHash));
  }
  assert.equal(original.status, "art");
});

test("reviewed faces resolve to their exact collectible and shipped content hash, preserving all Arceus variants", async () => {
  const art = createHdCardArt({ read: manifest, decode: () => ({}) });
  for (const review of reviews.values()) {
    const set = activeSets.find(s => s.id === review.setId);
    const card = getPullableCollectionCards(set).find(c => c.id === review.id);
    checkPrinting(review, { ...card, setId: set.id, sourceId: getCardSourceId(card, set.id) });
    assert.equal(art.key(card, set), card.id);
    assert.equal(await art.load(card.id), "https://assets.pack-dex.com/hd/v1/" + review.file);
  }
  const variants = await Promise.all(["pl4-94", "pl4-95", "pl4-96"].map(id => art.load(id)));
  assert(variants.every(Boolean));
  assert.equal(new Set(variants).size, 3);
});

test("Evolutions Venusaur previews have a different frame and remain preview-only", async () => {
  const images = (await manifest("xy12")).images;
  for (const id of ["xy12-1-venusaur-ex", "xy12-2-m_venusaur-ex"]) {
    assert(!reviews.has(id));
    assert(!Object.hasOwn(images, id));
  }
});
