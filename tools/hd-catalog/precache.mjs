import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { catalog } from "./catalog.mjs";
import { acquire, prepareCache, traffic } from "./acquire.mjs";
const cards = (await catalog()).filter(c => !process.argv.includes("--remaining") || c.priority >= 4);
const urls = new Set(cards.flatMap(c=>[c.large,c.preview]));
const work = urls.values();
await prepareCache();
let n=0, errors=0;
await Promise.all(Array.from({length:14},async()=>{
  for(const url of work) {
    if(existsSync(".hd-local/catalog/stop-prefetch")) break;
    try { await acquire(url); } catch(e){ if(++errors<5) console.warn(url,e.message); }
    if(++n%100 === 0) await writeFile(".hd-local/catalog/remaining.json",JSON.stringify({n,errors,...traffic}));
  }
}));
await writeFile(".hd-local/catalog/remaining.json", JSON.stringify({ n, total:urls.size, errors, ...traffic }));
console.log({n,errors,...traffic});
if (errors || n !== urls.size) process.exitCode=1;
