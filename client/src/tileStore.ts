// The streets this device has already downloaded, kept on the
// device (IndexedDB) between visits.
//
// Why: on the hosted copies (Render/Fly free tiers) the wire and
// the shared server CPU are the slow part of streaming — every
// reload, every return visit, and every phone memory-pressure
// restart re-downloaded the same megabyte tiles from a sleeping
// or throttled instance. A tile payload is public map data,
// immutable for a given recipe version until the daily refresh
// re-pulls it, so the device can honestly keep its own copy for
// a few hours and spend the network only on new ground.
//
// The fences, in order:
// - Recipe version: an entry answers only when its payload
//   version equals the spawn tile's version from this session's
//   getWorld, so a deploy that bumps the recipe never serves the
//   old city from disk.
// - Age: six hours from when the device stored it. The daily
//   rotation and manual re-pulls land inside that window at
//   worst; a manual re-pull (fresh) always bypasses and rewrites.
// - Size: 32 MiB of payload text, oldest first out. A few dozen
//   tiles — the neighbourhoods actually walked — not the city.
// - Failure: every path fails open to the network. No
//   IndexedDB, a blocked open, a quota refusal, a corrupt entry:
//   the game streams exactly as it did before this file existed.
//
// Nothing personal is stored: tile payloads are the same public
// OpenStreetMap-derived streets the server sends every player.

export interface StoredTile {
  key: string;
  tx: number;
  tz: number;
  /** Payload recipe version, read from the payload itself. */
  v: number;
  payload: string;
  /** When the device stored it (ms epoch). */
  storedAt: number;
  bytes: number;
}

export const TILE_STORE_TTL_MS = 6 * 60 * 60_000;
export const TILE_STORE_CAP_BYTES = 32 * 1024 * 1024;
export const tileStoreKey = (tx: number, tz: number) => `${tx},${tz}`;

/** Whether a stored entry may answer for this session's city. */
export function storedTileUsable(
  entry: StoredTile | null | undefined,
  tx: number,
  tz: number,
  version: number | undefined,
  now: number,
): entry is StoredTile {
  if (!entry || version == null) return false;
  if (entry.tx !== tx || entry.tz !== tz || entry.v !== version) return false;
  if (typeof entry.payload !== "string" || !entry.payload) return false;
  // The payload names its own recipe first; an entry whose text
  // disagrees with its label is corrupt, not current.
  if (!entry.payload.startsWith(`{"v":${version},`)) return false;
  const age = now - entry.storedAt;
  return Number.isFinite(age) && age >= 0 && age < TILE_STORE_TTL_MS;
}

/** Oldest-first evictions that bring the store under its cap,
 * never evicting the tile just written. */
export function tileStoreEvictions(
  entries: readonly { key: string; storedAt: number; bytes: number }[],
  keepKey: string,
  capBytes: number = TILE_STORE_CAP_BYTES,
): string[] {
  let total = entries.reduce((n, e) => n + (Number.isFinite(e.bytes) ? e.bytes : 0), 0);
  if (total <= capBytes) return [];
  const out: string[] = [];
  const oldestFirst = [...entries].sort((a, b) => a.storedAt - b.storedAt);
  for (const entry of oldestFirst) {
    if (total <= capBytes) break;
    if (entry.key === keepKey) continue;
    out.push(entry.key);
    total -= Number.isFinite(entry.bytes) ? entry.bytes : 0;
  }
  return out;
}

const DB_NAME = "rwnyc-tiles";
const STORE = "tiles";
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const request = run(db.transaction(STORE, mode).objectStore(STORE));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

/** The stored copy of one tile, or null. Never throws, never
 * blocks the streamer for long: the caller races it against a
 * short deadline and falls through to the network. */
export async function readStoredTile(
  tx: number,
  tz: number,
  version: number | undefined,
): Promise<StoredTile | null> {
  const entry = await transact<StoredTile>("readonly", (store) =>
    store.get(tileStoreKey(tx, tz)) as IDBRequest<StoredTile>);
  return storedTileUsable(entry, tx, tz, version, Date.now()) ? entry : null;
}

/** Keep a freshly downloaded tile for the next visit, then trim
 * the store to its cap. Fire-and-forget: a refused write costs
 * nothing but the next download. */
export async function writeStoredTile(
  tx: number,
  tz: number,
  version: number | undefined,
  payload: string,
): Promise<void> {
  if (version == null || !payload.startsWith(`{"v":${version},`)) return;
  if (payload.length > TILE_STORE_CAP_BYTES) return;
  const entry: StoredTile = {
    key: tileStoreKey(tx, tz),
    tx,
    tz,
    v: version,
    payload,
    storedAt: Date.now(),
    bytes: payload.length,
  };
  await transact("readwrite", (store) => store.put(entry));
  const all = await transact<StoredTile[]>("readonly", (store) =>
    store.getAll() as IDBRequest<StoredTile[]>);
  if (!all) return;
  for (const key of tileStoreEvictions(all, entry.key)) {
    await transact("readwrite", (store) => store.delete(key));
  }
}
