import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { parseRuntimeSiteRoute } from "../src/lib/runtimeRoutes.js";
import {
  DESKTOP_MOBILE_NOTICE_DISMISSED_KEY,
  dismissDesktopMobileNotice,
  getWelcomeEntryDecision,
  isLikelyCrawlerVisitor,
  isLikelyMobileVisitor,
  readStorageFlag,
  WELCOME_SEEN_KEY,
  writeStorageFlag,
} from "../src/welcomeEntry.js";

function storageHost(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
}

test("pre-paint handoff and runtime routing agree on shared links and explicit destinations", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const script = html.match(/<script data-packdex-mobile-root-handoff>([\s\S]*?)<\/script>/)[1];
  for (const [userAgent, url, expected] of [
    ["Mozilla/5.0 (Macintosh)", "/", "mobile-app"],
    ["Mozilla/5.0 (Windows NT 10.0)", "/?utm_source=linkedin&ref=a%2Bb#start", "mobile-app"],
    ["Mozilla/5.0 (iPhone) Mobile LinkedInApp", "/?trk=profile", "mobile-app"],
    ["Mozilla/5.0 (Android)", "/?desktop=1", "desktop-app"],
    ["Mozilla/5.0 (Macintosh)", "/desktop", "desktop-app"],
    ["Mozilla/5.0 (iPhone)", "/desktop/", "desktop-app"],
    ["LinkedInBot/1.0", "/", "welcome"],
    ["Googlebot Mobile", "/", "welcome"],
    ["Mozilla/5.0 (iPad)", "/welcome/", "welcome"],
    ...["/sets", "/set/pokemon-151", "/auth/callback?code=abc", "/reset-password",
      "/privacy", "/terms", "/mobile-app/"].map((path) => ["Mobile", path, "desktop-app"]),
  ]) {
    const { pathname, search, hash } = new URL(url, "https://www.pack-dex.com");
    const calls = [];
    const document = { documentElement: { style: {} } };
    const window = {
      navigator: { userAgent },
      location: { pathname, search, hash, replace: (target) => calls.push(target) },
    };
    runInNewContext(script, { window, document, URLSearchParams });
    const isCrawler = isLikelyCrawlerVisitor({ userAgent });
    assert.equal(getWelcomeEntryDecision({ pathname, search, isCrawler }), expected, url);
    assert.deepEqual(calls, expected === "mobile-app" ? ["/mobile-app/" + search + hash] : [], url);
    assert.equal(document.documentElement.style.visibility === "hidden", expected === "mobile-app", url);
  }
});

test("desktop opens the playable app as an explicit, non-indexed route", () => {
  for (const path of ["/desktop", "/desktop/"]) {
    const route = parseRuntimeSiteRoute(path);
    assert.equal(route.kind, "utility");
    assert.equal(route.page, "desktop");
    assert.equal(route.indexable, false);
  }
});

test("storage failures fail safely without blocking an explicit desktop entry", () => {
  const throwingHost = {
    get localStorage() {
      throw new Error("storage unavailable");
    },
  };

  assert.equal(readStorageFlag(WELCOME_SEEN_KEY, throwingHost), false);
  assert.equal(writeStorageFlag(DESKTOP_MOBILE_NOTICE_DISMISSED_KEY, throwingHost), false);
  assert.equal(getWelcomeEntryDecision({ pathname: "/", storageHost: throwingHost }), "mobile-app");
  assert.equal(getWelcomeEntryDecision({ pathname: "/", search: "?desktop=1", storageHost: throwingHost }), "desktop-app");
});

test("desktop notice dismissal uses only its dedicated local preference", () => {
  const host = storageHost();
  assert.equal(dismissDesktopMobileNotice(host), true);
  assert.equal(readStorageFlag(DESKTOP_MOBILE_NOTICE_DISMISSED_KEY, host), true);
  assert.equal(readStorageFlag(WELCOME_SEEN_KEY, host), false);
});

test("mobile detection uses mobile user agents or a compact coarse-pointer viewport", () => {
  assert.equal(isLikelyMobileVisitor({ userAgent: "Mozilla/5.0 (iPhone)" }), true);
  assert.equal(isLikelyMobileVisitor({ userAgentMobile: true }), true);
  assert.equal(isLikelyMobileVisitor({ coarsePointer: true, viewportWidth: 768 }), true);
  assert.equal(isLikelyMobileVisitor({ coarsePointer: true, viewportWidth: 1200 }), false);
  assert.equal(isLikelyMobileVisitor({ userAgent: "Mozilla/5.0 (Windows NT 10.0)", viewportWidth: 390 }), false);
});

test("crawler detection preserves the public snapshot for mobile-first indexing", () => {
  assert.equal(isLikelyCrawlerVisitor({ userAgent: "Mozilla/5.0 (Linux; Android 6.0.1) Googlebot/2.1" }), true);
  assert.equal(isLikelyCrawlerVisitor({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile" }), false);
});
