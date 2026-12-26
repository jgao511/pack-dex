import assert from "node:assert/strict";
import test from "node:test";
import { sets } from "../src/data/sets.js";
import { getSetCollectionProgress, getPullableCollectionCards, markCardsCollected, markCardCollected } from "../src/utils/collectionStorage.js";

test("a trade takes 151 below 100% and a fresh pull of the missing card restores completion", () => {
  const set = sets.find(s => s.id === "151");
  const cards = getPullableCollectionCards(set);
  assert.equal(cards.length,207);
  const full = markCardsCollected({}, cards, set.id, 1);
  assert.equal(getSetCollectionProgress(full, set).percent,100);
  const outgoing = cards[1];
  const remaining = structuredClone(full);
  delete remaining[set.id][outgoing.id];
  assert.deepEqual(getSetCollectionProgress(remaining,set), {collected:206, total:207, percent:99});
  const restored = markCardCollected(remaining, outgoing, set.id, 2);
  assert.equal(getSetCollectionProgress(restored,set).percent,100);
  assert.deepEqual(restored[set.id][outgoing.id], {count:1, firstCollectedAt:2, lastCollectedAt:2});
  assert.equal(full[set.id][outgoing.id].firstCollectedAt,1);
});
