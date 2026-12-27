import sharp from "sharp";

// A second opinion for held images with an independently verified printing ID.
// Fit a single small crop correction for the entire card, never individual regions.
const width = 160, height = 224;
const cx = (width - 1) / 2, cy = (height - 1) / 2;
const regions = {
  full: [4, 5, 156, 219],
  heading: [5, 5, 155, 32],
  leftArt: [6, 32, 80, 112],
  rightArt: [80, 32, 154, 112],
  text: [6, 112, 154, 198],
  leftFooter: [6, 198, 80, 219],
  rightFooter: [80, 198, 154, 219],
};

async function grid(image) {
  const rgb = await image.flatten({ background: "#fff" }).toColourspace("srgb")
    .resize(width, height, { fit: "fill" }).blur(0.6).raw().toBuffer();
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * rgb[3 * i] + 0.587 * rgb[3 * i + 1] + 0.114 * rgb[3 * i + 2];
  }
  return { rgb, gray };
}

function sample(data, x, y, channels = 1, channel = 0) {
  const u = Math.floor(x), v = Math.floor(y);
  const p = (v * width + u) * channels + channel;
  const q = p + width * channels;
  const fx = x - u, fy = y - v;
  return (1 - fy) * ((1 - fx) * data[p] + fx * data[p + channels])
    + fy * ((1 - fx) * data[q] + fx * data[q + channels]);
}

function align(a, b) {
  // Coarse to fine search. Translation is bounded to 1.2 pixels and scale to 1.8%.
  let fit = { sx: 1, sy: 1, dx: 0, dy: 0 };
  for (const step of [0.012, 0.004, 0.00133, 0.00044]) {
    const start = fit;
    let best = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const sx = start.sx + i * step, sy = start.sy + j * step;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const dx = start.dx + u * step * 64, dy = start.dy + v * step * 64;
        let error = 0;
        for (let y = 6; y < height - 5; y += 5) {
          const by = (y - cy) * sy + cy + dy;
          for (let x = 6; x < width - 5; x += 5) {
            const bx = (x - cx) * sx + cx + dx;
            const d = a[y * width + x] - sample(b, bx, by);
            error += d * d;
          }
        }
        if (error < best) {
          best = error;
          fit = { sx, sy, dx, dy };
        }
      }
    }
  }
  return fit;
}

function measure(a, b, { sx, sy, dx, dy }, [x0, y0, x1, y1]) {
  const n = (x1 - x0) * (y1 - y0);
  let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, colorError = 0, outliers = 0;
  for (let y = y0; y < y1; y++) {
    const by = (y - cy) * sy + cy + dy;
    for (let x = x0; x < x1; x++) {
      const bx = (x - cx) * sx + cx + dx;
      const i = y * width + x;
      const va = a.gray[i], vb = sample(b.gray, bx, by);
      sa += va; sb += vb; aa += va * va; bb += vb * vb; ab += va * vb;
      let worst = 0;
      for (let k = 0; k < 3; k++) {
        const diff = Math.abs(a.rgb[i * 3 + k] - sample(b.rgb, bx, by, 3, k));
        colorError += diff;
        worst = Math.max(worst, diff);
      }
      if (worst > 30) outliers++;
    }
  }
  const denom = Math.sqrt((n * aa - sa * sa) * (n * bb - sb * sb));
  return {
    correlation: denom > 0 ? (n * ab - sa * sb) / denom : 0,
    colorError: colorError / (3 * n),
    outliers: outliers / n,
  };
}

// At the same display size, clean digital originals have sharper fine strokes
// than a resized preview. Only test detail after the identity and color checks.
async function detail(image) {
  const w = width * 3, h = height * 3;
  const pixels = await image.flatten({ background: "#fff" }).resize(w, h, { fit: "fill" })
    .greyscale().raw().toBuffer();
  let sum = 0;
  for (let y = 16; y < h - 16; y += 2) for (let x = 16; x < w - 16; x += 2) {
    const i = y * w + x;
    sum += Math.abs(4 * pixels[i] - pixels[i - 1] - pixels[i + 1] - pixels[i - w] - pixels[i + w]);
  }
  return sum;
}

export async function alignedMatch(previewBuffer, originalBuffer) {
  if (!Buffer.isBuffer(previewBuffer) || !Buffer.isBuffer(originalBuffer)) return { pass: false, reason: "buffer" };
  try {
    const images = [previewBuffer, originalBuffer].map(bytes => sharp(bytes, { failOn: "warning", limitInputPixels: 16e6 }));
    const [p, o] = await Promise.all(images.map(image => image.metadata()));
    if (o.width < 600 || o.height < 800 || (o.pages || 1) !== 1 || (p.pages || 1) !== 1 ||
        p.width < width || p.height < height || o.width < 1.5 * p.width || o.height < 1.5 * p.height ||
        Math.abs(o.width / o.height - p.width / p.height) > 0.016 || Math.abs(o.width / o.height - 0.716) > 0.025) {
      return { pass: false, reason: "size" };
    }
    const [a, b] = await Promise.all(images.map(image => grid(image.clone())));
    const fit = align(a.gray, b.gray);
    const scores = Object.fromEntries(Object.entries(regions).map(([key, bounds]) => [key, measure(a, b, fit, bounds)]));
    const matched = scores.full.correlation >= 0.995 && scores.full.colorError <= 3.5 && scores.full.outliers <= 0.0008 &&
      Object.values(scores).every(s => s.correlation >= 0.985 && s.colorError <= 6 && s.outliers <= 0.003);
    if (!matched) return { pass: false, reason: "alignment", fit, scores };
    const [low, high] = await Promise.all(images.map(detail));
    const detailGain = low > 0 ? high / low : 0;
    return { pass: detailGain >= 1.8, fit, scores, detailGain };
  } catch {
    return { pass: false, reason: "decode" };
  }
}
