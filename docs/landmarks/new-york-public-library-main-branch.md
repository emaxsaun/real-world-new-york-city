# New York Public Library Main Branch — Tier 1 reference sheet

- source: https://en.wikipedia.org/wiki/New_York_Public_Library_Main_Branch ; Wikidata Q7013887 (https://www.wikidata.org/wiki/Q7013887) ; Wikimedia Commons category: New York Public Library Main Branch
- verifiedOn: 2026-12-26
- confidence: high for identity/architect/style where article and Wikidata agree; inception is the Wikidata claim and may be founding rather than opening

## Defining facts (article extract, verbatim opening)

> The Stephen A. Schwarzman Building (commonly known as the Main Branch, the 42nd Street Library, or just the New York Public Library) is the flagship building in the New York Public Library system in the Midtown neighborhood of Manhattan in New York City. The branch, one of four research libraries in the library system, has nine divisions. Four stories of the structure are open to the public. The main entrance steps are at Fifth Avenue at its intersection with East 41st Street. As of 2015, the branch contains an estimated 2.5 million volumes in its stacks. The building was declared a National Historic Landmark, a National Register of Historic Places site, and a New York City designated landmark in the 1960s. The Main Branch was built after the New York Public Library was formed as a combination of two libraries in the late 1890s. The site, along Fifth Avenue between 40th and 42nd Streets, is located directly east of Bryant Park, on the site of the Croton Reservoir. The architectural firm Carrère and Hastings constructed the structure in the Beaux-Arts style, and the structure opened on May 23, 1911. The marble facade of the building contains ornate detailing, and the Fifth Avenue entrance is flanked by a pair of stone lions that serve as the library's icon. The interior of the building contains the Main Reading Room, a space measuring 78 by 297 feet (24 by 91 m) with a 52-foot-high (16 m) ceiling; a Public Catalog Room; and various reading rooms, offices, and art exhibitions. The Main Branch became popular after its opening and saw four million annual visitors by the 1920s. 

## Structured claims (Wikidata, read 2026-12-26)

- Instance of: library building, main library, public library, library branch, research library
- Architect/designer: Carrère and Hastings
- Style: Beaux-Arts
- Heritage designation: New York City Landmark, National Historic Landmark, National Register of Historic Places listed place, New York City Landmark, New York City Landmark, New York State Register of Historic Places listed place
- Inception claim: 1897-00-00

## Reference photos (Wikimedia Commons, attribution as recorded)

- [Fifth Avenue crossing in front of the New York Public Library, New York City, October 2025.jpg](https://commons.wikimedia.org/wiki/File:Fifth_Avenue_crossing_in_front_of_the_New_York_Public_Library,_New_York_City,_October_2025.jpg) — NevinThompson, CC BY-SA 4.0, 8064×6048
- [New York Public Library Exterior.jpg](https://commons.wikimedia.org/wiki/File:New_York_Public_Library_Exterior.jpg) — MajesticPegasus, CC BY-SA 4.0, 4032×3024
- [N.Y. Public Library - Schwarzman Bldg. - exterior.jpg](https://commons.wikimedia.org/wiki/File:N.Y._Public_Library_-_Schwarzman_Bldg._-_exterior.jpg) — Bestbudbrian, CC BY-SA 3.0, 3637×2309
- [New York Public Library Exterior Statue.jpg](https://commons.wikimedia.org/wiki/File:New_York_Public_Library_Exterior_Statue.jpg) — MajesticPegasus, CC BY-SA 4.0, 3024×4032
- [New York Public Library - Front Elevation.jpg](https://commons.wikimedia.org/wiki/File:New_York_Public_Library_-_Front_Elevation.jpg) — Carrere &amp; Hastings, Public domain, 2454×886

## Entrances / interior

Enterable landmark door at the top of the Fifth Avenue steps
(entranceSteps.ts NYPL_FRAME, origin on the mapped
main-entrance node OSM 1634448982 on the facade edge of OSM
way 265302076, mapped entrance steps OSM way 702073693);
Astor Hall interior with grand stair and reading tables.

## Game facade / massing recipe

Tier 1 recipe landed 2026-12-28 to the AMNH/Met standard
(entranceSteps.ts NYPL_FRAME/NYPL_STEPS/NYPL_MASSES, shared
renderer in game.ts): marble entrance pavilion embedded in
the mapped footprint, lower wings set back either side,
columns carrying the entablature back into the front, three
arched doors on the terrace, frieze inscription, continuous
cornice, Patience and Fortitude on pedestals flanking the
stair foot. Steps are one box list for drawing, surface and
collision — climbable tread by tread, cheeks and terrace
back solid, teleport arrival and interior exit stand on the
terrace at 2.7 m. Astor Hall interior with walkable grand
stair, reading tables with lamps, stacks and information
desk.
