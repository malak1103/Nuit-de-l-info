import { randomUUID } from "node:crypto";
import { Router } from "express";
import { saveStore, store } from "../data/store.js";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  createAuthSession,
  hashPassword,
  hashToken,
  passwordMatches,
  publicUser
} from "../utils/security.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

router.post("/register", async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const email = normalizeEmail(req.body.email);
  const password = req.body.password;

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ success: false, message: "Le nom doit contenir entre 2 et 80 caracteres." });
  }
  if (!emailPattern.test(email) || email.length > 254) {
    return res.status(400).json({ success: false, message: "Adresse e-mail invalide." });
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Le mot de passe doit contenir entre 8 et 128 caracteres." });
  }
  if (store.users.some((user) => user.email === email)) {
    return res.status(409).json({ success: false, message: "Cette adresse e-mail est deja utilisee." });
  }

  const now = new Date().toISOString();
  const credentials = await hashPassword(password);
  if (store.users.some((user) => user.email === email)) {
    return res.status(409).json({ success: false, message: "Cette adresse e-mail est deja utilisee." });
  }
  const user = {
    id: randomUUID(),
    name,
    email,
    role: "user",
    status: "active",
    homeSpot: "",
    surfLevel: "",
    ...credentials,
    createdAt: now,
    updatedAt: now
  };

  store.users.push(user);
  const authSession = createAuthSession(user.id);
  res.status(201).json({
    success: true,
    user: publicUser(user),
    accessToken: authSession.token,
    expiresAt: authSession.expiresAt
  });
});

router.post("/login", async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = req.body.password;
  const user = store.users.find((entry) => entry.email === email);

  if (!user || typeof password !== "string" || password.length > 128 || !(await passwordMatches(password, user))) {
    return res.status(401).json({ success: false, message: "E-mail ou mot de passe incorrect." });
  }
  if (user.status !== "active") {
    return res.status(403).json({ success: false, message: "Ce compte est suspendu." });
  }

  const authSession = createAuthSession(user.id);
  res.status(200).json({
    success: true,
    user: publicUser(user),
    accessToken: authSession.token,
    expiresAt: authSession.expiresAt
  });
});

router.post("/logout", requireAuth, (req, res) => {
  const tokenHash = hashToken(req.authToken);
  store.authSessions = store.authSessions.filter((session) => session.tokenHash !== tokenHash);
  saveStore();
  res.status(200).json({ success: true, message: "Deconnexion effectuee." });
});

export default router;
