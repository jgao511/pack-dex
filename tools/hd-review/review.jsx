// Loaded as mobile-app/src/main.jsx by serve.mjs, never by the app builds.
import React, { memo, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./App.css";

const packs = [
  ["SIR & gold", [199, 198, 200, 201, 202, 203, 204, 205]],
  ["Ultra Rare", [183, 182, 184, 185, 186, 187, 188, 189]],
  ["Mixed ex", [193, 192, 190, 191, 115, 124, 145, 151]],
  ["Double Rare", [6, 3, 9, 24, 38, 40, 65, 76]],
];
const styles = { swipe: "Swipe", automatic: "Auto", tap: "Tap" };
const Mobile = memo(App);
const review = window.hdReview = {
  pack: 0,
  style: "swipe",
  createPack(set) {
    if (set.id !== "151") throw new Error("The HD review only uses 151.");
    return packs[this.pack][1].map(number => {
      const card = set.cards.find(item => Number(item.number) === number);
      if (!card) throw new Error("Missing 151 card #" + number);
      return { ...card };
    });
  },
};

function Resolution() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const root = document.querySelector("#root");
    function measure() {
      const img = root.querySelector(".inspect-card-image img, .swipe-primary-card img, img.golden-reveal-face");
      setLabel(img?.complete && img.naturalWidth
        ? (img.dataset.hd === "true" ? "HD" : "Original") + " · " + img.naturalWidth + " × " + img.naturalHeight
        : "");
    }
    const observer = new MutationObserver(measure);
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ["src", "data-hd"] });
    root.addEventListener("load", measure, true);
    measure();
    return () => {
      observer.disconnect();
      root.removeEventListener("load", measure, true);
    };
  }, []);
  return <output>{label}</output>;
}

function Review() {
  const [run, setRun] = useState(0);
  const [hd, setHd] = useState(true);

  function restart(pack = review.pack, style = review.style) {
    review.pack = pack;
    review.style = style;
    setRun(value => value + 1);
  }

  function compare(enabled) {
    window.dispatchEvent(new CustomEvent("packdex-hd-review", { detail: enabled }));
    setHd(enabled);
  }

  return (
    <>
      <aside className="hd-tools" aria-label="Local image review">
        <h1>151 <span>HD review</span></h1>
        <div className="hd-pick">
          <select aria-label="Test pack" value={review.pack} onChange={event => restart(Number(event.target.value))}>
            {packs.map(([label], index) => <option key={label} value={index}>Pack {index + 1} · {label}</option>)}
          </select>
          <button onClick={() => restart()} aria-label="Restart pack" title="Restart pack">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 4v6h6M3.5 10a9 9 0 1 1 1 8" />
            </svg>
          </button>
        </div>
        <div className="hd-options" role="group" aria-label="Reveal style">
          {Object.entries(styles).map(([style, name]) => (
            <button key={style} aria-pressed={review.style === style} onClick={() => restart(review.pack, style)}>{name}</button>
          ))}
        </div>
        <div className="hd-options" role="group" aria-label="Image quality">
          <button aria-pressed={!hd} onClick={() => compare(false)}>Original</button>
          <button aria-pressed={hd} onClick={() => compare(true)}>HD</button>
        </div>
        <Resolution />
        <p>Switch quality mid-reveal or tap a card in your results to inspect it. Test pulls stay out of your collection.</p>
      </aside>
      <Mobile key={run} bootstrapSetId="151" bootstrapTab="open" bootstrapOpenRequested />
    </>
  );
}

document.title = "PackDex · 151 HD review";
createRoot(document.getElementById("root")).render(<Review />);
