import deployedSets from "./hdCardSets.json" with { type: "json" };

// HD is optional and never participates in the pack's preview-readiness gate.
// Only versioned files explicitly listed for this printing may replace a preview.
const retryMs = 30_000;
const manifestLifetime = 5 * 60_000;
const defaultBase = "https://assets.pack-dex.com/hd/v1";

// Vite makes one lazy, content-hashed chunk per set. The CDN only serves images.
// Native builds load these chunks from the app bundle. Node tests inject a reader.
const manifests = import.meta.env?.MODE
  ? import.meta.glob("./hd-manifests/*.json", { import: "default" })
  : {};

function readManifest(setId) {
  const load = manifests[`./hd-manifests/${setId}.json`];
  if (!load) throw new Error("HD index unavailable");
  return load();
}

function filePrefix(id) {
  if (id === "ex10-?") return "ex10-~3f";
  if (id === "ex10-!") return "ex10-~21";
  return id;
}

function decodeImage(url, priority) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.removeAttribute("src");
      finish(false);
    }, 8000);
    function finish(ok) {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      if (ok) resolve(img);
      else reject(new Error("HD image unavailable"));
    }
    img.decoding = "async";
    img.fetchPriority = priority;
    img.onerror = () => finish(false);
    img.onload = async () => {
      try {
        await img.decode?.();
        // Some older sets top out at a genuine 600 x 825. The publisher
        // checks the gain over the exact preview before listing each file.
        finish(img.naturalWidth >= 600 && img.naturalHeight >= 800);
      } catch {
        finish(false);
      }
    };
    img.src = url;
  });
}

export function createHdCardArt({
  baseUrl = defaultBase, setPrefixes = deployedSets, read = readManifest, decode = decodeImage, now = Date.now,
} = {}) {
  const configured = baseUrl.trim().replace(/\/+$/, "");
  const base = configured === "off" ? "" : configured;
  // Generate hdCardSets.json from published sets as { [set.id]: set.vintage ? set.sourceSetId : set.id }.
  // This avoids bundling the catalog and handles e.g. base1-4 in base-set.json.
  const byPrefix = new Map(Object.entries(setPrefixes).map(([setId, prefix]) => [prefix, setId]));
  const indexes = new Map();
  // A decoded 733 x 1024 card takes ~3 MB. Keep at most one pack hot.
  const ready = new Map();
  const watchers = new Map();

  function setFor(id) {
    if (!base || typeof id !== "string" || !/^(?:[A-Za-z0-9_]+(?:[.-][A-Za-z0-9_]+)*|ex10-[!?])$/.test(id)) return;
    // Try the longest set prefix first. Neither a set ID nor a card name has a fixed number of hyphens.
    for (let end = id.lastIndexOf("-"); end > 0; end = id.lastIndexOf("-", end - 1)) {
      const setId = byPrefix.get(id.slice(0, end));
      if (setId) return setId;
    }
  }

  function manifest(setId) {
    const previous = indexes.get(setId);
    if (previous && now() < previous.expires) return previous;
    const index = { expires: now() + manifestLifetime, pending: new Map(), failed: new Map() };
    index.images = Promise.resolve().then(() => read(setId)).then(doc => {
      if (doc?.version !== 1 || !doc.images || typeof doc.images !== "object" || Array.isArray(doc.images)) throw new Error();
      return doc.images;
    }).catch(() => {
      index.expires = now() + retryMs;
      return {};
    });
    indexes.set(setId, index);
    return index;
  }

  function key(card, set) {
    const id = card?.id;
    const setId = set?.id ?? card?.setId;
    return setId != null && setFor(id) === String(setId) ? id : "";
  }

  function peek(id) {
    const hit = ready.get(id);
    return hit && now() < hit.expires ? hit.url : undefined;
  }

  // The next Swipe face can follow pack warmup without starting a third
  // download or bypassing Save-Data. Replay a hit if it finished mid-drag.
  function watch(id, receive) {
    if (!watchers.has(id)) watchers.set(id, new Set());
    const listeners = watchers.get(id);
    listeners.add(receive);
    const cached = peek(id);
    if (cached) receive(cached);
    return () => {
      listeners.delete(receive);
      if (!listeners.size) watchers.delete(id);
    };
  }

  function invalidate(id) {
    ready.delete(id);
    indexes.get(setFor(id))?.failed.set(id, now() + retryMs);
  }

  async function load(id, priority = "auto", cancelled) {
    const setId = setFor(id);
    if (!setId) return;
    const index = manifest(setId);
    const filename = (await index.images)[id];
    const prefix = filePrefix(id) + "-";
    if (cancelled?.() || index !== indexes.get(setId) || typeof filename !== "string" || !filename.startsWith(prefix) ||
        !/^[0-9a-f]{16}\.webp$/.test(filename.slice(prefix.length))) return;
    const cached = peek(id);
    if (cached) return cached;
    if (index.failed.get(id) > now()) return;
    if (index.pending.has(id)) return index.pending.get(id);
    const url = base + "/" + encodeURIComponent(filename);
    const request = Promise.resolve().then(() => decode(url, priority)).then(img => {
      if (index !== indexes.get(setId) || now() >= index.expires) return;
      if (ready.size >= 10) ready.delete(ready.keys().next().value);
      ready.set(id, { img, url, expires: index.expires });
      watchers.get(id)?.forEach(receive => receive(url));
      return url;
    }).catch(() => {
      if (index === indexes.get(setId)) invalidate(id);
    }).finally(() => index.pending.delete(id));
    index.pending.set(id, request);
    return request;
  }

  function warm(pack, set) {
    if (!base || globalThis.navigator?.connection?.saveData) return () => {};
    const queue = [...new Set(pack.map(card => key(card, set)).filter(Boolean))];
    let cancelled = false;
    const isCancelled = () => cancelled;
    async function worker() {
      while (!cancelled && queue.length) await load(queue.shift(), "low", isCancelled);
    }
    const workers = Math.min(2, queue.length);
    for (let i = 0; i < workers; i++) void worker();
    return () => { cancelled = true; };
  }

  return { key, peek, watch, load, warm, invalidate };
}

export const hdCardArt = createHdCardArt({ baseUrl: import.meta.env?.VITE_HD_CARD_ART_BASE_URL });
export const warmHdPack = hdCardArt.warm;
