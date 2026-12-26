import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./swap.css";

const duration = 1680;

// Measure the two visible prints before the accepted exchange refreshes inventory.
// A missing image, reduced motion, or an unsupported browser goes straight to the receipt.
export function captureTradeCards(pair) {
  const shell = pair?.closest(".phone-shell");
  if (!shell || !shell.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const cards = Array.from(pair.querySelectorAll(".tr-card > img"), img => ({
    src: img.currentSrc || img.src, loaded: img.complete && img.naturalWidth > 0, rect: img.getBoundingClientRect()
  }));
  if (cards.length !== 2 || cards.some(c => !c.loaded || !c.rect.width)) return null;
  return { shell, cards };
}

function poses(card, incoming, bounds, receipt) {
  const {width:w, height:h, left, top} = bounds;
  const center = rect => [rect.left - left + rect.width / 2, rect.top - top + rect.height / 2];
  const [startX,startY] = center(card);
  const [endX,endY] = center(receipt);
  const side = incoming ? 1 : -1;
  const midX = w / 2, midY = h * .46;
  const radius = Math.min(w * .235, h * .16);
  const lift = Math.min(w * .305, h * .205);
  const size = Math.min(w * .355, h * .24);
  const keys = [];
  function pose(offset, x, y, width, tilt, turn, opacity = 1) {
    keys.push({ offset, opacity,
      transform: `translate3d(${x-card.width/2}px,${y-card.height/2}px,0) perspective(750px) rotateZ(${tilt}deg) rotateY(${turn}deg) scale(${width/card.width})`
    });
  }
  pose(0,startX,startY,card.width,0,0);
  keys[0].easing = "cubic-bezier(.18,.72,.23,1)";
  // The prints follow opposite halves of the same ellipse, rolling gently as they pass.
  for (let n=0;n<=30;n++) {
    const t = n / 30;
    const angle = Math.PI * t * t * (3 - 2 * t);
    const depth = side * Math.sin(angle);
    pose(.17 + .47*t, midX + side*radius*Math.cos(angle), midY + depth*lift,
      size*(1 + .085*depth), side*(5*Math.cos(angle) + 9*Math.sin(angle)), 24*depth);
  }
  pose(.71,midX-side*radius,midY,size,-side*3,0);
  keys.at(-1).easing = "cubic-bezier(.34,0,.16,1)";
  if (incoming) {
    pose(.94,endX,endY,receipt.width*1.025,0,0);
    pose(1,endX,endY,receipt.width,0,0);
  } else {
    pose(.91,w+size,midY-size*.55,size*.55,18,-40,0);
  }
  return keys;
}

export default function TradeSwap({ exchange, onFinish }) {
  const stage = useRef(null);
  useLayoutEffect(() => {
    const node = stage.current;
    const result = exchange.shell.querySelector(".tr-done .tr-card > img");
    if (!result) { onFinish(null); return; }
    // The success screen may be shorter than the review on a small phone.
    result.closest(".screen-content").scrollTop = 0;
    const target = result.getBoundingClientRect();
    const bounds = node.getBoundingClientRect();
    const options = { duration, fill:"both" };
    const tracks = Array.from(node.querySelectorAll(".tr-flight"), (element,i) =>
      element.animate(poses(exchange.cards[i].rect, i===1, bounds, target),options));
    const fade = node.animate([{opacity:1},{opacity:1,offset:.89},{opacity:0}],options);
    const finish = () => onFinish(null);
    fade.onfinish = finish;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener?.("change",finish);
    window.addEventListener("resize",finish);
    return () => {
      fade.onfinish = null;
      fade.cancel();
      tracks.forEach(track => track.cancel());
      motion.removeEventListener?.("change",finish);
      window.removeEventListener("resize",finish);
    };
  },[exchange,onFinish]);

  return createPortal(<div ref={stage} className="tr-swap" aria-hidden="true">
    <div className="tr-glow"/>
    {exchange.cards.map(({src,rect},i) =>
      <div key={src} className={i===0 ? "tr-flight" : "tr-flight tr-take"} style={{width:rect.width,height:rect.height}}>
        <img alt="" src={src} draggable={false}/>
      </div>)}
  </div>,exchange.shell);
}
