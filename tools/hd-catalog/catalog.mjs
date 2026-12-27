import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { activeSets } from "../../src/data/sets.js";
import { getCardSourceId } from "../../src/lib/cardSourceIdentity.js";
import { getPullableCollectionCards } from "../../src/utils/collectionStorage.js";
import { getCardImageUrl } from "../../src/utils/assetUrls.js";
import { root, atomic } from "./acquire.mjs";

export const revision = "90f27d0e14cefe48ccb2b8922a7a356b2fcf0072";
const folder = join(root, ".input", "catalog");
const cache = new Map();
async function cardList(code) {
  assert(/^[a-zA-Z0-9]+$/.test(code));
  if (!cache.has(code)) {
    const target = join(folder, code + ".json");
    let data;
    try { data = await readFile(target); }
    catch (error) {
      if (error.code !== "ENOENT" || process.argv.includes("--offline")) throw error;
      const res = await fetch("https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/" + revision + "/cards/en/" + code + ".json", { signal: AbortSignal.timeout(30000) });
      assert(res.ok, code);
      data = Buffer.from(await res.arrayBuffer());
      JSON.parse(data);
      await atomic(target, data);
    }
    const list = JSON.parse(data);
    const byId = new Map(list.map(c => [c.id.toLowerCase(), c]));
    assert.equal(byId.size, list.length);
    cache.set(code, byId);
  }
  return cache.get(code);
}
export async function catalog() {
  await mkdir(folder, { recursive: true });
  const cards = [];
  for (const set of activeSets) {
    for (const card of getPullableCollectionCards(set)) {
      const code = getCardSourceId(card, set.id);
      const src = (await cardList(code.split("-")[0])).get(code.toLowerCase());
      const id = card.id;
      assert(src && src.name === card.name, id);
      // The provider's number field says 60 but both scans show 080/086.
      const fossil = id === "black-bolt-60-antique-cover-fossil" && src.id === "zsv10pt5-80" && card.number === "80";
      assert(src.number === card.number || fossil, id);
      const preview = getCardImageUrl(card);
      assert(["https://assets.pack-dex.com","https://images.scrydex.com"].includes(new URL(preview).origin));
      const large = src.images.large;
      const origin = new URL(large).origin;
      assert(origin === "https://images.pokemontcg.io" || origin === "https://images.scrydex.com");
      const priority = /\bex\b/i.test(card.name) || card.rarity === "Special Illustration Rare" ? (set.id === "151" ? 1 : 2)
        : ["Common","Uncommon"].includes(card.rarity) ? 5 : ["Rare","Rare Holo"].includes(card.rarity) ? 4 : 3;
      cards.push({ id, setId: set.id, sourceId: src.id, number: card.number, name: card.name, rarity: card.rarity, priority, preview, large });
    }
  }
  assert.equal(new Set(cards.map(c => c.id)).size, cards.length);
  return cards.sort((a,b) => a.priority - b.priority);
}
