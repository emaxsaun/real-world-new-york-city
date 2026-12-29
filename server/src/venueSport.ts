// Sport class for stadium/arena venues (owner 2026-12-28:
// Barclays and Arthur Ashe opened as the same generic
// basketball room, and both exteriors read as generic slabs).
// Identity already said "arena"; it never said which sport.
// This pure classifier is the one place that decision lives,
// shared by the room builder, the exterior shell builder and
// the citywide audit, so a tennis stadium can never quietly
// build as basketball again.

export type VenueSport = "basketball" | "tennis" | "baseball" | "arena";

export interface VenueSportInput {
  name?: string | null;
  kind?: string | null;
  sub?: string | null;
  subtype?: string | null;
  use?: string | null;
  traits?: readonly string[] | null;
}

function norm(value: string | null | undefined): string {
  return (value ?? "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Curated venue identity outranks every other signal: these
 * are the city's known bowls, named in the reference sheets. */
const CURATED_SPORT: Record<string, VenueSport> = {
  "barclays center": "basketball",
  "madison square garden": "basketball",
  "arthur ashe stadium": "tennis",
  "louis armstrong stadium": "tennis",
  "yankee stadium": "baseball",
  "citi field": "baseball",
};

export function classifyVenueSport(input: VenueSportInput): VenueSport {
  const name = norm(input.name);
  const curated = CURATED_SPORT[name];
  if (curated) return curated;

  const traits = (input.traits ?? []).map((t) => t.toLowerCase());
  const sportTrait = traits
    .map((t) => t.match(/^sport[:=](.+)$/)?.[1] ?? "")
    .join(";");
  const subtype = norm(input.subtype);
  const sub = norm(input.sub);
  const use = norm(input.use);
  const kind = norm(input.kind);
  const evidence = `${subtype} ${sub} ${use} ${sportTrait}`;

  // Mapped sport/subtype evidence first: OSM sport=tennis on
  // Arthur Ashe, subtype "tennis stadium" / "ballpark" from
  // the curated pipeline, leisure=stadium in building use.
  if (/\btennis\b/.test(evidence)) return "tennis";
  if (/\b(baseball|ballpark)\b/.test(evidence)) return "baseball";
  if (/\bbasketball\b/.test(evidence)) return "basketball";

  // Name evidence, head-noun only where the word is a trade
  // modifier elsewhere (a tennis shop is not a stadium).
  const stadiumLike = ["stadium", "arena", "grandstand"].includes(kind) ||
    /\b(stadium|arena|ballpark|field)\b/.test(name) ||
    use === "stadium";
  if (stadiumLike && /\btennis\b/.test(name)) return "tennis";
  if (/\bballpark\b/.test(name)) return "baseball";
  if (stadiumLike && /\bbasketball\b/.test(name)) return "basketball";
  // The US Open show courts name themselves without the word
  // tennis; they are tennis stadiums by identity, not by guess.
  if (name === "grandstand" || name === "ust a grandstand" ||
      name === "usta grandstand") return "tennis";

  // A subtype that simply says "arena" is the indoor bowl
  // class (Barclays/MSG shape); a bare stadium with no sport
  // evidence stays neutral rather than inventing a court.
  if (subtype === "arena" || kind === "arena") return "basketball";
  return "arena";
}

/** Exterior shell recipe for a mapped building footprint.
 * Named landmarks get their own massing; every other
 * stadium/arena footprint gets its sport's shell instead of
 * the generic facade/storefront extrusion that dressed
 * Barclays as an office slab and Ashe as apartments. */
export type VenueExteriorRecipe =
  | "barclays" | "arthur-ashe"
  | "tennis-stadium" | "basketball-arena" | "ballpark" | "stadium";

export function venueExteriorRecipe(
  input: VenueSportInput & { area?: number; height?: number },
): VenueExteriorRecipe | null {
  const name = norm(input.name);
  if (name === "barclays center") return "barclays";
  if (name === "arthur ashe stadium") return "arthur-ashe";
  const kind = norm(input.kind);
  const use = norm(input.use);
  const stadiumBuilding = kind === "stadium" || kind === "arena" ||
    kind === "grandstand" ||
    use === "stadium" ||
    (/\b(stadium|arena|ballpark)\b/.test(name) &&
      ["yes", "civic", "public", "sports centre", "sports_centre"]
        .includes(kind));
  if (!stadiumBuilding) return null;
  // A stadium shell needs stadium mass; a ticket booth or a
  // named gatehouse keeps its ordinary walls. A mapped
  // grandstand is stands by definition (the USTA Grandstand
  // pieces beside Arthur Ashe read as tan apartment slabs at
  // 537-1,010 m2, owner video 2026-12-28), so its bar is the
  // mass of a stand, not a whole bowl.
  if (input.area != null &&
      input.area < (kind === "grandstand" ? 400 : 900)) return null;
  switch (classifyVenueSport(input)) {
    case "tennis": return "tennis-stadium";
    case "basketball": return "basketball-arena";
    case "baseball": return "ballpark";
    default: return "stadium";
  }
}

/** Does a resolved subtype build the sport the venue's own
 * evidence names? The audit's arena_sport_mismatch rule:
 * tennis/baseball evidence resolving to a generic arena
 * subtype is how Ashe got hoops. */
export function venueSportMismatch(input: VenueSportInput & {
  resolvedSubtype?: string | null;
}): { expected: VenueSport; resolved: VenueSport } | null {
  const expected = classifyVenueSport(input);
  if (expected === "arena" || !input.resolvedSubtype) return null;
  const resolved = classifyVenueSport({
    name: null, kind: input.kind,
    subtype: input.resolvedSubtype ?? null,
  });
  // "arena" subtype is the basketball bowl class; it satisfies
  // basketball evidence and nothing else.
  if (resolved === expected) return null;
  return { expected, resolved };
}
