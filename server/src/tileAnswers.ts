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
  tileAnswerGen.set(key, (tileAnswerGen.get(key) ?? 0) + 1);
};
export const clearTileAnswers = () => {
  tileAnswerCache.clear();
  clearEpoch++; // retires every outstanding generation, dropped before or not
};
