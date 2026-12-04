import { randomUUID } from "node:crypto";
import { Router } from "express";
import { requireAdmin, requireAuth } from "../middleware/requireAuth.js";
import { saveStore, store } from "../data/store.js";

const router = Router();
const categories = new Set(["Clean Spot", "Pollution", "Water quality", "Other"]);
const statuses = new Set(["new", "reviewing", "resolved", "dismissed"]);

function publicReport(report) {
  return {
    id: report.id,
    spot: report.spot,
    category: report.category,
    description: report.description,
    status: report.status,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt
  };
}

router.post("/", requireAuth, (req, res) => {
  const spot = typeof req.body.spot === "string" ? req.body.spot.trim() : "";
  const category = req.body.category;
  const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
  if (spot.length < 2 || spot.length > 120) {
    return res.status(400).json({ success: false, message: "Indiquez un lieu entre 2 et 120 caracteres." });
  }
  if (!categories.has(category)) {
    return res.status(400).json({ success: false, message: "Categorie de signalement invalide." });
  }
  if (description.length < 10 || description.length > 2000) {
    return res.status(400).json({ success: false, message: "La description doit contenir entre 10 et 2000 caracteres." });
  }

  const now = new Date().toISOString();
  const report = {
    id: randomUUID(), userId: req.user.id, spot, category, description,
    status: "new", createdAt: now, updatedAt: now
  };
  store.reports.push(report);
  saveStore();
  res.status(201).json({ success: true, report: publicReport(report) });
});

router.get("/", requireAuth, (req, res) => {
  const reports = store.reports
    .filter((report) => report.userId === req.user.id)
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .map(publicReport);
  res.status(200).json({ success: true, reports });
});

router.get("/admin", requireAuth, requireAdmin, (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().toLocaleLowerCase() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "all";
  if (status !== "all" && !statuses.has(status)) {
    return res.status(400).json({ success: false, message: "Statut de signalement invalide." });
  }
  const reports = store.reports
    .filter((report) => status === "all" || report.status === status)
    .filter((report) => {
      const user = store.users.find((entry) => entry.id === report.userId);
      return !query || `${report.spot} ${report.category} ${report.description} ${user?.name || ""}`.toLocaleLowerCase().includes(query);
    })
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .map((report) => ({
      ...publicReport(report),
      reporter: store.users.find((user) => user.id === report.userId)?.name || "Deleted account"
    }));
  res.status(200).json({ success: true, reports });
});

router.patch("/admin/:reportId", requireAuth, requireAdmin, (req, res) => {
  const report = store.reports.find((item) => item.id === req.params.reportId);
  if (!report) return res.status(404).json({ success: false, message: "Signalement introuvable." });
  if (!statuses.has(req.body.status)) {
    return res.status(400).json({ success: false, message: "Statut accepte : new, reviewing, resolved ou dismissed." });
  }
  report.status = req.body.status;
  report.updatedAt = new Date().toISOString();
  saveStore();
  res.status(200).json({ success: true, report: publicReport(report) });
});

export default router;
