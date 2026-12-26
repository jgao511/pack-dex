import assert from "node:assert/strict";
import test from "node:test";
import { createTradeLab } from "./db.mjs";

const players = () => [0, 1].map(() => ({ id: crypto.randomUUID(), collection: [], wishlist: [], eligiblePacks: 50 }));
const card = cardId => ({ setId: "151", cardId });
const row = card_id => ({ set_id: "151", card_id });
const quantity = (player, id) => player.collection.find(entry => entry.card_id === id)?.quantity;

test("sample trades expose listed cards only and exchange one copy from each account", async t => {
  const users = players();
  users[0].collection.push(
    { ...row("151-166-bulbasaur"), quantity: 1 },
    { ...row("151-173-pikachu"), quantity: 5 },
  );
  const lab = await createTradeLab(users);
  t.after(() => lab.close());
  const [a, b] = await Promise.all([lab.call(0, "home"), lab.call(1, "home")]);
  assert.equal(a.code, "A1A1A1A1");
  assert.equal(b.code, "B2B2B2B2");
  assert.equal(a.displayName, null);
  assert.equal(b.displayName, null);
  assert.equal(a.eligiblePacks, 50);
  const give = card("151-166-bulbasaur");
  const get = card("151-168-charmander");
  const [beforeA, beforeB] = await Promise.all([lab.read(0), lab.read(1)]);
  assert.equal(quantity(beforeA, give.cardId), 2);
  assert.equal(quantity(beforeA, "151-173-pikachu"), 5);
  assert.equal(quantity(beforeA, get.cardId), undefined);
  assert.equal(quantity(beforeB, "151-149-dragonite"), 2);
  assert.equal(quantity(beforeA, "151-2-ivysaur"), 1);
  assert.equal(quantity(beforeB, "151-8-wartortle"), 1);
  assert.equal((await lab.call(0, "send", { code: b.code, give, get })).ok, false);
  assert.equal((await lab.call(0, "name", { displayName: "Aster" })).ok, true);
  assert.equal((await lab.call(1, "name", { displayName: "Birch" })).ok, true);
  assert.deepEqual(await lab.call(0, "lookup", { code: b.code }), {
    code: b.code, displayName: "Birch",
    listings: [get, card("151-170-squirtle"), card("151-200-blastoise-ex")],
  });
  const hidden = await lab.call(0, "send", { code: b.code, give, get: card("151-149-dragonite") });
  assert.equal(hidden.ok, false);

  const { ok, id } = await lab.call(0, "send", { code: b.code, give, get });
  assert.equal(ok, true);
  const [sent, received] = await Promise.all([lab.call(0, "home"), lab.call(1, "home")]);
  const outgoing = sent.offers[0];
  assert.equal(outgoing.id, id);
  assert.equal(outgoing.direction, "outgoing");
  assert.equal(outgoing.status, "pending");
  assert.equal(outgoing.partner, b.code);
  assert.equal(outgoing.partnerName, "Birch");
  assert.deepEqual(outgoing.give, give);
  assert.deepEqual(outgoing.get, get);
  assert.deepEqual(received.offers, [{ ...outgoing, partner: a.code, partnerName: "Aster", direction: "incoming", give: get, get: give }]);
  assert.equal((await lab.call(0, "accept", { id })).ok, false);
  assert.equal((await lab.call(1, "cancel", { id })).ok, false);
  assert.deepEqual(await lab.read(0), beforeA);
  assert.deepEqual(await lab.read(1), beforeB);

  const results = await Promise.all([lab.call(1, "accept", { id }), lab.call(1, "accept", { id })]);
  assert.equal(results.filter(result => result.ok).length, 1);
  for (const index of [0, 1]) {
    const player = await lab.read(index);
    assert.equal(quantity(player, give.cardId), 1);
    assert.equal(quantity(player, get.cardId), 1);
    assert.deepEqual(player.wishlist, [row(index === 0 ? "151-170-squirtle" : "151-173-pikachu")]);
    const home = await lab.call(index, "home");
    assert.equal(home.offers[0].status, "accepted");
    assert.equal(home.listings.length, 2);
  }

  const singleA = card("151-2-ivysaur"), singleB = card("151-8-wartortle");
  assert.equal((await lab.call(0, "list", singleA)).ok, true);
  assert.equal((await lab.call(1, "list", singleB)).ok, true);
  const offer = { code: b.code, give: singleA, get: singleB };
  assert.equal((await lab.call(0, "send", offer)).ok, false);
  const swap = await lab.call(0, "send", { ...offer, confirmLast: true });
  assert.equal(swap.ok, true);
  assert.equal((await lab.call(1, "accept", { id: swap.id })).ok, false);
  assert.equal((await lab.call(1, "accept", { id: swap.id, confirmLast: true })).ok, true);
  const [afterA, afterB] = await Promise.all([lab.read(0), lab.read(1)]);
  assert.equal(quantity(afterA, singleA.cardId), undefined);
  assert.equal(quantity(afterA, singleB.cardId), 1);
  assert.equal(quantity(afterB, singleB.cardId), undefined);
  assert.equal(quantity(afterB, singleA.cardId), 1);
});

test("without extras, local packs and wishlist changes are isolated and retries are safe", async t => {
  const users = players();
  const pikachu = "151-25-pikachu";
  const eevee = "151-133-eevee";
  users[0].collection.push({ ...row(pikachu), quantity: 3 });
  const lab = await createTradeLab(users, { extras: false });
  t.after(() => lab.close());
  assert.deepEqual(await lab.read(1), { collection: [], wishlist: [], packs: 50, eligiblePacks: 50 });
  assert.deepEqual((await lab.call(0, "home")).listings, []);
  await assert.rejects(lab.read("0"), /Invalid local player/);
  await assert.rejects(lab.call(2, "home"), /Invalid local player/);
  const pack = { setId: "151", cardIds: [pikachu, pikachu, eevee], eventId: "one-pack" };
  const [first, retry, other] = await Promise.all([
    lab.addPull(0, pack), lab.addPull(0, pack), lab.addPull(1, { ...pack, cardIds: [eevee] }),
    lab.wish(0, card("151-150-mewtwo"), true), lab.wish(1, card("151-149-dragonite"), true),
  ]);
  assert.equal([first, retry].filter(result => result.duplicate).length, 1);
  assert.deepEqual(other, { ok: true, duplicate: false });
  const [a, b] = await Promise.all([lab.read(0), lab.read(1)]);
  assert.equal(quantity(a, pikachu), 5);
  assert.equal(quantity(a, eevee), 1);
  assert.deepEqual(a.wishlist, [row("151-150-mewtwo")]);
  assert.equal(a.packs, 51);
  assert.equal(a.eligiblePacks, 51);
  assert.deepEqual(b, { collection: [{ ...row(eevee), quantity: 1 }], wishlist: [row("151-149-dragonite")], packs: 51, eligiblePacks: 51 });
  assert.equal((await lab.call(1, "list", card(eevee))).ok, true);
  await lab.wish(1, card("151-149-dragonite"), false);
  assert.deepEqual((await lab.read(1)).wishlist, []);
  const pending = lab.read(0);
  await lab.close();
  assert.deepEqual(await pending, a);
  await assert.rejects(lab.read(0), /closed/);
});

test("extras never bypass the gate, welcome rewards and retries do not unlock trading", async t => {
  const users = players();
  Object.assign(users[0], { packs: 62, eligiblePacks: 49 });
  Object.assign(users[1], { packs: 1002, eligiblePacks: 1001 });
  const lab = await createTradeLab(users);
  t.after(() => lab.close());
  const give = card("151-166-bulbasaur");
  const locked = await lab.call(0, "home");
  assert.equal(locked.eligiblePacks, 49);
  assert.deepEqual(locked.listings, []);
  assert.equal(quantity(await lab.read(0), give.cardId), 2);
  assert.equal((await lab.call(0, "list", give)).ok, false);
  assert.equal((await lab.call(1, "home")).listings.length, 3);
  assert.equal((await lab.read(1)).eligiblePacks, 1001);

  const reward = { eventId: "welcome-god-pack:test", setId: "151", cardIds: ["151-25-pikachu"] };
  await lab.addPull(0, reward);
  assert.equal((await lab.addPull(0, reward)).duplicate, true);
  assert.equal((await lab.read(0)).packs, 63);
  assert.equal((await lab.read(0)).eligiblePacks, 49);
  assert.equal((await lab.call(0, "list", give)).ok, false);
  const regular = { ...reward, eventId: "pack-50" };
  await lab.addPull(0, regular);
  assert.equal((await lab.addPull(0, regular)).duplicate, true);
  const current = await lab.read(0);
  assert.equal(current.packs, 64);
  assert.equal(current.eligiblePacks, 50);
  assert.equal(quantity(current, "151-25-pikachu"), 2);
  assert.equal((await lab.call(0, "home")).eligiblePacks, 50);
  assert.equal((await lab.call(0, "list", give)).ok, true);
  assert.equal((await lab.read(1)).packs, 1002);
});
