import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { saveStore, store } from "../data/store.js";
import { hashPassword, passwordMatches, publicUser } from "../utils/security.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const surfLevels = new Set(["debutant", "intermediaire", "avance", "expert"]);

router.use(requireAuth);

router.get("/me", (req, res) => {
  res.status(200).json({ success: true, user: req.publicUser });
});

router.patch("/me", (req, res) => {
  const allowedFields = new Set(["name", "email", "homeSpot", "surfLevel"]);
  const suppliedFields = Object.keys(req.body);
  if (suppliedFields.length === 0 || suppliedFields.some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ success: false, message: "Fournissez un ou plusieurs champs de profil autorises." });
  }

  const updates = {};
  if (Object.hasOwn(req.body, "name")) {
    if (typeof req.body.name !== "string" || req.body.name.trim().length < 2 || req.body.name.trim().length > 80) {
      return res.status(400).json({ success: false, message: "Le nom doit contenir entre 2 et 80 caracteres." });
    }
    updates.name = req.body.name.trim();
  }
  if (Object.hasOwn(req.body, "email")) {
    if (typeof req.body.email !== "string") {
      return res.status(400).json({ success: false, message: "Adresse e-mail invalide." });
    }
    const email = req.body.email.trim().toLowerCase();
    if (email.length > 254 || !emailPattern.test(email)) {
      return res.status(400).json({ success: false, message: "Adresse e-mail invalide." });
    }
    if (store.users.some((user) => user.id !== req.user.id && user.email === email)) {
      return res.status(409).json({ success: false, message: "Cette adresse e-mail est deja utilisee." });
    }
    updates.email = email;
  }
  if (Object.hasOwn(req.body, "homeSpot")) {
    if (typeof req.body.homeSpot !== "string" || req.body.homeSpot.trim().length > 100) {
      return res.status(400).json({ success: false, message: "Le spot habituel doit contenir au maximum 100 caracteres." });
    }
    updates.homeSpot = req.body.homeSpot.trim();
  }
  if (Object.hasOwn(req.body, "surfLevel")) {
    if (typeof req.body.surfLevel !== "string" || (req.body.surfLevel !== "" && !surfLevels.has(req.body.surfLevel))) {
      return res.status(400).json({ success: false, message: "Niveau accepte : debutant, intermediaire, avance ou expert." });
    }
    updates.surfLevel = req.body.surfLevel;
  }

  Object.assign(req.user, updates, { updatedAt: new Date().toISOString() });
  saveStore();
  res.status(200).json({ success: true, user: publicUser(req.user) });
});

router.patch("/me/password", async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ success: false, message: "Indiquez le mot de passe actuel et un nouveau mot de passe de 8 a 128 caracteres." });
  }
  if (!(await passwordMatches(currentPassword, req.user))) {
    return res.status(401).json({ success: false, message: "Le mot de passe actuel est incorrect." });
  }

  Object.assign(req.user, await hashPassword(newPassword), { updatedAt: new Date().toISOString() });
  saveStore();
  res.status(200).json({ success: true, message: "Mot de passe modifie." });
});

export default router;
