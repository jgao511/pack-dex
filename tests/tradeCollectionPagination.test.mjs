import assert from "node:assert/strict";
import test from "node:test";
import { loadCloudCollectionPages } from "../src/lib/cloudCollectionPagination.js";

const row = id => ({ id, set_id: "set", card_id: "card-" + id, quantity: 1 });

function read(range, result = [], pageSize = 2) {
  const client = {
    from() { return this; },
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    range,
  };
  return loadCloudCollectionPages(client, "collector", (page, { from, totalRows }) => {
    assert.equal(from, result.length);
    assert.equal(totalRows, from);
    result.push(...page);
  }, { verifySnapshot: true, pageSize });
}

test("small collections use one request and unchanged larger ones only recheck earlier pages", async () => {
  for (const [size, expected] of [[0, [0]], [1, [0]], [5, [0, 2, 4, 2, 0]]]) {
    const rows = Array.from({ length: size }, (_, i) => row(i));
    const requests = [], visible = [];
    const total = await read((from, to) => {
      requests.push(from);
      return { data: rows.slice(from, to + 1) };
    }, visible);
    assert.equal(total, size);
    assert.deepEqual(requests, expected);
    assert.deepEqual(visible, rows);
  }
});

test("a last-copy swap between pages retries without leaking the old card or skipping another", async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => row(i));
  const visible = [];
  let swapped = false;
  await read((from, to) => {
    if (from === 1000 && !swapped) {
      swapped = true;
      rows.shift();
      rows.push(row(1001));
    }
    return { data: rows.slice(from, to + 1) };
  }, visible, 1000);
  assert.ok(swapped);
  assert.deepEqual(visible, rows);
});

test("a quantity-only change on an earlier page also triggers a retry", async () => {
  const rows = [row(1), row(2), row(3)];
  const visible = [];
  await read((from, to) => {
    if (from === 2) rows[0] = { ...rows[0], quantity: 2 };
    return { data: rows.slice(from, to + 1) };
  }, visible);
  assert.deepEqual(visible, rows);
});

test("invalid, repeated or failed pages never publish partial results", async () => {
  for (const next of [
    null, { data: null }, { data: {} }, { error: new Error("offline") },
    { data: [row(2)] }, { data: [row(3), row(4), row(5)] }, { data: [null] },
    { data: [{ ...row(3), quantity: -1 }] }, { data: [{ ...row(3), card_id: "" }] },
  ]) {
    const visible = [];
    await assert.rejects(read(from => from === 0 ? { data: [row(1), row(2)] } : next, visible));
    assert.deepEqual(visible, []);
  }
});

test("continued movement fails after one retry without updating the client", async () => {
  const visible = [];
  let quantity = 0;
  await assert.rejects(read(from => from === 0
    ? { data: [{ ...row(1), quantity: ++quantity }, row(2)] }
    : { data: [row(3)] }, visible), /Collection changed/);
  assert.equal(quantity, 4);
  assert.deepEqual(visible, []);
});
