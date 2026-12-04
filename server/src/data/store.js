import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sourceDirectory = dirname(fileURLToPath(import.meta.url));
const databasePath = resolve(
  process.env.WAVEGUARD_DATABASE_FILE || process.env.WAVEGUARD_DATA_FILE ||
    resolve(sourceDirectory, "../../data/surfsafe.sqlite")
);
const legacyJsonPath = resolve(sourceDirectory, "../../data/surfsafe.json");
const migrateLegacyJson = !existsSync(databasePath) && existsSync(legacyJsonPath);

mkdirSync(dirname(databasePath), { recursive: true });
const database = new DatabaseSync(databasePath);
database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    home_spot TEXT NOT NULL DEFAULT '',
    surf_level TEXT NOT NULL DEFAULT '',
    date_of_birth TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT '',
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);

  CREATE TABLE IF NOT EXISTS oauth_accounts (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK (provider IN ('google', 'facebook')),
    subject TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE (provider, subject)
  );

  CREATE TABLE IF NOT EXISTS oauth_exchange_codes (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS spots (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    latitude REAL,
    longitude REAL,
    category TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    conditions_json TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_spots_active_name_city
    ON spots(name COLLATE NOCASE, city COLLATE NOCASE) WHERE is_active = 1;

  CREATE TABLE IF NOT EXISTS surf_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    spot_id TEXT REFERENCES spots(id) ON DELETE SET NULL,
    spot TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    duration_seconds INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (ended_at IS NULL OR duration_seconds IS NOT NULL)
  );
  CREATE INDEX IF NOT EXISTS idx_surf_sessions_user_started ON surf_sessions(user_id, started_at);
  CREATE INDEX IF NOT EXISTS idx_surf_sessions_spot_id ON surf_sessions(spot_id);

  CREATE TABLE IF NOT EXISTS weather_alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    surf_session_id TEXT NOT NULL REFERENCES surf_sessions(id) ON DELETE CASCADE,
    spot_id TEXT REFERENCES spots(id) ON DELETE SET NULL,
    alert_type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    conditions_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT,
    UNIQUE (surf_session_id, alert_type)
  );
  CREATE INDEX IF NOT EXISTS idx_weather_alerts_user_created ON weather_alerts(user_id, created_at);

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    spot_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Clean Spot', 'Pollution', 'Water quality', 'Other')),
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'resolved', 'dismissed')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_reports_user_created ON reports(user_id, created_at DESC);
`);

const userColumns = new Set(database.prepare("PRAGMA table_info(users)").all().map((column) => column.name));
if (!userColumns.has("role")) {
  database.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));");
}
if (!userColumns.has("status")) {
  database.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended'));");
}
if (!userColumns.has("date_of_birth")) {
  database.exec("ALTER TABLE users ADD COLUMN date_of_birth TEXT NOT NULL DEFAULT '';");
}
if (!userColumns.has("gender")) {
  database.exec("ALTER TABLE users ADD COLUMN gender TEXT NOT NULL DEFAULT '';");
}
const spotColumns = new Set(database.prepare("PRAGMA table_info(spots)").all().map((column) => column.name));
if (!spotColumns.has("category")) {
  database.exec("ALTER TABLE spots ADD COLUMN category TEXT NOT NULL DEFAULT '';");
}
if (!spotColumns.has("image_url")) {
  database.exec("ALTER TABLE spots ADD COLUMN image_url TEXT NOT NULL DEFAULT '';");
}

function storeFromLegacyFile() {
  const parsed = JSON.parse(readFileSync(legacyJsonPath, "utf8"));
  return {
    users: Array.isArray(parsed.users) ? parsed.users.map((user) => ({
      ...user,
      role: user.role || "user",
      status: user.status || "active",
      dateOfBirth: user.dateOfBirth || "",
      gender: user.gender || ""
    })) : [],
    authSessions: Array.isArray(parsed.authSessions) ? parsed.authSessions : [],
    surfSessions: Array.isArray(parsed.surfSessions) ? parsed.surfSessions : [],
    spots: Array.isArray(parsed.spots) ? parsed.spots.map((spot) => ({
      ...spot,
      category: spot.category || "",
      imageUrl: spot.imageUrl || ""
    })) : [],
    weatherAlerts: Array.isArray(parsed.weatherAlerts) ? parsed.weatherAlerts : [],
    oauthAccounts: Array.isArray(parsed.oauthAccounts) ? parsed.oauthAccounts : [],
    oauthExchangeCodes: Array.isArray(parsed.oauthExchangeCodes) ? parsed.oauthExchangeCodes : [],
    passwordResetTokens: Array.isArray(parsed.passwordResetTokens) ? parsed.passwordResetTokens : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : []
  };
}

function storeFromDatabase() {
  return {
    users: database.prepare(`
      SELECT id, name, email, role, status, home_spot AS homeSpot, surf_level AS surfLevel,
             date_of_birth AS dateOfBirth, gender,
             password_salt AS passwordSalt, password_hash AS passwordHash,
             created_at AS createdAt, updated_at AS updatedAt
      FROM users
    `).all(),
    authSessions: database.prepare(`
      SELECT id, user_id AS userId, token_hash AS tokenHash,
             created_at AS createdAt, expires_at AS expiresAt
      FROM auth_sessions
    `).all(),
    oauthAccounts: database.prepare(`
      SELECT id, provider, subject, user_id AS userId, created_at AS createdAt
      FROM oauth_accounts
    `).all(),
    oauthExchangeCodes: database.prepare(`
      SELECT code_hash AS codeHash, user_id AS userId,
             expires_at AS expiresAt, created_at AS createdAt
      FROM oauth_exchange_codes
    `).all(),
    passwordResetTokens: database.prepare(`
      SELECT token_hash AS tokenHash, user_id AS userId,
             expires_at AS expiresAt, created_at AS createdAt
      FROM password_reset_tokens
    `).all(),
    surfSessions: database.prepare(`
      SELECT id, user_id AS userId, spot_id AS spotId, spot, city,
             started_at AS startedAt, ended_at AS endedAt,
             duration_seconds AS durationSeconds,
             created_at AS createdAt, updated_at AS updatedAt
      FROM surf_sessions
    `).all(),
    spots: database.prepare(`
      SELECT id, name, city, description, latitude, longitude, category, image_url AS imageUrl,
             conditions_json AS conditionsJson, is_active AS isActive,
             created_at AS createdAt, updated_at AS updatedAt
      FROM spots
    `).all().map((spot) => ({
      ...spot,
      conditions: spot.conditionsJson ? JSON.parse(spot.conditionsJson) : null,
      isActive: Boolean(spot.isActive)
    })),
    weatherAlerts: database.prepare(`
      SELECT id, user_id AS userId, surf_session_id AS surfSessionId, spot_id AS spotId,
             alert_type AS type, title, message, conditions_json AS conditionsJson,
             created_at AS createdAt, read_at AS readAt
      FROM weather_alerts
    `).all().map((alert) => ({
      ...alert,
      conditions: JSON.parse(alert.conditionsJson)
    })),
    reports: database.prepare(`
      SELECT id, user_id AS userId, spot_name AS spot, category, description, status,
             created_at AS createdAt, updated_at AS updatedAt
      FROM reports
      ORDER BY created_at DESC
    `).all()
  };
}

export const store = migrateLegacyJson ? storeFromLegacyFile() : storeFromDatabase();

const upsertUser = database.prepare(`
    INSERT INTO users (id, name, email, role, status, home_spot, surf_level, date_of_birth, gender, password_salt, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name, email = excluded.email, role = excluded.role, status = excluded.status,
      home_spot = excluded.home_spot, surf_level = excluded.surf_level,
      date_of_birth = excluded.date_of_birth, gender = excluded.gender,
      password_salt = excluded.password_salt, password_hash = excluded.password_hash,
      created_at = excluded.created_at, updated_at = excluded.updated_at
  `);
const upsertAuthSession = database.prepare(`
    INSERT INTO auth_sessions (id, user_id, token_hash, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id, token_hash = excluded.token_hash,
      created_at = excluded.created_at, expires_at = excluded.expires_at
  `);
const upsertOAuthAccount = database.prepare(`
    INSERT INTO oauth_accounts (id, provider, subject, user_id, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      provider = excluded.provider, subject = excluded.subject,
      user_id = excluded.user_id, created_at = excluded.created_at
  `);
const upsertOAuthExchangeCode = database.prepare(`
    INSERT INTO oauth_exchange_codes (code_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(code_hash) DO UPDATE SET
      user_id = excluded.user_id, expires_at = excluded.expires_at, created_at = excluded.created_at
  `);
const upsertPasswordResetToken = database.prepare(`
    INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(token_hash) DO UPDATE SET
      user_id = excluded.user_id, expires_at = excluded.expires_at, created_at = excluded.created_at
  `);
const upsertSpot = database.prepare(`
    INSERT INTO spots (id, name, city, description, latitude, longitude, category, image_url, conditions_json, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name, city = excluded.city, description = excluded.description,
      latitude = excluded.latitude, longitude = excluded.longitude,
      category = excluded.category, image_url = excluded.image_url, conditions_json = excluded.conditions_json,
      is_active = excluded.is_active, created_at = excluded.created_at, updated_at = excluded.updated_at
  `);
const upsertSurfSession = database.prepare(`
    INSERT INTO surf_sessions (id, user_id, spot_id, spot, city, started_at, ended_at, duration_seconds, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id, spot_id = excluded.spot_id, spot = excluded.spot, city = excluded.city,
      started_at = excluded.started_at, ended_at = excluded.ended_at,
      duration_seconds = excluded.duration_seconds, created_at = excluded.created_at, updated_at = excluded.updated_at
  `);
const upsertWeatherAlert = database.prepare(`
    INSERT INTO weather_alerts (id, user_id, surf_session_id, spot_id, alert_type, title, message, conditions_json, created_at, read_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id, surf_session_id = excluded.surf_session_id, spot_id = excluded.spot_id,
      alert_type = excluded.alert_type, title = excluded.title, message = excluded.message,
      conditions_json = excluded.conditions_json, created_at = excluded.created_at, read_at = excluded.read_at
  `);
const upsertReport = database.prepare(`
    INSERT INTO reports (id, user_id, spot_name, category, description, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id, spot_name = excluded.spot_name, category = excluded.category,
      description = excluded.description, status = excluded.status, updated_at = excluded.updated_at
  `);
const deleteAuthSession = database.prepare("DELETE FROM auth_sessions WHERE id = ?");
const deleteOAuthAccount = database.prepare("DELETE FROM oauth_accounts WHERE id = ?");
const deleteOAuthExchangeCode = database.prepare("DELETE FROM oauth_exchange_codes WHERE code_hash = ?");
const deletePasswordResetToken = database.prepare("DELETE FROM password_reset_tokens WHERE token_hash = ?");
const deleteSurfSession = database.prepare("DELETE FROM surf_sessions WHERE id = ?");
const deleteWeatherAlert = database.prepare("DELETE FROM weather_alerts WHERE id = ?");
const deleteReport = database.prepare("DELETE FROM reports WHERE id = ?");
const deleteUser = database.prepare("DELETE FROM users WHERE id = ?");

function deleteRowsMissingFromStore(tableName, storedRows, deleteStatement, keyColumn = "id", getKey = (row) => row.id) {
  const storedIds = new Set(storedRows.map(getKey));
  for (const { id } of database.prepare(`SELECT ${keyColumn} AS id FROM ${tableName}`).all()) {
    if (!storedIds.has(id)) {
      deleteStatement.run(id);
    }
  }
}

export function saveStore() {
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const user of store.users) {
      upsertUser.run(
        user.id, user.name, user.email, user.role || "user", user.status || "active",
        user.homeSpot || "", user.surfLevel || "", user.dateOfBirth || "", user.gender || "",
        user.passwordSalt, user.passwordHash,
        user.createdAt, user.updatedAt
      );
    }
    for (const spot of store.spots) {
      upsertSpot.run(
        spot.id, spot.name, spot.city, spot.description || "", spot.latitude ?? null, spot.longitude ?? null,
        spot.category || "", spot.imageUrl || "",
        spot.conditions ? JSON.stringify(spot.conditions) : null, spot.isActive === false ? 0 : 1,
        spot.createdAt, spot.updatedAt
      );
    }
    for (const session of store.authSessions) {
      upsertAuthSession.run(session.id, session.userId, session.tokenHash, session.createdAt, session.expiresAt);
    }
    for (const account of store.oauthAccounts) {
      upsertOAuthAccount.run(account.id, account.provider, account.subject, account.userId, account.createdAt);
    }
    for (const code of store.oauthExchangeCodes) {
      upsertOAuthExchangeCode.run(code.codeHash, code.userId, code.expiresAt, code.createdAt);
    }
    for (const token of store.passwordResetTokens) {
      upsertPasswordResetToken.run(token.tokenHash, token.userId, token.expiresAt, token.createdAt);
    }
    for (const session of store.surfSessions) {
      upsertSurfSession.run(
        session.id, session.userId, session.spotId ?? null, session.spot, session.city || "",
        session.startedAt, session.endedAt ?? null, session.durationSeconds ?? null,
        session.createdAt, session.updatedAt
      );
    }
    for (const alert of store.weatherAlerts) {
      upsertWeatherAlert.run(
        alert.id, alert.userId, alert.surfSessionId, alert.spotId ?? null,
        alert.type, alert.title, alert.message, JSON.stringify(alert.conditions),
        alert.createdAt, alert.readAt ?? null
      );
    }
    for (const report of store.reports) {
      upsertReport.run(report.id, report.userId, report.spot, report.category, report.description,
        report.status, report.createdAt, report.updatedAt);
    }
    deleteRowsMissingFromStore("auth_sessions", store.authSessions, deleteAuthSession);
    deleteRowsMissingFromStore("oauth_accounts", store.oauthAccounts, deleteOAuthAccount);
    deleteRowsMissingFromStore("oauth_exchange_codes", store.oauthExchangeCodes, deleteOAuthExchangeCode, "code_hash", (row) => row.codeHash);
    deleteRowsMissingFromStore("password_reset_tokens", store.passwordResetTokens, deletePasswordResetToken, "token_hash", (row) => row.tokenHash);
    deleteRowsMissingFromStore("weather_alerts", store.weatherAlerts, deleteWeatherAlert);
    deleteRowsMissingFromStore("surf_sessions", store.surfSessions, deleteSurfSession);
    deleteRowsMissingFromStore("reports", store.reports, deleteReport);
    deleteRowsMissingFromStore("users", store.users, deleteUser);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

if (migrateLegacyJson) {
  saveStore();
}
