import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { createHdCardArt } from "../src/lib/hdCardArt.js";
import deployedSets from "../src/lib/hdCardSets.json" with { type: "json" };

const set = { id: "151" };
const id = "151-199-charizard-ex";
const ids = [id, "151-198-venusaur-ex", "151-200-blastoise-ex"];
const file = key => key + "-abcdef0123456789.webp";
const pack = ids.map(id => ({ id }));
const images = Object.fromEntries(ids.map(key => [key, file(key)]));
const make = overrides => createHdCardArt({
  baseUrl: "/hd/", read: () => ({ version: 1, images }), decode: () => ({}), ...overrides,
});

test("disabled HD, unpublished sets and noncanonical identifiers do no work", async () => {
  let reads = 0;
  const read = () => { reads++; };
  const off = make({ baseUrl: "", read });
  const on = make({ read });
  assert.equal(off.key({ id }, set), "");
  assert.equal(await make({ baseUrl: "off", read }).load(id), undefined);
  assert.equal(on.key({ id, setId: "151" }), id);
  assert.equal(on.key({ id }, { id: "base1" }), "");
  assert.equal(await on.load("unpublished-1"), undefined);
  assert.equal(await on.load("151-../199"), undefined);
  off.warm(pack, set);
  on.warm(pack, { id: "base1" });
  on.warm([{ id: "sv3pt5-199" }, { id: "151::" + id }, { id: "151-../199" }, {}], set);
  await tick();
  assert.equal(reads, 0);
});

test("only WebP requests use the CDN, and indexes are selected by canonical set ID", async () => {
  const reads = [];
  const setPrefixes = { "base-set": "base1", aquapolis: "ecard2", xy1: "xy1", "crown-zenith": "crown-zenith" };
  const cards = ["base1-4", "ecard2-H1", "xy1-91-mr._mime", "crown-zenith-GG01-example"];
  const art = make({ baseUrl: undefined, setPrefixes, read(setId) {
    reads.push(setId);
    return { version: 1, images: Object.fromEntries(cards.map(key => [key, file(key)])) };
  } });
  const base = "https://assets.pack-dex.com/hd/v1/";
  const sets = Object.keys(setPrefixes);
  for (const [i, id] of cards.entries()) {
    assert.equal(art.key({ id }, { id: sets[i] }), id);
    assert.equal(art.key({ id, setId: sets[i] }), id);
    assert.equal(art.key({ id }, set), "");
    assert.equal(await art.load(id), base + encodeURIComponent(file(id)));
  }
  assert.equal(await art.load("ecard2-h1"), undefined);
  assert.deepEqual(reads, sets);
});

test("Unown punctuation remains part of the card ID but is escaped in verified filenames", async () => {
  const setPrefixes = { "ex-unseen-forces": "ex10" };
  for (const [id, prefix] of [["ex10-?", "ex10-~3f"], ["ex10-!", "ex10-~21"]]) {
    const makeUnown = filename => make({
      setPrefixes, read: () => ({ version: 1, images: { [id]: filename } }),
    });
    const art = makeUnown(file(prefix));
    assert.equal(art.key({ id }, { id: "ex-unseen-forces" }), id);
    assert.equal(await art.load(id), "/hd/" + file(prefix));
    assert.equal(await makeUnown(file(id)).load(id), undefined);
    assert.equal(await makeUnown(file(prefix === "ex10-~3f" ? "ex10-~21" : "ex10-~3f")).load(id), undefined);
  }
});

test("the default reader safely skips HD outside Vite and never fetches cross-origin indexes", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected network request"); });
  const art = make({ read: undefined });
  assert.equal(await art.load(id), undefined);
  assert.equal(fetch.mock.callCount(), 0);
});

test("every catalog printing resolves to its exact deployed file or retains the original preview", async () => {
  const { activeSets } = await import("../src/data/sets.js");
  const { getCardImageUrl } = await import("../src/utils/assetUrls.js");
  const dir = new URL("../src/lib/hd-manifests/", import.meta.url);
  const lists = new Map();
  assert.deepEqual((await readdir(dir)).filter(name => name.endsWith(".json")).sort(),
    Object.keys(deployedSets).map(id => id + ".json").sort());
  for (const id of Object.keys(deployedSets)) {
    const doc = JSON.parse(await readFile(new URL(id + ".json", dir), "utf8"));
    assert.equal(doc.version, 1);
    lists.set(id, doc);
  }
  const prefixes = Object.fromEntries(activeSets.map(s => [s.id, s.vintage ? s.sourceSetId : s.id]));
  const all = make({ setPrefixes: prefixes });
  let reads = 0, decodes = 0, listed = 0;
  const published = make({ read(key) { reads++; return lists.get(key); }, decode() { decodes++; return {}; } });
  assert.equal(new Set(Object.values(prefixes)).size, activeSets.length);
  for (const set of activeSets) {
    const deployed = Object.hasOwn(deployedSets, set.id);
    const files = lists.get(set.id)?.images || {};
    const expected = Object.keys(files).length;
    assert.equal(expected > 0, deployed);
    let matches = 0;
    for (const card of set.cards) {
      assert.equal(all.key({ id: card.id }, set), card.id);
      const key = published.key(card, set);
      assert.equal(key, deployed ? card.id : "");
      assert.ok(getCardImageUrl(card), "missing fallback " + card.id);
      const file = files[card.id];
      const url = await published.load(key);
      assert.equal(url, file ? "/hd/" + file : undefined, card.id);
      if (file) matches++;
    }
    assert.equal(matches, expected, set.id);
    listed += matches;
  }
  assert.equal(reads, lists.size);
  assert.equal(decodes, listed);
  for (const [setId, prefix] of Object.entries(deployedSets)) {
    assert.equal(prefix, prefixes[setId], setId);
  }
});

test("set indexes deduplicate independently, and one set's retry or refresh leaves others warm", async () => {
  let time = 0;
  const reads = [], loads = [];
  const vintage = "base1-4";
  const art = make({
    setPrefixes: { "151": "151", "base-set": "base1" },
    now: () => time,
    read(setId) {
      reads.push(setId);
      if (setId === "151") return { version: 1, images: time ? {} : images };
      if (!time) throw new Error("unavailable");
      return { version: 1, images: { [vintage]: file(vintage) } };
    },
    decode(url) { loads.push(url); return {}; },
  });
  art.warm([{ id, setId: "151" }, { id: vintage, setId: "base-set" }]);
  await tick();
  assert.equal(await art.load(vintage), undefined);
  assert.equal(await art.load(id), "/hd/" + file(id));
  time = 30_001;
  assert.equal(await art.load(vintage), "/hd/" + file(vintage));
  assert.equal(art.peek(id), "/hd/" + file(id));
  time = 300_001;
  assert.equal(await art.load(id), undefined);
  assert.equal(art.peek(vintage), "/hd/" + file(vintage));
  assert.deepEqual(reads, ["151", "base-set", "base-set", "151"]);
  assert.deepEqual(loads, ["/hd/" + file(id), "/hd/" + file(vintage)]);
});

test("the first reveal and inspection share a request and reuse an already decoded image", async () => {
  const reads = [], loads = [];
  let release;
  const art = make({
    read(setId) { reads.push(setId); return { version: 1, images }; },
    decode(url, priority) {
      loads.push([url, priority]);
      return new Promise(resolve => { release = resolve; });
    },
  });
  art.warm([{ id }, { id }], set);
  await tick();
  const inspection = art.load(id);
  assert.equal(art.peek(id), undefined);
  release({});
  const url = "/hd/" + file(id);
  assert.equal(await inspection, url);
  assert.equal(art.peek(id), url);
  assert.equal(await art.load(id), url);
  assert.deepEqual(reads, ["151"]);
  assert.deepEqual(loads, [[url, "low"]]);
});

test("the next face can use decoded HD before a gesture without starting another request", async () => {
  const calls = [], seen = [];
  const art = make({ decode: url => { calls.push(url); return {}; } });
  const stop = art.watch(ids[1], url => seen.push(url));
  await tick();
  assert.deepEqual(calls, []);
  art.warm(pack, set);
  await tick();
  stop();
  assert.deepEqual(seen, ["/hd/" + file(ids[1])]);
  assert.equal(art.peek(ids[1]), seen[0]);
  assert.equal(await art.load(ids[1]), seen[0]);
  assert.deepEqual(calls, ids.map(key => "/hd/" + file(key)));
});

test("a late download stays hidden during a peek and is ready on cancel or promotion", async () => {
  const seen = [];
  let finish;
  const art = make({ decode: () => new Promise(resolve => { finish = resolve; }) });
  const stop = art.watch(id, url => seen.push(url));
  art.warm(pack.slice(0, 1), set);
  await tick();
  stop();
  finish({});
  await tick();
  assert.deepEqual(seen, []);
  assert.equal(art.peek(id), "/hd/" + file(id));
  art.watch(id, url => seen.push(url))();
  assert.deepEqual(seen, [art.peek(id)]);
  art.invalidate(id);
  art.watch(id, url => seen.push(url))();
  assert.equal(seen.length, 1);
});

test("leaving a pack cancels the queue and at most two background decodes start", async () => {
  const pending = [];
  const art = make({ decode: () => new Promise(resolve => pending.push(resolve)) });
  const stop = art.warm(pack, set);
  await tick();
  assert.equal(pending.length, 2);
  stop();
  pending.forEach(resolve => resolve({}));
  await tick();
  assert.equal(pending.length, 2);
  assert.equal(art.peek(ids[2]), undefined);
  const skipped = make({ decode: () => pending.push(1) });
  skipped.warm(pack, set)();
  await tick();
  assert.equal(pending.length, 2);
});

test("missing, unversioned, incorrectly mapped or external files never replace a preview", async () => {
  let decodes = 0;
  for (const value of [undefined, null, id + ".webp", file(ids[1]), "../" + file(id),
    "https://example.com/" + file(id), file(id) + "?v=1"]) {
    const art = make({ read: () => ({ version: 1, images: { [id]: value } }), decode: () => decodes++ });
    art.warm(pack, set);
    assert.equal(await art.load(id), undefined);
  }
  await tick();
  assert.equal(decodes, 0);
});

test("offline and malformed index failures are temporary and never reject a reveal", async () => {
  let time = 0, calls = 0;
  const art = make({ now: () => time, read() {
    if (++calls === 1) throw new Error("offline");
    if (calls === 2) return { version: 2, images };
    return { version: 1, images };
  } });
  assert.equal(await art.load(id), undefined);
  assert.equal(await art.load(id), undefined);
  assert.equal(calls, 1);
  time += 30_001;
  assert.equal(await art.load(id), undefined);
  time += 30_001;
  assert.equal(await art.load(id), "/hd/" + file(id));
});

test("failed image decodes and display errors keep the preview, then allow a retry", async () => {
  let time = 0, calls = 0;
  const art = make({ now: () => time, decode() {
    if (++calls === 1) throw new Error("bad file");
    return {};
  } });
  assert.equal(await art.load(id), undefined);
  assert.equal(await art.load(id), undefined);
  assert.equal(calls, 1);
  time += 30_001;
  assert.equal(await art.load(id), "/hd/" + file(id));
  art.invalidate(id);
  assert.equal(art.peek(id), undefined);
  assert.equal(await art.load(id), undefined);
  assert.equal(calls, 2);
});

test("a refreshed index can withdraw an image even when a previous download is late", async () => {
  let time = 0, release;
  const art = make({
    now: () => time,
    read: () => ({ version: 1, images: time ? {} : images }),
    decode: () => new Promise(resolve => { release = resolve; }),
  });
  const late = art.load(id);
  await tick();
  time += 301_000;
  assert.equal(await art.load(id), undefined);
  release({});
  assert.equal(await late, undefined);
  assert.equal(art.peek(id), undefined);
});

test("the real image decoder refuses a small preview and waits for decode before publishing HD", async t => {
  const original = globalThis.Image;
  t.after(() => {
    if (original) globalThis.Image = original;
    else delete globalThis.Image;
  });
  let size = [245, 342], finish;
  globalThis.Image = class {
    set src(url) {
      [this.naturalWidth, this.naturalHeight] = size;
      queueMicrotask(() => this.onload());
    }
    decode() { return new Promise(resolve => { finish = resolve; }); }
  };
  const art = make({ decode: undefined });
  const small = art.load(id);
  await tick();
  finish();
  assert.equal(await small, undefined);
  size = [733, 1024];
  const large = art.load(ids[1]);
  await tick();
  assert.equal(art.peek(ids[1]), undefined);
  finish();
  assert.equal(await large, "/hd/" + file(ids[1]));
  size = [600, 825];
  const vintage = art.load(ids[2]);
  await tick();
  finish();
  assert.equal(await vintage, "/hd/" + file(ids[2]));
});
