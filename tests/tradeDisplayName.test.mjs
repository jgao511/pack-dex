import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { examples } from "./fixtures/tradeNames.mjs";
import { displayNameIssue, validDisplayName, substitutions } from "../mobile-app/src/trade/displayName.js";
import { migration } from "../scripts/trade-name-policy.mjs";

test("shared name rules preserve collector identities and reject unsafe input", () => {
  assert.equal(substitutions[0].length, substitutions[1].length);
  for (const [value, expected] of examples) assert.equal(validDisplayName(value), expected, value);
  for (const value of [null, {}, 42]) assert.equal(validDisplayName(value), false);
});
test("database migration matches shared name rules", () => {
  assert.equal(readFileSync(new URL("../supabase/migrations/20261226224115_trade_display_name_policy.sql", import.meta.url), "utf8"), migration);
});

test("name feedback explains the specific correction", () => {
  for (const [input, reason] of [
    ["A", /at least 2/], ["a".repeat(21), /up to 20/], ["123", /one letter/],
    ["A1234567", /phone numbers/], ["Alex!", /only letters/],
    ["PackDex Support", /represent PackDex/], ["discordgg", /contact details/],
    ["S H 1 T", /offensive term/],
  ]) assert.match(displayNameIssue(input), reason);
  assert.equal(displayNameIssue("Alex_151"), "");
});
