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
export function hairStyleFor(presentation: Presentation, roll: number): number {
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
export function buildFor(presentation: Presentation, roll: number): number {
  return presentation === "woman" ? 0.82 + roll * 0.24 : 0.94 + roll * 0.3;
}

/** Height multiplier: overlapping ranges, different centers. */
export function scaleFor(presentation: Presentation, roll: number): number {
  return presentation === "woman" ? 0.9 + roll * 0.13 : 0.94 + roll * 0.14;
}
