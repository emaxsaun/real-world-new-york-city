import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** One compact OpenStreetMap snapshot per 600 m tile, replaced in place by
 * the refresh. Keyed by tile so the world can grow neighborhood by
 * neighborhood. Shared by every visitor: the city is the city. */
export const worldSnapshots = sqliteTable("world_snapshots", {
  areaId: text("area_id").primaryKey(),
  /** Compact JSON: buildings, roads and named places in local meters. */
  payload: text("payload").notNull(),
  /** Which OSM endpoint answered ("overpass" or "osm-api"). */
  source: text("source").notNull(),
  /** The map data's own base time (ISO), when the endpoint reports one. */
  osmTimestamp: text("osm_timestamp"),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

/** Landmarks a player has walked to in person. On a public URL each
 * anonymous browser player keeps their own list. */
export const discoveries = sqliteTable(
  "discoveries",
  {
    playerId: text("player_id").notNull(),
    landmark: text("landmark").notNull(),
    foundAt: integer("found_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.landmark] })],
);

/** A sandbox player's durable progress: health, lives, score, cash, wanted
 * level, achievements, unlocks, inventory and counters. One row per
 * anonymous browser player, replaced in place; resetting the game deletes
 * it with that player's discoveries. */
export const playerProgress = sqliteTable("player_progress", {
  id: text("id").primaryKey(),
  payload: text("payload").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Refresh bookkeeping: when the map data was last pulled and whether the
 * last pull worked, plus the daily scheduler's own record. */
export const refreshState = sqliteTable("refresh_state", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
  lastSuccessAt: integer("last_success_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
});

/** Player reports that a place looks wrong (accuracy Phase 4).
 * No personal data: the place, the archetype the game resolved
 * it to with its reasons[], an optional short note, and where
 * the player stood in game metres. Folded into the offline
 * audit worklist; exported as CSV by the owner. */
export const placeReports = sqliteTable("place_reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  placeId: text("place_id").notNull(),
  placeName: text("place_name").notNull(),
  kind: text("kind").notNull(),
  archetype: text("archetype").notNull(),
  /** JSON array of resolution reasons at report time. */
  reasons: text("reasons").notNull(),
  category: text("category", {
    enum: ["wrong_kind", "door", "looks_wrong", "name_hours", "other"],
  }).notNull(),
  note: text("note"),
  playerX: real("player_x").notNull(),
  playerZ: real("player_z").notNull(),
  placeX: real("place_x"),
  placeZ: real("place_z"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
