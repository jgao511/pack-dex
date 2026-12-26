import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { clearCachedSupabaseUser } from "../src/lib/sessionUserCache.js";
import { sets } from "../src/data/sets.js";

const url = new URL("../src/lib/supabaseClient.js", import.meta.url).href;
const hook = registerHooks({
  load(id, context, next) {
    if (id !== url) return next(id, context);
    return { format: "module", shortCircuit: true, source:
      "export const supabase = {}; export const isSupabaseConfigured = true;" };
  }
});
const { supabase } = await import(url);
const desktop = await import("../src/lib/cloudCollection.js");
const mobile = await import("../mobile-app/src/lib/cloudCollection.js");
hook.deregister();

const setId = "delta-reign";
const [traded, kept, received, pending] = sets.find(set => set.id === setId).cards;
const receipt = { user_id: "alice", set_id: setId, client_event_id: "saved" };
const row = card => ({ set_id: setId, card_id: card.id, quantity: 1 });
const afterTrade = [row(kept), row(received)];

async function setup(t, api, alreadyProcessed = false) {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  globalThis.window = { localStorage: storage };
  t.after(() => { delete globalThis.window; });
  clearCachedSupabaseUser(supabase);
  supabase.auth = { getUser: async () => ({ data: { user: { id: "alice" } } }) };
  const key = api.PENDING_CLOUD_PULLS_KEY + ":acknowledged-overlay:v1";
  api.enqueuePendingCloudPull([traded, kept], setId, "alice", "saved");
  const result = await api.syncPendingCloudPulls("alice", {
    storage, validateUser: false, requestTimeoutMs: 0, now: () => 10,
    client: { async rpc() { return { data: [{
      client_event_id: "saved", accepted: true, recorded: !alreadyProcessed,
      already_processed: alreadyProcessed, packs_opened: 1, total_cards_pulled: 2
    }] }; } }
  });
  assert.equal(result.saved, 1);
  const f = {
    page: () => ({ data: afterTrade }),
    check: () => ({ data: [] }),
    event: () => ({ data: receipt }),
    overlays: () => JSON.parse(storage.getItem(key)),
    write: entries => storage.setItem(key, JSON.stringify(entries)),
    queue: () => storage.getItem(api.PENDING_CLOUD_PULLS_KEY),
    display: async () => api.mergePendingCloudPullsIntoCollection(await api.loadCloudCollection(), "alice")[setId],
    reads: []
  };
  supabase.from = table => {
    const filters = {};
    return {
      select() { return this; },
      eq(column, value) { filters[column] = value; return this; },
      in(column, value) { filters[column] = value; return this; },
      order() { return this; },
      range() { return f.page(); },
      limit() { f.reads.push([table, filters]); return f.check(); },
      maybeSingle() { f.reads.push([table, filters]); return f.event(); },
    };
  };
  return f;
}

for (const [surface, api] of Object.entries({ desktop, mobile })) {
  test(surface + " last copy traded before first snapshot stays gone and the other pull counts once", async t => {
    const f = await setup(t, api, surface === "desktop");
    api.enqueuePendingCloudPull([pending], setId, "alice", "unsaved");
    const queue = f.queue();
    for (let i = 0; i < 2; i++) {
      const view = await f.display();
      assert.equal(view[traded.id], undefined);
      for (const card of [kept, received, pending]) assert.equal(view[card.id].count, 1);
      assert.deepEqual(f.overlays(), []);
      assert.equal(f.queue(), queue);
    }
    assert.deepEqual(f.reads, [
      ["user_collection", { user_id: "alice", set_id: setId, card_id: [traded.id] }],
      ["user_pack_open_events", receipt],
    ]);
  });

  test(surface + " an inconclusive recheck never discards the saved pack", async t => {
    const f = await setup(t, api);
    const original = f.overlays();
    for (const check of [
      () => ({ data: [row(traded)] }), () => ({ data: null }),
      () => ({ data: [], error: new Error("query failed") }), () => { throw new Error("offline"); }
    ]) {
      f.check = check;
      await f.display();
      assert.deepEqual(f.overlays(), original);
    }
    f.check = () => ({ data: [] });
    for (const data of [null, { ...receipt, user_id: "bob" }, { ...receipt, set_id: "other" },
      { ...receipt, client_event_id: "other" }]) {
      f.event = () => ({ data });
      await f.display();
      assert.deepEqual(f.overlays(), original);
    }
    f.event = () => ({ data: receipt, error: new Error("permission denied") });
    await f.display();
    assert.deepEqual(f.overlays(), original);
  });

  test(surface + " no proof requests on failed refresh or when all pulled cards remain", async t => {
    const f = await setup(t, api);
    f.page = () => ({ data: null, error: new Error("snapshot failed") });
    await assert.rejects(f.display(), /snapshot failed/);
    assert.equal(f.overlays().length, 1);
    f.page = () => ({ data: [row(traded), row(kept)] });
    await f.display();
    assert.deepEqual(f.overlays(), []);
    assert.deepEqual(f.reads, []);
  });

  test(surface + " proof does not retire another account or a newer acknowledgement", async t => {
    const f = await setup(t, api);
    const [saved] = f.overlays();
    const other = { ...saved, userId: "bob" };
    const later = { ...saved, acknowledgedAt: Date.now() + 60_000 };
    f.write([saved, other]);
    f.event = () => {
      f.write([later, other]);
      return { data: receipt };
    };
    await f.display();
    assert.equal(f.reads.length, 2);
    assert.deepEqual(f.overlays(), [later, other]);
  });
}
