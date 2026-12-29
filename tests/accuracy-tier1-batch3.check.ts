// Tier 1 remainder batch checks (2026-12-28): third sheet
// batch 40 -> 56 toward ~100, entrance recipes for NYPL
// Schwarzman / Brooklyn Museum / Federal Hall to the
// AMNH/Met standard, curated identity outranking lot
// evidence, and the verified SAY HI slice left as it was.
// Pure logic first, then shipped wiring.
//
// Run: bun tests/accuracy-tier1-batch3.check.ts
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

// --- Third sheet batch ---------------------------------------------
const sheetFiles = readdirSync("docs/landmarks")
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.replace(/\.md$/, ""));
check("tier1: 100 reference sheets on disk (final batch added 12)", sheetFiles.length === 100);
check("tier1: every mapped slug has a sheet file",
  Object.values(TIER1_LANDMARKS).every((slug) =>
    sheetFiles.includes(slug)));
const batch: [string, string][] = [
  ["Radio City Music Hall", "radio-city-music-hall"],
  ["Museum of Modern Art", "museum-of-modern-art"],
  ["The Museum of Modern Art", "museum-of-modern-art"],
  ["Whitney Museum of American Art", "whitney-museum-of-american-art"],
  ["United Nations Headquarters", "united-nations-headquarters"],
  ["New York City Hall", "new-york-city-hall"],
  ["Federal Hall", "federal-hall"],
  ["Federal Hall National Memorial", "federal-hall"],
  ["Bryant Park", "bryant-park"],
  ["Barclays Center", "barclays-center"],
  ["Brooklyn Botanic Garden", "brooklyn-botanic-garden"],
  ["Bronx Zoo", "bronx-zoo"],
  ["New York Botanical Garden", "new-york-botanical-garden"],
  ["Unisphere", "unisphere"],
  ["Williamsburg Bridge", "williamsburg-bridge"],
  ["Queensboro Bridge", "queensboro-bridge"],
  ["Ellis Island", "ellis-island"],
  ["Columbia University", "columbia-university"],
];
check("tier1: stored names resolve to third-batch sheets",
  batch.every(([name, slug]) =>
    TIER1_LANDMARKS[normalizeLandmarkName(name)] === slug));
check("tier1: third-batch sheets carry source, photos, attribution",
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

// --- Entrance recipes: NYPL, Brooklyn Museum, Federal Hall ---------
for (const id of ["nypl", "brooklyn-museum", "federal-hall"]) {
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
      // Walk at the terrace cheek from either side at street
      // level, settling each step: the body must never cross
      // into the terrace plan. (The front approach is the
      // climb test above — surface continuity lifts the body
      // onto the treads, so it never reaches the pavilion at
      // street level.)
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

// AMNH and Met recipes unchanged in the unified list.
check("recipes: AMNH and Met anchors keep their verified heights",
  stepRecipeFor("amnh")?.teleport.y === 1.5 &&
  stepRecipeFor("amnh")?.exit.y === 1.5 &&
  stepRecipeFor("met")?.teleport.y === 4.1 &&
  stepRecipeFor("met")?.exit.y === 4.1 &&
  STEP_RECIPES.length === 14);

// --- Identity outranks lot evidence --------------------------------
const lotEvidence = (archetype: string) => [{
  source: "PLUTO", matchScore: 0.95, nameSimilarity: 0.9,
  bblExact: true, archetype: archetype as never,
  detail: "lot land-use class",
}];
const identityCases: [string, string, string, string][] = [
  ["Radio City Music Hall", "1260 Sixth Avenue", "theatre", "concert_hall"],
  ["Museum of Modern Art", "11 West 53rd Street", "museum", "museum_gallery"],
  ["Whitney Museum of American Art", "99 Gansevoort Street", "museum", "museum_gallery"],
  ["Federal Hall National Memorial", "26 Wall Street", "museum", "museum_gallery"],
  ["Barclays Center", "620 Atlantic Avenue", "stadium", "arena"],
  ["Brooklyn Museum", "200 Eastern Parkway", "museum", "museum_gallery"],
  ["Stephen A. Schwarzman Building", "476 Fifth Avenue", "library", "generic"],
];
for (const [name, address, kind, archetype] of identityCases) {
  const r = resolveVenue({
    name, address, kind, evidence: lotEvidence("hotel_lobby"),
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
    .filter((o) => o.verifiedOn === "2026-12-28").length >= 13);
check("identity: same name at a wrong address does not inherit",
  resolveVenue({
    name: "Brooklyn Museum", address: "999 Nowhere Street",
    kind: "shop",
  }).stage !== "curated");

// --- Shipped wiring --------------------------------------------------
check("wiring: recipe doors, anchors, renderer, interiors",
  game.includes('id: "nypl", name: "New York Public Library Main Branch"') &&
  game.includes('id: "brooklyn-museum", name: "Brooklyn Museum"') &&
  game.includes('id: "federal-hall", name: "Federal Hall"') &&
  game.includes("drawStepRecipe(recipe") &&
  game.includes('door.kind === "nypl"') &&
  game.includes('door.kind === "brooklyn-museum"') &&
  game.includes('door.kind === "federal-hall"') &&
  structures.includes('{ id: "nypl"') &&
  structures.includes('{ id: "brooklyn-museum"') &&
  structures.includes('{ id: "federal-hall"'));
check("wiring: generic terrace teleport and exit for recipe fronts",
  game.includes("stepRecipeFor(door.id)?.exit.x") &&
  game.includes("recipe.teleport.x") &&
  game.includes("STEP_RECIPES"));
check("wiring: teleport name routing for the new doors",
  game.includes('? "nypl"') &&
  game.includes('? "brooklyn-museum"') &&
  game.includes('? "federal-hall"'));
check("wiring: generic portal and storefront suppressed at fronts",
  game.includes('door.id === "nypl" || door.id === "brooklyn-museum"') &&
  game.includes("stephen a\\.? schwarzman building") &&
  game.includes("brooklyn museum|federal hall"));
check("wiring: SAY HI slice stays card-only with stakes",
  game.includes("friendlyCardActions()") &&
  game.includes("Say hi to ${target.label}") &&
  !game.includes("SHAKE") && !game.includes("HUG"));

console.log(`accuracy-tier1-batch3: ${checks} checks passed`);
