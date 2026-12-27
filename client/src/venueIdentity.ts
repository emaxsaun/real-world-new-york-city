// Venue identity lives in server/src/venueIdentity.ts (accuracy
// Phase 2): one pure canonical resolver shared by tile enrichment
// on the server and room choice on the client, the same pattern
// as server/src/places.ts. This re-export keeps client imports
// stable.
export * from "../../server/src/venueIdentity";
