import { join } from "node:path";
import { appendFile, mkdir, readFile, stat } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import { setPriority, constants } from "node:os";
import { catalog, revision } from "./catalog.mjs";
import { alignedMatch } from "./alignment.mjs";
import { root, acquire, prepareCache, sha, atomic } from "./acquire.mjs";
import { calculateVisualDescriptorFromRgba, compareVisualDescriptors } from "../../src/lib/cardScanner/localVisual/visualDescriptors.js";

// Only use the two exact catalog URLs. Re-check decoded content against the
// current card on a common pixel grid before staging native-size artwork.
setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);
sharp.concurrency(1);
sharp.cache({ memory: 48, files: 0, items: 16 });
const folder = join(root, "hd");
await mkdir(folder, { recursive: true });
await prepareCache();
const list = await catalog();
const started = Date.now();
const log = join(root, "results.jsonl");
const done = new Map();
const sets = new Map();
const changed = new Set();
const counts = {};
let bytes = 0, processed = 0;
function record(result) {
  const { id, setId, status, file } = result;
  if (done.has(id)) return;
  done.set(id, result);
  counts[status] = (counts[status] || 0) + 1;
  if (status !== "ready") return;
  if (!sets.has(setId)) sets.set(setId, {});
  sets.get(setId)[id] = file;
  changed.add(setId);
  bytes += result.bytes;
}
let history = "";
try { history = await readFile(log, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
const previous = new Map(history.trim().split("\n").filter(Boolean).map(line => {
  const row = JSON.parse(line);
  return [row.id, row];
}));
for (const item of list) {
  const old = previous.get(item.id);
  if (old && old.status !== "error" && (old.status !== "art" || old.alignment) &&
    old.revision === revision && old.sourceId === item.sourceId &&
    old.large === item.large && old.preview === item.preview &&
    (!old.file || await stat(join(folder, old.file)).then(s=>s.size === old.bytes,()=>false))) record(old);
}
async function snapshot() {
  for (const setId of changed) {
    const images = Object.fromEntries(Object.entries(sets.get(setId)).sort(([a],[b])=>a.localeCompare(b)));
    await atomic(join(folder, setId + ".json"), JSON.stringify({ version: 1, images }));
  }
  changed.clear();
  const report = { time: new Date().toISOString(), total:list.length, checked:done.size, counts, bytes,
    sets:sets.size, processed, elapsed:Math.round((Date.now()-started)/1000) };
  await atomic(join(root, "status.json"), JSON.stringify(report));
  console.log(JSON.stringify(report));
}
async function descriptor(image, w, h) {
  const pixels = await sharp(image, { failOn:"warning" }).resize(w, h, { fit:"fill" })
    .ensureAlpha().toColourspace("srgb").raw().toBuffer();
  return calculateVisualDescriptorFromRgba(pixels,w,h);
}
async function convert(item) {
  const [preview, original] = await Promise.all([acquire(item.preview),acquire(item.large)]);
  const [p, o] = await Promise.all([sharp(preview).metadata(),sharp(original).metadata()]);
  const props = {size:[p.width,p.height], hd:[o.width,o.height], format:o.format,
    originalBytes:original.length, previewBytes:preview.length};
  if (p.width >= o.width && p.height >= o.height) {
    await sharp(preview,{failOn:"warning"}).raw().toBuffer();
    return { ...props, status:preview.equals(original) ? "identical" : "no-gain" };
  }
  const w=Math.min(300,p.width), h=Math.round(p.height*w/p.width);
  const [a,b] = await Promise.all([descriptor(preview,w,h),descriptor(original,w,h)]);
  const match = compareVisualDescriptors(a,b);
  Object.assign(props,{score:+match.score.toFixed(4), art:+match.artwork.pHash.toFixed(4)});
  if (o.width < 600 || o.height < 800 || (o.pages || 1) !== 1 ||
    o.width < 1.5*p.width || o.height < 1.5*p.height ||
    Math.abs(o.width/o.height - p.width/p.height) > .016 ||
    Math.abs(o.width/o.height - .716) > .025) return { ...props, status:"size" };
  if (match.score < .95 || match.artwork.pHash < .90) {
    // Compare a tiny, coherent crop offset across the entire face. The WebP
    // always uses the unmodified original pixels at the source resolution.
    const adjusted = await alignedMatch(preview, original);
    props.alignment = { passed:adjusted.pass, reason:adjusted.reason, ...adjusted.scores?.full, detailGain:adjusted.detailGain };
    if (!adjusted.pass) return { ...props, status:"art" };
  }
  const webp = await sharp(original,{failOn:"warning"}).webp({quality:90,effort:5,smartSubsample:true}).toBuffer();
  const file = item.id.replace("?","~3f").replace("!","~21") + "-" + sha(webp).slice(0,16) + ".webp";
  if (!/^[A-Za-z0-9._~-]+\.webp$/.test(file)) throw new Error("Invalid output filename");
  await atomic(join(folder,file),webp);
  return {...props,status:"ready",file,bytes:webp.length};
}
const workers = Math.max(1,Math.min(2,Number(process.env.UV_THREADPOOL_SIZE) || 2));
const pending = list.filter(c=>!done.has(c.id));
await snapshot();
for (let n=0;n<pending.length;n+=100) {
  const rows = pending.slice(n,n+100);
  const queue = rows.values();
  await Promise.all(Array.from({length:workers},async()=>{
    for(const item of queue) {
      for(let trial=0;;trial++) {
        try {
          item.result=await convert(item);
          break;
        } catch (error) {
          if (error.message==="Offline cache miss" && process.argv.includes("--wait-for-cache") && trial<24) {
            await wait(2500);
            continue;
          }
          item.result={status:"error",reason:error.message};
          break;
        }
      }
    }
  }));
  const results = rows.map(({result,...item})=>({...item,revision,...result}));
  await appendFile(log,results.map(row=>JSON.stringify(row)+"\n").join(""));
  results.forEach(record);
  processed+=rows.length;
  await snapshot();
}
if (counts.error) process.exitCode=1;
