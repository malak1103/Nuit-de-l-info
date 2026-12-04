import { Router } from "express";
import { saveStore, store } from "../data/store.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();
router.use(requireAuth);

router.get("/", (req, res) => {
  const unreadOnly = req.query.unread === "true";
  const notifications = store.weatherAlerts
    .filter((alert) => alert.userId === req.user.id)
    .filter((alert) => !unreadOnly || alert.readAt === null)
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  res.status(200).json({ success: true, notifications });
});

router.patch("/:notificationId/read", (req, res) => {
  const notification = store.weatherAlerts.find((alert) =>
    alert.id === req.params.notificationId && alert.userId === req.user.id
  );
  if (!notification) {
    return res.status(404).json({ success: false, message: "Notification introuvable." });
  }
  notification.readAt = notification.readAt || new Date().toISOString();
  saveStore();
  res.status(200).json({ success: true, notification });
});

export default router;
