# Data sources

The canonical, full data-source ledger for this project is the
root `DATA-SOURCES.md` (established in Accuracy Phase 0): every
source, license, join key, privacy exclusion and date is recorded
there, and `DATA-PLAN.md` carries the build-time provenance. This
file exists because the accuracy brief names `docs/DATA_SOURCES.md`
for source evaluations; evaluations are recorded here and mirrored
in the root ledger.

## Foursquare Open Source Places — evaluated, not adopted (2026-12-26)

Accuracy Phase 2 evaluated adding the Foursquare Open Source
Places dataset as an additional category/chain signal.

- **License:** Foursquare announces the dataset for commercial
  use under Apache 2.0:
  https://foursquare.com/resources/blog/products/foursquare-open-source-places-a-new-foundational-dataset-for-the-geospatial-community/
  The license itself permits this use, with attribution/NOTICE
  obligations.
- **Why not adopted:** access is gated through Foursquare's
  portal/partners rather than a stable open download; the global
  POI dataset is far larger than this server can ingest and
  refresh beside the tile pipeline; and Overture Places already
  provides overlapping category/chain coverage under its own
  licenses, already merged with explicit match scoring.
- **Revisit if:** a bounded NYC extract with a stable open
  download appears, or Overture coverage proves insufficient in
  the Phase 4 citywide audit.

## Phase 2 sources adopted

Recorded in full in root `DATA-SOURCES.md` ("Accuracy Phase 2 —
venue identity pipeline"): NY SLA liquor licenses (data.ny.gov
`9s3h-dpkz`), DCWP legally operating businesses (NYC Open Data
`w7w3-xahh`), DOHMH address/BBL, PLUTO land use, Wikidata
instance-of and `brand:wikidata`, Overture match scores. No
Google/Yelp data used.
