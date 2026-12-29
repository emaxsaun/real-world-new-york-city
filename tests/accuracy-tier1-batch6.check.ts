// Tier 1 final batch checks (2026-12-28): sheet batch
// 88 -> 100 (Tier 1 complete), entrance recipes for the
// Cathedral of Saint John the Divine / Alexander Hamilton
// U.S. Custom House / Trinity Church to the AMNH/Met
// standard, curated identity outranking lot evidence, and
// the owner-verified Barclays / Arthur Ashe / Madison
// Square Garden / SAY HI slices left as they were.
// Pure logic first, then shipped wiring.
//
// Run: bun tests/accuracy-tier1-batch6.check.ts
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

// --- Final sheet batch ----------------------------------------------
const sheetFiles = readdirSync("docs/landmarks")
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.replace(/\.md$/, ""));
check("tier1: 100 reference sheets on disk", sheetFiles.length === 100);
check("tier1: every mapped slug has a sheet file",
  Object.values(TIER1_LANDMARKS).every((slug) =>
    sheetFiles.includes(slug)));
const batch: [string, string][] = [
  ["Penn Station", "penn-station"],
  ["Pennsylvania Station", "penn-station"],
  ["Riverside Church", "riverside-church"],
  ["Governors Island", "governors-island"],
  ["South Street Seaport", "south-street-seaport"],
  ["Manhattan Bridge", "manhattan-bridge"],
  ["Hell Gate Bridge", "hell-gate-bridge"],
  ["Brooklyn Bridge Park", "brooklyn-bridge-park"],
  ["Kings Theatre", "kings-theatre"],
  ["Van Cortlandt House Museum", "van-cortlandt-house-museum"],
  ["Woodlawn Cemetery", "woodlawn-cemetery"],
  ["Noguchi Museum", "noguchi-museum"],
  ["Historic Richmond Town", "historic-richmond-town"],
  // Stored names for the new recipe fronts.
  ["Cathedral of Saint John the Divine",
    "cathedral-of-st-john-the-divine"],
  ["Cathedral of St. John the Divine",
    "cathedral-of-st-john-the-divine"],
  ["Alexander Hamilton U.S. Custom House",
    "alexander-hamilton-us-custom-house"],
  ["National Museum of the American Indian",
    "alexander-hamilton-us-custom-house"],
  ["Trinity Church", "trinity-church"],
];
check("tier1: stored names resolve to final-batch sheets",
  batch.every(([name, slug]) =>
    TIER1_LANDMARKS[normalizeLandmarkName(name)] === slug));
check("tier1: final-batch sheets carry source, photos, attribution",
  [...new Set(batch.slice(0, 13).map(([, slug]) => slug))]
    .every((slug) => {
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

// --- Entrance recipes: St. John the Divine, Custom House, Trinity --
for (const id of ["st-john-divine", "custom-house", "trinity-church"]) {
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
check("recipes: earlier anchors keep heights, fourteen fronts total",
  stepRecipeFor("amnh")?.teleport.y === 1.5 &&
  stepRecipeFor("met")?.teleport.y === 4.1 &&
  stepRecipeFor("nypl")?.teleport.y === 2.7 &&
  stepRecipeFor("brooklyn-museum")?.teleport.y === 1.8 &&
  stepRecipeFor("federal-hall")?.teleport.y === 3.3 &&
  stepRecipeFor("city-hall")?.teleport.y === 2.4 &&
  stepRecipeFor("low-library")?.teleport.y === 3.6 &&
  stepRecipeFor("nyse")?.teleport.y === 2.1 &&
  stepRecipeFor("bpl-central")?.teleport.y === 1.8 &&
  stepRecipeFor("st-patricks")?.teleport.y === 1.2 &&
  stepRecipeFor("grants-tomb")?.teleport.y === 3.0 &&
  STEP_RECIPES.length === 14);

// --- Identity outranks lot evidence --------------------------------
const lotEvidence = (archetype: string) => [{
  source: "PLUTO", matchScore: 0.95, nameSimilarity: 0.9,
  bblExact: true, archetype: archetype as never,
  detail: "lot land-use class",
}];
const identityCases: [string, string, string, string][] = [
  ["Cathedral of Saint John the Divine", "1047 Amsterdam Avenue",
    "place_of_worship", "worship"],
  ["National Museum of the American Indian", "1 Bowling Green",
    "museum", "museum_gallery"],
  ["Trinity Church", "89 Broadway", "place_of_worship", "worship"],
  ["New York Penn Station", "234 West 31st Street",
    "train_station", "generic"],
  ["Pennsylvania Station", "234 West 31st Street",
    "train_station", "generic"],
  ["Riverside Church", "490 Riverside Drive",
    "place_of_worship", "worship"],
  ["Governors Island", "Governors Island", "park", "generic"],
  ["South Street Seaport Museum", "12 Fulton Street",
    "museum", "museum_gallery"],
  ["Kings Theatre", "1027 Flatbush Avenue", "theatre", "theatre"],
  ["Van Cortlandt House Museum", "Van Cortlandt Park",
    "museum", "museum_gallery"],
  ["Woodlawn Cemetery", "Webster Avenue", "cemetery", "generic"],
  ["The Noguchi Museum", "9-01 33rd Road",
    "museum", "museum_gallery"],
  ["Historic Richmond Town", "Richmond Road",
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

// --- Shipped wiring --------------------------------------------------
check("wiring: recipe doors, anchors, renderer, interiors",
  game.includes('id: "st-john-divine", name: "Cathedral of Saint John the Divine"') &&
  game.includes('id: "custom-house", name: "Alexander Hamilton U.S. Custom House"') &&
  game.includes('id: "trinity-church", name: "Trinity Church"') &&
  game.includes('anchor.id === "st-john-divine"') &&
  game.includes('anchor.id === "custom-house"') &&
  game.includes('anchor.id === "trinity-church"') &&
  game.includes('door.kind === "st-john-divine"') &&
  game.includes('door.kind === "custom-house"') &&
  game.includes('door.kind === "trinity-church"') &&
  game.includes("gothicWest: true") &&
  game.includes("continents: true") &&
  game.includes("gothicSpire: true") &&
  structures.includes('{ id: "st-john-divine"') &&
  structures.includes('{ id: "custom-house"') &&
  structures.includes('{ id: "trinity-church"'));
check("wiring: teleport name routing for the new doors",
  game.includes('? "st-john-divine"') &&
  game.includes('? "custom-house"') &&
  game.includes('? "trinity-church"'));
check("wiring: generic portal and storefront suppressed at fronts",
  game.includes('door.id === "st-john-divine"') &&
  game.includes("cathedral of saint john the divine") &&
  game.includes("trinity church"));
check("wiring: verified slices stay as they were",
  game.includes('anchor.id === "barclays" || anchor.id === "arthur-ashe"') &&
  game.includes("friendlyCardActions()") &&
  game.includes("Say hi to ${target.label}") &&
  !game.includes("SHAKE") && !game.includes("HUG"));

console.log(`accuracy-tier1-batch6: ${checks} checks passed`);
