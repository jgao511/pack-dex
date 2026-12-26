import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("trading moderation, rate limits, access control and account deletion", async () => {
  const db = new PGlite();
  try {
    const dir = new URL("../../supabase/migrations/",import.meta.url);
    const migration = (await readdir(dir)).find(file=>file.endsWith("_trade_safety.sql"));
    for (const file of ["fixture.sql","trading.sql",new URL(migration,dir),"../../tests/tradeSafety.sql"]) {
      await db.exec(await readFile(new URL(file,import.meta.url),"utf8"));
    }
  } finally {
    await db.close();
  }
});
