import sharp from "sharp";
import { sha } from "./acquire.mjs";

export function filename(id, hash) {
  const stem = id.replace("?", "~3f").replace("!", "~21");
  const file = stem + "-" + hash.slice(0, 16) + ".webp";
  if (!/^[A-Za-z0-9._~-]+-[a-f0-9]{16}\.webp$/.test(file)) throw new Error("Invalid output filename");
  return file;
}

// Both catalog and hand-reviewed originals use the same native-size encode.
export async function encode(id, original) {
  const webp = await sharp(original, { failOn: "warning" })
    .webp({ quality: 90, effort: 5, smartSubsample: true }).toBuffer();
  const hash = sha(webp);
  return { webp, hash, file: filename(id, hash) };
}
