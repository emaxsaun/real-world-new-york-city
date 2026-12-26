// The player is a person in the city, not a camera with a coat
// (2026-12-24): a name his mother can pick out of a crowd, a subtle
// ring at his feet, and an apartment near where he first spawns
// where the fridge really holds what he put in it and the bed
// really rests him. The name defaults to Fred and is editable
// and persisted with the rest of progress, so the day other people
// walk this city too, the tag over his head is already his.

export const DEFAULT_PLAYER_NAME = "Fred";
export const PLAYER_NAME_MAX = 24;

/** A name a name tag, a door plate and a future roster can all
 * carry: trimmed, single-spaced, no markup or control characters,
 * never empty. Anything unusable falls back to Fred rather than
 * leaving the character anonymous. */
export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_PLAYER_NAME;
  const cleaned = raw
    .replace(/[<>\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PLAYER_NAME_MAX)
    .trim();
  return cleaned || DEFAULT_PLAYER_NAME;
}

/** "Fred's", "James'", "Ana's" — the door plate grammar. */
export function possessiveName(name: string): string {
  const clean = sanitizePlayerName(name);
  return /s$/i.test(clean) ? `${clean}'` : `${clean}'s`;
}

// --- the fridge ------------------------------------------------------------
// A real fridge, not a menu: what goes in is what is on the shelves
// when the door opens, it survives the session in progress, and it
// holds a fridge's worth — not a warehouse's.

export const FRIDGE_CAPACITY = 24;

export function fridgeCount(fridge: Record<string, number> | undefined): number {
  if (!fridge) return 0;
  return Object.values(fridge).reduce(
    (sum, n) => sum + (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0), 0);
}

/** Put one item in. Returns the new contents, or null when the
 * fridge is full — the caller says so with the door open, and the
 * item stays in his hand. */
export function fridgeStore(
  fridge: Record<string, number> | undefined, item: string,
): Record<string, number> | null {
  if (!item) return null;
  if (fridgeCount(fridge) >= FRIDGE_CAPACITY) return null;
  const next = { ...(fridge ?? {}) };
  next[item] = (next[item] ?? 0) + 1;
  return next;
}

/** Take one item out. Returns the new contents, or null when that
 * item is not in there. */
export function fridgeTake(
  fridge: Record<string, number> | undefined, item: string,
): Record<string, number> | null {
  const have = fridge?.[item] ?? 0;
  if (!item || have <= 0) return null;
  const next = { ...(fridge ?? {}) };
  if (have <= 1) delete next[item];
  else next[item] = have - 1;
  return next;
}

/** Clean whatever a save carried back into a fridge: known-shape
 * counts, no negatives, nothing past capacity. */
export function cleanFridge(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  let total = 0;
  for (const [item, n] of Object.entries(raw as Record<string, unknown>)) {
    if (!item || typeof n !== "number" || !Number.isFinite(n)) continue;
    const count = Math.min(Math.floor(n), FRIDGE_CAPACITY - total);
    if (count <= 0) continue;
    out[item] = count;
    total += count;
    if (total >= FRIDGE_CAPACITY) break;
  }
  return out;
}

// --- choosing the building -------------------------------------------------
// Near spawn, mapped as homes, big enough to hold a lobby and a
// hallway of neighbours, and the same building every session once
// chosen: the saved id wins whenever it is still standing in the
// streamed city, so home never quietly moves across the street.

export interface PlayerHomeCandidate {
  id: number;
  /** Metres from spawn to the building's nearest wall. */
  dist: number;
  height: number;
  /** Footprint area, m². */
  area: number;
  /** The map itself says people live here (apartments/residential/
   * house), as opposed to a maybe the lot record must confirm. */
  explicit: boolean;
  /** A named tower with a lobby reads as home; a shed does not. */
  named: boolean;
}

export const PLAYER_HOME_MAX_DIST = 420;

export function choosePlayerHome(
  candidates: PlayerHomeCandidate[],
  savedId?: number | null,
): number | null {
  const usable = candidates.filter((c) =>
    Number.isFinite(c.id) && c.dist <= PLAYER_HOME_MAX_DIST &&
    c.height >= 9 && c.area >= 140);
  if (!usable.length) return null;
  if (savedId != null && usable.some((c) => c.id === savedId)) return savedId;
  const score = (c: PlayerHomeCandidate) =>
    c.dist
    - (c.explicit ? 140 : 0)
    - (c.named ? 25 : 0)
    - Math.min(60, c.height)
    - Math.min(40, c.area / 60);
  return [...usable].sort((a, b) => score(a) - score(b))[0]?.id ?? null;
}

/** Which unit is his, once the building's own record says how many
 * floors it has: the fourth floor when there is one — high enough
 * to see the street he spawned on, low enough that the stairs are
 * a real choice — unit A, the first door the hallway draws. */
export function playerHomeUnit(floors: number): { floor: number; index: number } {
  const top = Math.max(1, Math.floor(Number.isFinite(floors) ? floors : 1));
  return { floor: top === 1 ? 1 : Math.min(4, top), index: 0 };
}
