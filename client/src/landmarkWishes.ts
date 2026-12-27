// The landmark hunt list (accuracy Phase 4 extraction,
// 2026-12-26): famous names, but only ones the live data
// actually contains. Pure data + name matching, shared by the
// game (pickLandmarks in game.ts) and the offline city audit
// (Tier 1 reference-sheet coverage), so both count the same
// hunt. Moved from game.ts unchanged.

export const LANDMARK_WISHES = [
  "One Times Square",
  "New York Marriott Marquis",
  "Minskoff Theatre",
  "Winter Garden Theatre",
  "New Amsterdam Theatre",
  "Bank of America Tower",
  "Bryant Park",
  "New York Public Library",
  "Grand Central Terminal",
  "Chrysler Building",
  "Empire State Building",
  "Radio City Music Hall",
  "Rockefeller Center",
  "St. Patrick's Cathedral",
  "Carnegie Hall",
  "Central Park",
  "Moynihan Train Hall",
  "Pennsylvania Station",
  "Madison Square Garden",
  "The Museum of Modern Art",
  "Hard Rock Cafe",
  "Morgan Stanley Building",
  "Times Square Tower",
  "4 Times Square",
  "Stephen Sondheim Theatre",
  "Palace Theater",
  "Bertelsmann Building",
  "The Hotel Edison NYC",
  "Lincoln Center",
  "Hudson Yards",
  // The rest of Manhattan, found the same way: only ever under the name
  // OpenStreetMap actually maps, the moment their tile streams in.
  "Flatiron Building",
  "Madison Square Park",
  "Union Square",
  "Union Square Park",
  "Alamo",
  "Washington Square Park",
  "Washington Square Arch",
  "Hotel Chelsea",
  "Chelsea Market",
  "Whitney Museum of American Art",
  "Little Island",
  "Jacob K. Javits Convention Center",
  "Intrepid Sea, Air & Space Museum",
  "United Nations Headquarters",
  "One Vanderbilt",
  "The Plaza",
  "Tompkins Square Park",
  "Katz's Delicatessen",
  "Lower East Side Tenement Museum",
  "Woolworth Building",
  "New York City Hall",
  "Manhattan Municipal Building",
  "Brooklyn Bridge",
  "South Street Seaport",
  "Fraunces Tavern",
  "New York Stock Exchange",
  "Federal Hall",
  "Trinity Church",
  "Charging Bull",
  "One World Trade Center",
  "National September 11 Memorial",
  "Castle Clinton",
  "The Battery",
  "Battery Park",
  "The Metropolitan Museum of Art",
  "Solomon R. Guggenheim Museum",
  "American Museum of Natural History",
  "The Dakota",
  "Belvedere Castle",
  "Bethesda Terrace",
  "Strawberry Fields",
  "Apollo Theater",
  "Sylvia's",
  "Schomburg Center for Research in Black Culture",
  "Columbia University",
  "Cathedral of St. John the Divine",
  "Riverside Church",
  "General Grant National Memorial",
  "Hamilton Grange National Memorial",
  "Morris-Jumel Mansion",
  "The Cloisters",
  "Met Cloisters",
  "Fort Tryon Park",
  "Inwood Hill Park",
  "Dyckman Farmhouse Museum",
  "United Palace",
  "El Museo del Barrio",
  "Marcus Garvey Park",
  "Morningside Park",
  "Riverside Park",
  // The other boroughs and the crossings, same rule: only under the name
  // OpenStreetMap actually maps, the moment their tile streams in.
  "Vessel",
  "THE VESSEL",
  "Statue of Liberty",
  "George Washington Bridge",
  "Williamsburg Bridge",
  "Manhattan Bridge",
  "Queensboro Bridge",
  "Robert F. Kennedy Bridge",
  "Verrazzano–Narrows Bridge",
  "Yankee Stadium",
  "New York Botanical Garden",
  "Bronx Zoo",
  "Pelham Bay Park",
  "City Island",
  "Arthur Avenue",
  "Grand Concourse",
  "Prospect Park",
  "Brooklyn Museum",
  "Brooklyn Botanic Garden",
  "Coney Island Cyclone",
  "Parachute Jump",
  "Nathan's Famous",
  "New York Aquarium",
  "Barclays Center",
  "Brooklyn Academy of Music",
  "Domino Park",
  "McCarren Park",
  "Green-Wood Cemetery",
  "Fort Greene Park",
  "Brooklyn Heights Promenade",
  "DUMBO",
  "Industry City",
  "Unisphere",
  "Citi Field",
  "Arthur Ashe Stadium",
  "Flushing Meadows Corona Park",
  "Queens Museum",
  "Museum of the Moving Image",
  "Gantry Plaza State Park",
  "Astoria Park",
  "Jackson Heights",
  "Flushing",
  "Jamaica Bay Wildlife Refuge",
  "Rockaway Beach",
  "John F. Kennedy International Airport",
  "LaGuardia Airport",
  "Snug Harbor Cultural Center",
  "Staten Island Ferry",
  "St. George Theatre",
  "Historic Richmond Town",
  "Conference House",
  "Silver Lake Park",
  "Clove Lakes Park",
  "Fort Wadsworth",
  "Socrates Sculpture Park",
  "Roosevelt Island",
  "Governors Island",
  "Ellis Island",
  "Little Red Lighthouse",
  "Fort Lee",
];

export const normalizeLandmarkWishName = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One hunt, one name per place. The wish list carries spelling
 * variants because the map does ("Vessel" / "THE VESSEL", the two
 * Cloisters, Palace Theater/Theatre); the hunt counts each place
 * once, under one canonical name, and the denominator is this fixed
 * list — never however many tiles happen to have streamed in. */
export const LANDMARK_ALIASES: Record<string, string> = {
  "vessel": "Vessel",
  "the vessel": "Vessel",
  "the cloisters": "The Cloisters",
  "met cloisters": "The Cloisters",
  "palace theater": "Palace Theatre",
  "palace theatre": "Palace Theatre",
};
export const canonicalWish = (wish: string) =>
  LANDMARK_ALIASES[normalizeLandmarkWishName(wish)] ?? wish;
export const LANDMARK_TOTAL = new Set(LANDMARK_WISHES.map(canonicalWish)).size;
/** A stored discovery name, read back as the canonical place it
 * found: exact wish, alias spelling, or the long mapped name a
 * fuzzy match once stored ("New York Public Library - Stephen A.
 * Schwarzman Building"). Null for anything not on the hunt. */
export function canonicalLandmarkName(name: string): string | null {
  const n = normalizeLandmarkWishName(name);
  if (LANDMARK_ALIASES[n]) return LANDMARK_ALIASES[n];
  for (const wish of LANDMARK_WISHES) {
    const want = normalizeLandmarkWishName(wish);
    if (n === want || n.startsWith(`${want} `)) return canonicalWish(wish);
  }
  return null;
}
