// Construct a website release from the intersection of the audited catalog
// and complete WebPs read back from the production asset hostname.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { activeSets } from "../../src/data/sets.js";
import { getPullableCollectionCards } from "../../src/utils/collectionStorage.js";
import { getCardSourceId } from "../../src/lib/cardSourceIdentity.js";
import { revision } from "../hd-catalog/catalog.mjs";
import { reviews, reviewedResult } from "../hd-catalog/reviewed.mjs";
import { createHdCardArt } from "../../src/lib/hdCardArt.js";
import current from "../../src/lib/hdCardSets.json" with { type:"json" };

const rare = process.argv.includes("--rare");
const partial = process.argv.includes("--partial");
const write = process.argv.includes("--write");
const json = value => JSON.stringify(value, null, 2) + "\n";
async function readRows(file) {
  let text;
  try { text = await readFile(".hd-local/" + file, "utf8"); }
  catch (e) { if (e.code === "ENOENT" && !write) return []; throw e; }
  return text.slice(0, text.lastIndexOf("\n")).split("\n").filter(Boolean).map(row=>JSON.parse(row));
}
const results = new Map((await readRows("catalog/results.jsonl")).map(r=>[r.id,r]));
const verified = new Map((await readRows("release/verified.jsonl")).map(r=>[r.file,r]));
const totals = { total:0, hd:0, originalFull:0, smallerSource:0, review:0, pending:0, outside:0, bytes:0 };
const maps = {}, prefixes = {}, coverage = {}, held = [], remaining = [];
function holdReport(rows) {
  const records = [["setId", "id", "sourceId", "number", "name", "rarity", "preview", "candidate", "reason"]];
  for (const row of rows) {
    const reason = row.status === "art" ? "Visual match unconfirmed" :
      row.status === "size" ? "Resolution or aspect ratio" : "No larger source";
    records.push([row.setId, row.id, row.sourceId, row.number, row.name, row.rarity,
      row.size.join("x"), row.hd.join("x"), reason]);
  }
  const quote = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
  return records.map(row => row.map(quote).join(",")).join("\n") + "\n";
}
const folder = "src/lib/hd-manifests/";
for (const set of activeSets) {
  const images = {};
  const counts = Object.fromEntries(Object.keys(totals).map(k=>[k,0]));
  const old = current[set.id] ? JSON.parse(await readFile(folder + set.id + ".json", "utf8")).images : {};
  for (const card of getPullableCollectionCards(set)) {
    const id = card.id;
    const review = reviews.get(id);
    const original = results.get(id);
    const row = review && original ? reviewedResult(review, original) : original;
    counts.total++;
    if (rare && ["Common","Uncommon"].includes(card.rarity)) { counts.outside++; continue; }
    if (row) {
      assert.equal(row.revision,revision);
      assert.equal(row.setId,set.id,id);
      assert.equal(row.name,card.name,id);
      assert.equal(row.number,card.number,id);
      assert.equal(row.sourceId.toLowerCase(),getCardSourceId(card,set.id).toLowerCase(),id);
    }
    if (row?.status === "identical" || row?.status === "no-gain") {
      if (row.size[0] >= 600 && row.size[1] >= 800) counts.originalFull++;
      else { counts.smallerSource++; held.push(row); }
    } else if (row?.status === "size") { counts.smallerSource++; held.push(row); }
    else if (row?.status === "art") { counts.review++; held.push(row); }
    else if (row?.status === "ready" && verified.has(row.file)) {
      const proof = verified.get(row.file);
      assert.equal(proof.id,id);
      assert.equal(proof.setId,set.id);
      assert.equal(proof.bytes,row.bytes);
      assert.deepEqual([proof.width,proof.height],row.hd);
      assert(proof.width>=600 && proof.height>=800 && proof.width >= row.size[0]*1.5 && proof.height >= row.size[1]*1.5,id);
      assert(row.file.endsWith("-"+proof.hash.slice(0,16)+".webp"),id);
      if (review) assert.equal(proof.hash, review.webpHash, id);
      else assert((row.score>=.95 && row.art>=.9) || row.alignment?.passed,id);
      images[id] = row.file;
      counts.hd++;
      counts.bytes += proof.bytes;
    } else {
      counts.pending++; remaining.push(id);
    }
  }
  for (const [id,file] of Object.entries(old)) assert.equal(images[id],file,"Existing HD would be lost: "+id);
  if (counts.hd) {
    prefixes[set.id] = set.vintage ? set.sourceSetId : set.id;
    maps[set.id] = { version:1, images };
  }
  for (const key of Object.keys(totals)) totals[key]+=counts[key];
  coverage[set.id]=counts;
}
const art = createHdCardArt({setPrefixes:prefixes,read:key=>maps[key],decode:()=>({})});
for (const [setId,doc] of Object.entries(maps)) {
  for (const [id,filename] of Object.entries(doc.images)) {
    assert.equal(art.key({id},{id:setId}),id);
    assert.equal(await art.load(id),"https://assets.pack-dex.com/hd/v1/" + encodeURIComponent(filename));
  }
}
const report = { revision, phase:rare?"rare":"all", sets:Object.keys(prefixes).length, totals, coverage };
console.log(JSON.stringify({phase:report.phase, sets:report.sets, ...totals, next:remaining.slice(0,2)}));
await mkdir(".hd-local/release", {recursive:true});
await writeFile(".hd-local/release/current.json",json(report));
if (write) {
  assert(totals.pending===0 || partial, "Still waiting for verified public images");
  assert(totals.hd>=32 && totals.total===Object.values(totals).slice(1,-1).reduce((a,b)=>a+b,0));
  await mkdir(folder,{recursive:true});
  for (const [setId,doc] of Object.entries(maps)) await writeFile(folder + setId + ".json", json(doc));
  await writeFile("src/lib/hdCardSets.json",json(prefixes));
  if (!rare && !partial) {
    assert.equal(held.length, totals.smallerSource + totals.review);
    await mkdir("reports", {recursive:true});
    await writeFile("reports/hd-card-coverage.json",json(report));
    await writeFile("reports/hd-card-holds.csv",holdReport(held));
    await writeFile(".hd-local/release/held.json",json(held));
  }
}
