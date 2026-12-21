// The button says what pressing it does (2026-12-21). One USE button
// used to cover five different verbs: a trash can was set down, a hot
// dog eaten, a coffee drunk, clothes put on — and the label claimed
// none of it, so players could not tell whether G would eat the thing
// in their hand or put it on the sidewalk. The verb is derived from
// the same branches useItem actually takes, in the same order, so the
// label can never promise a different action than the one that runs.
// THROW is always THROW; it needs no derivation.

export type HeldVerb = "SET DOWN" | "EAT" | "DRINK" | "USE";

/** Drinks are edible in the item table (they heal, they splat), but
 * nobody eats a coffee. Remedy and first aid are taken, not eaten. */
const DRINKS = new Set(["coffee", "drink", "alcohol"]);
const TAKEN = new Set(["remedy", "first-aid"]);
/** Non-edible things whose USE is a real use, not a set-down: clothes
 * go on, flowers are given, a vape or cannabis is consumed, and a
 * tool patches a damaged car when one is in reach (otherwise the
 * tool is set down like everything else durable). */
const USED = new Set(["clothes", "flowers", "vape", "cannabis"]);

/**
 * The verb for the held item, mirroring useItem's branch order:
 * dog poop goes back down; bulky and durable things are set down;
 * a tool repairs only with a damaged car near; clothes, flowers,
 * vape and cannabis are used; edibles are eaten or drunk; anything
 * left is used. `edible` comes from the item table so this module
 * never carries a second copy of it.
 */
export function heldVerb(
  id: string | null | undefined,
  edible: boolean,
  damagedCarNear = false,
): HeldVerb | null {
  if (!id) return null;
  if (id === "tool") return damagedCarNear ? "USE" : "SET DOWN";
  if (USED.has(id)) return "USE";
  if (DRINKS.has(id)) return "DRINK";
  if (TAKEN.has(id)) return "USE";
  if (edible) return "EAT";
  return "SET DOWN";
}

/** The same verb inside a sentence: "G eats it", "USE sets it down"
 * was wrong for half the things a hand can hold. */
export function heldVerbPhrase(verb: HeldVerb | null): string {
  switch (verb) {
    case "EAT": return "eats it";
    case "DRINK": return "drinks it";
    case "SET DOWN": return "sets it down";
    default: return "uses it";
  }
}
