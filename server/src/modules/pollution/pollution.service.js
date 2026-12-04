import { randomUUID } from "node:crypto";
import { database } from "../../database/database.js";

export const POLLUTION_STATUSES = Object.freeze(["nouveau", "en_cours", "traite", "rejete"]);
export const POLLUTION_TYPES = Object.freeze(["dechet", "chimique", "bacteriologique", "autre"]);

function validationError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

export function createPollutionReport(input = {}) {
  const spotId = typeof input.spotId === "string" ? input.spotId.trim() : "";
  const type = typeof input.type === "string" ? input.type.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";

  if (!spotId || !type || !description) {
    throw validationError("spotId, type et description sont obligatoires.");
  }
  if (!POLLUTION_TYPES.includes(type)) {
    throw validationError(`type invalide. Valeurs acceptées : ${POLLUTION_TYPES.join(", ")}.`);
  }
  if (description.length > 2000) throw validationError("description ne peut pas dépasser 2000 caractères.");

  const latitude = input.latitude ?? null;
  const longitude = input.longitude ?? null;
  const city = typeof input.city === "string" ? input.city.trim() : null;
  const observedAt = input.observedAt ?? new Date().toISOString();

  for (const coordinate of ["latitude", "longitude"]) {
    const value = coordinate === "latitude" ? latitude : longitude;
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
      throw validationError(`${coordinate} doit être un nombre fini.`);
    }
  }
  if (typeof observedAt !== "string" || Number.isNaN(Date.parse(observedAt))) {
    throw validationError("observedAt doit être une date valide.");
  }

  const report = {
    id: randomUUID(), spotId, type, description, latitude, longitude, city,
    observedAt, status: "nouveau", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  database.prepare(`
    INSERT INTO pollution_reports
      (id, spot_id, type, description, latitude, longitude, city, observed_at, status, created_at, updated_at)
    VALUES
      (@id, @spotId, @type, @description, @latitude, @longitude, @city, @observedAt, @status, @createdAt, @updatedAt)
  `).run(report);
  return report;
}

export function listPollutionReports({ spotId, status } = {}) {
  if (status && !POLLUTION_STATUSES.includes(status)) throw validationError("Statut invalide.");
  const conditions = [];
  const params = {};
  if (spotId) {
    conditions.push("spot_id = @spotId");
    params.spotId = spotId;
  }
  if (status) {
    conditions.push("status = @status");
    params.status = status;
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return database.prepare(`
    SELECT id, spot_id AS spotId, type, description, latitude, longitude, city,
      observed_at AS observedAt, status, created_at AS createdAt, updated_at AS updatedAt
    FROM pollution_reports ${where}
    ORDER BY created_at DESC
  `).all(params);
}

export function getPollutionReport(id) {
  return database.prepare(`
    SELECT id, spot_id AS spotId, type, description, latitude, longitude, city,
      observed_at AS observedAt, status, created_at AS createdAt, updated_at AS updatedAt
    FROM pollution_reports WHERE id = ?
  `).get(id) ?? null;
}

export function updatePollutionStatus(id, status) {
  if (!POLLUTION_STATUSES.includes(status)) throw validationError(`status invalide. Valeurs acceptées : ${POLLUTION_STATUSES.join(", ")}.`);
  const updatedAt = new Date().toISOString();
  const result = database.prepare(`
    UPDATE pollution_reports SET status = ?, updated_at = ? WHERE id = ?
  `).run(status, updatedAt, id);
  return result.changes === 0 ? null : getPollutionReport(id);
}

export function deletePollutionReport(id) {
  const result = database.prepare("DELETE FROM pollution_reports WHERE id = ?").run(id);
  return result.changes > 0;
}

export function clearPollutionReports() {
  database.exec("DELETE FROM pollution_reports");
}
