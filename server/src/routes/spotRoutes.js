import { randomUUID } from "node:crypto";
import { Router } from "express";
import { saveStore, store } from "../data/store.js";
import { requireAdmin, requireAuth } from "../middleware/requireAuth.js";
import { getWeatherRefreshIntervalMs } from "../services/weatherMonitor.js";

const router = Router();
const tidePhases = new Set(["unknown", "low", "rising", "high", "falling"]);
const safetyStatuses = new Set(["unknown", "safe", "caution", "dangerous"]);
const numericConditions = {
  waveHeightMeters: { min: 0, max: 30 },
  waveDirectionDegrees: { min: 0, max: 360 },
  wavePeriodSeconds: { min: 0, max: 40 },
  windSpeedKmh: { min: 0, max: 300 },
  windGustKmh: { min: 0, max: 400 },
  windDirectionDegrees: { min: 0, max: 360 },
  seaLevelHeightMetersMsl: { min: -20, max: 20 },
  seaSurfaceTemperatureCelsius: { min: -5, max: 50 },
  precipitationMm: { min: 0, max: 1000 }
};
const textConditions = new Set(["waveDirection", "windDirection"]);

function publicSpot(spot) {
  const { id, name, city, description, latitude, longitude, category, imageUrl, conditions, createdAt, updatedAt } = spot;
  return { id, name, city, description, latitude, longitude, category, imageUrl, conditions, createdAt, updatedAt };
}

function validImageUrl(value) {
  if (typeof value !== "string" || value.length > 1_500_000) return false;
  if (value === "") return true;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function findActiveSpot(spotId) {
  return store.spots.find((spot) => spot.id === spotId && spot.isActive !== false);
}

function hasDuplicate(name, city, exceptId = null) {
  const normalizedName = name.trim().toLocaleLowerCase();
  const normalizedCity = city.trim().toLocaleLowerCase();
  return store.spots.some((spot) =>
    spot.id !== exceptId && spot.isActive !== false &&
    spot.name.trim().toLocaleLowerCase() === normalizedName &&
    spot.city.trim().toLocaleLowerCase() === normalizedCity
  );
}

function parseCoordinates(latitude, longitude) {
  if (latitude === undefined && longitude === undefined) {
    return { latitude: null, longitude: null };
  }
  if (latitude === null && longitude === null) {
    return { latitude: null, longitude: null };
  }
  if (typeof latitude !== "number" || latitude < -90 || latitude > 90 ||
      typeof longitude !== "number" || longitude < -180 || longitude > 180) {
    return null;
  }
  return { latitude, longitude };
}

router.get("/", (req, res) => {
  const city = typeof req.query.city === "string" ? req.query.city.trim().toLocaleLowerCase() : "";
  const query = typeof req.query.q === "string" ? req.query.q.trim().toLocaleLowerCase() : "";
  const spots = store.spots
    .filter((spot) => spot.isActive !== false)
    .filter((spot) => !city || spot.city.toLocaleLowerCase() === city)
    .filter((spot) => !query || `${spot.name} ${spot.city} ${spot.description}`.toLocaleLowerCase().includes(query))
    .sort((left, right) => left.city.localeCompare(right.city) || left.name.localeCompare(right.name))
    .map(publicSpot);
  res.status(200).json({ success: true, spots });
});

router.get("/:spotId/weather", (req, res) => {
  const spot = findActiveSpot(req.params.spotId);
  if (!spot) {
    return res.status(404).json({ success: false, message: "Spot introuvable." });
  }
  const conditions = spot.conditions?.source === "open-meteo" ? spot.conditions : null;
  if (!conditions) {
    return res.status(200).json({
      success: true,
      available: false,
      reason: Number.isFinite(spot.latitude) && Number.isFinite(spot.longitude)
        ? "Les premieres donnees meteo n'ont pas encore ete recuperees."
        : "Ce spot doit avoir des coordonnees pour recuperer la meteo."
    });
  }

  const fetchedAt = Date.parse(conditions.fetchedAt);
  const staleAfterMs = getWeatherRefreshIntervalMs() * 2;
  res.status(200).json({
    success: true,
    available: true,
    stale: !Number.isFinite(fetchedAt) || Date.now() - fetchedAt > staleAfterMs,
    nextRefreshAt: Number.isFinite(fetchedAt) ? new Date(fetchedAt + getWeatherRefreshIntervalMs()).toISOString() : null,
    provider: "Open-Meteo",
    attribution: "Donnees meteo Open-Meteo et modeles sources. https://open-meteo.com/",
    conditions
  });
});

router.get("/:spotId", (req, res) => {
  const spot = findActiveSpot(req.params.spotId);
  if (!spot) {
    return res.status(404).json({ success: false, message: "Spot introuvable." });
  }
  res.status(200).json({ success: true, spot: publicSpot(spot) });
});

router.use(requireAuth, requireAdmin);

router.post("/", (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const city = typeof req.body.city === "string" ? req.body.city.trim() : "";
  const description = req.body.description === undefined ? "" : req.body.description;
  const category = typeof req.body.category === "string" ? req.body.category.trim() : "";
  const imageUrl = req.body.imageUrl === undefined ? "" : req.body.imageUrl;
  const coordinates = parseCoordinates(req.body.latitude, req.body.longitude);

  if (name.length < 2 || name.length > 100 || city.length < 2 || city.length > 100) {
    return res.status(400).json({ success: false, message: "Le nom et la ville doivent contenir entre 2 et 100 caracteres." });
  }
  if (typeof description !== "string" || description.trim().length > 500) {
    return res.status(400).json({ success: false, message: "La description doit contenir au maximum 500 caracteres." });
  }
  if (category.length > 80 || !validImageUrl(imageUrl)) {
    return res.status(400).json({ success: false, message: "Categorie ou image invalide (image limitee a 1,5 Mo)." });
  }
  if (!coordinates) {
    return res.status(400).json({ success: false, message: "Coordonnees invalides. Indiquez une latitude et une longitude valides." });
  }
  if (hasDuplicate(name, city)) {
    return res.status(409).json({ success: false, message: "Ce spot existe deja dans cette ville." });
  }

  const now = new Date().toISOString();
  const spot = {
    id: randomUUID(),
    name,
    city,
    description: description.trim(),
    ...coordinates,
    category,
    imageUrl,
    conditions: null,
    isActive: true,
    createdAt: now,
    updatedAt: now
  };
  store.spots.push(spot);
  saveStore();
  res.status(201).json({ success: true, spot: publicSpot(spot) });
});

router.patch("/:spotId/conditions", (req, res) => {
  const spot = findActiveSpot(req.params.spotId);
  if (!spot) {
    return res.status(404).json({ success: false, message: "Spot introuvable." });
  }

  const allowedFields = new Set([
    ...Object.keys(numericConditions),
    ...textConditions,
    "tidePhase",
    "safetyStatus",
    "observedAt"
  ]);
  const fields = Object.keys(req.body);
  if (fields.length === 0 || fields.some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ success: false, message: "Fournissez au moins un champ de conditions reconnu." });
  }

  const conditions = { ...(spot.conditions || {}) };
  for (const [field, range] of Object.entries(numericConditions)) {
    if (!Object.hasOwn(req.body, field)) continue;
    const value = req.body[field];
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < range.min || value > range.max)) {
      return res.status(400).json({ success: false, message: `${field} doit etre compris entre ${range.min} et ${range.max}.` });
    }
    conditions[field] = value;
  }
  for (const field of textConditions) {
    if (!Object.hasOwn(req.body, field)) continue;
    const value = req.body[field];
    if (value !== null && (typeof value !== "string" || value.trim().length > 40)) {
      return res.status(400).json({ success: false, message: `${field} doit contenir au maximum 40 caracteres.` });
    }
    conditions[field] = value === null ? null : value.trim();
  }
  if (Object.hasOwn(req.body, "tidePhase")) {
    const value = req.body.tidePhase;
    if (value !== null && (typeof value !== "string" || !tidePhases.has(value))) {
      return res.status(400).json({ success: false, message: "tidePhase accepte : unknown, low, rising, high ou falling." });
    }
    conditions.tidePhase = value;
  }
  if (Object.hasOwn(req.body, "safetyStatus")) {
    const value = req.body.safetyStatus;
    if (value !== null && (typeof value !== "string" || !safetyStatuses.has(value))) {
      return res.status(400).json({ success: false, message: "safetyStatus accepte : unknown, safe, caution ou dangerous." });
    }
    conditions.safetyStatus = value;
  }
  if (Object.hasOwn(req.body, "observedAt")) {
    const value = req.body.observedAt;
    const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(timestamp) || timestamp > Date.now()) {
      return res.status(400).json({ success: false, message: "observedAt doit etre une date valide qui n'est pas dans le futur." });
    }
    conditions.observedAt = new Date(timestamp).toISOString();
  } else {
    conditions.observedAt = new Date().toISOString();
  }

  spot.conditions = conditions;
  spot.conditions.source = "manual";
  spot.updatedAt = new Date().toISOString();
  saveStore();
  res.status(200).json({ success: true, spot: publicSpot(spot) });
});

router.patch("/:spotId", (req, res) => {
  const spot = findActiveSpot(req.params.spotId);
  if (!spot) {
    return res.status(404).json({ success: false, message: "Spot introuvable." });
  }
  const allowedFields = new Set(["name", "city", "description", "latitude", "longitude", "category", "imageUrl"]);
  const fields = Object.keys(req.body);
  if (fields.length === 0 || fields.some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ success: false, message: "Fournissez un ou plusieurs champs de spot autorises." });
  }

  const nextName = Object.hasOwn(req.body, "name") ? req.body.name : spot.name;
  const nextCity = Object.hasOwn(req.body, "city") ? req.body.city : spot.city;
  if (typeof nextName !== "string" || nextName.trim().length < 2 || nextName.trim().length > 100 ||
      typeof nextCity !== "string" || nextCity.trim().length < 2 || nextCity.trim().length > 100) {
    return res.status(400).json({ success: false, message: "Le nom et la ville doivent contenir entre 2 et 100 caracteres." });
  }
  if (hasDuplicate(nextName, nextCity, spot.id)) {
    return res.status(409).json({ success: false, message: "Ce spot existe deja dans cette ville." });
  }

  const updates = { name: nextName.trim(), city: nextCity.trim() };
  if (Object.hasOwn(req.body, "description")) {
    if (typeof req.body.description !== "string" || req.body.description.trim().length > 500) {
      return res.status(400).json({ success: false, message: "La description doit contenir au maximum 500 caracteres." });
    }
    updates.description = req.body.description.trim();
  }
  if (Object.hasOwn(req.body, "category")) {
    if (typeof req.body.category !== "string" || req.body.category.trim().length > 80) {
      return res.status(400).json({ success: false, message: "Categorie invalide." });
    }
    updates.category = req.body.category.trim();
  }
  if (Object.hasOwn(req.body, "imageUrl")) {
    if (!validImageUrl(req.body.imageUrl)) {
      return res.status(400).json({ success: false, message: "Image invalide (URL HTTPS ou image PNG, JPEG ou WebP de moins de 1,5 Mo)." });
    }
    updates.imageUrl = req.body.imageUrl;
  }
  if (Object.hasOwn(req.body, "latitude") || Object.hasOwn(req.body, "longitude")) {
    const coordinates = parseCoordinates(
      Object.hasOwn(req.body, "latitude") ? req.body.latitude : spot.latitude,
      Object.hasOwn(req.body, "longitude") ? req.body.longitude : spot.longitude
    );
    if (!coordinates) {
      return res.status(400).json({ success: false, message: "Coordonnees invalides." });
    }
    Object.assign(updates, coordinates);
  }

  Object.assign(spot, updates, { updatedAt: new Date().toISOString() });
  saveStore();
  res.status(200).json({ success: true, spot: publicSpot(spot) });
});

router.delete("/:spotId", (req, res) => {
  const spot = findActiveSpot(req.params.spotId);
  if (!spot) {
    return res.status(404).json({ success: false, message: "Spot introuvable." });
  }

  spot.isActive = false;
  spot.updatedAt = new Date().toISOString();
  saveStore();
  res.status(200).json({ success: true, message: "Spot archive. Les sessions existantes conservent leur reference." });
});

export default router;
