/** Run from the repository root with node tools/hd-review/serve.mjs. */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mobile = resolve(root, "mobile-app");
const requireMobile = createRequire(resolve(mobile, "package.json"));
const { createServer } = await import(pathToFileURL(requireMobile.resolve("vite")));
const reviewFile = name => readFileSync(new URL(name, import.meta.url), "utf8");

process.env.VITE_HD_CARD_ART_BASE_URL = "/hd";

// Apply only to this server's in-memory version of the mobile app. Fail closed
// if the app's entry points change, especially the pack persistence boundary.
function reviewApp(source) {
  const edits = [
    ["generatePack(", "window.hdReview.createPack(", 3],
    ["useState(loadRevealStyle)", "useState(window.hdReview.style)", 2],
    ["saveRevealStyle(revealStyle);", ""],
    ["saveRevealStyle(normalized);", ""],
    ["startPackPersistence(pack, selectedSet);", ""],
    ["if (!onboardingStep) maybeShowWelcomeDisclaimer();", ""],
    ["const saved = readMobileOnboardingState();", "const saved = null;"],
    ["const onboardingTestMode = useMemo(() => isOnboardingTestMode(), []);", "const onboardingTestMode = false;"],
    ["const onboardingDevRequestedStep = useMemo(() => getOnboardingDevStartStep(), []);", 'const onboardingDevRequestedStep = "";'],
    ["localTradeLab || shouldSuppressBrowserAds()", "true"],
    ["allowPackReadyWebAd={allowPackReadyWebAd}", "allowPackReadyWebAd={false}"],
    ["function getPackCardImageUrl(card, set) {", 'function getPackCardImageUrl(card, set) { return "/previews/" + card.id + ".png";'],
  ];
  for (const [before, after, count = 1] of edits) {
    if (source.split(before).length !== count + 1) throw new Error("Review fixture needs updating at " + before);
    source = source.replaceAll(before, after);
  }
  return source;
}

const mime = { webp: "image/webp", png: "image/png", json: "application/json" };
async function localArt(req, res, next) {
  if (!["HEAD", "GET"].includes(req.method)) return res.writeHead(405).end();
  const path = req.url.split("?")[0];
  if (!/^\/(hd|previews)\//.test(path)) return next();
  const match = path.match(/^\/(hd|previews)\/([a-z0-9_-]+\.(webp|png|json))$/i);
  if (!match) return res.writeHead(404).end();
  try {
    const data = await readFile(resolve(root, ".hd-local", match[1], match[2]));
    res.writeHead(200, {
      "Content-Type": mime[match[3]],
      "Cache-Control": match[3] === "json" ? "no-store" : "private, max-age=3600",
      "Content-Length": data.length,
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404).end();
  }
}

const server = await createServer({
  root: mobile,
  mode: "hd-review",
  configFile: resolve(mobile, "vite.config.js"),
  envFile: false,
  envPrefix: "VITE_HD_CARD_ART_",
  server: {
    host: "127.0.0.1",
    port: 5189,
    strictPort: true,
    hmr: false,
    fs: { allow: [mobile, resolve(root, "src"), resolve(root, "public"), resolve(root, "node_modules")] },
    headers: {
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'none'; object-src 'none'",
    },
  },
  plugins: [{
    name: "packdex-local-hd-review",
    apply: "serve",
    enforce: "pre",
    configureServer(dev) { dev.middlewares.use(localArt); },
    transform(source, id) {
      const path = id.split("?")[0].replaceAll("\\", "/");
      if (path.endsWith("/mobile-app/src/main.jsx")) return reviewFile("review.jsx");
      if (path.endsWith("/mobile-app/src/App.jsx")) return reviewApp(source);
      if (path.endsWith("/mobile-app/src/App.css")) return source.replace(/^@import url\("https:\/\/fonts\.googleapis\.com.*$/m, "") + "\n" + reviewFile("review.css");
      if (path.endsWith("/src/lib/supabaseClient.js") && !path.includes("/mobile-app/")) {
        return "export const supabase = null, isSupabaseConfigured = false;";
      }
    },
  }],
});
await server.listen();
server.printUrls();
