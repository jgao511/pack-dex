import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { sets } from "../src/data/sets.js";
import { addCardsToBinder, createBinder, normalizeBinder, replaceBinderCards } from "../src/utils/binderStorage.js";

test("custom binders keep a missing slot through edits and restore it when the card returns", async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    envFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { CustomBinderView, default: Library } = await vite.ssrLoadModule("/src/components/binders/BinderSystem.jsx");
  const set = sets.find((candidate) => candidate.id === "151");
  const [first, target, last, extra] = set.cards;
  const selection = (card) => ({ setId: set.id, card });
  const empty = createBinder({ name: "Favorites" });
  const [binder] = addCardsToBinder([empty], empty.id, [first, target, last].map(selection));
  const original = structuredClone(binder);
  const collection = {
    [set.id]: { [first.id]: { count: 1 }, [last.id]: { count: 1 }, [extra.id]: { count: 1 } },
    other: { [target.id]: { count: 2 } },
  };
  const render = (current) => renderToStaticMarkup(createElement(CustomBinderView, { binder: current, collection }));
  for (const count of [2, 1]) {
    collection[set.id][target.id] = { count };
    assert.doesNotMatch(render(binder), /is-missing|>Missing</);
  }
  collection[set.id][target.id].count = 0;
  assert.match(render(binder), /2 of 3 cards owned/);
  delete collection[set.id][target.id];
  const missing = render(binder);
  assert.match(missing, /Bulbasaur, card 1, owned.*Ivysaur, card 2, missing from collection.*>Missing<.*Venusaur ex, card 3, owned/);
  assert.match(renderToStaticMarkup(createElement(Library, { binders: [binder], collection })), /2 of 3 cards owned/);
  assert.deepEqual(binder, original);

  const [expanded] = addCardsToBinder([binder], binder.id, [selection(extra)]);
  const [a, b, c, d] = expanded.cards;
  const [saved] = replaceBinderCards([binder], binder.id, [a, b, d, c]);
  const reloaded = normalizeBinder(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(reloaded.cards[1], original.cards[1]);
  assert.match(render(reloaded), /Ivysaur, card 2, missing from collection.*Charmander.*Venusaur ex/);
  collection[set.id][target.id] = { count: 1 };
  assert.doesNotMatch(render(reloaded), /is-missing|>Missing</);
  assert.match(render(reloaded), /Bulbasaur.*Ivysaur, card 2, owned.*Charmander.*Venusaur ex/);
  assert.equal(addCardsToBinder([reloaded], reloaded.id, [selection(target)])[0].cards.length, 4);
});
