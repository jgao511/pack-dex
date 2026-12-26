export const CLOUD_COLLECTION_PAGE_SIZE = 1000;
export const CLOUD_COLLECTION_COLUMNS = "id,set_id,card_id,quantity,created_at,updated_at";

function normalizePageSize(pageSize) {
  const normalized = Number(pageSize);

  if (!Number.isInteger(normalized) || normalized < 1 || normalized > CLOUD_COLLECTION_PAGE_SIZE) {
    throw new RangeError(`PackDex collection page size must be between 1 and ${CLOUD_COLLECTION_PAGE_SIZE}.`);
  }

  return normalized;
}

async function readPage(client, userId, from, pageSize) {
  const response = await client
    .from("user_collection")
    .select(CLOUD_COLLECTION_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);

  if (response?.error) throw response.error;
  if (!Array.isArray(response?.data) || response.data.length > pageSize) {
    throw new Error("Incomplete collection page.");
  }
  return response.data;
}

function sameRow(row, other) {
  return row.id === other?.id && row.set_id === other?.set_id && row.card_id === other?.card_id &&
    row.quantity === other?.quantity && row.created_at === other?.created_at && row.updated_at === other?.updated_at;
}

async function readSnapshot(client, userId, pageSize) {
  const pages = [];
  const seen = new Set();
  for (let from = 0; ; from += pageSize) {
    const page = await readPage(client, userId, from, pageSize);
    for (const row of page) {
      if (typeof row?.set_id !== "string" || !row.set_id.trim() ||
          typeof row.card_id !== "string" || !row.card_id.trim() ||
          !Number.isSafeInteger(row.quantity) || row.quantity < 0) {
        throw new Error("Invalid collection row.");
      }
      const key = row.set_id + "\u0000" + row.card_id;
      if (seen.has(key)) return null;
      seen.add(key);
    }
    pages.push(page);
    if (page.length < pageSize) break;
  }

  // A last-copy swap can move row offsets without changing the total. Check
  // earlier pages against a second read after the last page, before publishing.
  for (let i = pages.length - 2; i >= 0; i--) {
    const check = await readPage(client, userId, i * pageSize, pageSize);
    if (check.length !== pageSize || pages[i].some((row, j) => !sameRow(row, check[j]))) return null;
  }
  return pages;
}

export async function loadCloudCollectionPages(
  client,
  userId,
  onPage,
  { pageSize = CLOUD_COLLECTION_PAGE_SIZE, verifySnapshot = false } = {}
) {
  if (!client || !userId) return 0;
  if (typeof onPage !== "function") throw new TypeError("PackDex collection pagination requires an onPage callback.");

  const size = normalizePageSize(pageSize);
  if (verifySnapshot) {
    let pages = await readSnapshot(client, userId, size);
    if (!pages) pages = await readSnapshot(client, userId, size);
    if (!pages) throw new Error("Collection changed during refresh. Please retry.");
    let totalRows = 0;
    for (const page of pages) {
      await onPage(page, { from: totalRows, totalRows });
      totalRows += page.length;
    }
    return totalRows;
  }

  for (let from = 0; ; from += size) {
    const page = await readPage(client, userId, from, size);
    await onPage(page, { from, totalRows: from });
    if (page.length < size) return from + page.length;
  }
}
