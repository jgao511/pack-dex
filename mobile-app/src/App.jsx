import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { getSetPickerGroup, getSetPickerGroupTitle, prioritizeAnniversary } from "../../src/lib/setPickerGroups.js";
import TradeScreen from "./trade/TradeScreen.jsx";
import { ProfileName, TradeHelp } from "./trade/TradeControls.jsx";
import { localTradeLab, tradingEnabled, labRequest, useTrades } from "./trade/useTrades.js";
import { cloudRowsToCollection } from "./lib/cloudCollection.js";
import { Turnstile } from "react-turnstile";
import DeleteAccountDialog from "./components/DeleteAccountDialog.jsx";
import MobileOnboarding from "./components/MobileOnboarding.jsx";
import PackDexStartupAnimation from "./components/PackDexStartupAnimation.jsx";
import BinderSystem from "../../src/components/binders/BinderSystem.jsx";
import PrivacyChoicesDialog from "../../src/components/PrivacyChoicesDialog.jsx";
import { LEGAL_ROUTES, PACKDEX_SUPPORT_EMAIL } from "../../src/content/legalDocuments.js";
import { buildExplorePath } from "./explore/exploreRouting.js";
import { activeSets, isRetiredSet, sets } from "../../src/data/sets.js";
import { getCanonicalSetPath } from "../../src/lib/publicSetRoutes.js";
import { AdSlot, AD_PLACEMENTS } from "../../src/ads/index.js";
import { getCardBackUrl, getCardImageUrl, getPokeballLoadingUrl, getSetLogoUrl } from "../../src/utils/assetUrls.js";
import { generatePack, getDisplayCardName, getDisplayRarity, isHigherThanRare } from "../../src/utils/packGenerator.js";
import { selectFeaturedPull } from "../../src/utils/rarityRank.js";
import {
  getCardCollectionKey,
  getCardCount,
  getCollectionVisibleCards,
  getPullableCollectionCards,
  getSetCollectionProgress,
  loadCollection,
  markCardsCollected,
  saveCollection,
} from "../../src/utils/collectionStorage.js";
import {
  addCardsToBinder,
  createBinder,
  createMasterSetBinder,
  loadBinders,
  replaceBinderCards,
} from "../../src/utils/binderStorage.js";
import { getFoilProfile } from "../../src/utils/foil.js";
import { supabase, isSupabaseConfigured, missingSupabaseEnv } from "./lib/supabaseClient.js";
import { loadCloudProfileStats } from "./lib/cloudProfileStats.js";
import { ensurePackOpenClientEventId } from "../../src/lib/packOpenEvents.js";
import { cacheWelcomeRewardStatus, loadWelcomeRewardStatus } from "../../src/lib/welcomeReward.js";
import {
  deletePersistedBinder,
  loadPersistedBinders,
  persistBindersForUser,
} from "../../src/lib/binderPersistence.js";
import { getPublicPackDexStats } from "../../src/lib/publicPackDexStats.js";
import {
  cancelPendingCloudPullSync,
  loadCloudCollection,
  enqueuePendingCloudPull,
  getPendingCloudPullCount,
  getPendingCloudPulls,
  mergePendingCloudPullsIntoCollection,
  syncPendingCloudPulls,
} from "./lib/cloudCollection.js";
import { preloadImages } from "./utils/imageCache.js";
import SharePullButton from "./components/SharePullButton.jsx";
import {
  clearAchievementCheckScheduler,
  loadCurrentUserAchievements,
  mergeUserAchievementRows,
  reconcileCurrentUserAchievements,
  scheduleServerAchievementCheck,
  subscribeAchievementCheckResults,
} from "../../src/lib/userAchievements.js";
import {
  getMobileAuthCallbackUrl,
  getMobileResetPasswordUrl,
  PUBLIC_SITE_URL,
} from "../../src/utils/authRedirects.js";
import { getTcgplayerCardUrl } from "../../src/utils/tcgplayerSearch.js";
import {
  formatUsd,
  getCardDisplayPrice,
  getCollectionValueCoverage,
  loadCardPricesForCollection,
  loadCardPricesForCards,
  loadCardPricesForSet,
} from "../../src/lib/cardPrices.js";
import { countDevRequest } from "./utils/requestDiagnostics.js";
import { getCardActionLayoutClass, getCardDetailActionVisibility } from "./utils/cardDetailActions.js";
import { clearCachedSupabaseUser } from "../../src/lib/sessionUserCache.js";
import { isSupabaseAuthStorageKey, validateSupabaseIdentity } from "../../src/lib/authIdentityValidation.js";
import { clearDeletedAccountLocalState, deleteCurrentAccount } from "../../src/lib/accountDeletion.js";
import { openPrivacyChoices } from "../../src/lib/privacyChoices.js";
import { loadGuestLifetimePacks, recordGuestCompletedPack } from "./lib/guestPackStats.js";
import { getRarityVisualClass, isRarePlusVisual } from "./utils/rarityPresentation.js";
import InspectionBorderGlow from "../../src/components/InspectionBorderGlow.jsx";
import GoldenReveal, { GOLDEN_DURATION_MS } from "./components/GoldenReveal.jsx";
import SwipeRareReveal from "./components/SwipeRareReveal.jsx";
import HdCardImage from "../../src/components/HdCardImage.jsx";
import { warmHdPack } from "../../src/lib/hdCardArt.js";
import { buildRevealPlan, isFullGodPack } from "./lib/revealEffects.js";
import GodPackWave from "./components/GodPackWave.jsx";
import {
  isPackSoundEnabled, setPackSoundEnabled, preloadPackSound,
  unlockPackSound, playPackSound, stopPackSound,
} from "./lib/packSound.js";
import SwipeRevealSurface from "../../src/components/reveal/SwipeRevealSurface.jsx";
import { getInspectionGlowStrength } from "../../src/utils/inspectionGlow.js";
import { addWishlistCard, getWishlistKey, loadWishlist, removeWishlistCard, resolveCatalogWishlistItem } from "./lib/wishlist.js";
import {
  claimPackPersistence,
} from "./lib/packRevealLifecycle.js";
import {
  claimTapRevealInput,
  loadRevealStyle,
  normalizeRevealStyle,
  revealCardAtIndex,
  saveRevealStyle,
} from "./lib/revealStyle.js";
import {
  MOBILE_ONBOARDING_VERSION,
  createTutorialPack,
  getDevRewardState,
  getOnboardingDeviceId,
  getOnboardingDevScenario,
  getOnboardingDevStartStep,
  getTutorialSets,
  hasGuestTutorialBeenApplied,
  hasCompletedMobileOnboarding,
  isOnboardingTestMode,
  loadAccountOnboardingVersion,
  markMobileOnboardingComplete,
  readPendingMobileOnboarding,
  readGuestTutorialPack,
  readMobileOnboardingState,
  resetMobileOnboarding,
  restoreTutorialPack,
  saveGuestTutorialPack,
  savePendingMobileOnboarding,
  writeMobileOnboardingState,
} from "./lib/mobileOnboarding.js";
import {
  finalizeMobileOnboarding,
  getMobileOnboardingErrorPresentation,
  waitForAuthenticatedMobileSession,
} from "./lib/mobileOnboardingFinalizer.js";
import { runMobileOnboardingSkip } from "./lib/mobileOnboardingSkip.js";
import { establishMobileAuthCallbackSession } from "./lib/mobileAuthCallback.js";
import {
  consumeOnboardingCompleteParam,
  getInitialMobileTab,
  getMobileTabPath,
} from "./lib/mobileRouting.js";
import { shouldSuppressBrowserAds } from "./lib/platform.js";
import {
  isMobilePackReadyAdContextAllowed,
  isMobileSetAdContextAllowed,
} from "./lib/mobileAdEligibility.js";
import { MOBILE_BOOTSTRAP_ONBOARDING_EVENT } from "./lib/mobileBootstrapIntent.js";
import { withAsyncTimeout } from "./lib/asyncTimeout.js";

if (typeof window !== "undefined") {
  const evaluatedAt = performance.now();
  window.__packdexPerformance = {
    ...(window.__packdexPerformance || {}),
    mobileHeavyAppEvaluated: evaluatedAt,
  };
  document.documentElement.dataset.packdexMobileHeavyAppEvaluated = String(evaluatedAt);
  performance.mark?.("packdex-mobile-heavy-app-evaluated");
}

const loadExploreScreenModule = () => import("./explore/ExploreScreen.jsx");
const ExploreScreen = lazy(loadExploreScreenModule);
const tabs = [
  { id: "open", label: "Open", title: "Open a Pack", icon: "open" },
  { id: "collection", label: "Collection", title: "Collection", icon: "collection" },
  { id: "explore", label: "Explore", title: "Explore", icon: "explore" },
  { id: "profile", label: "Profile", title: "Profile", icon: "profile" },
];

const eraOrder = ["Mega Evolution", "Scarlet & Violet", "Sword & Shield", "Sun & Moon", "XY", "Vintage"];
const COLLECTION_ERA_FILTER_KEY = "packdex-mobile-collection-era-filter";
const EMPTY_STATS = { packsOpened: 0, totalCardsPulled: 0 };
const CARD_DEAL_STAGGER_MS = 180;
const CARD_DEAL_ANIMATION_MS = 280;
const WAIT_AFTER_DEAL_MS = 500;
const CARD_FLIP_STAGGER_MS = 330;
const LAST_CARD_EXTRA_DELAY_MS = 850;
const CARD_FLIP_ANIMATION_MS = 620;
const SUMMARY_AFTER_LAST_CARD_MS = 250;
const POKEBALL_LOADING_SRC = getPokeballLoadingUrl();
const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
const AUTH_REQUEST_TIMEOUT_MS = 15000;
const SUPPORT_EMAIL = PACKDEX_SUPPORT_EMAIL;
const MOBILE_DISCLAIMER_SEEN_KEY = "packdex-mobile-intro-seen";
const SETS_WITHOUT_MARKET_PRICE_DATA = new Set(["ascended-heroes", "perfect-order", "chaos-rising", "pitch-black"]);
const PRELOAD_SET_LIMIT = 3;
const ACHIEVEMENT_TOAST_AUTO_DISMISS_MS = 3400;
const ACCOUNT_STATE_FRESH_MS = 5 * 60 * 1000;
const ACCOUNT_HYDRATION_TIMEOUT_MS = 12000;
const MOBILE_ACHIEVEMENTS = [
  {
    id: "account_created",
    title: "Welcome to PackDex",
    description: "Create or sign in to a PackDex account.",
    trust: "trusted",
    category: "special",
    icon_key: "chase",
    progress_target: 1,
  },
  {
    id: "first_pack_opened",
    title: "First Rip",
    description: "Open your first PackDex pack while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 1,
  },
  {
    id: "packs_opened_10",
    title: "Pack Rookie",
    description: "Open 10 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 10,
  },
  {
    id: "packs_opened_25",
    title: "Pack Regular",
    description: "Open 25 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 25,
  },
  {
    id: "packs_opened_50",
    title: "Rip Streak",
    description: "Open 50 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 50,
  },
  {
    id: "packs_opened_100",
    title: "Pack Pro",
    description: "Open 100 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 100,
  },
  {
    id: "packs_opened_250",
    title: "Sealed Seeker",
    description: "Open 250 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 250,
  },
  {
    id: "packs_opened_500",
    title: "Pack Veteran",
    description: "Open 500 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 500,
  },
  {
    id: "packs_opened_1000",
    title: "Thousand-Pack Club",
    description: "Open 1,000 PackDex packs while signed in.",
    trust: "trusted",
    category: "packs",
    icon_key: "pack",
    progress_target: 1000,
  },
  {
    id: "binder_page_9",
    title: "First Binder Page",
    description: "Own 9 unique cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 9,
  },
  {
    id: "collector_100",
    title: "Card Collector",
    description: "Own 100 unique cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 100,
  },
  {
    id: "unique_cards_250",
    title: "Binder Builder",
    description: "Own 250 unique cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 250,
  },
  {
    id: "collector_500",
    title: "Binder Beast",
    description: "Own 500 unique cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 500,
  },
  {
    id: "card_stack_100",
    title: "Stacked Up",
    description: "Own 100 total virtual cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 100,
  },
  {
    id: "total_cards_250",
    title: "Card Stack",
    description: "Own 250 total virtual cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 250,
  },
  {
    id: "total_cards_500",
    title: "Bulk Builder",
    description: "Own 500 total virtual cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 500,
  },
  {
    id: "card_stack_1000",
    title: "Bulk Box",
    description: "Own 1,000 total virtual cards.",
    trust: "trusted",
    category: "collection",
    icon_key: "binder",
    progress_target: 1000,
  },
  {
    id: "value_10",
    title: "Pocket Change",
    description: "Reach $10 in estimated collection value.",
    trust: "trusted",
    category: "value",
    icon_key: "dollar",
    progress_target: 10,
  },
  {
    id: "value_100",
    title: "Treasure Binder",
    description: "Reach $100 in estimated collection value.",
    trust: "trusted",
    category: "value",
    icon_key: "dollar",
    progress_target: 100,
  },
  {
    id: "value_500",
    title: "Vault Starter",
    description: "Reach $500 in estimated collection value.",
    trust: "trusted",
    category: "value",
    icon_key: "dollar",
    progress_target: 500,
  },
  {
    id: "first_set_complete",
    title: "Page Perfect",
    description: "Complete your first set.",
    trust: "trusted",
    category: "set_mastery",
    icon_key: "trophy",
    progress_target: 1,
  },
  {
    id: "sets_complete_5",
    title: "Mastery Run",
    description: "Complete 5 sets.",
    trust: "trusted",
    category: "set_mastery",
    icon_key: "trophy",
    progress_target: 5,
  },
  {
    id: "first_big_hit",
    title: "First Big Hit",
    description: "Pull your first Rare+ hit.",
    trust: "trusted",
    category: "pulls",
    icon_key: "sparkle",
    progress_target: 1,
    visibility: "hidden",
  },
  {
    id: "big_hits_10",
    title: "Hit Streak",
    description: "Pull 10 Rare+ hits.",
    trust: "trusted",
    category: "pulls",
    icon_key: "sparkle",
    progress_target: 10,
    visibility: "hidden",
  },
  {
    id: "rare_hits_25",
    title: "Hit Hunter",
    description: "Pull 25 Rare+ hits.",
    trust: "trusted",
    category: "pulls",
    icon_key: "sparkle",
    progress_target: 25,
    visibility: "hidden",
  },
  {
    id: "rare_hits_50",
    title: "Hit Magnet",
    description: "Pull 50 Rare+ hits.",
    trust: "trusted",
    category: "pulls",
    icon_key: "sparkle",
    progress_target: 50,
    visibility: "hidden",
  },
];
const VISIBLE_MOBILE_ACHIEVEMENTS = MOBILE_ACHIEVEMENTS.filter(
  (achievement) => achievement.visibility !== "hidden"
);
const WELCOME_REWARD_CHOICES = [
  { setId: "prismatic-evolutions", title: "Prismatic Evolutions", description: "A premium Eeveelution God Pack.", forcedFormat: "PRISMATIC_FULL_EEVEELUTION_PACK" },
  { setId: "black-bolt", title: "Black Bolt", description: "Nine Illustration Rares and one Special Illustration Rare." },
  { setId: "white-flare", title: "White Flare", description: "Nine Illustration Rares and one Special Illustration Rare." },
  { setId: "ascended-heroes", title: "Ascended Heroes", description: "Mega Attack Rares and Special Illustration Rares." },
  { setId: "151", title: "151", description: "A starter evolution line demi-god pack." },
];
const LEGAL_URLS = {
  terms: `${PUBLIC_SITE_URL}${LEGAL_ROUTES.terms}`,
  privacy: `${PUBLIC_SITE_URL}${LEGAL_ROUTES.privacy}`,
};

function getWelcomeRewardChoices() {
  return WELCOME_REWARD_CHOICES.map((choice) => {
    const set = sets.find((candidate) => candidate.id === choice.setId);

    return set ? { ...choice, set } : null;
  }).filter(Boolean);
}

async function getFunctionErrorDetails(error) {
  const response = error?.context;

  if (!response || typeof response.clone !== "function") return null;

  try {
    return await response.clone().json();
  } catch {
    try {
      return { message: await response.clone().text() };
    } catch {
      return null;
    }
  }
}

async function claimMobileWelcomeGodPack(setId, forcedFormat = "") {
  if (!supabase) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase.functions.invoke("claim-welcome-god-pack", {
    body: { set_id: setId, forcedFormat },
  });

  if (error) {
    const details = await getFunctionErrorDetails(error);
    throw new Error(details?.error || details?.message || error.message || "Unable to claim welcome reward.");
  }

  const cards = Array.isArray(data?.cards) ? data.cards : [];

  if (!cards.length) throw new Error(data?.message || "The welcome reward service did not return cards.");

  Object.assign(cards, {
    isGodPack: true,
    godPackDisplayName: data?.godPackDisplayName || "God Pack",
    godPackFormat: data?.godPackFormat || "",
    welcomeReward: true,
  });

  return {
    cards,
    status: data?.rewardStatus || null,
    stats: data?.stats || null,
  };
}

function normalizeText(value) {
  return String(value || "").toLowerCase().trim();
}

function scheduleIdleTask(callback) {
  if (typeof window === "undefined") return null;
  if ("requestIdleCallback" in window) {
    return {
      type: "idle",
      id: window.requestIdleCallback(callback, { timeout: 1500 }),
    };
  }

  return {
    type: "timeout",
    id: window.setTimeout(callback, 800),
  };
}

function cancelIdleTask(handle) {
  if (!handle || typeof window === "undefined") return;
  if (handle.type === "idle" && "cancelIdleCallback" in window) {
    window.cancelIdleCallback(handle.id);
    return;
  }

  window.clearTimeout(handle.id);
}

function TcgplayerSourceBadge({ compact = false }) {
  return (
    <span className={`tcgplayer-source-badge ${compact ? "is-compact" : ""}`} aria-label="Price source: TCGplayer market data">
      <span className="tcgplayer-source-mark" aria-hidden="true">
        T
      </span>
      <span>TCGplayer</span>
    </span>
  );
}

function getEstimatedCardValue(card, count = 1) {
  const rarity = normalizeText(card?.rarity || card?.rarityCategory);
  const name = normalizeText(card?.name);
  let base = 0.25;

  if (rarity.includes("classic") || rarity.includes("futuristic")) base = 28;
  else if (rarity.includes("special illustration")) base = 42;
  else if (rarity.includes("hyper") || rarity.includes("secret")) base = 31;
  else if (rarity.includes("illustration")) base = 12;
  else if (rarity.includes("mega") || rarity.includes("double") || rarity.includes("ex")) base = 5;
  else if (rarity.includes("rare")) base = 1.5;

  if (name.includes("charizard")) base *= 2.4;
  if (name.includes("umbreon") || name.includes("pikachu") || name.includes("mew")) base *= 1.7;

  return Math.round(base * count);
}

function getSetNumber(card) {
  const value = String(card?.number || "").match(/\d+/)?.[0];

  return value ? Number(value) : 9999;
}

function sortSetsByEra(setList) {
  return [...setList].sort((a, b) => {
    const dateA = new Date(a.releaseDate || 0).getTime();
    const dateB = new Date(b.releaseDate || 0).getTime();

    if (dateA !== dateB) return dateB - dateA;

    const eraA = eraOrder.indexOf(a.era);
    const eraB = eraOrder.indexOf(b.era);
    const safeEraA = eraA === -1 ? 99 : eraA;
    const safeEraB = eraB === -1 ? 99 : eraB;

    if (safeEraA !== safeEraB) return safeEraA - safeEraB;

    return String(a.name).localeCompare(String(b.name));
  });
}

function groupSetsByEra(setList) {
  return setList.reduce((groups, set) => {
    const era = getSetPickerGroup(set);

    return {
      ...groups,
      [era]: [...(groups[era] || []), set],
    };
  }, {});
}

function getOwnedCards(collection) {
  return sets.flatMap((set) =>
    getCollectionVisibleCards(set, collection)
      .map((card) => ({
        set,
        card,
        count: getCardCount(collection, card, set.id),
        entry: collection?.[set.id]?.[String(card.id)],
      }))
      .filter((item) => item.count > 0)
  );
}

function getOwnedSetIds(collection) {
  return Object.entries(collection || {})
    .filter(([, cards]) => Object.keys(cards || {}).length > 0)
    .map(([setId]) => setId);
}

function getCardKey(card, setId) {
  return `${setId}:${String(card?.id || card?.number || card?.name || "")}`;
}

function getPackCardImageUrl(card, set) {
  return getCardImageUrl({ ...card, setFolder: card.setFolder || set?.setFolder || set?.id });
}

function SetLogo({ set, className = "", loading = "lazy", fetchPriority = "auto" }) {
  const src = getSetLogoUrl(set);
  const [isDecoded, setIsDecoded] = useState(false);

  useEffect(() => setIsDecoded(false), [src]);

  return (
    <img
      className={`${className} ${isDecoded ? "is-decoded" : "is-image-loading"}`.trim()}
      src={src}
      alt={`${set.name} logo`}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      onLoad={() => setIsDecoded(true)}
    />
  );
}

function isFoilHit(card, set) {
  return getFoilProfile(card, set) !== "none" || isHigherThanRare(card);
}

function preventCardImageBrowserAction(event) {
  event.preventDefault();
}

function CardImage({
  card,
  set,
  preferHd = false,
  swipePeek,
  className = "",
  withEffects = false,
  celebrateReveal = false,
  isFinal = false,
  loading = "lazy",
  fetchPriority = "auto",
  ownedShimmer = false,
}) {
  const foilProfile = getFoilProfile(card, set);
  const showEffects = withEffects && foilProfile !== "none";
  const imageUrl = getPackCardImageUrl(card, set);
  const Art = preferHd ? HdCardImage : "img";

  return (
    <span
      className={`mobile-card-image-shell foil-profile-${foilProfile} ${getRarityVisualClass(card, set)} ${showEffects ? "has-foil" : ""} ${ownedShimmer && isRarePlusVisual(card, set) ? "has-owned-shimmer" : ""} ${
        isFinal && showEffects && celebrateReveal ? "is-final-hit" : ""
      } ${className}`.trim()}
      onContextMenu={preventCardImageBrowserAction}
      onDragStart={preventCardImageBrowserAction}
    >
      <Art
        {...(preferHd ? { card, set, swipePeek } : {})}
        src={imageUrl}
        alt={getDisplayCardName(card, set)}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
        draggable={false}
        onContextMenu={preventCardImageBrowserAction}
        onDragStart={preventCardImageBrowserAction}
      />
      {showEffects && (
        <>
          <span className="mobile-foil-glare" aria-hidden="true" />
          <span className="mobile-foil-sparkles" aria-hidden="true" />
          <span className="mobile-foil-shine" aria-hidden="true" />
        </>
      )}
    </span>
  );
}

function CardBackImage({ className = "" }) {
  return <img className={className} src={getCardBackUrl()} alt="" decoding="async" loading="eager" draggable={false} onContextMenu={preventCardImageBrowserAction} onDragStart={preventCardImageBrowserAction} />;
}

function AccountNotice({ user, authValidationState, onLogin, onCreateAccount }) {
  if (user) return null;

  if (authValidationState === "validating") {
    return (
      <p className="account-notice is-skeleton" role="status" aria-label="Loading account status">
        <span className="mobile-skeleton-block is-account-line" aria-hidden="true" />
        <span className="mobile-skeleton-block is-account-line-short" aria-hidden="true" />
      </p>
    );
  }

  return (
    <p className="account-notice">
      <button type="button" onClick={onLogin}>
        Log in
      </button>{" "}
      or{" "}
      <button type="button" onClick={onCreateAccount}>
        create an account
      </button>{" "}
      to save your simulated pulls across devices.
    </p>
  );
}

function PokeballLoadingOverlay({ message = "Loading..." }) {
  return (
    <div className="mobile-loading-overlay" role="status" aria-live="polite">
      <div className="mobile-loading-card">
        <img src={POKEBALL_LOADING_SRC} alt="" />
        <span>{message}</span>
      </div>
    </div>
  );
}


function hasSeenDisclaimer() {
  if (typeof window === "undefined") return true;

  return window.localStorage.getItem(MOBILE_DISCLAIMER_SEEN_KEY) === "true";
}

function markDisclaimerSeen() {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(MOBILE_DISCLAIMER_SEEN_KEY, "true");
}

function WelcomeDisclaimerModal({ isOpen, onDismiss }) {
  if (!isOpen) return null;

  function handleDismiss() {
    markDisclaimerSeen();
    onDismiss?.();
  }

  return (
    <div className="mobile-disclaimer-overlay" role="dialog" aria-modal="true" aria-labelledby="mobile-disclaimer-title">
      <section className="mobile-disclaimer-modal">
        <span className="eyebrow">Disclaimer</span>
        <h2 id="mobile-disclaimer-title">Welcome to PackDex</h2>
        <div className="mobile-disclaimer-copy">
          <p>PackDex is an unofficial collector companion for exploring Pokémon TCG history, cards, sets, and eras.</p>
          <p>Virtual pack openings are an optional way to experience cards from different eras and build a digital collection.</p>
          <p>Pack openings are simulated and do not award physical cards, money, prizes, or redeemable items.</p>
          <p>PackDex is not affiliated with Nintendo, Creatures, Game Freak, or The Pokemon Company.</p>
          <p>Card names, artwork, set names, and related trademarks belong to their respective owners.</p>
          <p>
            For support or bug reports, contact{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
          </p>
        </div>
        {!__PACKDEX_NATIVE_BUILD__ && (
          <a
            className="mobile-install-tutorial-link"
            href="https://youtube.com/shorts/Ri6i8fEIdrU"
            target="_blank"
            rel="noopener noreferrer"
          >
            Watch how to add PackDex to your Home Screen (Apple &amp; Android)
          </a>
        )}
        <button className="primary-action" type="button" onClick={handleDismiss}>
          Got it
        </button>
      </section>
    </div>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" />
      <path d="M19.4 13.5a7.5 7.5 0 0 0 0-3l2-1.5-2-3.5-2.4 1a7.8 7.8 0 0 0-2.6-1.5L14 2.4h-4l-.4 2.6A7.8 7.8 0 0 0 7 6.5l-2.4-1-2 3.5 2 1.5a7.5 7.5 0 0 0 0 3l-2 1.5 2 3.5 2.4-1a7.8 7.8 0 0 0 2.6 1.5l.4 2.6h4l.4-2.6a7.8 7.8 0 0 0 2.6-1.5l2.4 1 2-3.5-2-1.5Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.8 6.8 17.2 17.2M17.2 6.8 6.8 17.2" />
    </svg>
  );
}

function EyeIcon({ isVisible = false }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.8 12s3.2-5.5 9.2-5.5 9.2 5.5 9.2 5.5-3.2 5.5-9.2 5.5S2.8 12 2.8 12Z" />
      <path d="M12 9.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4Z" />
      {!isVisible && <path d="M4.5 4.5 19.5 19.5" />}
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 4h8v4.4a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5.5a2.5 2.5 0 0 0 2.8 4.9M16 6h2.5a2.5 2.5 0 0 1-2.8 4.9" />
      <path d="M12 12.5V17M8.5 20h7M10 17h4" />
    </svg>
  );
}

function AchievementIcon({ iconKey = "trophy" }) {
  const pathsByIcon = {
    pack: ["M5 8.5 12 4l7 4.5v7L12 20l-7-4.5v-7Z", "M5 8.5 12 13l7-4.5M12 13v7"],
    binder: ["M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2V4Z", "M9 4v16M12 8h3M12 12h3"],
    dollar: ["M12 3v18", "M16.5 7.5c-.8-1-2.2-1.7-4-1.7-2.1 0-3.5 1-3.5 2.6 0 3.8 7.5 1.8 7.5 6 0 1.7-1.5 2.8-4 2.8-2 0-3.5-.7-4.4-1.9"],
    sparkle: ["M12 3l1.6 5.2L19 10l-5.4 1.8L12 17l-1.6-5.2L5 10l5.4-1.8L12 3Z", "M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"],
    chase: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M12 11.2v1.6"],
    trophy: ["M8 4h8v4.4a4 4 0 0 1-8 0V4Z", "M8 6H5.5a2.5 2.5 0 0 0 2.8 4.9M16 6h2.5a2.5 2.5 0 0 1-2.8 4.9", "M12 12.5V17M8.5 20h7M10 17h4"],
  };
  const paths = pathsByIcon[iconKey] || pathsByIcon.trophy;

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {paths.map((path) => <path d={path} key={path} />)}
    </svg>
  );
}

function AchievementUnlockToast({ toast }) {
  if (!toast) return null;

  const iconKey = toast.iconKey || "trophy";

  return (
    <aside className={`achievement-unlock-toast achievement-icon-${iconKey}`} role="status" aria-live="polite">
      <span className="achievement-toast-sparkles" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="achievement-trophy-icon" aria-hidden="true"><AchievementIcon iconKey={iconKey} /></span>
      <span className="achievement-toast-copy">
        <em>Achievement Unlocked!</em>
        <strong>{toast.title}</strong>
      </span>
    </aside>
  );
}

function SignupVerificationModal({ isOpen, email, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="mobile-auth-overlay" role="dialog" aria-modal="true" aria-labelledby="signup-verification-title" onClick={onClose}>
      <section className="mobile-auth-modal signup-verification-modal" onClick={(event) => event.stopPropagation()}>
        <button className="mobile-auth-close" type="button" onClick={onClose} aria-label="Close verification notice">
          <CloseIcon />
        </button>
        <div className="mobile-auth-heading">
          <span className="eyebrow">Verify Email</span>
          <h2 id="signup-verification-title">Check your email</h2>
          <p>
            We sent a verification link{email ? ` to ${email}` : ""}. Open it to verify your email. When confirmation is complete, return to the PackDex app and sign in with the same credentials.
          </p>
        </div>
        <button className="primary-action compact-auth-submit" type="button" onClick={onClose}>
          Got it
        </button>
      </section>
    </div>
  );
}

function WelcomeRewardModal({ isOpen, rewardStatus, selectedSetId, isClaiming, error, onSelect, onClaim, onClose }) {
  const choices = useMemo(() => getWelcomeRewardChoices(), []);

  if (!isOpen || !rewardStatus?.isEligible || !rewardStatus?.isReady || rewardStatus?.isClaimed) return null;

  const selectedChoice = choices.find((choice) => choice.setId === selectedSetId) || choices[0];

  return (
    <div className="mobile-auth-overlay welcome-reward-mobile-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-reward-title" onClick={onClose}>
      <section className="mobile-auth-modal welcome-reward-mobile-modal" onClick={(event) => event.stopPropagation()}>
        <button className="mobile-auth-close" type="button" onClick={onClose} aria-label="Close welcome reward">
          <CloseIcon />
        </button>
        <div className="mobile-auth-heading">
          <span className="eyebrow">Welcome Pack</span>
          <h2 id="welcome-reward-title">Choose a welcome God Pack</h2>
          <p>Choose your set and open the original PackDex God Pack experience.</p>
        </div>
        <div className="welcome-reward-mobile-grid">
          {choices.map((choice) => (
            <button
              className={`welcome-reward-mobile-choice ${choice.setId === selectedChoice?.setId ? "is-selected" : ""}`}
              type="button"
              key={choice.setId}
              onClick={() => onSelect(choice.setId)}
              aria-pressed={choice.setId === selectedChoice?.setId}
            >
              <SetLogo set={choice.set} className="welcome-reward-mobile-logo" />
              <span>
                <strong>{choice.title}</strong>
                <small>{choice.description}</small>
              </span>
            </button>
          ))}
        </div>
        {error && <p className="auth-message is-error">{error}</p>}
        <button className="primary-action compact-auth-submit" type="button" disabled={isClaiming || !selectedChoice} onClick={() => onClaim(selectedChoice)}>
          {isClaiming ? "Opening..." : "Open Welcome Pack"}
        </button>
      </section>
    </div>
  );
}

function MobileAuthModal({
  isOpen,
  authMode,
  authEmail,
  authPassword,
  authConfirmPassword,
  turnstileToken,
  turnstileMessage,
  authMessage,
  isAuthSubmitting,
  onClose,
  onAuthMode,
  onAuthEmail,
  onAuthPassword,
  onAuthConfirmPassword,
  onTurnstileToken,
  onTurnstileMessage,
  onAuthSubmit,
}) {
  const isCreateMode = authMode === "signup";
  const isResetMode = authMode === "forgot";
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false);

  if (!isOpen) return null;

  const canSubmitAuth =
    isSupabaseConfigured && !isAuthSubmitting && (!isCreateMode || (Boolean(TURNSTILE_SITE_KEY) && Boolean(turnstileToken)));

  if (isResetMode) {
    const canSubmitReset = isSupabaseConfigured && !isAuthSubmitting && Boolean(TURNSTILE_SITE_KEY) && Boolean(turnstileToken);

    return (
      <div className="mobile-auth-overlay" role="dialog" aria-modal="true" aria-labelledby="mobile-auth-title" onClick={onClose}>
        <section className="mobile-auth-modal" onClick={(event) => event.stopPropagation()}>
          <button className="mobile-auth-close" type="button" onClick={onClose} aria-label="Close password reset form">
            <CloseIcon />
          </button>
          <div className="mobile-auth-heading">
            <span className="eyebrow">Account</span>
            <h2 id="mobile-auth-title">Reset your password</h2>
            <p>Enter your email to receive a reset link.</p>
            <span className="mobile-supabase-badge">Powered by Supabase Auth</span>
          </div>
          <form className="auth-form" onSubmit={onAuthSubmit}>
            <label>
              Email
              <input value={authEmail} type="email" autoComplete="email" required onChange={(event) => onAuthEmail(event.target.value)} />
            </label>
            <div className="mobile-turnstile-panel">
              {TURNSTILE_SITE_KEY ? (
                <>
                  <Turnstile
                    sitekey={TURNSTILE_SITE_KEY}
                    size="flexible"
                    theme="dark"
                    onVerify={(token) => {
                      onTurnstileToken(token);
                      onTurnstileMessage("");
                    }}
                    onExpire={() => {
                      onTurnstileToken("");
                      onTurnstileMessage("Verification expired. Please verify again.");
                    }}
                    onError={() => {
                      onTurnstileToken("");
                      onTurnstileMessage("Verification failed. Please try again.");
                    }}
                  />
                  {turnstileMessage && <p className="turnstile-status">{turnstileMessage}</p>}
                </>
              ) : (
                <p className="auth-message is-error">Password reset verification is unavailable.</p>
              )}
            </div>
            <button className="primary-action compact-auth-submit" type="submit" disabled={!canSubmitReset}>
              {isAuthSubmitting ? "Sending..." : "Send reset email"}
            </button>
            <button className="auth-switch-link" type="button" onClick={() => onAuthMode("login")}>
              Back to log in
            </button>
            {authMessage && <p className="auth-message">{authMessage}</p>}
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="mobile-auth-overlay" role="dialog" aria-modal="true" aria-labelledby="mobile-auth-title" onClick={onClose}>
      <section className="mobile-auth-modal" onClick={(event) => event.stopPropagation()}>
        <button className="mobile-auth-close" type="button" onClick={onClose} aria-label="Close account form">
          <CloseIcon />
        </button>
        <div className="mobile-auth-heading">
          <span className="eyebrow">Account</span>
          <h2 id="mobile-auth-title">{isCreateMode ? "Create your PackDex account" : "Welcome back"}</h2>
          <span className="mobile-supabase-badge">Powered by Supabase Auth</span>
        </div>
        <div className="auth-tabs">
          <button className={authMode === "login" ? "is-active" : ""} type="button" onClick={() => onAuthMode("login")}>
            Log In
          </button>
          <button className={authMode === "signup" ? "is-active" : ""} type="button" onClick={() => onAuthMode("signup")}>
            Create account
          </button>
        </div>
        <form className="auth-form" onSubmit={onAuthSubmit}>
          <label>
            Email
            <input value={authEmail} type="email" autoComplete="email" required onChange={(event) => onAuthEmail(event.target.value)} />
          </label>
          <label>
            Password
            <span className="auth-password-field">
              <input
                value={authPassword}
                type={isPasswordVisible ? "text" : "password"}
                autoComplete={isCreateMode ? "new-password" : "current-password"}
                minLength={8}
                required
                onChange={(event) => onAuthPassword(event.target.value)}
              />
              <button
                className="auth-password-toggle"
                type="button"
                aria-label={isPasswordVisible ? "Hide password" : "Show password"}
                aria-pressed={isPasswordVisible}
                onClick={() => setIsPasswordVisible((value) => !value)}
              >
                <EyeIcon isVisible={isPasswordVisible} />
              </button>
            </span>
          </label>
          {authMode === "login" && (
            <button className="auth-switch-link" type="button" onClick={() => onAuthMode("forgot")}>
              Forgot password?
            </button>
          )}
          {isCreateMode && (
            <>
              <label>
                Confirm password
                <span className="auth-password-field">
                  <input
                    value={authConfirmPassword}
                    type={isConfirmPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    onChange={(event) => onAuthConfirmPassword(event.target.value)}
                  />
                  <button
                    className="auth-password-toggle"
                    type="button"
                    aria-label={isConfirmPasswordVisible ? "Hide confirm password" : "Show confirm password"}
                    aria-pressed={isConfirmPasswordVisible}
                    onClick={() => setIsConfirmPasswordVisible((value) => !value)}
                  >
                    <EyeIcon isVisible={isConfirmPasswordVisible} />
                  </button>
                </span>
              </label>
              <div className="mobile-turnstile-panel">
                {TURNSTILE_SITE_KEY ? (
                  <>
                    <Turnstile
                      sitekey={TURNSTILE_SITE_KEY}
                      size="flexible"
                      theme="dark"
                      onVerify={(token) => {
                        onTurnstileToken(token);
                        onTurnstileMessage("");
                      }}
                      onExpire={() => {
                        onTurnstileToken("");
                        onTurnstileMessage("Verification expired. Please verify again.");
                      }}
                      onError={() => {
                        onTurnstileToken("");
                        onTurnstileMessage("Verification failed. Please try again.");
                      }}
                    />
                    {turnstileMessage && <p className="turnstile-status">{turnstileMessage}</p>}
                  </>
                ) : (
                  <p className="auth-message is-error">Add VITE_TURNSTILE_SITE_KEY to mobile-app/.env to enable account creation.</p>
                )}
              </div>
            </>
          )}
          <button className="primary-action compact-auth-submit mobile-auth-submit" type="submit" disabled={!canSubmitAuth}>
            {isAuthSubmitting ? "Loading..." : authMode === "login" ? "Log In" : "Create Account"}
          </button>
          {isCreateMode && (
            <p className="auth-legal-copy">
              By creating an account, you agree to the{" "}
              <a href={LEGAL_URLS.terms}>
                Terms of Service
              </a>{" "}
              and{" "}
              <a href={LEGAL_URLS.privacy}>
                Privacy Policy
              </a>
              .
            </p>
          )}
          <button className="auth-switch-link" type="button" onClick={() => onAuthMode(isCreateMode ? "login" : "signup")}>
            {isCreateMode ? "Already have an account? Log in" : "New to PackDex? Create an account"}
          </button>
          {authMessage && <p className="auth-message">{authMessage}</p>}
        </form>
      </section>
    </div>
  );
}

function TabIcon({ icon }) {
  if (icon === "collection") {
    return (
      <span className="mobile-icon mobile-icon-book" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }

  if (icon === "open") {
    return (
      <span className="mobile-icon mobile-icon-pack" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }

  if (icon === "explore") {
    return (
      <span className="mobile-icon mobile-icon-explore" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }

  if (icon === "value") {
    return (
      <span className="mobile-icon mobile-icon-chart" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }

  if (icon === "profile") {
    return (
      <span className="mobile-icon mobile-icon-profile" aria-hidden="true">
        <i />
        <i />
      </span>
    );
  }

  return null;
}

function MobileBrandHeader() {
  return (
    <header className="mobile-brand-header" aria-label="PackDex mobile app">
      <img src="/packdex-icon-192.png" alt="" />
      <span className="mobile-wordmark">
        <span>Pack</span>
        <span>Dex</span>
      </span>
    </header>
  );
}

function OpenSetSelector({ collection, onOpenPack }) {
  const [eraFilter, setEraFilter] = useState("All Eras");
  const orderedSets = useMemo(() => sortSetsByEra(activeSets), []);
  const eras = useMemo(() => ["All Eras", ...new Set(orderedSets.map((set) => set.era).filter(Boolean))], [orderedSets]);
  const visibleSets = eraFilter === "All Eras" ? orderedSets : orderedSets.filter((set) => set.era === eraFilter);
  const groupedSets = groupSetsByEra(visibleSets);

  return (
    <section className="open-set-selector">
      <div className="mobile-screen-title">
        <span>Open a Pack</span>
        <h1>Choose a set</h1>
      </div>

      <label className="mobile-filter-pill">
        <span>Era</span>
        <select value={eraFilter} onChange={(event) => setEraFilter(event.target.value)}>
          {eras.map((era) => (
            <option key={era}>{era}</option>
          ))}
        </select>
      </label>

      <div className="mobile-era-list">
        {Object.entries(groupedSets).sort(prioritizeAnniversary).map(([era, eraSets]) => (
          <section className="mobile-era-section" key={era}>
            <div className="mobile-era-heading">
              <h2>{getSetPickerGroupTitle(era)}</h2>
              <span>{eraSets.length === 1 ? "1 set" : `${eraSets.length} sets`}</span>
            </div>
            <div className="mobile-set-list">
              {eraSets.map((set) => {
                const progress = getSetCollectionProgress(collection, set);

                return (
                  <article className="mobile-set-row" key={set.id}>
                    <button className="mobile-set-main" type="button" onClick={() => onOpenPack(set)}>
                      <SetLogo set={set} className="mobile-set-row-logo" />
                      <div>
                        <strong>{set.name}</strong>
                        {set.isNew && <small className="mobile-set-new-badge">New</small>}
                        <span>
                          {progress.collected} / {progress.total} collected
                        </span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

const REVEAL_STYLE_OPTIONS = [
  { value: "automatic", label: "Automatic", description: "Cards reveal in the timed sequence." },
  { value: "tap", label: "Tap to Reveal", description: "Tap any concealed card in the grid." },
  { value: "swipe", label: "Swipe to Reveal", description: "Reveal and swipe through one card at a time." },
];

function RevealStyleOptions({ value, onChange, compact = false }) {
  return (
    <div className={`reveal-style-options ${compact ? "is-compact" : ""}`} role="radiogroup" aria-label="Reveal Style">
      {REVEAL_STYLE_OPTIONS.map((option) => (
        <button
          className={value === option.value ? "is-selected" : ""}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          key={option.value}
          onClick={(event) => {
            event.stopPropagation();
            onChange?.(option.value);
          }}
        >
          <span>{option.label}</span>
          {!compact && <small>{option.description}</small>}
        </button>
      ))}
    </div>
  );
}

function SwipeRevealDeck({
  pack,
  revealPlan,
  selectedSet,
  activeIndex,
  isAnimating,
  onDismiss,
}) {
  return (
    <SwipeRevealSurface
      cards={pack}
      RareReveal={SwipeRareReveal}
      isRareHit={(_, index) => revealPlan[index] === "focus" || revealPlan[index] === "quick"}
      activeIndex={activeIndex}
      isAnimating={isAnimating}
      onDismiss={onDismiss}
      className="swipe-reveal-mode"
      progressClassName="swipe-reveal-progress"
      instructionClassName="swipe-reveal-instruction"
      stageClassName="swipe-deck-stage"
      underCardClassName="swipe-under-card"
      primaryCardClassName="reveal-card swipe-primary-card"
      cardFaceClassName="swipe-card-face"
      getCardClassName={(card, index) => index === activeIndex ? [
        getRarityVisualClass(card, selectedSet),
        isFoilHit(card, selectedSet) && "is-hit",
      ].filter(Boolean).join(" ") : ""}
      renderCard={(card, index, { isCurrent, isFinal, swipePeek }) => (
        <CardImage
          key={index}
          card={card}
          set={selectedSet}
          preferHd
          swipePeek={swipePeek}
          withEffects={isCurrent && isFoilHit(card, selectedSet)}
          celebrateReveal={false}
          isFinal={isFinal}
          loading="eager"
          fetchPriority="high"
        />
      )}
    />
  );
}

function PackScreen({
  user,
  authValidationState,
  pack,
  packInstanceId,
  selectedSet,
  stage,
  revealedCount,
  revealedCardIndexes,
  revealPlan,
  revealGridRef,
  spotlight,
  finale,
  packImagesReady,
  revealStyle,
  activeRevealStyle,
  revealAnimationRunning,
  swipeDismissedCount,
  isPackSaving,
  isOpenAnotherLocked,
  packSaveMessage,
  onStartReveal,
  onRevealCard,
  onDismissSwipeCard,
  onRevealStyleChange,
  onBack,
  onOpenAnother,
  onViewCollection,
  onLogin,
  onCreateAccount,
  onInspectCard,
  newPullKeys,
  priceMap,
  allowPackReadyWebAd = false,
  suppressBrowserAds = false,
  tutorialMode = false,
  onTutorialContinue,
}) {
  const stageRef = useRef(null);
  // Start when the player opens the pack, alongside the existing preview
  // pipeline. Neither the animation nor saving waits on the HD requests.
  useEffect(() => {
    if (stage !== "revealing" || !pack?.length) return;
    if (!tutorialMode && activeRevealStyle === "swipe") return warmHdPack(pack, selectedSet);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    return warmHdPack(pack.filter((_, i) => revealPlan[i] !== "normal"), selectedSet);
  }, [stage, pack, selectedSet, activeRevealStyle, tutorialMode, revealPlan]);

  useEffect(() => {
    if (stage !== "ready" || !selectedSet || !pack?.length) return undefined;
    preloadPackSound();
    const frame = window.requestAnimationFrame(() => {
      const openButton = document.querySelector(".pack-stage .primary-action");
      if (!openButton || openButton.disabled) return;
      const readyAt = performance.now();
      const startedAt = Number(window.__packdexPerformance?.mobileSetTapStart);
      window.__packdexPerformance = {
        ...(window.__packdexPerformance || {}),
        mobilePackReadyInteractive: readyAt,
        mobileSetTapToPackReadyMs: Number.isFinite(startedAt) ? readyAt - startedAt : null,
      };
      document.documentElement.dataset.packdexMobilePackReadyInteractive = String(readyAt);
      if (Number.isFinite(startedAt)) {
        document.documentElement.dataset.packdexMobileSetTapToPackReadyMs = String(readyAt - startedAt);
      }
      performance.mark?.("packdex-mobile-pack-ready-interactive");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pack?.length, selectedSet?.id, stage]);

  if (!selectedSet || (!pack?.length && stage !== "ready" && stage !== "preloading")) return null;

  const isRevealing = stage === "revealing";
  const isSummary = stage === "summary";
  const isReady = stage === "ready";
  const isPreloading = stage === "preloading";
  const visibleCount = isSummary ? pack.length : revealedCount;
  const currentRevealStyle = tutorialMode ? "automatic" : activeRevealStyle;
  const isSwipeReveal = isRevealing && currentRevealStyle === "swipe";
  const isTapReveal = isRevealing && currentRevealStyle === "tap";
  const pullValueCoverage = isSummary
    ? getCollectionValueCoverage(
        pack.map((card) => ({ card, set: selectedSet, count: 1 })),
        priceMap
      )
    : null;
  const featuredPull = isSummary ? selectFeaturedPull(pack, selectedSet) : null;
  return (
    <section ref={stageRef} className={`pack-stage is-${stage} reveal-mode-${currentRevealStyle} ${tutorialMode ? "is-onboarding-tutorial" : ""}`}>
      {isReady ? (
        <>
          <div className="pack-ready-artwork">
            {__PACKDEX_NATIVE_BUILD__ && <span className="eyebrow">Pack Ready</span>}
            <SetLogo set={selectedSet} className="pack-logo" loading="eager" fetchPriority="high" />
            <div className="card-stack is-floating" aria-hidden="true">
              <div><CardBackImage /></div>
              <div><CardBackImage /></div>
              <div><CardBackImage /></div>
            </div>
          </div>
          <div className="pack-ready-actions">
            <AccountNotice user={user} authValidationState={authValidationState} onLogin={onLogin} onCreateAccount={onCreateAccount} />
            {!tutorialMode && (
              <select
                className="pack-ready-reveal-select"
                aria-label="Reveal Style"
                title="Reveal Style"
                value={revealStyle}
                onChange={(event) => onRevealStyleChange?.(event.target.value)}
              >
                <option value="automatic">Automatic</option>
                <option value="tap">Tap</option>
                <option value="swipe">Swipe</option>
              </select>
            )}
            <div className="pack-actions">
              <button className="secondary-action" type="button" onClick={onBack}>
                Back to Sets
              </button>
              <button className="secondary-action" type="button" onClick={() => onViewCollection?.(selectedSet)}>
                View Collection
              </button>
              <button
                className="primary-action"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onStartReveal?.();
                }}
                disabled={isPreloading}
              >
                Click to Open
              </button>
            </div>
          </div>
          {allowPackReadyWebAd && (
            <div className="pack-ready-mobile-ad-space">
              <AdSlot
                placement={AD_PLACEMENTS.MOBILE_INLINE}
                pathname={getCanonicalSetPath(selectedSet) || "/sets"}
                isNative={suppressBrowserAds}
                className="pack-ready-mobile-ad-slot"
                developmentLabel="Mobile ad placement"
                context={{
                  canonicalPath: getCanonicalSetPath(selectedSet),
                  contentReady: true,
                  screen: "mobile-pack-ready",
                  isMobile: true,
                }}
              />
            </div>
          )}
        </>
      ) : isSummary ? (
        <>
          <SetLogo set={selectedSet} className="pack-logo pack-logo-compact" />
          {pullValueCoverage?.isComplete && pullValueCoverage.totalCards > 0 && (
            <section className="value-note compact-value-note">
              <span>Estimated Pull Value</span>
              <strong>{formatUsd(pullValueCoverage.totalValue)}</strong>
            </section>
          )}
          {featuredPull?.card && <p className="pack-featured-pull"><span>Featured Pull</span><strong>{getDisplayCardName(featuredPull.card)} · {getDisplayRarity(featuredPull.card)}</strong></p>}
          <div className={`pack-actions ${tutorialMode ? "is-tutorial-hidden" : ""}`}>
            <button className="secondary-action" type="button" onClick={onBack}>
              Back to Sets
            </button>
            <button className="secondary-action" type="button" onClick={() => onViewCollection?.(selectedSet)}>
              View Collection
            </button>
            <button className="primary-action" type="button" onClick={onOpenAnother} disabled={isPackSaving || isOpenAnotherLocked}>
              {isPackSaving ? "Saving..." : isOpenAnotherLocked ? "Opening..." : "Open Another"}
            </button>
            <SharePullButton
              cards={pack}
              setId={selectedSet.id}
              packNumber={packInstanceId}
            />
          </div>
          {packSaveMessage && <p className="pack-save-message" role="status">{packSaveMessage}</p>}
        </>
      ) : (
        <SetLogo set={selectedSet} className="pack-logo pack-logo-compact" />
      )}

      {isTapReveal && (
        <p className="reveal-helper-copy tap-reveal-instruction" aria-hidden={!packImagesReady || revealedCardIndexes.size > 0}>
          Tap each card to reveal
        </p>
      )}

      {isSwipeReveal && packImagesReady && (
        <SwipeRevealDeck
          pack={pack}
          revealPlan={revealPlan}
          selectedSet={selectedSet}
          activeIndex={swipeDismissedCount}
          isAnimating={revealAnimationRunning}
          onDismiss={onDismissSwipeCard}
        />
      )}

      {(isSummary || (isRevealing && !isSwipeReveal)) && (
        <div
          ref={revealGridRef}
          className={`reveal-grid ${isSummary ? "is-summary-grid" : "is-reveal-grid"} count-${pack.length}`}
          aria-live="polite"
        >
          {pack.map((card, index) => {
            const isVisible = isSummary
              ? true
              : isTapReveal
                ? revealedCardIndexes?.has(index)
                : index < visibleCount;
            const isFinal = index === pack.length - 1;
            const isFeatured = isSummary && index === featuredPull?.index;
            const isHit = isFoilHit(card, selectedSet);
            const isNewPull = isSummary && newPullKeys?.has(getCardKey(card, selectedSet.id));

            return (
              <button
                className={`reveal-card ${isVisible ? getRarityVisualClass(card, selectedSet) : ""} ${isVisible ? "is-revealed" : ""} ${isFinal ? "is-final" : ""} ${isFeatured ? "is-featured" : ""} ${
                  isVisible && isHit ? "is-hit" : ""
                } ${
                  isRevealing && isVisible && isHit && !isFullGodPack(pack) ? "is-reveal-celebration" : ""
                }`}
                type="button"
                key={`${packInstanceId}-${card.id || card.name}-${index}`}
                style={{
                  visibility: isRevealing && spotlight?.index === index ? "hidden" : undefined,
                  "--deal-index": index,
                  "--deal-delay": `${index * CARD_DEAL_STAGGER_MS}ms`,
                  "--reveal-delay": `${getMobileRevealDelay(index, pack.length)}ms`,
                }}
                aria-label={!isVisible && isTapReveal ? `Reveal card ${index + 1} of ${pack.length}` : undefined}
                disabled={tutorialMode ? !isVisible : (isTapReveal ? !packImagesReady || isVisible || revealAnimationRunning : isRevealing || !isVisible)}
                onClick={(event) => {
                  event.stopPropagation();

                  if (isRevealing) {
                    if (isTapReveal) {
                      if (!isVisible) onRevealCard?.(index, event.timeStamp);
                    }
                    return;
                  }

                  if (isVisible) onInspectCard?.(card, selectedSet);
                }}
              >
                <span className="reveal-card-inner">
                  <span className="reveal-card-back">
                    <CardBackImage />
                  </span>
                  <span className="reveal-card-face" aria-hidden={!isVisible}>
                    {isNewPull && <span className="new-pull-badge">NEW</span>}
                    <CardImage
                      card={card}
                      set={selectedSet}
                      withEffects={isVisible && isFoilHit(card, selectedSet)}
                      celebrateReveal={isRevealing && isVisible && isHit && !isFullGodPack(pack)}
                      isFinal={isFinal}
                      loading="eager"
                      fetchPriority="high"
                    />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {isRevealing && finale && (
        <GodPackWave
          stage={stageRef.current}
          grid={revealGridRef.current}
          pack={pack}
          set={selectedSet}
          onComplete={finale.finish}
        />
      )}

      {isRevealing && spotlight && (
        <GoldenReveal
          key={spotlight.index}
          card={pack[spotlight.index]}
          set={selectedSet}
          source={spotlight.source}
          faceSrc={getPackCardImageUrl(pack[spotlight.index], selectedSet)}
          backSrc={getCardBackUrl()}
          speed={spotlight.speed}
          onComplete={spotlight.finish}
        />
      )}

      {isSummary && tutorialMode && (
        <button className="primary-action" type="button" onClick={onTutorialContinue}>See Your Collection</button>
      )}
      {isSummary && !tutorialMode && <AccountNotice user={user} onLogin={onLogin} onCreateAccount={onCreateAccount} />}
    </section>
  );
}

function getMobileRevealDelay(index, totalCards) {
  const baseDelay = index * CARD_FLIP_STAGGER_MS;

  return index === totalCards - 1 ? baseDelay + LAST_CARD_EXTRA_DELAY_MS : baseDelay;
}

function CollectionCards({
  collection,
  selectedSetId,
  eraFilter,
  setSearch,
  onSelectSet,
  onEraFilter,
  onSetSearch,
  onOpenPacks,
  onViewBinder,
  onInspectCard,
  onReturnFromSet,
  returnLabel,
  priceMap,
  priceStatus = "idle",
}) {
  const orderedSets = useMemo(() => sortSetsByEra(activeSets), []);
  const selectedSet = sets.find((set) => set.id === selectedSetId) || null;
  const [isPickingSet, setIsPickingSet] = useState(!selectedSet);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogResults, setCatalogResults] = useState([]);
  const [catalogSearchStatus, setCatalogSearchStatus] = useState("idle");
  const eras = useMemo(() => ["All Eras", ...new Set(orderedSets.map((set) => set.era).filter(Boolean))], [orderedSets]);
  const visibleSets = orderedSets.filter((set) => {
    const matchesEra = eraFilter === "All Eras" || set.era === eraFilter;
    return matchesEra;
  });
  const progress = selectedSet ? getSetCollectionProgress(collection, selectedSet) : { collected: 0, total: 0, percent: 0 };
  const setCards = selectedSet ? getCollectionVisibleCards(selectedSet, collection).sort((a, b) => getSetNumber(a) - getSetNumber(b)) : [];
  const setValueLoading = Boolean(selectedSet && priceStatus === "loading");
  const setValueCoverage = selectedSet ? getCollectionValueCoverage(setCards.map((card) => ({ card, set: selectedSet })), priceMap) : null;

  useEffect(() => {
    if (!selectedSet) setIsPickingSet(true);
  }, [selectedSet]);

  useEffect(() => {
    const query = catalogQuery.trim();
    if (!query) {
      setCatalogResults([]);
      setCatalogSearchStatus("idle");
      return undefined;
    }
    let current = true;
    setCatalogSearchStatus("loading");
    const timer = window.setTimeout(() => {
      import("./explore/exploreData.js")
        .then(({ searchCollectionCatalog }) => {
          if (!current) return;
          setCatalogResults(searchCollectionCatalog(query));
          setCatalogSearchStatus("ready");
        })
        .catch(() => {
          if (!current) return;
          setCatalogResults([]);
          setCatalogSearchStatus("error");
        });
    }, 120);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [catalogQuery]);

  if (isPickingSet) {
    return (
      <section className="set-progress-mobile">
        <section className="collection-toolbar set-picker-panel set-picker-page">
          <div className="section-heading">
            <h2>{selectedSet ? "Change Set" : "All Sets"}</h2>
            {selectedSet && (
              <button className="text-action compact-text-action" type="button" onClick={() => setIsPickingSet(false)}>
                Back
              </button>
            )}
          </div>
          <section className="collection-catalog-search" aria-labelledby="collection-catalog-search-title">
            <div>
              <h3 id="collection-catalog-search-title" className="sr-only">Search the card catalog</h3>
            </div>
            <label className="mobile-search collection-card-search">
              <span className="sr-only">Search cards</span>
              <input
                value={catalogQuery}
                type="search"
                placeholder="Search cards, sets, or collector numbers"
                inputMode="search"
                onChange={(event) => setCatalogQuery(event.target.value)}
                aria-describedby="collection-search-status"
              />
            </label>
            <div id="collection-search-status" className="collection-search-status" role="status" aria-live="polite">
              {catalogSearchStatus === "loading" && "Searching the catalog…"}
              {catalogSearchStatus === "error" && "Catalog search is temporarily unavailable."}
              {catalogSearchStatus === "ready" && `${catalogResults.length}${catalogResults.length === 80 ? "+" : ""} result${catalogResults.length === 1 ? "" : "s"}`}
            </div>
            {catalogSearchStatus === "ready" && catalogResults.length === 0 && (
              <div className="collection-search-empty"><strong>No matching cards</strong><span>Try a shorter name or remove punctuation.</span></div>
            )}
            {catalogResults.length > 0 && (
              <div className="collection-catalog-results">
                {catalogResults.map((entry) => {
                  const owned = getCardCount(collection, entry.card, entry.set.id);
                  return (
                    <button
                      className={`collection-catalog-result ${owned ? "is-owned" : "is-missing"}`}
                      type="button"
                      key={`${entry.set.id}:${entry.card.id}`}
                      onClick={() => onInspectCard?.(entry.card, entry.set)}
                      aria-label={`${entry.card.name}, ${entry.set.name}, ${owned ? `owned quantity ${owned}` : "missing"}`}
                    >
                      <CardImage card={entry.card} set={entry.set} ownedShimmer={owned > 0} />
                      <span>
                        <strong>{getDisplayCardName(entry.card, entry.set)}</strong>
                        <small>{entry.set.name} · #{entry.card.number || getSetNumber(entry.card)}</small>
                        <em>{entry.category} · {entry.card.rarity || "Rarity unavailable"} · {owned ? `Owned ×${owned}` : "Missing"}</em>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <label className="mobile-filter-pill set-picker-era">
            <span>Era</span>
            <select value={eraFilter} onChange={(event) => onEraFilter(event.target.value)}>
              {eras.map((era) => (
                <option key={era}>{era}</option>
              ))}
            </select>
          </label>
          <div className="section-heading collection-latest-heading"><h2>Latest Sets</h2></div>
          <div className="set-picker-list set-picker-list-full">
            {visibleSets.map((set) => {
              const setProgress = getSetCollectionProgress(collection, set);

              return (
                <button
                  className={`set-picker-row ${selectedSet?.id === set.id ? "is-active" : ""}`}
                  type="button"
                  key={set.id}
                  onClick={() => {
                    onSelectSet(set);
                    setIsPickingSet(false);
                  }}
                >
                  <SetLogo set={set} className="set-picker-logo" />
                  <span>
                    <strong>{set.name}</strong>
                    {set.isNew && <small className="mobile-set-new-badge">New</small>}
                    <em>
                      {setProgress.collected} / {setProgress.total} collected
                    </em>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </section>
    );
  }

  return (
    <section className="set-progress-mobile">
      {selectedSet && (
        <section className="set-detail-mobile">
          <div className="set-detail-topline">
            <span className="eyebrow">Set Progress</span>
            <button className="text-action compact-text-action" type="button" onClick={() => setIsPickingSet(true)}>
              Change Set
            </button>
          </div>
          <SetLogo set={selectedSet} className="set-detail-logo" />
          <h2>{selectedSet.name}</h2>
          <div className="set-progress-card">
            <div>
              <strong>
                {progress.collected} / {progress.total}
              </strong>
              <span>{progress.percent}% complete</span>
            </div>
            <div className="set-progress-bar" aria-hidden="true">
              <span style={{ width: `${progress.percent}%` }} />
            </div>
            {setValueLoading ? <p className="value-inline"><span>Set Value</span><strong>Loading...</strong></p> : setValueCoverage?.pricedCards > 0 && (
              <p className="value-inline">
                <span>{setValueCoverage.isComplete ? "Estimated Set Value" : "Known Set Value"}</span>
                <strong>{formatUsd(setValueCoverage.totalValue)}</strong>
                {!setValueCoverage.isComplete && <small>Based on {setValueCoverage.pricedCards} of {setValueCoverage.totalCards} priced cards.</small>}
              </p>
            )}
          </div>
          <div className="set-detail-actions">
            <button className={returnLabel === "Back to Open Packs" ? "primary-action" : "secondary-action"} type="button" onClick={() => (onReturnFromSet ? onReturnFromSet(selectedSet) : onSelectSet(null))}>
              {returnLabel || "Back to Collection"}
            </button>
            {returnLabel !== "Back to Open Packs" && !isRetiredSet(selectedSet) && (
              <button className="primary-action" type="button" onClick={() => onOpenPacks(selectedSet)}>
                Open Packs
              </button>
            )}
            <button className="secondary-action" type="button" onClick={() => onViewBinder(selectedSet)}>
              View Binder
            </button>
          </div>
          <section className="set-card-grid-mobile">
            {setCards.map((card) => {
              const count = getCardCount(collection, card, selectedSet.id);
              const isCollected = count > 0;

              return (
                <button
                  className={`set-card-slot ${isCollected ? "is-collected" : "is-missing"}`}
                  type="button"
                  key={`${selectedSet.id}-${card.id}`}
                  onClick={() => onInspectCard?.(card, selectedSet)}
                >
                  <CardImage card={card} set={selectedSet} ownedShimmer={isCollected} />
                  {!isCollected && <span className="missing-badge">Missing</span>}
                  <strong>{getDisplayCardName(card, selectedSet)}</strong>
                  <em>#{card.number || getSetNumber(card)} - {getDisplayRarity(card, selectedSet)}</em>
                </button>
              );
            })}
          </section>
        </section>
      )}
    </section>
  );
}

function CollectionScreen({
  collection,
  binders,
  selectedSetId,
  collectionEraFilter,
  collectionSetSearch,
  onSelectSet,
  onCollectionEraFilter,
  onCollectionSetSearch,
  onOpenPacks,
  onImportMasterSet,
  onCreateBinder,
  onAddBinderCards,
  onReplaceBinderCards,
  onDeleteBinder,
  onInspectCard,
  onReturnFromSet,
  returnLabel,
  priceMap,
  priceStatus,
  valueScreenProps,
  tradeProps,
  startOnTrade,
}) {
  const [collectionTab, setCollectionTab] = useState(startOnTrade && tradingEnabled ? "trade" : "cards");
  const isSetDetailOpen = Boolean(selectedSetId);

  function showSetList() {
    onSelectSet(null);
    setCollectionTab("cards");
  }

  return (
    <section className="collection-screen-mobile">
      <div className="mobile-screen-title">
        <span>Collection</span>
        <h1>{collectionTab === "cards" ? "Set Collection" : collectionTab === "binders" ? "My Binders" : collectionTab === "trade" ? "Trade" : "Collection Value"}</h1>
        {tradingEnabled && collectionTab === "trade" && <TradeHelp/>}
      </div>

      <div className={tradingEnabled ? "collection-subtabs-mobile with-trade" : "collection-subtabs-mobile"}>
        <button
          className={[
            collectionTab === "cards" && !isSetDetailOpen ? "is-active" : "",
            collectionTab === "cards" && isSetDetailOpen ? "is-back-action" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          type="button"
          onClick={() => {
            if (isSetDetailOpen) showSetList();
            else setCollectionTab("cards");
          }}
        >
          {isSetDetailOpen ? "All Sets" : "Set Collection"}
        </button>
        <button className={collectionTab === "binders" ? "is-active" : ""} type="button" onClick={() => { onSelectSet(null); setCollectionTab("binders"); }}>
          Binders
        </button>
        <button className={collectionTab === "value" ? "is-active" : ""} type="button" onClick={() => { onSelectSet(null); setCollectionTab("value"); }}>
          Value
        </button>
        {tradingEnabled && <button className={collectionTab === "trade" ? "is-active" : ""} type="button"
          onClick={() => { onSelectSet(null); setCollectionTab("trade"); }}>
          Trade{tradeProps.trades.incoming > 0 && <span className="tr-dot">{tradeProps.trades.incoming}</span>}
        </button>}
      </div>

      {collectionTab === "cards" ? (
        <CollectionCards
          collection={collection}
          selectedSetId={selectedSetId}
          eraFilter={collectionEraFilter}
          setSearch={collectionSetSearch}
          onSelectSet={onSelectSet}
          onEraFilter={onCollectionEraFilter}
          onSetSearch={onCollectionSetSearch}
          onOpenPacks={onOpenPacks}
          onViewBinder={(set) => {
            onImportMasterSet(set);
            setCollectionTab("binders");
          }}
          onInspectCard={onInspectCard}
          onReturnFromSet={onReturnFromSet}
          returnLabel={returnLabel}
          priceMap={priceMap}
          priceStatus={priceStatus}
        />
      ) : collectionTab === "binders" ? (
        <BinderSystem
          collection={collection}
          binders={binders}
          onImportMasterSet={onImportMasterSet}
          onCreateBinder={onCreateBinder}
          onInspectCard={onInspectCard}
          onAddCards={onAddBinderCards}
          onReplaceCards={onReplaceBinderCards}
          onDeleteBinder={onDeleteBinder}
        />
      ) : (
        tradingEnabled && collectionTab === "trade" ? <TradeScreen {...tradeProps} key={tradeProps.user?.id || "guest"}
          onView={({ set, card }) => { setCollectionTab("cards"); onSelectSet(set); onInspectCard(card, set); }} /> :
        <ValueScreen {...valueScreenProps} />
      )}
    </section>
  );
}

function isOnboardingCardPreview(item) {
  return ["onboarding-summary", "onboarding-collection"].includes(item?.context?.origin || item?.origin || "");
}

export function DelayedExploreFallback() {
  return <PackDexStartupAnimation delayed />;
}

function CardInspectModal({ item, collection, user, trades, wishlistKeys, wishlistPendingKeys, wishlistMessage, onToggleWishlist, onLogin, onClose, priceMap, onLoadSpecies, onViewPokemon, onViewSet, onViewEra }) {
  const [linkedSpecies, setLinkedSpecies] = useState([]);
  const inspectTiltFrameRef = useRef(null);
  const activeInspectPointerRef = useRef(null);
  const pendingInspectTiltRef = useRef(null);
  const inspectTiltRafRef = useRef(null);
  const inspectRectRef = useRef(null);
  const inspectReducedMotionRef = useRef(false);
  const minimalPreview = isOnboardingCardPreview(item);

  function requestClose() {
    onClose();
    if (minimalPreview && window.history.state?.packdexCardPreview) {
      window.history.replaceState(
        {
          ...(window.history.state || {}),
          packdexCardPreview: false,
        },
        "",
        window.location.href,
      );
    }
  }

  useEffect(() => {
    let current = true;
    if (!item?.card || !item?.set || !onLoadSpecies || minimalPreview) {
      setLinkedSpecies([]);
      return undefined;
    }
    onLoadSpecies(item.card, item.set).then((species) => { if (current) setLinkedSpecies(species || []); }).catch(() => { if (current) setLinkedSpecies([]); });
    return () => { current = false; };
  }, [item?.card, item?.set, minimalPreview, onLoadSpecies]);

  useEffect(() => {
    if (!item?.card || !item?.set) return undefined;
    if (minimalPreview && !window.history.state?.packdexCardPreview) {
      window.history.pushState(
        {
          ...(window.history.state || {}),
          packdexCardPreview: true,
        },
        "",
        window.location.href,
      );
    }
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") requestClose();
    };
    const closeOnBack = () => onClose();
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.classList.add("card-inspect-open");
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("popstate", closeOnBack);
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
      document.body.classList.remove("card-inspect-open");
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("popstate", closeOnBack);
    };
  }, [item?.card, item?.set, minimalPreview, onClose]);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const updatePreference = () => {
      inspectReducedMotionRef.current = Boolean(media?.matches);
    };
    updatePreference();
    media?.addEventListener?.("change", updatePreference);

    return () => {
      media?.removeEventListener?.("change", updatePreference);
      if (inspectTiltRafRef.current) window.cancelAnimationFrame(inspectTiltRafRef.current);
      inspectTiltRafRef.current = null;
      pendingInspectTiltRef.current = null;
      activeInspectPointerRef.current = null;
      inspectRectRef.current = null;
    };
  }, [item?.card?.id, item?.set?.id]);

  if (!item?.card || !item?.set) return null;

  const { card, set } = item;
  const marketPrice = getCardDisplayPrice(card, priceMap, set.id);
  const hasMarketPrice = Number(marketPrice?.marketPriceUsd) > 0;
  const tcgplayerCardUrl = getTcgplayerCardUrl({
    exactUrl: marketPrice?.tcgplayerUrl,
    cardName: getDisplayCardName(card, set),
    setName: set.name,
    cardNumber: card.number,
  });
  const ownedCount = getCardCount(collection, card, set.id);
  const wishlistKey = getWishlistKey(set.id, card.id);
  const isWishlisted = wishlistKeys.has(wishlistKey);
  const isWishlistPending = wishlistPendingKeys.has(wishlistKey);
  const inspectOrigin = item.context?.origin || item.origin || "direct";
  const actionVisibility = getCardDetailActionVisibility(inspectOrigin, {
    hasPokemon: linkedSpecies.length > 0,
    hasSet: Boolean(set.id),
    hasEra: Boolean(set.era),
  });
  const contextualActions = [
    ...(actionVisibility.pokemon ? linkedSpecies.map((species) => <button key={`pokemon:${species.id}`} className="secondary-action" type="button" onClick={() => onViewPokemon?.(species.id)}>View {linkedSpecies.length > 1 ? species.displayName : "Pokémon"}</button>) : []),
    actionVisibility.set ? <button key="set" className="secondary-action" type="button" onClick={() => onViewSet?.(set.id)}>View Set</button> : null,
    actionVisibility.era ? <button key="era" className="secondary-action" type="button" onClick={() => onViewEra?.(set.era)}>View Era</button> : null,
  ].filter(Boolean);

  function getInspectTilt(event, target) {
    const rect = inspectRectRef.current || target.getBoundingClientRect();
    const nx = Math.max(-1.25, Math.min(1.25, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const ny = Math.max(-1.25, Math.min(1.25, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    const tilt = Math.min(1, Math.hypot(nx, ny));

    return {
      transform: `translate3d(${(nx * 3).toFixed(2)}px, ${(ny * 3).toFixed(2)}px, 0) rotateX(${(ny * -8).toFixed(
        2
      )}deg) rotateY(${(nx * 10).toFixed(2)}deg) scale(1.025)`,
      "--foil-angle": `${(115 + nx * 24 - ny * 12).toFixed(2)}deg`,
      "--foil-shift-x": `${(50 + nx * 18).toFixed(2)}%`,
      "--foil-shift-y": `${(50 + ny * 12).toFixed(2)}%`,
      "--shine-opacity": (0.18 + tilt * 0.18).toFixed(3),
      "--inspection-glow-angle": `${(115 + nx * 90 - ny * 45).toFixed(2)}deg`,
      "--inspection-glow-proximity": tilt.toFixed(3),
      "--inspection-glow-opacity": (0.48 + tilt * 0.42).toFixed(3),
    };
  }

  function scheduleInspectTilt(nextStyle) {
    pendingInspectTiltRef.current = nextStyle;

    if (inspectTiltRafRef.current) return;

    inspectTiltRafRef.current = window.requestAnimationFrame(() => {
      inspectTiltRafRef.current = null;
      const target = inspectTiltFrameRef.current;
      const style = pendingInspectTiltRef.current;
      if (!target || !style) return;
      target.style.transform = style.transform;
      Object.entries(style).forEach(([key, value]) => {
        if (key !== "transform") target.style.setProperty(key, value);
      });
    });
  }

  function startTilt(event) {
    if (inspectReducedMotionRef.current || event.isPrimary === false) return;
    if (activeInspectPointerRef.current !== null && activeInspectPointerRef.current !== event.pointerId) return;
    activeInspectPointerRef.current = event.pointerId;
    inspectRectRef.current = event.currentTarget.getBoundingClientRect();
    event.currentTarget.classList.add("is-tilting");
    if (event.pointerType === "touch" || event.pointerType === "pen") event.preventDefault();
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Some iOS WebViews reject capture during gesture promotion.
    }
    scheduleInspectTilt(getInspectTilt(event, event.currentTarget));
  }

  function updateTilt(event) {
    if (inspectReducedMotionRef.current || event.isPrimary === false) return;
    const isTouchPointer = event.pointerType === "touch" || event.pointerType === "pen";
    const isMousePointer = event.pointerType === "mouse";
    const hasActivePointer = activeInspectPointerRef.current === event.pointerId;

    if (isTouchPointer && !hasActivePointer) return;
    if (!isTouchPointer && !isMousePointer && !hasActivePointer) return;
    if (isTouchPointer && hasActivePointer) event.preventDefault();

    scheduleInspectTilt(getInspectTilt(event, event.currentTarget));
  }

  function resetTilt(event, { captureAlreadyLost = false } = {}) {
    if (
      event?.pointerId != null &&
      activeInspectPointerRef.current !== null &&
      activeInspectPointerRef.current !== event.pointerId
    ) {
      return;
    }
    if (inspectTiltRafRef.current) {
      window.cancelAnimationFrame(inspectTiltRafRef.current);
      inspectTiltRafRef.current = null;
    }

    const target = inspectTiltFrameRef.current;
    if (!captureAlreadyLost && event?.pointerId != null && activeInspectPointerRef.current === event.pointerId) {
      try {
        if (target?.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId);
      } catch {
        // Safari can release capture before dispatching pointercancel.
      }
    }

    activeInspectPointerRef.current = null;
    pendingInspectTiltRef.current = null;
    inspectRectRef.current = null;
    target?.classList.remove("is-tilting");
    target?.style.removeProperty("transform");
    [
      "--foil-angle",
      "--foil-shift-x",
      "--foil-shift-y",
      "--shine-opacity",
      "--inspection-glow-angle",
      "--inspection-glow-proximity",
      "--inspection-glow-opacity",
    ].forEach((property) => target?.style.removeProperty(property));
  }

  function leaveTilt(event) {
    if (event.pointerType === "mouse" || activeInspectPointerRef.current === null) resetTilt(event);
  }

  function handleLostInspectPointerCapture(event) {
    resetTilt(event, { captureAlreadyLost: true });
  }

  return (
    <div className="inspect-backdrop" role="presentation" onClick={requestClose}>
      <section className={`inspect-modal ${minimalPreview ? "is-minimal-preview" : ""}`} role="dialog" aria-modal="true" aria-label={getDisplayCardName(card, set)} onClick={(event) => event.stopPropagation()}>
        <button className="inspect-close" type="button" onClick={requestClose} aria-label="Close card details">
          <CloseIcon />
        </button>
        <div
          ref={inspectTiltFrameRef}
          className="inspect-tilt-frame"
          onPointerDown={startTilt}
          onPointerMove={updateTilt}
          onPointerEnter={updateTilt}
          onPointerUp={resetTilt}
          onPointerCancel={resetTilt}
          onPointerLeave={leaveTilt}
          onLostPointerCapture={handleLostInspectPointerCapture}
        >
          <InspectionBorderGlow strength={minimalPreview ? "none" : getInspectionGlowStrength(card, set)}>
            <CardImage card={card} set={set} preferHd className="inspect-card-image" withEffects={!minimalPreview && isFoilHit(card, set)} isFinal />
          </InspectionBorderGlow>
        </div>
        <div className="inspect-card-copy">
          <h2>{getDisplayCardName(card, set)}</h2>
          {!minimalPreview && <span>{set.name}</span>}
          {!minimalPreview && <p>{getDisplayRarity(card, set)}</p>}
          {!minimalPreview && <p>{ownedCount > 0 ? `Owned in PackDex x${ownedCount}` : "Not owned in your PackDex collection"}</p>}
          {tradingEnabled && !minimalPreview && user && ownedCount > 0 && !card.legacyQuarantine && trades?.unlocked && (
          <>
            <button type="button" className="secondary-action inspect-wishlist-action" disabled={trades.busy}
              onClick={() => trades.toggle({ setId: set.id, cardId: String(card.id) })}>
              {trades.listed({ setId: set.id, cardId: String(card.id) }) ? "Remove from trade" : "Mark for trade"}
            </button>
            {trades.error && <p role="alert">{trades.error}</p>}
          </>
        )}
        {!minimalPreview && ownedCount === 0 && (
            <button
              className="secondary-action inspect-wishlist-action"
              type="button"
              disabled={isWishlistPending}
              onClick={() => user ? onToggleWishlist?.(set, card) : onLogin?.()}
            >
              {isWishlistPending ? "Saving..." : isWishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
            </button>
          )}
          {!minimalPreview && ownedCount === 0 && wishlistMessage?.key === wishlistKey && <p className={`wishlist-inline-message ${wishlistMessage.isError ? "is-error" : ""}`}>{wishlistMessage.text}</p>}
          {!minimalPreview && hasMarketPrice && <p className="market-price-line">
            Estimated Market Value: <strong>{formatUsd(marketPrice.marketPriceUsd)}</strong>
            <TcgplayerSourceBadge compact />
          </p>}
          {!minimalPreview && tcgplayerCardUrl && (
            <a className="tcgplayer-card-link" href={tcgplayerCardUrl} target="_blank" rel="noopener noreferrer">
              View on TCGplayer
            </a>
          )}
          {!minimalPreview && contextualActions.length > 0 && <div className={`inspect-explore-links ${getCardActionLayoutClass(contextualActions.length)}`}>{contextualActions}</div>}
        </div>
      </section>
    </div>
  );
}

function ValueScreen({
  user,
  collection,
  priceMapsBySet,
  estimatedCollectionValue,
  isValueLoading,
  onInspectCard,
  onOpenLogin,
  onOpenSignup,
}) {
  const isLoggedIn = Boolean(user);
  const ownedCards = isLoggedIn ? getOwnedCards(collection) : [];
  const valuedCards = ownedCards
    .map((item) => ({
      ...item,
      price: getCardDisplayPrice(item.card, priceMapsBySet?.[item.set.id], item.set.id),
    }))
    .filter((item) => Number(item.price?.marketPriceUsd) > 0)
    .map((item) => ({ ...item, unitValue: Number(item.price.marketPriceUsd), value: Number(item.price.marketPriceUsd) * item.count }))
    .sort((a, b) => b.value - a.value);
  const valueCoverage = getCollectionValueCoverage(ownedCards, priceMapsBySet);

  if (!isLoggedIn) {
    return (
      <section className="value-screen-mobile">
        <div className="mobile-screen-title">
          <span>Value</span>
          <h1>Collection Snapshot</h1>
        </div>
        <section className="value-hero">
          <span className="eyebrow">Estimated Virtual Collection Value</span>
          <strong>Sign in to see account value</strong>
          <p>
            Collection value is tied to your PackDex account. Sign in or create an account to see your stats.
          </p>
          <div className="value-auth-actions">
            <button className="primary-action compact-auth-submit" type="button" onClick={onOpenLogin}>
              Sign in
            </button>
            <button className="inline-auth-link" type="button" onClick={onOpenSignup}>
              Create account
            </button>
          </div>
        </section>
      </section>
    );
  }

  return (
    <section className="value-screen-mobile">
      <div className="mobile-screen-title">
        <span>Value</span>
        <h1>Collection Snapshot</h1>
      </div>
      <section className="value-hero">
        <span className="eyebrow">{valueCoverage.isComplete ? "Estimated Virtual Collection Value" : "Known Value"}</span>
        {isValueLoading ? <strong>Loading...</strong> : <strong>{formatUsd(valueCoverage.totalValue)}</strong>}
        {!isValueLoading && valueCoverage.totalCards === 0 && <p>No owned cards yet.</p>}
        {!isValueLoading && valueCoverage.totalCards > 0 && <p>Based on {valueCoverage.pricedCards} of {valueCoverage.totalCards} priced cards.</p>}
        {valueCoverage.pricedCards > 0 && <TcgplayerSourceBadge />}
      </section>

      <section className="quick-stats">
        <article className="stat-card">
          <span>Virtual Cards</span>
          <strong>{ownedCards.length}</strong>
          <em>Unique cards</em>
        </article>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <h2>Top Estimated Cards</h2>
        </div>
        <div className="value-list">
          {valuedCards.slice(0, 10).map(({ set, card, value, unitValue, count }) => (
            <button className="value-row" type="button" key={`${set.id}-${card.id}`} onClick={() => onInspectCard?.(card, set)}>
              <CardImage card={card} set={set} />
              <strong>
                {getDisplayCardName(card, set)}
                {count > 1 ? ` x${count}` : ""}
              </strong>
              <em>{formatUsd(value)}</em>
              <small>{set.name} - {formatUsd(unitValue)} each</small>
            </button>
          ))}
          {valuedCards.length === 0 && <p className="section-copy">Open simulated packs to populate this future collector dashboard.</p>}
        </div>
      </section>
    </section>
  );
}

function WishlistScreen({ entries, status, error, pendingKeys, onRetry, onBack, onOpenSet, onInspectCard, onRemove }) {
  const resolvedGroups = useMemo(() => {
    const bySet = new Map();
    entries.forEach((entry) => {
      const resolved = resolveCatalogWishlistItem(entry.setId, entry.cardId);
      if (!resolved) return;
      const current = bySet.get(resolved.set.id) || { set: resolved.set, cards: [] };
      if (!current.cards.some((card) => String(card.id) === String(resolved.card.id))) current.cards.push(resolved.card);
      bySet.set(resolved.set.id, current);
    });
    const order = new Map(sortSetsByEra(sets).map((set, index) => [set.id, index]));
    return [...bySet.values()]
      .sort((a, b) => (order.get(a.set.id) ?? 9999) - (order.get(b.set.id) ?? 9999))
      .map((group) => ({ ...group, cards: group.cards.sort((a, b) => getSetNumber(a) - getSetNumber(b)) }));
  }, [entries]);

  return (
    <section className="wishlist-screen-mobile">
      <div className="mobile-screen-title wishlist-title-row">
        <div><span>Profile</span><h1>Wishlist</h1></div>
        <button className="secondary-action" type="button" onClick={onBack}>Back</button>
      </div>
      {status === "loading" && <section className="wishlist-state"><p>Loading wishlist...</p></section>}
      {status === "error" && <section className="wishlist-state"><p>{error || "Unable to load your wishlist."}</p><button className="primary-action" type="button" onClick={onRetry}>Retry</button></section>}
      {status === "ready" && resolvedGroups.length === 0 && <section className="wishlist-state"><h2>Your wishlist is empty</h2><p>Add missing cards from a set Collection page.</p></section>}
      {status === "ready" && resolvedGroups.map(({ set, cards }) => (
        <section className="wishlist-set-group" key={set.id}>
          <div className="wishlist-set-heading">
            <div className="wishlist-set-identity"><SetLogo set={set} className="wishlist-set-logo" /><span className="wishlist-set-copy"><strong>{set.name}</strong><small>{cards.length} card{cards.length === 1 ? "" : "s"}</small></span></div>
            <button className="wishlist-open-collection" type="button" onClick={() => onOpenSet(set)}>Open Collection</button>
          </div>
          <div className="set-card-grid-mobile wishlist-card-grid">
            {cards.map((card) => {
              const key = getWishlistKey(set.id, card.id);
              return <article className="wishlist-card" key={key}>
                <button className="set-card-slot is-missing" type="button" onClick={() => onInspectCard(card, set)}>
                  <CardImage card={card} set={set} />
                  <strong>{getDisplayCardName(card, set)}</strong><em>#{card.number || getSetNumber(card)}</em>
                </button>
                <button className="wishlist-remove" type="button" disabled={pendingKeys.has(key)} onClick={() => onRemove(set, card)} aria-label={`Remove ${getDisplayCardName(card, set)} from wishlist`}>
                  {pendingKeys.has(key) ? "Saving..." : "Remove"}
                </button>
              </article>;
            })}
          </div>
        </section>
      ))}
    </section>
  );
}

function PackSoundToggle() {
  const [enabled, setEnabled] = useState(isPackSoundEnabled);
  return (
    <button
      type="button"
      className="settings-toggle"
      role="switch"
      aria-checked={enabled}
      onClick={() => {
        const next = setPackSoundEnabled(!enabled);
        setEnabled(next);
        if (next) unlockPackSound();
      }}
    >
      <strong>Sound effects</strong>
      <i aria-hidden="true" className={enabled ? "is-on" : ""} />
    </button>
  );
}

function SettingsModal({
  isOpen,
  user,
  revealStyle,
  onClose,
  onLogout,
  onDeleteAccount,
  onRevealStyleChange,
  onReplayOnboarding,
}) {
  if (!isOpen) return null;

  return (
    <div className="mobile-auth-overlay settings-overlay" role="dialog" aria-modal="true" aria-labelledby="mobile-settings-title" onClick={onClose}>
      <section className="mobile-auth-modal settings-modal" onClick={(event) => event.stopPropagation()}>
        <button className="mobile-auth-close" type="button" onClick={onClose} aria-label="Close settings">
          <CloseIcon />
        </button>
        <div className="mobile-auth-heading">
          <span className="eyebrow">Profile</span>
          <h2 id="mobile-settings-title">Settings</h2>
        </div>

        {user && (
          <section className="settings-section">
            <span className="eyebrow">Account</span>
            <p className="settings-email">{user.email}</p>
            <button className="settings-danger" type="button" onClick={onLogout}>
              Log Out
            </button>
            <button className="settings-danger settings-delete-account" type="button" onClick={onDeleteAccount}>
              Delete Account
            </button>
          </section>
        )}

        <section className="settings-section settings-reveal-section">
          <span className="eyebrow">Pack Opening</span>
          <strong className="settings-field-label">Reveal Style</strong>
          <RevealStyleOptions value={revealStyle} onChange={onRevealStyleChange} />
          {!__PACKDEX_NATIVE_BUILD__ && <PackSoundToggle />}
        </section>

        <section className="settings-section settings-contact-section">
          <span className="eyebrow">Customer assistance</span>
          <strong className="settings-field-label">Contact Support</strong>
          <p className="settings-contact-copy">Get help with an account issue, report a bug, or send feedback.</p>
          <a className="settings-link settings-email-link" href={`mailto:${SUPPORT_EMAIL}`}>Email Support · {SUPPORT_EMAIL}</a>
        </section>

        <section className="settings-section">
          <span className="eyebrow">Legal</span>
          <a className="settings-link" href={LEGAL_URLS.terms}>
            Terms of Service
          </a>
          <a className="settings-link" href={LEGAL_URLS.privacy}>
            Privacy Policy
          </a>
          <button className="settings-link" type="button" onClick={(event) => openPrivacyChoices(event.currentTarget)}>
            Privacy Choices
          </button>
        </section>

        {onReplayOnboarding && (
          <section className="settings-section">
            <span className="eyebrow">Tutorial</span>
            <button className="settings-link" type="button" onClick={onReplayOnboarding}>Replay Onboarding</button>
            {import.meta.env.DEV && <small className="settings-support-label">Development route: /mobile-app/dev/onboarding</small>}
          </section>
        )}
      </section>
    </div>
  );
}

function ProfileScreen({
  user,
  stats,
  setsCompleted,
  isAuthPanelOpen,
  onOpenLogin,
  onOpenSignup,
  onLogout,
  onDeleteAccount,
  revealStyle,
  onRevealStyleChange,
  wishlistCount,
  onOpenWishlist,
  onOpenTrades,
  trades,
  estimatedCollectionValue,
  isValueLoading,
  achievements = [],
  achievementProgress = [],
  isAchievementsLoading = false,
  welcomeRewardStatus,
  onOpenWelcomeReward,
  onboardingSyncError,
  onRetryOnboarding,
  onLoadAchievementProgress,
  onReplayOnboarding,
}) {
  const isLoggedIn = Boolean(user);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false);
  const earnedAchievementMap = useMemo(() => new Map(achievements.map((achievement) => [achievement.achievementId, achievement])), [achievements]);
  const earnedAchievementIds = useMemo(() => new Set(earnedAchievementMap.keys()), [earnedAchievementMap]);
  const achievementProgressMap = useMemo(() => new Map(achievementProgress.map((progress) => [progress.achievementId, progress])), [achievementProgress]);
  const publicAchievements = useMemo(
    () => VISIBLE_MOBILE_ACHIEVEMENTS.filter((achievement) => achievement.trust === "trusted"),
    []
  );
  const earnedPublicAchievements = publicAchievements.filter((achievement) => earnedAchievementIds.has(achievement.id)).length;
  const achievementTotal = publicAchievements.length;
  const achievementPercent = achievementTotal > 0 ? Math.round((earnedPublicAchievements / achievementTotal) * 100) : 0;

  function openAchievements() {
    setIsAchievementsOpen(true);
    onLoadAchievementProgress?.();
  }

  return (
    <section className="profile-screen-mobile">
      <div className="mobile-screen-title profile-title-row">
        <div>
          <span>Profile</span>
          {tradingEnabled && isLoggedIn ? <ProfileName key={user.id} trades={trades}/> :
            <h1>{isLoggedIn ? "Account" : "Guest Mode"}</h1>}
        </div>
        {!localTradeLab && <button className="settings-gear-button" type="button" onClick={() => setIsSettingsOpen(true)} aria-label="Open settings">
          <GearIcon />
        </button>}
      </div>

      {!isLoggedIn && (
        <section className="profile-card">
          <span className="eyebrow">Guest Mode</span>
          <h2>Save your PackDex.</h2>
          <p>
            <button className="inline-auth-link" type="button" onClick={onOpenLogin}>
              Log in
            </button>{" "}
            or{" "}
            <button className="inline-auth-link" type="button" onClick={onOpenSignup}>
              create an account
            </button>{" "}
            to save simulated pulls, collection progress, binders, and future app stats.
          </p>
        </section>
      )}

      {isLoggedIn && onboardingSyncError && (
        <section className="welcome-reward-profile-card-mobile">
          <span className="eyebrow">First Pack</span>
          <h2>Your account is ready, but we could not save your first pack yet.</h2>
          <button className="primary-action compact-auth-submit" type="button" onClick={onRetryOnboarding}>
            Retry Saving First Pack
          </button>
        </section>
      )}

      {isLoggedIn && welcomeRewardStatus?.isEligible && !welcomeRewardStatus?.isClaimed && (
        <section className="welcome-reward-profile-card-mobile">
          <span className="eyebrow">Welcome Reward</span>
          <h2>{welcomeRewardStatus.isReady ? "Your free God Pack is ready" : "Open 50 packs to unlock your free God Pack"}</h2>
          <p>{welcomeRewardStatus.isReady ? "Choose your set and open the original PackDex God Pack experience." : "Only signed-in, normally opened packs count toward this one-time reward."}</p>
          {!welcomeRewardStatus.isReady && <>
            <p>{Math.min(welcomeRewardStatus.eligiblePacks || 0, 50)} / 50 packs</p>
            <div className="onboarding-progress"><i style={{ width: `${Math.min(100, ((welcomeRewardStatus.eligiblePacks || 0) / 50) * 100)}%` }} /></div>
          </>}
          {welcomeRewardStatus.isReady && <button className="primary-action compact-auth-submit" type="button" onClick={onOpenWelcomeReward}>Claim God Pack</button>}
        </section>
      )}


      {isLoggedIn && (
        <section className="quick-stats">
          <article className="stat-card">
            <span>Packs Opened</span>
            <strong>{stats.packsOpened}</strong>
          </article>
          <article className="stat-card">
            <span>Cards in Collection</span>
            <strong>{stats.totalCardsPulled}</strong>
          </article>
          <article className="stat-card stat-card-wide">
            <span>Sets Completed</span>
            <strong>{setsCompleted}</strong>
          </article>
          <button className="stat-card stat-card-wide achievement-summary-card" type="button" onClick={openAchievements}>
            <span className="achievement-card-heading">
              <span className="achievement-trophy-icon" aria-hidden="true"><TrophyIcon /></span>
              Achievements
            </span>
            <strong>{isAchievementsLoading ? "..." : `${earnedPublicAchievements} / ${achievementTotal}`}</strong>
            <em>{achievementPercent}% complete</em>
          </button>
          <button className="stat-card stat-card-wide wishlist-summary-card" type="button" onClick={onOpenWishlist}>
            <span><strong>Wishlist</strong><em>{wishlistCount} card{wishlistCount === 1 ? "" : "s"}</em></span>
            <b aria-hidden="true">›</b>
          </button>
          {tradingEnabled && <button className="stat-card stat-card-wide wishlist-summary-card" type="button" onClick={onOpenTrades}>
            <span><strong>Trades</strong><em>{trades.incoming ? trades.incoming + " incoming" : trades.unlocked ? "Trade with friends" : (trades.eligiblePacks || 0) + " / 50 packs"}</em></span>
            <b aria-hidden="true">›</b>
          </button>}
        </section>
      )}

      {isAchievementsOpen && (
        <div className="mobile-auth-overlay achievements-overlay" role="dialog" aria-modal="true" aria-labelledby="mobile-achievements-title" onClick={() => setIsAchievementsOpen(false)}>
          <section className="mobile-auth-modal achievements-modal" onClick={(event) => event.stopPropagation()}>
            <button className="mobile-auth-close" type="button" onClick={() => setIsAchievementsOpen(false)} aria-label="Close achievements">
              <CloseIcon />
            </button>
            <div className="mobile-auth-heading">
              <span className="eyebrow">Profile</span>
              <h2 id="mobile-achievements-title">Achievements</h2>
              <p>{earnedPublicAchievements} of {achievementTotal} public achievements earned.</p>
            </div>
            <div className="achievement-list-mobile">
              {VISIBLE_MOBILE_ACHIEVEMENTS.map((achievement) => {
                const earnedAchievement = earnedAchievementMap.get(achievement.id);
                const metadata = earnedAchievement?.metadata || {};
                const isEarned = earnedAchievementIds.has(achievement.id);
                const isPendingTrust = achievement.trust === "pending";
                const trustedProgress = achievementProgressMap.get(achievement.id);
                const progressTarget = Number(trustedProgress?.progressTarget || 0);
                const progressCurrentRaw = Number(trustedProgress?.progressCurrent || 0);
                const hasTrustedProgress = !isEarned && progressTarget > 0 && Number.isFinite(progressCurrentRaw) && progressCurrentRaw < progressTarget;
                const progressCurrent = hasTrustedProgress
                  ? Math.min(progressTarget, Math.max(0, trustedProgress?.category === "value" ? progressCurrentRaw : Math.floor(progressCurrentRaw)))
                  : 0;
                const progressPercent = hasTrustedProgress ? Math.min(99, Math.max(0, Math.floor((progressCurrent / progressTarget) * 100))) : 0;
                const progressLabel = trustedProgress?.category === "value"
                  ? `${formatUsd(progressCurrent, { minimumFractionDigits: 0, maximumFractionDigits: 0 })} / ${formatUsd(progressTarget, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
                  : `${progressCurrent} / ${progressTarget}`;
                const iconKey = metadata.icon_key || achievement.icon_key || "trophy";

                return (
                  <article className={`achievement-row-mobile achievement-icon-${iconKey} ${isEarned ? "is-earned" : ""} ${isPendingTrust ? "is-pending-trust" : ""}`} key={achievement.id}>
                    <span className="achievement-trophy-icon" aria-hidden="true"><AchievementIcon iconKey={iconKey} /></span>
                    <div>
                      <strong>{achievement.title}</strong>
                      <em>{achievement.description}</em>
                      {hasTrustedProgress && (
                        <span className="achievement-progress-mobile">
                          <i style={{ "--achievement-progress": `${progressPercent}%` }} />
                          <b>{progressLabel}</b>
                        </span>
                      )}
                    </div>
                    <small>{isPendingTrust ? "Pending trusted stats" : isEarned ? "Earned" : "Locked"}</small>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {!localTradeLab && !isSupabaseConfigured && (
        <section className="content-section">
          <p className="section-copy">
            Supabase is not configured for this mobile app. Add {missingSupabaseEnv.join(" and ")} to
            mobile-app/.env, then restart npm run dev.
          </p>
        </section>
      )}

      <section className="content-section">
        <p className="section-copy">
          Fan-made Pokemon TCG pack-opening simulator. Not affiliated with Nintendo, Creatures, Game Freak, or The
          Pokemon Company. PackDex tracks a virtual collection only.
        </p>
      </section>

      <SettingsModal
        isOpen={isSettingsOpen}
        user={user}
        revealStyle={revealStyle}
        onClose={() => setIsSettingsOpen(false)}
        onLogout={() => {
          setIsSettingsOpen(false);
          onLogout?.();
        }}
        onDeleteAccount={() => {
          setIsSettingsOpen(false);
          onDeleteAccount?.();
        }}
        onRevealStyleChange={onRevealStyleChange}
        onReplayOnboarding={onReplayOnboarding ? () => {
          setIsSettingsOpen(false);
          onReplayOnboarding?.();
        } : null}
      />
    </section>
  );
}

function MobileAuthCallbackPage() {
  const [status, setStatus] = useState("Confirming your PackDex account...");
  const [error, setError] = useState(null);
  const [isComplete, setIsComplete] = useState(false);
  const isSessionEstablishedRef = useRef(false);
  const isCallbackRunningRef = useRef(false);

  async function finishCallback() {
    if (isCallbackRunningRef.current) return;
    isCallbackRunningRef.current = true;
    setError(null);
    setStatus("Confirming your PackDex account...");

    try {
      if (!isSessionEstablishedRef.current) {
        const callback = await withAsyncTimeout(
          establishMobileAuthCallbackSession(supabase, window.location),
          { timeoutMs: AUTH_REQUEST_TIMEOUT_MS, label: "Email verification" }
        );
        isSessionEstablishedRef.current = true;
        if (callback.code) {
          window.history.replaceState({}, document.title, "/mobile-app/auth/callback");
        }
      }

      await withAsyncTimeout(waitForAuthenticatedMobileSession(supabase), {
        timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
        label: "Verified account session",
      });
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      setStatus("Account verified.");
      setIsComplete(true);
    } catch (callbackError) {
      const presentation = getMobileOnboardingErrorPresentation(callbackError);
      setStatus("");
      setError(presentation);
      window.history.replaceState({}, document.title, "/mobile-app/auth/callback");
    } finally {
      isCallbackRunningRef.current = false;
    }
  }

  useEffect(() => {
    finishCallback();
  }, []);

  return (
    <main className="mobile-app theme-dark">
      <section className="phone-shell" aria-label="PackDex mobile account confirmation">
        <div className="screen-content auth-callback-mobile-screen">
          <MobileBrandHeader />
          <section className="mobile-auth-modal auth-callback-mobile-card">
            <div className="mobile-auth-heading">
              <span className="eyebrow">Account</span>
              <h1>Email verification</h1>
              {status && <p>{status}</p>}
              {isComplete && (
                <p>You can close this page, return to the PackDex app, and sign in with your new account.</p>
              )}
              {error && <p className="auth-message is-error">{error.message}</p>}
            </div>
            {!isComplete && error?.retryable && (
              <button className="primary-action compact-auth-submit" type="button" onClick={finishCallback}>
                Retry Verification
              </button>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

function getMobileViewportHeight() {
  if (typeof window === "undefined") return 0;
  return Math.round(window.visualViewport?.height || window.innerHeight || 0);
}

function useMobileViewportHeight() {
  const [height, setHeight] = useState(getMobileViewportHeight);

  useEffect(() => {
    const updateHeight = () => setHeight(getMobileViewportHeight());
    const viewport = window.visualViewport;
    window.addEventListener("resize", updateHeight, { passive: true });
    viewport?.addEventListener("resize", updateHeight, { passive: true });
    return () => {
      window.removeEventListener("resize", updateHeight);
      viewport?.removeEventListener("resize", updateHeight);
    };
  }, []);

  return height;
}

function MobileApp({
  bootstrapSetId = "",
  bootstrapTab = "",
  bootstrapCollectionSetId = "",
  bootstrapOpenRequested = false,
  bootstrapOnboardingIntent = null,
  bootstrapOnboardingRequired = false,
}) {
  const onboardingTestMode = useMemo(() => isOnboardingTestMode(), []);
  const mobileOnboardingEligible = bootstrapOnboardingRequired || onboardingTestMode;
  const tutorialSets = useMemo(() => getTutorialSets(), []);
  const onboardingDevRequestedStep = useMemo(() => getOnboardingDevStartStep(), []);
  const onboardingDevStartStep = onboardingDevRequestedStep === "summary"
    ? "pack"
    : onboardingDevRequestedStep === "final"
      ? "community"
      : onboardingDevRequestedStep;
  const onboardingDevSummary = onboardingDevRequestedStep === "summary";
  const onboardingDevScenario = useMemo(() => getOnboardingDevScenario(), []);
  const mobileViewportHeight = useMobileViewportHeight();
  const suppressBrowserAds = useMemo(() => localTradeLab || shouldSuppressBrowserAds(), []);
  const initialOnboardingState = useMemo(() => {
    const saved = readMobileOnboardingState();
    if (!onboardingDevStartStep) return saved;
    const set = tutorialSets[0];
    const needsPack = ["pack", "collection", "pokemon", "explore", "community"].includes(onboardingDevStartStep);
    const cards = needsPack && set ? createTutorialPack(set, "development-preview") : [];
    return {
      version: MOBILE_ONBOARDING_VERSION,
      step: onboardingDevStartStep,
      setId: set?.id || "",
      cardIds: cards.map((card) => String(card.id || "")),
      pokemon: onboardingDevStartStep === "explore" ? { id: 6, name: "charizard", displayName: "Charizard" } : null,
    };
  }, [onboardingDevStartStep, tutorialSets]);
  const restoredTutorial = useMemo(() => restoreTutorialPack(initialOnboardingState), [initialOnboardingState]);
  const bootstrapSet = useMemo(
    () => activeSets.find((candidate) => candidate.id === bootstrapSetId) || null,
    [bootstrapSetId]
  );
  const bootstrapPack = useMemo(() => {
    if (!bootstrapSet) return [];
    const cards = generatePack(bootstrapSet);
    ensurePackOpenClientEventId(cards, bootstrapSet.id);
    return cards;
  }, [bootstrapSet]);
  const [activeTab, setActiveTab] = useState(() => bootstrapTab || getInitialMobileTab());
  const [startOnTrade, setStartOnTrade] = useState(localTradeLab);
  const [labLabel, setLabLabel] = useState("");
  const [revealStyle, setRevealStyle] = useState(loadRevealStyle);
  const [activeRevealStyle, setActiveRevealStyle] = useState(loadRevealStyle);
  const [wishlistEntries, setWishlistEntries] = useState([]);
  const [wishlistStatus, setWishlistStatus] = useState("idle");
  const [wishlistError, setWishlistError] = useState("");
  const [wishlistPendingKeys, setWishlistPendingKeys] = useState(() => new Set());
  const [wishlistMessage, setWishlistMessage] = useState(null);
  const [collection, setCollection] = useState(loadCollection);
  const [binders, setBinders] = useState([]);
  const [user, setUser] = useState(null);
  const [authValidationState, setAuthValidationState] = useState(isSupabaseConfigured ? "validating" : "guest");
  const [stats, setStats] = useState(() => ({ ...EMPTY_STATS, packsOpened: loadGuestLifetimePacks() }));
  const [loadingMessage, setLoadingMessage] = useState("");
  const [startupPhase, setStartupPhase] = useState("loading");
  const [onboardingStep, setOnboardingStep] = useState(() => {
    if (!mobileOnboardingEligible) return "";
    if (!onboardingTestMode && hasCompletedMobileOnboarding()) return "";
    return initialOnboardingState?.step || "welcome";
  });
  const [onboardingSelectedSetId, setOnboardingSelectedSetId] = useState(initialOnboardingState?.setId || tutorialSets[0]?.id || "");
  const [onboardingPokemon, setOnboardingPokemon] = useState(initialOnboardingState?.pokemon || null);
  const [onboardingStats, setOnboardingStats] = useState(null);
  const [isOnboardingStatsLoading, setIsOnboardingStatsLoading] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");
  const [onboardingSyncError, setOnboardingSyncError] = useState(null);
  const [isFinishingOnboarding, setIsFinishingOnboarding] = useState(false);
  const [onboardingAuthIntent, setOnboardingAuthIntent] = useState(false);
  const [selectedSet, setSelectedSet] = useState(restoredTutorial.set || bootstrapSet);
  const [selectedCollectionSetId, setSelectedCollectionSetId] = useState(bootstrapCollectionSetId);
  const [collectionReturnSource, setCollectionReturnSource] = useState(bootstrapCollectionSetId ? "open" : "collection");
  const [collectionEraFilter, setCollectionEraFilter] = useState(() => {
    if (typeof window === "undefined") return "All Eras";

    const savedEra = window.localStorage.getItem(COLLECTION_ERA_FILTER_KEY) || "All Eras";
    return savedEra === "All Eras" || activeSets.some((set) => set.era === savedEra) ? savedEra : "All Eras";
  });
  const [collectionSetSearch, setCollectionSetSearch] = useState("");
  const [pack, setPack] = useState(restoredTutorial.cards.length ? restoredTutorial.cards : bootstrapPack);
  const [packStage, setPackStage] = useState(() => {
    if (initialOnboardingState?.step === "pack" && restoredTutorial.cards.length) {
      return onboardingDevSummary ? "summary" : "revealing";
    }
    return bootstrapSet && bootstrapPack.length ? "ready" : "sets";
  });
  const [revealedCount, setRevealedCount] = useState(0);
  const [revealedCardIndexes, setRevealedCardIndexes] = useState(() => new Set());
  const [swipeDismissedCount, setSwipeDismissedCount] = useState(0);
  const [revealAnimationRunning, setRevealAnimationRunning] = useState(false);
  const [spotlight, setSpotlight] = useState(null);
  const [finale, setFinale] = useState(null);
  const revealGridRef = useRef(null);
  const tapOrder = pack.isGodPack && activeRevealStyle === "tap" ? revealedCardIndexes : null;
  const revealPlan = useMemo(() => buildRevealPlan(pack, selectedSet, tapOrder), [pack, selectedSet, tapOrder]);
  const [packImagesReady, setPackImagesReady] = useState(false);
  const [isPackSavePending, setIsPackSavePending] = useState(false);
  const [isOpenAnotherLocked, setIsOpenAnotherLocked] = useState(false);
  const [packSaveMessage, setPackSaveMessage] = useState("");
  const [packInstanceId, setPackInstanceId] = useState(0);
  const [newPullKeys, setNewPullKeys] = useState(() => new Set());
  const [hasSavedCurrentPack, setHasSavedCurrentPack] = useState(false);
  const savedPackKeyRef = useRef("");
  const [inspectedCard, setInspectedCard] = useState(null);
  const [cardDestinationOverlay, setCardDestinationOverlay] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileMessage, setTurnstileMessage] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [isAuthPanelOpen, setIsAuthPanelOpen] = useState(false);
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [isSignupVerificationOpen, setIsSignupVerificationOpen] = useState(false);
  const [signupVerificationEmail, setSignupVerificationEmail] = useState("");
  const [isWelcomeDisclaimerOpen, setIsWelcomeDisclaimerOpen] = useState(false);
  const [welcomeRewardStatus, setWelcomeRewardStatus] = useState(null);
  const [selectedWelcomeRewardSetId, setSelectedWelcomeRewardSetId] = useState(WELCOME_REWARD_CHOICES[0]?.setId || "");
  const [isWelcomeRewardModalOpen, setIsWelcomeRewardModalOpen] = useState(false);
  const [isClaimingWelcomeReward, setIsClaimingWelcomeReward] = useState(false);
  const [welcomeRewardError, setWelcomeRewardError] = useState("");
  const [achievements, setAchievements] = useState([]);
  const [achievementProgress, setAchievementProgress] = useState([]);
  const [isAchievementsLoading, setIsAchievementsLoading] = useState(false);
  const [achievementToastQueue, setAchievementToastQueue] = useState([]);
  const [activeAchievementToast, setActiveAchievementToast] = useState(null);
  const achievementCacheByUserIdRef = useRef(new Map());
  const lastAchievementsLoadedUserIdRef = useRef("");
  const lastAccountScopedUserIdRef = useRef("");
  const accountStateLoadGenerationRef = useRef(0);
  const tradeRequestRef = useRef(0);
  const tradeRefreshRef = useRef(0);
  const accountLoadPromisesRef = useRef(new Map());
  const accountLoadedAtRef = useRef(new Map());
  const authRefreshPromiseRef = useRef(null);
  const authRequestInFlightRef = useRef(false);
  const initialHydrationCompleteRef = useRef(false);
  const currentUserRef = useRef(null);
  const onboardingFinalizePromiseRef = useRef(null);
  const skipOnboardingInProgressRef = useRef(false);
  const onboardingStepRef = useRef(onboardingStep);
  const authValidationAttemptRef = useRef(0);
  const bootstrapOnboardingIntentRef = useRef(bootstrapOnboardingIntent);
  const bootstrapOpenRequestedRef = useRef(bootstrapOpenRequested);
  const [priceMapsBySet, setPriceMapsBySet] = useState({});
  const [fullSetPriceMapsBySet, setFullSetPriceMapsBySet] = useState({});
  const [fullSetPriceStatusBySet, setFullSetPriceStatusBySet] = useState({});
  const [estimatedCollectionValue, setEstimatedCollectionValue] = useState(0);
  const [isValueLoading, setIsValueLoading] = useState(false);
  const collectionValueCacheRef = useRef(new Map());
  const loadingPriceSetIdsRef = useRef(new Set());
  const cardIdLoadedSetValueIdsRef = useRef(new Set());
  const completePriceSetIdsRef = useRef(new Set());
  const preloadedAssetUrlsRef = useRef(new Set());
  const shownWelcomeRewardUserRef = useRef("");
  const manualOnboardingReplayRef = useRef(onboardingTestMode);
  const revealStyleRef = useRef(revealStyle);
  const lastTapRevealTimestampRef = useRef(Number.NEGATIVE_INFINITY);
  const revealedCardIndexesRef = useRef(revealedCardIndexes);
  const swipeDismissedCountRef = useRef(swipeDismissedCount);
  const revealAnimationLockRef = useRef(false);
  const packSavePendingRef = useRef(false);
  const packSavePromiseRef = useRef(null);
  const openAnotherLockRef = useRef(false);
  const packOpeningOperationRef = useRef(false);
  const wishlistScrollRef = useRef(0);
  const revealCycleRef = useRef(null);
  const revealCycleCounterRef = useRef(0);
  const revealTimersRef = useRef([]);
  const onboardingCardPreviewOpenedRef = useRef(false);
  const packImagePreloadIdRef = useRef(0);
  const screenContentRef = useRef(null);
  onboardingStepRef.current = onboardingStep;
  currentUserRef.current = user;
  const trades = useTrades(tradingEnabled ? user?.id : null, refreshAfterTrade);

  function accountGuard(userId) {
    const loadGeneration = accountStateLoadGenerationRef.current;
    return () => accountStateLoadGenerationRef.current === loadGeneration &&
      lastAccountScopedUserIdRef.current === userId;
  }

  // Discard older collection and wishlist reads once a swap has refreshed both.
  function inventoryGuard(userId) {
    const current = accountGuard(userId);
    const refresh = tradeRefreshRef.current;
    return () => current() && tradeRefreshRef.current === refresh;
  }

  async function refreshAfterTrade(userId) {
    if (localTradeLab) return refreshLab();
    const current = accountGuard(userId);
    if (!current()) return;
    const request = ++tradeRequestRef.current;
    const [next, entries] = await Promise.all([
      loadCloudCollection({ expectedUserId: userId }),
      loadWishlist(supabase, userId),
    ]);
    if (!current() || request !== tradeRequestRef.current) return;
    tradeRefreshRef.current = request;
    setCollection(mergePendingCloudPullsIntoCollection(next, userId));
    setWishlistEntries(entries);
    setWishlistStatus("ready");
    setWishlistError("");
  }

  async function refreshLab() {
    const snapshot = await labRequest("read");
    setCollection(cloudRowsToCollection(snapshot.collection));
    setWishlistEntries(snapshot.wishlist.map(row => ({ setId: row.set_id, cardId: row.card_id })));
    setWishlistStatus("ready");
    setStats({ packsOpened: snapshot.packs || 0, totalCardsPulled: snapshot.collection.reduce((n, r) => n + r.quantity, 0) });
    if (!currentUserRef.current) {
      setBinders(JSON.parse(sessionStorage.getItem("pd-binders-" + snapshot.slot) || "[]"));
    }
    setLabLabel(snapshot.label);
    setUser({ id: snapshot.slot });
    setAuthValidationState("authenticated");
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const hasRealScreen = Boolean(
        document.querySelector(".mobile-set-main, .pack-stage, .collection-screen-mobile, .profile-screen-mobile, .explore-screen")
      );
      if (!hasRealScreen) return;
      const readyAt = performance.now();
      window.__packdexPerformance = {
        ...(window.__packdexPerformance || {}),
        mobileAppRealScreen: readyAt,
        mobileInteractionReady: readyAt,
      };
      document.documentElement.dataset.packdexMobileAppRealScreen = String(readyAt);
      document.documentElement.dataset.packdexMobileInteractionReady = String(readyAt);
      performance.mark?.("packdex-mobile-app-real-screen");
      window.dispatchEvent(new CustomEvent("packdex:mobile-real-screen"));
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const setsCompleted = useMemo(
    () =>
      activeSets.filter((set) => {
        const progress = getSetCollectionProgress(collection, set);

        return progress.total > 0 && progress.collected >= progress.total;
      }).length,
    [collection]
  );
  const ownedCards = useMemo(() => getOwnedCards(collection), [collection]);
  const isPackOpening = activeTab === "open" && (packStage === "revealing" || packStage === "preloading");
  // Onboarding is guest-capable and must remain mounted while an existing
  // account session is checked. Remote completion can still dismiss it once
  // validation resolves, but auth must never create an empty-screen flash.
  const isOnboardingActive = Boolean(onboardingStep);
  const displayedWelcomeRewardStatus = useMemo(() => {
    const devState = getDevRewardState();
    if (!devState) return welcomeRewardStatus;
    if (devState === "claimed") return { isEligible: true, isReady: true, isClaimed: true, eligiblePacks: 50, targetPacks: 50 };
    const eligiblePacks = devState === "49" ? 49 : devState === "50" ? 50 : 0;
    return { isEligible: true, isReady: eligiblePacks >= 50, isClaimed: false, eligiblePacks, targetPacks: 50 };
  }, [welcomeRewardStatus]);

  function scrollScreenToTop(behavior = "auto") {
    window.requestAnimationFrame(() => {
      screenContentRef.current?.scrollTo({ top: 0, left: 0, behavior });
    });
  }

  function finishInitialHydration() {
    if (initialHydrationCompleteRef.current) return;
    initialHydrationCompleteRef.current = true;
    setStartupPhase("complete");
  }

  function resetOnboardingScroll() {
    const reset = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      screenContentRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
      document.querySelectorAll(".onboarding-page, .onboarding-real-explore, .onboarding-layer, .card-destination-overlay, .mobile-auth-modal").forEach((element) => {
        element.scrollTo?.({ top: 0, left: 0, behavior: "auto" });
      });
    };

    // The Explore tour never owns a lock outside its mounted screen. Clear a
    // stale native/browser lock before the next onboarding route is painted.
    document.body.classList.remove("onboarding-tour-active");
    document.documentElement.classList.remove("onboarding-tour-active");
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    reset();
    window.requestAnimationFrame(() => window.requestAnimationFrame(reset));
  }

  function switchMobileTab(nextTab) {
    if (isPackOpening && nextTab !== "open") return;

    if (nextTab === "collection") {
      setStartOnTrade(false);
      setSelectedCollectionSetId("");
      setCollectionReturnSource("collection");
    }

    setActiveTab(nextTab);
    if (nextTab === "explore") {
      window.history.replaceState({}, "", buildExplorePath({ kind: "home" }, window.location.pathname));
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.history.replaceState({}, "", localTradeLab ? "/mobile-app/?tab=" + nextTab : getMobileTabPath(nextTab));
    }
    if (nextTab !== "open") returnToSets();
    scrollScreenToTop();
  }

  function openExploreRoute(route) {
    setInspectedCard(null);
    setActiveTab("explore");
    window.history.pushState({ packdexExplore: true }, "", buildExplorePath(route, window.location.pathname));
    window.dispatchEvent(new PopStateEvent("popstate"));
    returnToSets();
    scrollScreenToTop();
  }

  function persistOnboarding(step, patch = {}) {
    const next = {
      step,
      setId: patch.setId ?? onboardingSelectedSetId,
      cardIds: patch.cardIds ?? pack.map((card) => String(card.id || "")),
      pokemon: patch.pokemon ?? onboardingPokemon,
    };
    resetOnboardingScroll();
    setOnboardingStep(step);
    writeMobileOnboardingState(next);
  }

  function clearTutorialPackState() {
    stopPackSound();
    packImagePreloadIdRef.current += 1;
    clearRevealTimers();
    finishActiveRevealCycle();
    resetRevealInteractionState();
    setPackImagesReady(false);
    setPackStage("sets");
    setSelectedSet(null);
    setPack([]);
    setRevealedCount(0);
    setNewPullKeys(new Set());
    savedPackKeyRef.current = "";
  }

  async function skipOnboarding() {
    try {
      await runMobileOnboardingSkip({
        inProgressRef: skipOnboardingInProgressRef,
        step: onboardingStep,
        userId: user?.id,
        onBegin: () => {
          setIsFinishingOnboarding(true);
          setOnboardingError("");
        },
        saveAuthenticatedSkip: () => savePendingMobileOnboarding({ skipped: true }),
        finishAuthenticatedSkip: runMobileOnboardingFinalizer,
        finishGuestSkip: () => {
          markMobileOnboardingComplete();
          manualOnboardingReplayRef.current = false;
          resetOnboardingScroll();
          setOnboardingStep("");
          clearTutorialPackState();
        },
        onSettled: () => setIsFinishingOnboarding(false),
      });
    } catch (error) {
      console.warn("Unable to sync skipped mobile onboarding", error);
    }
  }

  function startTutorialPack(setIdOverride = "") {
    const requestedSetId = setIdOverride || onboardingSelectedSetId;
    const set = tutorialSets.find((candidate) => candidate.id === requestedSetId);
    if (!set) return;
    const cards = createTutorialPack(set, getOnboardingDeviceId());
    preparePackImages(cards, set);
    setActiveTab("open");
    setSelectedSet(set);
    setPack(cards);
    setPackInstanceId((current) => current + 1);
    setRevealedCount(0);
    setNewPullKeys(new Set(cards.map((card) => getCardKey(card, set.id))));
    setHasSavedCurrentPack(true);
    setPackStage("revealing");
    startRevealCycle(cards, set, { style: "automatic" });
    savePendingMobileOnboarding({ setId: set.id, cards });
    persistOnboarding("pack", { setId: set.id, cardIds: cards.map((card) => String(card.id || "")) });
  }

  function applyBootstrapOnboardingIntent(intent) {
    if (!intent?.action) return;
    if (intent.action === "start") {
      bootstrapOnboardingIntentRef.current = null;
      if (intent.setId) setOnboardingSelectedSetId(intent.setId);
      setOnboardingStep("choose-set");
      return;
    }
    if (intent.action === "open") {
      bootstrapOnboardingIntentRef.current = null;
      startTutorialPack(intent.setId);
      return;
    }
    if (intent.action === "skip") {
      if (authValidationState === "validating") {
        bootstrapOnboardingIntentRef.current = intent;
        return;
      }
      bootstrapOnboardingIntentRef.current = null;
      void skipOnboarding();
    }
  }

  useEffect(() => {
    const handleBootstrapOnboarding = (event) => applyBootstrapOnboardingIntent(event.detail);
    window.addEventListener(MOBILE_BOOTSTRAP_ONBOARDING_EVENT, handleBootstrapOnboarding);
    applyBootstrapOnboardingIntent(bootstrapOnboardingIntentRef.current);
    return () => window.removeEventListener(MOBILE_BOOTSTRAP_ONBOARDING_EVENT, handleBootstrapOnboarding);
  }, [authValidationState]);

  useEffect(() => {
    if (!bootstrapOpenRequestedRef.current || !bootstrapSet || packStage !== "ready") return;
    bootstrapOpenRequestedRef.current = false;
    startReveal();
  }, []);

  function chooseOnboardingPokemon(pokemon) {
    setOnboardingPokemon(pokemon);
    window.history.replaceState({ packdexExplore: true }, "", buildExplorePath({ kind: "pokemon", id: pokemon.id }, "/mobile-app/"));
    persistOnboarding("explore", { pokemon });
  }

  function finishExploreTutorial() {
    window.history.replaceState({}, "", "/mobile-app/");
    persistOnboarding("community");
  }

  function replayOnboarding() {
    skipOnboardingInProgressRef.current = false;
    manualOnboardingReplayRef.current = true;
    resetMobileOnboarding();
    clearTutorialPackState();
    setOnboardingSelectedSetId(tutorialSets[0]?.id || "");
    setOnboardingPokemon(null);
    setOnboardingError("");
    persistOnboarding("welcome", { setId: tutorialSets[0]?.id || "", cardIds: [], pokemon: null });
  }

  async function finishGuestOnboarding() {
    if (isFinishingOnboarding || !selectedSet || pack.length === 0) return;
    setIsFinishingOnboarding(true);
    if (!hasGuestTutorialBeenApplied()) {
      const nextCollection = markCardsCollected(collection, pack, selectedSet.id, Date.now());
      saveCollection(nextCollection);
      saveGuestTutorialPack(selectedSet.id, pack);
      setCollection(nextCollection);
    }
    markMobileOnboardingComplete();
    manualOnboardingReplayRef.current = false;
    resetOnboardingScroll();
    setOnboardingStep("");
    clearTutorialPackState();
    setIsFinishingOnboarding(false);
  }

  async function refreshAfterMobileOnboarding(currentUser, result) {
    if (result?.stats) setStats(result.stats);
    await loadAccountScopedState(currentUser, { force: true });
    await refreshWelcomeRewardStatus(currentUser, { autoOpen: false, force: true });

    scheduleServerAchievementCheck(currentUser.id, {
      progression: result?.stats || {},
      reason: "mobile_onboarding_completion",
      client: supabase,
    }).catch((error) => {
      console.warn("Unable to refresh achievements after onboarding", {
        userId: currentUser.id,
        error,
      });
    });
  }

  function runMobileOnboardingFinalizer({ allowNoPending = false } = {}) {
    if (onboardingFinalizePromiseRef.current) return onboardingFinalizePromiseRef.current;

    setOnboardingError("");
    setOnboardingSyncError(null);
    const promise = finalizeMobileOnboarding({
      client: supabase,
      allowNoPending,
      refreshData: refreshAfterMobileOnboarding,
      onLocalComplete: () => {
        manualOnboardingReplayRef.current = false;
        resetOnboardingScroll();
        setOnboardingStep("");
        clearTutorialPackState();
        setActiveTab("profile");
      },
      navigate: () => {
        window.location.replace("/mobile-app/?tab=profile&onboardingComplete=1");
      },
    }).catch((error) => {
      const presentation = getMobileOnboardingErrorPresentation(error);
      console.warn("Unable to finish account onboarding", presentation);
      setOnboardingError(presentation.message);
      setOnboardingSyncError(presentation);
      throw error;
    }).finally(() => {
      onboardingFinalizePromiseRef.current = null;
    });

    onboardingFinalizePromiseRef.current = promise;
    return promise;
  }

  function resumePendingMobileOnboarding(currentUser) {
    const savedOnboarding = readMobileOnboardingState();
    const isReadyToFinalize =
      savedOnboarding?.step === "community" ||
      hasCompletedMobileOnboarding();
    if (
      !currentUser?.id ||
      manualOnboardingReplayRef.current ||
      !isReadyToFinalize ||
      !readPendingMobileOnboarding()
    ) {
      return Promise.resolve(null);
    }

    setIsFinishingOnboarding(true);
    return runMobileOnboardingFinalizer()
      .catch(() => null)
      .finally(() => setIsFinishingOnboarding(false));
  }

  async function finishAccountOnboarding(currentUser = user) {
    if (isFinishingOnboarding || !currentUser?.id) return;
    setIsFinishingOnboarding(true);
    try {
      await runMobileOnboardingFinalizer();
    } catch {
      // The authenticated session and stable pending payload stay available for retry.
    } finally {
      setIsFinishingOnboarding(false);
    }
  }

  function openCardDestination(route) {
    if (!inspectedCard) {
      openExploreRoute(route);
      return;
    }
    window.history.pushState({ packdexExplore: true, packdexCardReturn: true, packdexCardDestination: true }, "", buildExplorePath(route, window.location.pathname));
    setCardDestinationOverlay(true);
  }

  function openPokemonFromInspect(id) {
    openCardDestination({ kind: "pokemon", id });
  }

  useEffect(() => {
    if (!cardDestinationOverlay) return undefined;
    const handleCardReturn = () => {
      if (!window.history.state?.packdexCardDestination) setCardDestinationOverlay(false);
    };
    window.addEventListener("popstate", handleCardReturn);
    return () => window.removeEventListener("popstate", handleCardReturn);
  }, [cardDestinationOverlay]);

  async function loadExploreSpeciesForCard(card, set) {
    const { catalogCards, speciesById } = await import("./explore/exploreData.js");
    const entry = catalogCards.find((candidate) => candidate.set.id === set?.id && String(candidate.card.id) === String(card?.id));
    return (entry?.speciesIds || []).map((id) => speciesById.get(id)).filter(Boolean);
  }

  function openWishlist() {
    setActiveTab("wishlist");
    window.requestAnimationFrame(() => screenContentRef.current?.scrollTo({ top: wishlistScrollRef.current, behavior: "auto" }));
  }

  function leaveWishlist() {
    wishlistScrollRef.current = screenContentRef.current?.scrollTop || 0;
    setActiveTab("profile");
    scrollScreenToTop();
  }

  function selectCollectionSet(set, source = "collection") {
    if (!set?.id) {
      setSelectedCollectionSetId("");
      setCollectionReturnSource("collection");
      scrollScreenToTop();
      return;
    }

    setCollectionReturnSource(source);
    setSelectedCollectionSetId(set.id);
    scrollScreenToTop();
  }

  function updateCollectionEraFilter(nextEra) {
    const normalizedEra = nextEra || "All Eras";

    setCollectionEraFilter(normalizedEra);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(COLLECTION_ERA_FILTER_KEY, normalizedEra);
    }
  }

  function viewSetCollection(set) {
    selectCollectionSet(set, "open");
    setActiveTab("collection");
    scrollScreenToTop();
  }

  function viewWishlistSet(set) {
    wishlistScrollRef.current = screenContentRef.current?.scrollTop || 0;
    selectCollectionSet(set, "wishlist");
    setActiveTab("collection");
  }

  function returnFromCollectionSet() {
    if (collectionReturnSource === "wishlist") {
      setSelectedCollectionSetId("");
      setCollectionReturnSource("collection");
      openWishlist();
      return;
    }

    if (collectionReturnSource === "open") {
      setActiveTab("open");
      setSelectedCollectionSetId("");
      setCollectionReturnSource("collection");
      scrollScreenToTop();
      return;
    }

    selectCollectionSet(null);
  }

  function setAuthModeClean(nextMode) {
    setAuthMode(nextMode);
    setAuthPassword("");
    setAuthConfirmPassword("");
    setTurnstileToken("");
    setTurnstileMessage("");
    setAuthMessage("");
  }

  function openAuthProfile(nextMode = "login") {
    if (onboardingStep) resetOnboardingScroll();
    setAuthModeClean(nextMode);
    setIsAuthPanelOpen(true);
    setActiveTab("profile");
    scrollScreenToTop();
  }

  function closeAuthProfile() {
    setIsAuthPanelOpen(false);
    setAuthMessage("");
    setAuthPassword("");
    setAuthConfirmPassword("");
    setTurnstileToken("");
    setTurnstileMessage("");
  }

  function maybeShowWelcomeDisclaimer() {
    if (localTradeLab || hasSeenDisclaimer()) return;

    setIsWelcomeDisclaimerOpen(true);
  }

  function clearAccountScopedState() {
    const previousUserId = currentUserRef.current?.id || lastAccountScopedUserIdRef.current;
    accountStateLoadGenerationRef.current++;
    accountLoadPromisesRef.current.clear();
    currentUserRef.current = null;
    if (previousUserId) cancelPendingCloudPullSync(previousUserId);
    if (previousUserId) clearAchievementCheckScheduler(previousUserId);
    clearCachedSupabaseUser(supabase);
    accountLoadedAtRef.current.clear();
    setUser(null);
    setCollection(loadCollection());
    setStats({ ...EMPTY_STATS, packsOpened: loadGuestLifetimePacks() });
    setBinders(loadBinders());
    setSelectedCollectionSetId("");
    setCollectionReturnSource("collection");
    setEstimatedCollectionValue(0);
    setIsValueLoading(false);
    setWelcomeRewardStatus(null);
    setIsWelcomeRewardModalOpen(false);
    setWelcomeRewardError("");
    setAchievements([]);
    setAchievementProgress([]);
    setIsAchievementsLoading(false);
    setAchievementToastQueue([]);
    setActiveAchievementToast(null);
    setWishlistEntries([]);
    setWishlistStatus("idle");
    setWishlistError("");
    setWishlistPendingKeys(new Set());
    setWishlistMessage(null);
    achievementCacheByUserIdRef.current.clear();
    lastAchievementsLoadedUserIdRef.current = "";
    lastAccountScopedUserIdRef.current = "";
    if (!(onboardingTestMode && onboardingDevScenario.cardPreview)) {
      setInspectedCard(null);
    }
  }

  async function refreshWishlist(currentUser = user) {
    if (!currentUser?.id || !supabase) return [];
    const current = inventoryGuard(currentUser.id);
    setWishlistStatus("loading");
    setWishlistError("");
    try {
      const entries = await loadWishlist(supabase, currentUser.id);
      if (!current()) return [];
      setWishlistEntries(entries);
      setWishlistStatus("ready");
      return entries;
    } catch (error) {
      if (!current()) return [];
      console.warn("Unable to load mobile wishlist", error);
      setWishlistError("Unable to load your wishlist.");
      setWishlistStatus("error");
      return [];
    }
  }

  async function toggleWishlistCard(set, card, forceRemove = false) {
    if (!user?.id || (!supabase && !localTradeLab)) {
      setWishlistMessage({ key: getWishlistKey(set?.id, card?.id), text: "Log in to use your wishlist.", isError: true });
      return;
    }
    if (!resolveCatalogWishlistItem(set?.id, card?.id)) {
      setWishlistMessage({ key: getWishlistKey(set?.id, card?.id), text: "This card is unavailable.", isError: true });
      return;
    }
    const key = getWishlistKey(set.id, card.id);
    if (wishlistPendingKeys.has(key)) return;
    const currentAccount = accountGuard(user.id);
    const inventoryCurrent = inventoryGuard(user.id);
    const wasWishlisted = wishlistEntries.some((entry) => getWishlistKey(entry.setId, entry.cardId) === key);
    const shouldRemove = forceRemove || wasWishlisted;
    const previous = wishlistEntries;
    setWishlistPendingKeys((current) => new Set(current).add(key));
    setWishlistMessage(null);
    setWishlistEntries((current) => shouldRemove
      ? current.filter((entry) => getWishlistKey(entry.setId, entry.cardId) !== key)
      : [...current, { setId: set.id, cardId: String(card.id), createdAt: new Date().toISOString() }]);
    try {
      if (localTradeLab) await labRequest("wish", { setId: set.id, cardId: String(card.id), add: !shouldRemove });
      else if (shouldRemove) await removeWishlistCard(supabase, user.id, set.id, card.id);
      else await addWishlistCard(supabase, user.id, set.id, card.id);
      if (!localTradeLab && !inventoryCurrent()) return;
      setWishlistMessage({ key, text: shouldRemove ? "Removed from wishlist." : "Added to wishlist.", isError: false });
    } catch (error) {
      if (!localTradeLab && !inventoryCurrent()) return;
      console.warn("Unable to update mobile wishlist", error);
      setWishlistEntries(previous);
      setWishlistMessage({ key, text: "Wishlist update failed. Please try again.", isError: true });
    } finally {
      if (localTradeLab || currentAccount()) {
        setWishlistPendingKeys((current) => { const next = new Set(current); next.delete(key); return next; });
      }
    }
  }

  async function loadUserAchievements(currentUser = user) {
    if (!currentUser?.id) return [];

    const current = accountGuard(currentUser.id);
    setIsAchievementsLoading(true);
    try {
      const cloudAchievements = await loadCurrentUserAchievements(currentUser.id);
      if (!current()) return [];

      achievementCacheByUserIdRef.current.set(currentUser.id, cloudAchievements);
      lastAchievementsLoadedUserIdRef.current = currentUser.id;
      setAchievements(cloudAchievements);
      return cloudAchievements;
    } catch (error) {
      console.warn("Unable to load mobile achievements", {
        userId: currentUser.id,
        error,
      });
      return [];
    } finally {
      if (current()) setIsAchievementsLoading(false);
    }
  }

  async function loadUserAchievementProgress(currentUser = user, progression = stats) {
    if (!currentUser?.id) {
      setAchievementProgress([]);
      return [];
    }

    try {
      const reconciliation = await reconcileCurrentUserAchievements(currentUser.id, {
        progression,
        client: supabase,
      });
      const cloudProgress = reconciliation?.progress || [];
      setAchievementProgress(cloudProgress);
      return cloudProgress;
    } catch (error) {
      console.warn("Unable to load mobile achievement progress", {
        userId: currentUser.id,
        error,
      });
      setAchievementProgress([]);
      return [];
    }
  }

  function enqueueAchievementUnlocks(awardedRows = []) {
    const queuedToasts = (awardedRows || [])
      .map((row) => {
        const achievementId = row?.achievementId || row?.achievement_id;
        const catalogAchievement = MOBILE_ACHIEVEMENTS.find((achievement) => achievement.id === achievementId);

        if (!achievementId || !catalogAchievement) return null;

        return {
          id: achievementId,
          key: `${achievementId}:${row?.awardKey || row?.award_key || row?.id || row?.awardedAt || Date.now()}`,
          title: catalogAchievement.title,
          iconKey: row?.metadata?.icon_key || catalogAchievement.icon_key || "trophy",
        };
      })
      .filter(Boolean);

    if (queuedToasts.length > 0) {
      setAchievementToastQueue((currentQueue) => [...currentQueue, ...queuedToasts]);
    }
  }

  function mergeAwardedAchievements(currentUser, awardedRows = []) {
    if (!currentUser?.id || awardedRows.length === 0) return;

    const hasCompleteCache =
      lastAchievementsLoadedUserIdRef.current === currentUser.id &&
      achievementCacheByUserIdRef.current.has(currentUser.id);
    if (!hasCompleteCache) return;

    const mergedAchievements = mergeUserAchievementRows(
      achievementCacheByUserIdRef.current.get(currentUser.id),
      awardedRows
    );
    achievementCacheByUserIdRef.current.set(currentUser.id, mergedAchievements);
    setAchievements(mergedAchievements);
  }

  async function performAccountScopedStateLoad(currentUser) {
    if (!currentUser?.id) {
      clearAccountScopedState();
      return;
    }

    const isSameAccount = lastAccountScopedUserIdRef.current === currentUser.id;
    if (lastAccountScopedUserIdRef.current && !isSameAccount) clearAccountScopedState();
    lastAccountScopedUserIdRef.current = currentUser.id;
    const current = accountGuard(currentUser.id);
    const inventoryCurrent = inventoryGuard(currentUser.id);

    const localPendingCollection = mergePendingCloudPullsIntoCollection({}, currentUser.id);
    setUser(currentUser);
    if (!isSameAccount) setCollection(localPendingCollection);

    let pendingSyncResult = null;
    try {
      pendingSyncResult = await syncPendingCloudPulls(currentUser.id);
    } catch (error) {
      console.warn("Pending mobile collection pulls remain queued for retry", {
        userId: currentUser.id,
        error,
      });
    }

    if (!current()) return false;
    let mergedCollection = localPendingCollection;
    let collectionLoaded = false;
    try {
      const cloudCollection = await loadCloudCollection({ expectedUserId: currentUser.id });
      mergedCollection = mergePendingCloudPullsIntoCollection(cloudCollection, currentUser.id);
      collectionLoaded = true;
    } catch (error) {
      console.warn("Unable to load mobile cloud collection; keeping the current collection", {
        userId: currentUser.id,
        error,
      });
      if (isSameAccount) return false;
    }

    if (!current()) return false;
    let persistedBinders = [];
    try {
      persistedBinders = await loadPersistedBinders(currentUser.id);
    } catch (error) {
      console.warn("Unable to load mobile cloud binders", {
        userId: currentUser.id,
        error,
      });
    }

    if (!current()) return false;
    const mergedCardCount = Object.values(mergedCollection).reduce(
      (total, setCollection) => total + Object.values(setCollection || {}).reduce((setTotal, entry) => setTotal + Number(entry?.count || 0), 0),
      0
    );
    const pendingPulls = getPendingCloudPulls(currentUser.id);
    const legacyPendingPackCount = pendingPulls.filter(
      (pull) =>
        pull?.expectedPacksOpened === null ||
        pull?.expectedPacksOpened === undefined ||
        !Number.isFinite(Number(pull.expectedPacksOpened))
    ).length;
    const expectedPendingPackCount = pendingPulls.reduce(
      (maximum, pull) =>
        pull?.expectedPacksOpened !== null &&
        pull?.expectedPacksOpened !== undefined &&
        Number.isFinite(Number(pull.expectedPacksOpened))
          ? Math.max(maximum, Number(pull.expectedPacksOpened))
          : maximum,
      0
    );
    let cloudStats = {
      packsOpened: Math.max(
        Number(pendingSyncResult?.stats?.packsOpened || 0),
        expectedPendingPackCount,
        legacyPendingPackCount
      ),
      totalCardsPulled: mergedCardCount,
    };
    try {
      const storedStats = await loadCloudProfileStats(currentUser.id, { totalCardsPulled: mergedCardCount });
      cloudStats = {
        ...storedStats,
        packsOpened: Math.max(
          Number(storedStats?.packsOpened || 0) + legacyPendingPackCount,
          expectedPendingPackCount,
          Number(pendingSyncResult?.stats?.packsOpened || 0)
        ),
      };
    } catch (error) {
      console.warn("Unable to load mobile cloud stats; using durable local totals", {
        userId: currentUser.id,
        error,
      });
    }

    if (!current()) return false;
    const cachedAchievements = achievementCacheByUserIdRef.current.get(currentUser.id);
    const shouldLoadAchievements = lastAchievementsLoadedUserIdRef.current !== currentUser.id || !cachedAchievements;

    if (cachedAchievements) {
      setAchievements(cachedAchievements);
      setIsAchievementsLoading(false);
    }

    if (shouldLoadAchievements) {
      try {
        await loadUserAchievements(currentUser);
      } catch (error) {
        console.warn("Unable to load mobile achievements", {
          userId: currentUser.id,
          error,
        });
        if (current() && !cachedAchievements) setAchievements([]);
      }
    }

    if (!current()) return false;
    if (inventoryCurrent()) {
      if (collectionLoaded) setCollection(mergedCollection);
      refreshWishlist(currentUser);
    }
    setStats(cloudStats || EMPTY_STATS);
    setBinders(persistedBinders);
    return collectionLoaded;
  }

  function loadAccountScopedState(currentUser, { force = false } = {}) {
    if (!currentUser?.id) {
      clearAccountScopedState();
      return Promise.resolve();
    }

    const userId = currentUser.id;
    const existing = accountLoadPromisesRef.current.get(userId);
    if (existing) return existing;
    const loadedAt = accountLoadedAtRef.current.get(userId) || 0;
    if (!force && lastAccountScopedUserIdRef.current === userId && Date.now() - loadedAt < ACCOUNT_STATE_FRESH_MS) {
      setUser(currentUser);
      return Promise.resolve();
    }

    countDevRequest("loadAccountScopedState");
    accountLoadedAtRef.current.delete(userId);
    const promise = performAccountScopedStateLoad(currentUser)
      .then(loaded => {
        if (loaded && accountLoadPromisesRef.current.get(userId) === promise) {
          accountLoadedAtRef.current.set(userId, Date.now());
        }
      })
      .finally(() => {
        if (accountLoadPromisesRef.current.get(userId) === promise) accountLoadPromisesRef.current.delete(userId);
      });
    accountLoadPromisesRef.current.set(userId, promise);
    return promise;
  }

  useEffect(() => () => {
    stopPackSound();
    clearRevealTimers();
    finishActiveRevealCycle();
  }, []);

  useEffect(() => {
    if (!bootstrapSet || bootstrapPack.length === 0 || restoredTutorial.cards.length > 0) return;
    preparePackImages(bootstrapPack, bootstrapSet);
  }, []);

  useEffect(() => {
    if (!restoredTutorial.set || restoredTutorial.cards.length === 0) return;
    if (!["pack", "collection", "pokemon", "explore", "community"].includes(initialOnboardingState?.step)) return;
    preparePackImages(restoredTutorial.cards, restoredTutorial.set);
    if (initialOnboardingState?.step === "pack") {
      setActiveTab("open");
      if (onboardingDevSummary) {
        finishActiveRevealCycle();
        showCompletedPackSummary();
        setRevealedCount(restoredTutorial.cards.length);
      } else {
        setPackStage("revealing");
        setRevealedCount(0);
        startRevealCycle(restoredTutorial.cards, restoredTutorial.set, { style: "automatic" });
      }
    }
  }, []);

  useEffect(() => {
    if (onboardingStep !== "explore" || !onboardingPokemon?.id) return;
    const destination = buildExplorePath({ kind: "pokemon", id: onboardingPokemon.id }, window.location.pathname);
    if (window.location.pathname === destination) return;
    window.history.replaceState({ packdexExplore: true }, "", `${destination}${window.location.search}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [onboardingPokemon?.id, onboardingStep]);

  useEffect(() => {
    // The tutorial goes straight from the picker to the reveal, skipping the ready screen.
    if (onboardingStep === "choose-set") preloadPackSound();
    if (onboardingStep) resetOnboardingScroll();
  }, [onboardingStep]);

  useEffect(() => {
    if (onboardingStep !== "community") return undefined;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const forceFailedStats = ["empty", "failure"].includes(onboardingDevScenario.stats);
    const forceLoadingStats = onboardingDevScenario.stats === "loading";
    const useDevPreview = import.meta.env.DEV && !forceFailedStats && !forceLoadingStats && params.get("statsPreview") === "1";
    if (forceFailedStats) {
      setOnboardingStats(null);
      setIsOnboardingStatsLoading(false);
      return () => { active = false; };
    }
    if (forceLoadingStats) {
      setOnboardingStats(null);
      setIsOnboardingStatsLoading(true);
      return () => { active = false; };
    }
    setIsOnboardingStatsLoading(true);
    setOnboardingStats(null);
    if (useDevPreview) {
      setOnboardingStats({
        packsOpened: 1284,
        cardsPulled: 12840,
        popularSetName: tutorialSets[0]?.name || "Pitch Black",
      });
      setIsOnboardingStatsLoading(false);
      return () => { active = false; };
    }
    getPublicPackDexStats()
      .then((nextStats) => {
        if (!active) return;
        const popularSetName = sets.find((set) => set.id === nextStats?.popularSetId)?.name || "";
        setOnboardingStats(nextStats ? { ...nextStats, popularSetName } : null);
        setIsOnboardingStatsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setOnboardingStats(null);
        setIsOnboardingStatsLoading(false);
      });
    return () => { active = false; };
  }, [onboardingDevScenario.stats, onboardingStep, tutorialSets]);

  useEffect(() => {
    if (!onboardingDevScenario.cardPreview || onboardingCardPreviewOpenedRef.current) return;
    if (authValidationState === "validating") return;
    if (onboardingDevRequestedStep === "summary" && onboardingStep !== "pack") return;
    if (onboardingDevRequestedStep === "collection" && onboardingStep !== "collection") return;
    if (!["collection", "pack"].includes(onboardingStep) || !selectedSet || !pack[0]) return;
    if (onboardingStep === "pack" && packStage !== "summary") return;
    onboardingCardPreviewOpenedRef.current = true;
    inspectCard(pack[0], selectedSet, {
      origin: onboardingStep === "pack" ? "onboarding-summary" : "onboarding-collection",
    });
  }, [authValidationState, onboardingDevRequestedStep, onboardingDevScenario.cardPreview, onboardingStep, pack, packStage, selectedSet]);


  useEffect(() => {
    if (!user?.id || !supabase) {
      setEstimatedCollectionValue(0);
      setIsValueLoading(false);
      return undefined;
    }

    if (ownedCards.length === 0) {
      setEstimatedCollectionValue(0);
      setIsValueLoading(false);
      return undefined;
    }

    const valueCacheKey = [
      user.id,
      ...ownedCards
        .map((item) => `${item.set.id}:${item.card.id || item.card.number || item.card.name}:${item.count}`)
        .sort(),
    ].join("|");
    const cachedValue = collectionValueCacheRef.current.get(valueCacheKey);

    if (cachedValue) {
      setEstimatedCollectionValue(cachedValue.totalValue);
      setPriceMapsBySet((current) => ({ ...current, ...cachedValue.priceMapsBySet }));
      setIsValueLoading(false);
      return undefined;
    }

    if (activeTab !== "collection" && activeTab !== "value" && activeTab !== "profile") return undefined;
    let cancelled = false;

    async function loadCollectionValue() {
      setIsValueLoading(true);
      try {
        const result = await loadCardPricesForCollection(supabase, ownedCards);

        if (cancelled) return;

        const nextPriceMapsBySet = result.priceMapsBySet || {};

        setPriceMapsBySet((current) => {
          const next = { ...current };
          Object.entries(nextPriceMapsBySet).forEach(([setId, priceMap]) => {
            next[setId] = priceMap;
            cardIdLoadedSetValueIdsRef.current.add(setId);
          });
          return next;
        });
        const nextTotalValue = Number(result.totalValue || 0);
        collectionValueCacheRef.current.set(valueCacheKey, {
          totalValue: nextTotalValue,
          priceMapsBySet: nextPriceMapsBySet,
        });
        setEstimatedCollectionValue(nextTotalValue);
      } catch (error) {
        console.error("[PackDex prices] Unable to load mobile collection value; using fallback value", error);
        if (!cancelled) setEstimatedCollectionValue(0);
      } finally {
        if (!cancelled) {
          setIsValueLoading(false);
        }
      }
    }

    loadCollectionValue();

    return () => {
      cancelled = true;
    };
  }, [activeTab, ownedCards, user?.id]);
  useEffect(() => {
    const idsToLoad = [selectedSet?.id, selectedCollectionSetId]
      .filter(Boolean)
      .filter((setId, index, list) => list.indexOf(setId) === index)
      .filter((setId) => !SETS_WITHOUT_MARKET_PRICE_DATA.has(setId))
      .filter((setId) => !completePriceSetIdsRef.current.has(setId) && !loadingPriceSetIdsRef.current.has(setId));

    if (!supabase || idsToLoad.length === 0) return undefined;

    let cancelled = false;

    async function loadCurrentSetPriceMaps() {
      idsToLoad.forEach((setId) => loadingPriceSetIdsRef.current.add(setId));
      setFullSetPriceStatusBySet((current) => ({
        ...current,
        ...Object.fromEntries(idsToLoad.map((setId) => [setId, "loading"])),
      }));
      const entries = await Promise.allSettled(idsToLoad.map(async (setId) => [setId, await loadCardPricesForSet(supabase, setId)]));

      idsToLoad.forEach((setId) => loadingPriceSetIdsRef.current.delete(setId));
      entries.forEach((entry) => {
        if (entry.status === "fulfilled") completePriceSetIdsRef.current.add(entry.value[0]);
      });
      if (cancelled) return;

      setFullSetPriceMapsBySet((current) => {
        const next = { ...current };
        entries.forEach((entry) => {
          if (entry.status !== "fulfilled") return;
          const [setId, priceMap] = entry.value;
          next[setId] = priceMap;
        });
        return next;
      });
      setFullSetPriceStatusBySet((current) => {
        const next = { ...current };
        entries.forEach((entry, index) => {
          const setId = entry.status === "fulfilled" ? entry.value[0] : idsToLoad[index];
          next[setId] = entry.status === "fulfilled" ? "loaded" : "error";
        });
        return next;
      });
    }

    loadCurrentSetPriceMaps().catch((error) => {
      console.warn("Unable to load selected set cached prices", {
        setIds: idsToLoad,
        error,
      });
      idsToLoad.forEach((setId) => loadingPriceSetIdsRef.current.delete(setId));
    });

    return () => { cancelled = true; };
  }, [selectedCollectionSetId, selectedSet?.id]);

  useEffect(() => {
    const shouldPausePreload = Boolean(
      isValueLoading ||
        loadingMessage ||
        isAuthSubmitting ||
        packStage === "revealing" ||
        packStage === "preloading"
    );

    if (shouldPausePreload) return undefined;

    const selectedCollectionSet = selectedCollectionSetId ? sets.find((set) => set.id === selectedCollectionSetId) : null;
    const candidateSets = [
      selectedSet,
      selectedCollectionSet,
      ...sortSetsByEra(sets),
    ]
      .filter(Boolean)
      .filter((set, index, list) => list.findIndex((candidate) => candidate.id === set.id) === index)
      .slice(0, PRELOAD_SET_LIMIT);

    const urls = [
      ...candidateSets.map((set) => getSetLogoUrl(set)),
    ].filter((url) => url && !preloadedAssetUrlsRef.current.has(url));

    if (urls.length === 0) return undefined;

    const idleHandle = scheduleIdleTask(() => {
      urls.forEach((url) => preloadedAssetUrlsRef.current.add(url));
      preloadImages(urls, { timeoutMs: 1200 }).catch(() => {});
    });

    return () => cancelIdleTask(idleHandle);
  }, [activeTab, isAuthSubmitting, isValueLoading, loadingMessage, packStage, selectedCollectionSetId, selectedSet?.id]);

  async function refreshWelcomeRewardStatus(currentUser, { autoOpen = false, force = false } = {}) {
    if (!currentUser?.id) {
      setWelcomeRewardStatus(null);
      setIsWelcomeRewardModalOpen(false);
      setWelcomeRewardError("");
      return null;
    }

    const current = accountGuard(currentUser.id);
    const status = await loadWelcomeRewardStatus(currentUser, { force });
    if (!current()) return null;

    setWelcomeRewardStatus(status);
    if (autoOpen && status.isEligible && status.isReady && !status.isClaimed && shownWelcomeRewardUserRef.current !== currentUser.id) {
      shownWelcomeRewardUserRef.current = currentUser.id;
      setSelectedWelcomeRewardSetId(WELCOME_REWARD_CHOICES[0]?.setId || "");
      setWelcomeRewardError("");
      setIsWelcomeRewardModalOpen(true);
    }

    return status;
  }

  async function refreshAuthSession({ initial = false, showLoading = false, autoOpenWelcomeReward = false } = {}) {
    if (authRefreshPromiseRef.current) return authRefreshPromiseRef.current;
    if (!supabase) {
      clearAccountScopedState();
      setAuthValidationState("guest");
      setLoadingMessage("");
      return null;
    }

    countDevRequest("refreshAuthSession");
    const validationAttempt = ++authValidationAttemptRef.current;
    if (initial) {
      if (!onboardingStepRef.current) setAuthValidationState("validating");
    }
    clearCachedSupabaseUser(supabase);
    if (initial) {
      setIsWelcomeRewardModalOpen(false);
      setWelcomeRewardStatus(null);
      setWelcomeRewardError("");
    }
    if (showLoading) setLoadingMessage("Loading account...");

    const promise = (async () => {
      let authenticatedUser = currentUserRef.current;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (validationAttempt !== authValidationAttemptRef.current) return null;
        if (error) throw error;
        const session = data.session || null;
        if (!session) {
          clearAccountScopedState();
          setAuthValidationState("guest");
          if (!manualOnboardingReplayRef.current && hasCompletedMobileOnboarding()) setOnboardingStep("");
          else if (mobileOnboardingEligible && !onboardingStep) setOnboardingStep(initialOnboardingState?.step || "welcome");
          return null;
        }

        const validation = await validateSupabaseIdentity(supabase, session);
        if (validationAttempt !== authValidationAttemptRef.current) return null;
        if (!validation.user) {
          clearAccountScopedState();
          setAuthValidationState("guest");
          return null;
        }

        const sessionUser = validation.user;
        authenticatedUser = sessionUser;
        setUser(sessionUser);
        setAuthValidationState("authenticated");
        setIsSignupVerificationOpen(false);
        setSignupVerificationEmail("");
        await withAsyncTimeout(loadAccountScopedState(sessionUser), {
          timeoutMs: ACCOUNT_HYDRATION_TIMEOUT_MS,
          label: "Account collection loading",
        });
        if (validationAttempt !== authValidationAttemptRef.current) return null;
        const accountOnboardingVersion = await loadAccountOnboardingVersion(sessionUser.id).catch(() => 0);
        if (validationAttempt !== authValidationAttemptRef.current) return null;
        if (!manualOnboardingReplayRef.current && accountOnboardingVersion >= MOBILE_ONBOARDING_VERSION) {
          markMobileOnboardingComplete();
          setOnboardingStep("");
        } else if (mobileOnboardingEligible && !manualOnboardingReplayRef.current && !hasCompletedMobileOnboarding() && !onboardingStep) {
          setOnboardingStep(initialOnboardingState?.step || "welcome");
        }
        await refreshWelcomeRewardStatus(sessionUser, { autoOpen: autoOpenWelcomeReward });
        if (validationAttempt !== authValidationAttemptRef.current) return null;
        setAuthValidationState("authenticated");
        return sessionUser;
      } catch (error) {
        console.warn("Unable to refresh mobile PackDex auth session", error);
        if (validationAttempt === authValidationAttemptRef.current) {
          if (authenticatedUser?.id) {
            setUser(authenticatedUser);
            setAuthValidationState("authenticated");
            return authenticatedUser;
          }
          clearAccountScopedState();
          setAuthValidationState("guest");
        }
        return null;
      } finally {
        if (validationAttempt === authValidationAttemptRef.current) setLoadingMessage("");
      }
    })().finally(() => {
      if (authRefreshPromiseRef.current === promise) authRefreshPromiseRef.current = null;
    });
    authRefreshPromiseRef.current = promise;
    return promise;
  }

  useEffect(() => {
    consumeOnboardingCompleteParam();
  }, []);

  useEffect(() => {
    if (!onboardingStep) maybeShowWelcomeDisclaimer();
  }, [onboardingStep]);

  useEffect(() => {
    revealStyleRef.current = revealStyle;
    saveRevealStyle(revealStyle);
  }, [revealStyle]);

  useEffect(() => {
    if (!wishlistMessage || wishlistMessage.isError) return undefined;
    const timer = window.setTimeout(() => setWishlistMessage(null), 1800);
    return () => window.clearTimeout(timer);
  }, [wishlistMessage]);

  useEffect(() => {
    if (activeAchievementToast || achievementToastQueue.length === 0) return;

    const [nextToast, ...remainingToasts] = achievementToastQueue;
    setActiveAchievementToast(nextToast);
    setAchievementToastQueue(remainingToasts);
  }, [activeAchievementToast, achievementToastQueue]);

  useEffect(() => {
    if (!activeAchievementToast) return undefined;

    const timer = window.setTimeout(() => {
      setActiveAchievementToast(null);
    }, ACHIEVEMENT_TOAST_AUTO_DISMISS_MS);

    return () => window.clearTimeout(timer);
  }, [activeAchievementToast]);

  useEffect(() => subscribeAchievementCheckResults(({ userId, result }) => {
    const currentUser = currentUserRef.current;
    if (!currentUser?.id || String(currentUser.id) !== String(userId)) return;
    enqueueAchievementUnlocks(result?.awarded);
    mergeAwardedAchievements(currentUser, result?.awarded || []);
  }), []);

  useEffect(() => {
    let mounted = true;

    if (localTradeLab) {
      refreshLab().catch(() => { if (mounted) window.location.replace("/"); })
        .finally(() => { if (mounted) finishInitialHydration(); });
      return () => { mounted = false; };
    }
    refreshAuthSession({ initial: true, showLoading: false })
      .then((currentUser) => mounted && resumePendingMobileOnboarding(currentUser))
      .finally(() => {
        if (!mounted) return;
        finishInitialHydration();
      });

    if (!supabase) {
      return () => {
        mounted = false;
      };
    }

    function refreshIfActive() {
      if (!mounted || document.visibilityState === "hidden") return;
      refreshAuthSession({ showLoading: false, autoOpenWelcomeReward: false })
        .then((currentUser) => mounted && resumePendingMobileOnboarding(currentUser));
    }

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user || null;
      const visibleUserId = String(currentUserRef.current?.id || lastAccountScopedUserIdRef.current || "");
      const nextUserId = String(nextUser?.id || "");

      // The explicit bootstrap above owns INITIAL_SESSION so the app only has one
      // first-launch hydration path and one branded loading transition.
      if (event === "INITIAL_SESSION") return;

      if (nextUser) {
        setIsSignupVerificationOpen(false);
        setSignupVerificationEmail("");
      }
      if (event === "SIGNED_OUT" || !nextUser) {
        authValidationAttemptRef.current += 1;
        authRefreshPromiseRef.current = null;
        clearAccountScopedState();
        setAuthValidationState("guest");
        setLoadingMessage("");
        return;
      }

      // Token refreshes, profile updates, and repeat same-account SIGNED_IN
      // notifications must not replace or unmount the active nested screen.
      if (visibleUserId && visibleUserId === nextUserId && event !== "PASSWORD_RECOVERY") {
        setUser(nextUser);
        setAuthValidationState("authenticated");
        return;
      }

      authValidationAttemptRef.current += 1;
      authRefreshPromiseRef.current = null;
      setAuthValidationState("validating");
      if (visibleUserId && visibleUserId !== nextUserId) clearAccountScopedState();
      window.setTimeout(() => {
        if (!mounted) return;
        refreshAuthSession({ showLoading: false, autoOpenWelcomeReward: false })
          .then((currentUser) => mounted && resumePendingMobileOnboarding(currentUser));
      }, 0);
    });

    function handleAuthStorage(event) {
      if (event.key !== null && !isSupabaseAuthStorageKey(supabase, event.key)) return;
      refreshIfActive();
    }

    window.addEventListener("focus", refreshIfActive);
    window.addEventListener("storage", handleAuthStorage);
    document.addEventListener("visibilitychange", refreshIfActive);

    return () => {
      mounted = false;
      window.removeEventListener("focus", refreshIfActive);
      window.removeEventListener("storage", handleAuthStorage);
      document.removeEventListener("visibilitychange", refreshIfActive);
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user?.id || authValidationState !== "authenticated") return undefined;

    let active = true;
    let nativeAppStateListener = null;

    async function retryPendingPulls() {
      if (!active || getPendingCloudPullCount(user.id) === 0) return;

      try {
        const syncResult = await syncPendingCloudPulls(user.id);
        if (!active || syncResult.saved === 0) return;

        if (syncResult.stats) setStats(syncResult.stats);

        try {
          const current = inventoryGuard(user.id);
          const refreshedCollection = await loadCloudCollection({ expectedUserId: user.id });
          if (active && current()) {
            setCollection(mergePendingCloudPullsIntoCollection(refreshedCollection, user.id));
          }
        } catch (error) {
          console.warn("Unable to refresh mobile collection after pending pull sync", error);
        }

      } catch (error) {
        console.warn("Pending mobile collection retry will remain queued", {
          userId: user.id,
          error,
        });
      }
    }

    function retryIfVisible() {
      if (document.visibilityState !== "hidden") retryPendingPulls();
    }

    window.addEventListener("online", retryPendingPulls);
    window.addEventListener("focus", retryIfVisible);
    document.addEventListener("visibilitychange", retryIfVisible);

    import("@capacitor/app")
      .then(({ App }) => App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) retryPendingPulls();
      }))
      .then((listener) => {
        if (!active) {
          listener.remove();
          return;
        }
        nativeAppStateListener = listener;
      })
      .catch(() => {});

    return () => {
      active = false;
      window.removeEventListener("online", retryPendingPulls);
      window.removeEventListener("focus", retryIfVisible);
      document.removeEventListener("visibilitychange", retryIfVisible);
      nativeAppStateListener?.remove();
    };
  }, [authValidationState, user?.id]);

  useEffect(() => {
    if (packStage !== "revealing" || pack.length === 0 || !packImagesReady) return undefined;

    const cycle = revealCycleRef.current;
    if (!cycle || cycle.phase !== "revealing") return undefined;

    const usesAutomaticReveal = onboardingStep === "pack" || activeRevealStyle === "automatic";
    if (!usesAutomaticReveal) return undefined;

    clearRevealTimers();
    const dealCompleteDelay = Math.max(0, (pack.length - 1) * CARD_DEAL_STAGGER_MS) + CARD_DEAL_ANIMATION_MS;
    const revealStartDelay = dealCompleteDelay + WAIT_AFTER_DEAL_MS;

    // Only schedule the next card after the current hit lands. Background
    // tabs can throttle both timers and frames, so a fixed end time can race.
    function advance(index) {
      setRevealedCount(index + 1);
      markCardRevealed(index, pack.length);
      const last = index === pack.length - 1;
      const resume = (afterSpotlight) => {
        if (last) {
          scheduleRevealTimer(cycle, () => {
            clearRevealTimers();
            finishActiveRevealCycle();
            showCompletedPackSummary();
          }, SUMMARY_AFTER_LAST_CARD_MS + (afterSpotlight ? 0 : CARD_FLIP_ANIMATION_MS));
          return;
        }
        const gap = getMobileRevealDelay(index + 1, pack.length) - getMobileRevealDelay(index, pack.length);
        scheduleRevealTimer(cycle, () => advance(index + 1), afterSpotlight ? 180 : gap);
      };
      if (!startSpotlight(cycle, index, revealPlan[index], () => resume(true))) {
        playPackSound("flip", { gain: .54 });
        resume(false);
      }
    }
    scheduleRevealTimer(cycle, () => advance(0), revealStartDelay);
    return () => {
      clearRevealTimers();
    };
  }, [activeRevealStyle, onboardingStep, pack, packImagesReady, packStage, selectedSet, revealPlan]);

  function startSpotlight(cycle, index, effect, resume) {
    if (effect !== "focus" && effect !== "quick") return false;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    const source = revealGridRef.current?.children[index];
    if (!source || !source.querySelector(".reveal-card-face img")?.naturalWidth) return false;

    const speed = effect === "quick" ? 1.55 : 1;
    playPackSound("tap", { rate: speed, gain: .95 });
    revealAnimationLockRef.current = true;
    setRevealAnimationRunning(true);
    const finish = () => {
      if (revealCycleRef.current !== cycle || cycle.phase !== "revealing" || cycle.finishSpotlight !== finish) return;
      cycle.finishSpotlight = null;
      clearRevealTimers();
      setSpotlight(null);
      revealAnimationLockRef.current = false;
      setRevealAnimationRunning(false);
      resume();
    };
    cycle.finishSpotlight = finish;
    setSpotlight({ index, source, speed, finish });
    // Recover if the browser suspends requestAnimationFrame mid-reveal.
    scheduleRevealTimer(cycle, finish, GOLDEN_DURATION_MS / speed + 500);
    return true;
  }

  function persistSessionCollection(nextCollection) {
    if (!user) saveCollection(nextCollection);
    setCollection(nextCollection);
  }

  function changeRevealStyle(nextStyle) {
    const normalized = normalizeRevealStyle(nextStyle);
    revealStyleRef.current = normalized;
    setRevealStyle(normalized);
    saveRevealStyle(normalized);
    return packStage !== "revealing" || normalized === activeRevealStyle;
  }

  function resetRevealInteractionState() {
    setSpotlight(null);
    setFinale(null);
    const emptyReveals = new Set();
    revealedCardIndexesRef.current = emptyReveals;
    swipeDismissedCountRef.current = 0;
    revealAnimationLockRef.current = false;
    lastTapRevealTimestampRef.current = Number.NEGATIVE_INFINITY;
    setRevealedCardIndexes(emptyReveals);
    setSwipeDismissedCount(0);
    setRevealAnimationRunning(false);
  }

  function showCompletedPackSummary() {
    const cycle = revealCycleRef.current;
    if (cycle?.completionClaimed) return;
    if (cycle) cycle.completionClaimed = true;
    // All cards are revealed. Queue the pack now in case the player closes
    // the page during the wave. Only the results screen waits for the effect.
    startPackPersistence(pack, selectedSet);
    const finish = () => {
      if (revealCycleRef.current !== cycle || cycle?.summaryShown) return;
      if (cycle) cycle.summaryShown = true;
      setFinale(null);
      packOpeningOperationRef.current = false;
      openAnotherLockRef.current = false;
      setIsOpenAnotherLocked(false);
      setPackStage("summary");
    };
    if (isFullGodPack(pack) && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setFinale({ finish });
    } else {
      finish();
    }
  }

  function markCardRevealed(index, totalCards = pack.length) {
    const result = revealCardAtIndex(revealedCardIndexesRef.current, index, totalCards);
    if (!result.changed) return result;
    revealedCardIndexesRef.current = result.revealedIndexes;
    setRevealedCardIndexes(result.revealedIndexes);
    return result;
  }

  function openPack(set) {
    if (!set || isRetiredSet(set)) return;
    if (packOpeningOperationRef.current || packSavePendingRef.current) return;

    const nextPack = generatePack(set);
    ensurePackOpenClientEventId(nextPack, set.id);

    preparePackImages(nextPack, set);
    setCollectionReturnSource("collection");
    setSelectedSet(set);
    setPack(nextPack);
    setPackInstanceId((current) => current + 1);
    setPackStage("ready");
    setRevealedCount(0);
    resetRevealInteractionState();
    setNewPullKeys(new Set());
    setHasSavedCurrentPack(false);
    setPackSaveMessage("");
    savedPackKeyRef.current = "";
    scrollScreenToTop();
  }

  function getPackSaveKey(cards, set) {
    return ensurePackOpenClientEventId(cards, set.id);
  }

  function startRevealCycle(cards, set, { style = revealStyleRef.current } = {}) {
    clearRevealTimers();
    finishActiveRevealCycle();
    resetRevealInteractionState();
    const normalizedStyle = normalizeRevealStyle(style);
    stopPackSound();
    unlockPackSound();
    playPackSound("foil", { gain: normalizedStyle === "swipe" ? .46 : .72 });
    setActiveRevealStyle(normalizedStyle);
    revealCycleCounterRef.current += 1;
    const cycle = {
      id: [revealCycleCounterRef.current, getPackSaveKey(cards, set)].join(":"),
      phase: "revealing",
      completionClaimed: false,
    };
    revealCycleRef.current = cycle;

    if (normalizedStyle === "swipe" && cards.length > 0) {
      markCardRevealed(0, cards.length);
      setRevealedCount(1);
    }
  }

  function finishActiveRevealCycle() {
    if (revealCycleRef.current) revealCycleRef.current.phase = "closed";
  }

  function finishInteractiveCardAnimation(cycle, callback, delay) {
    scheduleRevealTimer(cycle, () => {
      revealAnimationLockRef.current = false;
      setRevealAnimationRunning(false);
      callback?.();
    }, delay);
  }

  function revealTappedCard(index, inputTimestamp = performance.now()) {
    const cycle = revealCycleRef.current;
    if (
      packStage !== "revealing" ||
      activeRevealStyle !== "tap" ||
      !packImagesReady ||
      revealAnimationLockRef.current ||
      cycle?.phase !== "revealing"
    ) return false;

    if (revealedCardIndexesRef.current.has(index)) return false;
    const inputClaim = claimTapRevealInput(lastTapRevealTimestampRef.current, inputTimestamp);
    if (!inputClaim.accepted) return false;
    lastTapRevealTimestampRef.current = inputClaim.timestamp;
    unlockPackSound();

    const result = markCardRevealed(index, pack.length);
    if (!result.changed) return false;

    const effect = pack.isGodPack
      ? buildRevealPlan(pack, selectedSet, result.revealedIndexes)[index]
      : revealPlan[index];
    const complete = () => {
      finishActiveRevealCycle();
      setRevealedCount(pack.length);
      showCompletedPackSummary();
    };
    if (startSpotlight(cycle, index, effect, () => {
      if (result.isComplete) scheduleRevealTimer(cycle, complete, SUMMARY_AFTER_LAST_CARD_MS);
    })) return true;
    playPackSound("flip", { gain: .64 });
    if (!result.isComplete) return true;

    revealAnimationLockRef.current = true;
    setRevealAnimationRunning(true);
    const animationDuration = CARD_FLIP_ANIMATION_MS + (index === pack.length - 1 ? 140 : 0);
    finishInteractiveCardAnimation(cycle, complete, animationDuration + SUMMARY_AFTER_LAST_CARD_MS);
    return true;
  }

  // The next card can be seen under a drag. Only a completed dismissal
  // advances this index, so cancelled drags never start a cue.
  useEffect(() => {
    if (activeRevealStyle !== "swipe" || onboardingStep === "pack" ||
        packStage !== "revealing" || !packImagesReady || !pack.length) return;
    const cycle = revealCycleRef.current;
    if (cycle?.phase !== "revealing" || cycle.soundedSlot === swipeDismissedCount) return;
    cycle.soundedSlot = swipeDismissedCount;
    if (revealPlan[swipeDismissedCount] !== "normal") playPackSound("swipe");
    else if (swipeDismissedCount > 0) playPackSound("flip", { gain: .64 });
  }, [packStage, activeRevealStyle, onboardingStep, packImagesReady, pack, swipeDismissedCount, revealPlan]);

  function dismissSwipeCard(index) {
    const cycle = revealCycleRef.current;
    if (
      packStage !== "revealing" ||
      activeRevealStyle !== "swipe" ||
      index !== swipeDismissedCountRef.current ||
      !revealedCardIndexesRef.current.has(index) ||
      revealAnimationLockRef.current ||
      cycle?.phase !== "revealing"
    ) return false;

    revealAnimationLockRef.current = true;
    setRevealAnimationRunning(true);
    if (index === pack.length - 1) {
      finishActiveRevealCycle();
      setRevealedCount(pack.length);
      showCompletedPackSummary();
      revealAnimationLockRef.current = false;
      setRevealAnimationRunning(false);
      return true;
    }

    const nextIndex = index + 1;
    const nextReveal = markCardRevealed(nextIndex, pack.length);
    if (!nextReveal.changed) {
      revealAnimationLockRef.current = false;
      setRevealAnimationRunning(false);
      return false;
    }
    swipeDismissedCountRef.current = nextIndex;
    setSwipeDismissedCount(nextIndex);
    setRevealedCount(nextIndex + 1);
    revealAnimationLockRef.current = false;
    setRevealAnimationRunning(false);
    return true;
  }

  function scheduleRevealTimer(cycle, callback, delay) {
    if (!cycle || cycle.phase !== "revealing") return null;
    const timerId = window.setTimeout(() => {
      revealTimersRef.current = revealTimersRef.current.filter((timer) => timer !== timerId);
      if (revealCycleRef.current !== cycle || cycle.phase !== "revealing") return;
      callback();
    }, delay);
    revealTimersRef.current.push(timerId);
    return timerId;
  }

  async function preloadPackAssets(cards, set) {
    const cardUrls = cards.map((card) => getPackCardImageUrl(card, set));

    await preloadImages([getCardBackUrl(), ...cardUrls], { timeoutMs: 5000 });
  }

  function preparePackImages(cards, set) {
    const preloadId = packImagePreloadIdRef.current + 1;
    packImagePreloadIdRef.current = preloadId;
    setPackImagesReady(false);

    preloadPackAssets(cards, set).finally(() => {
      if (packImagePreloadIdRef.current === preloadId) setPackImagesReady(true);
    });
  }

  function clearRevealTimers() {
    revealTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    revealTimersRef.current = [];
  }

  async function saveRevealedPack(cards, set) {
    const saveKey = getPackSaveKey(cards, set);
    const persistence = claimPackPersistence(savedPackKeyRef.current, saveKey);

    if (!persistence.shouldPersist) return;

    savedPackKeyRef.current = persistence.saveKey;
    setHasSavedCurrentPack(true);

    const timestamp = Date.now();
    const nextNewPullKeys = new Set(
      cards
        .filter((card) => getCardCount(collection, card, set.id) <= 0)
        .map((card) => getCardKey(card, set.id))
    );
    const nextCollection = markCardsCollected(collection, cards, set.id, timestamp);
    let nextStats = {
      packsOpened: stats.packsOpened + 1,
      totalCardsPulled: stats.totalCardsPulled + cards.length,
    };

    setNewPullKeys(nextNewPullKeys);
    persistSessionCollection(nextCollection);
    if (!user) {
      nextStats = { ...nextStats, packsOpened: recordGuestCompletedPack() };
    }
    setStats(nextStats);

    if (user) {
      const clientEventId = ensurePackOpenClientEventId(cards, set.id);
      if (localTradeLab) {
        try {
          await labRequest("pull", { eventId: clientEventId, setId: set.id,
            cardIds: cards.filter(card => nextCollection[set.id]?.[card.id]).map(card => String(card.id)) });
          await refreshLab();
          if (!trades.unlocked) await trades.refresh();
        } catch { setPackSaveMessage("Local pack could not be saved. Reload to check your cards."); }
        return;
      }
      enqueuePendingCloudPull(cards, set.id, user.id, clientEventId, {
        createdAt: timestamp,
        expectedPacksOpened: nextStats.packsOpened,
      });

      const current = inventoryGuard(user.id);
      let syncResult = null;
      try {
        syncResult = await syncPendingCloudPulls(user.id);
      } catch (error) {
        console.warn("Mobile PackDex cloud save failed; durable pull remains queued", {
          setId: set.id,
          cardCount: cards.length,
          error,
        });
        return;
      }

      if (!current()) return;
      setStats(syncResult?.stats || nextStats);
      const rejectedCurrentPull = syncResult?.rejections?.find(
        (entry) => String(entry.clientEventId) === String(clientEventId)
      );
      if (rejectedCurrentPull) {
        setPackSaveMessage(rejectedCurrentPull.permanent
          ? "This pack could not be saved because the account request was rejected. Please sign in again before opening another pack."
          : "This pack is saved locally and will sync after the rate-limit window.");
        setCollection(rejectedCurrentPull.permanent
          ? collection
          : mergePendingCloudPullsIntoCollection(collection, user.id));
        setStats(rejectedCurrentPull.permanent ? stats : nextStats);

        try {
          const [cloudCollection, cloudStats] = await Promise.all([
            loadCloudCollection({ expectedUserId: user.id }),
            loadCloudProfileStats(user.id),
          ]);
          if (!current()) return;
          setCollection(mergePendingCloudPullsIntoCollection(cloudCollection, user.id));
          setStats(cloudStats);
        } catch (error) {
          console.warn("Unable to refresh mobile PackDex state after a rate-limited pack", {
            userId: user.id,
            error,
          });
        }
        return;
      }

      if (syncResult?.stats) {
        const eligiblePacks = Number(syncResult.stats.packsOpened || 0);
        setWelcomeRewardStatus((current) => current ? {
          ...current,
          eligiblePacks,
          targetPacks: 50,
          isReady: eligiblePacks >= 50,
        } : current);
      }

    }
  }

  function startPackPersistence(cards, set) {
    if (packSavePendingRef.current) return packSavePromiseRef.current;

    packSavePendingRef.current = true;
    setIsPackSavePending(true);
    const promise = Promise.resolve()
      .then(() => saveRevealedPack(cards, set))
      .catch((error) => {
        console.warn("Mobile PackDex pack persistence failed", {
          setId: set?.id,
          cardCount: cards?.length || 0,
          error,
        });
      })
      .finally(() => {
        if (packSavePromiseRef.current !== promise) return;
        packSavePendingRef.current = false;
        packSavePromiseRef.current = null;
        setIsPackSavePending(false);
      });
    packSavePromiseRef.current = promise;
    return promise;
  }

  function startReveal() {
    if (!selectedSet || pack.length === 0 || packStage !== "ready" || packOpeningOperationRef.current || packSavePendingRef.current) return;

    packOpeningOperationRef.current = true;
    beginReveal(pack, selectedSet);
  }

  function beginReveal(cards, set) {
    const nextActiveRevealStyle = normalizeRevealStyle(revealStyleRef.current);
    setRevealedCount(0);
    startRevealCycle(cards, set, { style: nextActiveRevealStyle });
    setPackStage("revealing");
  }

  function returnToSets() {
    stopPackSound();
    packImagePreloadIdRef.current += 1;
    setPackImagesReady(false);
    setPackStage("sets");
    setCollectionReturnSource("collection");
    setSelectedSet(null);
    setPack([]);
    setPackInstanceId((current) => current + 1);
    setRevealedCount(0);
    resetRevealInteractionState();
    setNewPullKeys(new Set());
    setHasSavedCurrentPack(false);
    setPackSaveMessage("");
    savedPackKeyRef.current = "";
    scrollScreenToTop();
  }

  function openAnotherPack() {
    if (openAnotherLockRef.current || packOpeningOperationRef.current || packSavePendingRef.current || packStage !== "summary") return;
    if (!selectedSet || isRetiredSet(selectedSet)) {
      returnToSets();
      return;
    }

    openAnotherLockRef.current = true;
    packOpeningOperationRef.current = true;
    setIsOpenAnotherLocked(true);

    const nextPack = generatePack(selectedSet);
    ensurePackOpenClientEventId(nextPack, selectedSet.id);

    preparePackImages(nextPack, selectedSet);
    setPack(nextPack);
    setPackInstanceId((current) => current + 1);
    setRevealedCount(0);
    setNewPullKeys(new Set());
    setHasSavedCurrentPack(false);
    setPackSaveMessage("");
    savedPackKeyRef.current = "";
    beginReveal(nextPack, selectedSet);
    scrollScreenToTop();
  }

  function inspectCard(card, set, context = {}) {
    setWishlistMessage(null);
    const origin = context.origin || activeTab;
    setInspectedCard({ card, set, origin, context: { ...context, origin, returnScroll: Number(screenContentRef.current?.scrollTop || 0) } });

    if (
      !isOnboardingCardPreview({ origin, context: { ...context, origin } }) &&
      supabase &&
      set?.id &&
      !SETS_WITHOUT_MARKET_PRICE_DATA.has(set.id) &&
      !loadingPriceSetIdsRef.current.has(set.id)
    ) {
      loadingPriceSetIdsRef.current.add(set.id);
      loadCardPricesForCards(supabase, set, [card])
        .then((priceMap) => {
          setPriceMapsBySet((current) => {
            const merged = new Map(current[set.id] || []);
            priceMap.forEach((value, key) => merged.set(key, value));
            return { ...current, [set.id]: merged };
          });
        })
        .catch((error) => {
          console.warn("[PackDex prices] Unable to load inspect card prices", {
            setId: set.id,
            setName: set.name,
            error,
          });
        })
        .finally(() => {
          loadingPriceSetIdsRef.current.delete(set.id);
        });
    }
  }

  function persistMobileBinderState(nextBinders, changedBinderId = "") {
    if (localTradeLab) {
      sessionStorage.setItem("pd-binders-" + user.id, JSON.stringify(nextBinders));
      return;
    }
    persistBindersForUser({
      userId: user?.id,
      binders: nextBinders,
      changedBinderId,
    }).catch((error) => {
      console.warn("Unable to save mobile binder", {
        userId: user?.id || "",
        binderId: changedBinderId,
        error,
      });
    });
  }

  function createCustomBinder(name, theme = "midnight") {
    const nextBinder = createBinder({ name, tag: "Custom Binder", theme });
    const nextBinders = [nextBinder, ...binders];

    setBinders(nextBinders);
    persistMobileBinderState(nextBinders, nextBinder.id);
  }

  function addCardsToCustomBinder(binderId, selections) {
    setBinders((currentBinders) => {
      const nextBinders = addCardsToBinder(currentBinders, binderId, selections);
      if (nextBinders !== currentBinders) persistMobileBinderState(nextBinders, binderId);
      return nextBinders;
    });
  }

  function replaceCustomBinderCards(binderId, cards) {
    setBinders((currentBinders) => {
      const nextBinders = replaceBinderCards(currentBinders, binderId, cards);
      persistMobileBinderState(nextBinders, binderId);
      return nextBinders;
    });
  }

  async function deleteBinder(binderId) {
    if (localTradeLab) {
      const next = binders.filter(binder => binder.id !== binderId);
      persistMobileBinderState(next);
      setBinders(next);
      return next;
    }
    const refreshedBinders = await deletePersistedBinder({
      userId: user?.id,
      binderId,
      binders,
    });

    setBinders(refreshedBinders);
    return refreshedBinders;
  }

  function importMasterSetBinder(set, name = "", theme = "midnight") {
    const existing = binders.find((binder) => binder.id === `master-set-${set.id}`);

    if (existing) return;

    const nextBinder = createMasterSetBinder(set, theme);

    if (!nextBinder) return;

    if (name.trim()) nextBinder.name = name.trim();

    const nextBinders = [nextBinder, ...binders];

    setBinders(nextBinders);
    persistMobileBinderState(nextBinders, nextBinder.id);
  }

  async function handleClaimWelcomeReward(choice) {
    if (!user?.id || !choice?.set || isClaimingWelcomeReward) return;
    unlockPackSound();

    const current = accountGuard(user.id);
    setIsClaimingWelcomeReward(true);
    setWelcomeRewardError("");
    setLoadingMessage("Opening welcome pack...");

    try {
      const result = await claimMobileWelcomeGodPack(choice.set.id, choice.forcedFormat);
      if (!current()) return;
      const rewardPack = result.cards;

      if (!rewardPack?.length || !rewardPack.isGodPack) {
        throw new Error("This God Pack is not available right now. Please choose another pack.");
      }

      const claimedStatus = result.rewardStatus || result.status || {
          isEligible: true,
          isClaimed: true,
          setId: choice.set.id,
          claimedAt: new Date().toISOString(),
        };
      setWelcomeRewardStatus(claimedStatus);
      cacheWelcomeRewardStatus(user.id, claimedStatus);
      if (result.stats) setStats(result.stats);

      try {
        const inventoryCurrent = inventoryGuard(user.id);
        const refreshedCollection = await loadCloudCollection({ expectedUserId: user.id });
        if (inventoryCurrent()) setCollection(mergePendingCloudPullsIntoCollection(refreshedCollection, user.id));
      } catch (collectionError) {
        console.warn("Unable to refresh collection after welcome reward claim", collectionError);
      }

      if (!current()) return;
      scheduleServerAchievementCheck(user.id, {
        progression: result.stats || {},
        reason: "durable_welcome_reward_claim",
        client: supabase,
      }).catch((achievementError) => {
        console.warn("Unable to sync achievements after welcome reward claim", {
          setId: choice.set.id,
          cardCount: rewardPack.length,
          error: achievementError,
        });
      });

      preparePackImages(rewardPack, choice.set);
      setIsWelcomeRewardModalOpen(false);
      setActiveTab("open");
      setSelectedSet(choice.set);
      setPack(rewardPack);
      setPackInstanceId((current) => current + 1);
      setRevealedCount(0);
      setNewPullKeys(new Set(rewardPack.map((card) => getCardKey(card, choice.set.id))));
      setHasSavedCurrentPack(true);
      savedPackKeyRef.current = getPackSaveKey(rewardPack, choice.set);
      startRevealCycle(rewardPack, choice.set);
      setPackStage("revealing");
      scrollScreenToTop();
    } catch (error) {
      console.warn("Mobile welcome reward claim failed", error);
      setWelcomeRewardError(error?.message || "Could not open your welcome reward. Please try again.");
    } finally {
      setIsClaimingWelcomeReward(false);
      setLoadingMessage("");
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (authRequestInFlightRef.current) return;
    setAuthMessage("");
    const isCreateMode = authMode === "signup";

    if (!supabase) {
      setAuthMessage("Supabase is not configured in this mobile app.");
      return;
    }

    if (authMode === "forgot") {
      if (!TURNSTILE_SITE_KEY) {
        setAuthMessage("Password reset verification is unavailable.");
        return;
      }

      if (!turnstileToken) {
        setAuthMessage("Please complete verification before requesting a reset link.");
        return;
      }

      authRequestInFlightRef.current = true;
      setIsAuthSubmitting(true);
      setLoadingMessage("Sending reset email...");

      try {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), {
          redirectTo: getMobileResetPasswordUrl(),
          captchaToken: turnstileToken,
        });

        if (resetError) {
          setAuthMessage("Unable to send a reset email. Please try again.");
          setTurnstileToken("");
          setTurnstileMessage("Verification reset. Please verify again.");
          return;
        }

        setAuthMessage("If an account exists for this email, we sent a reset link.");
        setTurnstileToken("");
        setTurnstileMessage("");
      } catch {
        setAuthMessage("Unable to send a reset email. Please check your connection and try again.");
        setTurnstileToken("");
        setTurnstileMessage("Verification reset. Please verify again.");
      } finally {
        authRequestInFlightRef.current = false;
        setIsAuthSubmitting(false);
        setLoadingMessage("");
      }

      return;
    }

    if (authPassword.length < 8) {
      setAuthMessage("Password must be at least 8 characters.");
      return;
    }

    if (isCreateMode && authPassword !== authConfirmPassword) {
      setAuthMessage("Passwords do not match.");
      return;
    }

    if (isCreateMode && !TURNSTILE_SITE_KEY) {
      setAuthMessage("Turnstile is not configured. Add VITE_TURNSTILE_SITE_KEY to mobile-app/.env.");
      return;
    }

    if (isCreateMode && !turnstileToken) {
      setAuthMessage("Please complete verification before creating an account.");
      return;
    }

    authRequestInFlightRef.current = true;
    setIsAuthSubmitting(true);
    setLoadingMessage(authMode === "login" ? "Logging in..." : "Creating account...");
    if (onboardingStep === "community" && selectedSet && pack.length === 10) {
      savePendingMobileOnboarding({ setId: selectedSet.id, cards: pack });
    }

    try {
      const credentials = {
        email: authEmail.trim(),
        password: authPassword,
      };
      const authRequest = isCreateMode
        ? supabase.auth.signUp({
            ...credentials,
            options: {
              captchaToken: turnstileToken,
              emailRedirectTo: getMobileAuthCallbackUrl(),
            },
          })
        : supabase.auth.signInWithPassword(credentials);
      const { data, error } = await withAsyncTimeout(authRequest, {
        timeoutMs: AUTH_REQUEST_TIMEOUT_MS,
        label: isCreateMode ? "Account creation" : "Sign in",
      });

     if (error) {
       const message = String(error.message || "");
       setAuthMessage(
         message.toLowerCase().includes("email not confirmed")
           ? "Please confirm your email before logging in."
           : message
       );
        if (isCreateMode) {
          setTurnstileToken("");
          setTurnstileMessage("Verification reset. Please verify again.");
        }
        return;
      }

      const hasSession = Boolean(data?.session);
      const hasVerifiedSession = Boolean(
        data?.session &&
          (data?.user?.email_confirmed_at ||
            data?.user?.confirmed_at ||
            data?.session?.user?.email_confirmed_at ||
            data?.session?.user?.confirmed_at)
      );

      setAuthPassword("");
      setAuthConfirmPassword("");
      setTurnstileToken("");
      setTurnstileMessage("");

      if (isCreateMode && (!hasSession || !hasVerifiedSession)) {
        setSignupVerificationEmail(authEmail.trim());
        setIsSignupVerificationOpen(true);
        setIsAuthPanelOpen(false);
        await supabase.auth.signOut().catch(() => {});
        clearAccountScopedState();
        return;
      }

      const nextUser = await refreshAuthSession({ showLoading: false, autoOpenWelcomeReward: false });
      setAuthMessage(isCreateMode ? "Account created! You're now signed in." : "Logged in.");

      if (nextUser) {
        setIsAuthPanelOpen(false);
        if (!readPendingMobileOnboarding()) {
          const guestTutorial = readGuestTutorialPack();
          if (guestTutorial.set && guestTutorial.cards.length === 10) {
            savePendingMobileOnboarding({
              setId: guestTutorial.set.id,
              cards: guestTutorial.cards,
            });
          }
        }
        if (onboardingAuthIntent || readPendingMobileOnboarding()) {
          setOnboardingAuthIntent(false);
          setIsFinishingOnboarding(true);
          try {
            await runMobileOnboardingFinalizer();
          } catch {
            // Authentication succeeded; the tutorial migration remains retryable.
          } finally {
            setIsFinishingOnboarding(false);
          }
        }
      } else {
        throw new Error("The account session could not be validated.");
      }
    } catch (error) {
      console.warn("Unable to load account data after mobile auth", error);
      const timedOut = String(error?.message || "").toLowerCase().includes("timed out");
      setAuthMessage(
        isCreateMode && timedOut
          ? "Account creation is taking longer than expected. Check your email for a verification link before trying again."
          : "Unable to sign in. Please check your connection and try again."
      );
    } finally {
      authRequestInFlightRef.current = false;
      setIsAuthSubmitting(false);
      setLoadingMessage("");
    }
  }

  async function handleLogout() {
    if (supabase) await supabase.auth.signOut();

    authValidationAttemptRef.current += 1;
    clearAccountScopedState();
    setAuthValidationState("guest");
    closeAuthProfile();
  }

  async function handleDeleteAccount() {
    const deletedUserId = user?.id;

    if (!deletedUserId || !supabase) {
      throw new Error("You must be signed in to delete your PackDex account.");
    }

    await deleteCurrentAccount(supabase);
    clearDeletedAccountLocalState(deletedUserId);
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    authValidationAttemptRef.current += 1;
    clearAccountScopedState();
    setAuthValidationState("guest");
    setCollectionEraFilter("All Eras");
    setActiveTab("open");
    returnToSets();
    closeAuthProfile();
  }

  async function handleContinueAsGuest() {
    await supabase?.auth.signOut({ scope: "local" }).catch(() => {});
    authValidationAttemptRef.current += 1;
    clearAccountScopedState();
    setAuthValidationState("guest");
    setIsDeleteAccountOpen(false);
  }

  const allowExploreWebAds = isMobileSetAdContextAllowed({
    activeTab,
    startupPhase,
    packStage,
    authValidationState,
    onboardingStep,
    loadingMessage,
    isPackSavePending,
    revealAnimationRunning,
    isAuthSubmitting,
    isAuthPanelOpen,
    isDeleteAccountOpen,
    isSignupVerificationOpen,
    isWelcomeDisclaimerOpen,
    isWelcomeRewardModalOpen,
    isClaimingWelcomeReward,
    inspectedCard,
    cardDestinationOverlay,
  });
  const allowPackReadyWebAd = isMobilePackReadyAdContextAllowed({
    activeTab,
    startupPhase,
    packStage,
    viewportHeight: mobileViewportHeight,
    isNative: suppressBrowserAds,
    authValidationState,
    onboardingStep,
    loadingMessage,
    isPackSavePending,
    revealAnimationRunning,
    isAuthSubmitting,
    isAuthPanelOpen,
    isDeleteAccountOpen,
    isSignupVerificationOpen,
    isWelcomeDisclaimerOpen,
    isWelcomeRewardModalOpen,
    isClaimingWelcomeReward,
    inspectedCard,
    cardDestinationOverlay,
  });

  return (
    <main className="mobile-app theme-dark">
      <section className="phone-shell" aria-label="PackDex mobile app">
        <div
          className={`screen-content screen-${activeTab}`}
          ref={screenContentRef}
          aria-hidden={isOnboardingActive || undefined}
          inert={isOnboardingActive}
        >
          {!isOnboardingActive && (
            <>
              <MobileBrandHeader />
              {localTradeLab && <div className="tr-banner">{labLabel || "Local test"}</div>}
          {activeTab === "open" &&
            (packStage === "sets" ? (
              <OpenSetSelector collection={collection} onOpenPack={openPack} />
            ) : (
              <PackScreen
                user={user}
                authValidationState={authValidationState}
                pack={pack}
                packInstanceId={packInstanceId}
                selectedSet={selectedSet}
                stage={packStage}
                revealedCount={revealedCount}
                revealedCardIndexes={revealedCardIndexes}
                revealPlan={revealPlan}
                revealGridRef={revealGridRef}
                spotlight={spotlight}
                finale={finale}
                packImagesReady={packImagesReady}
                revealStyle={revealStyle}
                activeRevealStyle={activeRevealStyle}
                revealAnimationRunning={revealAnimationRunning}
                swipeDismissedCount={swipeDismissedCount}
                isPackSaving={isPackSavePending}
                isOpenAnotherLocked={isOpenAnotherLocked}
                packSaveMessage={packSaveMessage}
                onStartReveal={startReveal}
                onRevealCard={revealTappedCard}
                onDismissSwipeCard={dismissSwipeCard}
                onRevealStyleChange={changeRevealStyle}
                onBack={returnToSets}
                onOpenAnother={openAnotherPack}
                onViewCollection={viewSetCollection}
                onLogin={() => openAuthProfile("login")}
                onCreateAccount={() => openAuthProfile("signup")}
                onInspectCard={inspectCard}
                newPullKeys={newPullKeys}
                priceMap={selectedSet ? fullSetPriceMapsBySet[selectedSet.id] || priceMapsBySet[selectedSet.id] : null}
                allowPackReadyWebAd={allowPackReadyWebAd}
                suppressBrowserAds={suppressBrowserAds}
              />
            ))}
          {activeTab === "collection" && (
            <CollectionScreen
              collection={collection}
              binders={binders}
              selectedSetId={selectedCollectionSetId}
              startOnTrade={startOnTrade}
              tradeProps={{ user, trades, collection, ownedCards, wishlist: wishlistEntries,
                onOpenPacks: () => switchMobileTab("open"),
                prices: { ...priceMapsBySet, ...fullSetPriceMapsBySet }, onLogin: () => openAuthProfile("login"), onStep: scrollScreenToTop }}
              collectionEraFilter={collectionEraFilter}
              collectionSetSearch={collectionSetSearch}
              onSelectSet={selectCollectionSet}
              onCollectionEraFilter={updateCollectionEraFilter}
              onCollectionSetSearch={setCollectionSetSearch}
              onOpenPacks={(set) => {
                setActiveTab("open");
                openPack(set);
              }}
              onImportMasterSet={importMasterSetBinder}
              onCreateBinder={createCustomBinder}
              onAddBinderCards={addCardsToCustomBinder}
              onReplaceBinderCards={replaceCustomBinderCards}
              onDeleteBinder={deleteBinder}
              onInspectCard={inspectCard}
              onReturnFromSet={returnFromCollectionSet}
              returnLabel={collectionReturnSource === "open" ? "Back to Open Packs" : collectionReturnSource === "wishlist" ? "Back to Wishlist" : "Back to Collection"}
              priceMap={selectedCollectionSetId ? fullSetPriceMapsBySet[selectedCollectionSetId] : null}
              priceStatus={selectedCollectionSetId ? fullSetPriceStatusBySet[selectedCollectionSetId] || "idle" : "idle"}
              valueScreenProps={{ user, collection, priceMapsBySet, estimatedCollectionValue, isValueLoading, onInspectCard: inspectCard, onOpenLogin: () => openAuthProfile("login"), onOpenSignup: () => openAuthProfile("signup") }}
            />
          )}
          {activeTab === "explore" && (
            <Suspense fallback={<DelayedExploreFallback />}>
              <ExploreScreen
                collection={collection}
                wishlistEntries={wishlistEntries}
                priceMapsBySet={{ ...priceMapsBySet, ...fullSetPriceMapsBySet }}
                allowWebAds={allowExploreWebAds}
                manageMobileSeo
                onInspectCard={inspectCard}
                onOpenPack={(set) => {
                  setActiveTab("open");
                  window.history.replaceState({}, "", window.location.pathname.startsWith("/mobile-app") ? "/mobile-app/" : "/");
                  openPack(set);
                }}
                onViewSetCollection={(set) => {
                  selectCollectionSet(set, "collection");
                  setActiveTab("collection");
                  window.history.replaceState({}, "", window.location.pathname.startsWith("/mobile-app") ? "/mobile-app/" : "/");
                }}
              />
            </Suspense>
          )}
          {activeTab === "value" && (
            <ValueScreen
              user={user}
              collection={collection}
              priceMapsBySet={priceMapsBySet}
              estimatedCollectionValue={estimatedCollectionValue}
              isValueLoading={isValueLoading}
              onInspectCard={inspectCard}
              onOpenLogin={() => openAuthProfile("login")}
              onOpenSignup={() => openAuthProfile("signup")}
            />
          )}
          {activeTab === "wishlist" && user && (
            <WishlistScreen
              entries={wishlistEntries}
              status={wishlistStatus}
              error={wishlistError}
              pendingKeys={wishlistPendingKeys}
              onRetry={() => refreshWishlist(user)}
              onBack={leaveWishlist}
              onOpenSet={viewWishlistSet}
              onInspectCard={inspectCard}
              onRemove={(set, card) => toggleWishlistCard(set, card, true)}
            />
          )}
          {activeTab === "profile" && (
            <ProfileScreen
              user={user}
              stats={stats}
              setsCompleted={setsCompleted}
              isAuthPanelOpen={isAuthPanelOpen}
              revealStyle={revealStyle}
              onOpenLogin={() => openAuthProfile("login")}
              onOpenSignup={() => openAuthProfile("signup")}
              onLogout={handleLogout}
              onDeleteAccount={() => setIsDeleteAccountOpen(true)}
              onRevealStyleChange={changeRevealStyle}
              wishlistCount={wishlistEntries.length}
              onOpenWishlist={openWishlist}
              trades={trades}
              onOpenTrades={() => { switchMobileTab("collection"); setStartOnTrade(true); }}
              estimatedCollectionValue={estimatedCollectionValue}
              isValueLoading={isValueLoading}
              achievements={achievements}
              achievementProgress={achievementProgress}
              isAchievementsLoading={isAchievementsLoading}
              onLoadAchievementProgress={() => loadUserAchievementProgress(user, stats)}
              welcomeRewardStatus={displayedWelcomeRewardStatus}
              onboardingSyncError={onboardingSyncError}
              onRetryOnboarding={() => finishAccountOnboarding(user)}
              onReplayOnboarding={replayOnboarding}
              onOpenWelcomeReward={() => {
                setWelcomeRewardError("");
                setSelectedWelcomeRewardSetId(WELCOME_REWARD_CHOICES[0]?.setId || "");
                setIsWelcomeRewardModalOpen(true);
              }}
            />
          )}
            </>
          )}
        </div>

        {isOnboardingActive && (
          <div className="onboarding-layer" aria-label="PackDex onboarding">
            {onboardingStep === "pack" ? (
              <div className="onboarding-page onboarding-tutorial-pack">
                <PackScreen
                  user={user}
                  authValidationState={authValidationState}
                  pack={pack}
                  packInstanceId={packInstanceId}
                  selectedSet={selectedSet}
                  stage={packStage}
                  revealedCount={revealedCount}
                  revealedCardIndexes={revealedCardIndexes}
                  revealPlan={revealPlan}
                  revealGridRef={revealGridRef}
                  spotlight={spotlight}
                  finale={finale}
                  packImagesReady={packImagesReady}
                  revealStyle="automatic"
                  activeRevealStyle="automatic"
                  revealAnimationRunning={revealAnimationRunning}
                  swipeDismissedCount={0}
                  isPackSaving={false}
                  isOpenAnotherLocked={false}
                  packSaveMessage=""
                  onInspectCard={(card, set) => inspectCard(card, set, { origin: "onboarding-summary" })}
                  newPullKeys={newPullKeys}
                  priceMap={null}
                  allowPackReadyWebAd={false}
                  suppressBrowserAds={suppressBrowserAds}
                  tutorialMode
                  onTutorialContinue={() => persistOnboarding("collection")}
                />
              </div>
            ) : (
              <MobileOnboarding
                step={onboardingStep}
                tutorialSets={tutorialSets}
                selectedSetId={onboardingSelectedSetId}
                set={selectedSet}
                cards={pack}
                pokemon={onboardingPokemon}
                stats={onboardingStats}
                isStatsLoading={isOnboardingStatsLoading}
                user={user}
                devScenario={onboardingDevScenario}
                onInspectCard={inspectCard}
                isCardDetailOpen={Boolean(inspectedCard)}
                isFinishing={isFinishingOnboarding}
                error={onboardingError}
                onStart={() => persistOnboarding("choose-set")}
                onSkip={skipOnboarding}
                onSelect={(setId) => {
                  setOnboardingSelectedSetId(setId);
                  writeMobileOnboardingState({ step: "choose-set", setId, cardIds: [], pokemon: null });
                }}
                onOpen={startTutorialPack}
                onContinue={() => persistOnboarding("pokemon")}
                onSelectPokemon={chooseOnboardingPokemon}
                onExploreContinue={finishExploreTutorial}
                onSignup={() => {
                  setOnboardingAuthIntent(true);
                  openAuthProfile("signup");
                }}
                onLogin={() => {
                  setOnboardingAuthIntent(true);
                  openAuthProfile("login");
                }}
                onGuest={finishGuestOnboarding}
                onFinishAccount={() => finishAccountOnboarding(user)}
              >
                {onboardingStep === "explore" && (
                  <Suspense fallback={<DelayedExploreFallback />}>
                    <ExploreScreen
                      key={`onboarding-pokemon-${onboardingPokemon?.id || ""}`}
                      collection={collection}
                      wishlistEntries={wishlistEntries}
                      priceMapsBySet={{ ...priceMapsBySet, ...fullSetPriceMapsBySet }}
                      onboardingPriceScenario={onboardingDevScenario.prices}
                      onboardingMode
                      onInspectCard={inspectCard}
                      onOpenPack={() => {}}
                      onViewSetCollection={() => {}}
                    />
                  </Suspense>
                )}
              </MobileOnboarding>
            )}
          </div>
        )}

        {cardDestinationOverlay && (
          <div className="card-destination-overlay" aria-label="Card detail destination">
            <Suspense fallback={<DelayedExploreFallback message="Loading Pokémon…" />}>
              <ExploreScreen
                collection={collection}
                wishlistEntries={wishlistEntries}
                priceMapsBySet={{ ...priceMapsBySet, ...fullSetPriceMapsBySet }}
                onInspectCard={inspectCard}
                onOpenPack={() => {}}
                onViewSetCollection={() => {}}
              />
            </Suspense>
          </div>
        )}

        {!onboardingStep && <nav className={`bottom-tabs ${isPackOpening ? "is-pack-locked" : ""}`} aria-label="Mobile app sections">
          {tabs.map((tab) => {
            const isNavigationLocked = isPackOpening && tab.id !== "open";

            return (
              <button
                className={`${activeTab === tab.id ? "is-active" : ""} ${isNavigationLocked ? "is-disabled" : ""}`}
                key={tab.id}
                type="button"
                disabled={isNavigationLocked}
                aria-disabled={isNavigationLocked}
                onPointerDown={() => {
                  if (tab.id === "explore") loadExploreScreenModule().catch(() => {});
                }}
                onFocus={() => {
                  if (tab.id === "explore") loadExploreScreenModule().catch(() => {});
                }}
                onClick={() => switchMobileTab(tab.id)}
              >
                <TabIcon icon={tab.icon} />
                {tab.label}
                {tradingEnabled && tab.id === "collection" && trades.incoming > 0 && <span className="tr-dot">{trades.incoming}</span>}
              </button>
            );
          })}
        </nav>}

        {startupPhase === "complete" && <AchievementUnlockToast toast={activeAchievementToast} />}

        {startupPhase === "complete" && !cardDestinationOverlay && <CardInspectModal
          item={inspectedCard}
          trades={isPackSavePending ? null : trades}
          collection={collection}
          user={user}
          wishlistKeys={new Set(wishlistEntries.map((entry) => getWishlistKey(entry.setId, entry.cardId)))}
          wishlistPendingKeys={wishlistPendingKeys}
          wishlistMessage={wishlistMessage}
          onToggleWishlist={toggleWishlistCard}
          onLogin={() => openAuthProfile("login")}
          priceMap={inspectedCard?.set ? fullSetPriceMapsBySet[inspectedCard.set.id] || priceMapsBySet[inspectedCard.set.id] : null}
          onLoadSpecies={loadExploreSpeciesForCard}
          onViewPokemon={openPokemonFromInspect}
          onViewSet={(id) => openCardDestination({ kind: "set", id })}
          onViewEra={(name) => import("./explore/exploreData.js").then(({ exploreEras }) => { const era = exploreEras.find((item) => item.name === name); if (era) openCardDestination({ kind: "era", id: era.id }); })}
          onClose={() => {
            onboardingCardPreviewOpenedRef.current = true;
            setInspectedCard(null);
          }}
        />}
        <MobileAuthModal
          isOpen={startupPhase === "complete" && isAuthPanelOpen && !user}
          authMode={authMode}
          authEmail={authEmail}
          authPassword={authPassword}
          authConfirmPassword={authConfirmPassword}
          turnstileToken={turnstileToken}
          turnstileMessage={turnstileMessage}
          authMessage={authMessage}
          isAuthSubmitting={isAuthSubmitting}
          onClose={closeAuthProfile}
          onAuthMode={setAuthModeClean}
          onAuthEmail={setAuthEmail}
          onAuthPassword={setAuthPassword}
          onAuthConfirmPassword={setAuthConfirmPassword}
          onTurnstileToken={setTurnstileToken}
          onTurnstileMessage={setTurnstileMessage}
          onAuthSubmit={handleAuthSubmit}
        />
        <DeleteAccountDialog
          isOpen={isDeleteAccountOpen}
          onClose={() => setIsDeleteAccountOpen(false)}
          onConfirm={handleDeleteAccount}
          onContinueAsGuest={handleContinueAsGuest}
        />
        <SignupVerificationModal
          isOpen={isSignupVerificationOpen}
          email={signupVerificationEmail}
          onClose={() => setIsSignupVerificationOpen(false)}
        />
        <WelcomeRewardModal
          isOpen={startupPhase === "complete" && isWelcomeRewardModalOpen}
          rewardStatus={displayedWelcomeRewardStatus}
          selectedSetId={selectedWelcomeRewardSetId}
          isClaiming={isClaimingWelcomeReward}
          error={welcomeRewardError}
          onSelect={(setId) => {
            setSelectedWelcomeRewardSetId(setId);
            setWelcomeRewardError("");
          }}
          onClaim={handleClaimWelcomeReward}
          onClose={() => setIsWelcomeRewardModalOpen(false)}
        />
        <WelcomeDisclaimerModal
          isOpen={isWelcomeDisclaimerOpen}
          onDismiss={() => setIsWelcomeDisclaimerOpen(false)}
        />
        <PrivacyChoicesDialog />
        {startupPhase === "complete" && loadingMessage && !onboardingStep && <PokeballLoadingOverlay message={loadingMessage} />}
      </section>
    </main>
  );
}

function App({
  bootstrapSetId = "",
  bootstrapTab = "",
  bootstrapCollectionSetId = "",
  bootstrapOpenRequested = false,
  bootstrapOnboardingIntent = null,
  bootstrapOnboardingRequired = false,
}) {
  const normalizedPath = typeof window === "undefined" ? "" : window.location.pathname.replace(/\/+$/, "");
  const isMobileAuthCallbackRoute = normalizedPath === "/mobile-app/auth/callback";

  if (isMobileAuthCallbackRoute) {
    return <MobileAuthCallbackPage />;
  }

  return (
    <MobileApp
      bootstrapSetId={bootstrapSetId}
      bootstrapTab={bootstrapTab}
        bootstrapCollectionSetId={bootstrapCollectionSetId}
        bootstrapOpenRequested={bootstrapOpenRequested}
        bootstrapOnboardingIntent={bootstrapOnboardingIntent}
        bootstrapOnboardingRequired={bootstrapOnboardingRequired}
      />
  );
}

export default App;
