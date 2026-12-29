// Tiered building accuracy (Phase 3). Tier 1 icons are the
// hand-checked landmarks with reference sheets in docs/landmarks/.
// Tier 2 notable buildings carry designation/evidence (LPC by BBL,
// PLUTO historic, FISP facade filing, Commons/Wikidata traits) and
// get style/material/era chosen from that evidence instead of
// neighbourhood context. Tier 3 is the existing facade pipeline.
// Pure and tested; reasons[] explains every call, and no signature
// feature is claimed without evidence behind it.

export type LandmarkTier = 1 | 2 | 3;

export interface TierEvidence {
  name?: string | null;
  /** LPC individual landmark designation on the lot. */
  lpc?: { name: string; type?: string | null; designated?: number | null } | null;
  /** PLUTO historic district / landmark lot flag. */
  hist?: boolean;
  /** Commons/Wikidata structured traits, when a match answered. */
  commonsStyle?: string | null;
  commonsMaterial?: string | null;
  commonsColour?: string | null;
  /** FISP exterior-wall material evidence, when a filing answered. */
  fispMaterial?: string | null;
  architecture?: string | null;
  material?: string | null;
  colour?: string | null;
  year?: number | null;
  cls?: string | null;
  height?: number | null;
}

export interface TierCall {
  tier: LandmarkTier;
  /** Era label from the year evidence, or null when unknown. */
  era: string | null;
  /** Material family the evidence supports, or null. */
  materialFamily: "stone" | "brick" | "glass" | "metal" | "concrete" | null;
  /** Style family the evidence supports, or null. */
  styleFamily: string | null;
  /** Signature treatments evidence supports (never invented). */
  signature: string[];
  reasons: string[];
}

/** Tier 1 starter set: reference sheets in docs/landmarks/, plus
 * the hand-modelled anchors already in the game. Normalized names. */
export const TIER1_LANDMARKS: Record<string, string> = {
  "american museum of natural history": "american-museum-of-natural-history",
  "solomon r guggenheim museum": "solomon-r-guggenheim-museum",
  "guggenheim museum": "solomon-r-guggenheim-museum",
  "metropolitan museum of art": "metropolitan-museum-of-art",
  "the met": "metropolitan-museum-of-art",
  "empire state building": "empire-state-building",
  "chrysler building": "chrysler-building",
  "grand central terminal": "grand-central-terminal",
  "grand central station": "grand-central-terminal",
  "flatiron building": "flatiron-building",
  "brooklyn bridge": "brooklyn-bridge",
  "george washington bridge": "george-washington-bridge",
  "lincoln center for the performing arts": "lincoln-center",
  "lincoln center": "lincoln-center",
  "carnegie hall": "carnegie-hall",
  "madison square garden": "madison-square-garden",
  "yankee stadium": "yankee-stadium",
  "citi field": "citi-field",
  "st patrick s cathedral": "st-patricks-cathedral",
  "saint patrick s cathedral": "st-patricks-cathedral",
  "cathedral of st john the divine": "cathedral-of-st-john-the-divine",
  "trinity church": "trinity-church",
  "new york public library main branch": "new-york-public-library-main-branch",
  "stephen a schwarzman building": "new-york-public-library-main-branch",
  "brooklyn public library": "brooklyn-public-library-central",
  "moynihan train hall": "moynihan-train-hall",
  "one world trade center": "one-world-trade-center",
  "statue of liberty": "statue-of-liberty",
  "central park": "central-park",
  "prospect park": "prospect-park",
  // Second batch, 2026-12-27 (40 sheets toward ~100). Keys are
  // the stored place names the audit matches, plus wish aliases.
  "apollo theater": "apollo-theater",
  "brooklyn museum": "brooklyn-museum",
  "woolworth building": "woolworth-building",
  "new york stock exchange": "new-york-stock-exchange",
  "the dakota": "the-dakota",
  "dakota": "the-dakota",
  "washington square arch": "washington-square-arch",
  "katz s delicatessen": "katzs-delicatessen",
  "chelsea market": "chelsea-market",
  "rockefeller center": "rockefeller-center",
  "the plaza": "the-plaza",
  "plaza hotel": "the-plaza",
  "jacob k javits convention center": "jacob-k-javits-convention-center",
  "javits center": "jacob-k-javits-convention-center",
  "intrepid museum": "intrepid-museum",
  "intrepid sea air space museum": "intrepid-museum",
  "the cloisters": "the-cloisters",
  "the met cloisters": "the-cloisters",
  "arthur ashe stadium": "arthur-ashe-stadium",
  "queens museum": "queens-museum",
  "vessel": "vessel",
  // Third batch, 2026-12-28 (56 sheets toward ~100). Keys are
  // the stored place names the audit matches, plus wish aliases.
  "radio city music hall": "radio-city-music-hall",
  "museum of modern art": "museum-of-modern-art",
  "the museum of modern art": "museum-of-modern-art",
  "moma": "museum-of-modern-art",
  "whitney museum of american art": "whitney-museum-of-american-art",
  "whitney museum": "whitney-museum-of-american-art",
  "united nations headquarters": "united-nations-headquarters",
  "united nations": "united-nations-headquarters",
  "new york city hall": "new-york-city-hall",
  "city hall": "new-york-city-hall",
  "federal hall": "federal-hall",
  "federal hall national memorial": "federal-hall",
  "bryant park": "bryant-park",
  "barclays center": "barclays-center",
  "brooklyn botanic garden": "brooklyn-botanic-garden",
  "bronx zoo": "bronx-zoo",
  "new york botanical garden": "new-york-botanical-garden",
  "unisphere": "unisphere",
  "williamsburg bridge": "williamsburg-bridge",
  "queensboro bridge": "queensboro-bridge",
  "ed koch queensboro bridge": "queensboro-bridge",
  "ellis island": "ellis-island",
  "columbia university": "columbia-university",
  "low memorial library": "columbia-university",
  // Fourth batch, 2026-12-28 (72 sheets toward ~100).
  "national september 11 memorial museum":
    "national-september-11-memorial-museum",
  "national september 11 memorial and museum":
    "national-september-11-memorial-museum",
  "9 11 memorial museum": "national-september-11-memorial-museum",
  "times square": "times-square",
  "high line": "high-line",
  "the high line": "high-line",
  "little island": "little-island",
  "little island at pier 55": "little-island",
  "frick collection": "frick-collection",
  "the frick collection": "frick-collection",
  "morgan library museum": "morgan-library-museum",
  "the morgan library museum": "morgan-library-museum",
  "museum of the city of new york": "museum-of-the-city-of-new-york",
  "grant s tomb": "grants-tomb",
  "general grant national memorial": "grants-tomb",
  "brooklyn academy of music": "brooklyn-academy-of-music",
  "grand army plaza": "grand-army-plaza-brooklyn",
  "green wood cemetery": "green-wood-cemetery",
  "greenwood cemetery": "green-wood-cemetery",
  "coney island cyclone": "coney-island-cyclone",
  "cyclone": "coney-island-cyclone",
  "wonder wheel": "denos-wonder-wheel",
  "deno s wonder wheel": "denos-wonder-wheel",
  "moma ps1": "moma-ps1",
  "new york hall of science": "new-york-hall-of-science",
  "snug harbor": "snug-harbor-cultural-center",
  "sailors snug harbor": "snug-harbor-cultural-center",
  "snug harbor cultural center": "snug-harbor-cultural-center",
  // Fifth batch, 2026-12-28 (88 sheets toward ~100).
  "stonewall inn": "stonewall-inn",
  "stonewall": "stonewall-inn",
  "tenement museum": "tenement-museum",
  "lower east side tenement museum": "tenement-museum",
  "jewish museum": "jewish-museum",
  "the jewish museum": "jewish-museum",
  "cooper hewitt smithsonian design museum":
    "cooper-hewitt-smithsonian-design-museum",
  "cooper hewitt": "cooper-hewitt-smithsonian-design-museum",
  "castle clinton": "castle-clinton",
  "castle clinton national monument": "castle-clinton",
  "fraunces tavern": "fraunces-tavern",
  "alexander hamilton u s custom house":
    "alexander-hamilton-us-custom-house",
  "alexander hamilton us custom house":
    "alexander-hamilton-us-custom-house",
  "national museum of the american indian":
    "alexander-hamilton-us-custom-house",
  "manhattan municipal building": "manhattan-municipal-building",
  "municipal building": "manhattan-municipal-building",
  "verrazzano narrows bridge": "verrazzano-narrows-bridge",
  "brooklyn heights promenade": "brooklyn-heights-promenade",
  "roosevelt island tramway": "roosevelt-island-tramway",
  "new york transit museum": "new-york-transit-museum",
  "museum of the moving image": "museum-of-the-moving-image",
  "louis armstrong house museum": "louis-armstrong-house-museum",
  "louis armstrong house": "louis-armstrong-house-museum",
  "wave hill": "wave-hill",
  "staten island ferry": "staten-island-ferry",
  // Recipe front whose sheet landed in an earlier batch:
  // the stored place name for Brooklyn's Central Library.
  "central library": "brooklyn-public-library-central",
  // Final batch, 2026-12-28 (100 sheets, Tier 1 complete).
  "penn station": "penn-station",
  "pennsylvania station": "penn-station",
  "new york penn station": "penn-station",
  "riverside church": "riverside-church",
  "governors island": "governors-island",
  "south street seaport": "south-street-seaport",
  "south street seaport museum": "south-street-seaport",
  "manhattan bridge": "manhattan-bridge",
  "hell gate bridge": "hell-gate-bridge",
  "brooklyn bridge park": "brooklyn-bridge-park",
  "kings theatre": "kings-theatre",
  "loew s kings theatre": "kings-theatre",
  "van cortlandt house museum": "van-cortlandt-house-museum",
  "van cortlandt house": "van-cortlandt-house-museum",
  "woodlawn cemetery": "woodlawn-cemetery",
  "noguchi museum": "noguchi-museum",
  "the noguchi museum": "noguchi-museum",
  "historic richmond town": "historic-richmond-town",
  // Recipe fronts whose sheets landed in earlier batches:
  // the stored place names for the final entrance recipes.
  "cathedral of saint john the divine":
    "cathedral-of-st-john-the-divine",
};

export function normalizeLandmarkName(name: string | null | undefined): string {
  return (name ?? "").toLowerCase()
    .replace(/['’]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim().replace(/\s+/g, " ");
}

export function tier1SheetFor(name: string | null | undefined): string | null {
  return TIER1_LANDMARKS[normalizeLandmarkName(name)] ?? null;
}

function eraFor(year: number | null | undefined): string | null {
  if (!year || year < 1600 || year > 2100) return null;
  if (year < 1840) return "federal";
  if (year < 1880) return "mid-19th century";
  if (year < 1900) return "late-19th century";
  if (year < 1930) return "early-20th century";
  if (year < 1946) return "art deco era";
  if (year < 1970) return "mid-century";
  if (year < 2000) return "late-20th century";
  return "contemporary";
}

function materialFamilyOf(text: string | null | undefined): TierCall["materialFamily"] {
  const t = (text ?? "").toLowerCase();
  if (!t) return null;
  if (/glass|curtain/.test(t)) return "glass";
  if (/limestone|marble|granite|sandstone|brownstone|stone|terra ?cotta|cast iron/.test(t)) return "stone";
  if (/brick/.test(t)) return "brick";
  if (/concrete/.test(t)) return "concrete";
  if (/steel|alumin|metal|copper/.test(t)) return "metal";
  return null;
}

export function classifyLandmarkTier(ev: TierEvidence): TierCall {
  const reasons: string[] = [];
  const signature: string[] = [];
  const era = eraFor(ev.year);
  const materialFamily =
    materialFamilyOf(ev.fispMaterial) ??
    materialFamilyOf(ev.commonsMaterial) ??
    materialFamilyOf(ev.material);
  const styleFamily = (ev.commonsStyle ?? ev.architecture ?? null)
    ?.toLowerCase().trim() || null;

  const sheet = tier1SheetFor(ev.name);
  if (sheet) {
    reasons.push(`Tier 1 icon: reference sheet docs/landmarks/${sheet}.md`);
    return { tier: 1, era, materialFamily, styleFamily, signature, reasons };
  }

  let tier2 = false;
  if (ev.lpc?.name) {
    tier2 = true;
    reasons.push(
      `LPC designated landmark on this lot: ${ev.lpc.name}` +
      (ev.lpc.designated ? ` (designated ${ev.lpc.designated})` : ""));
    signature.push("landmark plaque");
  }
  if (ev.hist) {
    tier2 = true;
    reasons.push("PLUTO records a historic district / landmark lot");
  }
  if (ev.commonsStyle || ev.commonsMaterial) {
    tier2 = true;
    reasons.push("Commons/Wikidata structured style/material evidence");
  }
  if (ev.fispMaterial) {
    tier2 = true;
    reasons.push(`FISP facade filing records ${ev.fispMaterial}`);
  }
  if (!tier2) {
    reasons.push("no designation or structured evidence: Tier 3 pipeline");
    return { tier: 3, era, materialFamily, styleFamily, signature, reasons };
  }

  // Signature treatments only where the evidence carries them:
  // pre-war masonry gets its cornice; deco gets setback massing
  // language; a designated modern glass tower keeps its glass.
  if (materialFamily === "stone" || materialFamily === "brick" ||
      (!materialFamily && ev.year != null && ev.year < 1946)) {
    signature.push("cornice", "punched windows");
  }
  if (styleFamily && /deco/.test(styleFamily)) signature.push("setbacks");
  if (styleFamily && /gothic/.test(styleFamily)) signature.push("pointed arches");
  if (era) reasons.push(`era from year built: ${era} (${ev.year})`);
  if (materialFamily) reasons.push(`material family: ${materialFamily}`);
  return { tier: 2, era, materialFamily, styleFamily, signature, reasons };
}

/** A designated/historic building must not be dressed as a modern
 * glass/panel slab by era-or-neighbourhood context alone. When
 * real evidence (FISP, Commons, mapped material/colour) says
 * glass, glass stands — Lever House is designated and glass. */
export function tier2BlocksModernSlab(ev: TierEvidence): boolean {
  const call = classifyLandmarkTier(ev);
  if (call.tier !== 2) return false;
  if (ev.fispMaterial || ev.commonsMaterial || ev.commonsStyle) return false;
  if (materialFamilyOf(ev.material) === "glass") return false;
  if (ev.colour && /glass|black|blue|silver|mirror/i.test(ev.colour) &&
      ev.year != null && ev.year >= 1946) return false;
  // Designation alone on a post-1970 building is not masonry proof.
  if (ev.year != null && ev.year >= 1970 && !ev.hist) return false;
  return true;
}
