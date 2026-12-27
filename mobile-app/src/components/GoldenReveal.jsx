import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import HdCardImage from "../../../src/components/HdCardImage.jsx";
import "./GoldenReveal.css";

// The original choreography has a half-second lead-in. Start at first contact.
const CONTACT = 0.5;
export const GOLDEN_DURATION_MS = 3580;
const ASPECT = 0.716;
const PERSPECTIVE = 980;
const radians = Math.PI / 180;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);
const ease = (start, end, t) => smooth(clamp((t - start) / (end - start)));

function makeFlight({ x, y, width, cx, cy, scale }) {
  // Resistance and landing are relative to the actual grid slot. The middle
  // of the flight is relative to the screen, even when the grid has scrolled.
  const slot = (t, dx, dy, size, ...angles) =>
    [t, x + dx, y + dy, width * size / 63, ...angles];
  const center = (t, dx, dy, size, ...angles) =>
    [t, cx + dx * scale, cy + dy * scale, size * scale, ...angles];
  const offsetX = (x - cx) / scale;
  const offsetY = (y - cy) / scale;
  // Seconds, center x/y, width, pitch, yaw, roll.
  const keys = [
    slot(0.50, 0, 0, 63, 0, 0, 0),
    slot(0.64, 1, 3, 55, -10, 7, 2),
    slot(0.78, -1, -2, 67, 7, -8, -3),
    slot(0.92, 0, 1, 59, -4, 7, 2),
    slot(1.05, 1, 1, 62, -3, -6, -1),
    slot(1.12, 2, 2, 61, -5, -9, -2),
    center(1.31, offsetX * 0.59, offsetY * 0.74, 157, 12, 9, -9),
    center(1.48, offsetX * 0.09, offsetY * 0.33, 234, 5, 68, -5),
    center(1.55, 1, -9, 248, 2, 111, -2),
    center(1.76, -2, 4, 278, -5, 186, 2.4),
    center(1.98, 0, -1, 261, 2, 177, -0.8),
    center(2.23, 0, -4, 264, 0.3, 180, 0.1),
    center(2.75, 0, -8, 264, -1, 182, 0.5),
    center(3.09, 0, -5, 265, 0, 180, 0),
    center(3.24, -2, -2, 269, 1, 178, -1),
    center(3.52, offsetX * 0.29, offsetY * 0.24, 188, 6, 166, 5.5),
    slot(3.85, 0, 0, 62, -0.5, 181, -0.4),
    slot(3.95, 0, 0, 64, 0, 180, 0),
    slot(4.08, 0, 0, 63, 0, 180, 0),
  ];

  // Monotone cubic interpolation stops on reversals without overshooting.
  const slopes = keys.map((key, i) => key.map((value, j) => {
    const before = keys[i - 1];
    const after = keys[i + 1];
    if (!before || !after) return 0;
    const left = (value - before[j]) / (key[0] - before[0]);
    const right = (after[j] - value) / (after[0] - key[0]);
    return left * right <= 0 ? 0 : 2 * left * right / (left + right);
  }));
  return (t) => {
    const next = keys.findIndex(([time]) => time > t);
    if (next < 0) return keys.at(-1);
    const a = keys[next - 1];
    const b = keys[next];
    const dt = b[0] - a[0];
    const u = (t - a[0]) / dt;
    return a.map((v, j) => v + (b[j] - v) * smooth(u) +
      dt * u * (1 - u) * ((1 - u) * slopes[next - 1][j] - u * slopes[next][j]));
  };
}

function makeParticles() {
  let seed = 158;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: 76 }, (_, i) => {
    const angle = random() * 2 * Math.PI;
    return { i, angle, dx: Math.cos(angle), dy: Math.sin(angle),
      speed: random(), life: random(), delay: random() * 0.33, size: random() };
  });
}

const particles = makeParticles();
const colors = new Map();
function glow(ctx, x, y, rx, ry, color, alpha) {
  if (alpha < 0.002 || rx <= 0 || ry <= 0) return;
  // All glows use the same unit disc, stretched and tinted at draw time.
  if (!colors.has(color)) {
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [radius, opacity] of [[0, 1], [0.22, 0.67], [0.5, 0.28], [0.82, 0.045], [1, 0]]) {
      fill.addColorStop(radius, `rgba(${color},${opacity})`);
    }
    colors.set(color, fill);
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = colors.get(color);
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function star(ctx, x, y, r, alpha) {
  if (alpha < 0.01) return;
  glow(ctx, x, y, r * 1.6, r * 1.6, "255,146,65", 0.72 * alpha);
  glow(ctx, x, y, r * 1.8, r * 0.12, "255,221,150", alpha);
  glow(ctx, x, y, r * 0.15, r, "255,245,177", alpha);
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = "#fffbe6";
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(-r * 0.04, -r * 0.04, 0, -r);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fill();
  ctx.restore();
}

function drawEmbers(ctx, scene, t, x, y, w, h, charge, radiate) {
  const { cx, cy, scale, header } = scene;
  if (radiate > 0.001) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, w * 1.31);
    ctx.rotate(-t * 0.12);
    const beam = ctx.createLinearGradient(0, 0, 1, 0);
    beam.addColorStop(0, "#ffb055");
    beam.addColorStop(0.4, "#ffa547");
    beam.addColorStop(1, "#ff763800");
    ctx.fillStyle = beam;
    for (let i = 0; i < 50; i++) {
      const p = particles[i];
      ctx.save();
      ctx.rotate(p.angle);
      ctx.scale(0.77 + p.speed * 0.34, 0.01 + p.size * 0.055);
      ctx.globalAlpha = radiate * (0.23 + p.life * 0.75);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1, -1);
      ctx.lineTo(1, 1);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  for (const p of particles) {
    if (charge > 0.01 && p.i < 24) {
      const k = (t - 0.62 + p.life * 2) % 1;
      glow(ctx, x + w * p.dx * (0.55 + 0.47 * k), y + h * p.dy * (0.56 + 0.32 * k) - k * 25,
        1.7, 2.5, "255,174,54", Math.sin(k * Math.PI) * charge * 1.35);
    }
    const age = t - 1.48 - p.delay;
    const u = age / (1 + 0.91 * p.life);
    if (u <= 0 || u >= 1) continue;
    const distance = 90 + (1 - (1 - u) ** 4) * (70 + 128 * p.speed);
    const px = cx + scale * (distance * p.dx + Math.sin(4 * age + p.angle) * 7);
    const py = cy + scale * (distance * 1.33 * p.dy - 56 * age);
    const fade = ease(0, 0.09, age) * (1 - ease(0.32, 1, u)) * ease(header, header + 75, py);
    const flicker = fade * (0.5 + 0.5 * Math.sin(6 * age + p.i) ** 2);
    const r = (0.55 + p.size) * scale;
    glow(ctx, px, py, 5 * r, 6 * r, "255,124,26", 0.6 * flicker);
    glow(ctx, px, py, 1.6 * r, 2.6 * r, "255,231,157", 1.5 * flicker);
    if (p.i % 8 === 0) star(ctx, px, py, r * 5, flicker);
  }
}

function drawFrame(scene, layers, t) {
  const { width, height, header, scale } = scene;
  const { card, face, gloss, band, rim, backdrop, back, front } = layers;
  const [, x, y, w, pitch, yaw, roll] = scene.pose(t);
  const h = w / ASPECT;
  const flipped = yaw > 90;
  const ry = yaw - (flipped ? 180 : 0);
  const rise = (a, b) => ease(a, b, t);
  const peak = (center, spread) => Math.exp(-(((t - center) / spread) ** 2));
  const dim = 0.945 * rise(0.91, 1.56) * (1 - rise(3.30, 3.91));
  const burst = peak(1.69, 0.14);
  const charge = rise(0.52, 0.95) * (1 - rise(1.26, 1.73));
  const ember = 0.77 * charge + 0.42 * peak(0.76, 0.10) + 0.85 * peak(1.10, 0.16)
    + 0.69 * rise(1.47, 1.72) * (1 - rise(3.26, 3.87)) + 0.85 * burst
    + 0.72 * peak(3.86, 0.15) + 0.17 * rise(3.76, 4.19);

  backdrop.style.opacity = dim;
  card.style.transform = `translate3d(${x}px,${y}px,0) perspective(${PERSPECTIVE}px) rotateZ(${roll}deg) rotateX(${pitch}deg) rotateY(${ry}deg) scale(${w / 280})`;
  card.style.borderRadius = Math.min(22, 3360 / w) + "px";
  card.style.setProperty("--ember", clamp(ember));
  face.style.visibility = flipped ? "visible" : "hidden";
  gloss.style.opacity = 0.77 * charge + 0.3 * dim + 0.53 * burst;
  band.style.opacity = 0.67 * rise(1.60, 1.88) * (1 - rise(2.5, 2.82))
    + 0.54 * rise(0.66, 0.76) * (1 - rise(1.05, 1.20));
  band.style.backgroundPositionX = 100 * (1 - (t < 1.40 ? rise(0.66, 1.16) : rise(1.65, 2.77))) + "%";
  rim.style.opacity = clamp(ember * 0.76 + 0.42 * burst);

  back.clearRect(0, 0, width, height);
  front.clearRect(0, 0, width, height);
  back.save();
  back.beginPath();
  back.rect(0, header, width, height - header);
  back.clip();
  glow(back, x, y, w * 1.37, h * 1.30, "92,37,142", 0.54 * clamp(ember));
  glow(back, x, y, w * 0.98, h * 0.87, "246,76,26", 0.66 * ember);
  glow(back, x, y, w * 0.79, h * 0.77, "255,154,30", 0.56 * ember);
  const radiate = burst * 0.29 + rise(1.47, 1.86) * 0.065 * (1 - rise(2.88, 3.48));
  drawEmbers(back, scene, t, x, y, w, h, charge, radiate);
  back.restore();

  if (t < 0.89) {
    const u = (t - CONTACT) / 0.39;
    glow(front, scene.x, scene.y, 22, 22, "255,249,222", 0.57 * peak(0.57, 0.077));
    front.beginPath();
    front.arc(scene.x, scene.y, 4 + 43 * (1 - (1 - u) ** 2), 0, 2 * Math.PI);
    front.lineWidth = 1.8 - 0.95 * u;
    front.strokeStyle = `rgba(255,245,214,${(1 - u) ** 2 * 0.95})`;
    front.stroke();
  }

  // Match the CSS card's perspective so each glint lands on its moving edge.
  function glint(u, v, size, time, spread) {
    const alpha = peak(time, spread);
    if (alpha < 0.01) return;
    const z = -w * u * Math.sin(ry * radians);
    const px = w * u * Math.cos(ry * radians);
    const py = h * v * Math.cos(pitch * radians) - z * Math.sin(pitch * radians);
    const depth = z * Math.cos(pitch * radians) + h * v * Math.sin(pitch * radians);
    const k = PERSPECTIVE / (PERSPECTIVE - depth);
    const dx = px * Math.cos(roll * radians) - py * Math.sin(roll * radians);
    const dy = px * Math.sin(roll * radians) + py * Math.cos(roll * radians);
    star(front, x + k * dx, y + k * dy, size * scale, alpha);
  }
  glint(-0.48, -0.42, 15, 0.97, 0.15);
  glint(0.46, 0.48, 11, 1.10, 0.13);
  glint(-0.48, -0.47, 27, 1.86, 0.17);
  glint(0.49, -0.34, 23, 2.37, 0.15);
  glint(0.41, 0.49, 16, 2.57, 0.14);
  glint(0.46, -0.48, 16, 3.93, 0.14);
  glow(front, x, y, w * 0.72, h * 0.75, "255,210,129", 0.25 * peak(1.60, 0.10));
}

export default function GoldenReveal({ source, card, set, faceSrc, backSrc, onComplete, speed = 1 }) {
  const host = source?.closest(".onboarding-layer, .phone-shell");
  const overlay = useRef(null);
  const done = useRef(onComplete);
  useLayoutEffect(() => { done.current = onComplete; }, [onComplete]);
  useLayoutEffect(() => {
    const root = overlay.current;
    if (!root || !source.isConnected) {
      done.current();
      return;
    }
    const layers = {};
    for (const name of ["card", "face", "gloss", "band", "rim", "backdrop"]) {
      layers[name] = root.querySelector(".golden-reveal-" + name);
    }
    for (const name of ["back", "front"]) {
      layers[name] = root.querySelector(".golden-reveal-" + name).getContext("2d");
      if (!layers[name]) {
        done.current();
        return;
      }
    }

    let scene;
    function measure() {
      const bounds = root.getBoundingClientRect();
      const slot = source.getBoundingClientRect();
      const brand = host.querySelector(".mobile-brand-header")?.getBoundingClientRect();
      const header = Math.max(0, brand ? brand.bottom - bounds.top + 6 : 0);
      const { width, height } = bounds;
      const scale = Math.max(0.01, Math.min(width / 402, (height - header - 24) / 410));
      scene = {
        x: slot.left - bounds.left + slot.width / 2,
        y: slot.top - bounds.top + slot.height / 2,
        width, height, scale, header,
        cx: width / 2,
        cy: Math.max(height / 2 - 2, header + 205 * scale + 12),
      };
      scene.pose = makeFlight({ ...scene, width: slot.width });
      layers.backdrop.style.top = Math.max(0, header - 17) + "px";
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const ctx of [layers.back, layers.front]) {
        const canvas = ctx.canvas;
        if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalCompositeOperation = "lighter";
      }
    }

    measure();
    let frame;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    function tick(now) {
      const elapsed = Math.max(0, now - start) * speed;
      if (motion?.matches || elapsed >= GOLDEN_DURATION_MS) {
        done.current();
        return;
      }
      drawFrame(scene, layers, CONTACT + elapsed / 1000);
      frame = requestAnimationFrame(tick);
    }
    tick(start);
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(source);
    host.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener("scroll", measure, true);
    };
  }, [source, host, speed]);

  return host ? createPortal(
    <div className="golden-reveal" aria-hidden="true" ref={overlay}>
      <div className="golden-reveal-backdrop" />
      <canvas className="golden-reveal-back" />
      <div className="golden-reveal-card">
        <div className="golden-reveal-surface">
          <img src={backSrc} alt="" />
          <HdCardImage className="golden-reveal-face" card={card} set={set} src={faceSrc} alt="" />
          <div className="golden-reveal-gloss" />
          <div className="golden-reveal-band" />
          <div className="golden-reveal-rim" />
        </div>
      </div>
      <canvas className="golden-reveal-front" />
    </div>,
    host,
  ) : null;
}
