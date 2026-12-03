import { randomUUID } from "node:crypto";
import { Router } from "express";
import { saveStore, store } from "../data/store.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { createThunderstormAlertsForSpot } from "../services/weatherMonitor.js";
import { sendToUser } from "../services/realtimeHub.js";

const router = Router();
router.use(requireAuth);

function parseDate(value) {
  if (typeof value !== "string") {
    return null;
  }
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}

function publicSurfSession(session) {
  const {
    id,
    spotId,
    spot,
    city,
    startedAt,
    endedAt,
    durationSeconds,
    createdAt,
    updatedAt
  } = session;
  return {
    id,
    spotId: spotId ?? null,
    spot,
    city,
    startedAt,
    endedAt,
    durationSeconds,
    durationMinutes: durationSeconds === null ? null : Math.floor(durationSeconds / 60),
    createdAt,
    updatedAt
  };
}

function findOwnedSession(userId, sessionId) {
  return store.surfSessions.find((session) => session.id === sessionId && session.userId === userId);
}

router.post("/", (req, res) => {
  const { spotId, spot, city = "", startedAt } = req.body;
  const linkedSpot = spotId ? store.spots.find((entry) => entry.id === spotId && entry.isActive !== false) : null;
  if (spotId && !linkedSpot) {
    return res.status(404).json({ success: false, message: "Spot introuvable ou archive." });
  }
  const selectedSpotName = linkedSpot ? linkedSpot.name : spot;
  if (typeof selectedSpotName !== "string" || selectedSpotName.trim().length < 1 || selectedSpotName.trim().length > 120) {
    return res.status(400).json({ success: false, message: "Le spot est obligatoire (120 caracteres maximum)." });
  }
  if (!linkedSpot && (typeof city !== "string" || city.trim().length > 100)) {
    return res.status(400).json({ success: false, message: "La ville doit contenir au maximum 100 caracteres." });
  }

  const activeSession = store.surfSessions.find((session) => session.userId === req.user.id && session.endedAt === null);
  if (activeSession) {
    return res.status(409).json({ success: false, message: "Terminez votre session en cours avant d'en demarrer une autre." });
  }

  const normalizedStart = startedAt === undefined ? new Date().toISOString() : parseDate(startedAt);
  if (!normalizedStart) {
    return res.status(400).json({ success: false, message: "Date de debut invalide. Utilisez une date ISO, par exemple 2026-12-03T09:30:00Z." });
  }
  if (Date.parse(normalizedStart) > Date.now()) {
    return res.status(400).json({ success: false, message: "La date de debut ne peut pas etre dans le futur." });
  }

  const now = new Date().toISOString();
  const session = {
    id: randomUUID(),
    userId: req.user.id,
    spotId: linkedSpot ? linkedSpot.id : null,
    spot: selectedSpotName.trim(),
    city: linkedSpot ? linkedSpot.city : city.trim(),
    startedAt: normalizedStart,
    endedAt: null,
    durationSeconds: null,
    createdAt: now,
    updatedAt: now
  };
  store.surfSessions.push(session);
  const alerts = linkedSpot?.conditions?.source === "open-meteo"
    ? createThunderstormAlertsForSpot(linkedSpot, linkedSpot.conditions, now)
    : [];
  saveStore();
  for (const alert of alerts) {
    sendToUser(alert.userId, { type: "surf-safety-alert", alert });
  }
  res.status(201).json({ success: true, session: publicSurfSession(session) });
});

router.get("/", (req, res) => {
  const sessions = store.surfSessions
    .filter((session) => session.userId === req.user.id)
    .sort((left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt))
    .map(publicSurfSession);
  res.status(200).json({ success: true, sessions });
});

router.post("/:sessionId/finish", (req, res) => {
  const session = findOwnedSession(req.user.id, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, message: "Session de surf introuvable." });
  }
  if (session.endedAt !== null) {
    return res.status(409).json({ success: false, message: "Cette session est deja terminee." });
  }

  const endedAt = new Date().toISOString();
  session.endedAt = endedAt;
  session.durationSeconds = Math.floor((Date.parse(endedAt) - Date.parse(session.startedAt)) / 1000);
  session.updatedAt = endedAt;
  saveStore();
  res.status(200).json({ success: true, session: publicSurfSession(session) });
});

router.get("/:sessionId", (req, res) => {
  const session = findOwnedSession(req.user.id, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, message: "Session de surf introuvable." });
  }
  res.status(200).json({ success: true, session: publicSurfSession(session) });
});

router.patch("/:sessionId", (req, res) => {
  const session = findOwnedSession(req.user.id, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, message: "Session de surf introuvable." });
  }

  const allowedFields = new Set(["spotId", "spot", "city", "startedAt", "endedAt"]);
  const suppliedFields = Object.keys(req.body);
  if (suppliedFields.length === 0 || suppliedFields.some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ success: false, message: "Fournissez un ou plusieurs champs autorises : spotId, spot, city, startedAt, endedAt." });
  }

  const updates = {};
  if (Object.hasOwn(req.body, "spotId")) {
    if (Object.hasOwn(req.body, "spot") || Object.hasOwn(req.body, "city")) {
      return res.status(400).json({ success: false, message: "Utilisez spotId seul pour choisir un spot du catalogue." });
    }
    const linkedSpot = store.spots.find((entry) => entry.id === req.body.spotId && entry.isActive !== false);
    if (!linkedSpot) {
      return res.status(404).json({ success: false, message: "Spot introuvable ou archive." });
    }
    updates.spotId = linkedSpot.id;
    updates.spot = linkedSpot.name;
    updates.city = linkedSpot.city;
  } else if (session.spotId && (Object.hasOwn(req.body, "spot") || Object.hasOwn(req.body, "city"))) {
    return res.status(400).json({ success: false, message: "Utilisez spotId pour modifier le spot de cette session." });
  }
  if (Object.hasOwn(req.body, "spot")) {
    if (typeof req.body.spot !== "string" || req.body.spot.trim().length < 1 || req.body.spot.trim().length > 120) {
      return res.status(400).json({ success: false, message: "Le spot est obligatoire (120 caracteres maximum)." });
    }
    updates.spot = req.body.spot.trim();
  }
  if (Object.hasOwn(req.body, "city")) {
    if (typeof req.body.city !== "string" || req.body.city.trim().length > 100) {
      return res.status(400).json({ success: false, message: "La ville doit contenir au maximum 100 caracteres." });
    }
    updates.city = req.body.city.trim();
  }
  if (Object.hasOwn(req.body, "startedAt")) {
    updates.startedAt = parseDate(req.body.startedAt);
    if (!updates.startedAt || Date.parse(updates.startedAt) > Date.now()) {
      return res.status(400).json({ success: false, message: "Date de debut invalide ou dans le futur." });
    }
  }
  if (Object.hasOwn(req.body, "endedAt")) {
    const parsedEnd = req.body.endedAt === null ? null : parseDate(req.body.endedAt);
    if ((req.body.endedAt !== null && parsedEnd === null) || (parsedEnd && Date.parse(parsedEnd) > Date.now())) {
      return res.status(400).json({ success: false, message: "Date de fin invalide ou dans le futur." });
    }
    updates.endedAt = parsedEnd;
  }

  const nextStart = updates.startedAt ?? session.startedAt;
  const nextEnd = Object.hasOwn(updates, "endedAt") ? updates.endedAt : session.endedAt;
  if (nextEnd !== null && Date.parse(nextEnd) < Date.parse(nextStart)) {
    return res.status(400).json({ success: false, message: "La fin doit etre posterieure ou egale au debut." });
  }
  if (nextEnd === null && store.surfSessions.some((other) => other.id !== session.id && other.userId === req.user.id && other.endedAt === null)) {
    return res.status(409).json({ success: false, message: "Terminez votre autre session en cours avant de rouvrir celle-ci." });
  }

  Object.assign(session, updates);
  session.durationSeconds = session.endedAt === null
    ? null
    : Math.floor((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000);
  session.updatedAt = new Date().toISOString();
  saveStore();
  res.status(200).json({ success: true, session: publicSurfSession(session) });
});

router.delete("/:sessionId", (req, res) => {
  const session = findOwnedSession(req.user.id, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, message: "Session de surf introuvable." });
  }
  store.surfSessions = store.surfSessions.filter((entry) => entry.id !== session.id);
  store.weatherAlerts = store.weatherAlerts.filter((alert) => alert.surfSessionId !== session.id);
  saveStore();
  res.status(200).json({ success: true, message: "Session de surf supprimee." });
});

export default router;
