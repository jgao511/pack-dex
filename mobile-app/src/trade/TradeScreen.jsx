import { useEffect, useMemo, useRef, useState } from "react";
import { getDisplayRarity } from "../../../src/utils/packGenerator.js";
import { getCardImageUrl } from "../../../src/utils/assetUrls.js";
import { getCardCount } from "../../../src/utils/collectionStorage.js";
import { formatUsd, getCardDisplayPrice } from "../../../src/lib/cardPrices.js";
import { resolveCatalogWishlistItem } from "../lib/wishlist.js";
import { playPackSound as playTradeSound, preloadTradeSound, unlockTradeSound } from "../lib/packSound.js";
import { localTradeLab, prettyCode, tradeKey, pastedTradeId } from "./useTrades.js";
import { Icon, TradeIdentity, FinalAction } from "./TradeControls.jsx";
import TradePicker, { title, refFor } from "./TradePicker.jsx";
import "./trade.css";
import TradeSwap, { captureTradeCards } from "./TradeSwap.jsx";

const resolve = ref => resolveCatalogWishlistItem(ref.setId, ref.cardId);
const statusText = { accepted: "Completed", declined: "Declined", cancelled: "Canceled", expired: "Expired", unavailable: "Card unavailable" };
const remaining = o => {
  const minutes = Math.ceil((Date.parse(o.expiresAt) - Date.now()) / 60000);
  return minutes > 60 ? Math.ceil(minutes / 60) + "h left" : minutes > 0 ? minutes + "m left" : "Expired";
};

function TradeArt({ item }) {
  return <img loading="lazy" src={getCardImageUrl({ ...item.card, setFolder: item.set.setFolder || item.set.id })}
    alt={title(item)} onError={event => { event.currentTarget.onerror = null;
      if (!event.currentTarget.src.endsWith("/card-back.webp")) event.currentTarget.src = "/card-back.webp"; }} />;
}

export default function TradeScreen({ trades: t, user, collection, ownedCards, wishlist, prices, onLogin, onOpenPacks, onView, onStep }) {
  const [safety, setSafety] = useState(null);
  const [step, setStep] = useState("home");
  const [code, setCode] = useState("");
  const [friend, setFriend] = useState(null);
  const [get, setGet] = useState(null);
  const [give, setGive] = useState(null);
  const [offerId, setOfferId] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [returnTo, setReturnTo] = useState("home");
  const [receipt, setReceipt] = useState(null);
  const [exchange, setExchange] = useState(null);
  const pairNode = useRef(null);
  const wishes = useMemo(() => new Set(wishlist.map(tradeKey)), [wishlist]);
  const available = useMemo(() => ownedCards.filter(x => x.count > 0 && !x.card.legacyQuarantine), [ownedCards]);
  const count = item => getCardCount(collection, item.card, item.set.id);
  const wanted = item => wishes.has(tradeKey(refFor(item)));
  const listed = item => t.listed(refFor(item));
  const friendCards = useMemo(() => friend?.listings.map(resolve).filter(Boolean) || [], [friend]);
  const active = t.offers.filter(o => o.status === "pending");
  const sent = active.length - t.incoming;
  const offer = t.offers.find(o => o.id === offerId);
  const isMine = step === "mine";
  useEffect(() => {
    if (t.unlocked) preloadTradeSound();
  }, [t.unlocked]);
  useEffect(() => {
    if (t.error) onStep();
  }, [t.error]);
  function go(next, message = "") {
    setStep(next);
    setConfirm(false); setNotice(message); t.clear(); onStep();
  }
  const back = target => <button type="button" className="tr-back" disabled={t.busy} onClick={() => go(target)}>‹ {target === "home" ? "Trade" : "Back"}</button>;
  function action(label, fn, style = "primary-action", disabled = false) {
    return <button type="button" className={style} disabled={t.busy || disabled} onClick={fn}>{label}</button>;
  }
  function card(item, side, delta = 0, mode = "") {
    if (!item) return <div className="tr-panel">Card unavailable</div>;
    const ref = refFor(item);
    const price = getCardDisplayPrice(item.card, prices[item.set.id], item.set.id)?.marketPriceUsd;
    const amount = count(item);
    return <article key={tradeKey(ref)} className="tr-card">
      {side && <small className="tr-label">{side}</small>}
      <TradeArt item={item} />
      <strong>{title(item)}</strong>
      <small>{item.set.name} · #{item.card.number}</small>
      <small>{getDisplayRarity(item.card, item.set)}</small>
      {price > 0 && <small>{formatUsd(price)} est.</small>}
      {delta ? <b className={amount === 1 && delta < 0 ? "tr-count tr-last" : "tr-count"}>Owned {amount} → {Math.max(0, amount + delta)}</b> :
        <small className={wanted(item) ? "tr-heart" : ""}>{wanted(item) ? "♥ On Wishlist" : amount ? "Owned ×" + amount : "Missing"}</small>}
      {mode === "mine" && action(listed(item) ? "Remove" : "Mark for trade", () => t.toggle(ref), listed(item) ? "secondary-action" : "primary-action")}
      {mode === "pick" && action("Request", () => { playTradeSound("select"); setGet(ref); go("give"); })}
      {mode === "give" && action("Offer", () => { playTradeSound("select"); setGive(ref); go("review"); })}
      {mode === "review" && action("Change", () => go(delta > 0 ? "pick" : "give"), "secondary-action")}
    </article>;
  }
  function pair(x, y, editable, pending = true) {
    return <div className="tr-pair" ref={pairNode}>{card(resolve(x), "You give", pending ? -1 : 0, editable ? "review" : "")}
      <span aria-hidden="true">⇄</span>{card(resolve(y), "You get", pending ? 1 : 0, editable ? "review" : "")}</div>;
  }
  function safetyLink(code, name) {
    if (t.blocked?.includes(code)) return action("Manage blocked collectors", () => go("blocked"), "tr-back");
    return action("Report or block", () => {
      setSafety({code, name, from:step});
      go("safety");
    }, "tr-back");
  }
  async function protect(kind, block = false) {
    const result = await t.perform(kind, {code:safety.code, displayName:safety.name, block});
    if (!result) return;
    setFriend(null);
    setSafety(null);
    go("home", kind === "block" ? "Collector blocked." :
      block ? "Name reported for review. Collector blocked." : "Name reported for review.");
  }
  function choices() {
    const picking = step === "pick";
    const items = picking ? friendCards : isMine ? available :
      available.filter(x => listed(x) && tradeKey(get) !== tradeKey(refFor(x)));
    return <>
      {back(isMine ? returnTo : picking ? "home" : "pick")}
      <h2>{isMine ? "My trade cards" : picking ? "Choose a card" : "Choose your offer"}</h2>
      {picking && <p><bdi>{friend.displayName || "Collector"}</bdi> · {prettyCode(friend.code)}</p>}
      {picking && safetyLink(friend.code, friend.displayName)}
      {step === "give" && <p>For {title(resolve(get))} · #{resolve(get).card.number}</p>}
      <TradePicker key={step} mode={step} items={items} count={count} listed={listed} wanted={wanted} renderCard={card}/>
      {step === "give" && action("My trade cards", () => { setReturnTo("give"); go("mine"); }, "secondary-action")}
    </>;
  }
  function inbox() {
    const items = step === "history" ? t.offers.filter(o => o.status !== "pending") :
      active.filter(o => o.direction === (step === "sent" ? "outgoing" : "incoming"));
    return <>{back("home")}<h2>{{ history:"Trade history", sent:"Sent offers", inbox:"Incoming offers" }[step]}</h2>
      {!items.length && <p>Nothing here yet.</p>}
      {items.map(o => {
        const left = resolve(o.give), right = resolve(o.get);
        return <button className="tr-row tr-offer" key={o.id} onClick={() => { setOfferId(o.id); setReturnTo(step); go("detail"); }}>
          {right && <TradeArt item={right}/>}
          <span><strong>{o.direction === "incoming" ? "From" : "To"} <bdi>{o.partnerName || "Collector"}</bdi></strong>
          <small>{right ? title(right) : "Unavailable"} for {left ? title(left) : "unavailable"}</small>
          <small>{prettyCode(o.partner)} · {statusText[o.status] || remaining(o)}</small></span><b>›</b>
        </button>;
      })}</>;
  }
  async function decide(kind, confirmLast = false) {
    const motion = kind === "accept" ? captureTradeCards(pairNode.current) : null;
    const result = await t.perform(kind, { id: offerId, confirmLast });
    if (!result) return;
    if (kind === "accept") { playTradeSound("swap"); setReceipt(offer.get); setExchange(motion); go("success"); }
    else go("history", kind === "cancel" ? "Offer canceled." : "Offer declined.");
  }
  function finalize(ref, label, onConfirm) {
    const item = resolve(ref);
    const amount = item ? count(item) : 0;
    if (!amount || !t.listed(ref)) return <p>This card is no longer listed.</p>;
    return <FinalAction key={[step,offerId,tradeKey(ref),amount].join("/")} trades={t}
      lastCard={amount === 1 ? title(item) : ""} accepting={step === "detail"} label={label} onConfirm={onConfirm}/>;
  }
  function detail() {
    if (!offer) return <>{back("home")}<p>This offer is no longer available.</p></>;
    const pending = offer.status === "pending";
    const incoming = offer.direction === "incoming";
    const justSent = step === "sent-success";
    const name = <bdi>{offer.partnerName || "Collector"}</bdi>;
    return <>
      {!justSent && back(returnTo)}
      <h2>{!pending ? statusText[offer.status] : confirm ? (incoming ? "Confirm trade?" : "Cancel offer?") :
        <>{incoming ? "Offer from " : "Offer to "}{name}</>}</h2>
      <p>{(!pending || confirm) && <>{name} · </>}{prettyCode(offer.partner)} · {pending ? remaining(offer) : new Date(offer.createdAt).toLocaleDateString()}</p>
      {pair(offer.give, offer.get, false, pending)}
      {pending && incoming && (confirm ? <>
        {finalize(offer.give, "Tap again to confirm", confirmed => decide("accept", confirmed))}
        {action("Go back", () => setConfirm(false), "secondary-action")}</> : <>
        {action("Accept trade", () => { playTradeSound("select"); setConfirm(true); onStep(); }, "primary-action", !resolve(offer.give) || !resolve(offer.get))}
        {action("Decline", () => decide("decline"), "secondary-action")}</>)}
      {justSent ? <>
        {pending && <div className="tr-sent" role="status"><Icon name="check"/>Offer sent</div>}
        {action("Back to Trade", () => go("home"))}
      </> : pending && !incoming && (confirm ? <>
        {action("Keep offer", () => setConfirm(false))}
        {action("Yes, cancel offer", () => decide("cancel"), "secondary-action tr-cancel")}
      </> : action("Cancel offer", () => setConfirm(true), "secondary-action"))}
      {!confirm && !justSent && safetyLink(offer.partner, offer.partnerName)}
      {offer.status === "accepted" && resolve(offer.get) && action("View in collection", () => onView(resolve(offer.get)))}
    </>;
  }
  function content() {
    if (!user) return <><h2>Trade with friends</h2>{action("Log in", onLogin)}</>;
    if (!t.code) return t.error ? action("Retry", () => t.perform("home")) : <p>Loading your trade cards…</p>;
    if (!t.unlocked) return <div className="tr-panel tr-locked">
      <h2>Open 50 packs to trade</h2>
      <p>{t.eligiblePacks} / 50 packs</p>
      <progress max="50" value={t.eligiblePacks} aria-label="Packs opened"/>
      {action("Open packs", onOpenPacks)}
    </div>;
    if (step === "blocked") return <>{back("home")}<h2>Blocked collectors</h2>
      {!t.blocked?.length && <p>No blocked collectors.</p>}
      {t.blocked?.map(id => <div className="tr-panel" key={id}>
        <strong>{prettyCode(id)}</strong>
        {action("Unblock", async () => {
          if (await t.perform("unblock", {code:id})) go("home", "Collector unblocked.");
        }, "secondary-action")}
      </div>)}</>;
    if (step === "safety" && safety) return <>{back(safety.from)}
      <h2><bdi>{safety.name || "Collector"}</bdi></h2><p>{prettyCode(safety.code)}</p>
      {safety.name && <>
        <p>Only report offensive display names. PackDex reviews reports manually.</p>
        {action("Report name", () => protect("report"), "secondary-action")}
      </>}
      <p>Don’t want offers? Block this collector to close pending offers and prevent new trades. You can unblock later.</p>
      {safety.name && action("Report name and block", () => protect("report", true), "secondary-action")}
      {action("Block collector", () => protect("block"), "secondary-action")}
    </>;
    if (["pick","give","mine"].includes(step)) return choices();
    if (["sent","inbox","history"].includes(step)) return inbox();
    if (step === "detail" || step === "sent-success") return detail();
    if (step === "success") return <div className="tr-done" inert={!!exchange}>
      {exchange && <TradeSwap exchange={exchange} onFinish={setExchange}/>}
      <h2>Trade complete!</h2>
      {card(resolve(receipt), "Added to collection")}
      {action("View in collection", () => onView(resolve(receipt)))}
      {action("Back to Trade", () => go("home"), "secondary-action")}</div>;
    if (step === "review") return <>{back("give")}<h2>Review offer</h2>
      <p><bdi>{friend.displayName || "Collector"}</bdi> · {prettyCode(friend.code)} · 48 hours</p>
      {pair(give, get, true)}
      {finalize(give, "Send offer", async confirmLast => {
        const result = await t.perform("send", { code: friend.code, give, get, confirmLast });
        if (result) { playTradeSound("sent"); setReturnTo("sent"); setOfferId(result.id); go("sent-success"); }
      })}</>;
    const other = t.code === "A1A1A1A1" ? "B2B2-B2B2" : "A1A1-A1A1";
    return <>
      <TradeIdentity code={t.code}/>
      <form className="tr-form" onSubmit={async e => {
        e.preventDefault();
        const data = await t.perform("lookup", {code});
        if (data) {setFriend(data); go("pick");}
      }}>
        <label htmlFor="tr-friend">New trade</label>
        <input required maxLength={24} id="tr-friend" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Paste a Trade ID or invite" autoComplete="off"
          onPaste={event => {
            const id = pastedTradeId(event.clipboardData.getData("text/plain"));
            if (id) {
              event.preventDefault();
              setCode(id);
              t.clear();
            }
          }}/>
        {localTradeLab && action("Use other window’s ID", () => setCode(other), "tr-back")}
        <button className="primary-action" type="submit" disabled={t.busy || !code.trim()}>View trade cards</button>
      </form>
      <div className="tr-menu">{[["inbox","Incoming offers",t.incoming], ["sent","Sent offers",sent], ["mine","My trade cards",t.listings.length], ["history","Trade history",null]].map(([key,label,n]) =>
        <button key={key} className="tr-row" onClick={() => { setReturnTo("home"); go(key); }}>
          <Icon name={key}/><span>{label}</span>
          {n > 0 && <em className={key === "inbox" ? "tr-active" : ""}>{n} {key === "mine" ? "listed" : "pending"}</em>}<b>›</b>
        </button>)}</div>
      {!!t.blocked?.length && action("Blocked collectors", () => go("blocked"), "tr-back")}
    </>;
  }
  return <section className={step === "home" ? "trade-screen" : "trade-screen tr-nested"} aria-label="Trade with friends"
    onClickCapture={t.unlocked ? unlockTradeSound : undefined}>
    {(notice || t.error) && <div role="status" className={t.error ? "tr-error" : "tr-note"}>{t.error || notice}</div>}
    {content()}
  </section>;
}
