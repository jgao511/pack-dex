import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

test('the isolated Windows lab exercises exactly the production trading SQL', async () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const name = (await readdir(dir)).find(path => path.endsWith('_mobile_trading.sql'));
  assert.ok(name);
  const migration = await readFile(new URL(name, dir), 'utf8');
  const lab = await readFile(new URL('../mobile-app/trade-local/trading.sql', import.meta.url), 'utf8');
  const marker = '-- Preserve the v4 pack contract';
  assert.ok(migration.includes(marker));
  assert.equal(migration.split(marker)[0].trim(), lab.replace(/commit;\s*$/, '').trim());
  assert.doesNotMatch(migration, /lab_pull|lab_eligible_overflow|A1A1A1A1|B2B2B2B2|create role|insert into auth\.users/i);
});
