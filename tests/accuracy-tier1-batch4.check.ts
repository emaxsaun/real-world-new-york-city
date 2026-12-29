// Tier 1 fourth batch checks (2026-12-28): sheet batch
// 56 -> 72 toward ~100, entrance recipes for City Hall /
// Low Memorial Library / New York Stock Exchange to the
// AMNH/Met standard, curated identity outranking lot
// evidence, and the arena class fix (owner Barclays
// screenshot: a stadium opening as a checkout store).
// Pure logic first, then shipped wiring.
//
// Run: bun tests/accuracy-tier1-batch4.check.ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import {
  STEP_RECIPES, localToWorld, massColliders, resolveSpawnY,
  settleAgainstColliders, stepColliders, stepRecipeFor,
  stepSurfaceY, stepTopAt, worldToLocal,
} from "../client/src/entranceSteps";
import {
  TIER1_LANDMARKS, normalizeLandmarkName,
} from "../client/src/landmarkTiers";
import { resolveVenue } from "../server/src/venueIdentity";
import { CURATED_VENUE_OVERRIDES } from "../server/src/venueData";

let checks = 0;
function check(name: string, condition: boolean) {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}
const game = readFileSync("client/src/game.ts", "utf8");
const structures = readFileSync("client/src/structures.ts", "utf8");
const audit = readFileSync("server/src/cityAudit.ts", "utf8");

// --- Fourth sheet batch --------------------------------------------
const sheetFiles = readdirSync("docs/landmarks")
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.replace(/\.md$/, ""));
check("tier1: 100 reference sheets on disk (final batch added 12)", sheetFiles.length === 100);
check("tier1: every mapped slug has a sheet file",
  Object.values(TIER1_LANDMARKS).every((slug) =>
    sheetFiles.includes(slug)));
const batch: [string, string][] = [
  ["National September 11 Memorial & Museum",
    "national-september-11-memorial-museum"],
  ["Times Square", "times-square"],
  ["High Line", "high-line"],
  ["Little Island", "little-island"],
  ["Frick Collection", "frick-collection"],
  ["Morgan Library & Museum", "morgan-library-museum"],
  ["Museum of the City of New York",
    "museum-of-the-city-of-new-york"],
  ["Grant's Tomb", "grants-tomb"],
  ["Brooklyn Academy of Music", "brooklyn-academy-of-music"],
  ["Grand Army Plaza", "grand-army-plaza-brooklyn"],
  ["Green-Wood Cemetery", "green-wood-cemetery"],
  ["Coney Island Cyclone", "coney-island-cyclone"],
  ["Wonder Wheel", "denos-wonder-wheel"],
  ["MoMA PS1", "moma-ps1"],
  ["New York Hall of Science", "new-york-hall-of-science"],
  ["Snug Harbor", "snug-harbor-cultural-center"],
];
check("tier1: stored names resolve to fourth-batch sheets",
  batch.every(([name, slug]) =>
    TIER1_LANDMARKS[normalizeLandmarkName(name)] === slug));
check("tier1: fourth-batch sheets carry source, photos, attribution",
  [...new Set(batch.map(([, slug]) => slug))].every((slug) => {
    const sheet = readFileSync(`docs/landmarks/${slug}.md`, "utf8");
    return sheet.includes("verifiedOn: 2026-12-28") &&
      sheet.includes("confidence:") &&
      sheet.includes("en.wikipedia.org/wiki/") &&
      sheet.includes("wikidata.org/wiki/Q") &&
      sheet.includes("commons.wikimedia.org/wiki/File:") &&
      /CC BY|Public domain|CC0|No restrictions/.test(sheet) &&
      existsSync(`docs/landmarks/${slug}.md`);
  }));
const readme = readFileSync("docs/landmarks/README.md", "utf8");
check("tier1: README index counts and lists the batch",
  readme.includes("100 sheets") &&
  [...new Set(batch.map(([, slug]) => slug))].every((slug) =>
    readme.includes(`(${slug}.md)`)));

// --- Entrance recipes: City Hall, Low Library, NYSE ----------------
for (const id of ["city-hall", "low-library", "nyse"]) {
  const recipe = stepRecipeFor(id);
  check(`${id}: recipe registered`, recipe != null);
  if (!recipe) continue;
  const terrace = recipe.steps[0];
  const top = terrace?.top ?? 0;
  const at = (u: number, v: number) => localToWorld(recipe.frame, u, v);
  check(`${id}: terrace back embedded in the pavilion mass`,
    (terrace?.minV ?? 0) < 0 &&
    recipe.masses.some((m) => m.kind === "pavilion" && m.maxV > 0.5 &&
      m.minV < (terrace?.minV ?? 0)));
  check(`${id}: climb tread by tread from sidewalk to terrace`, (() => {
    let y = 0;
    const footV = Math.max(...recipe.steps.map((s) => s.maxV));
    for (let v = footV + 1.5; v >= 1.8; v -= 0.35) {
      const p = at(0, v);
      const next = stepSurfaceY(recipe.frame, [...recipe.steps],
        p.x, p.z, y);
      if (next != null) y = next;
    }
    return Math.abs(y - top) < 0.01;
  })());
  check(`${id}: descend tread by tread to the sidewalk`, (() => {
    let y = top;
    const footV = Math.max(...recipe.steps.map((s) => s.maxV));
    for (let v = 1.8; v <= footV + 1.5; v += 0.35) {
      const p = at(0, v);
      const next = stepSurfaceY(recipe.frame, [...recipe.steps],
        p.x, p.z, y);
      if (next != null) y = next;
      else if (v > footV) y = 0;
    }
    return y === 0;
  })());
  check(`${id}: side approach at street level never lifts`, (() => {
    const p = at((terrace?.maxU ?? 0) + 6, 1);
    return stepSurfaceY(recipe.frame, [...recipe.steps],
      p.x, p.z, 0) == null;
  })());
  check(`${id}: teleport and exit anchors stand on the terrace`,
    stepTopAt(recipe.frame, [...recipe.steps],
      recipe.teleport.x, recipe.teleport.z) === top &&
    stepTopAt(recipe.frame, [...recipe.steps],
      recipe.exit.x, recipe.exit.z) === top &&
    recipe.teleport.y === top && recipe.exit.y === top &&
    resolveSpawnY(0, [top]) === top);
  check(`${id}: anchors clear of column colliders`, (() => {
    for (const anchor of [recipe.teleport, recipe.exit]) {
      for (const u of recipe.columnsU) {
        const c = at(u, recipe.columnV);
        if (Math.hypot(anchor.x - c.x, anchor.z - c.z) < 1.35)
          return false;
      }
    }
    return true;
  })());
  check(`${id}: steps and masses collide solid`,
    stepColliders(recipe.frame, [...recipe.steps]).length > 20 &&
    massColliders(recipe.frame, [...recipe.masses]).length > 20);
  check(`${id}: street-level side walk settles outside the stone`,
    (() => {
      const colliders = [
        ...stepColliders(recipe.frame, [...recipe.steps]),
        ...massColliders(recipe.frame, [...recipe.masses]),
      ];
      for (const side of [1, -1]) {
        let u = side * ((terrace?.maxU ?? 0) + 3);
        for (let i = 0; i < 40; i++) {
          u -= side * 0.15;
          const p = at(u, 2);
          const settled = settleAgainstColliders(colliders, p.x, p.z, 0);
          const local = worldToLocal(recipe.frame, settled.x, settled.z);
          if (Math.abs(local.u) < (terrace?.maxU ?? 0) - 0.4 &&
              local.v > -0.4 && local.v < (terrace?.maxV ?? 0) - 0.4)
            return false;
          u = local.u;
        }
      }
      return true;
    })());
  check(`${id}: bounds contain frame, anchors and stair foot`, (() => {
    const footV = Math.max(...recipe.steps.map((s) => s.maxV));
    const foot = at(0, footV);
    const inside = (x: number, z: number) =>
      x > recipe.minX && x < recipe.maxX &&
      z > recipe.minZ && z < recipe.maxZ;
    return inside(recipe.frame.ox, recipe.frame.oz) &&
      inside(recipe.teleport.x, recipe.teleport.z) &&
      inside(recipe.exit.x, recipe.exit.z) &&
      inside(foot.x, foot.z);
  })());
}

// Earlier recipes unchanged in the unified list.
check("recipes: AMNH/Met/NYPL/Brooklyn/Federal anchors keep heights",
  stepRecipeFor("amnh")?.teleport.y === 1.5 &&
  stepRecipeFor("met")?.teleport.y === 4.1 &&
  stepRecipeFor("nypl")?.teleport.y === 2.7 &&
  stepRecipeFor("brooklyn-museum")?.teleport.y === 1.8 &&
  stepRecipeFor("federal-hall")?.teleport.y === 3.3 &&
  STEP_RECIPES.length === 14);

// --- Identity outranks lot evidence --------------------------------
const lotEvidence = (archetype: string) => [{
  source: "PLUTO", matchScore: 0.95, nameSimilarity: 0.9,
  bblExact: true, archetype: archetype as never,
  detail: "lot land-use class",
}];
const identityCases: [string, string, string, string][] = [
  ["Low Memorial Library", "535 West 116th Street",
    "library", "generic"],
  ["New York Stock Exchange", "11 Wall Street",
    "museum", "museum_gallery"],
  ["National September 11 Memorial & Museum",
    "180 Greenwich Street", "museum", "museum_gallery"],
  ["Frick Collection", "1 East 70th Street",
    "museum", "museum_gallery"],
  ["Morgan Library & Museum", "225 Madison Avenue",
    "museum", "museum_gallery"],
  ["Museum of the City of New York", "1220 Fifth Avenue",
    "museum", "museum_gallery"],
  ["Brooklyn Academy of Music", "Lafayette Avenue",
    "theatre", "theatre"],
  ["MoMA PS1", "22-01 Jackson Avenue", "museum", "museum_gallery"],
  ["New York Hall of Science", "47-01 111th Street",
    "museum", "museum_gallery"],
];
for (const [name, address, kind, archetype] of identityCases) {
  const r = resolveVenue({
    name, address, kind, evidence: lotEvidence("retail"),
  });
  check(`identity: ${name} curated over lot evidence`,
    r.stage === "curated" && r.archetype === archetype &&
    r.kind === kind);
}
check("identity: batch overrides carry source/verifiedOn/confidence",
  CURATED_VENUE_OVERRIDES
    .filter((o) => o.verifiedOn === "2026-12-28")
    .every((o) => o.source.includes("docs/landmarks/") &&
      (o.confidence === "high" || o.confidence === "medium")) &&
  CURATED_VENUE_OVERRIDES
    .filter((o) => o.verifiedOn === "2026-12-28").length === 61);

// --- Arena class: never a store ------------------------------------
const arenaCases: [string, string][] = [
  ["Barclays Center", "620 Atlantic Avenue"],
  ["Madison Square Garden", "4 Pennsylvania Plaza"],
  ["Yankee Stadium", "1 East 161st Street"],
  ["Citi Field", "41 Seaver Way"],
  ["Arthur Ashe Stadium", "122-02 Roosevelt Avenue"],
];
for (const [name, address] of arenaCases) {
  const r = resolveVenue({
    name, address, kind: "stadium",
    evidence: lotEvidence("retail"),
  });
  check(`arena: ${name} curated arena over retail lot evidence`,
    r.stage === "curated" && r.archetype === "arena" &&
    r.kind === "stadium");
}
// By class, not only curated names: any stadium/arena kind
// resolves arena even with retail evidence on the lot.
for (const kind of ["stadium", "arena"]) {
  const r = resolveVenue({
    name: "Example Field", address: "1 Example Way", kind,
    evidence: lotEvidence("retail"),
  });
  check(`arena: generic ${kind} kind resolves arena, not retail`,
    r.archetype === "arena" && ["stadium", "arena"].includes(r.kind));
}
check("arena: room branch builds court/bowl/concourse, not shelves",
  game.includes("} else if (arenaLike) {") &&
  game.includes('counter("TICKETS"') &&
  game.includes('counter("CONCESSIONS"') &&
  game.includes("classifyVenueSport({") &&
  game.includes('basketballCourtTexture(isBarclays ? "nets" : "neutral")') &&
  game.includes("tennisCourtTexture()") &&
  game.includes("arena seat") &&
  game.includes("HOME · GUEST"));
check("arena: audit sweeps arena_as_store at high severity",
  audit.includes('rule: "arena_as_store", severity: "high"'));

// --- Shipped wiring --------------------------------------------------
check("wiring: recipe doors, anchors, renderer, interiors",
  game.includes('id: "city-hall", name: "New York City Hall"') &&
  game.includes('id: "low-library", name: "Low Memorial Library"') &&
  game.includes('id: "nyse", name: "New York Stock Exchange"') &&
  game.includes('anchor.id === "city-hall"') &&
  game.includes('anchor.id === "low-library"') &&
  game.includes('anchor.id === "nyse"') &&
  game.includes('door.kind === "city-hall"') &&
  game.includes('door.kind === "low-library"') &&
  game.includes('door.kind === "nyse"') &&
  structures.includes('{ id: "city-hall"') &&
  structures.includes('{ id: "low-library"') &&
  structures.includes('{ id: "nyse"'));
check("wiring: teleport name routing for the new doors",
  game.includes('? "city-hall"') &&
  game.includes('? "low-library"') &&
  game.includes('? "nyse"'));
check("wiring: generic portal and storefront suppressed at fronts",
  game.includes('door.id === "city-hall"') &&
  game.includes("low memorial library|new york stock exchange"));
check("wiring: SAY HI slice stays card-only with stakes",
  game.includes("friendlyCardActions()") &&
  game.includes("Say hi to ${target.label}") &&
  !game.includes("SHAKE") && !game.includes("HUG"));

console.log(`accuracy-tier1-batch4: ${checks} checks passed`);
