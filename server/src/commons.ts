// Systematic, strict-match Wikimedia Commons facade evidence.
//
// Order of proof: an OSM Commons file, Wikidata P18, an OSM/P373 Commons
// category, then Commons geosearch whose own file title strictly carries
// the mapped name or house number + street. Proximity alone never matches
// anything (the nearest file to a New York building is usually a bus).
// Structured Wikidata material/style/colour and the file's own
// Commons categories ride with the reference; the client dresses the
// building from those traits (the style carries its window, cornice
// and base drawing) and credits the photograph, but the photograph
// is never a texture. Pasting unaligned street scenes across
// footprints put people, cars, signs and neighbours on facades and
// flickered against the trim (2026-12-17, reverted by the player);
// sparse records are likewise never inflated into invented pixel
// facts. Every network section is bounded and fail-soft: a Commons
// outage leaves an ordinary OSM/PLUTO tile.

import { USER_AGENT, type FetchFn } from "./guards";

export interface WikiTags { q?: string; c?: string; i?: string }
export interface CommonsEvidence {
  method: "osm-file" | "wikidata-p18" | "osm-category" | "wikidata-p373" | "geosearch-name" | "geosearch-address";
  file: string; title: string; pageUrl: string;
  artist: string | null; license: string | null;
  width: number; height: number;
  wikidata?: string; category?: string; distance?: number;
  material?: string; style?: string; colour?: string;
}
export interface CommonsBuilding {
  id: number; name: string | null; address: string | null; part?: boolean;
  pts: number[]; wiki?: WikiTags; commons?: CommonsEvidence;
}

const ORIGIN = { lat: 40.758, lon: -73.9855 };
const MPLAT = 111_320;
const MPLON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const UA = USER_AGENT;

async function getJson<T>(url: string, ms = 7000, signal?: AbortSignal,
    fetchFn: FetchFn = fetch): Promise<T | null> {
  if (signal?.aborted) return null;
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchFn(url, { signal: ctl.signal, headers: { accept: "application/json", "user-agent": UA } });
    return r.ok ? await r.json() as T : null;
  } catch { return null; } finally { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
}
const api = (host: string, p: Record<string, string>) =>
  `https://${host}/w/api.php?${new URLSearchParams({ ...p, format: "json", formatversion: "2" })}`;

export const commonsTokens = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
const STOP = new Set(["the","apartments","apartment","building","buildings","residences","residence",
  "condominium","cooperative","housing","homes","home","place","house","tower","towers","lofts","new",
  "york","city","street","avenue","road","drive","west","east","north","south","boulevard","plaza",
  "square","park","view","heights","terrace","gardens","hotel","church","school","museum","library"]);
const ORDINAL: Record<string,string> = { first:"1",second:"2",third:"3",fourth:"4",fifth:"5",sixth:"6",
  seventh:"7",eighth:"8",ninth:"9",tenth:"10",eleventh:"11",twelfth:"12" };
const normTok = (t: string) => t === "saint" ? "st" : ORDINAL[t] ?? t.replace(/^(\d+)(st|nd|rd|th)$/, "$1");

/** Strict title proof: distinctive name tokens, or house number + street. */
export function strictTitleMatch(file: string, name: string | null, address: string | null):
  "geosearch-name" | "geosearch-address" | null {
  const tokens = new Set(commonsTokens(file.replace(/^File:/i, "").replace(/\.[a-z]+$/i, "")).map(normTok));
  const nameToks = name ? commonsTokens(name).filter((t) => !STOP.has(t) && t.length >= 3).map(normTok) : [];
  const hits = nameToks.filter((t) => tokens.has(t)).length;
  if (nameToks.length >= 2 ? hits >= 2 && hits >= nameToks.length - (nameToks.length >= 4 ? 1 : 0)
      : nameToks.length === 1 && hits === 1 && (nameToks[0]?.length ?? 0) >= 6) return "geosearch-name";
  const at = address ? commonsTokens(address).map(normTok) : [];
  // Queens hyphenated addresses (14-27 Astoria Boulevard) must prove both
  // numbers and the street; "14 St 27 Av" is a corner, not this house.
  const hyph = address ? /^\s*(\d+)-(\d+)\s+(.+)$/.exec(address) : null;
  if (hyph) {
    const street = commonsTokens(hyph[3] ?? "").map(normTok)
      .find((t) => !STOP.has(t) && !["st","ave","blvd","pl","dr","rd"].includes(t));
    const seq = commonsTokens(file).map(normTok);
    const adjacent = seq.some((t, i) => t === hyph[1] && seq[i + 1] === hyph[2]);
    return street && adjacent && tokens.has(street)
      ? "geosearch-address" : null;
  }
  const house = at.find((t) => /^\d+$/.test(t));
  const street = at.find((t) => t !== house && !STOP.has(t) &&
    !["st","ave","blvd","pl","dr","rd","ln","ct","w","e","n","s"].includes(t));
  return house && street && tokens.has(house) && tokens.has(street) ? "geosearch-address" : null;
}

/** Titles/categories that prove the file is not a usable exterior front. */
export function exteriorFile(file: string, categories: string[] = []): boolean {
  if (!/\.(jpe?g|png)$/i.test(file)) return false;
  const text = `${file} ${categories.join(" ")}`.toLowerCase();
  return !/(interior|lobby|plaque|detail|close[- ]?up|signage|\blogo\b|\bmap\b|floor ?plan|diagram|aerial|view from|from the (top|roof|observatory)|skyline|panorama|postcard|engraving|lithograph|blueprint|elevation drawing|night|entrance detail|doorknob|staircase|elevator|exhibit|artifact|painting of|logo\.|coat of arms|graffiti|mural|street art|cornerstone|photomontage|rendering|rooftop|ghost sign)/.test(text);
}

export function parseWikiTags(t: Record<string, string>): WikiTags | undefined {
  const out: WikiTags = {};
  const q = /^Q\d+$/.test(t.wikidata ?? "") ? t.wikidata : undefined;
  if (q) out.q = q;
  const c = t.wikimedia_commons?.trim();
  if (c && /^(File|Category):/i.test(c)) out.c = c.slice(0, 240);
  const image = t.image?.trim() ?? "";
  // Only a Commons file/page/upload is Commons evidence; other image URLs
  // are ignored rather than guessed at or scraped.
  const m = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/i.exec(image) ??
    /upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i.exec(image) ??
    /^(File:.+)$/i.exec(image);
  if (m?.[1]) {
    let f = m[1];
    try { f = decodeURIComponent(f); } catch { /* keep raw */ }
    out.i = (/^File:/i.test(f) ? f : `File:${f}`).replace(/_/g, " ").slice(0, 240);
  }
  return out.q || out.c || out.i ? out : undefined;
}

const ptsOf = (b: CommonsBuilding): [number, number][] => {
  const p: [number, number][] = [];
  for (let i = 0; i + 1 < b.pts.length; i += 2) p.push([b.pts[i] ?? 0, b.pts[i + 1] ?? 0]);
  return p;
};
const centroid = (b: CommonsBuilding) => {
  const p = ptsOf(b);
  return { x: p.reduce((n, q) => n + q[0], 0) / Math.max(1, p.length),
           z: p.reduce((n, q) => n + q[1], 0) / Math.max(1, p.length) };
};
function inside(x: number, z: number, pts: [number, number][]) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i] ?? [0,0], c = pts[j] ?? [0,0];
    if ((a[1] > z) !== (c[1] > z) && x < ((c[0]-a[0])*(z-a[1]))/((c[1]-a[1])||1e-9)+a[0]) hit = !hit;
  }
  return hit;
}
export function footprintDistance(b: CommonsBuilding, x: number, z: number): number {
  const pts = ptsOf(b);
  if (pts.length < 3 || inside(x, z, pts)) return pts.length < 3 ? Infinity : 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i] ?? [0,0], c = pts[(i+1)%pts.length] ?? a;
    const dx = c[0]-a[0], dz = c[1]-a[1];
    const t = Math.max(0, Math.min(1, ((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
    best = Math.min(best, Math.hypot(x-(a[0]+dx*t), z-(a[1]+dz*t)));
  }
  return best;
}
const toLatLon = (x: number, z: number) => ({ lat: ORIGIN.lat - z / MPLAT, lon: ORIGIN.lon + x / MPLON });
const toXZ = (lat: number, lon: number) => ({ x: (lon - ORIGIN.lon) * MPLON, z: -(lat - ORIGIN.lat) * MPLAT });

type Claim = { mainsnak?: { datavalue?: { value?: unknown } } };
type Entity = { claims?: Record<string, Claim[]>; labels?: { en?: { value: string } } };
const claimStrings = (e: Entity, p: string) => (e.claims?.[p] ?? [])
  .map((c) => c.mainsnak?.datavalue?.value).filter((v): v is string => typeof v === "string");
const claimIds = (e: Entity, p: string) => (e.claims?.[p] ?? [])
  .map((c) => (c.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
  .filter((v): v is string => !!v);

async function wikidata(ids: string[], props: string, signal?: AbortSignal, fetchFn: FetchFn = fetch): Promise<Record<string, Entity>> {
  const out: Record<string, Entity> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const r = await getJson<{ entities?: Record<string, Entity> }>(api("www.wikidata.org", {
      action: "wbgetentities", ids: ids.slice(i, i + 50).join("|"), props, languages: "en",
    }), 9000, signal, fetchFn);
    signal?.throwIfAborted();
    Object.assign(out, r?.entities ?? {});
  }
  return out;
}

interface Candidate { file: string; method: CommonsEvidence["method"]; category?: string; distance?: number }
interface Traits { material?: string; style?: string; colour?: string }
const COLOURS: Record<string,string> = { red:"#7c4034", brown:"#6b4a38", white:"#ddd8cc",
  gray:"#8b8d90", grey:"#8b8d90", black:"#101216", beige:"#c9b797", tan:"#b99b78", green:"#2e6b62",
  bronze:"#5a4230", silver:"#aab6c2", teal:"#2e7a82", blue:"#5b84ad" };
const COLOUR_WORDS: Record<string,string> = { black:"#101216", bronze:"#5a4230",
  silver:"#aab6c2", teal:"#2e7a82" };

/** Traits the file's own Commons categories state, and only those:
 * "Brick buildings in…", "Art Deco architecture…", "Brownstone row
 * houses…". A category about a street, a year or a photographer says
 * nothing about this facade, and no pixel of an unaligned street
 * scene is guessed at — sky, shadow, trees and the neighbour are
 * most of such a frame. Wikidata's structured claims outrank these. */
export function commonsCategoryTraits(categories: string[]): Traits {
  const cats = categories.map((c) => c.replace(/^Category:/i, "").toLowerCase());
  const buildingish = cats.filter((c) =>
    /(building|architecture|houses?|skyscraper|facade|façade|church|hotel|apartment|brownstone|tenement|loft)/.test(c));
  const has = (re: RegExp) => buildingish.some((c) => re.test(c));
  const out: Traits = {};
  const style = ([
    [/art deco/, "art deco"], [/beaux[- ]arts/, "beaux-arts"],
    [/gothic revival/, "gothic revival"], [/renaissance revival/, "renaissance revival"],
    [/romanesque/, "romanesque revival"], [/colonial revival/, "colonial revival"],
    [/greek revival/, "greek revival"], [/italianate/, "italianate"],
    [/queen anne/, "queen anne"], [/federal (style|architecture)/, "federal"],
    [/brutalist/, "brutalist"], [/international style/, "international style"],
    [/modernist/, "modernist"], [/neoclassical|classical revival/, "neoclassical"],
  ] as [RegExp, string][]).find(([re]) => has(re))?.[1];
  if (style) out.style = style;
  const material = ([
    [/brownstone/, "brownstone"], [/cast[- ]iron/, "cast iron"],
    [/terra ?cotta/, "terracotta"], [/limestone/, "limestone"],
    [/marble/, "marble"], [/granite/, "granite"], [/sandstone/, "sandstone"],
    [/red brick/, "brick"], [/brick/, "brick"], [/concrete/, "concrete"],
    [/glass/, "glass"], [/stone/, "stone"], [/wooden|wood[- ]frame/, "wood"],
  ] as [RegExp, string][]).find(([re]) => has(re))?.[1];
  if (material) out.material = material;
  // A category that names the glass colour ("black glass
  // buildings") is facade evidence of the same weight as a
  // mapped colour tag; it decides the curtain skin citywide.
  for (const [word, hex] of Object.entries(COLOUR_WORDS))
    if (has(new RegExp(`${word} (glass|facade|façade|curtain)`))) out.colour = hex;
  if (has(/red brick/)) out.colour = COLOURS.red;
  else if (has(/brownstone/)) out.colour = COLOURS.brown;
  else if (has(/white brick/)) out.colour = COLOURS.white;
  else if (has(/black brick/)) out.colour = COLOURS.black;
  return out;
}

export interface CommonsStats { checked: number; matched: number; traits: number;
  byMethod: Record<string, number>; unmatched: number }

/** Resolve one tile in place. Bounded: batched Wikidata/imageinfo, at most
 * 16 category listings and four geosearch quadrants, all fail-soft. */
export async function enrichWithCommons(buildings: CommonsBuilding[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  signal?: AbortSignal, fetchFn: FetchFn = fetch): Promise<CommonsStats> {
  const outlines = buildings.filter((b) => !b.part);
  const candidates = new Map<CommonsBuilding, Candidate>();
  const traits = new Map<CommonsBuilding, Traits>();
  const categories = new Map<CommonsBuilding, { name: string; method: "osm-category" | "wikidata-p373" }>();

  for (const b of outlines) {
    const direct = b.wiki?.c && /^File:/i.test(b.wiki.c) ? b.wiki.c : b.wiki?.i;
    if (direct && exteriorFile(direct)) candidates.set(b, { file: direct, method: "osm-file" });
    else if (b.wiki?.c && /^Category:/i.test(b.wiki.c))
      categories.set(b, { name: b.wiki.c.replace(/^Category:/i, ""), method: "osm-category" });
  }

  const qids = [...new Set(outlines.map((b) => b.wiki?.q).filter((q): q is string => !!q))];
  const entities = qids.length ? await wikidata(qids, "claims", signal, fetchFn) : {};
  const labelIds = new Set<string>();
  for (const e of Object.values(entities))
    for (const p of ["P186","P149","P462"]) claimIds(e, p).forEach((id) => labelIds.add(id));
  const labels = labelIds.size ? await wikidata([...labelIds], "labels", signal, fetchFn) : {};
  const label = (e: Entity, p: string) => {
    const id = claimIds(e, p)[0];
    return id ? labels[id]?.labels?.en?.value?.toLowerCase().slice(0, 60) : undefined;
  };
  for (const b of outlines) {
    const e = b.wiki?.q ? entities[b.wiki.q] : undefined;
    if (!e) continue;
    // A QID whose own coordinate is implausibly far from the footprint is
    // a mapping error, not evidence for this building.
    const coord = (e.claims?.P625?.[0]?.mainsnak?.datavalue?.value) as
      { latitude?: number; longitude?: number } | undefined;
    if (coord?.latitude != null && coord.longitude != null) {
      const p = toXZ(coord.latitude, coord.longitude);
      if (footprintDistance(b, p.x, p.z) > 350) continue;
    }
    const colourLabel = label(e, "P462");
    traits.set(b, { material: label(e, "P186"), style: label(e, "P149"),
      colour: colourLabel ? COLOURS[colourLabel] : undefined });
    if (!candidates.has(b)) {
      const p18 = claimStrings(e, "P18").map((f) => `File:${f}`).find((f) => exteriorFile(f));
      if (p18) candidates.set(b, { file: p18, method: "wikidata-p18" });
      else if (!categories.has(b)) {
        const p373 = claimStrings(e, "P373")[0];
        if (p373) categories.set(b, { name: p373, method: "wikidata-p373" });
      }
    }
  }

  // Categories only for buildings no direct file/P18 resolved.
  const catList = [...categories].filter(([b]) => !candidates.has(b)).slice(0, 16);
  await Promise.all(catList.map(async ([b, cat]) => {
    const r = await getJson<{ query?: { categorymembers?: { title: string }[] } }>(
      api("commons.wikimedia.org", { action: "query", list: "categorymembers",
        cmtitle: `Category:${cat.name}`, cmtype: "file", cmlimit: "60" }), 7000, signal, fetchFn);
    const files = (r?.query?.categorymembers ?? []).map((m) => m.title).filter((f) => exteriorFile(f));
    // Prefer a file whose title also proves the building; category
    // membership itself is the proof when titles are camera filenames.
    const file = files.find((f) => strictTitleMatch(f, b.name, b.address)) ?? files[0];
    if (file) candidates.set(b, { file, method: cat.method, category: cat.name });
  }));

  // Geosearch quadrants (dense Manhattan caps a single query), strict
  // title + footprint distance, ambiguous files assigned to nobody unless
  // one building is clearly nearest.
  const unresolved = outlines.filter((b) => !candidates.has(b) && (b.name || b.address));
  if (unresolved.length) {
    const centers = [0.25, 0.75].flatMap((fx) => [0.25, 0.75].map((fz) => ({
      x: bounds.minX + (bounds.maxX - bounds.minX) * fx,
      z: bounds.minZ + (bounds.maxZ - bounds.minZ) * fz })));
    const found = new Map<string, { title: string; lat: number; lon: number }>();
    await Promise.all(centers.map(async (c) => {
      const ll = toLatLon(c.x, c.z);
      const r = await getJson<{ query?: { geosearch?: { title: string; lat: number; lon: number }[] } }>(
        api("commons.wikimedia.org", { action: "query", list: "geosearch",
          gscoord: `${ll.lat}|${ll.lon}`, gsradius: "340", gslimit: "250", gsnamespace: "6" }), 9000, signal, fetchFn);
      for (const f of r?.query?.geosearch ?? []) if (exteriorFile(f.title)) found.set(f.title, f);
    }));
    type Hit = { b: CommonsBuilding; file: string; method: "geosearch-name" | "geosearch-address"; d: number };
    const byFile = new Map<string, Hit[]>();
    for (const f of found.values()) {
      const p = toXZ(f.lat, f.lon);
      for (const b of unresolved) {
        const c = centroid(b);
        if (Math.hypot(c.x - p.x, c.z - p.z) > 420) continue;
        const method = strictTitleMatch(f.title, b.name, b.address);
        if (!method) continue;
        const d = footprintDistance(b, p.x, p.z);
        if (d <= 115) byFile.set(f.title, [...(byFile.get(f.title) ?? []), { b, file: f.title, method, d }]);
      }
    }
    const hits: Hit[] = [];
    for (const list of byFile.values()) {
      list.sort((a, c) => a.d - c.d);
      const [first, second] = list;
      if (first && (!second || second.d - first.d >= 25)) hits.push(first);
    }
    hits.sort((a, c) => a.d - c.d);
    for (const h of hits) if (!candidates.has(h.b))
      candidates.set(h.b, { file: h.file, method: h.method, distance: Math.round(h.d) });
  }

  // One batched imageinfo pass: real dimensions, licence, artist, page.
  const files = [...new Set([...candidates.values()].map((c) => c.file))];
  type Info = { width: number; height: number; mime?: string; descriptionurl?: string;
    extmetadata?: Record<string, { value?: string }> };
  const infos = new Map<string, { info: Info; cats: string[] }>();
  for (let i = 0; i < files.length; i += 40) {
    const r = await getJson<{ query?: { pages?: { title: string; imageinfo?: Info[];
      categories?: { title: string }[] }[] } }>(api("commons.wikimedia.org", {
      action: "query", titles: files.slice(i, i + 40).join("|"), prop: "imageinfo|categories",
      iiprop: "url|size|mime|extmetadata", cllimit: "50" }), 9000, signal, fetchFn);
    signal?.throwIfAborted();
    for (const page of r?.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (info) infos.set(page.title.replace(/_/g, " "),
        { info, cats: (page.categories ?? []).map((c) => c.title) });
    }
  }
  const clean = (v?: string) => v?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 90) || null;
  for (const [b, c] of candidates) {
    const got = infos.get(c.file.replace(/_/g, " "));
    if (!got || !got.info.descriptionurl) continue;
    const { info, cats } = got;
    if (!["image/jpeg", "image/png"].includes(info.mime ?? "") || !exteriorFile(c.file, cats)) continue;
    const wiki = traits.get(b) ?? {};
    b.commons = {
      method: c.method, file: c.file,
      title: c.file.replace(/^File:/i, "").replace(/\.[a-z]+$/i, "").slice(0, 120),
      pageUrl: got.info.descriptionurl,
      artist: clean(info.extmetadata?.Artist?.value),
      license: clean(info.extmetadata?.LicenseShortName?.value),
      width: info.width, height: info.height,
      wikidata: b.wiki?.q, category: c.category, distance: c.distance,
      // Category traits first, Wikidata's structured claims over them.
      ...commonsCategoryTraits(cats),
      ...(wiki.material ? { material: wiki.material } : {}),
      ...(wiki.style ? { style: wiki.style } : {}),
      ...(wiki.colour ? { colour: wiki.colour } : {}),
    };
  }
  // Parts inherit their outline's evidence, so a tower and its base
  // wear one identity.
  for (const b of buildings.filter((q) => q.part && !q.commons)) {
    const c = centroid(b);
    const host = outlines.find((o) => o.commons &&
      ((b.wiki?.q && o.wiki?.q === b.wiki.q) || footprintDistance(o, c.x, c.z) === 0));
    if (host?.commons) b.commons = { ...host.commons };
  }
  const matched = outlines.filter((b) => b.commons);
  const byMethod: Record<string, number> = {};
  for (const b of matched) byMethod[b.commons?.method ?? "?"] = (byMethod[b.commons?.method ?? "?"] ?? 0) + 1;
  return { checked: outlines.length, matched: matched.length,
    traits: matched.filter((b) => b.commons?.material || b.commons?.style || b.commons?.colour).length,
    byMethod, unmatched: outlines.length - matched.length };
}
