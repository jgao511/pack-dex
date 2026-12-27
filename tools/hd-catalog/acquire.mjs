import { createHash } from 'node:crypto';
import { readFile, rename, writeFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const root = fileURLToPath(new URL('../../.hd-local/catalog/', import.meta.url));
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export async function atomic(path, bytes) {
  const temp = path + '.' + process.pid + '.tmp';
  await writeFile(temp, bytes);
  for (let n = 0; ; n++) {
    try { await rename(temp, path); return; }
    catch (e) { if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || n >= 5) throw e; await sleep(100 * (n + 1)); }
  }
}
const hosts = new Set(['assets.pack-dex.com', 'images.pokemontcg.io', 'images.scrydex.com']);
const cacheDir = join(root, 'cache');
const shared = [
  fileURLToPath(new URL('../hd-card-pilot/local/cache/', import.meta.url)),
  fileURLToPath(new URL('../../node_modules/.cache/packdex-scanner-visual-index/', import.meta.url))
];
const pausedUntil = new Map();
const online = !process.argv.includes('--offline');
export const traffic = { downloads: 0, bytes: 0, hits: 0, retries: 0, throttles: 0 };
export async function prepareCache() { await mkdir(cacheDir, { recursive: true }); }

function retryAfter(delay) {
  if (!delay) return 0;
  if (/^\d+$/.test(delay)) return Number(delay) * 1000;
  return Math.max(0, (Date.parse(delay) || 0) - Date.now());
}
async function download(url, host) {
  let failure;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) {
      traffic.retries++;
      await sleep(800 * 2 ** (attempt - 1) + Math.random() * 400);
    }
    while (pausedUntil.get(host) > Date.now()) await sleep(Math.min(30000, pausedUntil.get(host) - Date.now()));
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(22000) });
      if (!response.ok) {
        await response.body?.cancel();
        const code = response.status;
        if (code === 429 || code === 503) {
          traffic.throttles++;
          const wait = Math.max(10000 * 2 ** attempt, retryAfter(response.headers.get('retry-after')));
          pausedUntil.set(host, Math.max(pausedUntil.get(host) || 0, Date.now() + wait));
          console.warn('Pause', host, code, wait, 'ms');
        }
        const error = new Error('HTTP ' + code + ' from ' + host);
        error.permanent = code !== 429 && code !== 408 && code < 500;
        throw error;
      }
      if (Number(response.headers.get('content-length')) > 16e6 || !/^image\//i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        throw new Error('Unexpected response from ' + host);
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length < 1000 || body.length > 16e6) throw new Error('Unexpected image length from ' + host);
      traffic.downloads++; traffic.bytes += body.length;
      return body;
    } catch (e) {
      failure = e.cause || e;
      if (e.permanent || ['ENOTFOUND','EACCES','EPERM'].includes(failure.code)) break;
    }
  }
  throw failure;
}

export async function acquire(url) {
  const parsed = new URL(url);
  if (!hosts.has(parsed.hostname) || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) throw new Error('Unapproved URL');
  const suffix = extname(parsed.pathname).replace(/[^.a-z0-9]/gi, '').slice(0, 8) || '.img';
  const filename = sha(url) + suffix;
  const folder = join(cacheDir, filename.slice(0, 2));
  for (const dir of [folder, ...shared]) {
    try {
      const bytes = await readFile(join(dir, filename));
      traffic.hits++;
      return bytes;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (!online) throw new Error('Offline cache miss');
  const body = await download(url, parsed.hostname);
  await mkdir(folder, { recursive: true });
  await atomic(join(folder, filename), body);
  return body;
}
