import assert from "node:assert/strict";
import test from "node:test";
import { activeSets } from "../src/data/sets.js";
import {
  generateForcedGodPack, generatePack, GOD_PACK_CONFIG, getRarityCategory,
  getVintagePullBucket, isCardAllowedInPackSlot,
} from "../src/utils/packGenerator.js";
import { buildRevealPlan, isFullGodPack, isRevealHit } from "../mobile-app/src/lib/revealEffects.js";

const set = id => activeSets.find(s => s.id === id);
function find(id, predicate) {
  const card = set(id).cards.find(c => predicate(c, set(id)));
  assert.ok(card, `Missing sample in ${id}`);
  return card;
}
const sample = (id, rarity) => find(id, (c, s) => getRarityCategory(c, s) === rarity);

// Reproduce rolls through the same entry point as the mobile set picker.
// Only the RNG is seeded. The generator builds the pack and its metadata.
function openSeededPack(t, expansion, seed) {
  let state = seed;
  const random = t.mock.method(Math, "random", () => {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  });
  try {
    return generatePack(expansion);
  } finally {
    random.mock.restore();
  }
}

test("ordinary 151 double hits use slots 9 and 10 and never put an IR before an SIR", t => {
  const expansion = set("151");
  for (const [seed, art, rare] of [[73, "illustrationRare", "doubleRare"], [29, "specialIllustrationRare", "ultraRare"]]) {
    const pack = openSeededPack(t, expansion, seed);
    assert.equal(pack.isGodPack, false);
    assert.ok(pack.every((card, index) => isCardAllowedInPackSlot(card, index, expansion)));
    assert.deepEqual(pack.slice(8).map(card => getRarityCategory(card, expansion)), [art, rare]);
    assert.deepEqual(buildRevealPlan(pack, expansion), [...Array(8).fill("normal"), "focus", "focus"]);
  }
});

test("English 151 Demi-God Packs end in exactly one complete starter line", t => {
  const expansion = set("151");
  for (const [seed, numbers] of [[1972, [166, 167, 198]], [4552, [168, 169, 199]], [9713, [170, 171, 200]]]) {
    const pack = openSeededPack(t, expansion, seed);
    assert.equal(pack.godPackFormat, "151_THREE_CARD_EVOLUTION_LINE");
    assert.ok(pack.slice(0, 7).every((card, index) => isCardAllowedInPackSlot(card, index, expansion)));
    assert.deepEqual(pack.slice(7).map(card => Number(card.number)), numbers);
    assert.deepEqual(buildRevealPlan(pack, expansion), [...Array(7).fill("normal"), "quick", "quick", "focus"]);
  }
});

test("full Prismatic roll reserves its only celebration for the completed grid", t => {
  const expansion = set("prismatic-evolutions");
  const pack = openSeededPack(t, expansion, 1972);
  assert.equal(pack.godPackFormat, "PRISMATIC_FULL_EEVEELUTION_PACK");
  assert.equal(pack[0].name, "Eevee");
  assert.equal(pack[0].parallelType, "masterBall");
  assert.equal(new Set(pack.map(card => card.id)).size, 10);
  assert.ok(pack.slice(1).every(card => getRarityCategory(card, expansion) === "specialIllustrationRare"));
  assert.equal(isFullGodPack(pack), true);
  assert.deepEqual(buildRevealPlan(pack, expansion), Array(10).fill("normal"));
});

test("each active set classifies by its own catalog and ordinary cards never become hits just for being last", () => {
  for (const s of activeSets) {
    const effects = buildRevealPlan(s.cards, s);
    assert.equal(effects.length, s.cards.length);
    const onlyCommons = s.cards.every(c => getRarityCategory(c, s) === "common");
    assert.equal(effects.includes("focus"), !onlyCommons, s.id);
    for (const [i, card] of s.cards.entries()) {
      const category = getRarityCategory(card, s);
      if (["common", "uncommon", "pikachu"].includes(category)) {
        assert.equal(effects[i], "normal", card.id);
      } else if (!["rare", "holoRare", "radiantRare"].includes(category)) {
        assert.equal(effects[i], "focus", card.id);
      }
    }
  }
});

test("base holos and early replacement holos trigger, ordinary reverses and guaranteed foils don't", () => {
  for (const [id, slot] of [["base-set", 10], ["expedition-base-set", 4], ["ex-ruby-sapphire", 4]]) {
    const holo = sample(id, "holoRare");
    assert.equal(isRevealHit(holo, set(id), slot), true);
    assert.equal(isRevealHit({ ...holo, packPullBucket: "normal" }, set(id), slot), false);
    assert.equal(isRevealHit({ ...holo, isReverseHolo: true }, set(id), slot), false);
  }
  assert.equal(isRevealHit(sample("expedition-base-set", "holoRare"), set("expedition-base-set"), 7), false);
  for (const id of ["dragon-vault", "celebrations", "pokemon-go", "champions-path"]) {
    assert.equal(isRevealHit(sample(id, "holoRare"), set(id), 3), false, id);
  }
  assert.equal(isRevealHit(sample("dragon-vault", "secretRare"), set("dragon-vault"), 4), true);
  assert.equal(isRevealHit(sample("g1", "radiantRare"), set("g1"), 8), false);
  assert.equal(isRevealHit(sample("30th-celebration", "pikachu"), set("30th-celebration"), 4), false);
});

test("rare sheets and subsets are recognized even when the printing just says Rare", () => {
  for (const [id, bucket] of [
    ["ex-team-rocket-returns", "goldStar"], ["ex-unseen-forces", "unown"],
    ["diamond-pearl-stormfront", "shiny"], ["platinum-rising-rivals", "rotom"],
    ["platinum-arceus", "arceus"], ["heartgold-soulsilver", "prime"],
    ["heartgold-soulsilver", "legend"], ["call-of-legends", "shinyLegend"],
    ["black-white-plasma-storm", "aceSpec"],
  ]) {
    const card = find(id, (c, s) => getVintagePullBucket(c, s) === bucket);
    assert.equal(isRevealHit({ ...card, packPullBucket: bucket }, set(id), 8), true, id);
  }
  for (const [id, category] of [
    ["xy12", "breakRare"], ["ultra-prism", "prismStar"], ["shining-fates", "shinyRare"],
    ["brilliant-stars", "trainerGallery"], ["crown-zenith", "galarianGallery"],
    ["crown-zenith", "radiantRare"], ["celebrations", "classicCollection"],
    ["151", "doubleRare"], ["151", "illustrationRare"], ["151", "specialIllustrationRare"],
    ["ascended-heroes", "megaAttackRare"], ["30th-celebration", "rgbRare"],
  ]) assert.equal(isRevealHit(sample(id, category), set(id), 2), true, id);
});

test("first, nonconsecutive, duplicate, adjacent, and final hits are independent", () => {
  const hit = sample("151", "illustrationRare");
  const rare = sample("151", "rare");
  const pack = Object.freeze([hit, rare, hit, hit, rare]);
  assert.deepEqual(buildRevealPlan(pack, set("151")), ["focus", "normal", "focus", "focus", "normal"]);
  assert.deepEqual(buildRevealPlan([rare, hit], set("151")), ["normal", "focus"]);
  assert.deepEqual(buildRevealPlan([rare, rare], set("151")), ["normal", "normal"]);
});

for (const [id, config] of Object.entries(GOD_PACK_CONFIG)) {
  for (const { format } of config.formats || [config]) {
    test(`generated and compact welcome reward • ${format}`, () => {
      const pack = generateForcedGodPack(set(id), undefined, format);
      assert.equal(pack.godPackFormat, format);
      assert.ok(pack.isGodPack);
      const compact = Object.assign(pack.map(({ name, number, rarity, rarityCategory, id }) =>
        ({ name, number, rarity, rarityCategory, id })), { isGodPack: true, godPackFormat: format });
      const before = JSON.stringify(pack);
      const plan = buildRevealPlan(pack, set(id));
      const demi = pack.godPackType === "demiGodPack";
      assert.deepEqual(plan, demi
        ? [...Array(7).fill("normal"), "quick", "quick", "focus"]
        : Array(10).fill("normal"));
      assert.equal(isFullGodPack(pack), !demi);
      assert.equal(isFullGodPack(compact), !demi);
      assert.equal(isFullGodPack([...pack]), false);
      assert.deepEqual(buildRevealPlan(compact, set(id)), plan);
      const order = new Set([9, 0, 4, 1, 7, 3, 5, 2, 6, 8]);
      const tap = buildRevealPlan(pack, set(id), order);
      assert.equal(tap[9], demi ? "quick" : "normal");
      assert.equal(tap[8], demi ? "focus" : "normal");
      assert.equal(JSON.stringify(pack), before);
    });
  }
}
