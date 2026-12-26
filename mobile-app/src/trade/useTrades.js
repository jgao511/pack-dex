import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient.js";
import { playPackSound as playTradeSound, unlockTradeNotifications } from "../lib/packSound.js";

export const localTradeLab = import.meta.env.MODE === "trade-lab";
// Web only. A production rebuild with VITE_PACKDEX_TRADING=0 hides trading
// without removing existing IDs or trade history. Native builds stay unchanged.
export const tradingEnabled = localTradeLab || (!import.meta.env.MODE.startsWith("native") &&
  (import.meta.env.VITE_PACKDEX_TRADING === "1" ||
    (import.meta.env.MODE === "production" && import.meta.env.VITE_PACKDEX_TRADING !== "0")));
export const tradeKey = ref => ref.setId + ":" + ref.cardId;
export function prettyCode(code) { return String(code || "").replace(/(.{4})(?=.)/g, "$1-"); }

// Let the recipient paste the entire invite. Never silently choose between two IDs.
export function pastedTradeId(text) {
  const codes = text.toUpperCase().match(/\b[0-9A-F]{4}[-\u2010-\u2014 \t]?[0-9A-F]{4}\b/g);
  return codes?.length === 1 ? prettyCode(codes[0].replace(/[^0-9A-F]/g, "")) : "";
}

export async function labRequest(action, args = {}) {
  if (!localTradeLab) throw new Error("Local test session required.");
  const response = await fetch("/lab/api", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Trade-Session": sessionStorage.getItem("pd-lab") || "" },
    body: JSON.stringify({ action, args }), signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Local session unavailable. Reopen both windows from the launcher.");
  return response.json();
}

async function request(action, args = {}) {
  if (localTradeLab) return labRequest(action, args);
  const { data, error } = await supabase.rpc("trade_api", { p_action: action, p_args: args }).abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error("Trade service unavailable. Check your offers before retrying.");
  return data;
}

const empty = { code: "", listings: [], offers: [] };

export function useTrades(userId, refreshCollection) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sync = useRef(refreshCollection);
  sync.current = refreshCollection;
  const identity = useRef(userId);
  identity.current = userId;
  const inFlight = useRef(false);
  const revision = useRef(0);
  const accepted = useRef("");
  const refresh = useCallback(async () => {
    if (!userId || identity.current !== userId) return;
    const seq = ++revision.current;
    const home = await request("home");
    if (seq !== revision.current || identity.current !== userId) return;
    if (!home?.code) throw new Error("Unable to load trades.");
    const stamp = home.lastSwapId || "";
    if (stamp !== accepted.current) {
      await sync.current(userId);
      if (seq !== revision.current || identity.current !== userId) return;
      accepted.current = stamp;
    }
    setSnapshot({ userId, home });
  }, [userId]);

  useEffect(() => {
    setSnapshot(null);
    accepted.current = "";
    setError("");
    if (!userId) return;
    let running = false, active = true;
    async function poll() {
      if (!active || running || inFlight.current || document.hidden) return;
      running = true;
      try {
        await refresh();
        if (active) setError(msg => msg === "Unable to refresh trades." ? "" : msg);
      } catch { if (active) setError("Unable to refresh trades."); }
      finally { running = false; }
    }
    poll();
    const timer = setInterval(poll, localTradeLab ? 1800 : 30000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      revision.current++;
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [userId, refresh]);

  async function perform(action, args = {}) {
    if (!userId || inFlight.current || identity.current !== userId) return null;
    inFlight.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    try {
      const data = await request(action, args);
      if (identity.current !== userId) return null;
      if (action !== "lookup") await refresh();
      if (data?.ok === false) {
        setError(data.error);
        return null;
      }
      return data;
    } catch {
      if (identity.current === userId) setError("Connection interrupted. Refresh your offers before trying again.");
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const home = snapshot && snapshot.userId === userId ? snapshot.home : empty;
  const unlocked = home.eligiblePacks >= 50;
  const previousIncoming = useRef(null);
  useEffect(() => {
    if (!unlocked) return;
    function reset() { previousIncoming.current = null; }
    // Only eligible users need the small notification sound outside Trade.
    window.addEventListener("click", unlockTradeNotifications, { capture: true, once: true });
    document.addEventListener("visibilitychange", reset);
    return () => {
      reset();
      window.removeEventListener("click", unlockTradeNotifications, true);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [userId, unlocked]);

  useEffect(() => {
    if (!unlocked || document.hidden) return;
    // Establish a silent baseline on login and resume. Compare IDs, not
    // counts, so polling the same offers never replays a notification.
    const ids = home.offers.filter(o => o.direction === "incoming" && o.status === "pending").map(o => o.id);
    const previous = previousIncoming.current;
    previousIncoming.current = new Set(ids);
    if (previous && ids.some(id => !previous.has(id))) playTradeSound("incoming");
  }, [home, unlocked]);

  const listings = new Set(home.listings.map(tradeKey));
  function toggle(ref) {
    const key = tradeKey(ref);
    if (!listings.has(key)) return perform("list", ref);
    const affected = home.offers.filter(o => o.status === "pending" && tradeKey(o.give) === key).length;
    if (affected && !window.confirm("Remove this card from trade? This will close " + affected +
        (affected === 1 ? " pending offer." : " pending offers."))) return;
    return perform("unlist", ref);
  }
  return { ...home, unlocked, busy, error, perform,
    refresh: () => refresh().catch(() => setError("Unable to refresh trades.")), clear: () => setError(""),
    incoming: home.offers.filter(o => o.status === "pending" && o.direction === "incoming").length,
    listed: ref => listings.has(tradeKey(ref)),
    toggle };
}
