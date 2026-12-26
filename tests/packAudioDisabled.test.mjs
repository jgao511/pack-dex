import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
let moduleId = 0;
const freshSound = () => import(`../mobile-app/src/lib/packSound.js?test=${++moduleId}`);

test("the first-pack picker warms the opening cues before the tutorial reveal", async () => {
  const bootstrap = await read("../mobile-app/src/MobileBootstrap.jsx");
  const app = await read("../mobile-app/src/App.jsx");
  assert.match(bootstrap, /if \(step === "choose-set"\) preloadPackSound\(\)/);
  assert.match(app, /if \(onboardingStep === "choose-set"\) preloadPackSound\(\)/);
});

// Stub the browser boundary so the real sound module runs with a controllable
// clock, fetch, storage, and audio graph, including calls made before decode.
async function browser(t) {
  const starts = [], requests = [], contexts = [], storage = new Map();
  const win = new EventTarget();
  const doc = new EventTarget();
  doc.hidden = false;
  win.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  win.AudioContext = class {
    currentTime = 5;
    state = "suspended";
    constructor() { contexts.push(this); }
    async resume() { this.state = "running"; }
    async decodeAudioData(name) { return { name, duration: 2.57 }; }
    createBufferSource() {
      return {
        playbackRate: {},
        connect(level) { this.level = level; },
        start(...args) { this.args = args; starts.push(this); },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; },
      };
    }
    createGain() {
      const envelope = [];
      return {
        gain: {
          envelope,
          setValueAtTime: (...args) => envelope.push(args),
          linearRampToValueAtTime: (...args) => envelope.push(args),
        },
        connect() {},
        disconnect() { this.disconnected = true; },
      };
    }
  };
  const fetch = async url => {
    const file = new URL(url);
    requests.push(file.pathname.split("/").at(-1));
    return { ok: true, arrayBuffer: () => file.pathname.split("/").at(-1) };
  };
  for (const [key, value] of Object.entries({ window: win, document: doc, fetch })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  const clock = t.mock.method(performance, "now", () => 0);
  return { win, doc, clock, requests, contexts, starts, sound: await freshSound() };
}

test("warming up downloads the same four local files once, without playback or creating a context", async t => {
  const { sound, requests, contexts, starts } = await browser(t);
  assert.equal(sound.isPackSoundEnabled(), true);
  sound.preloadPackSound();
  await sound.playPackSound("tap");
  assert.equal(contexts.length, 0);
  assert.equal(starts.length, 0);
  sound.unlockPackSound();
  assert.equal(contexts[0].state, "running");
  await sound.playPackSound("flip", { gain: 0.45, rate: 1.2, delay: 0.25 });
  sound.unlockPackSound();
  for (const name of ["foil", "tap", "swipe"]) await sound.playPackSound(name);
  assert.deepEqual(requests.sort(), ["pack-flip.mp3", "pack-foil.mp3", "pack-swipe.mp3", "pack-tap.mp3"]);
  assert.deepEqual(starts.map(node => node.buffer.name), ["pack-flip.mp3", "pack-foil.mp3", "pack-tap.mp3", "pack-swipe.mp3"]);
  assert.equal(contexts.length, 1);
  assert.equal(starts[0].args[0], 5.25);
  assert.equal(starts[0].level.gain.value, 0.45);
  assert.equal(starts[0].playbackRate.value, 1.2);
  starts[0].onended();
  sound.stopPackSound();
  assert.equal(starts[0].stopped, undefined);
  assert.ok(starts.slice(1).every(n => n.stopped));
  assert.ok(starts.every(n => n.disconnected && n.level.disconnected));
});

test("the full-pack finale uses one short, softly faded section of the existing shimmer", async t => {
  const { sound, starts } = await browser(t);
  sound.unlockPackSound();
  await sound.playPackSound("finale");
  assert.equal(starts.length, 1);
  const [source] = starts;
  assert.equal(source.buffer.name, "pack-tap.mp3");
  assert.equal(source.args[1], 0.75);
  assert.ok(Math.abs(source.args[2] - 1.45) < 0.001);
  assert.deepEqual(source.level.gain.envelope.map(([gain]) => gain), [0, 1, 1, 0]);
});

test("trade notifications warm only their own cue, and all trade actions respect the same mute", async t => {
  const { sound, requests, contexts, starts } = await browser(t);
  sound.unlockTradeNotifications();
  assert.deepEqual(requests, ["trade-incoming.mp3"]);
  assert.equal(starts.length, 0);
  sound.preloadTradeSound();
  sound.unlockTradeSound();
  for (const cue of ["select", "sent", "incoming", "swap"]) await sound.playPackSound(cue);
  assert.equal(contexts.length, 1);
  assert.deepEqual(requests.sort(), ["trade-incoming.mp3", "trade-select.mp3", "trade-sent.mp3", "trade-swap.mp3"]);
  assert.deepEqual(starts.map(source => source.buffer.name),
    ["trade-select.mp3", "trade-sent.mp3", "trade-incoming.mp3", "trade-swap.mp3"]);
  sound.setPackSoundEnabled(false);
  await sound.playPackSound("incoming");
  assert.equal(starts.length, 4);
  assert.ok(starts.every(source => source.stopped));
});

test("muting cuts off scheduled and decoding cues, persists across reloads, and works without storage", async t => {
  const { sound, win, starts } = await browser(t);
  sound.unlockPackSound();
  await sound.playPackSound("foil", { delay: 1 });
  const pending = sound.playPackSound("tap");
  sound.setPackSoundEnabled(false);
  assert.equal((await freshSound()).isPackSoundEnabled(), false);
  await sound.playPackSound("swipe");
  sound.setPackSoundEnabled(true);
  await pending;
  assert.equal(starts.length, 1);
  assert.ok(starts[0].stopped);
  Object.defineProperty(win, "localStorage", { get() { throw Error("unavailable"); } });
  const privateTab = await freshSound();
  assert.equal(privateTab.isPackSoundEnabled(), true);
  privateTab.setPackSoundEnabled(false);
  assert.equal(privateTab.isPackSoundEnabled(), false);
});

test("leaving the page or hiding it cancels playback and late loads cannot replay stale flips", async t => {
  const { sound, doc, win, starts, clock } = await browser(t);
  sound.unlockPackSound();
  const late = sound.playPackSound("flip");
  clock.mock.mockImplementation(() => 900);
  await late;
  assert.equal(starts.length, 0);
  await sound.playPackSound("tap");
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  await sound.playPackSound("flip");
  assert.equal(starts.length, 1);
  assert.ok(starts[0].stopped);
  doc.hidden = false;
  await sound.playPackSound("swipe");
  win.dispatchEvent(new Event("pagehide"));
  assert.ok(starts[1].stopped);
});

test("native runtimes, browsers without audio, and failed fetches are silent", async t => {
  const { sound, win, starts, contexts, requests } = await browser(t);
  win.Capacitor = { isNativePlatform: () => true };
  assert.equal(sound.isPackSoundEnabled(), false);
  sound.preloadPackSound();
  sound.unlockPackSound();
  delete win.Capacitor;
  const Audio = win.AudioContext;
  delete win.AudioContext;
  sound.preloadPackSound();
  sound.unlockPackSound();
  assert.equal(requests.length, 0);
  assert.equal(contexts.length, 0);
  win.webkitAudioContext = Audio;
  globalThis.fetch = async () => { throw new Error("offline"); };
  sound.unlockPackSound();
  await sound.playPackSound("foil");
  assert.equal(contexts.length, 1);
  assert.equal(starts.length, 0);
});

test("mobile web sounds leave desktop, haptics and achievement audio untouched", async () => {
  const mobile = await read("../mobile-app/src/App.jsx");
  const desktop = await read("../src/components/CardReveal.jsx");
  assert.doesNotMatch(mobile, /mobileHaptics|triggerRevealHaptic|playAchievementUnlockSound/);
  assert.doesNotMatch(desktop, /playPackSound|unlockPackSound|AudioContext/);
});
