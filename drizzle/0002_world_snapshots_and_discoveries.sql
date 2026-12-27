DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE world_snapshots (
  area_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  source TEXT NOT NULL,
  osm_timestamp TEXT,
  fetched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE discoveries (
  landmark TEXT PRIMARY KEY,
  found_at INTEGER NOT NULL
);
