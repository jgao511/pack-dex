import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Exercise the component's async functions with controlled completion order.
const source = await readFile(new URL("../mobile-app/src/App.jsx", import.meta.url), "utf8");
const names = [
  "accountGuard", "inventoryGuard", "refreshAfterTrade", "refreshWishlist",
  "performAccountScopedStateLoad", "loadAccountScopedState", "clearAccountScopedState",
];
const functions = names.map(name => {
  const match = source.match(new RegExp("  (?:async )?function " + name + "\\([\\s\\S]*?\\n  \\}"));
  assert.ok(match, name);
  return match[0];
}).join("\n");

const alice = { id: "alice" };
const ref = current => ({ current });
const noop = () => {};
function component() {
  const state = {
    localTradeLab: false, supabase: {}, onboardingTestMode: false, EMPTY_STATS: {},
    ACCOUNT_STATE_FRESH_MS: 60_000, countDevRequest: noop,
    accountStateLoadGenerationRef: ref(0), tradeRequestRef: ref(0), tradeRefreshRef: ref(0),
    currentUserRef: ref(alice), lastAccountScopedUserIdRef: ref(alice.id),
    accountLoadPromisesRef: ref(new Map()), accountLoadedAtRef: ref(new Map()),
    achievementCacheByUserIdRef: ref(new Map()), lastAchievementsLoadedUserIdRef: ref(""),
    clearAchievementCheckScheduler: noop, clearCachedSupabaseUser: noop, cancelPendingCloudPullSync: noop,
    loadCollection: () => ({}), loadGuestLifetimePacks: () => 0, loadBinders: () => [],
    loadUserAchievements: noop, loadPersistedBinders: () => [], loadCloudProfileStats: () => ({}),
    syncPendingCloudPulls: noop, getPendingCloudPulls: () => [], mergePendingCloudPullsIntoCollection: data => data,
    loadWishlist: () => [], collection: "prior", setCollection: rows => { state.collection = rows; },
    setWishlistEntries: rows => { state.wishlist = rows; },
    setUser: user => { state.currentUserRef.current = user; },
  };
  for (const [setter] of functions.matchAll(/\bset[A-Z]\w+(?=\()/g)) state[setter] ??= noop;
  runInNewContext(functions, state);
  return state;
}

test("a missing or different Supabase session cannot replace account inventory with an empty collection", async t => {
  const clientUrl = new URL("../src/lib/supabaseClient.js", import.meta.url).href;
  const hook = registerHooks({
    load(url, context, next) {
      if (url !== clientUrl) return next(url, context);
      return { format: "module", shortCircuit: true,
        source: "export const supabase = {}; export const isSupabaseConfigured = true;" };
    },
  });
  t.after(() => hook.deregister());
  const { supabase } = await import(clientUrl);
  const { loadCloudCollection } = await import("../mobile-app/src/lib/cloudCollection.js");
  for (const user of [null, { id: "bob" }]) {
    supabase.auth = { getUser: async () => ({ data: { user } }) };
    await assert.rejects(loadCloudCollection({ expectedUserId: alice.id }), /session changed/);
  }
});

test("a failed same-account refresh preserves the prior collection and allows immediate retry", async () => {
  const app = component();
  app.loadCloudCollection = async () => { throw new Error("offline"); };
  await app.loadAccountScopedState(alice);
  assert.equal(app.collection, "prior");
  app.loadCloudCollection = ({ expectedUserId }) => expectedUserId;
  await app.loadAccountScopedState(alice);
  assert.equal(app.collection, "alice");
});

test("a slow account load and old wishlist cannot replace an accepted trade", async () => {
  const app = component();
  const read = Promise.withResolvers(), wish = Promise.withResolvers(), started = Promise.withResolvers();
  app.loadCloudCollection = () => { started.resolve(); return read.promise; };
  app.loadWishlist = () => wish.promise;
  const hydration = app.loadAccountScopedState(alice);
  const wishlist = app.refreshWishlist(alice);
  await started.promise;
  app.loadCloudCollection = () => "after";
  app.loadWishlist = () => "after wishes";
  await app.refreshAfterTrade(alice.id);
  read.resolve("before");
  wish.resolve("before wishes");
  await Promise.all([hydration, wishlist]);
  assert.equal(app.collection, "after");
  assert.equal(app.wishlist, "after wishes");
});

test("signing out invalidates old trades and account loads even on immediate re-login", async () => {
  const app = component();
  const old = Promise.withResolvers(), started = Promise.withResolvers();
  app.loadCloudCollection = () => { started.resolve(); return old.promise; };
  const hydration = app.loadAccountScopedState(alice);
  await started.promise;
  const trade = app.refreshAfterTrade(alice.id);
  app.clearAccountScopedState();
  app.loadCloudCollection = () => "new session";
  await app.loadAccountScopedState(alice);
  old.resolve("old session");
  await Promise.all([hydration, trade]);
  assert.equal(app.collection, "new session");
});
