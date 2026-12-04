import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import { saveStore, store } from "../data/store.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { emailServiceAvailable, sendPasswordResetEmail } from "../services/emailService.js";
import {
  consumeOAuthExchangeCode,
  finishOAuth,
  oauthFailureRedirect,
  oauthProviderAvailability,
  oauthSuccessRedirect,
  startOAuth
} from "../services/oauthService.js";
import {
  createAuthSession,
  hashPassword,
  hashToken,
  passwordMatches,
  publicUser
} from "../utils/security.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const genderOptions = new Set(["female", "male", "nonbinary", "prefer-not-to-say"]);
const RESET_TOKEN_DURATION_MS = 30 * 60 * 1000;
const RESET_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const RESET_REQUEST_LIMIT = 5;
const resetRequests = new Map();
const genericResetMessage = "If an account matches that email, a password reset link will be sent.";

function clearOAuthStateCookie(req, res) {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (/^[A-Za-z0-9_-]{20,100}$/.test(state)) {
    res.clearCookie(`waveguard_oauth_${state}`, { path: "/api/auth" });
  }
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

router.get("/providers", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.status(200).json({ success: true, providers: oauthProviderAvailability() });
});

for (const provider of ["google", "facebook"]) {
  router.get(`/${provider}`, (req, res) => {
    if (!startOAuth(provider, req, res)) {
      return res.redirect(302, oauthFailureRedirect("oauth_unavailable"));
    }
  });

  router.get(`/${provider}/callback`, async (req, res) => {
    try {
      const code = await finishOAuth(provider, req);
      clearOAuthStateCookie(req, res);
      res.redirect(302, oauthSuccessRedirect(code));
    } catch (error) {
      clearOAuthStateCookie(req, res);
      res.redirect(302, oauthFailureRedirect(error.code || "oauth_failed"));
    }
  });
}

router.post("/oauth/exchange", (req, res) => {
  const session = consumeOAuthExchangeCode(req.body.code);
  if (!session) return res.status(400).json({ success: false, message: "OAuth code expired. Please sign in again." });
  res.set("Cache-Control", "no-store");
  res.status(200).json({ success: true, ...session });
});

router.post("/forgot-password", async (req, res) => {
  if (!emailServiceAvailable()) {
    return res.status(503).json({ success: false, message: "Password reset email is not configured on this server." });
  }
  const now = Date.now();
  const requester = req.ip || "unknown";
  for (const [ip, timestamps] of resetRequests) {
    const active = timestamps.filter((timestamp) => now - timestamp < RESET_REQUEST_WINDOW_MS);
    if (active.length) resetRequests.set(ip, active);
    else resetRequests.delete(ip);
  }
  if (resetRequests.size > 10_000) resetRequests.delete(resetRequests.keys().next().value);
  const recentRequests = (resetRequests.get(requester) || []).filter((timestamp) => now - timestamp < RESET_REQUEST_WINDOW_MS);
  if (recentRequests.length >= RESET_REQUEST_LIMIT) {
    return res.status(202).json({ success: true, message: genericResetMessage });
  }
  recentRequests.push(now);
  resetRequests.set(requester, recentRequests);

  const email = normalizeEmail(req.body.email);
  if (!emailPattern.test(email) || email.length > 254) {
    return res.status(202).json({ success: true, message: genericResetMessage });
  }
  const user = store.users.find((entry) => entry.email === email && entry.status === "active");
  if (!user) return res.status(202).json({ success: true, message: genericResetMessage });

  const token = randomBytes(32).toString("hex");
  const createdAt = new Date(now).toISOString();
  store.passwordResetTokens = store.passwordResetTokens.filter((entry) =>
    entry.userId !== user.id && Date.parse(entry.expiresAt) > now
  );
  store.passwordResetTokens.push({
    tokenHash: hashToken(token), userId: user.id, createdAt,
    expiresAt: new Date(now + RESET_TOKEN_DURATION_MS).toISOString()
  });
  saveStore();

  try {
    await sendPasswordResetEmail({ email: user.email, name: user.name, token });
  } catch (error) {
    store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.tokenHash !== hashToken(token));
    saveStore();
    console.error(`Password reset delivery failed: ${error.message}`);
  }
  res.status(202).json({ success: true, message: genericResetMessage });
});

router.post("/reset-password", async (req, res) => {
  const token = typeof req.body.token === "string" ? req.body.token : "";
  const newPassword = req.body.newPassword;
  if (!/^[a-f0-9]{64}$/i.test(token) || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ success: false, message: "The reset link or new password is invalid." });
  }
  const tokenHash = hashToken(token);
  const reset = store.passwordResetTokens.find((entry) => entry.tokenHash === tokenHash);
  if (!reset || Date.parse(reset.expiresAt) <= Date.now()) {
    store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.tokenHash !== tokenHash);
    saveStore();
    return res.status(400).json({ success: false, message: "This reset link has expired or was already used." });
  }
  const user = store.users.find((entry) => entry.id === reset.userId && entry.status === "active");
  if (!user) return res.status(400).json({ success: false, message: "This reset link has expired or was already used." });

  Object.assign(user, await hashPassword(newPassword), { updatedAt: new Date().toISOString() });
  store.passwordResetTokens = store.passwordResetTokens.filter((entry) => entry.userId !== user.id);
  store.authSessions = store.authSessions.filter((entry) => entry.userId !== user.id);
  saveStore();
  res.status(200).json({ success: true, message: "Password updated. Sign in with your new password." });
});

router.post("/register", async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const email = normalizeEmail(req.body.email);
  const password = req.body.password;
  const dateOfBirth = typeof req.body.dateOfBirth === "string" ? req.body.dateOfBirth : "";
  const gender = typeof req.body.gender === "string" ? req.body.gender : "";

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ success: false, message: "Le nom doit contenir entre 2 et 80 caracteres." });
  }
  if (!emailPattern.test(email) || email.length > 254) {
    return res.status(400).json({ success: false, message: "Adresse e-mail invalide." });
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return res.status(400).json({ success: false, message: "Le mot de passe doit contenir entre 8 et 128 caracteres." });
  }
  if (dateOfBirth) {
    const parsedDate = new Date(`${dateOfBirth}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateOfBirth || parsedDate > new Date()) {
      return res.status(400).json({ success: false, message: "Date de naissance invalide." });
    }
  }
  if (gender && !genderOptions.has(gender)) {
    return res.status(400).json({ success: false, message: "Genre invalide." });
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
    dateOfBirth,
    gender,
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
