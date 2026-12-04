import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const serverDirectory = fileURLToPath(new URL("../../", import.meta.url));
const configuredPath = process.env.DATABASE_PATH;
const databasePath = configuredPath === ":memory:"
  ? ":memory:"
  : resolve(configuredPath || `${serverDirectory}/data/waveguard.sqlite`);

if (databasePath !== ":memory:") mkdirSync(dirname(databasePath), { recursive: true });

export const database = new DatabaseSync(databasePath);

database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS pollution_reports (
    id TEXT PRIMARY KEY,
    spot_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('dechet', 'chimique', 'bacteriologique', 'autre')),
    description TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    city TEXT,
    observed_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'nouveau'
      CHECK (status IN ('nouveau', 'en_cours', 'traite', 'rejete')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_pollution_reports_spot
    ON pollution_reports (spot_id, created_at DESC);
`);
