import assert from "node:assert/strict";
import { filename } from "./encode.mjs";
import records from "./reviewed.json" with { type: "json" };

const sources = {
  "PkmnCards": ["https://pkmncards.com/card/", "https://pkmncards.com/wp-content/uploads/"],
  "Bulbagarden Archives": ["https://archives.bulbagarden.net/wiki/File:", "https://archives.bulbagarden.net/media/upload/"],
  "Malie": ["https://malie.io/static/listings/", "https://cdn.malie.io/file/malie-io/art/cards/png/en_US/"],
};

// Approval pins one specific reviewed face to one printing and one preview.
// This never changes the match thresholds used by the automatic catalog.
export function indexReviews(rows) {
  const index = new Map();
  const hashes = new Set();
  for (const row of rows) {
    const { id, source, page, url, width, height } = row;
    assert(Object.hasOwn(sources, source), id);
    const [pages, images] = sources[source];
    assert(new URL(page).href.startsWith(pages) && new URL(url).href.startsWith(images), id);
    assert(row.language === "en" && row.printing.split("/")[0] === row.number && row.review.trim(), id);
    assert(Number.isInteger(width) && Number.isInteger(height) && width >= 600 && height >= 800 &&
      width * height <= 16e6 && Math.abs(width / height - 0.716) <= 0.025, id);
    assert(Number.isSafeInteger(row.bytes) && row.bytes > 0, id);
    for (const hash of [row.sourceHash, row.previewHash, row.webpHash]) assert.match(hash, /^[a-f0-9]{64}$/, id);
    assert(!index.has(id) && !hashes.has(row.sourceHash) && !hashes.has(row.webpHash), "Duplicate review: " + id);
    hashes.add(row.sourceHash);
    hashes.add(row.webpHash);
    index.set(id, { ...row, file: filename(id, row.webpHash) });
  }
  return index;
}

export const reviews = indexReviews(records);

export function checkPrinting(review, card) {
  for (const field of ["id", "setId", "sourceId", "number", "name", "rarity"]) {
    assert.equal(review[field], card?.[field], review.id + " " + field);
  }
}

export function reviewedResult(review, original) {
  checkPrinting(review, original);
  assert(["art", "size"].includes(original.status), "Expected a held printing: " + review.id);
  return { ...original, status: "ready", hd: [review.width, review.height], file: review.file, bytes: review.bytes };
}
