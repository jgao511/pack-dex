import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { alignedMatch } from "../tools/hd-catalog/alignment.mjs";

sharp.concurrency(1);

// Repeated geometric motifs provide both broad color regions and fine strokes.
const original = await sharp(Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="720" height="1008">
    <defs>
      <pattern id="tile" width="113" height="93" patternUnits="userSpaceOnUse">
        <rect width="113" height="93" fill="#eaeedb"/>
        <circle cx="38" cy="42" r="33" fill="#22776d"/>
        <path d="M52 80L95 8L110 78Z" fill="#e39052"/>
        <path d="M4 22H100M4 28H100M4 34H100M4 40H100" stroke="#393752" stroke-width="2"/>
      </pattern>
    </defs>
    <rect width="720" height="1008" fill="url(#tile)"/>
  </svg>
`)).png().toBuffer();
const preview = await sharp(original).extract({ left: 3, top: 1, width: 716, height: 1004 })
  .resize(240, 336, { fit: "fill" }).png().toBuffer();

test("a small asymmetric crop still matches when the original contains finer detail", async () => {
  const match = await alignedMatch(preview, original);
  assert.equal(match.pass, true, JSON.stringify(match));
  assert.ok(match.fit.sx < 1 && match.fit.sy < 1);
});

test("a different printing with the same artwork but a changed footer fails", async () => {
  const swapped = await sharp(original).composite([{
    input: { create: { width: 86, height: 30, channels: 3, background: "#252039" } },
    left: 60, top: 930,
  }]).png().toBuffer();
  const match = await alignedMatch(preview, swapped);
  assert.equal(match.pass, false);
  assert.equal(match.reason, "alignment");
});

test("resizing the preview cannot create HD detail", async () => {
  const enlarged = await sharp(preview).resize(720, 1008).png().toBuffer();
  const match = await alignedMatch(preview, enlarged);
  assert.equal(match.pass, false);
  assert.ok(match.detailGain < 1.8);
});

test("undersized and corrupt originals fail closed", async () => {
  assert.deepEqual(await alignedMatch(preview, preview), { pass: false, reason: "size" });
  assert.deepEqual(await alignedMatch(preview, Buffer.from("bad image")), { pass: false, reason: "decode" });
});
