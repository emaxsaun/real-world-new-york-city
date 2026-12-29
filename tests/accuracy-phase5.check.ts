// Phase 5 checks: remaining missing-host doors resolved by
// class, Tier 1 second sheet batch, Met entrance recipe and
// Guggenheim spiral interior (2026-12-27 overnight slice).
// Pure logic first, then shipped wiring.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { auditCity, type AuditReference, type AuditTile }
  from "../server/src/cityAudit";
import {
  CURATED_DOOR_CONTEXTS, curatedDoorContext,
} from "../server/src/doorContexts";
import {
  MET_EXIT_ANCHOR, MET_FRAME, MET_MASSES, MET_STEPS,
  MET_TELEPORT_ANCHOR, STEP_RECIPES, localToWorld, massColliders,
  resolveSpawnY, stepColliders, stepSurfaceY, stepTopAt,
} from "../client/src/entranceSteps";
import {
  spiralCandidates, spiralClamp, spiralFloorY, type SpiralRamp,
} from "../client/src/roomStairs";
import { TIER1_LANDMARKS, normalizeLandmarkName }
  from "../client/src/landmarkTiers";

let checks = 0;
function check(name: string, condition: boolean) {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}
const game = readFileSync("client/src/game.ts", "utf8");
const actions = readFileSync("server/src/actions.ts", "utf8");

// --- Door classes: synthetic audit tiles ---------------------------
const reference: AuditReference = {
  tier1Sheets: {}, sheetFiles: [], landmarkWishes: [],
  walledParks: [], curatedNames: [],
};
const tile = (places: AuditTile["places"],
  areas: AuditTile["areas"] = []): AuditTile => ({
  areaId: "tile:0,0", version: 29, places, buildings: [], areas,
  barriers: [], entrances: [], props: [],
});
const doorFlag = (audit: ReturnType<typeof auditCity>, name: string) =>
  audit.flags.find((f) => f.rule === "door_wrong_building" &&
    f.name === name);

const audit = auditCity([tile([
  // Poetica class: takeaway-only counter, no host footprint.
  { id: 11, name: "Park Counter Coffee", kind: "cafe",
    x: 0, z: 0, traits: ["takeaway:only"] },
  // The Glade class: address-less venue beside mapped green.
  { id: 12, name: "Glade Stage", kind: "theatre",
    x: 0, z: 400, traits: [] },
  // Dunkin class: fast food beside a fuel point, canopy host.
  { id: 13, name: "Donut Stop", kind: "fast_food",
    x: 0, z: 800, traits: [] },
  { id: 14, name: "Test Fuel", kind: "fuel",
    x: 9, z: 800, traits: [] },
  // Gracefully class: curated registry entry at its fence.
  { id: 8524660271, name: "Gracefully", kind: "deli",
    x: -214, z: -1924, traits: [] },
  // No evidence at all: stays high.
  { id: 15, name: "Offset Deli", kind: "deli",
    x: 0, z: 1600, traits: [] },
], [{ kind: "wood", name: null,
  pts: [-100, 380, -14, 380, -14, 430, -100, 430] }])], [], reference);

check("doors: takeaway-only kiosk is medium with class in detail",
  doorFlag(audit, "Park Counter Coffee")?.severity === "medium" &&
  /takeaway-only/.test(doorFlag(audit, "Park Counter Coffee")?.detail ?? ""));
check("doors: outdoor venue beside mapped green is medium",
  doorFlag(audit, "Glade Stage")?.severity === "medium" &&
  /address-less venue beside mapped wood/.test(
    doorFlag(audit, "Glade Stage")?.detail ?? ""));
check("doors: fuel-station tenant is medium, canopy named",
  doorFlag(audit, "Donut Stop")?.severity === "medium" &&
  /fuel-station tenant/.test(doorFlag(audit, "Donut Stop")?.detail ?? ""));
check("doors: curated lot tenant is medium with evidence",
  doorFlag(audit, "Gracefully")?.severity === "medium" &&
  /269205561/.test(doorFlag(audit, "Gracefully")?.detail ?? ""));
check("doors: curated context refuses outside its fence", (() => {
  const far = auditCity([tile([
    { id: 8524660271, name: "Gracefully Far", kind: "deli",
      x: 4000, z: 4000, traits: [] },
  ])], [], reference);
  return doorFlag(far, "Gracefully Far")?.severity === "high";
})());
check("doors: unexplained offset stays high",
  doorFlag(audit, "Offset Deli")?.severity === "high");
check("doors: registry carries evidence, source, date, confidence",
  CURATED_DOOR_CONTEXTS.length === 4 &&
  CURATED_DOOR_CONTEXTS.every((c) => c.evidence.length > 20 &&
    c.source.length > 3 && c.verifiedOn === "2026-12-27" &&
    c.confidence === "high"));
check("doors: registry fence is id plus distance",
  curatedDoorContext(8524660271, -214, -1924) != null &&
  curatedDoorContext(8524660271, 0, 0) == null &&
  curatedDoorContext(999, -214, -1924) == null);

// --- Roof relation recipe fix (IPIC host) --------------------------
check("recipe: roof relation spares a member with its own building tag",
  actions.includes("roofRelationSparesMember") &&
  /building:part.*roof|roof.*building:part/.test(actions));
check("recipe: spare rule wired in both fetch paths",
  (actions.match(/roofRelationSparesMember\(/g) ?? []).length >= 2 &&
  actions.includes("const roofRelationSparesMember ="));
check("recipe: tile version 29 carries the fix",
  actions.includes("const TILE_VERSION = 29"));

// --- Met grand staircase -------------------------------------------
const metAt = (u: number, v: number) => localToWorld(MET_FRAME, u, v);
check("met: terrace top is the real 13.5 ft, stair 47 m wide",
  MET_STEPS[0]?.top === 4.1 &&
  (MET_STEPS[1]?.maxU ?? 0) - (MET_STEPS[1]?.minU ?? 0) === 47);
check("met: climb tread by tread from plaza to terrace", (() => {
  let y = 0;
  for (let v = 17.5; v >= 2; v -= 0.4) {
    const p = metAt(0, v);
    const next = stepSurfaceY(MET_FRAME, [...MET_STEPS], p.x, p.z, y);
    if (next != null) y = next;
  }
  return Math.abs(y - 4.1) < 0.01;
})());
check("met: side approach at street level never lifts to terrace",
  (() => {
    const p = metAt(30, 1);
    return stepSurfaceY(MET_FRAME, [...MET_STEPS], p.x, p.z, 0) == null;
  })());
check("met: teleport and exit anchors stand on the terrace",
  stepTopAt(MET_FRAME, [...MET_STEPS],
    MET_TELEPORT_ANCHOR.x, MET_TELEPORT_ANCHOR.z) === 4.1 &&
  stepTopAt(MET_FRAME, [...MET_STEPS],
    MET_EXIT_ANCHOR.x, MET_EXIT_ANCHOR.z) === 4.1 &&
  MET_TELEPORT_ANCHOR.y === 4.1 && MET_EXIT_ANCHOR.y === 4.1 &&
  resolveSpawnY(0, [4.1]) === 4.1);
check("met: steps and masses collide, terrace back embedded",
  stepColliders(MET_FRAME, [...MET_STEPS]).length > 20 &&
  massColliders(MET_FRAME, [...MET_MASSES]).length > 20 &&
  (MET_STEPS[0]?.minV ?? 0) < 0 &&
  MET_MASSES.some((m) => m.kind === "pavilion" && m.maxV > 0.5));
check("met: step recipes list carries AMNH and Met bounds",
  STEP_RECIPES.some((r) => r.id === "amnh") &&
  STEP_RECIPES.some((r) => r.id === "met"));
check("met wiring: recipe, door, interior, teleport anchor",
  game.includes('anchor.id === "met"') &&
  game.includes('id: "met", name: "Metropolitan Museum of Art"') &&
  game.includes('door.kind === "met"') &&
  // Generic recipe teleport/exit since the Tier 1 remainder
  // batch; the Met anchors themselves are pinned above.
  game.includes("stepRecipeFor(door.id)?.exit.x") &&
  game.includes("recipe.teleport.x") &&
  game.includes("STEP_RECIPES"));

// --- Guggenheim spiral ---------------------------------------------
const spiral: SpiralRamp = {
  innerR: 13, outerR: 24, turns: 5, risePerTurn: 4.4,
  startAngle: Math.PI / 2, baseY: 0.14,
};
check("spiral: candidates one per turn over the annulus",
  spiralCandidates(spiral, 0, 18).length >= 5 &&
  spiralCandidates(spiral, 0, 5).length === 0 &&
  spiralCandidates(spiral, 0, 28).length === 0);
check("spiral: floor under the ramp answers at ground level",
  spiralFloorY(spiral, 0, 18, 0.14, 0.14) < 0.6);
check("spiral: climb five turns continuously, seam included", (() => {
  let y = 0.14;
  const steps = 5 * 360;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + i / 360 * Math.PI * 2;
    const u = Math.cos(a) * 18.5, v = Math.sin(a) * 18.5;
    const next = spiralFloorY(spiral, u, v, 0.14, y);
    if (Math.abs(next - y) > 0.2) return false;
    y = next;
  }
  return Math.abs(y - (0.14 + 5 * 4.4)) < 0.05;
})());
check("spiral: descent returns to the foot", (() => {
  let y = 0.14 + 5 * 4.4;
  const steps = 5 * 360;
  for (let i = steps; i >= 0; i--) {
    const a = Math.PI / 2 + i / 360 * Math.PI * 2;
    const u = Math.cos(a) * 18.5, v = Math.sin(a) * 18.5;
    const next = spiralFloorY(spiral, u, v, 0.14, y);
    if (Math.abs(next - y) > 0.2) return false;
    y = next;
  }
  return Math.abs(y - 0.14) < 0.05;
})());
check("spiral: parapet clamp on ramp, open floor below", (() => {
  const held = spiralClamp(spiral, 0, 5, 9);
  const open = spiralClamp(spiral, 0, 5, 0.14);
  const outer = spiralClamp(spiral, 0, 29, 9);
  return Math.hypot(held.u, held.v) >= 13.38 &&
    open.v === 5 && Math.hypot(outer.u, outer.v) <= 23.62;
})());
check("guggenheim wiring: door, spiral interior, clamp, people",
  game.includes('id: "guggenheim", name: "Solomon R. Guggenheim Museum"') &&
  game.includes('door.kind === "guggenheim"') &&
  game.includes("g.userData.spiral = spiral") &&
  game.includes("spiralClamp(spiral, s.u, s.v, groundY)") &&
  game.includes("spiralFloorY(spiral"));

// --- Tier 1 second batch -------------------------------------------
const sheetFiles = readdirSync("docs/landmarks")
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.replace(/\.md$/, ""));
// 40 after this batch; the third batch (2026-12-28) took it to
// 56 and pins the exact count in accuracy-tier1-batch3.
check("tier1: at least the 40 second-batch sheets on disk",
  sheetFiles.length >= 40);
check("tier1: every mapped slug has a sheet file",
  Object.values(TIER1_LANDMARKS).every((slug) =>
    sheetFiles.includes(slug)));
const batch: [string, string][] = [
  ["Apollo Theater", "apollo-theater"],
  ["Brooklyn Museum", "brooklyn-museum"],
  ["Woolworth Building", "woolworth-building"],
  ["New York Stock Exchange", "new-york-stock-exchange"],
  ["The Dakota", "the-dakota"],
  ["Washington Square Arch", "washington-square-arch"],
  ["Katz's Delicatessen", "katzs-delicatessen"],
  ["Chelsea Market", "chelsea-market"],
  ["Rockefeller Center", "rockefeller-center"],
  ["The Plaza", "the-plaza"],
  ["Jacob K. Javits Convention Center",
    "jacob-k-javits-convention-center"],
  ["Intrepid Museum", "intrepid-museum"],
  ["Intrepid Sea, Air & Space Museum", "intrepid-museum"],
  ["The Cloisters", "the-cloisters"],
  ["Arthur Ashe Stadium", "arthur-ashe-stadium"],
  ["Queens Museum", "queens-museum"],
  ["Vessel", "vessel"],
];
check("tier1: stored names resolve to second-batch sheets",
  batch.every(([name, slug]) =>
    TIER1_LANDMARKS[normalizeLandmarkName(name)] === slug));
check("tier1: second-batch sheets carry photos and attribution",
  [...new Set(batch.map(([, slug]) => slug))].every((slug) => {
    const sheet = readFileSync(`docs/landmarks/${slug}.md`, "utf8");
    return sheet.includes("verifiedOn: 2026-12-27") &&
      sheet.includes("commons.wikimedia.org/wiki/File:") &&
      /CC BY|Public domain|CC0/.test(sheet) &&
      existsSync(`docs/landmarks/${slug}.md`);
  }));

console.log(`accuracy-phase5: ${checks} checks passed`);
