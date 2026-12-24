// The gzipped getTile answers the standalone server keeps for ten
// minutes. Kept in its own module so the code that REPLACES a tile
// (saveTile, which the nightly rotation and every live pull go
// through) can drop the stale answer. The
// HTTP wrapper alone cleared it on a manual refreshWorld; the
// scheduler calls the handler directly, so a rotated tile was served
// stale for up to ten minutes. Where nothing fills the
// cache, dropping is a no-op.
//
// Generations fence the refill: a tile fetch that started before a
// refresh can finish after it, and its answer must not repopulate
// the cache the refresh just cleared. Dropping a tile retires its
// generation even when nothing is cached, and an answer is only
// stored under the generation that was current when its fetch
// began (cacheTileAnswer refuses a retired one).
export const tileAnswerCache = new Map<string, { at: number; gz: Uint8Array }>();
export const tileAnswerKey = (tx: number, tz: number) => `${tx},${tz}`;
const tileAnswerGen = new Map<string, number>();
/** Bumped by every global clear. The per-tile counter only exists for
 * tiles dropped at least once, so incrementing every key in the map
 * left a never-dropped tile at generation 0 across a clear: a fetch
 * that began before a region refresh finished after it, still looked
 * current, and refilled the cache the refresh had just emptied. */
let clearEpoch = 0;
export const tileAnswerGeneration = (tx: number, tz: number) =>
  (tileAnswerGen.get(tileAnswerKey(tx, tz)) ?? 0) + clearEpoch;
export const cacheTileAnswer = (
  tx: number, tz: number, gz: Uint8Array, generation: number,
): boolean => {
  if (generation !== tileAnswerGeneration(tx, tz)) return false;
  tileAnswerCache.set(tileAnswerKey(tx, tz), { at: Date.now(), gz });
  return true;
};
export const dropTileAnswer = (tx: number, tz: number) => {
  const key = tileAnswerKey(tx, tz);
  tileAnswerCache.delete(key);
  dropTilePayload(tx, tz);
  tileAnswerGen.set(key, (tileAnswerGen.get(key) ?? 0) + 1);
};
export const clearTileAnswers = () => {
  tileAnswerCache.clear();
  clearTilePayloads();
  clearEpoch++; // retires every outstanding generation, dropped before or not
};

// The stored tile payloads themselves, held in memory beside the
// gzip answers above. A stored tile is hundreds of KB to MBs of JSON
// text in SQLite; on a free shared-CPU host (Render/Fly) every
// getTile re-read that text column from disk and re-materialised
// the string, for every player walking the same streets, while the
// database file is far larger than the page cache. The payload is
// immutable between saves — saveTile drops it here in the same
// breath as the gzip answer — so the hot neighbourhoods answer
// from RAM and SQLite only sees first visits and refreshes.
//
// Bounded by bytes, not count, because tiles vary tenfold: 32 MiB
// of payload text is a few dozen dense tiles, small against a
// 512 MiB free instance, and the least-recently-used tile leaves
// first. Generation-fenced exactly like the gzip cache: a pull
// that began before a refresh may not refill what the refresh
// cleared.
export interface TilePayloadRow {
  areaId: string;
  tx: number;
  tz: number;
  payload: string;
  source: string;
  osmTimestamp: string | null;
  fetchedAt: string;
}
export const TILE_PAYLOAD_CACHE_BYTES = 32 * 1024 * 1024;
const tilePayloadCache = new Map<string, TilePayloadRow>();
let tilePayloadBytes = 0;
export const tilePayloadCacheSize = () => ({
  tiles: tilePayloadCache.size,
  bytes: tilePayloadBytes,
});
export const cachedTilePayload = (tx: number, tz: number): TilePayloadRow | null => {
  const key = tileAnswerKey(tx, tz);
  const hit = tilePayloadCache.get(key);
  if (!hit) return null;
  // Refresh recency: the streets being walked stay resident.
  tilePayloadCache.delete(key);
  tilePayloadCache.set(key, hit);
  return hit;
};
export const cacheTilePayload = (
  row: TilePayloadRow,
  generation: number,
  capBytes: number = TILE_PAYLOAD_CACHE_BYTES,
): boolean => {
  if (generation !== tileAnswerGeneration(row.tx, row.tz)) return false;
  const bytes = row.payload.length;
  // One tile larger than the whole budget is served, never held:
  // caching it would evict the neighbourhood for a single answer.
  if (bytes > capBytes) return false;
  const key = tileAnswerKey(row.tx, row.tz);
  const old = tilePayloadCache.get(key);
  if (old) tilePayloadBytes -= old.payload.length;
  tilePayloadCache.delete(key);
  tilePayloadCache.set(key, row);
  tilePayloadBytes += bytes;
  while (tilePayloadBytes > capBytes) {
    const oldest = tilePayloadCache.keys().next().value as string | undefined;
    if (oldest === undefined || oldest === key) break;
    const evicted = tilePayloadCache.get(oldest);
    tilePayloadCache.delete(oldest);
    if (evicted) tilePayloadBytes -= evicted.payload.length;
  }
  return true;
};
export const dropTilePayload = (tx: number, tz: number) => {
  const key = tileAnswerKey(tx, tz);
  const old = tilePayloadCache.get(key);
  if (!old) return;
  tilePayloadCache.delete(key);
  tilePayloadBytes -= old.payload.length;
};
export const clearTilePayloads = () => {
  tilePayloadCache.clear();
  tilePayloadBytes = 0;
};
