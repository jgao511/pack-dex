import { useLayoutEffect, useRef } from "react";
import "./SwipeRareReveal.css";

// All strokes and particle paths use the approved 274px card as their reference.
const DURATION_MS = 1950;
const linear = (start, end, t) => Math.min(1, Math.max(0, (t - start) / (end - start)));
const ease = (start, end, t) => {
  const u = linear(start, end, t);
  return u * u * (3 - 2 * u);
};
const peak = (x, spread) => Math.exp(-((x / spread) ** 2));
const highlights = [
  [1.44, -146, -195, 16], [1.63, -65, -237, 15], [1.81, 132, -158, 11],
  [1.97, 105, 190, 18], [2.1, 152, 99, 10], [2.29, -149, -6, 7],
];
const waveColors = [
  [-125, "#3450ff00"], [-62, "#4856ff36"], [-24, "#2178ff6c"], [-8, "#35cfffbd"],
  [-2, "#9cffffee"], [0, "#e8ffff"], [1, "#37eaffae"], [3, "#635fff83"],
  [15, "#284dff25"], [32, "#294bff00"],
];

// Keep the visual sequence reproducible and independent of pack randomness.
function createStars() {
  let seed = 706;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palette = ["#b7fcff", "#779bff", "#cebffe", "#75deff", "#ecffff"];
  return Array.from({ length: 92 }, (_, index) => ({
    angle: Math.PI * 2 * random(),
    radius: 95 + 170 * random(),
    speed: 50 + 175 * random(),
    size: random() ** 3 * 1.7 + .23,
    delay: random() * .32,
    life: random() * .74 + .82,
    color: palette[index % palette.length],
  }));
}
const stars = createStars();

function aura(ctx, x, y, radius, color, opacity) {
  if (opacity < .005) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color + "00");
  ctx.globalAlpha = opacity;
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function sparkle(ctx, x, y, size, opacity, color) {
  if (opacity <= .01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(.12);
  aura(ctx, 0, 0, size * 1.8, color, opacity * .72);
  ctx.globalAlpha = opacity;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * .05, -size * .06, size * .74, 0);
  ctx.quadraticCurveTo(size * .04, size * .06, 0, size);
  ctx.quadraticCurveTo(-size * .04, size * .06, -size * .74, 0);
  ctx.quadraticCurveTo(-size * .04, -size * .06, 0, -size);
  ctx.fill();
  ctx.restore();
}

function ripple(ctx, t, angle, intensity) {
  if (t < 0 || t > .94) return;
  const radius = 96 + 350 * (1 - (1 - t / 1.13) ** 2.05);
  ctx.save();
  ctx.rotate(angle);
  ctx.scale(1, .96);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius + 32);
  for (const [offset, color] of waveColors) {
    gradient.addColorStop(Math.max(0, (radius + offset) / (radius + 32)), color);
  }
  ctx.globalAlpha = ease(.03, .14, t) * (1 - ease(.29, .94, t)) * intensity;
  ctx.fillStyle = gradient;
  ctx.fillRect(-radius - 34, -radius - 34, radius * 2 + 68, radius * 2 + 68);
  ctx.strokeStyle = "#9ffaff88";
  for (let i = 0; i < 4; i += 1) {
    const start = i * Math.PI * .5 + t * 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 11 - i * 3, start, start + .26 + i * .13);
    ctx.lineWidth = i % 2 ? .65 : 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawWaves(ctx, t, dark, flash) {
  aura(ctx, 0, 0, 343, "#1032ab", dark * .9);
  aura(ctx, 0, 0, 288, "#41b4ff", dark * .65);
  aura(ctx, 0, 0, 300, "#71dfff", flash * .91);
  ripple(ctx, t - 1.11, -.174, .92);
  ripple(ctx, t - 1.275, .12, .38);
  for (const star of stars) {
    const age = t - 1.09 - star.delay;
    if (age < 0 || age > star.life) continue;
    const radius = star.radius + star.speed * (1 - Math.exp(-2.48 * age));
    const x = radius * Math.cos(star.angle);
    const y = radius * Math.sin(star.angle) * 1.18 - 50 * age;
    const opacity = peak(age - .38, .52) * ease(0, .18, age) *
      (1 - ease(star.life * .43, star.life, age)) * (.73 + .25 * Math.cos(star.angle * 3 + age * 12));
    if (star.size > 1.38) {
      sparkle(ctx, x, y, 5 * star.size, opacity, star.color);
    } else {
      ctx.fillStyle = star.color;
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.arc(x, y, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export default function SwipeRareReveal({ onFinish }) {
  const nightRef = useRef(null);
  const backRef = useRef(null);
  const frontRef = useRef(null);
  const lensRef = useRef(null);

  useLayoutEffect(() => {
    const night = nightRef.current;
    const stage = night.parentElement;
    const shell = stage.closest(".phone-shell");
    const back = backRef.current.getContext("2d");
    const front = frontRef.current.getContext("2d");
    const lens = lensRef.current;
    if (!shell || !back || !front) {
      onFinish();
      return;
    }

    let box, left, top, scale, dpr;
    function measure() {
      box = stage.getBoundingClientRect();
      const bounds = shell.getBoundingClientRect();
      const width = shell.clientWidth;
      const height = shell.clientHeight;
      left = bounds.left + shell.clientLeft - box.left;
      top = bounds.top + shell.clientTop - box.top;
      scale = box.width / 274;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const layer of [night, back.canvas, front.canvas]) {
        Object.assign(layer.style, {
          width: width + "px", height: height + "px", left: left + "px", top: top + "px",
        });
      }
      for (const ctx of [back, front]) {
        if (ctx.canvas.width !== Math.round(width * dpr) || ctx.canvas.height !== Math.round(height * dpr)) {
          ctx.canvas.width = Math.round(width * dpr);
          ctx.canvas.height = Math.round(height * dpr);
        }
        ctx.globalCompositeOperation = "lighter";
      }
    }

    // The primary card stays mounted. Drive its pose and the foil pass from
    // the same clock as the waves, without triggering a React render per frame.
    function draw(elapsed) {
      const t = .98 + elapsed / 1000;
      const dark = ease(.9, 1.3, t) * (1 - ease(2.18, 2.86, t));
      const lift = (1 - (1 - linear(1.045, 1.67, t)) ** 3) * (1 - ease(2.09, 2.84, t));
      const hit = ease(1.08, 1.57, t) * (1 - ease(1.57, 2.24, t));
      const flash = peak(t - 1.28, .125);
      const yaw = -14 * hit + 9 * ease(1.45, 2.03, t) * (1 - ease(2.03, 2.76, t));
      const pitch = 7.5 * hit - 5 * ease(1.64, 2.19, t) * (1 - ease(2.19, 2.82, t));
      const roll = -4.45 * hit + 2.45 * ease(1.56, 2.1, t) * (1 - ease(2.1, 2.78, t));
      const x = 7 * hit - 4 * ease(1.6, 2.1, t) * (1 - ease(2.1, 2.78, t));
      const y = -28 * lift - 5 * hit;
      const zoom = 1 - .056 * (1 - ease(1, 1.3, t)) + .147 * lift + .034 * hit - .009 * peak(t - 2.81, .082);
      const sweep = -44 + 194 * (.55 * ease(1.27, 2.25, t) + .45 * linear(1.27, 2.25, t));
      night.style.opacity = dark;
      stage.style.setProperty("--swipe-rare-pose",
        `perspective(970px) translate3d(${x * scale}px,${y * scale}px,0) rotateZ(${roll}deg) rotateY(${yaw}deg) rotateX(${pitch}deg) scale(${zoom})`);
      stage.style.setProperty("--swipe-rare-brightness", .55 + .45 * ease(1.03, 1.31, t));
      stage.style.setProperty("--swipe-rare-aura", dark * .66 + flash * .32);
      lens.style.setProperty("--wash", flash * .42 + hit * .073);
      lens.style.setProperty("--sweep", sweep + "%");
      lens.style.setProperty("--foil", .76 * dark);

      for (const ctx of [back, front]) {
        ctx.resetTransform();
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.scale(dpr, dpr);
        ctx.translate(box.width / 2 - left, box.height / 2 - top);
        ctx.scale(scale, scale);
      }
      back.translate(x, y);
      drawWaves(back, t, dark, flash);
      aura(front, x, y - 60, 235, "#d1fbff", flash * .36);
      for (const [time, px, py, size] of highlights) {
        const brightness = peak(t - time, .113);
        sparkle(front, px, py, brightness * size, brightness, "#84f5ff");
      }
    }

    let frameId;
    const start = performance.now();
    function tick(now) {
      const elapsed = Math.max(0, now - start);
      if (elapsed >= DURATION_MS) {
        onFinish();
        return;
      }
      draw(elapsed);
      frameId = window.requestAnimationFrame(tick);
    }
    // Even a suspended graphics context must release the input lock.
    const timeout = window.setTimeout(onFinish, DURATION_MS + 300);
    // A mobile browser toolbar or orientation change can resize the viewport
    // mid-flight. Follow the new geometry without ending the animation early.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(shell);
    observer.observe(stage);
    tick(start);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timeout);
      observer.disconnect();
      stage.style.removeProperty("--swipe-rare-pose");
      stage.style.removeProperty("--swipe-rare-brightness");
      stage.style.removeProperty("--swipe-rare-aura");
    };
  }, [onFinish]);

  return (
    <>
      <span className="swipe-rare-night" ref={nightRef} aria-hidden="true" />
      <canvas className="swipe-rare-waves" ref={backRef} aria-hidden="true" />
      <span className="swipe-rare-lens" ref={lensRef} aria-hidden="true" />
      <canvas className="swipe-rare-light" ref={frontRef} aria-hidden="true" />
    </>
  );
}
