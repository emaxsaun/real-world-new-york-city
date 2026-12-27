# Central Park — Tier 1 reference sheet

- source: https://en.wikipedia.org/wiki/Central_Park ; Wikidata Q160409 (https://www.wikidata.org/wiki/Q160409) ; Wikimedia Commons category: Central Park
- verifiedOn: 2026-12-26
- confidence: high for identity/architect/style where article and Wikidata agree; inception is the Wikidata claim and may be founding rather than opening

## Defining facts (article extract, verbatim opening)

> Central Park is an urban park between the Upper West Side and Upper East Side neighborhoods of Manhattan in New York City, and the first landscaped park in the United States. It is the sixth-largest park in the city, containing 843 acres (341 ha), and the most visited urban park in the United States, with an estimated 42 million visitors annually as of 2016. Central Park is owned by the New York City Department of Parks and Recreation but has been managed by the Central Park Conservancy since 1998 under a contract with the government of New York City in a public–private partnership. The conservancy, a non-profit organization, sets Central Park's annual operating budget and is responsible for care of the park. The creation of a large park in Manhattan was first proposed in the 1840s, and a 778-acre (315 ha) park approved in 1853. In 1858, landscape architects Frederick Law Olmsted and Calvert Vaux won a design competition for the park with their "Greensward Plan". Construction began in 1857; existing structures and settlements, including Seneca Village and Pigtown, were seized through eminent domain and razed. The park's first areas were opened to the public in late 1858. Additional land at the northern end of Central Park was purchased in 1859, and the park was completed in 1876. After a period of decline in the early 20th century, New York City parks commissioner Robert Moses started a program to clean up Central Park in the 1930s. The Central Park Conservancy, created in 1980 to combat further deterioration in the late 20th century, refurbished many parts of the park star

## Structured claims (Wikidata, read 2026-12-26)

- Instance of: urban park
- Architect/designer: Frederick Law Olmsted, Calvert Vaux
- Heritage designation: National Register of Historic Places listed place, Tentative World Heritage Site, New York City Landmark, National Historic Landmark, New York State Register of Historic Places listed place
- Inception claim: 1856-00-00

## Reference photos (Wikimedia Commons, attribution as recorded)

- [Bethesda Terrace and 432 Park Avenue from the Lake, Central Park, Manhattan, New York.jpg](https://commons.wikimedia.org/wiki/File:Bethesda_Terrace_and_432_Park_Avenue_from_the_Lake,_Central_Park,_Manhattan,_New_York.jpg) — Christian David, CC BY-SA 4.0, 7671×5114
- [2026-11-18 12 24 08 Autumn view west-southwest across the Automated Surface Observing System (ASOS) within Central Park in Manhattan, New York City, New York.jpg](https://commons.wikimedia.org/wiki/File:2026-11-18_12_24_08_Autumn_view_west-southwest_across_the_Automated_Surface_Observing_System_(ASOS)_within_Central_Park_in_Manhattan,_New_York_City,_New_York.jpg) — Famartin, CC BY-SA 4.0, 5712×4284
- [2026-11-18 12 24 55 Autumn view east-northeast across the Automated Surface Observing System (ASOS) within Central Park in Manhattan, New York City, New York.jpg](https://commons.wikimedia.org/wiki/File:2026-11-18_12_24_55_Autumn_view_east-northeast_across_the_Automated_Surface_Observing_System_(ASOS)_within_Central_Park_in_Manhattan,_New_York_City,_New_York.jpg) — Famartin, CC BY-SA 4.0, 5712×4284
- [2026-11-18 12 25 27 Autumn view south-southeast across the Automated Surface Observing System (ASOS) within Central Park in Manhattan, New York City, New York.jpg](https://commons.wikimedia.org/wiki/File:2026-11-18_12_25_27_Autumn_view_south-southeast_across_the_Automated_Surface_Observing_System_(ASOS)_within_Central_Park_in_Manhattan,_New_York_City,_New_York.jpg) — Famartin, CC BY-SA 4.0, 5712×4284
- [2026-11-18 12 26 46 Autumn view west-northwest across the Automated Surface Observing System (ASOS) within Central Park in Manhattan, New York City, New York.jpg](https://commons.wikimedia.org/wiki/File:2026-11-18_12_26_46_Autumn_view_west-northwest_across_the_Automated_Surface_Observing_System_(ASOS)_within_Central_Park_in_Manhattan,_New_York_City,_New_York.jpg) — Famartin, CC BY-SA 4.0, 5712×4284
- [2026-11-18 12 26 26 Autumn view south-southwest across the Automated Surface Observing System (ASOS) within Central Park in Manhattan, New York City, New York.jpg](https://commons.wikimedia.org/wiki/File:2026-11-18_12_26_26_Autumn_view_south-southwest_across_the_Automated_Surface_Observing_System_(ASOS)_within_Central_Park_in_Manhattan,_New_York_City,_New_York.jpg) — Famartin, CC BY-SA 4.0, 5712×4284

## Entrances / interior

Park: paths, lawns, woods, water; schist perimeter wall (coursed-stone texture + capstone) with named gates — mapped OSM barriers (v28 tiles) plus the mapped boundary polygon where barrier coverage is fragmentary, cut at gates and path/road crossings, segment collision.

## Game facade / massing recipe

843-acre landscaped park; schist perimeter wall with named gates (Naturalists, Vanderbilt, Engineers', Pioneers, Girls', North/South and others as mapped), entrances cut as passable gaps, paths from mapped park paths. NYC Parks Properties (enfh-gkve) corroborates identity/boundary; geometry is OSM barrier=wall/fence/hedge + gate/entrance nodes, and — since the 2026-12-26 fix, after the owner found no wall on either side — the tile's mapped Central Park boundary polygon carrying the wall where OSM barrier coverage is fragmentary (curated `WALLED_PARKS` entry with source/verifiedOn/confidence in `client/src/parkEnclosure.ts`). Walking passable only at gates/crossings; the 1.2 m wall can still be jumped.
