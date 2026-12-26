import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { getCardImageUrl } from "../../../src/utils/assetUrls.js";
import { playPackSound } from "../lib/packSound.js";
import "./GodPackWave.css";

const MOTION_MS = 2320;
const HOLD_MS = 340;
const pulse = x => Math.exp(-x * x);
const move = (x, y) => `translate3d(${x}px,${y}px,0)`;

// Paint each small spray once. Moving the whole spray keeps its sparkle
// independent of canvas resizes, animation frame timing and the pack RNG.
function sparkField(group) {
  const lights = [];
  for (let i = group; i < 108; i += 10) {
    const x = 50 + Math.sin(i * 33.7 + 1) * 43;
    const y = 50 + Math.sin(i * i * 2.3) * 43;
    const size = .45 + ((i * 17) % 31) / 35;
    const spot = (w, h, color) =>
      `radial-gradient(ellipse ${w}px ${h}px at ${x}% ${y}%, ${color}, transparent)`;
    if (i % 9 === 0) {
      lights.push(spot(7, .7, "#fffedc"), spot(.8, 8, "#fffedc"));
    }
    lights.push(spot(size * 1.1, size * 1.92, "#fff6ba"), spot(6 * size, 6 * size, "#ff923a9c"));
  }
  return lights.join(",");
}
const sprays = Array.from({ length: 10 }, (_, i) => sparkField(i));

// The grid moves as one unit. The short, overlapping tilts travel from left
// to right. Keep all keyframes on transform and opacity, with no redraw loop.
function animateWave(root, grid, animations) {
  const bounds = root.getBoundingClientRect();
  const origin = grid?.getBoundingClientRect();
  const w = bounds.width, h = bounds.height;
  const startX = origin ? origin.left - bounds.left + origin.width / 2 : w / 2;
  const startY = origin ? origin.top - bounds.top + origin.height / 2 : h * .53;
  const scene = root.querySelector(".wave-scene");
  const width = origin?.width || w * .76;
  scene.style.width = width + "px";

  function play(node, frames, duration = MOTION_MS, delay = 0) {
    const animation = node.animate(frames, { duration, delay, fill: "both" });
    animations.push(animation);
    return animation;
  }
  const fade = (ms, opacity) => ({ offset: ms / MOTION_MS, opacity });
  const rest = move(startX, startY) + " scale(1)";
  const center = y => move(w / 2, h * .475 + y) + ` scale(${w * .927 / width})`;
  const driver = play(scene, [
    { transform: rest, opacity: grid ? 1 : 0, easing: "cubic-bezier(.27,.86,.43,1)" },
    { transform: center(-5), opacity: 1, offset: 640 / MOTION_MS, easing: "ease-in-out" },
    { transform: center(0), opacity: 1, offset: 1030 / MOTION_MS },
    { transform: center(0), opacity: 1, offset: 1760 / MOTION_MS, easing: "ease-in-out" },
    { transform: rest, opacity: 1 },
  ]);
  play(root.querySelector(".wave-shade"), [fade(0, 0), fade(480, .94), fade(1760, .94), fade(MOTION_MS, 0)]);

  const sprays = root.querySelectorAll(".wave-dust");
  root.querySelectorAll(".wave-card").forEach((node, i) => {
    const peak = 880 + (i % 5 - 2) * 160 + (i < 5 ? 38 : -38);
    const frames = [];
    for (let step = -6; step <= 6; step++) {
      const delta = step * .32;
      const hit = pulse(delta / .77);
      const y = -hit * 10.5 + 3 * pulse((delta - .95) / .48);
      frames.push({
        transform: `perspective(640px) translateY(${y}%) rotateY(${-14 * delta * hit}deg) rotateX(${hit * 7}deg) scale(${1 + hit * .057})`,
      });
    }
    play(node, frames, 556, peak - 278);
    play(node.querySelector(".wave-rim"), [
      fade(0, 0), fade(peak - 175, .28), fade(peak, 1), fade(peak + 175, .36),
      fade(1580, .36), fade(MOTION_MS, 0),
    ]);
    play(node.querySelector(".wave-shine"), [
      { transform: "translateX(-50%)" }, { transform: "translateX(50%)" },
    ], 460, peak - 230);
    const side = i < 5 ? -1 : 1;
    const dust = sprays[i];
    const lift = (x, amount) => `translate3d(${x}px,0,0) scaleY(${side * amount})`;
    play(dust, [
      { transform: lift(0, .12), opacity: 0 },
      { transform: lift(2, .48), opacity: 1, offset: .16, easing: "ease-out" },
      { transform: lift(7, .9), opacity: .48, offset: .58 },
      { transform: lift(9, 1), opacity: 0 },
    ], 1050, peak - 150);
  });
  return driver;
}

export default function GodPackWave({ stage, grid, pack, set, onComplete }) {
  const overlay = useRef(null);
  const host = stage?.closest(".onboarding-layer, .phone-shell");
  useLayoutEffect(() => {
    const root = overlay.current;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!root?.animate || motion?.matches) return onComplete();
    const original = grid || stage.querySelector(".swipe-reveal-mode");
    const animations = [];
    let driver, hold, size, cancelled = false;
    let timeout = window.setTimeout(onComplete, 1000);
    function stop() {
      if (driver) driver.onfinish = null;
      for (const animation of animations) animation.cancel();
      animations.length = 0;
    }
    function measure() {
      const next = [root.clientWidth, root.clientHeight];
      if (hold || (size && size[0] === next[0] && size[1] === next[1])) return;
      size = next;
      const elapsed = driver?.currentTime || 0;
      stop();
      driver = animateWave(root, grid, animations);
      if (elapsed) for (const animation of animations) animation.currentTime = elapsed;
      // Start the pause only after the last pose has actually landed.
      driver.onfinish = () => {
        window.clearTimeout(timeout);
        hold = window.setTimeout(onComplete, HOLD_MS);
      };
    }
    const observer = new ResizeObserver(measure);
    // Keep the original face-up grid in place until both rows can be painted.
    // Cached images can still take another frame to decode on a new element.
    root.style.visibility = "hidden";
    const images = Array.from(root.querySelectorAll("img"));
    Promise.all(images.map(image => image.decode())).then(() => {
      if (cancelled) return;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(onComplete, MOTION_MS + HOLD_MS + 800);
      measure();
      observer.observe(root);
      if (original) original.style.visibility = "hidden";
      root.style.visibility = "";
      playPackSound("finale", { delay: .32 });
    }).catch(() => {
      if (!cancelled) onComplete();
    });
    motion?.addEventListener?.("change", onComplete);
    return () => {
      cancelled = true;
      observer.disconnect();
      motion?.removeEventListener?.("change", onComplete);
      window.clearTimeout(hold);
      window.clearTimeout(timeout);
      stop();
      if (original) original.style.visibility = "";
    };
  }, [host, stage, grid, onComplete]);
  return host ? createPortal(
    <div className="god-pack-wave" aria-hidden="true" ref={overlay}>
      <div className="wave-shade" />
      <div className="wave-scene">
        <div className="wave-cards">
          {pack.map(card => (
            <div className="wave-card" key={card.id}>
              <img decoding="sync" src={getCardImageUrl({ ...card, setFolder: card.setFolder || set.setFolder || set.id })} alt="" />
              <div className="wave-rim"><div className="wave-shine" /></div>
            </div>
          ))}
        </div>
        {sprays.map((backgroundImage, i) => (
          <div key={i} className="wave-dust" style={{
            backgroundImage, left: (i % 5) * 20 + "%", top: i < 5 ? "24%" : "76%",
          }} />
        ))}
      </div>
    </div>,
    host,
  ) : null;
}
