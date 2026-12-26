import { build } from "vite";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_ANON_KEY;
if (url && key) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !(
    key.startsWith("sb_publishable_") || JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role === "anon"
  )) throw new Error("Expected public app configuration.");
  await writeFile(new URL("public-config.json",import.meta.url),JSON.stringify({ url, key }));
}
// Never configure the mobile client for cloud writes in this build.
process.env.VITE_SUPABASE_URL = "";
process.env.VITE_SUPABASE_ANON_KEY = "";
process.env.VITE_TURNSTILE_SITE_KEY = "";
process.chdir(fileURLToPath(new URL("../",import.meta.url)));
await build({ mode:"trade-lab",build:{outDir:"trade-local/www",emptyOutDir:true,copyPublicDir:false} });
const { cp } = await import("node:fs/promises");
for (const file of ["packdex-icon-192.png","packdex-icon-512.png","apple-touch-icon.png","card-back.webp","set-logos","mobile-manifest.webmanifest"]) {
  await cp("../public/"+file,"trade-local/www/"+file,{recursive:true});
}
