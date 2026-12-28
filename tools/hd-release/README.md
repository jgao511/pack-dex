# PackDex HD artwork

The reveal and detail views can use a second version of each card face. Grids and the pack loader continue to use the original URLs. Each web build includes a small index of eligible sets and lazy chunks for their card IDs. The files on R2 live under `hd/v1/`. The website never needs to request a cross-origin JSON manifest.

## Audit and convert

Use Node 24 and the repository's locked dependencies. Run the commands from the repository root. The ignored `.hd-local/` directory contains source images, intermediate files and verification logs. A fresh catalog run can use over 20 GB of local space.

```sh
node tools/hd-catalog/precache.mjs
node tools/hd-catalog/convert.mjs --offline
```

The catalog uses the pinned English Pokémon TCG API dataset revision in `tools/hd-catalog/catalog.mjs`. Only the URL in the matching record's `images.large` field is used. The code matches the source ID, name and collector number to a pullable PackDex entry. It processes 151 ex and special illustrations first, then other rare printings and the rest of the catalog.

Conversion runs at below-normal priority with at most two workers. It rejects small sources, unexpected proportions and large visual differences. A second comparison handles slight crop offsets using a single alignment across the whole face, checks individual regions and measures added detail. It never changes the crop for publication. Accepted originals are encoded at their native dimensions as WebP at quality 90. The file name includes a digest of the output bytes.

Rerun either command after an interruption. Check `.hd-local/catalog/status.json` before publishing. Use a fresh working directory when changing the dataset revision or validation rules so cached source files and earlier decisions cannot carry over.

## Reviewing alternate artwork

The [premium review](../../reports/hd-premium-review.csv) records the 216 original holds from 9aad779 with rarities Rare Holo Star, Rare Holo EX, Rare Holo LV.X and Rare Secret. It includes decisions, source links and dimensions. PkmnCards lists dimensions even when an image is too small to fetch. Empty archive columns mean no extra file was evaluated there. The review is a snapshot. The live holds report shrinks as verified faces ship.

For another pass, match the English set and printed number on the PkmnCards set listing. Cross-check the CardCorpus English printing via its pokemontcg-io ID map, the TCGplayer product ID from audits/pricing/verified-marketplace-products.json, Scrydex and TCGdex. Check individual Bulbagarden file histories and Malie English originals where available. Several sites mirror the same trimmed scans. The Pokumon Rayquaza image uses the same CardCorpus image ID. The Limitless Deoxys entry points back to the original API.

Inspect the whole face against the fallback, then read the set symbol, collector number, text, artwork and corners at native size. Foil patterns can differ from the digital render. Exclude changes of frame, trimmed borders, artificial enlargement, wear, glare, watermarks, photos and slabs. Both Evolutions Venusaur previews use XY Base frames and remain preview-only.

Record approved files in [reviewed.json](../hd-catalog/reviewed.json) using the exact catalog identity, printed number, English source page, credit, original URL, dimensions, review note and SHA-256 digests. Use the shared encode() in tools/hd-catalog/encode.mjs to obtain the WebP hash and byte length after inspection. Keep the earlier catalog results unchanged. Only held rows with matching approvals and public verification can ship. Adding a provider requires an explicit pair of source page and image prefixes in reviewed.mjs.

Run the reviewed pass separately from the catalog conversion. It uses two below-normal-priority workers, the same native-size WebP encoder and curl for uncached HTTPS originals. Cached originals live under .hd-local/catalog/reviewed/ by source hash. Use --offline when the originals, previews and pinned catalog are already cached. A changed source, preview or encoded file needs a new review.

```sh
node tools/hd-catalog/convert-reviewed.mjs
node tools/hd-release/sync.mjs --reviewed --upload
```

For public readback alone use `node tools/hd-release/sync.mjs --reviewed --recheck`. The regular sync below covers the automatic catalog. Both use the same append-only verification log. Run prepare after both batches have been verified.

## Publish and verify

Use the AWS CLI profile `r2` and set `PACKDEX_R2_ENDPOINT` to the account's R2 S3 endpoint. Keep credentials outside the repository. The upload targets only `s3://pokemoncards/hd/v1/` and does not delete remote files.

```sh
node tools/hd-release/sync.mjs --upload
node tools/hd-release/prepare.mjs
node tools/hd-release/prepare.mjs --write
node --test --test-concurrency=2 tests/hdAlignment.test.mjs tests/hdCardArt.test.mjs tests/hdReviewed.test.mjs tests/canonicalPhoneReveal.test.mjs
npm run build
```

The sync step reads each new file back through the production asset domain. It checks the content type, complete SHA-256 digest, pixel dimensions and full decode. To repeat the checks without uploading anything, run `node tools/hd-release/sync.mjs --recheck`.

The first prepare command reports coverage. The write step checks for pending images and protects all existing HD mappings before updating the set chunks, `src/lib/hdCardSets.json`, [coverage by set](../../reports/hd-card-coverage.json) and [cards retained at preview quality](../../reports/hd-card-holds.csv). The originalFull count covers images already at source resolution. The two hold categories record a size or aspect issue and an unconfirmed visual match.

Review and publish the website changes through the normal Pages deployment. Run `node tools/hd-release/check-live.mjs --wait` to compare the deployed desktop and mobile web chunks against the local mappings. Inspect a card from the changed set on the live site. A native app needs a new build to pick up new mappings.

For rollback, restore the previous site deployment or build with `VITE_HD_CARD_ART_BASE_URL=off`. Keep previous R2 files available for clients running older builds.
