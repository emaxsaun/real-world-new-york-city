// Restaurant tier equations (accuracy Phase 4 extraction,
// 2026-12-26): the fine/upscale/casual/bar call the room builder
// makes, as one pure module shared by the client profile
// (client/src/game.ts restaurantProfile) and the offline city
// audit (server/src/cityAudit.ts), so the audit judges the tier
// the game actually ships instead of a copy that can drift.
// The equations are the shipped ones, moved unchanged: weak
// signals (a reservation trait, an upper floor, formal cuisine
// words, dinner-only hours) can still talk an independent venue
// up to upscale, a known chain is capped by its identity ceiling
// (venueIdentity.ts capTierForIdentity), and only explicit
// evidence — a mapped star rating — lifts that ceiling. The
// audit flags fine/upscale calls whose evidence is weak-only;
// fixing them is a later, ranked decision, not a silent change
// smuggled into the audit phase.

import {
  capTierForIdentity, type RestaurantTier, type VenueArchetype,
  type VenueResolutionStage, type TierCeiling,
} from "./venueIdentity";

export type { RestaurantTier };

export interface RestaurantTierInput {
  /** Legacy room kind (restaurant, cafe, bar, …). */
  kind: string;
  name: string;
  /** Subtype + mapped cuisine (+ DOHMH cuisine in game, when a
   * confident grade matched; the offline audit has no live
   * grade and says so). */
  cuisineText: string;
  /** Mapped description trait, when present. */
  description?: string | null;
  sub?: string | null;
  traits?: readonly string[] | null;
}

export interface RestaurantTierCues {
  stars: number;
  capacity: number | null;
  reservation: boolean;
  level: number;
  dinnerOnly: boolean;
  formalCue: boolean;
  pizzaBar: boolean;
  ollies: boolean;
  arcadeCue: boolean;
  karaokeCue: boolean;
  barWord: boolean;
  takeaway: string | null;
  indoorSeating: string | null;
  driveThrough: boolean;
}

function traitValue(
  traits: readonly string[] | null | undefined, key: string,
): string | null {
  const hit = (traits ?? []).find((t) => t.startsWith(`${key}:`));
  return hit ? hit.slice(key.length + 1) : null;
}

/** The signals the tier call reads, computed one way for the
 * game and the audit. */
export function restaurantTierCues(
  input: RestaurantTierInput,
): RestaurantTierCues {
  const name = input.name.toLowerCase();
  const cuisineRaw = input.cuisineText.toLowerCase();
  const traits = input.traits;
  const stars = Number.parseFloat(traitValue(traits, "stars") ?? "") || 0;
  const capacity = Number.parseInt(
    traitValue(traits, "capacity:persons") ??
      traitValue(traits, "capacity") ?? "", 10) || null;
  const reservation = /yes|required|recommended/
    .test(traitValue(traits, "reservation") ?? "");
  const level = Number.parseFloat(
    traitValue(traits, "level") ?? traitValue(traits, "floor") ?? "");
  const hours = traitValue(traits, "opening_hours") ?? "";
  const dinnerOnly = /1[6-9]:|2[0-2]:/.test(hours) &&
    !/0[6-9]:|1[0-4]:/.test(hours.replace(/-\d{2}:\d{2}/g, ""));
  const formalCue =
    /french|omakase|tasting|steakhouse|new american|contemporary|haute/
      .test(cuisineRaw) ||
    /per se|le bernardin|eleven madison|masa|chef's table|atomix|jungsik|asaka|yoshino/
      .test(name);
  // Known places and unmistakable words beat a cuisine tag:
  // Alligator Lounge serves pizza, but it is a dive bar, not a
  // slice shop; Barcade is an arcade with taps, not a generic
  // room. (Shipped cues, moved with the equations.)
  const description = (input.description ??
    traitValue(traits, "description") ?? "").toLowerCase();
  const pizzaBar = /alligator lounge|crocodile lounge/.test(name);
  const ollies = /ollie'?s/.test(name);
  const arcadeCue = /barcade|arcade|pinball/
    .test(`${name} ${description} ${input.sub ?? ""}`);
  const karaokeCue = /karaoke/.test(`${name} ${description}`);
  const barWord =
    /\b(lounge|tavern|saloon|speakeasy|taproom|ale house|beer hall|dive)\b/
      .test(name) && !/sushi|oyster|raw bar|coffee|juice/.test(name);
  return {
    stars, capacity, reservation, level, dinnerOnly, formalCue,
    pizzaBar, ollies, arcadeCue, karaokeCue, barWord,
    takeaway: traitValue(traits, "takeaway"),
    indoorSeating: traitValue(traits, "indoor_seating"),
    driveThrough: traitValue(traits, "drive_through") === "yes",
  };
}

export interface RestaurantTierCall {
  tier: RestaurantTier;
  /** Tier before the identity ceiling cap. */
  uncappedTier: RestaurantTier;
  capReason: string | null;
  cues: RestaurantTierCues;
}

/** The shipped tier chain, then the identity ceiling. */
export function restaurantTier(
  input: RestaurantTierInput,
  identity: {
    archetype: VenueArchetype;
    tierCeiling: TierCeiling | null;
  },
): RestaurantTierCall {
  const kind = input.kind;
  const name = input.name.toLowerCase();
  const cuisineRaw = input.cuisineText.toLowerCase();
  const cues = restaurantTierCues(input);
  const {
    stars, capacity, reservation, level, dinnerOnly, formalCue,
    pizzaBar, ollies, arcadeCue, karaokeCue, barWord,
  } = cues;
  let tier: RestaurantTier;
  if (kind === "comedy_club" || identity.archetype === "comedy_club") tier = "bar";
  else if (["ice_cream", "confectionery", "deli", "food_court"].includes(kind)) tier = "takeout";
  else if (kind === "bakery") tier = "cafe";
  else if (pizzaBar || arcadeCue || karaokeCue || kind === "bar" || kind === "pub"
    || (barWord && ["restaurant", "cafe", "fast_food"].includes(kind))) tier = "bar";
  else if (ollies || (/to go|takeout|take out/.test(name) && kind !== "cafe")) tier = "takeout";
  else if (kind === "cafe" || kind === "coffee" || kind === "tea" || /coffee|tea/.test(cuisineRaw) && kind !== "restaurant") tier = "cafe";
  else if (kind === "fast_food" && /burger|fried|chicken|hot dog|sandwich|taco|mexican|pizza/.test(cuisineRaw + name)) tier = "fast";
  else if (kind === "fast_food") tier = "takeout";
  else if (cues.takeaway === "only" || cues.indoorSeating === "no" || cues.driveThrough
    || (capacity != null && capacity <= 10)) tier = "takeout";
  else if (stars >= 2 || (stars >= 1 && (reservation || dinnerOnly || formalCue))
    || /per se|le bernardin|eleven madison park|chef's table|atomix/.test(name)) tier = "fine";
  else if (stars >= 1 || reservation || (formalCue && (dinnerOnly || level >= 2 || (capacity ?? 0) >= 60))
    || (level >= 3 && kind === "restaurant" && cues.takeaway !== "yes")) tier = "upscale";
  else tier = "casual";
  const uncappedTier = tier;
  const capped = capTierForIdentity(tier, identity, { stars });
  return {
    tier: capped.tier, uncappedTier, capReason: capped.reason, cues,
  };
}

/** How much evidence stands behind a fine/upscale call. Strong:
 * a mapped star rating, a curated override, a known fine-dining
 * name the equations themselves carry, or a format archetype
 * whose room is legitimately upscale (steakhouse, churrascaria,
 * fondue). Everything else that reached fine/upscale did so on
 * weak signals alone — the audit's review list. */
export function tierEvidence(
  input: RestaurantTierInput,
  call: RestaurantTierCall,
  identity: { archetype: VenueArchetype; stage: VenueResolutionStage },
): { strength: "strong" | "weak" | "none"; signals: string[] } {
  const { cues } = call;
  const signals: string[] = [];
  if (cues.stars >= 1) signals.push(`mapped ${cues.stars}-star rating`);
  if (identity.stage === "curated") signals.push("curated override");
  if (/per se|le bernardin|eleven madison park|chef's table|atomix/
    .test(input.name.toLowerCase())) {
    signals.push("known fine-dining name in the shipped equations");
  }
  if (["steakhouse", "churrascaria", "fondue"].includes(identity.archetype)) {
    signals.push(`${identity.archetype.replace(/_/g, " ")} format is legitimately upscale`);
  }
  if (signals.length) return { strength: "strong", signals };
  if (cues.reservation) signals.push("reservation trait");
  if (cues.level >= 3) signals.push(`upper floor (level ${cues.level})`);
  else if (cues.level >= 2) signals.push(`level ${cues.level}`);
  if (cues.formalCue) signals.push("formal cuisine/name words");
  if (cues.dinnerOnly) signals.push("dinner-only hours");
  if ((cues.capacity ?? 0) >= 60) signals.push(`${cues.capacity} seats mapped`);
  return { strength: signals.length ? "weak" : "none", signals };
}
