CREATE TABLE place_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  place_id TEXT NOT NULL,
  place_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  archetype TEXT NOT NULL,
  reasons TEXT NOT NULL,
  category TEXT NOT NULL,
  note TEXT,
  player_x REAL NOT NULL,
  player_z REAL NOT NULL,
  place_x REAL,
  place_z REAL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX place_reports_created_at_idx ON place_reports (created_at);
--> statement-breakpoint
CREATE INDEX place_reports_place_idx ON place_reports (place_id, created_at);
