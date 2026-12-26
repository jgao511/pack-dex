import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const codes = ["A1A1A1A1", "B2B2B2B2"];
// Eligible collectors start with three listings, a private duplicate and one private single.
const samples = [
  ["151-166-bulbasaur", "151-173-pikachu", "151-199-charizard-ex", "151-150-mewtwo"],
  ["151-168-charmander", "151-170-squirtle", "151-200-blastoise-ex", "151-149-dragonite"],
];
const singles = ["151-2-ivysaur", "151-8-wartortle"];

// Local stand-in for pack completion. Do not grant direct collection writes to either player.
const packFixture = `
  alter table public.user_profile_stats add column lab_eligible_overflow integer not null default 0;
  create function public.lab_pull(p_event text, p_set text, p_cards text[])
  returns boolean language plpgsql security definer set search_path = '' as $$
  declare me uuid := auth.uid();
  begin
    insert into public.user_pack_open_events(user_id, client_event_id)
      values (me, case when p_event like 'welcome-god-pack:%' then p_event else 'local:' || p_event end)
      on conflict do nothing;
    if not found then return false; end if;
    insert into public.user_collection as c(user_id, set_id, card_id, quantity)
      select me, p_set, card, count(*) from unnest(p_cards) card group by card
      on conflict (user_id, set_id, card_id) do update
        set quantity = c.quantity + excluded.quantity, updated_at = now();
    update public.user_profile_stats
      set packs_opened = packs_opened + 1,
          total_cards_pulled = total_cards_pulled + cardinality(p_cards),
          unique_cards = (select count(*) from public.user_collection where user_id = me and quantity > 0),
          updated_at = now()
      where user_id = me;
    return true;
  end;
  $$;
  revoke all on function public.lab_pull(text, text, text[]) from public;
  grant execute on function public.lab_pull(text, text, text[]) to authenticated;
`;

async function seedPlayer(tx, { id, collection = [], wishlist = [], eligiblePacks = 0, packs = eligiblePacks }, index, extras) {
  if (![eligiblePacks, packs].every(value => Number.isInteger(value) && value >= 0 && value <= 2147483647)) {
    throw new Error("Invalid pack count.");
  }
  await tx.query("insert into auth.users(id) values ($1)", [id]);
  await tx.query("update public.trade_profiles set code = $2 where user_id = $1", [id, codes[index]]);
  // Only counts are imported. The SQL gate needs at most 50 events regardless of account size.
  await tx.query(`
    insert into public.user_pack_open_events(user_id, client_event_id)
    select $1, 'snapshot:' || n from generate_series(1, $2::integer) n`, [id, Math.min(50, eligiblePacks)]);

  const owned = [...collection];
  const wishes = [...wishlist];
  if (extras) {
    for (const card_id of samples[index]) owned.push({ set_id: "151", card_id, quantity: 2 });
    owned.push({ set_id: "151", card_id: singles[index], quantity: 1 });
    for (const card_id of samples[1 - index].slice(0, 2)) {
      if (!owned.some(row => row.set_id === "151" && row.card_id === card_id && row.quantity > 0)) {
        wishes.push({ set_id: "151", card_id });
      }
    }
  }

  // Bulk import the snapshot. A sample can top up a single, never shrink a larger stack.
  await tx.query(`
    insert into public.user_collection(user_id, set_id, card_id, quantity)
    select $1, set_id, card_id, max(quantity)
    from jsonb_to_recordset($2::jsonb) as c(set_id text, card_id text, quantity integer)
    group by set_id, card_id`, [id, JSON.stringify(owned)]);
  await tx.query(`
    insert into public.user_wishlist(user_id, set_id, card_id)
    select $1, set_id, card_id
    from jsonb_to_recordset($2::jsonb) as w(set_id text, card_id text)
    on conflict do nothing`, [id, JSON.stringify(wishes)]);
  await tx.query(`
    insert into public.user_profile_stats(user_id, unique_cards, packs_opened, lab_eligible_overflow)
    select $1, count(*), $2, $3 from public.user_collection
    where user_id = $1 and quantity > 0`, [id, packs, Math.max(0, eligiblePacks - 50)]);
}

export async function createTradeLab(players, { extras = true } = {}) {
  if (!Array.isArray(players) || players.length !== 2) throw new Error("Two local players are required.");
  const ids = players.map(player => player.id);
  const db = new PGlite("memory://");
  let closing;
  const active = new Set();

  // PGlite serializes transactions. Both settings expire on commit or rollback,
  // so concurrent requests from the two tabs cannot inherit each other's identity.
  async function asPlayer(index, operation) {
    if (index !== 0 && index !== 1) throw new RangeError("Invalid local player.");
    if (closing) throw new Error("Trade lab is closed.");
    const request = db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [ids[index]]);
      return operation(tx);
    });
    active.add(request);
    try {
      return await request;
    } finally {
      active.delete(request);
    }
  }

  function call(index, action, args = {}) {
    return asPlayer(index, async tx => {
      const { rows } = await tx.query("select public.trade_api($1, $2::jsonb) as result", [
        action, JSON.stringify(args),
      ]);
      return rows[0].result;
    });
  }

  function read(index) {
    return asPlayer(index, async tx => {
      const collection = await tx.query(`
        select set_id, card_id, quantity from public.user_collection
        where user_id = auth.uid() order by set_id, card_id`);
      const wishlist = await tx.query(`
        select set_id, card_id from public.user_wishlist
        where user_id = auth.uid() order by set_id, card_id`);
      const stats = await tx.query(`
        select packs_opened as packs, lab_eligible_overflow + (
          select count(*)::integer from public.user_pack_open_events
          where user_id = auth.uid() and client_event_id not like 'welcome-god-pack:%'
        ) as "eligiblePacks"
        from public.user_profile_stats where user_id = auth.uid()`);
      return { collection: collection.rows, wishlist: wishlist.rows, ...stats.rows[0] };
    });
  }

  function wish(index, { setId, cardId }, add) {
    return asPlayer(index, async tx => {
      if (typeof add !== "boolean" || !setId || !cardId) throw new Error("Invalid wishlist request.");
      const sql = add
        ? "insert into public.user_wishlist(user_id, set_id, card_id) values (auth.uid(), $1, $2) on conflict do nothing"
        : "delete from public.user_wishlist where user_id = auth.uid() and set_id = $1 and card_id = $2";
      await tx.query(sql, [setId, cardId]);
      return { ok: true };
    });
  }

  function addPull(index, { setId, cardIds, eventId }) {
    return asPlayer(index, async tx => {
      const valid = (value, max) => typeof value === "string" && value.trim() && value.length <= max;
      if (!valid(eventId, 160) || !valid(setId, 120) || !Array.isArray(cardIds) ||
          !cardIds.length || cardIds.length > 100 || !cardIds.every(id => valid(id, 200))) {
        throw new Error("Invalid local pack.");
      }
      const { rows } = await tx.query("select public.lab_pull($1, $2, $3::text[]) as saved", [
        eventId.trim(), setId, cardIds,
      ]);
      return { ok: true, duplicate: !rows[0].saved };
    });
  }

  function close() {
    return closing ??= Promise.allSettled(active).then(() => db.close());
  }

  try {
    await db.exec(await readFile(new URL("./fixture.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("./trading.sql", import.meta.url), "utf8"));
    await db.exec(packFixture);
    await db.transaction(async tx => {
      for (const [index, player] of players.entries()) await seedPlayer(tx, player, index, extras);
    });
    if (extras) {
      for (const [index, cards] of samples.entries()) {
        if ((await call(index, "home")).eligiblePacks < 50) continue;
        for (const cardId of cards.slice(0, 3)) {
          const result = await call(index, "list", { setId: "151", cardId });
          if (!result.ok) throw new Error(result.error);
        }
      }
    }
    return { call, read, wish, addPull, close };
  } catch (error) {
    await close();
    throw error;
  }
}
