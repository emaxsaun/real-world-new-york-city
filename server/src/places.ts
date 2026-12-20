// Curated known places: the one-tap quick jumps, and the safety net under
// the typed address lookup.
//
// These used to be geocoded live like any typed address, until the player
// found the Vessel chip erroring at 2 a.m.: Nominatim simply has no hit
// for "Vessel, Hudson Yards, New York, NY", and an audit of all sixteen
// chips on 2026-12-15 found the Unisphere and Main Street & Roosevelt
// Avenue in Flushing dead the same way. A shortcut the game itself offers
// must never depend on a search engine's mood, so each one now carries
// coordinates read from OpenStreetMap itself (the mapped way, relation or
// node named in the comment, projected into the world's meter space —
// x east, z south, origin at Times Square), and every landing was checked
// against the live mapped streets around it: the teleport's arrival pass
// puts the player on clear sidewalk, plaza, trail or bridge promenade
// within sight of the point. Map data (c) OpenStreetMap contributors
// (ODbL).
//
// Pure data and string matching, no runtime imports: the client bundles
// the chips from here and the server answers lookups from the same list,
// so the two can never disagree about where the Vessel is.

export interface KnownPlace {
  /** Chip label, and the name the arrival toast uses. */
  name: string;
  /** Where it is, for the lookup results list. */
  detail: string;
  x: number;
  z: number;
  /** Typed forms that mean this place outright ("the vessel", "cyclone").
   * Matched whole-word inside the query, longest first. */
  aliases: string[];
}

export const KNOWN_PLACES: KnownPlace[] = [
  {
    // relation 16231018, the mapped Vessel artwork; Hudson Boulevard and
    // the plaza paths are steps away.
    name: "Vessel, Hudson Yards",
    detail: "Hudson Yards, Manhattan",
    x: -1392, z: 468,
    aliases: ["vessel", "hudson yards"],
  },
  {
    // way 533212910, mid-span; the footway and cycleway promenades run
    // within a few meters, so arrival lands on the walkway, not the deck.
    name: "Williamsburg Bridge",
    detail: "East River, Manhattan to Brooklyn",
    x: 1127, z: 4945,
    aliases: ["williamsburg bridge"],
  },
  {
    // way 375157262, mid-span, on the Brooklyn Bridge Promenade itself.
    name: "Brooklyn Bridge",
    detail: "East River, Manhattan to Brooklyn",
    x: -971, z: 5764,
    aliases: ["brooklyn bridge"],
  },
  {
    // way 24801630; Jerome Avenue and Babe Ruth Plaza ring the stadium.
    name: "Yankee Stadium",
    detail: "East 161st Street, the Bronx",
    x: 4973, z: -7969,
    aliases: ["yankee stadium"],
  },
  {
    // way 604023701, read from OpenStreetMap 2026-12-15; Seaver Way and
    // the Willets Point lots ring the ballpark.
    name: "Citi Field",
    detail: "Flushing, Queens",
    x: 11783, z: 108,
    aliases: ["citi field", "mets stadium"],
  },
  {
    // way 596273458, the mapped Unisphere; Avenue of Africa and the
    // promenade paths circle it.
    name: "Unisphere, Flushing Meadows",
    detail: "Flushing Meadows Corona Park, Queens",
    x: 11841, z: 1293,
    aliases: ["unisphere", "flushing meadows"],
  },
  {
    // node 4254159318, Flushing-Main Street station, on Roosevelt Avenue
    // at Main Street — the corner itself, which no geocoder query found.
    name: "Main Street and Roosevelt Avenue, Flushing",
    detail: "Flushing, Queens",
    x: 13118, z: -181,
    aliases: [
      "main street and roosevelt avenue",
      "roosevelt avenue and main street",
      "flushing main street",
      "main street flushing",
    ],
  },
  {
    // way 405891521; West 10th Street runs beside the coaster.
    name: "Coney Island Cyclone",
    detail: "Surf Avenue, Coney Island, Brooklyn",
    x: 657, z: 20420,
    aliases: ["coney island cyclone", "cyclone", "coney island"],
  },
  {
    // relation 9760157, the park's own center; the Fallkill Trail and
    // Center Drive are the nearest mapped ground, so you arrive in the
    // park, not on Flatbush Avenue.
    name: "Prospect Park",
    detail: "Brooklyn",
    x: 1215, z: 10712,
    aliases: ["prospect park"],
  },
  {
    // way 32965412; the island's plaza paths are the landing.
    name: "Statue of Liberty",
    detail: "Liberty Island",
    x: -4979, z: 7653,
    aliases: ["statue of liberty", "liberty island"],
  },
  {
    // way 1014630788, Main Street downtown — not the borough centroid the
    // geocoder returned, and a short drive from the George Washington
    // Bridge landing.
    name: "Fort Lee, New Jersey",
    detail: "Main Street, Fort Lee, New Jersey",
    x: 1017, z: -10556,
    aliases: ["fort lee"],
  },
  {
    // node 158845118, the Saint George neighborhood at Saint Marks Place.
    // The ferry-terminal node the geocoder picked sits in a maze of
    // elevated terminal paths; this is ordinary street, minutes from the
    // ferry.
    name: "St. George, Staten Island",
    detail: "Saint George, Staten Island",
    x: -7980, z: 12629,
    aliases: ["st george", "saint george"],
  },
  {
    // way 271798914, 253 West 125th Street.
    name: "Apollo Theater",
    detail: "West 125th Street, Harlem",
    x: 2994, z: -5799,
    aliases: ["apollo theater", "apollo theatre", "apollo"],
  },
  {
    // way 264768896, between 5th Avenue and Broadway.
    name: "Flatiron Building",
    detail: "5th Avenue and Broadway, Manhattan",
    x: -349, z: 1886,
    aliases: ["flatiron building", "flatiron"],
  },
  {
    // way 5029111; the park paths and the Battery Bikeway are the landing.
    name: "Battery Park",
    detail: "Lower Manhattan",
    x: -2553, z: 6146,
    aliases: ["battery park"],
  },
  {
    // way 265947358; Vanderbilt Avenue and East 42nd Street at grade —
    // the Park Avenue viaduct overhead is never an arrival.
    name: "Grand Central Terminal",
    detail: "East 42nd Street, Manhattan",
    x: 695, z: 591,
    aliases: ["grand central terminal", "grand central station", "grand central"],
  },
  {
    // Mapped tower anchor already used by the 3D structure; arrival
    // resolves to the signed 350 Fifth Avenue lobby portal snapped to
    // the loaded footprint, never the centroid or a side street.
    name: "Empire State Building",
    detail: "350 Fifth Avenue, Manhattan · lobby entrance",
    x: -13, z: 1064,
    aliases: ["empire state building", "empire state"],
  },
  {
    // OSM way 388436810 (the complex, inner ring of Theodore Roosevelt
    // Park) and node 4778356621 (Hayden), read 2026-12-17; arrival
    // resolves to the signed Central Park West / West 81st portals.
    name: "American Museum of Natural History",
    detail: "200 Central Park West, Manhattan · museum entrance",
    x: 950, z: -2572,
    aliases: ["american museum of natural history", "museum of natural history", "amnh", "natural history museum"],
  },
  {
    name: "Hayden Planetarium",
    detail: "Rose Center, West 81st Street, Manhattan",
    x: 1027, z: -2605,
    aliases: ["hayden planetarium", "rose center for earth and space", "rose center"],
  },
  {
    // node 895371274, read from OpenStreetMap 2026-12-15; arrival is
    // resolved to open street ground, then the concourse is entered on foot.
    name: "Penn Station",
    detail: "West 31st Street, Manhattan",
    x: -616, z: 864,
    aliases: ["penn station", "pennsylvania station", "new york penn station"],
  },
  {
    // way 138141251, read from OpenStreetMap 2026-12-15.
    name: "Madison Square Garden",
    detail: "Pennsylvania Plaza, Manhattan",
    x: -676, z: 833,
    aliases: ["madison square garden", "msg", "the garden"],
  },
  {
    // way 713565776, read from OpenStreetMap 2026-12-15; the viewing ring
    // and memorial-pool exclusion keep arrival on open plaza ground.
    name: "One World Trade Center",
    detail: "Lower Manhattan · memorial plaza",
    x: -2335, z: 5009,
    aliases: ["one world trade center", "one wtc", "freedom tower", "world trade center"],
  },
  // Distinctive neighborhoods and destinations, read from OpenStreetMap
  // on 2026-12-15. The arrival pass moves each mapped anchor to nearby
  // open street, plaza, trail or beach ground.
  { name: "City Island", detail: "City Island, the Bronx", x: 16774, z: -9941, aliases: ["city island"] }, // node 158826707
  { name: "Roosevelt Island", detail: "Roosevelt Island, Manhattan", x: 2969, z: -371, aliases: ["roosevelt island"] }, // relation 2389564
  { name: "Harlem", detail: "Harlem, Manhattan", x: 3376, z: -5550, aliases: ["harlem"] }, // node 158875120
  { name: "Greenwich Village", detail: "Greenwich Village, Manhattan", x: -933, z: 2897, aliases: ["greenwich village", "the village"] }, // node 158861717
  { name: "Chinatown", detail: "Chinatown, Manhattan", x: -906, z: 4621, aliases: ["chinatown"] }, // node 158856492
  { name: "Astoria", detail: "Astoria, Queens", x: 4657, z: -1560, aliases: ["astoria"] }, // node 158862559
  { name: "Jackson Heights", detail: "Jackson Heights, Queens", x: 8409, z: 261, aliases: ["jackson heights"] }, // node 158856995
  { name: "Forest Hills", detail: "Forest Hills, Queens", x: 11946, z: 4073, aliases: ["forest hills"] }, // relation 21089477
  { name: "Rockaway Beach", detail: "Rockaway Beach, Queens", x: 14226, z: 19313, aliases: ["rockaway beach", "the rockaways"] }, // node 2131546597
  { name: "Williamsburg", detail: "Williamsburg, Brooklyn", x: 2703, z: 4829, aliases: ["williamsburg"] }, // node 158863515
  { name: "DUMBO", detail: "DUMBO, Brooklyn", x: -389, z: 6133, aliases: ["dumbo"] }, // node 2019020144
  { name: "Red Hook", detail: "Red Hook, Brooklyn", x: -2031, z: 9228, aliases: ["red hook"] }, // node 158823151
  { name: "Bay Ridge", detail: "Bay Ridge, Brooklyn", x: -3180, z: 14026, aliases: ["bay ridge"] }, // node 158919378
  { name: "Arthur Avenue", detail: "Belmont, the Bronx", x: 8061, z: -10456, aliases: ["arthur avenue"] }, // way 551652380
  {
    // Bethesda Terrace, Central Park (40.7738, -73.9708 projected):
    // "Bethesda Terrace, Central Park" found no exact match in the
    // 2026-12-19 playtest and offered irrelevant suggestions.
    name: "Bethesda Terrace",
    detail: "Central Park, Manhattan",
    x: 1240, z: -1759,
    aliases: ["bethesda terrace", "bethesda fountain"],
  },
  {
    // JFK Terminal 4 (40.6443, -73.7822 projected): the playtest's
    // "JFK Airport Terminal 4" missed; only the full airport name hit.
    name: "JFK Airport Terminal 4",
    detail: "John F. Kennedy International Airport, Queens",
    x: 17143, z: 12657,
    aliases: ["jfk airport terminal 4", "jfk terminal 4", "terminal 4 jfk", "jfk airport", "jfk", "kennedy airport", "john f kennedy international airport"],
  },
  {
    // Van Cortlandt Park center (40.8970, -73.8860 projected).
    name: "Van Cortlandt Park",
    detail: "The Bronx",
    x: 8390, z: -15473,
    aliases: ["van cortlandt park", "van cortlandt"],
  },
  {
    // way 5672284, Payson Avenue along the park's edge. The park's own
    // centroid has no mapped street or named trail within 240 m — the old
    // chip dropped the player in unmarked woods.
    name: "Inwood Hill Park",
    detail: "Payson Avenue, Inwood, Manhattan",
    x: 4947, z: -12254,
    aliases: ["inwood hill park", "inwood hill"],
  },
];

/** Lowercase words only: "Main St. & Roosevelt Ave." and the alias list
 * meet in the middle once punctuation and ampersands are gone. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bst\b/g, "street")
    .replace(/\bave\b/g, "avenue")
    .trim()
    .replace(/\s+/g, " ");
}

/** Words that turn a known name into a different place. "Brooklyn
 * Bridge Park" is not the Brooklyn Bridge, "Astoria Park" is not the
 * neighborhood centroid, "Roosevelt Island Bridge" is not the island,
 * and "Harlem Hospital" is not Harlem — those belong to the geocoder,
 * which knows where they actually are. A word the alias itself carries
 * ("Prospect Park", "Penn Station") never disqualifies it. */
const DIFFERENT_PLACE = new Set([
  "park", "pier", "plaza", "square", "station", "terminal", "building",
  "hotel", "apartments", "lofts", "residences", "tower", "hall", "center",
  "centre", "market", "museum", "school", "hospital", "church", "theater",
  "theatre", "stadium", "arena", "library", "garden", "gardens",
  "playground", "beach", "cemetery", "zoo", "aquarium", "university",
  "college", "restaurant", "bridge", "island", "street", "avenue", "road",
  "boulevard", "drive", "lane", "place", "court", "terrace", "ferry",
]);

/** The known place a query plainly names, or null. Whole-word alias match,
 * longest alias wins, so "main street flushing" beats a stray "flushing"
 * and an ordinary street address matches nothing here. An alias inside a
 * longer name only counts when the query is still asking for that place:
 * no head noun making it somewhere else ("Brooklyn Bridge Park"), and no
 * locative making it a landmark to be near ("Marriott at the Brooklyn
 * Bridge", "hotel near the Apollo"). */
export function knownPlace(query: string): KnownPlace | null {
  // A query with a number in it is an address ("100 Prospect Park West",
  // "30 Hudson Yards"), not a landmark name — that is the geocoder's job,
  // and the fallback below still catches it if the geocoder comes up empty.
  const hasDigit = /\d/.test(query);
  // Only the name before the first comma: what follows is where it sits
  // ("Unisphere, Flushing Meadows Corona Park", "St. George, Staten
  // Island"), not a head noun making it somewhere else.
  const words = normalize(query.split(",")[0] ?? query).split(" ").filter(Boolean);
  let best: { place: KnownPlace; len: number } | null = null;
  for (const place of KNOWN_PLACES) {
    for (const alias of place.aliases) {
      // A numbered address is the geocoder's job — unless the alias
      // itself carries the number ("JFK Terminal 4" is a place name,
      // not an address).
      if (hasDigit && !/\d/.test(alias)) continue;
      const a = normalize(alias);
      // "st george" normalizes to "street george" on both sides, so the
      // abbreviation expansion above stays consistent.
      const mine = a.split(" ").filter(Boolean);
      const at = words.findIndex((_, i) => mine.every((t, j) => words[i + j] === t));
      if (at < 0) continue;
      if (words.some((t) => DIFFERENT_PLACE.has(t) && !mine.includes(t))) continue;
      // "... at / under / near the X" asks for the thing before the
      // preposition. "The Vessel at Hudson Yards" still finds the Vessel,
      // whose own alias stands before it.
      let before = at - 1;
      if (words[before] === "the") before--;
      if (before > 0 && ["at", "near", "under", "by", "beside", "opposite", "below", "above", "from"]
        .includes(words[before] ?? "")) continue;
      if (!best || a.length > best.len) best = { place, len: a.length };
    }
  }
  return best?.place ?? null;
}

/** Words too common to point anywhere on their own. */
const GENERIC = new Set([
  "the", "and", "of", "in", "at", "on", "to", "new", "york", "ny", "nj",
  "city", "street", "avenue", "road", "place", "park", "bridge", "island",
  "building", "north", "south", "east", "west",
]);

/** Nearest known places by distinctive-word overlap — the graceful answer
 * when the geocoder finds nothing or never answers, so a lookup that
 * nearly names somewhere real still offers somewhere real to go. Empty
 * when the query shares no distinctive word with any known place; the
 * caller says so honestly rather than inventing a destination. */
export function nearestKnownPlaces(query: string, limit = 3): KnownPlace[] {
  const words = new Set(normalize(query).split(" ").filter((w) => w && !GENERIC.has(w)));
  if (!words.size) return [];
  const scored: { place: KnownPlace; score: number }[] = [];
  for (const place of KNOWN_PLACES) {
    const mine = new Set(
      normalize([place.name, place.detail, ...place.aliases].join(" "))
        .split(" ")
        .filter((w) => w && !GENERIC.has(w)),
    );
    let score = 0;
    for (const w of words) if (mine.has(w)) score++;
    if (score > 0) scored.push({ place, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.place);
}

/** The known places nearest a point in the world — the last-resort answer
 * when a lookup fails outright and the query names nothing known, so the
 * player is always offered somewhere real instead of a dead end. The
 * caller labels it plainly as not the place they asked for. */
export function nearestKnownPlacesTo(x: number, z: number, limit = 3): KnownPlace[] {
  return [...KNOWN_PLACES]
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .slice(0, limit);
}
