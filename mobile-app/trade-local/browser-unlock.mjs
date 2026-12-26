// Optional Playwright smoke test for a built trade lab. Uses sample collectors only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startServers } from "./server.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const click = (scope, name) => button(scope, name).click();
const binderName = "Pack 50 favorites";
const cardNames = ["Ivysaur", "Mewtwo"];
const asset = '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="350"><rect width="100%" height="100%" fill="#555"/></svg>';
let stage = "starting the local sample lab";
let browser, lab;
let errors = 0;
let pulls = 0;

async function openBinder(page) {
  const binder = page.locator(".binder-card-mobile").filter({ hasText: binderName });
  await click(binder, "Open Binder");
  await page.getByRole("heading", { name: binderName, exact: true }).waitFor();
}

async function checkCards(page) {
  const images = page.locator(".custom-binder-card-image.is-owned img");
  await images.nth(1).waitFor();
  assert.deepEqual(await images.evaluateAll(nodes => nodes.map(node => node.alt)), cardNames);
  assert.equal(await page.locator(".custom-binder-card").count(), cardNames.length);
  assert.equal(await page.locator(".custom-binder-grid .is-missing").count(), 0);
}

// Drive only the sample trade through the local API. The open binder must
// update via the app's own synchronization, with no injected UI state.
async function labAction(page, action, args = {}) {
  const data = await page.evaluate(async ({ action, args }) => {
    if (location.hostname !== "127.0.0.1") throw new Error("Expected the local trade lab");
    const response = await fetch("/lab/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Trade-Session": sessionStorage.getItem("pd-lab") },
      body: JSON.stringify({ action, args }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Local lab request failed");
    return response.json();
  }, { action, args });
  if (action !== "read") assert.equal(data.ok, true);
  return data;
}

try {
  lab = await startServers();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
  const context = await browser.newContext({
    viewport: { width: 405, height: 850 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  context.setDefaultTimeout(10000);
  stage = "joining with 49 and 50 sample packs";
  const [a, b] = await Promise.all(lab.links.map(async (link, index) => {
    const page = await context.newPage();
    const origin = new URL(link).origin;
    page.on("pageerror", () => { errors++; });
    page.on("response", response => {
      if (!response.url().endsWith("/lab/api")) return;
      if (!response.ok()) errors++;
      if (response.request().postDataJSON()?.action === "pull") pulls++;
    });
    await page.route("**/*", route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin) return route.continue();
      if (request.resourceType() === "image") return route.fulfill({ contentType: "image/svg+xml", body: asset });
      return route.abort();
    });
    await page.goto(link);
    await page.getByText(index ? "Collector B" : "Collector A", { exact: true }).waitFor();
    await page.locator("#sample-packs").selectOption(index ? "50" : "49");
    await click(page, "Use sample collector instead");
    return page;
  }));

  stage = "checking the locked and unlocked collectors";
  await Promise.all([
    a.getByText(/49\s*\/\s*50 packs/i).first().waitFor({ timeout: 25000 }),
    b.locator(".tr-code").waitFor({ timeout: 25000 }),
  ]);
  const partnerCode = await b.locator(".tr-code strong").innerText();
  assert.equal(await a.locator(".tr-code").count(), 0);
  assert.equal(pulls, 0);
  stage = "opening pack 50 through the mobile pack screen";
  await click(a, "Open packs");
  await a.locator(".mobile-set-main").filter({ has: a.getByText("Base Set", { exact: true }) }).click();
  await a.getByLabel("Reveal Style").selectOption("automatic");
  const [response] = await Promise.all([
    a.waitForResponse(r => r.url().endsWith("/lab/api") && r.request().postDataJSON()?.action === "pull", { timeout: 25000 }),
    click(a, "Click to Open"),
  ]);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.duplicate, false);
  await button(a, "Open Another").waitFor();
  stage = "checking trading after the completed pack";
  await click(a, "Collection");
  await click(a, "Trade");
  await a.locator(".tr-code").waitFor();
  assert.equal(pulls, 1);
  console.log("Collector A unlocked trading after opening one pack. Collector B started unlocked.");

  stage = "creating a custom binder";
  await click(a, "Binders");
  await click(a, "Create Binder");
  const dialog = a.getByRole("dialog", { name: "Create Binder" });
  await dialog.getByLabel("Binder name").fill(binderName);
  await click(dialog, "Create Binder");
  await openBinder(a);
  stage = "adding two sample cards to the binder";
  await click(a, "Add your first card");
  const picker = a.getByRole("dialog", { name: "Add Cards" });
  // The newly opened Base Set pack could contain other prints of the same cards.
  await picker.getByRole("combobox", { name: "Set", exact: true }).selectOption("151");
  for (const name of cardNames) await click(picker, name);
  await click(picker, "Add 2 Cards");
  await checkCards(a);

  stage = "checking the unlock after reloading";
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.locator(".tr-code").waitFor({ timeout: 25000 });
  stage = "checking binder order after reloading";
  await click(a, "Binders");
  await openBinder(a);
  await checkCards(a);
  stage = "checking that the other collector has a separate binder library";
  await click(b, "Binders");
  await b.getByText("No binders yet.", { exact: true }).waitFor();
  assert.equal(pulls, 1);
  assert.equal(errors, 0);
  console.log("The custom binder retained its cards in order after reload and stayed private to collector A.");

  const ivysaur = { setId: "151", cardId: "151-2-ivysaur" };
  const wartortle = { setId: "151", cardId: "151-8-wartortle" };
  async function checkSingles(page, expected) {
    const { collection } = await labAction(page, "read");
    const counts = [ivysaur, wartortle].map(card => collection.find(row =>
      row.set_id === card.setId && row.card_id === card.cardId)?.quantity ?? 0);
    assert.deepEqual(counts, expected);
  }
  async function swapSingles(give, get) {
    await labAction(a, "list", give);
    await labAction(b, "list", get);
    const { id } = await labAction(a, "send", { code: partnerCode, give, get, confirmLast: true });
    await labAction(b, "accept", { id, confirmLast: true });
  }

  stage = "trading the final Ivysaur for Wartortle";
  await a.bringToFront();
  await checkSingles(a, [1, 0]);
  await checkSingles(b, [0, 1]);
  await labAction(a, "name", { displayName: "Aster" });
  await labAction(b, "name", { displayName: "Birch" });
  await swapSingles(ivysaur, wartortle);
  await checkSingles(a, [0, 1]);
  await checkSingles(b, [1, 0]);

  stage = "checking the open binder's missing slot";
  const slots = a.locator(".custom-binder-card-image");
  await slots.first().getByText("Missing", { exact: true }).waitFor();
  assert.equal(await slots.count(), 2);
  assert.equal(await slots.first().locator("img").getAttribute("alt"), "Ivysaur");
  assert.equal(await a.locator(".custom-binder-card-image.is-missing").count(), 1);
  assert.equal(await a.locator(".custom-binder-card-image.is-owned img").getAttribute("alt"), "Mewtwo");
  await click(a, "Edit");
  await click(a, "Save");
  await slots.first().getByText("Missing", { exact: true }).waitFor();

  stage = "trading back and checking automatic restoration in place";
  await swapSingles(wartortle, ivysaur);
  await checkSingles(a, [1, 0]);
  await checkSingles(b, [0, 1]);
  await checkCards(a);
  assert.equal(pulls, 1);
  assert.equal(errors, 0);
  console.log("Trading the last Ivysaur marked its slot Missing. A reverse trade restored it in place beside Mewtwo.");
} catch (error) {
  // Navigation errors can contain one-time links. Only print the named test stage.
  const line = error.stack?.match(/browser-unlock\.mjs:(\d+):/)?.[1];
  console.error(`Browser check failed while ${stage} (${error.name}, line ${line || "unknown"}).`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await lab?.stop();
}
