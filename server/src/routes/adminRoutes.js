import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/requireAuth.js";
import { saveStore, store } from "../data/store.js";
import { publicUser } from "../utils/security.js";
import { refreshAllSpots } from "../services/weatherMonitor.js";

const router = Router();
router.use(requireAuth, requireAdmin);

function parseBoundary(value, label) {
  if (value === undefined) return null;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return { error: `${label} doit etre une date valide au format ISO.` };
  }
  return Date.parse(value);
}

function activeAdminCount() {
  return store.users.filter((user) => user.role === "admin" && user.status === "active").length;
}

function finishActiveSessions(userId, timestamp) {
  for (const session of store.surfSessions) {
    if (session.userId === userId && session.endedAt === null) {
      session.endedAt = timestamp;
      session.durationSeconds = Math.max(0, Math.floor((Date.parse(timestamp) - Date.parse(session.startedAt)) / 1000));
      session.updatedAt = timestamp;
    }
  }
}

router.get("/users", (req, res) => {
  const statusFilter = typeof req.query.status === "string" ? req.query.status : "all";
  if (!new Set(["all", "active", "suspended"]).has(statusFilter)) {
    return res.status(400).json({ success: false, message: "status accepte : all, active ou suspended." });
  }

  const users = store.users
    .filter((user) => statusFilter === "all" || user.status === statusFilter)
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((user) => ({
      ...publicUser(user),
      sessionsCount: store.surfSessions.filter((session) => session.userId === user.id).length,
      lastSession: store.surfSessions
        .filter((session) => session.userId === user.id)
        .reduce((latest, session) => !latest || Date.parse(session.startedAt) > Date.parse(latest) ? session.startedAt : latest, null),
      currentlySurfing: store.surfSessions.some((session) => session.userId === user.id && session.endedAt === null)
    }));

  res.status(200).json({ success: true, users });
});

router.patch("/users/:userId/status", (req, res) => {
  const user = store.users.find((entry) => entry.id === req.params.userId);
  if (!user) {
    return res.status(404).json({ success: false, message: "Utilisateur introuvable." });
  }

  const { status } = req.body;
  if (status !== "active" && status !== "suspended") {
    return res.status(400).json({ success: false, message: "status doit etre active ou suspended." });
  }
  if (user.id === req.user.id && status === "suspended") {
    return res.status(400).json({ success: false, message: "Vous ne pouvez pas suspendre votre propre compte." });
  }
  if (user.role === "admin" && user.status === "active" && status === "suspended" && activeAdminCount() <= 1) {
    return res.status(409).json({ success: false, message: "Il doit rester au moins un administrateur actif." });
  }

  user.status = status;
  user.updatedAt = new Date().toISOString();
  if (status === "suspended") {
    store.authSessions = store.authSessions.filter((session) => session.userId !== user.id);
    finishActiveSessions(user.id, user.updatedAt);
  }
  saveStore();
  res.status(200).json({ success: true, user: publicUser(user) });
});

router.delete("/users/:userId", (req, res) => {
  const user = store.users.find((entry) => entry.id === req.params.userId);
  if (!user) {
    return res.status(404).json({ success: false, message: "Utilisateur introuvable." });
  }
  if (user.id === req.user.id) {
    return res.status(400).json({ success: false, message: "Vous ne pouvez pas supprimer votre propre compte administrateur." });
  }
  if (user.role === "admin" && user.status === "active" && activeAdminCount() <= 1) {
    return res.status(409).json({ success: false, message: "Il doit rester au moins un administrateur actif." });
  }

  store.authSessions = store.authSessions.filter((session) => session.userId !== user.id);
  store.surfSessions = store.surfSessions.filter((session) => session.userId !== user.id);
  store.weatherAlerts = store.weatherAlerts.filter((alert) => alert.userId !== user.id);
  store.reports = store.reports.filter((report) => report.userId !== user.id);
  store.oauthAccounts = store.oauthAccounts.filter((account) => account.userId !== user.id);
  store.oauthExchangeCodes = store.oauthExchangeCodes.filter((code) => code.userId !== user.id);
  store.passwordResetTokens = store.passwordResetTokens.filter((token) => token.userId !== user.id);
  store.users = store.users.filter((entry) => entry.id !== user.id);
  saveStore();
  res.status(200).json({ success: true, message: "Utilisateur et ses sessions de surf supprimes." });
});

router.get("/dashboard", (req, res) => {
  const from = parseBoundary(req.query.from, "from");
  const to = parseBoundary(req.query.to, "to");
  if (from && from.error) return res.status(400).json({ success: false, message: from.error });
  if (to && to.error) return res.status(400).json({ success: false, message: to.error });
  if (from !== null && to !== null && from > to) {
    return res.status(400).json({ success: false, message: "from doit etre anterieur ou egal a to." });
  }

  const userSurfers = store.users.filter((user) => user.role === "user");
  const filteredSessions = store.surfSessions.filter((session) => {
    const startedAt = Date.parse(session.startedAt);
    return (from === null || startedAt >= from) && (to === null || startedAt <= to);
  });
  const completedSessions = filteredSessions.filter((session) => session.endedAt !== null);
  const totalDurationSeconds = completedSessions.reduce((total, session) => total + (session.durationSeconds || 0), 0);
  const surferIds = new Set(userSurfers.map((user) => user.id));
  const currentUserIds = new Set(
    store.surfSessions
      .filter((session) => session.endedAt === null && surferIds.has(session.userId))
      .map((session) => session.userId)
  );
  const surfSessionsBySpot = store.spots.map((spot) => {
    const sessions = filteredSessions.filter((session) =>
      session.spotId === spot.id || (!session.spotId && session.spot === spot.name && session.city === spot.city)
    );
    const finished = sessions.filter((session) => session.endedAt !== null);
    return {
      spotId: spot.id,
      name: spot.name,
      city: spot.city,
      isActive: spot.isActive !== false,
      safetyStatus: spot.conditions?.safetyStatus || "unknown",
      weatherCode: spot.conditions?.weatherCode ?? null,
      stormExpectedAt: spot.conditions?.stormExpectedAt ?? null,
      weatherUpdatedAt: spot.conditions?.fetchedAt ?? null,
      sessionsCount: sessions.length,
      activeSessions: sessions.filter((session) => session.endedAt === null).length,
      completedDurationSeconds: finished.reduce((total, session) => total + (session.durationSeconds || 0), 0)
    };
  });

  res.status(200).json({
    success: true,
    period: {
      from: from === null ? null : new Date(from).toISOString(),
      to: to === null ? null : new Date(to).toISOString()
    },
    users: {
      totalSurfers: userSurfers.length,
      activeSurfers: userSurfers.filter((user) => user.status === "active").length,
      suspendedSurfers: userSurfers.filter((user) => user.status === "suspended").length,
      currentlySurfing: currentUserIds.size
    },
    sessions: {
      total: filteredSessions.length,
      completed: completedSessions.length,
      inProgress: filteredSessions.length - completedSessions.length,
      totalDurationSeconds,
      averageDurationSeconds: completedSessions.length ? Math.round(totalDurationSeconds / completedSessions.length) : 0
    },
    spots: {
      total: store.spots.filter((spot) => spot.isActive !== false).length,
      safetyStatusCounts: store.spots.filter((spot) => spot.isActive !== false).reduce((counts, spot) => {
        const status = spot.conditions?.safetyStatus || "unknown";
        counts[status] = (counts[status] || 0) + 1;
        return counts;
      }, {}),
      surfSessionsBySpot
    },
    pollutionReports: {
      integrated: true,
      total: store.reports.length,
      new: store.reports.filter((report) => report.status === "new").length,
      reviewing: store.reports.filter((report) => report.status === "reviewing").length,
      resolved: store.reports.filter((report) => report.status === "resolved").length
    }
  });
});

router.post("/weather/refresh", async (req, res) => {
  const result = await refreshAllSpots();
  res.status(200).json({ success: true, ...result });
});

export default router;
