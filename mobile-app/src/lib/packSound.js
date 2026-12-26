// Load the same cues for every pack. Trades use a separate group so opening
// packs never preloads trade actions or gives away a future hit.
const packUrls = {
  foil: new URL("../assets/sounds/pack-foil.mp3", import.meta.url).href,
  flip: new URL("../assets/sounds/pack-flip.mp3", import.meta.url).href,
  tap: new URL("../assets/sounds/pack-tap.mp3", import.meta.url).href,
  swipe: new URL("../assets/sounds/pack-swipe.mp3", import.meta.url).href,
};
const tradeUrls = {
  select: new URL("../assets/sounds/trade-select.mp3?no-inline", import.meta.url).href,
  sent: new URL("../assets/sounds/trade-sent.mp3", import.meta.url).href,
  incoming: new URL("../assets/sounds/trade-incoming.mp3", import.meta.url).href,
  swap: new URL("../assets/sounds/trade-swap.mp3", import.meta.url).href,
};
const urls = { ...packUrls, ...tradeUrls };
const preferenceKey = "packdex_pack_sound_v1";
const nativeBuild = typeof __PACKDEX_NATIVE_BUILD__ !== "undefined" && __PACKDEX_NATIVE_BUILD__;
const files = new Map();
const buffers = new Map();
const playing = new Set();
let enabled;
let context;
let resumed;
let generation = 0;

function webOnly() {
  return !nativeBuild && typeof window !== "undefined" && !window.Capacitor?.isNativePlatform?.();
}

export function isPackSoundEnabled() {
  if (!webOnly()) return false;
  if (enabled === undefined) {
    try {
      enabled = window.localStorage.getItem(preferenceKey) !== "0";
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setPackSoundEnabled(value) {
  if (!webOnly()) return false;
  enabled = Boolean(value);
  if (!enabled) stopPackSound();
  try {
    window.localStorage.setItem(preferenceKey, enabled ? "1" : "0");
  } catch {
    // Keep the in-memory setting when storage is disabled.
  }
  return enabled;
}

function availableAudioContext() {
  if (!isPackSoundEnabled() || typeof document === "undefined" || document.hidden || typeof fetch !== "function") return null;
  return window.AudioContext || window.webkitAudioContext;
}

function load(name) {
  if (!files.has(name)) {
    const file = fetch(urls[name])
      .then(response => response.ok ? response.arrayBuffer() : null)
      .catch(() => null);
    files.set(name, file);
  }
  return files.get(name);
}

function decode(name, audio) {
  if (!buffers.has(name)) {
    const buffer = load(name)
      .then(bytes => bytes && audio.decodeAudioData(bytes))
      .catch(() => null)
      .then(decoded => {
        files.delete(name);
        if (!decoded) buffers.delete(name);
        return decoded;
      });
    buffers.set(name, buffer);
  }
  return buffers.get(name);
}

// Download only. Creating or resuming a context must wait for a real gesture.
function preload(group) {
  if (!availableAudioContext()) return;
  for (const name of Object.keys(group)) {
    if (!buffers.has(name)) load(name);
  }
}

export const preloadPackSound = () => preload(packUrls);
export const preloadTradeSound = () => preload(tradeUrls);
export const unlockPackSound = () => unlock(Object.keys(packUrls));
export const unlockTradeSound = () => unlock(Object.keys(tradeUrls));
export const unlockTradeNotifications = () => unlock(["incoming"]);

function unlock(names) {
  const Audio = availableAudioContext();
  if (!Audio) return;
  try {
    if (!context || context.state === "closed") {
      const next = new Audio();
      if (!context) {
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) stopPackSound();
        });
        window.addEventListener("pagehide", stopPackSound);
      }
      context = next;
    }
    resumed = context.state === "running" ? null : context.resume().catch(() => {});
    for (const name of names) decode(name, context);
  } catch {
    // Opening a pack must still work in browsers with blocked audio.
  }
}

export function stopPackSound() {
  generation++;
  for (const source of playing) {
    try {
      source.stop();
    } catch {
      // The browser may already have closed the audio context.
    }
    source.onended?.();
  }
}

export async function playPackSound(cue, { rate = 1, gain = 1, delay = 0 } = {}) {
  const name = cue === "finale" ? "tap" : cue;
  const audio = context;
  if (!audio || !availableAudioContext() || !Object.hasOwn(urls, name) || !(rate > 0 && gain > 0)) return;
  const token = generation;
  const target = performance.now() / 1000 + delay;
  try {
    const [buffer] = await Promise.all([decode(name, audio), resumed]);
    if (!buffer || token !== generation || audio !== context || audio.state !== "running" || !availableAudioContext()) return;

    // A cold download or deferred resume must never turn into a burst of old
    // cues. Allow a late first opening sound to catch up with the animation.
    const remaining = target - performance.now() / 1000;
    const late = Math.max(0, -remaining);
    if (late > (name === "foil" ? 0.45 : 0.15)) return;
    const when = audio.currentTime + Math.max(0, remaining);
    const finale = cue === "finale";
    const offset = (finale ? 0.75 : 0) + (late > 0.03 ? late * rate : 0);
    if (offset >= buffer.duration) return;

    const source = audio.createBufferSource();
    const level = audio.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    level.gain.value = gain;
    if (finale) {
      // Use just the rising shimmer without the initial contact sound.
      const end = when + (2.2 - offset) / rate;
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(gain, when + 0.075 / rate);
      level.gain.setValueAtTime(gain, end - 0.16 / rate);
      level.gain.linearRampToValueAtTime(0, end);
    }
    source.connect(level);
    level.connect(audio.destination);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
      level.disconnect();
      source.onended = null;
    };
    source.start(when, offset, (finale ? 2.2 : buffer.duration) - offset);
    playing.add(source);
  } catch {
    // Unavailable audio is silent and has no effect on the reveal lifecycle.
  }
}
