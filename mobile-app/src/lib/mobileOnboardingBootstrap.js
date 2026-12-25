import { getSupabaseAuthStorageKey } from "../../../src/lib/authIdentityValidation.js";
import { loadGuestLifetimePacks as loadDesktopGuestPacks } from "../../../src/lib/buyMeACoffeePrompt.js";
import { loadGuestLifetimePacks } from "./guestPackStats.js";

export const MOBILE_ONBOARDING_VERSION = 1;
export const MOBILE_ONBOARDING_VERSION_KEY = "packdex_mobile_onboarding_version";
export const MOBILE_ONBOARDING_STATE_KEY = "packdex_mobile_onboarding_state_v1";

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function isMobileOnboardingComplete(storage = getStorage()) {
  try {
    return Number(storage?.getItem(MOBILE_ONBOARDING_VERSION_KEY) || 0) >= MOBILE_ONBOARDING_VERSION;
  } catch {
    return false;
  }
}

// Decide once, before the first paint. Never load the account client or card
// catalog just to distinguish a new browser from an existing player.
export function isMobileOnboardingEligible({
  pathname = globalThis.location?.pathname || "/mobile-app/",
  search = globalThis.location?.search || "",
  storage = getStorage(),
  supabaseUrl = import.meta.env?.VITE_SUPABASE_URL,
} = {}) {
  const params = new URLSearchParams(search);
  if (params.get("desktop") === "1" || isMobileOnboardingComplete(storage)) return false;
  const path = pathname.replace(/\/+$/, "");
  const saved = readMobileOnboardingBootstrapState(storage);
  // The tutorial itself navigates to Explore. Reloading it must resume the tour.
  if (saved?.step === "explore" && path.startsWith("/mobile-app/explore/")) return true;
  if (path && path !== "/mobile-app" && path !== "/index.html") return false;
  if (["open", "collection", "profile", "explore"].includes(params.get("tab")) || params.get("onboardingComplete") === "1") return false;
  if (saved?.step) return true;

  // Older desktop users could already play without ever seeing the tour.
  if (loadGuestLifetimePacks(storage) || loadDesktopGuestPacks(storage)) return false;
  const sessionKey = getSupabaseAuthStorageKey({ supabaseUrl });
  try {
    // Presence is a UI hint only. The full app still validates the session.
    return !(sessionKey && storage?.getItem(sessionKey));
  } catch {
    return true;
  }
}

export function readMobileOnboardingBootstrapState(storage = getStorage()) {
  if (!storage) return null;
  try {
    const value = JSON.parse(storage.getItem(MOBILE_ONBOARDING_STATE_KEY) || "null");
    return value?.version === MOBILE_ONBOARDING_VERSION ? value : null;
  } catch {
    return null;
  }
}

export function writeMobileOnboardingBootstrapState(state, storage = getStorage()) {
  if (!storage || !state) return;
  storage.setItem(MOBILE_ONBOARDING_STATE_KEY, JSON.stringify({
    ...state,
    version: MOBILE_ONBOARDING_VERSION,
    updatedAt: Date.now(),
  }));
}
