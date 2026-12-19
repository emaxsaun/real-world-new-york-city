// The gzipped getTile answers the standalone server keeps for ten
// minutes. Kept in its own module so the code that REPLACES a tile
// (saveTile, which the nightly rotation and every live pull go
// through) can drop the stale answer (Claude + Manus round 3). The
// HTTP wrapper alone cleared it on a manual refreshWorld; the
// scheduler calls the handler directly, so a rotated tile was served
// stale for up to ten minutes. In the Muse Space nothing fills the
// cache and dropping is a no-op — one source, both trees.
export const tileAnswerCache = new Map<string, { at: number; gz: Uint8Array }>();
export const tileAnswerKey = (tx: number, tz: number) => `${tx},${tz}`;
export const dropTileAnswer = (tx: number, tz: number) => { tileAnswerCache.delete(tileAnswerKey(tx, tz)); };
export const clearTileAnswers = () => tileAnswerCache.clear();
