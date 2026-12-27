# American Museum of Natural History — Tier 1 reference sheet

- source: https://en.wikipedia.org/wiki/American_Museum_of_Natural_History ; Wikidata Q217717 (https://www.wikidata.org/wiki/Q217717) ; Wikimedia Commons category: American Museum of Natural History
- verifiedOn: 2026-12-26
- confidence: high for identity/architect/style where article and Wikidata agree; inception is the Wikidata claim and may be founding rather than opening

## Defining facts (article extract, verbatim opening)

> The American Museum of Natural History (AMNH) is a natural history museum on the Upper West Side of Manhattan in New York City. Located in Theodore Roosevelt Park, across the street from Central Park, the museum complex comprises 21 interconnected buildings housing 45 permanent exhibition halls, in addition to a planetarium and a library. The museum collections contain about 32 million specimens of plants, animals, fungi, fossils, minerals, rocks, meteorites, human remains, and human cultural artifacts, as well as specialized collections for frozen tissue and genomic and astrophysical data, of which only a small fraction can be displayed at any given time. The museum occupies more than 2,500,000 ft2 (232,258 m2). AMNH has a full-time scientific staff of 225, sponsors over 120 special field expeditions each year, and averages about five million visits annually. The AMNH is a private 501(c)(3) organization. The naturalist Albert S. Bickmore devised the idea for the American Museum of Natural History in 1861, and, after several years of advocacy, the museum opened within Central Park's Arsenal on May 22, 1871. The museum's first purpose-built structure in Theodore Roosevelt Park was designed by Calvert Vaux and J. Wrey Mould and opened on December 22, 1877. Numerous wings have been added over the years, including the main entrance pavilion (named for Theodore Roosevelt) in 1936 and the Rose Center for Earth and Space in 2000.

## Structured claims (Wikidata, read 2026-12-26)

- Instance of: natural history museum, educational institution, nonprofit organization
- Architect/designer: Calvert Vaux, Rafael Guastavino, Jacob Wrey Mould, James Polshek
- Heritage designation: National Register of Historic Places listed place, New York City Landmark, New York City Landmark
- Inception claim: 1869-04-06

## Reference photos (Wikimedia Commons, attribution as recorded)

- [At American Museum of Natural History 2024 003.jpg](https://commons.wikimedia.org/wiki/File:At_American_Museum_of_Natural_History_2024_003.jpg) — Photograph by Mike Peel (www.mikepeel.net)., CC BY-SA 4.0, 6960×4640
- [At American Museum of Natural History 2024 021.jpg](https://commons.wikimedia.org/wiki/File:At_American_Museum_of_Natural_History_2024_021.jpg) — Photograph by Mike Peel (www.mikepeel.net)., CC BY-SA 4.0, 6960×4640
- [At American Museum of Natural History 2024 027.jpg](https://commons.wikimedia.org/wiki/File:At_American_Museum_of_Natural_History_2024_027.jpg) — Photograph by Mike Peel (www.mikepeel.net)., CC BY-SA 4.0, 6960×4640

## Entrances / interior

Enterable: Theodore Roosevelt Memorial Hall doors on the mapped pavilion front (~(1069,-2571), facade frame in `client/src/entranceSteps.ts`) + Rose Center/Hayden door; museum interior archetype.

## Game facade / massing recipe

Pink-granite Beaux-Arts Central Park West front, rebuilt 2026-12-26 as one connected recipe in the facade's own frame after the owner found the first portico reading as a disconnected column ~14 m east of the building, clippable from behind. Measured against OSM way 388436810 (read 2026-12-26): pavilion front ~(1068,-2572), long facade edge (1085.4,-2615.4)->(1062.4,-2574.7), mapped entrance path/steps at ~(1088,-2572), CPW centreline ~(1106,-2572). Recipe (`AMNH_FRAME`/`AMNH_STEPS`/`AMNH_MASSES` in `client/src/entranceSteps.ts`, drawn in the tile builder): granite pavilion mass embedded into the footprint with recessed brick wings and arched windows, great arch with mullioned glass and bronze doors at terrace level, two column pairs carrying entablature segments back into the facade, banners, frieze inscription (TRUTH · KNOWLEDGE · VISION), cornice and green copper roof, terrace with cheek walls and lamps, grand stair (four 0.3 m risers) landing on the mapped entrance path. Steps and masses are drawn, surfaced and collided from the same lists — solid from front, sides and behind, climbable tread by tread to the door. The generic landmark portal is suppressed at this door; its collider still guards the recipe doors. Roofline rebuilt 2026-12-26 after the owner's aerial shot showed twin plain towers through the east-front roof, a floating pyramid slab behind the pavilion, and the Rose Center frame + sphere sliced by the roof plane. Verified massing (`client/src/amnhMassing.ts`): OSM's 46 m is the rounded corner turrets of the West 77th Street south range (150 ft, pink brownstone, slate caps), now solved from the footprint's south-east/south-west corners, grounded and embedded in the range — not sampled at the easternmost ground. The invented central pavilion pyramid is deleted. The Rose Center is the real 95 ft (29 m) glass cube enclosing the 87 ft (26.5 m) Hayden Sphere on its steel legs; the generic complex extrusion stands at 20 m wing height and is holed where the cube stands, so no roof plane crosses the glass or sphere. The pavilion copper roof is a rectangular pyramid contained in the pavilion plan (the old scaled 4-sided cone was a rhombus sticking past both wings). Sources: Rose Center dimensions https://www.thorntontomasetti.com/project/rose-center-earth-and-space and https://www.ecmweb.com/content/article/20888110/wiring-a-showcase-planetarium ; south-range corner towers 150 ft per the museum article extract above. Facade depth vs the Bike NYC benchmark is analysed in `docs/BENCHMARK_GAP_AMNH_CENTRAL_PARK.md`.
