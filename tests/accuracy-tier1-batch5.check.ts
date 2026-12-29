// Tier 1 fifth batch checks (2026-12-28): sheet batch
// 72 -> 88 toward ~100, entrance recipes for Brooklyn
// Public Library Central Library / St. Patrick's Cathedral
// / Grant's Tomb to the AMNH/Met standard, curated identity
// outranking lot evidence, and the owner-verified Barclays
// / Arthur Ashe / SAY HI slices left as they were.
// Pure logic first, then shipped wiring.
//
// Run: bun tests/accuracy-tier1-batch5.check.ts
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

// --- Fifth sheet batch ---------------------------------------------
const sheetFiles = readdirSync("docs/landmarks")
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.replace(/\.md$/, ""));
check("tier1: 100 reference sheets on disk (final batch added 12)", sheetFiles.length === 100);
check("tier1: every mapped slug has a sheet file",
  Object.values(TIER1_LANDMARKS).every((slug) =>
    sheetFiles.includes(slug)));
const batch: [string, string][] = [
  ["Stonewall Inn", "stonewall-inn"],
  ["Tenement Museum", "tenement-museum"],
  ["Jewish Museum", "jewish-museum"],
  ["Cooper Hewitt, Smithsonian Design Museum",
    "cooper-hewitt-smithsonian-design-museum"],
  ["Castle Clinton", "castle-clinton"],
  ["Fraunces Tavern", "fraunces-tavern"],
  ["Alexander Hamilton U.S. Custom House",
    "alexander-hamilton-us-custom-house"],
  ["Manhattan Municipal Building", "manhattan-municipal-building"],
  ["Verrazzano-Narrows Bridge", "verrazzano-narrows-bridge"],
  ["Brooklyn Heights Promenade", "brooklyn-heights-promenade"],
  ["Roosevelt Island Tramway", "roosevelt-island-tramway"],
  ["New York Transit Museum", "new-york-transit-museum"],
  ["Museum of the Moving Image", "museum-of-the-moving-image"],
  ["Louis Armstrong House Museum", "louis-armstrong-house-museum"],
  ["Wave Hill", "wave-hill"],
  ["Staten Island Ferry", "staten-island-ferry"],
  // Stored names for the new recipe fronts.
  ["Central Library", "brooklyn-public-library-central"],
  ["Saint Patrick’s Cathedral", "st-patricks-cathedral"],
  ["Grant's Tomb", "grants-tomb"],
];
check("tier1: stored names resolve to fifth-batch sheets",
  batch.every(([name, slug]) =>
    TIER1_LANDMARKS[normalizeLandmarkName(name)] === slug));
check("tier1: fifth-batch sheets carry source, photos, attribution",
  [...new Set(batch.slice(0, 16).map(([, slug]) => slug))]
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

// --- Entrance recipes: BPL Central, St. Patrick's, Grant's Tomb ----
for (const id of ["bpl-central", "st-patricks", "grants-tomb"]) {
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
  STEP_RECIPES.length === 14);

// --- Identity outranks lot evidence --------------------------------
const lotEvidence = (archetype: string) => [{
  source: "PLUTO", matchScore: 0.95, nameSimilarity: 0.9,
  bblExact: true, archetype: archetype as never,
  detail: "lot land-use class",
}];
const identityCases: [string, string, string, string][] = [
  ["Central Library", "10 Grand Army Plaza", "library", "generic"],
  ["Saint Patrick’s Cathedral", "625 Fifth Avenue",
    "place_of_worship", "worship"],
  ["General Grant National Memorial", "501 Riverside Drive",
    "museum", "museum_gallery"],
  ["Stonewall Inn", "53 Christopher Street", "bar", "bar"],
  ["Tenement Museum", "103 Orchard Street",
    "museum", "museum_gallery"],
  ["Jewish Museum", "1109 Fifth Avenue", "museum", "museum_gallery"],
  ["Cooper Hewitt, Smithsonian Design Museum",
    "2 East 91st Street", "museum", "museum_gallery"],
  ["Castle Clinton", "Battery Park", "museum", "museum_gallery"],
  ["Fraunces Tavern", "54 Pearl Street", "bar", "bar"],
  ["Alexander Hamilton U.S. Custom House", "1 Bowling Green",
    "museum", "museum_gallery"],
  ["Manhattan Municipal Building", "1 Centre Street",
    "office", "generic"],
  ["New York Transit Museum", "99 Schermerhorn Street",
    "museum", "museum_gallery"],
  ["Museum of the Moving Image", "36-01 35th Avenue",
    "museum", "museum_gallery"],
  ["Louis Armstrong House Museum", "34-56 107th Street",
    "museum", "museum_gallery"],
  ["Wave Hill", "4900 Independence Avenue",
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
  game.includes('id: "bpl-central", name: "Brooklyn Public Library Central Library"') &&
  game.includes('id: "st-patricks", name: "St. Patrick\'s Cathedral"') &&
  game.includes('id: "grants-tomb", name: "Grant\'s Tomb"') &&
  game.includes('anchor.id === "bpl-central"') &&
  game.includes('anchor.id === "st-patricks"') &&
  game.includes('anchor.id === "grants-tomb"') &&
  game.includes('door.kind === "bpl-central"') &&
  game.includes('door.kind === "st-patricks"') &&
  game.includes('door.kind === "grants-tomb"') &&
  game.includes("gilded: true") &&
  game.includes("gothic: true") &&
  game.includes("dome: true") &&
  structures.includes('{ id: "bpl-central"') &&
  structures.includes('{ id: "st-patricks"') &&
  structures.includes('{ id: "grants-tomb"'));
check("wiring: teleport name routing for the new doors",
  game.includes('? "bpl-central"') &&
  game.includes('? "st-patricks"') &&
  game.includes('? "grants-tomb"'));
check("wiring: generic portal and storefront suppressed at fronts",
  game.includes('door.id === "bpl-central"') &&
  game.includes("brooklyn public library|central library"));
check("wiring: verified slices stay as they were",
  game.includes('anchor.id === "barclays" || anchor.id === "arthur-ashe"') &&
  game.includes("friendlyCardActions()") &&
  game.includes("Say hi to ${target.label}") &&
  !game.includes("SHAKE") && !game.includes("HUG"));

console.log(`accuracy-tier1-batch5: ${checks} checks passed`);
