// SQLite, opened once. On Render DATABASE_PATH points at the persistent
// disk (see render.yaml), so the cached city and every player's progress
// survive deploys and restarts. Locally it defaults to ./data/app.db.

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import type { Ctx } from "./runtime";
import * as schema from "./schema";

const databasePath = process.env.DATABASE_PATH ?? "./data/app.db";
if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });

const sqlite = new Database(databasePath, { create: true });
// WAL lets tile reads keep flowing while a refresh writes; the busy timeout
// rides out the brief locks a big snapshot write can hold.
sqlite.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS world_snapshots (
    area_id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    source TEXT NOT NULL,
    osm_timestamp TEXT,
    fetched_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discoveries (
    player_id TEXT NOT NULL,
    landmark TEXT NOT NULL,
    found_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, landmark)
  );

  CREATE TABLE IF NOT EXISTS player_progress (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refresh_state (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    last_attempt_at INTEGER,
    last_success_at INTEGER,
    last_error TEXT
  );
`);

export const db: BunSQLiteDatabase<typeof schema> = drizzle(sqlite, { schema });

export function makeCtx(playerId: string, internal = false): Ctx {
  return {
    db: <T extends Record<string, unknown>>() => db as unknown as BunSQLiteDatabase<T>,
    playerId,
    internal,
    invalidateQueries: () => undefined,
  };
}
