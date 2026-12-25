import assert from "node:assert/strict";
import test from "node:test";
import {
  MOBILE_ONBOARDING_VERSION,
  createTutorialPack,
  getCommunityStatItems,
  getTutorialSets,
  getTutorialShowcaseCards,
  hasCompletedMobileOnboarding,
  isMobileOnboardingEligible,
  markMobileOnboardingComplete,
  readMobileOnboardingState,
  resetMobileOnboarding,
  restoreTutorialPack,
  TUTORIAL_HIT_POOLS,
  writeMobileOnboardingState,
} from "../mobile-app/src/lib/mobileOnboarding.js";
import { isCardAllowedInPackSlot } from "../src/utils/packGenerator.js";
import {
  MOBILE_ONBOARDING_STATE_KEY,
  readMobileOnboardingBootstrapState,
} from "../mobile-app/src/lib/mobileOnboardingBootstrap.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test("tutorial choices derive the newest released set and include 151 and Prismatic Evolutions", () => {
  const choices = getTutorialSets(new Date("2026-07-26T12:00:00Z"));
  assert.deepEqual(choices.map((set) => set.id), ["pitch-black", "151", "prismatic-evolutions"]);
});

test("new and curated tutorial choices show real cards from their own set", () => {
  const choices = getTutorialSets(new Date("2026-12-24T12:00:00Z"));
  for (const set of choices) {
    const cards = getTutorialShowcaseCards(set);
    assert.equal(cards.length, 3, set.id);
    assert.ok(cards.every((card) => card.image && set.cards.includes(card)), set.id);
  }
});

test("each tutorial pack keeps its valid normal slots and guarantees a curated mid-tier hit", () => {
  for (const set of getTutorialSets(new Date("2026-07-26T12:00:00Z"))) {
    const pack = createTutorialPack(set, "stable-test-device");
    assert.equal(pack.length, 10);
    pack.forEach((card, index) => assert.equal(isCardAllowedInPackSlot(card, index, set), true, `${set.id} card ${index} is valid`));
    const showcaseHits = pack
      .map((card, index) => ({ card, index }))
      .filter(({ card }) => /Illustration Rare/i.test(String(card.rarity || "")));
    assert.ok(showcaseHits.length >= 1, `${set.id} has a showcase hit`);
    assert.ok(showcaseHits.some(({ index }) => index === 8), `${set.id} places its showcase hit in the eligible hit slot`);
    assert.equal(TUTORIAL_HIT_POOLS[set.id].includes(pack.at(-1)?.id), false, `${set.id} never places a curated guarantee in the final rare slot`);
    assert.equal(pack.isGodPack, false);
    assert.equal(pack.onboardingTutorial, true);
  }
});

test("resumable tutorial cards restore from catalog ids without serializing the full catalog", () => {
  const set = getTutorialSets(new Date("2026-07-26T12:00:00Z"))[0];
  const pack = createTutorialPack(set, "restore-device");
  const restored = restoreTutorialPack({ setId: set.id, cardIds: pack.map((card) => card.id) });
  assert.equal(restored.set.id, set.id);
  assert.deepEqual(restored.cards.map((card) => card.id), pack.map((card) => card.id));
});

test("versioned completion and replay touch only onboarding keys", () => {
  const storage = memoryStorage();
  storage.setItem("unrelated", "keep");
  writeMobileOnboardingState({ step: "choose-set" }, storage);
  assert.equal(readMobileOnboardingState(storage).version, MOBILE_ONBOARDING_VERSION);
  markMobileOnboardingComplete(storage);
  assert.equal(hasCompletedMobileOnboarding(storage), true);
  assert.equal(readMobileOnboardingState(storage), null);
  resetMobileOnboarding(storage);
  assert.equal(hasCompletedMobileOnboarding(storage), false);
  assert.equal(storage.getItem("unrelated"), "keep");
});

test("lightweight startup reads only valid resumable onboarding state", () => {
  const storage = memoryStorage();
  storage.setItem(MOBILE_ONBOARDING_STATE_KEY, JSON.stringify({ version: MOBILE_ONBOARDING_VERSION, step: "collection", setId: "151" }));
  assert.equal(readMobileOnboardingBootstrapState(storage)?.step, "collection");

  storage.setItem(MOBILE_ONBOARDING_STATE_KEY, "not-json");
  assert.equal(readMobileOnboardingBootstrapState(storage), null);
});

test("a new device starts onboarding, even after following the old welcome page", () => {
  const storage = memoryStorage();
  storage.setItem("packdex_welcome_seen_v1", "1");
  assert.equal(isMobileOnboardingEligible({ storage }), true);
  assert.equal(isMobileOnboardingEligible({ storage, search: "?utm_source=linkedin" }), true);
  assert.equal(isMobileOnboardingEligible({ storage, search: "?desktop=1" }), false);
  markMobileOnboardingComplete(storage);
  assert.equal(isMobileOnboardingEligible({ storage }), false);
  resetMobileOnboarding(storage);
  assert.equal(isMobileOnboardingEligible({ storage }), true);
});

test("existing desktop and mobile players skip first-run onboarding but can resume a tutorial", () => {
  const supabaseUrl = "https://example.supabase.co";
  for (const [key, value] of [
    ["packdex_buy_me_a_coffee_guest_lifetime_packs_v1", "1"],
    ["packdex_guest_lifetime_packs_v1", "1"],
    ["packdex-profile-stats", JSON.stringify({ packsOpened: 3 })],
    ["sb-example-auth-token", "present"],
  ]) {
    const storage = memoryStorage();
    storage.setItem(key, value);
    assert.equal(isMobileOnboardingEligible({ storage, supabaseUrl }), false, key);
    writeMobileOnboardingState({ step: "choose-set" }, storage);
    assert.equal(isMobileOnboardingEligible({ storage, supabaseUrl }), true, key);
    assert.equal(storage.getItem(key), value);
  }
});

test("direct links keep their destination and a tutorial reload can return to Explore", () => {
  const storage = memoryStorage();
  for (const pathname of ["/mobile-app/explore/pokemon/6", "/mobile-app/share/test", "/mobile-app/auth/callback", "/mobile-app/reset-password"]) {
    assert.equal(isMobileOnboardingEligible({ storage, pathname }), false);
  }
  assert.equal(isMobileOnboardingEligible({ storage, search: "?tab=profile" }), false);
  writeMobileOnboardingState({ step: "explore", pokemon: { id: 6 } }, storage);
  assert.equal(isMobileOnboardingEligible({ storage, pathname: "/mobile-app/explore/pokemon/6" }), true);
});

test("community statistics preserve order and skip only unavailable fields", () => {
  assert.deepEqual(getCommunityStatItems({
    packsOpened: 1_284_392,
    cardsPulled: 12_843_920,
    popularSetName: "Prismatic Evolutions",
  }), [
    { rawValue: 1_284_392, label: "packs opened" },
    { rawValue: 12_843_920, label: "cards pulled" },
    { value: "Prismatic Evolutions", label: "most popular set this week" },
  ]);
  assert.deepEqual(getCommunityStatItems({
    packsOpened: 1_284_392,
    popularSetName: "Prismatic Evolutions",
  }), [
    { rawValue: 1_284_392, label: "packs opened" },
    { value: "Prismatic Evolutions", label: "most popular set this week" },
  ]);
});
