# 151 HD pilot

Run the following from the project root with Node 22.13+ and both the root and mobile dependencies installed. If the local files are already staged, only the last command is needed.

```sh
node tools/hd-card-pilot/run.mjs
node scripts/stage-hd-151.mjs tools/hd-card-pilot/local
node tools/hd-review/serve.mjs
```

Open [the local mobile app](http://127.0.0.1:5189/). The review starts on Charizard ex #199. Four fixed packs cover the 32 printings. Toggle Original and HD in Swipe or in the inspector after a pack finishes. Auto and Tap use HD on enlarged reveals. The controls and fixed packs exist only in this local server. It disables pack writes and remote connections. Original switches the displayed image while the review keeps its cache.

Use `--offline` on the first command to repeat validation from the download cache. The downloader checks the catalog ID, name, number, dimensions and visual match against the existing PackDex image. It reads the large PNG URL from the pinned Pokémon TCG API data and preserves that pixel size when encoding WebP at quality 90. Downloaded files, reports and staged images are ignored by Git.

The review server uses locally staged WebPs. The real site uses versioned files under `https://assets.pack-dex.com/hd/v1/`. Both apps load one availability list per set on demand from the app build. Publish and verify each image before adding it to `src/lib/hd-manifests`. An update to an availability list requires a new build. To disable HD for an entire build, set `VITE_HD_CARD_ART_BASE_URL=off`. The original preview URLs remain unchanged.

The image loader tests run with `node --test tests/hdCardArt.test.mjs` and need no account or network.
