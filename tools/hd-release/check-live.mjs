// Follow each actual entry bundle and compare the published, lazy per-set
// chunks with every printing in the current release. Never execute CDN code.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import deployed from "../../src/lib/hdCardSets.json" with { type: "json" };
const origin = "https://www.pack-dex.com";
const cdn = "https://assets.pack-dex.com/hd/v1";
const lists = {};
for (const id of Object.keys(deployed)) {
  const doc = JSON.parse(await readFile("src/lib/hd-manifests/" + id + ".json", "utf8"));
  lists[id] = doc.images;
}
const count = Object.values(lists).reduce((total, set) => total + Object.keys(set).length, 0);
await mkdir(".hd-local/release", { recursive: true });
async function get(url, script = true) {
  assert.equal(new URL(url).origin, origin);
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { "cache-control": "no-cache" } });
  assert.equal(res.status, 200, url + " HTTP " + res.status);
  if (script) assert.match(res.headers.get("content-type") || "", /javascript|ecmascript/i, url);
  return res.text();
}
async function verify(page, prefix) {
  const html = await get(origin + page, false);
  const entries = [...html.matchAll(/(?:src|href)=["']([^"']+\.js)["']/g)].map(m => new URL(m[1], origin + page))
    .filter(url => url.origin === origin && url.pathname.startsWith(prefix)).map(u => u.href);
  const visited = new Set();
  const queue = [...entries];
  let module;
  while (queue.length) {
    const url = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);
    const body = await get(url);
    if (body.includes("./hd-manifests/151.json") && body.includes(cdn)) { module = { body, url }; break; }
    const refs = [...body.matchAll(/(?:import\(\s*|from\s*|import\s*)["'`]([^"'`]+\.js)["'`]/g)];
    for (const match of refs) {
      const next = new URL(match[1], url);
      if (next.origin === origin && next.pathname.startsWith(prefix) && !visited.has(next.href)) queue.push(next.href);
    }
    queue.sort((a, b) =>
      Number(/CollectionPage|publicPullShares|\/App-/.test(b)) - Number(/CollectionPage|publicPullShares|\/App-/.test(a)));
  }
  assert(module, "HD module not yet served by " + page + " " + entries[0]);
  assert(module.body.includes("swipePeek") && module.body.includes(".watch("), "Waiting for HD swipe peeks on " + page);
  const refs = [...module.body.matchAll(/\.\/hd-manifests\/([a-zA-Z0-9_-]+)\.json["'`]:[^}]{1,110}?import\(["'`]([^"'`]+\.js)["'`]\)/g)];
  const paths = Object.fromEntries(refs.map(m => [m[1], new URL(m[2], module.url).href]));
  assert.equal(Object.keys(paths).length, Object.keys(lists).length, "Pending set lists " + page);
  const jobs = Object.entries(lists).values();
  let checked = 0;
  await Promise.all(Array.from({length: 6}, async () => {
    for (const [set, images] of jobs) {
      const chunk = await get(paths[set]);
      for (const [id, file] of Object.entries(images)) {
        assert(chunk.includes('"' + id + '":`' + file + '`') || chunk.includes('"' + id + '":"' + file + '"'), "Missing " + id + " on " + page);
        checked++;
      }
      assert.equal((chunk.match(/\.webp/g) || []).length, Object.keys(images).length, set);
    }
  }));
  assert.equal(checked, count);
  return { page, entry: entries[0], loader: module.url, sets: refs.length, checked, paths };
}

for (let attempt = 1; ; attempt++) {
  try {
    const mobile = await verify("/mobile-app/", "/mobile-app/assets/");
    const desktop = await verify("/desktop", "/assets/");
    await writeFile(".hd-local/release/live-" + count + ".json", JSON.stringify({ time: new Date(), mobile, desktop }, null, 2));
    for (const { paths, ...details } of [mobile, desktop]) console.log(details);
    break;
  } catch (e) {
    console.error(new Date().toISOString(), String(e.message).slice(0, 190));
    if (!process.argv.includes("--wait") || attempt >= 18) { process.exitCode = 1; break; }
    await wait(16000);
  }
}
