import { displayNameIssue } from "./displayName.js";
import { useEffect, useRef, useState } from "react";
import { prettyCode } from "./useTrades.js";

const paths = {
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5M12 7.5v.1",
  copy: "M8 8h13v13H8zM4.5 16H3V3h13v1.5",
  share: "M12 15V2m-4 4 4-4 4 4M6 10H4v11h16V10h-2",
  filters: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  inbox: "M12 3v11m-4-4 4 4 4-4M4 12v8h16v-8",
  sent: "M3 10 21 3l-7 18-3-8zM11 13 21 3",
  mine: "m3 15 9 5 9-5M3 10l9 5 9-5-9-5z",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2",
  edit: "M4 16 16 4l4 4L8 20H4zM13 7l4 4",
  check: "m4 12 5 5L20 6",
};
export function Icon({ name }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

export function TradeHelp() {
  const dialog = useRef(null);
  return <>
    <button type="button" className="tr-icon tr-help" aria-label="How to trade" onClick={() => dialog.current.showModal()}><Icon name="info"/></button>
    <dialog ref={dialog} className="tr-help-dialog" aria-labelledby="tr-help-title" onClick={e => {
      if (e.target === dialog.current) dialog.current.close();
    }}>
      <div>
        <h2 id="tr-help-title">How to trade</h2>
        <ul>
          <li>Only cards you mark for trade are visible.</li>
          <li>Share your ID or paste a friend’s invite.</li>
          <li>Choose one card each. Offers last 48 hours.</li>
          <li>Trading your last copy removes it from your collection.</li>
        </ul>
        <button className="primary-action" type="button" onClick={() => dialog.current.close()}>Got it</button>
      </div>
    </dialog>
  </>;
}

export function TradeIdentity({ code }) {
  const [feedback, setFeedback] = useState("");
  const id = prettyCode(code);
  useEffect(() => {
    if (!feedback.endsWith("copied")) return;
    const timer = setTimeout(() => setFeedback(""), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy(text, message) {
    try { await navigator.clipboard.writeText(text); setFeedback(message); }
    catch { setFeedback(text); }
  }
  async function share() {
    setFeedback("");
    const text = "Let’s trade on PackDex! My Trade ID is\n" + id;
    if (navigator.share) {
      try { await navigator.share({ text }); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    await copy(text, "Invite copied");
  }
  return <div className="tr-panel">
    <div className="tr-code">
      <button type="button" className="tr-copy" aria-label="Copy Trade ID" title="Copy Trade ID"
        onClick={() => copy(id, "ID copied")}>
        <span>
          <span className="tr-label" role="status">{feedback === "ID copied" ? feedback : "Your Trade ID"}</span>
          <strong>{id}</strong>
        </span>
        <Icon name={feedback === "ID copied" ? "check" : "copy"}/>
      </button>
      <button type="button" className="tr-small tr-share" onClick={share}><Icon name="share"/>Share</button>
    </div>
    {feedback && feedback !== "ID copied" && <small role="status" className="tr-feedback">{feedback}</small>}
  </div>;
}

function NameForm({ trades, onDone, onCancel }) {
  const [value, setValue] = useState(trades.displayName || "");
  const displayName = value.trim().normalize("NFC");
  const issue = displayNameIssue(displayName);
  const valid = !issue;
  return <form className="tr-name" onSubmit={async e => {
    e.preventDefault();
    if (valid && await trades.perform("name", {displayName})) onDone?.();
  }}>
    <label htmlFor="tr-name">{onDone ? "Display name" : "Choose a display name to trade"}</label>
    <input id="tr-name" aria-invalid={!!value && !valid} aria-describedby={value && !valid ? "tr-name-error" : undefined} autoComplete="off" value={value} aria-label="Display name" placeholder="2–20 characters"
      onChange={e => setValue(e.target.value)} required />
    <button className="tr-small" type="submit" disabled={!valid || trades.busy}>Save name</button>
    {onCancel && <button type="button" className="tr-back" onClick={onCancel}>Cancel</button>}
    {!!value && !valid && <small id="tr-name-error" className="tr-error" role="alert">{issue}</small>}
    {valid && onDone && trades.error && <small className="tr-error" role="alert">{trades.error}</small>}
  </form>;
}

export function ProfileName({ trades }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <NameForm trades={trades} onDone={() => setEditing(false)} onCancel={() => setEditing(false)}/>;
  return <div className="tr-profile">
    <h1><bdi>{trades.displayName || "Account"}</bdi></h1>
    {trades.code && <button type="button" aria-label={trades.displayName ? "Edit display name" : "Set display name"}
      className="tr-icon" onClick={() => {trades.clear(); setEditing(true);}}>
      <Icon name="edit"/>{!trades.displayName && "Set display name"}
    </button>}
  </div>;
}

// The final action is enabled only after a separate, card-specific acknowledgement.
// Remount on a different offer or quantity so consent never carries to another card.
export function FinalAction({ trades, lastCard, label, accepting, onConfirm }) {
  const [agreed, setAgreed] = useState(false);
  if (!trades.displayName) return <NameForm trades={trades}/>;
  return <>
    {lastCard && <label className="tr-warning">
      <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>
      <span>Trade my last <strong>{lastCard}</strong>. It will leave my collection.</span>
    </label>}
    <button type="button" className={accepting ? "primary-action tr-confirm" : "primary-action"} disabled={trades.busy || (!!lastCard && !agreed)}
      onClick={() => onConfirm(!!lastCard && agreed)}>
      {label}
    </button>
  </>;
}
