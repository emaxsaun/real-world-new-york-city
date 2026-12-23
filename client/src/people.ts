// Who a pedestrian is, decided once: the name the game calls them,
// the pronouns it uses for them, and the model that walks the street
// all come from the same presentation. The 2026-12-20 playtest had
// Priya Fischer walking Rocky on a model that read as a man, and the
// reverse with other owners — name and hair were rolled separately.
// Now the first name carries its presentation, and hair, build and
// scale are rolled inside that presentation's range, so "Ask Alice
// about Pepper" is always said about the person actually holding the
// leash. Variety stays: women wear long, bun, curly and sometimes
// short hair; men wear short, curly, bald and caps.

export type Presentation = "woman" | "man";

export interface FirstName {
  name: string;
  presentation: Presentation;
}

export const FIRST_NAMES: FirstName[] = [
  { name: "Maya", presentation: "woman" },
  { name: "Daniel", presentation: "man" },
  { name: "Priya", presentation: "woman" },
  { name: "Marcus", presentation: "man" },
  { name: "Elena", presentation: "woman" },
  { name: "James", presentation: "man" },
  { name: "Aisha", presentation: "woman" },
  { name: "Tomás", presentation: "man" },
  { name: "Grace", presentation: "woman" },
  { name: "Kenji", presentation: "man" },
  { name: "Rosa", presentation: "woman" },
  { name: "David", presentation: "man" },
  { name: "Nia", presentation: "woman" },
  { name: "Omar", presentation: "man" },
  { name: "Claire", presentation: "woman" },
  { name: "Victor", presentation: "man" },
  { name: "June", presentation: "woman" },
  { name: "Samir", presentation: "man" },
  { name: "Lena", presentation: "woman" },
  { name: "Andre", presentation: "man" },
  { name: "Mei", presentation: "woman" },
  { name: "Paul", presentation: "man" },
  { name: "Fatima", presentation: "woman" },
  { name: "Iris", presentation: "woman" },
];

export function presentationForName(first: string): Presentation {
  return FIRST_NAMES.find((entry) => entry.name === first)?.presentation ?? "woman";
}

export interface Pronouns {
  subject: string;
  object: string;
  possessive: string;
}

export function pronounsFor(presentation: Presentation): Pronouns {
  return presentation === "woman"
    ? { subject: "she", object: "her", possessive: "her" }
    : { subject: "he", object: "him", possessive: "his" };
}

/** Hair styles as the instanced crowd draws them: 0 short, 1 long,
 * 2 bun, 3 curly, 4 bald, 5 cap. Long and bun are the styles that
 * read as a woman at game distance; bald and cap read as a man;
 * short and curly belong to both but are weighted so the silhouette
 * and the name agree. `roll` is 0..1. */
export function hairStyleFor(presentation: Presentation, rollInput: number): number {
  const roll = Number.isFinite(rollInput) ? Math.min(0.999999, Math.max(0, rollInput)) : 0.5;
  if (presentation === "woman") {
    if (roll < 0.42) return 1;
    if (roll < 0.68) return 2;
    if (roll < 0.9) return 3;
    return 0;
  }
  if (roll < 0.45) return 0;
  if (roll < 0.68) return 3;
  if (roll < 0.84) return 4;
  return 5;
}

/** Shoulder width multiplier: overlapping ranges, different centers. */
export function buildFor(presentation: Presentation, rollInput: number): number {
  const roll = Number.isFinite(rollInput) ? Math.min(1, Math.max(0, rollInput)) : 0.5;
  return presentation === "woman" ? 0.82 + roll * 0.24 : 0.94 + roll * 0.3;
}

/** Height multiplier: overlapping ranges, different centers. */
export function scaleFor(presentation: Presentation, rollInput: number): number {
  const roll = Number.isFinite(rollInput) ? Math.min(1, Math.max(0, rollInput)) : 0.5;
  return presentation === "woman" ? 0.9 + roll * 0.13 : 0.94 + roll * 0.14;
}

// --- Phase D: one profile behind every LOD ---------------------------------
// The far instanced crowd, the mid vertex-animation crowd and the near
// skinned people are three renderings of the same person. This profile
// is that person: presentation, age, hair, face, build, height, bag and
// the palette rolls are decided once here, and the seasonal outfit is
// derived from the same rolls every time the season changes, so a woman
// named Priya keeps her hair, her coat colour family and her bag at
// every distance and in every month. Nothing downstream re-rolls who
// somebody is; renderers only choose how much of the profile they can
// afford to draw.

export type PersonSeason = "spring" | "summer" | "autumn" | "winter" | "holiday";
export type AgeBand = "young" | "adult" | "older" | "senior";

/** Independent 0..1 rolls, stored with the person. The names say what
 * each roll is for so a season change can re-derive the outfit from the
 * same numbers instead of dealing a new identity. */
export interface PersonRolls {
  build: number;
  scale: number;
  age: number;
  hair: number;
  face: number;
  bag: number;
  coat: number;
  pants: number;
  skin: number;
  hairColor: number;
  shoes: number;
  shirt: number;
  bagColor: number;
  accent: number;
  coatLong: number;
  scarf: number;
  bareArms: number;
  shorts: number;
}

export interface PersonProfile {
  presentation: Presentation;
  pronouns: Pronouns;
  /** 0..1 life-course position; ageBand is the readable form. */
  age: number;
  ageBand: AgeBand;
  /** 0 short, 1 long, 2 bun, 3 curly, 4 bald, 5 cap (hairStyleFor). */
  hairStyle: number;
  /** Face texture variant 0..5, presentation- and age-consistent:
   * beard variants (1, 4) belong to men, age lines (5) to older
   * people of either presentation. */
  faceStyle: number;
  build: number;
  scale: number;
  /** 0 none, 1 backpack, 2 tote in hand, 3 tote on shoulder. */
  bag: number;
  /** Grey hair follows age, not a separate coin flip. */
  greyHair: boolean;
  /** Posture/gait multipliers the pose code reads: older people lean
   * a little more and stride a little shorter, at every LOD. */
  lean: number;
  stride: number;
  rolls: PersonRolls;
}

export interface SeasonalOutfit {
  coatLong: boolean;
  scarf: boolean;
  bareArms: boolean;
  shorts: boolean;
}

export interface PersonPalette {
  coat: number;
  pants: number;
  skin: number;
  hair: number;
  shoes: number;
  shirt: number;
  bag: number;
  accent: number;
}

const clampRoll = (roll: number): number =>
  Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0.5;

export function ageBandFor(age: number): AgeBand {
  const a = clampRoll(age);
  return a < 0.22 ? "young" : a < 0.62 ? "adult" : a < 0.85 ? "older" : "senior";
}

/** Age follows the life the game already gave them: a retiree is not
 * twenty-five and a student is not seventy, whatever the roll said. */
export function ageForRole(role: string, roll: number): number {
  const r = clampRoll(roll);
  if (role === "retiree") return 0.78 + r * 0.21;
  if (role === "student") return 0.04 + r * 0.24;
  if (role === "doorman" || role === "shopkeeper") return 0.3 + r * 0.62;
  return 0.12 + r * 0.8;
}

export function faceStyleFor(
  presentation: Presentation, ageBand: AgeBand, roll: number,
): number {
  const r = clampRoll(roll);
  if (ageBand === "senior" && r < 0.55) return 5; // age lines, grey brows
  if (ageBand === "older" && r < 0.3) return 5;
  // 0 plain, 2 glasses, 3 plain variant are for everyone; 1 and 4
  // carry facial hair and belong to men. A woman never wears the
  // beard texture, at any distance, in any season.
  const options = presentation === "man" ? [0, 1, 2, 3, 4] : [0, 2, 3];
  return options[Math.floor(r * options.length)] ?? 0;
}

/** The seasonal half of the profile: same rolls, different month.
 * Long coats and scarves gather in winter, bare arms and shorts in
 * summer, and nobody wears a scarf with shorts because both decisions
 * read the same season. */
export function seasonalOutfitFor(
  rolls: Pick<PersonRolls, "coatLong" | "scarf" | "bareArms" | "shorts">,
  season: PersonSeason,
): SeasonalOutfit {
  const winter = season === "winter" || season === "holiday";
  return {
    coatLong: winter ? clampRoll(rolls.coatLong) < 0.62
      : season === "autumn" ? clampRoll(rolls.coatLong) < 0.34
      : season === "spring" ? clampRoll(rolls.coatLong) < 0.14
      : false,
    scarf: winter ? clampRoll(rolls.scarf) < 0.58
      : season === "autumn" ? clampRoll(rolls.scarf) < 0.22
      : false,
    bareArms: season === "summer" && clampRoll(rolls.bareArms) < 0.78,
    shorts: season === "summer" && clampRoll(rolls.shorts) < 0.46,
  };
}

export function personProfileFor(
  presentation: Presentation,
  role: string,
  rolls: PersonRolls,
): PersonProfile {
  const clean: PersonRolls = {
    build: clampRoll(rolls.build), scale: clampRoll(rolls.scale),
    age: clampRoll(rolls.age), hair: clampRoll(rolls.hair),
    face: clampRoll(rolls.face), bag: clampRoll(rolls.bag),
    coat: clampRoll(rolls.coat), pants: clampRoll(rolls.pants),
    skin: clampRoll(rolls.skin), hairColor: clampRoll(rolls.hairColor),
    shoes: clampRoll(rolls.shoes), shirt: clampRoll(rolls.shirt),
    bagColor: clampRoll(rolls.bagColor), accent: clampRoll(rolls.accent),
    coatLong: clampRoll(rolls.coatLong), scarf: clampRoll(rolls.scarf),
    bareArms: clampRoll(rolls.bareArms), shorts: clampRoll(rolls.shorts),
  };
  const age = ageForRole(role, clean.age);
  const ageBand = ageBandFor(age);
  // Baldness and caps gather with age for men; the presentation range
  // still owns the answer (hairStyleFor), age only biases the roll.
  const hairRoll = presentation === "man" && ageBand === "senior"
    ? 0.55 + clean.hair * 0.45
    : clean.hair;
  return {
    presentation,
    pronouns: pronounsFor(presentation),
    age,
    ageBand,
    hairStyle: hairStyleFor(presentation, hairRoll),
    faceStyle: faceStyleFor(presentation, ageBand, clean.face),
    build: buildFor(presentation, clean.build),
    scale: scaleFor(presentation, clean.scale),
    bag: Math.floor(clean.bag * 4),
    greyHair: ageBand === "senior" ? clean.hairColor < 0.72
      : ageBand === "older" && clean.hairColor < 0.3,
    lean: ageBand === "senior" ? 0.085 : ageBand === "older" ? 0.045 : 0,
    stride: ageBand === "senior" ? 0.72 : ageBand === "older" ? 0.86 : 1,
    rolls: clean,
  };
}

// Palettes, in one place: the far crowd's instance colours, the mid
// crowd's per-instance palette attributes and the near people's palette
// uniforms all read these tables, so changing LOD never changes clothes.
export const COAT_PALETTES: Record<PersonSeason, readonly number[]> = {
  spring: [0xe04a7a, 0x14919b, 0x1f5f8b, 0x4d9a5f, 0xe8d8b8, 0xe04a7a, 0x1f6fd6, 0xffb703, 0x7fb3d9, 0x3a5a7a, 0xf2e4c8, 0x0e6e5e, 0xe02e2e, 0x14919b],
  summer: [0xffffff, 0xf2b705, 0x2b6cb0, 0xc43a32, 0x2f855a, 0xff8a5c, 0x7ac7d9, 0xe8b7c8, 0x20242c, 0xd8e021, 0x31556b],
  autumn: [0xc93a2e, 0xe0aa3e, 0x8a5a2b, 0xb85c1e, 0x2e4a5a, 0x8c2b32, 0x2e6e46, 0xe0aa3e, 0xa63a4a, 0x1f5f8b, 0x6b4226, 0xa68a5f, 0xc93a2e, 0x1f5fa8],
  winter: [0xd63a2e, 0xf2b705, 0x1d3557, 0xa62639, 0x0e7a6e, 0xc47a2b, 0x5a3a8c, 0xc93a4a, 0x1f6fd6, 0x2e7a46, 0xe04a2e, 0x8a6a44, 0x2e4a5a, 0xe0aa3e, 0xe02e2e, 0xf2ead8],
  holiday: [0xa62639, 0x1e7a46, 0x1d3557, 0xe0aa3e, 0xc93a4a, 0x1f6fd6, 0xd63a2e, 0x2e7a46, 0xe8d8b8, 0xe02e2e, 0xf2ead8],
};
export const PANTS_PALETTE: readonly number[] = [
  0x2c3444, 0x1c1e24, 0x374151, 0x4a4238, 0x2f4a6b, 0x555a61, 0x22242a, 0x6b5a44, 0x31556b,
];
export const SKIN_PALETTE: readonly number[] = [
  0xf0c8a8, 0xe6b894, 0xe0b08c, 0xc98d64, 0xa06a42, 0x7a4a2c, 0x5c3820, 0x4a2c1a,
];
export const HAIR_PALETTE: readonly number[] = [
  0x17120e, 0x241a14, 0x3a2a1c, 0x5c4326, 0x8a6a42, 0xc8a878, 0x2a2a2e, 0x6e3a24, 0x8c4a22, 0xd8b878,
];
export const GREY_HAIR_PALETTE: readonly number[] = [0xb9bdc4, 0x8b9096, 0xd4d6da];
export const SHOE_PALETTE: readonly number[] = [
  0x22242a, 0xf0ece2, 0xd63a4e, 0x2f6db3, 0xf2b705, 0x8c2f2f, 0x2f855a, 0x5a4232,
];
export const SHIRT_PALETTE: readonly number[] = [
  0xe8e2d4, 0xc9d2dc, 0x8fa3b8, 0xd8c8b0, 0x5a6b7a, 0xb8b0a0, 0x7a4a42,
];
export const BAG_PALETTE: readonly number[] = [
  0x374151, 0x8c2f2f, 0x14504e, 0x2f4a6b, 0x22242a, 0xc8a45c, 0xd4d0c6, 0x4a2438,
];
export const ACCENT_PALETTE: readonly number[] = [
  0xc43a32, 0xf2b705, 0x14504e, 0x2f6db3, 0xe8e2d4, 0xd63a4e, 0xc8a45c, 0x7a3a6e,
];

const pick = (palette: readonly number[], roll: number): number =>
  palette[Math.floor(clampRoll(roll) * palette.length)] ?? palette[0] ?? 0x333333;

/** Colours for one profile in one season. Skin, hair, pants, shoes,
 * shirt and bag are the person's own year-round; only the coat and
 * accent follow the season, exactly as the street dressing always did. */
export function paletteForProfile(
  profile: PersonProfile, season: PersonSeason,
): PersonPalette {
  const rolls = profile.rolls;
  return {
    coat: pick(COAT_PALETTES[season], rolls.coat),
    pants: pick(PANTS_PALETTE, rolls.pants),
    skin: pick(SKIN_PALETTE, rolls.skin),
    hair: profile.greyHair
      ? pick(GREY_HAIR_PALETTE, rolls.hairColor)
      : pick(HAIR_PALETTE, rolls.hairColor),
    shoes: pick(SHOE_PALETTE, rolls.shoes),
    shirt: pick(SHIRT_PALETTE, rolls.shirt),
    bag: pick(BAG_PALETTE, rolls.bagColor),
    accent: pick(ACCENT_PALETTE, rolls.accent),
  };
}
