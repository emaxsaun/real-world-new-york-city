// Curated door-host contexts (accuracy Phase 5, 2026-12-27).
//
// The citywide audit flags an indoor place whose point stands
// more than 25 m from every stored building footprint: its door
// would land on the wrong building or the street. Most such
// doors explain themselves from tile evidence (park kiosk,
// complex tenant, named host across its grounds, takeaway-only
// counter, fuel-station tenant, outdoor venue beside mapped
// green — see cityAudit.ts). The last seven high-severity doors
// did not, so each was checked against live OpenStreetMap on
// 2026-12-27 and resolved by class:
//
// - lot tenant, host set back: the tenant point sits at the
//   edge of its named lot/grounds while the tower footprint
//   stands tens of metres inside it (Gracefully).
// - industrial-lot tenant, host unmapped: the address is in a
//   mapped industrial lot whose warehouse footprint OSM does
//   not carry; the nearest footprints are across the street
//   (Old Iron).
// - pier/vessel venue: the restaurant is on a pier/decked
//   vessel, where no building footprint can exist (Baylander
//   Steel Beach).
// - host swallowed by a roof relation: the host building way
//   is the inner member of a building=roof multipolygon, and
//   the tile recipe suppressed it as a relation member (IPIC
//   Theaters in the Fulton Market Building). The recipe is
//   fixed at TILE_VERSION 29; stored tiles pulled earlier
//   still lack the host, so the audit keeps a medium
//   data-gap flag with this context until the tile re-pulls.
//
// An entry here never hides a flag: the audit still lists the
// door as a medium data-gap with the class and evidence in the
// detail. Entries are keyed by OSM id and a coordinate fence,
// so a same-named place elsewhere never inherits the context.
// Every entry carries source, verifiedOn and confidence.

export interface CuratedDoorContext {
  /** OSM element id of the place record. */
  id: number;
  name: string;
  /** Game-metre fence: the context applies only near here. */
  x: number;
  z: number;
  /** The missing-host class, in the audit detail's words. */
  doorClass: string;
  /** What the evidence shows, with OSM element ids. */
  evidence: string;
  source: string;
  verifiedOn: string;
  confidence: "high" | "medium";
}

const OSM_LIVE =
  "OpenStreetMap live read 2026-12-27 (Overpass geometry + " +
  "OSM API relations), checked against the stored tile";

export const CURATED_DOOR_CONTEXTS: readonly CuratedDoorContext[] = [
  {
    id: 8524660271,
    name: "Gracefully",
    x: -214, z: -1924,
    doorClass: "lot tenant with the host set back across its grounds",
    evidence:
      "101 West End Avenue is mapped as a named residential lot " +
      "(OSM way 269205561) whose edge passes 2 m from the deli " +
      "node; the lot's tower footprints stand 29-35 m inside it, " +
      "so the ground-floor tenant's door is at the lot frontage, " +
      "not on the tower wall",
    source: OSM_LIVE,
    verifiedOn: "2026-12-27",
    confidence: "high",
  },
  {
    id: 8197473000,
    name: "Old Iron",
    x: -879, z: 9397,
    doorClass: "industrial-lot tenant whose host footprint is unmapped",
    evidence:
      "70 9th Street sits in the mapped industrial lot under the " +
      "Culver Viaduct (OSM way 686682874, edge 38 m; the tile " +
      "carries the lot as industrial ground); OSM maps no " +
      "warehouse footprint for the even-numbered side — the " +
      "nearest footprints are 61/61A/65 9th Street across the road",
    source: OSM_LIVE,
    verifiedOn: "2026-12-27",
    confidence: "high",
  },
  {
    id: 9459121054,
    name: "Baylander Steel Beach",
    x: 1968, z: -6811,
    doorClass: "pier/vessel venue with no building footprint to host a door",
    evidence:
      "the restaurant node stands on the West Harlem Piers " +
      "decking (OSM man_made=pier ways 1268262537 and 439824228; " +
      "West Harlem Piers Park 77 m east) with seasonal " +
      "March-November hours; a decked vessel restaurant has no " +
      "building footprint, so the door is at its gangway point",
    source: OSM_LIVE,
    verifiedOn: "2026-12-27",
    confidence: "high",
  },
  {
    id: 6935388093,
    name: "IPIC Theaters",
    x: -1481, z: 5713,
    doorClass: "host building swallowed by a roof multipolygon in older tiles",
    evidence:
      "the host is the Fulton Market Building, 11 Fulton Street " +
      "(OSM way 278084740, building=commercial, edge 29 m from " +
      "the cinema node), mapped as the inner member of a " +
      "building=roof multipolygon (relation 15090497); the tile " +
      "recipe suppressed relation members wholesale, deleting " +
      "the host — fixed at TILE_VERSION 29, so this flag clears " +
      "when the Seaport tile re-pulls",
    source: OSM_LIVE,
    verifiedOn: "2026-12-27",
    confidence: "high",
  },
];

/** The curated context for a place, or null. Id and fence must
 * both match: a moved or same-named record gets no context. */
export function curatedDoorContext(
  id: number, x: number, z: number,
): CuratedDoorContext | null {
  return CURATED_DOOR_CONTEXTS.find((entry) =>
    entry.id === id && Math.hypot(entry.x - x, entry.z - z) <= 60) ?? null;
}
