import { findAuthSession, publicUser } from "../utils/security.js";
import { store } from "../data/store.js";

export function requireAuth(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({ success: false, message: "Connexion requise." });
  }

  const session = findAuthSession(match[1]);
  const user = session && store.users.find((entry) => entry.id === session.userId);
  if (!user) {
    return res.status(401).json({ success: false, message: "Session invalide ou expiree." });
  }
  if (user.status !== "active") {
    return res.status(403).json({ success: false, message: "Ce compte est suspendu." });
  }

  req.authSession = session;
  req.authToken = match[1];
  req.user = user;
  req.publicUser = publicUser(user);
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ success: false, message: "Acces reserve a l'administration." });
  }
  next();
}
