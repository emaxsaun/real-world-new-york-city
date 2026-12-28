# Citywide audit

Generated 2026-12-27 offline by `bun tools/audit-city.ts --write` (pure logic in `server/src/cityAudit.ts`, no network). Stored tiles swept: 870 (v22 4, v24 30, v25 689, v26 32, v27 41, v28 74), 43,689 places, 300,623 buildings, 2,580 barrier runs, 684 mapped entrances. Stored tiles are the tiles players have visited, at the recipe version each was pulled with; older tiles re-pull on approach, so this is a census of the store, not a claim about the whole live city. The offline sweep has no live DOHMH grade, so restaurant tiers are judged without it (the game may know more at the door).

Legacy snapshots excluded from the sweep: times-square (pre-grid store; its places duplicate tile:0,0). Duplicate place rows across tiles: 1.

## Coverage

| Resolution stage | Places |
|---|---:|
| default | 26,128 |
| structured | 13,880 |
| brand | 2,013 |
| heuristic | 1,661 |
| curated | 7 |

| Confidence | Places |
|---|---:|
| low | 26,128 |
| high | 13,682 |
| medium | 3,879 |

Low-confidence category defaults: 59.8% of all places, 44.7% of 29,820 enterable places. A low-confidence default is labelled generic in game, never dressed as knowledge.

Sources that decided or corroborated (a place can carry several): category default 26,128 · OpenStreetMap 9,315 · Overture Places 8,965 · PLUTO 7,311 · NY SLA liquor licenses 2,492 · brand dictionary 2,013 · name/keyword heuristic 1,661 · Wikidata 535 · DCWP legally operating businesses 448 · curated override 7.

Distinct place kinds: 570. Archetypes: generic 23,417 · cafe 2,314 · barber_salon 2,281 · fast_food 2,216 · bar 1,756 · convenience 1,388 · worship 1,362 · casual_dining 1,358 · supermarket 1,039 · hotel_lobby 844 · pharmacy 717 · gym 699 · museum_gallery 535 · sushi_bar 349 · retail 308 · phone_store 307 · bookstore 303 · theatre 257 · ice_cream_shop 210 · diner 196 · taqueria 186 · cosmetics_store 182 · print_shop 175 · department_store 161 · ramen_counter 130 · fried_chicken 123 · korean_dining 118 · steakhouse 109 · dim_sum 103 · candy_shop 101 · sports_bar 71 · cinema 55 · american_bbq 46 · poke_counter 42 · food_hall 35 · hot_pot 25 · comedy_club 24 · buffet 19 · korean_bbq 19 · izakaya 17 · karaoke_bar 17 · music_venue 17 · teppanyaki 13 · skewer_grill 12 · japanese_bbq 8 · concert_hall 7 · churrascaria 5 · arena 4 · seafood_boil 4 · fondue 3 · conveyor_sushi 2.

### Unmapped categories (no archetype, no dedicated room)

None: every enterable category in the stored tiles has an archetype or a dedicated room.

## Consistency flags

2,163 flags, 0 high severity. Ranked by severity plus foot-traffic proxies (transit proximity, tile place density, landmark presence, building height, player reports) in `docs/audit-worklist.csv` / `.json`. The high-severity count is baselined in `docs/audit-baseline.json` and may only go down (`bun tools/audit-city.ts --check`).

| Rule | Severity | Flags |
|---|---|---:|
| landmark_without_curated_entry | medium | 1,028 |
| generic_seated_format | medium | 463 |
| fine_upscale_without_evidence | medium | 378 |
| tier1_missing_reference_sheet | medium | 116 |
| low_score_link | medium | 77 |
| park_without_enclosure | medium | 73 |
| door_wrong_building | medium | 23 |
| tier1_missing_entrance | medium | 3 |
| duplicate_place | medium | 1 |
| player_report | medium | 1 |

### Top of the worklist

| # | Score | Rule | Place | Neighborhood | Detail |
|---:|---:|---|---|---|---|
| 1 | 115 | landmark_without_curated_entry | 1166 Avenue of the Americas | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 2 | 115 | landmark_without_curated_entry | 125 Broad Street | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 3 | 115 | landmark_without_curated_entry | 126 Madison Avenue | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 4 | 115 | landmark_without_curated_entry | 1290 Avenue of the Americas | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 5 | 115 | landmark_without_curated_entry | 130 William | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 6 | 115 | landmark_without_curated_entry | 15 William | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 7 | 115 | landmark_without_curated_entry | 161 Maiden Lane | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 8 | 115 | landmark_without_curated_entry | 19 Dutch | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 9 | 115 | landmark_without_curated_entry | 20 Times Square | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 10 | 115 | landmark_without_curated_entry | 25 Park Row | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 11 | 115 | landmark_without_curated_entry | 262 Fifth Avenue | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 12 | 115 | landmark_without_curated_entry | 270 Park Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 13 | 115 | landmark_without_curated_entry | 28 Liberty | Financial District | LPC designated landmark (One Chase Manhattan Plaza, designated 2009) with no curated venue entry and no reference sheet |
| 14 | 115 | landmark_without_curated_entry | 299 Park Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 15 | 115 | landmark_without_curated_entry | 3 Times Square | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 16 | 115 | landmark_without_curated_entry | 3 World Trade Center | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 17 | 115 | landmark_without_curated_entry | 30 Rockefeller Plaza | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 18 | 115 | landmark_without_curated_entry | 33 Thomas Street | Chinatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 19 | 115 | landmark_without_curated_entry | 343 Madison Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 20 | 115 | landmark_without_curated_entry | 4 Times Square | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 21 | 115 | landmark_without_curated_entry | 432 Park Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 22 | 115 | landmark_without_curated_entry | 45 East 22nd Street | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 23 | 115 | landmark_without_curated_entry | 50 West Street | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 24 | 115 | landmark_without_curated_entry | 520 5th Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 25 | 115 | landmark_without_curated_entry | 520 Park Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 26 | 115 | landmark_without_curated_entry | 53 West 53 | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 27 | 115 | landmark_without_curated_entry | 55 Water Street | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 28 | 115 | landmark_without_curated_entry | 599 Lexington Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 29 | 115 | landmark_without_curated_entry | 712 Fifth Avenue | Midtown | LPC designated landmark (712 Fifth Avenue Building, designated 1985) with no curated venue entry and no reference sheet |
| 30 | 115 | landmark_without_curated_entry | 780 Third Avenue | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 31 | 115 | landmark_without_curated_entry | Americas Tower | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 32 | 115 | landmark_without_curated_entry | Anagram NoMad | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 33 | 115 | landmark_without_curated_entry | Aro | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 34 | 115 | landmark_without_curated_entry | AVA DoBro | Downtown Brooklyn | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 35 | 115 | landmark_without_curated_entry | AXA Equitable Center | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 36 | 115 | landmark_without_curated_entry | Bank of America Tower | Midtown | LPC designated landmark (Henry Miller's Theater, designated 1987) with no curated venue entry and no reference sheet |
| 37 | 115 | landmark_without_curated_entry | Brooklyn Point | Downtown Brooklyn | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 38 | 115 | landmark_without_curated_entry | Burlington House | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 39 | 115 | landmark_without_curated_entry | Carnegie Hall Tower | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 40 | 115 | landmark_without_curated_entry | Casoni | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 41 | 115 | landmark_without_curated_entry | Cassa Hotel | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 42 | 115 | landmark_without_curated_entry | CBS Building | Midtown | LPC designated landmark (CBS Building, designated 1997) with no curated venue entry and no reference sheet |
| 43 | 115 | landmark_without_curated_entry | Chanin Building | Midtown | LPC designated landmark (Chanin Building, designated 1978) with no curated venue entry and no reference sheet |
| 44 | 115 | landmark_without_curated_entry | Citigroup Center | Midtown | LPC designated landmark (Citicorp Center (now 601 Lexington Avenue) including Saint Peter's Church, designated 2016) with no curated venue entry and no reference sheet |
| 45 | 115 | landmark_without_curated_entry | City Point | Downtown Brooklyn | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 46 | 115 | landmark_without_curated_entry | CitySpire Center | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 47 | 115 | landmark_without_curated_entry | Continental Bank Building | Financial District | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 48 | 115 | landmark_without_curated_entry | David N. Dinkins Manhattan Municipal Building | Chinatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 49 | 115 | landmark_without_curated_entry | Deutsche Bank Center | Midtown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |
| 50 | 115 | landmark_without_curated_entry | Eventi | Koreatown | Wikidata/Commons-notable building with no curated venue entry and no reference sheet |

## Tier 1 landmarks

40 reference sheets; 34 of 150 landmark-hunt places have one; 33 sheet landmarks found in the stored tiles swept.

## Parks

934 named parks in stored tiles; documented walled parks present: Central Park; 95 enclosed by mapped barriers; 73 in current (v28+) tiles with no enclosure evidence (flagged); 765 seen only in pre-barrier tiles, where absence of barriers is a recipe artifact, not a park fact (not flagged).

## Player reports

2 report(s) over 1 place/category group(s), folded into the worklist as `player_report` flags (high while open; medium once the place resolves differently than reported).

---

## Appendix: shipped Overture extract format census

The deterministic corpus (every place the server can match against, visited or not). Format patterns that have an archetype must resolve to it; the remaining flags are candidate patterns awaiting an owner decision, listed in full.

# Venue format audit

Generated 2026-12-27 from the shipped Overture Places extract (release 2026-11-18.0, server/src/overture.ts), resolved through server/src/venueIdentity.ts. 134,277 places swept, 0 flagged. Names are the source records' normalized names. Neighborhood is the nearest audit anchor, for grouping review — not a boundary claim.

A flag means: the venue resolves to a generic seated room (or the wrong archetype) while its cuisine, name or category suggests a distinct format, or it matches a candidate pattern with no archetype yet and needs an owner decision. Patterns are ranked by places affected, biggest cluster first.

## Pattern census (ranked)

| Pattern | Places | Resolved to format | Flagged |
|---|---:|---:|---:|
| Pizza (slice counter vs seated varies) | 3144 | 3144 | 0 |
| Sushi bar | 1062 | 1062 | 0 |
| Taqueria / taco counter | 802 | 802 | 0 |
| Fried chicken / wings | 595 | 595 | 0 |
| Diner | 545 | 545 | 0 |
| Korean restaurant (no BBQ evidence) | 337 | 337 | 0 |
| Steakhouse | 325 | 325 | 0 |
| American BBQ | 304 | 304 | 0 |
| Ramen counter | 283 | 283 | 0 |
| Dim sum / dumpling house | 224 | 224 | 0 |
| Poke counter | 92 | 92 | 0 |
| Buffet | 79 | 79 | 0 |
| Hot pot | 69 | 69 | 0 |
| Korean BBQ | 48 | 48 | 0 |
| Teppanyaki / hibachi | 31 | 31 | 0 |
| Izakaya | 29 | 29 | 0 |
| Food hall / food court | 21 | 21 | 0 |
| Japanese BBQ / yakiniku | 16 | 16 | 0 |
| Skewer / yakitori grill | 16 | 16 | 0 |
| Korean tofu house | 11 | 11 | 0 |
| Seafood boil | 10 | 10 | 0 |
| Churrascaria | 9 | 9 | 0 |
| Korean pocha | 7 | 7 | 0 |
| Conveyor-belt sushi | 4 | 4 | 0 |
| Fondue | 2 | 2 | 0 |

## Flagged, ranked by cluster size

Nothing flagged.

