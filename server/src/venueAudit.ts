// Citywide venue-format audit (accuracy Phase 4 seed, owner
// Koreatown follow-up 2026-12-26).
//
// The owner cannot keep finding format mismatches one place at a
// time, so this pure module sweeps a place list, resolves every
// venue through the same pipeline the game uses, and flags the
// ones that land in a generic seated room while their cuisine,
// name or category suggests a distinct format. Results are
// ranked by how many places each pattern affects, grouped by
// neighborhood, so the biggest clusters (Koreatown first) get
// fixed first and the owner reviews a list instead of playtesting
// by hand.
//
// Offline by design: tools/audit-city.ts feeds it the shipped
// Overture extract; the same function can sweep stored tiles
// when Phase 4 builds that lane. No network, no DOM.

import { detectRestaurantFormat } from "./restaurantFormats";
import { resolveVenue, type VenueInput } from "./venueIdentity";
import type { VenueArchetype } from "./venueData";

export interface AuditPlace extends VenueInput {
  x: number;
  z: number;
}

export interface AuditFlag {
  name: string;
  kind: string;
  sub: string | null;
  pattern: string;
  label: string;
  /** Archetype the pattern supports, or null for a candidate
   * pattern awaiting owner review. */
  expectedArchetype: VenueArchetype | null;
  resolvedArchetype: VenueArchetype;
  neighborhood: string;
  borough: string;
  reason: string;
  reasons: string[];
}

export interface AuditPatternGroup {
  pattern: string;
  label: string;
  expectedArchetype: VenueArchetype | null;
  count: number;
  neighborhoods: {
    name: string;
    borough: string;
    count: number;
    venues: AuditFlag[];
  }[];
}

export interface VenueAuditReport {
  totalPlaces: number;
  /** Every distinct-format pattern seen, resolved or not. */
  census: { pattern: string; label: string; count: number;
    resolved: number; flagged: number }[];
  /** Flagged mismatches/candidates, biggest cluster first. */
  groups: AuditPatternGroup[];
  flaggedCount: number;
}

/** Neighborhood anchors in game metres (origin Times Square,
 * the passport anchors in client/src/game.ts plus the food
 * neighborhoods the audit must name: Koreatown above all).
 * Nearest anchor wins; this is grouping for review, not a
 * boundary claim. */
export const AUDIT_NEIGHBORHOODS: {
  name: string; x: number; z: number; borough: string;
}[] = [
  { name: "Koreatown", x: -186, z: 1124, borough: "Manhattan" },
  { name: "Midtown", x: 695, z: 591, borough: "Manhattan" },
  { name: "Murray Hill", x: 633, z: 1113, borough: "Manhattan" },
  { name: "Chelsea", x: -1352, z: 1281, borough: "Manhattan" },
  { name: "Greenwich Village", x: -933, z: 2897, borough: "Manhattan" },
  { name: "East Village", x: 338, z: 3507, borough: "Manhattan" },
  { name: "Lower East Side", x: -110, z: 4683, borough: "Manhattan" },
  { name: "Chinatown", x: -906, z: 4621, borough: "Manhattan" },
  { name: "Financial District", x: -2004, z: 5603, borough: "Manhattan" },
  { name: "Upper West Side", x: 850, z: -3233, borough: "Manhattan" },
  { name: "Upper East Side", x: 2570, z: -1946, borough: "Manhattan" },
  { name: "Harlem", x: 3376, z: -5550, borough: "Manhattan" },
  { name: "Washington Heights", x: 3249, z: -9240, borough: "Manhattan" },
  { name: "Inwood", x: 5481, z: -12385, borough: "Manhattan" },
  { name: "Williamsburg", x: 2703, z: 4829, borough: "Brooklyn" },
  { name: "Bushwick", x: 5629, z: 7094, borough: "Brooklyn" },
  { name: "Bedford-Stuyvesant", x: 3731, z: 8300, borough: "Brooklyn" },
  { name: "Crown Heights", x: 3418, z: 9907, borough: "Brooklyn" },
  { name: "Downtown Brooklyn", x: -107, z: 7395, borough: "Brooklyn" },
  { name: "Park Slope", x: -40, z: 9785, borough: "Brooklyn" },
  { name: "Flatbush", x: 2232, z: 11795, borough: "Brooklyn" },
  { name: "Sunset Park", x: -2236, z: 12579, borough: "Brooklyn" },
  { name: "Bay Ridge", x: -3180, z: 14026, borough: "Brooklyn" },
  { name: "Brighton Beach", x: 2067, z: 20038, borough: "Brooklyn" },
  { name: "Coney Island", x: -628, z: 20204, borough: "Brooklyn" },
  { name: "Canarsie", x: 7151, z: 12722, borough: "Brooklyn" },
  { name: "Astoria", x: 4657, z: -1560, borough: "Queens" },
  { name: "Long Island City", x: 3120, z: 1388, borough: "Queens" },
  { name: "Woodside", x: 6793, z: 1447, borough: "Queens" },
  { name: "Elmhurst", x: 9071, z: 2338, borough: "Queens" },
  { name: "Jackson Heights", x: 8409, z: 261, borough: "Queens" },
  { name: "Flushing", x: 14172, z: -827, borough: "Queens" },
  { name: "Bayside", x: 18017, z: -445, borough: "Queens" },
  { name: "Forest Hills", x: 11946, z: 4073, borough: "Queens" },
  { name: "Jamaica", x: 14976, z: 6265, borough: "Queens" },
  { name: "Rockaway", x: 13746, z: 19706, borough: "Queens" },
  { name: "Mott Haven", x: 5277, z: -5676, borough: "The Bronx" },
  { name: "Arthur Avenue", x: 8061, z: -10456, borough: "The Bronx" },
  { name: "Fordham", x: 7339, z: -11273, borough: "The Bronx" },
  { name: "Riverdale", x: 6671, z: -15870, borough: "The Bronx" },
  { name: "Pelham Bay", x: 12831, z: -10303, borough: "The Bronx" },
  { name: "St. George", x: -7980, z: 12629, borough: "Staten Island" },
  { name: "New Dorp", x: -11025, z: 20489, borough: "Staten Island" },
  { name: "Tottenville", x: -22041, z: 27710, borough: "Staten Island" },
  { name: "Fort Lee", x: 1295, z: -10345, borough: "Across the bridge" },
];

export function auditNeighborhood(x: number, z: number): {
  name: string; borough: string;
} {
  let best = AUDIT_NEIGHBORHOODS[0] as typeof AUDIT_NEIGHBORHOODS[number];
  let bestDist = Infinity;
  for (const hood of AUDIT_NEIGHBORHOODS) {
    const dist = Math.hypot(x - hood.x, z - hood.z);
    if (dist < bestDist) { bestDist = dist; best = hood; }
  }
  return { name: best.name, borough: best.borough };
}

/** Patterns whose room already exists outside the archetype
 * system (slice counter by name/cuisine in the builder): counted
 * in the census, never flagged as generic seated. */
const ROOM_EXISTS_PATTERNS = new Set(["pizza"]);

function genericSeated(archetype: VenueArchetype, kind: string): boolean {
  return (archetype === "casual_dining" || archetype === "generic") &&
    ["restaurant", "fast_food", "cafe", "food_court"].includes(kind);
}

/** Sweep places and flag distinct-format mismatches. Pure and
 * offline; ranking is by affected places, biggest cluster first. */
export function auditVenueFormats(
  places: readonly AuditPlace[],
): VenueAuditReport {
  const census = new Map<string, {
    pattern: string; label: string; count: number;
    resolved: number; flagged: number;
  }>();
  const flags: AuditFlag[] = [];

  for (const place of places) {
    const trait = (key: string) => (place.traits ?? [])
      .find((t) => t.startsWith(`${key}:`))?.slice(key.length + 1);
    const format = detectRestaurantFormat({
      name: place.name, kind: place.kind, sub: place.sub,
      cuisines: [trait("cuisine"), trait("overture_sub"),
        ...(place.evidence ?? []).map((ev) => ev.subtype)],
    });
    if (!format) continue;
    const resolved = resolveVenue(place);
    const entry = census.get(format.pattern) ?? {
      pattern: format.pattern, label: format.label,
      count: 0, resolved: 0, flagged: 0,
    };
    entry.count++;
    census.set(format.pattern, entry);

    // A curated/brand identity is a known answer, not a
    // mismatch (IHOP is casual dining, a BBQ sports bar is a
    // sports bar), and neither is another specific archetype.
    const mismatch = format.archetype != null &&
      resolved.archetype !== format.archetype &&
      resolved.stage !== "brand" && resolved.stage !== "curated" &&
      ["generic", "casual_dining", "cafe", "fast_food", "bar",
        "retail"].includes(resolved.archetype);
    const candidate = format.archetype == null &&
      !ROOM_EXISTS_PATTERNS.has(format.pattern) &&
      genericSeated(resolved.archetype, place.kind.toLowerCase());
    if (!mismatch && !candidate) {
      entry.resolved++;
      continue;
    }
    entry.flagged++;
    const hood = auditNeighborhood(place.x, place.z);
    flags.push({
      name: place.name,
      kind: place.kind,
      sub: place.sub ?? null,
      pattern: format.pattern,
      label: format.label,
      expectedArchetype: format.archetype,
      resolvedArchetype: resolved.archetype,
      neighborhood: hood.name,
      borough: hood.borough,
      reason: format.reason,
      reasons: resolved.reasons,
    });
  }

  const byPattern = new Map<string, AuditFlag[]>();
  for (const flag of flags) {
    const list = byPattern.get(flag.pattern);
    if (list) list.push(flag); else byPattern.set(flag.pattern, [flag]);
  }
  const groups: AuditPatternGroup[] = [...byPattern.entries()]
    .map(([pattern, venues]) => {
      const byHood = new Map<string, AuditFlag[]>();
      for (const venue of venues) {
        const list = byHood.get(venue.neighborhood);
        if (list) list.push(venue); else byHood.set(venue.neighborhood, [venue]);
      }
      return {
        pattern,
        label: venues[0]?.label ?? pattern,
        expectedArchetype: venues[0]?.expectedArchetype ?? null,
        count: venues.length,
        neighborhoods: [...byHood.entries()]
          .map(([name, hoodVenues]) => ({
            name,
            borough: hoodVenues[0]?.borough ?? "",
            count: hoodVenues.length,
            venues: hoodVenues.sort((a, b) => a.name.localeCompare(b.name)),
          }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      };
    })
    .sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern));

  return {
    totalPlaces: places.length,
    census: [...census.values()]
      .sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern)),
    groups,
    flaggedCount: flags.length,
  };
}

/** Markdown report for owner review: ranked summary first, then
 * the full flagged list grouped by pattern and neighborhood. */
export function auditReportMarkdown(
  report: VenueAuditReport,
  meta: { source: string; generatedOn: string },
): string {
  const lines: string[] = [
    "# Venue format audit",
    "",
    `Generated ${meta.generatedOn} from ${meta.source}. ` +
      `${report.totalPlaces.toLocaleString()} places swept, ` +
      `${report.flaggedCount.toLocaleString()} flagged. ` +
      "Names are the source records' normalized names. " +
      "Neighborhood is the nearest audit anchor, for grouping " +
      "review — not a boundary claim.",
    "",
    "A flag means: the venue resolves to a generic seated room " +
      "(or the wrong archetype) while its cuisine, name or " +
      "category suggests a distinct format, or it matches a " +
      "candidate pattern with no archetype yet and needs an " +
      "owner decision. Patterns are ranked by places affected, " +
      "biggest cluster first.",
    "",
    "## Pattern census (ranked)",
    "",
    "| Pattern | Places | Resolved to format | Flagged |",
    "|---|---:|---:|---:|",
  ];
  for (const entry of report.census) {
    lines.push(`| ${entry.label} | ${entry.count} | ` +
      `${entry.resolved} | ${entry.flagged} |`);
  }
  lines.push("", "## Flagged, ranked by cluster size", "");
  if (!report.groups.length) {
    lines.push("Nothing flagged.", "");
  }
  for (const group of report.groups) {
    lines.push(
      `### ${group.label} — ${group.count} place${group.count === 1 ? "" : "s"}` +
      (group.expectedArchetype
        ? ` (expected archetype: ${group.expectedArchetype})`
        : " (candidate pattern, no archetype yet)"),
      "",
    );
    for (const hood of group.neighborhoods) {
      lines.push(`#### ${hood.name}, ${hood.borough} — ${hood.count}`, "");
      for (const venue of hood.venues) {
        lines.push(`- ${venue.name} [${venue.kind}` +
          `${venue.sub ? `/${venue.sub}` : ""}] → ` +
          `${venue.resolvedArchetype} — ${venue.reason}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}
