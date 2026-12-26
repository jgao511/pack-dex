# PackDex Trading V2

This Windows preview runs the mobile web app on localhost. All trades take place in a temporary database on this computer.

## Open both windows

1. Extract the entire ZIP into a short, writable folder on a Windows x64 PC.
2. Double-click Start-PackDex.cmd. Keep the console open. Two Edge or Chrome windows should appear. If your browser opens two tabs, move one to a second window and use Windows + Left and Windows + Right.
3. In each window, choose **Use sample collector instead** for a quick start. The first window waits for the second. Choose **50 packs** to trade immediately or **49 packs** to unlock trading by opening one ordinary pack.
4. To use the two dedicated test accounts instead, sign in with a different account per window. They keep their own eligible pack counts. The sample cards checkbox only adds test cards. Uncheck it on both sides to try only existing cards. If neither side has listings, both collectors must mark a card for trade.

## Try one exchange

- In A, tap **Use other window’s ID** and **View trade cards**. Request a card and pick your offer. Save a display name on first use, then tap **Send offer**.
- In B, open **Incoming offers**, select the offer and review the cards from B's perspective. Tap **Accept trade**, choose a name and confirm. Check both collections and the trade history.
- To try a final-copy exchange, mark Ivysaur in A and Wartortle in B for trade. Each collector confirms giving up their own final copy. Add a card to a custom binder before the trade to see its slot change to Missing.
- To cancel, return to **Sent offers**, open a pending offer, tap **Cancel offer** and confirm. Removing a listed card also closes its pending offers. Trades that leave only one copy automatically unlist the card.
- To reset, close both windows and stop the console with Ctrl+C. Start the launcher again for a fresh pair.

## Privacy and limits

Each window uses a separate loopback port and a one-time link. Opening the launcher creates a temporary browser profile where supported. Closing the server discards the database. Browser caches and temporary profiles can remain on disk. Custom binders and display names stay local. The two fixed IDs only work inside this pair. Share opens the device's share sheet or copies an invitation. It does not create a public link.

When signing in, the login page contacts the PackDex authentication service directly, reads the collector's inventory, wishlist and pack counts, then requests sign-out of that new session. Adding sample cards never changes the imported pack count. The trading preview has no production database client. Its cards, names, binder edits and offers cannot sync back to PackDex. The ZIP contains public browser settings and no user credentials or account snapshots. Card images load over the internet from the existing PackDex artwork host.

Live awards, original pack history, price feeds and account settings are outside this preview. Existing awards and historical pack records are left untouched by the proposed trade operations.

## Development

The mobile web production build enables trading. Native builds keep trading disabled. Set VITE_PACKDEX_TRADING=1 for local development against a configured test project or VITE_PACKDEX_TRADING=0 to hide the web UI on a rebuild.

With Node 24, run npm ci, npm --prefix mobile-app ci and npm --prefix mobile-app/trade-local ci from the repository root. Run node mobile-app/trade-local/build.mjs. The optional account import uses the usual public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY settings at build time. Run node mobile-app/trade-local/server.mjs and open the two one-time URLs. The Windows bundle already includes the compiled preview, PGlite, Node.js for Windows and its license.

Run npm --prefix mobile-app/trade-local test for database and server checks. The optional browser-check.mjs, browser-check.mjs --mock-import and browser-unlock.mjs scripts need Playwright with Chromium. Their external requests are intercepted.

The fixture is for local tests only. The Windows lab uses the standalone trading section in trading.sql. It cannot apply migrations. For a hosted release use the complete mobile_trading migration in supabase/migrations before publishing the web build. The hosted version also handles a pack save retried after all its cards have been traded away. Check the backfill and both accounts before enabling the web build.

To pause trading at the database, revoke execute on public.trade_api(text,jsonb) from authenticated and rebuild with the web flag set to 0. Retain the tables and original IDs. To restore access after verification, grant execute on the function to authenticated and re-enable the web build.
