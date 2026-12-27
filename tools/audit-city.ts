// Citywide audit tool (accuracy Phase 4, 2026-12-26).
//
// Sweeps, offline and without network:
//   1. every stored tile in app.db (the visited city, at the
//      recipe version each tile was pulled with) through the
//      pure audit in server/src/cityAudit.ts — coverage by
//      resolution stage/confidence/source, archetype counts,
//      unmapped categories, consistency flags, player reports;
//   2. the shipped Overture Places extract through the format
//      audit in server/src/venueAudit.ts — the deterministic
//      corpus CI can gate on without a database.
//
//   bun tools/audit-city.ts                  summary to stdout
//   bun tools/audit-city.ts --write          docs/AUDIT_REPORT.md
//                                            + audit-worklist.csv/json
//   bun tools/audit-city.ts --write-baseline record the
//                                            high-severity baseline
//   bun tools/audit-city.ts --check          fail if high-severity
//                                            flags rose above baseline
//   bun tools/audit-city.ts --reports-csv    player reports CSV
//                                            (admin export, stdout)
//   --db <path>   database to sweep (default ./app.db)
//   --no-db       skip the stored-tile corpus
//
// The baseline is a ratchet: high-severity counts may only go
// down. When the corpus legitimately grows (more tiles visited)
// and the count rises with it, a human reviews the new flags
// and re-records the baseline in the same change — never
// automatically, and never to silence a regression.

import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, writeFileSync }
  from "node:fs";
import { join } from "node:path";
import { loadOverture, OVERTURE_RELEASE } from "../server/src/overture";
import {
  auditReportMarkdown, auditVenueFormats, type AuditPlace,
} from "../server/src/venueAudit";
import {
  auditCity, auditWorklistCsv, checkAuditBaseline,
  cityAuditMarkdown,
  type AuditBaseline, type AuditTile,
} from "../server/src/cityAudit";
import { normalizeVenueName } from "../server/src/venueIdentity";
import { CURATED_VENUE_OVERRIDES } from "../server/src/venueData";
import {
  placeReportsCsv, type StoredPlaceReport,
} from "../server/src/placeReports";
import { TIER1_LANDMARKS } from "../client/src/landmarkTiers";
import { LANDMARK_WISHES } from "../client/src/landmarkWishes";
import { WALLED_PARKS } from "../client/src/parkEnclosure";

const root = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const argValue = (flag: string): string | null => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] ?? null : null;
};
const dbPath = argValue("--db") ?? join(root, "app.db");
const generatedOn = new Date().toISOString().slice(0, 10);

function loadTiles(db: Database): AuditTile[] {
  const rows = db.query(
    "select area_id, payload, source from world_snapshots",
  ).all() as { area_id: string; payload: string; source: string }[];
  return rows.map((row) => {
    const data = JSON.parse(row.payload) as {
      v?: number;
      places?: AuditTile["places"];
      buildings?: AuditTile["buildings"];
      areas?: AuditTile["areas"];
      barriers?: AuditTile["barriers"];
      entrances?: AuditTile["entrances"];
      props?: AuditTile["props"];
    };
    return {
      areaId: row.area_id,
      version: typeof data.v === "number" ? data.v : null,
      source: row.source,
      places: data.places ?? [],
      buildings: data.buildings ?? [],
      areas: data.areas ?? [],
      barriers: data.barriers ?? [],
      entrances: data.entrances ?? [],
      props: data.props ?? [],
    };
  });
}

function loadReports(db: Database): StoredPlaceReport[] {
  const table = db.query(
    "select name from sqlite_master where type = 'table' " +
    "and name = 'place_reports'",
  ).get();
  if (!table) return [];
  const rows = db.query(
    "select * from place_reports order by created_at asc, id asc",
  ).all() as Record<string, unknown>[];
  return rows.map((row) => {
    let reasons: string[] = [];
    try {
      const parsed = JSON.parse(String(row.reasons)) as unknown;
      if (Array.isArray(parsed)) {
        reasons = parsed.filter(
          (r): r is string => typeof r === "string");
      }
    } catch { /* a malformed reasons cell exports as none */ }
    return {
      id: Number(row.id),
      placeId: String(row.place_id),
      placeName: String(row.place_name),
      kind: String(row.kind),
      archetype: String(row.archetype),
      reasons,
      category: String(row.category) as StoredPlaceReport["category"],
      note: row.note == null ? null : String(row.note),
      playerX: Number(row.player_x),
      playerZ: Number(row.player_z),
      placeX: row.place_x == null ? null : Number(row.place_x),
      placeZ: row.place_z == null ? null : Number(row.place_z),
      createdAt: Number(row.created_at),
    };
  });
}

const sheetFiles = existsSync(join(root, "docs", "landmarks"))
  ? readdirSync(join(root, "docs", "landmarks"))
      .filter((f) => f.endsWith(".md") && f !== "README.md")
      .map((f) => f.replace(/\.md$/, ""))
  : [];

let tiles: AuditTile[] = [];
let reports: StoredPlaceReport[] = [];
const dbPresent = !has("--no-db") && existsSync(dbPath);
if (dbPresent) {
  const db = new Database(dbPath, { readonly: true });
  try {
    tiles = loadTiles(db);
    reports = loadReports(db);
  } finally {
    db.close();
  }
}

if (has("--reports-csv")) {
  process.stdout.write(placeReportsCsv(reports));
  process.exit(0);
}

const city = auditCity(tiles, reports, {
  tier1Sheets: TIER1_LANDMARKS,
  sheetFiles,
  landmarkWishes: LANDMARK_WISHES,
  walledParks: WALLED_PARKS.map((p) => p.name),
  curatedNames: CURATED_VENUE_OVERRIDES.map(
    (o) => normalizeVenueName(o.name)),
});

// The shipped Overture extract: the deterministic corpus.
const TILE_SIZE = 600;
const TILE_OFFSET = -300;
const overtureTiles = await loadOverture();
if (!overtureTiles) {
  console.error("Overture extract failed to load; audit cannot run.");
  process.exit(1);
}
const overturePlaces: AuditPlace[] = [];
for (const [tile, packed] of Object.entries(overtureTiles)) {
  const [tx = 0, tz = 0] = tile.split(",").map(Number);
  const ox = TILE_OFFSET + tx * TILE_SIZE;
  const oz = TILE_OFFSET + tz * TILE_SIZE;
  for (const line of packed.split("\n")) {
    const [head = "", name = "", brand = ""] = line.split("\t");
    const [dx = "0", dz = "0", kind = "", sub = ""] = head.split(",");
    if (!name || !kind) continue;
    overturePlaces.push({
      name, kind, sub: sub || null, brand: brand || null,
      x: ox + Number(dx), z: oz + Number(dz),
      traits: [
        `overture_kind:${kind}`,
        ...(sub ? [`overture_sub:${sub}`] : []),
        "overture_match:0.95",
      ],
    });
  }
}
const overture = auditVenueFormats(overturePlaces);
const overtureHigh = overture.groups
  .filter((g) => g.expectedArchetype != null)
  .reduce((sum, g) => sum + g.count, 0);

const current: AuditBaseline = {
  generatedOn,
  storedTiles: dbPresent
    ? { tiles: city.tiles, places: city.places,
        highSeverity: city.highSeverity }
    : null,
  overture: {
    places: overture.totalPlaces, highSeverity: overtureHigh,
  },
};

const baselinePath = join(root, "docs", "audit-baseline.json");
if (has("--write-baseline")) {
  writeFileSync(baselinePath, JSON.stringify(current, null, 2) + "\n");
  console.log("baseline recorded in docs/audit-baseline.json: " +
    `stored tiles high-severity ${current.storedTiles?.highSeverity ?? "n/a"}, ` +
    `overture high-severity ${overtureHigh}`);
}

if (has("--write")) {
  const appendix = [
    "---",
    "",
    "## Appendix: shipped Overture extract format census",
    "",
    "The deterministic corpus (every place the server can " +
      "match against, visited or not). Format patterns that " +
      "have an archetype must resolve to it; the remaining " +
      "flags are candidate patterns awaiting an owner " +
      "decision, listed in full.",
    "",
    auditReportMarkdown(overture, {
      source: "the shipped Overture Places extract (release " +
        `${OVERTURE_RELEASE}, server/src/overture.ts), resolved ` +
        "through server/src/venueIdentity.ts",
      generatedOn,
    }),
  ].join("\n");
  writeFileSync(join(root, "docs", "AUDIT_REPORT.md"),
    cityAuditMarkdown(city, {
      generatedOn, overtureSummary: appendix,
    }));
  writeFileSync(join(root, "docs", "audit-worklist.csv"),
    auditWorklistCsv(city));
  writeFileSync(join(root, "docs", "audit-worklist.json"),
    JSON.stringify({
      generatedOn,
      tiles: city.tiles,
      places: city.places,
      highSeverity: city.highSeverity,
      flagCounts: city.flagCounts,
      flags: city.flags,
    }, null, 1) + "\n");
  console.log("wrote docs/AUDIT_REPORT.md, " +
    "docs/audit-worklist.csv, docs/audit-worklist.json");
}

console.log(
  `stored tiles: ${city.tiles} ` +
  `(${city.tileVersions.map((v) => `${v.version} ${v.count}`).join(", ")})` +
  `, ${city.places.toLocaleString()} places, ` +
  `${city.buildings.toLocaleString()} buildings`);
console.log(
  "coverage: stages " +
  city.coverage.byStage.map((e) => `${e.key} ${e.count}`).join(" · ") +
  `; low-confidence ${(city.coverage.lowConfidenceShare * 100).toFixed(1)}% ` +
  `of places, ${(city.coverage.enterableLowConfidenceShare * 100).toFixed(1)}% ` +
  "of enterable places");
console.log(
  `flags: ${city.flags.length} (${city.highSeverity} high) — ` +
  city.flagCounts.map((e) => `${e.rule}/${e.severity} ${e.count}`)
    .join(" · "));
console.log(
  `tier 1: ${city.tier1.sheets} sheets, ` +
  `${city.tier1.wishesWithSheet}/${city.tier1.wishes} wishes ` +
  `covered, ${city.tier1.foundInTiles} found in stored tiles`);
console.log(
  `parks: ${city.parks.namedParks} named, ` +
  `walled ${city.parks.walled.join(", ") || "none"}, ` +
  `${city.parks.enclosedByMappedBarriers} barrier-enclosed, ` +
  `${city.parks.noEnclosureInCurrentTiles} no enclosure in ` +
  `current tiles, ${city.parks.onlyInPreBarrierTiles} ` +
  "pre-barrier only");
console.log(
  `player reports: ${city.reports.total} over ` +
  `${city.reports.places} place/category groups`);
console.log(
  `overture extract: ${overture.totalPlaces.toLocaleString()} places, ` +
  `${overture.flaggedCount} format flags ` +
  `(${overtureHigh} high severity)`);
console.log("top of the worklist:");
for (const flag of city.flags.slice(0, 15)) {
  console.log(`  [${flag.score}] ${flag.rule} — ${flag.name} ` +
    `(${flag.neighborhood}): ${flag.detail}`);
}

if (has("--check")) {
  if (!existsSync(baselinePath)) {
    console.error("audit gate: no docs/audit-baseline.json; " +
      "record one with --write-baseline in a reviewed change");
    process.exit(1);
  }
  const baseline = JSON.parse(
    readFileSync(baselinePath, "utf8")) as AuditBaseline;
  const gate = checkAuditBaseline(current, baseline);
  for (const message of gate.messages) {
    console.log(`audit gate: ${message}`);
  }
  if (!gate.ok) process.exit(1);
}
