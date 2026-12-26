import { getVintagePackRule } from "../../../src/data/vintagePackRules.js";
import { getRarityCategory, getVintagePullBucket, isHigherThanRare } from "../../../src/utils/packGenerator.js";

// A printed Rare can be a chase when drawn from a special sheet.
const vintageSubsets = new Set(["shiny", "shinyLegend", "arceus", "rotom", "unown", "foilEnergy"]);

export function isRevealHit(card, set, index) {
  if (!card) return false;
  if (card.parallelType === "masterBall") return true;
  const category = getRarityCategory(card, set);
  const vintage = getVintagePackRule(set);
  if (vintage) {
    const bucket = card.packPullBucket || getVintagePullBucket(card, set);
    if (vintageSubsets.has(bucket)) return true;
    if (category === "holoRare") {
      // Early untagged reverse slots can reuse the same printing as a real holo.
      // In e-Card and early EX packs the actual holo can replace a common.
      if (vintage.allFoil || card.isReverseHolo || bucket === "normal") return false;
      const reverseStart = vintage.commonSlots + (vintage.basicEnergySlots || 0) + vintage.uncommonSlots;
      const reverse = index >= reverseStart && index < reverseStart + (vintage.reverseSlots || 0);
      return !reverse || card.packPullBucket === "holoRare";
    }
    if (vintage.type === "legendaryTreasures" && /^RC/i.test(card.number) && category === "rare") return true;
  }

  // Generations also has common/uncommon Radiant Collection cards. Their
  // subset name alone can classify them as Radiant Rare in the foil renderer.
  if (category === "radiantRare" && /^(common|uncommon)$/i.test(card.rarity)) return false;
  return isHigherThanRare({ rarityCategory: category });
}

// Both English Demi-God formats also contain ten cards. Only the full
// formats reserve the entire pack for one shared finish.
const fullFormats = new Set([
  "PRISMATIC_FULL_EEVEELUTION_PACK", "BLACK_BOLT_9_IR_1_SIR",
  "WHITE_FLARE_9_IR_1_SIR", "ASCENDED_HEROES_3_MAR_7_SIR",
]);

export function isFullGodPack(pack) {
  return Boolean(pack.isGodPack && pack.length === 10 && fullFormats.has(pack.godPackFormat));
}

export function buildRevealPlan(cards, set, tapOrder) {
  if (isFullGodPack(cards)) return cards.map(() => "normal");
  const plan = cards.map((card, i) => isRevealHit(card, set, i) ? "focus" : "normal");
  if (!cards.isGodPack) return plan;
  // Demi-God Packs keep their three individual reveals in the player's order.
  const order = new Set([...(tapOrder || []), ...plan.keys()]);
  const hits = [...order].filter(i => plan[i] === "focus");
  if (hits.length === 3) {
    for (const index of hits.slice(0, -1)) plan[index] = "quick";
  }
  return plan;
}
